import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import type { Asset } from '../src/api/types'
import { initI18n } from '../src/i18n'
import * as download from '../src/lib/download'
import { Gallery } from '../src/screens/portal/Gallery'
import { FadeImg } from '../src/ui/media'

beforeAll(async () => { await initI18n('en') })
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function photo(role: Asset['role'], width = 800, height = 1000, position = 1) {
  return {
    id: `${role}-${position}`,
    role,
    width,
    height,
    position,
    filename: `${role}-${position}.jpg`,
    provenance: {},
    renditions: { thumb: { url: `/${role}-thumb` }, web: { url: `/${role}-web` }, original: { url: `/${role}-orig` } },
  } as Asset
}

const gallery = (images: Asset[], active = 0, variant?: 'original' | 'web' | 'square') => (
  <Gallery images={images} active={active} onActive={() => {}} altOf={(a) => a.role} variant={variant} />
)

it('shows a cached image on mount, but waits for a successful load when there are no pixels yet', () => {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(320)
  render(<FadeImg src="/cached" alt="cached" />)
  expect(screen.getByAltText('cached')).toHaveAttribute('data-loaded', 'true')

  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(0)
  render(<FadeImg src="/new" alt="new" />)
  const pending = screen.getByAltText('new')
  expect(pending).toHaveAttribute('data-loaded', 'false')
  fireEvent.load(pending)
  expect(pending).toHaveAttribute('data-loaded', 'true')
})

it.each([
  [800, 1000, 4 / 5],
  [800, 1200, 2 / 3],
  [400, 1200, 2 / 3],
  [1600, 800, 4 / 3],
  [0, 1200, 3 / 4],
  [800, 0, 3 / 4],
])('sizes the single-image frame from %i × %i within the gallery limits', (width, height, ratio) => {
  render(gallery([photo('model', width, height)]))
  const frame = screen.getByAltText('model').closest('.img-frame') as HTMLElement
  expect(Number(frame.style.aspectRatio)).toBeCloseTo(ratio)
})

it('keeps cutouts whole, shows portrait photos edge-to-edge, and spans wide landscape images across both editorial columns', () => {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockImplementation(function (this: HTMLImageElement) {
    return this.src.endsWith('-thumb')
  })
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(320)
  const images = [photo('packshot', 1000, 1000, 1), photo('model', 800, 1200, 2), photo('ghost', 1000, 1000, 3), photo('scene', 1600, 1000, 4)]
  const { container } = render(gallery(images))
  const packshot = screen.getByAltText('packshot')
  expect(packshot).toHaveClass('object-contain', 'p-3')
  fireEvent.load(packshot)

  const model = screen.getByAltText('model')
  expect(model).toHaveClass('object-cover', 'object-top')
  expect(model).toHaveAttribute('data-loaded', 'false')
  const preview = model.previousElementSibling
  expect(preview).toHaveAttribute('src', '/model-thumb')
  expect(preview).toHaveAttribute('data-loaded', 'true')

  const sceneFrame = screen.getByAltText('scene').closest('.img-frame')!
  expect(sceneFrame).toHaveClass('@5xl:col-span-2')

  const thumbs = container.querySelectorAll('li img')
  expect(thumbs).toHaveLength(4)
  for (const i of [0, 2]) expect(thumbs[i]).toHaveClass('object-contain', 'p-1')
  for (const i of [1, 3]) expect(thumbs[i]).toHaveClass('object-cover', 'object-top')
})

it('warms only adjacent web images at low priority, wrapping at the ends', () => {
  const requests: string[] = []
  vi.stubGlobal('Image', class {
    fetchPriority = 'auto'
    set src(url: string) { requests.push(`${this.fetchPriority} ${url}`) }
  })
  const images = [photo('model', 800, 1200, 1), photo('scene', 800, 1200, 2), photo('detail', 800, 1200, 3), photo('packshot', 1000, 1000, 4)]
  const { rerender } = render(gallery(images))
  expect(requests).toEqual(['low /scene-web', 'low /packshot-web'])
  requests.length = 0
  rerender(gallery(images.slice(0, 2)))
  expect(requests).toEqual(['low /scene-web'])
})

it('opens the fullscreen lightbox directly on the clicked editorial photo with dimensions, download and arrow navigation', () => {
  const images = [photo('packshot', 1200, 1600, 1), photo('model', 4676, 7011, 2), photo('detail', 1000, 1333, 3)]
  function Harness() {
    const [active, setActive] = useState(0)
    return <Gallery images={images} active={active} onActive={setActive} altOf={(a) => a.role} variant="original" />
  }
  render(<Harness />)

  fireEvent.click(screen.getByRole('button', { name: /view image full screen · model/i }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText('2 / 3')).toBeInTheDocument()
  expect(within(dialog).getByText(/4676×7011/)).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: /download this image/i })).toBeInTheDocument()

  fireEvent.keyDown(window, { key: 'ArrowRight' })
  expect(within(dialog).getByText('3 / 3')).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'ArrowLeft' })
  expect(within(dialog).getByText('2 / 3')).toBeInTheDocument()
})

it('downloads a single photo directly in the chosen format without opening the lightbox', async () => {
  const dlSpy = vi.spyOn(download, 'downloadFile').mockResolvedValue('model-2.jpg')
  const images = [photo('packshot', 1000, 1000, 1), photo('model', 800, 1200, 2)]
  render(gallery(images, 0, 'square'))

  fireEvent.click(screen.getByRole('button', { name: /download this image — model/i }))
  await waitFor(() =>
    expect(dlSpy).toHaveBeenCalledWith('/admin/api/portal/assets/model-2/download', { variant: 'square' }, 'model-2.jpg'),
  )
  expect(screen.queryByRole('dialog')).toBeNull()
})
