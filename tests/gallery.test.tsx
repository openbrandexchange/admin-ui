import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { Asset } from '../src/api/types'
import { initI18n } from '../src/i18n'
import { Gallery } from '../src/screens/portal/Gallery'
import { FadeImg } from '../src/ui/media'

beforeAll(async () => { await initI18n('en') })
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function photo(role: Asset['role'], width = 800, height = 1000) {
  return {
    id: role, role, width, height, position: 1, provenance: {},
    renditions: { thumb: { url: `/${role}-thumb` }, web: { url: `/${role}-web` } },
  } as Asset
}

const gallery = (images: Asset[], active = 0) => <Gallery images={images} active={active} onActive={() => {}} altOf={(a) => a.role} />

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
])('sizes the frame from %i × %i within the gallery limits', (width, height, ratio) => {
  render(gallery([photo('model', width, height)]))
  expect(Number(screen.getByAltText('model').parentElement?.style.aspectRatio)).toBeCloseTo(ratio)
})

it('keeps cutouts whole and immediately replaces the previous photograph with a matching portrait preview', () => {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockImplementation(function (this: HTMLImageElement) {
    return this.src.endsWith('-thumb')
  })
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(320)
  const images = [photo('packshot'), photo('model'), photo('ghost'), photo('flatlay')]
  const { rerender, container } = render(gallery(images))
  const main = screen.getByAltText('packshot')
  expect(main).toHaveClass('object-contain', 'p-3')
  fireEvent.load(main)
  const thumbs = container.querySelectorAll('li img')
  for (const i of [0, 2, 3]) expect(thumbs[i]).toHaveClass('object-contain', 'p-1')
  expect(thumbs[1]).toHaveClass('object-cover', 'object-top')

  rerender(gallery(images, 1))
  expect(main).not.toBeInTheDocument()
  const model = screen.getByAltText('model')
  expect(model).toHaveAttribute('data-loaded', 'false')
  expect(model).toHaveClass('object-cover', 'object-top')
  const preview = model.previousElementSibling
  expect(preview).toHaveAttribute('src', '/model-thumb')
  expect(preview).toHaveAttribute('data-loaded', 'true')
  expect(preview).toHaveClass('object-cover', 'object-top')
})

it('warms only adjacent web images at low priority, wrapping at the ends', () => {
  const requests: string[] = []
  vi.stubGlobal('Image', class {
    fetchPriority = 'auto'
    set src(url: string) { requests.push(`${this.fetchPriority} ${url}`) }
  })
  const images = [photo('model'), photo('scene'), photo('detail'), photo('packshot')]
  const { rerender } = render(gallery(images))
  expect(requests).toEqual(['low /scene-web', 'low /packshot-web'])
  requests.length = 0
  rerender(gallery(images.slice(0, 2)))
  expect(requests).toEqual(['low /scene-web'])
})
