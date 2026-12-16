import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Asset } from '../../api/types'
import { Badge, cx } from '../../ui/controls'
import { Dialog } from '../../ui/feedback'
import { IconChevronLeft, IconImage, IconSearch, IconSparkle } from '../../ui/icons'
import { FadeImg } from '../../ui/media'
import { ProductImage, productImageClass } from './ProductImage'

/** Colour groups in feed order (colour code, then position). */
export function byColour(assets: Asset[]) {
  const groups = new Map<string, Asset[]>()
  for (const a of assets) {
    const k = a.color_code ?? ''
    groups.set(k, [...(groups.get(k) ?? []), a])
  }
  for (const list of groups.values()) list.sort((a, b) => a.position - b.position)
  return groups
}

/**
 * The article's images, large: thumbnails beside (wide) or below (narrow) the main image. A
 * mouse click on the main image zooms in where it points; the zoom button opens the image
 * full screen, where arrow keys move between images.
 */
export function Gallery({ images, active, onActive, altOf, reserveThumbs = false }: { images: Asset[]; active: number; onActive: (i: number) => void; altOf: (a: Asset) => string; /** Keep the thumbnails' room even for one image (another colour has more): the main image keeps its size when the colour changes. */ reserveThumbs?: boolean }) {
  const { t } = useTranslation()
  const index = Math.min(active, images.length - 1)
  const current = images[index]
  const ratio = current?.width > 0 && current.height > 0 ? Math.max(2 / 3, Math.min(4 / 3, current.width / current.height)) : 3 / 4
  // Only warm adjacent web images. Keep the current image ahead of them on a slow link.
  const next = images.length > 1 && images[(index + 1) % images.length].renditions.web.url
  const previous = images.length > 2 && images[(index + images.length - 1) % images.length].renditions.web.url
  useEffect(() => {
    for (const url of [next, previous]) {
      if (!url) continue
      const image = new Image()
      image.fetchPriority = 'low'
      image.src = url
    }
  }, [next, previous])

  const [zoomAt, setZoomAt] = useState<{ i: number; x: number; y: number } | null>(null)
  // A zoom belongs to one image: moving to another shows it whole.
  const zoom = zoomAt && zoomAt.i === active ? zoomAt : null
  const setZoom = (p: { x: number; y: number } | null) => setZoomAt(p && { i: active, ...p })
  const [full, setFull] = useState(false)
  const frame = useRef<HTMLDivElement>(null)

  const point = (e: PointerEvent<HTMLElement>) => {
    const r = frame.current?.getBoundingClientRect()
    if (!r) return { x: 50, y: 50 }
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }
  }
  const step = (d: number) => images.length > 1 && onActive((active + d + images.length) % images.length)
  // Full screen: the arrow keys move between images.
  const stepRef = useRef(step)
  useEffect(() => {
    stepRef.current = step
  })
  useEffect(() => {
    if (!full) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'ArrowRight') stepRef.current(1)
      if (e.key === 'ArrowLeft') stepRef.current(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [full])

  return (
    <div className="flex flex-col gap-3 @5xl:flex-row-reverse @5xl:items-start">
      <div className="min-w-0 @5xl:flex-1">
        <div ref={frame} className="img-frame relative overflow-hidden @5xl:max-h-[min(78dvh,760px)]" style={{ aspectRatio: ratio }}>
          {current ? (
            <ProductImage
              asset={current}
              alt={altOf(current)}
              onPointerDown={(e) => e.pointerType === 'mouse' && setZoom(zoom ? null : point(e))}
              onPointerMove={(e) => zoom && e.pointerType === 'mouse' && setZoom(point(e))}
              onPointerLeave={() => setZoom(null)}
              className={zoom ? 'cursor-zoom-out' : 'cursor-zoom-in'}
              style={zoom ? { transform: 'scale(2.4)', transformOrigin: `${zoom.x}% ${zoom.y}%`, objectFit: 'contain', objectPosition: 'center' } : undefined}
              draggable={false}
            />
          ) : (
            <div className="grid size-full place-items-center text-stone-400">
              <IconImage size={40} />
            </div>
          )}
          {current && (current.provenance.ai_generated || current.provenance.ai_edited) && (
            <span className="absolute left-3 top-3">
              <Badge tone="blue">
                <IconSparkle size={14} />
                {current.provenance.ai_generated ? t('portal.product.aiGenerated') : t('portal.product.aiEdited')}
              </Badge>
            </span>
          )}
          {current && (
            <button type="button" onClick={() => setFull(true)} className="absolute bottom-3 right-3 grid size-10 place-items-center rounded-full bg-white/90 text-stone-800 shadow-sm backdrop-blur transition-[background-color,scale] duration-150 hover:bg-white active:scale-[0.96]" aria-label={t('portal.product.zoom')}>
              <IconSearch size={18} />
            </button>
          )}
        </div>
      </div>
      {(images.length > 1 || reserveThumbs) && (
        <ul className="flex gap-2 overflow-x-auto pb-1 scrollbar-none @5xl:max-h-[min(78dvh,760px)] @5xl:w-20 @5xl:flex-col @5xl:overflow-y-auto" aria-label={t('portal.product.images')}>
          {images.map((a, i) => (
            <li key={a.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onActive(i)}
                aria-label={t('portal.product.showImage', { n: a.position })}
                aria-current={i === active}
                className={cx('img-frame block aspect-[3/4] w-16 overflow-hidden border-2 transition-opacity @5xl:w-20', i === active ? 'border-stone-900' : 'border-transparent opacity-75 hover:opacity-100')}
              >
                <FadeImg src={a.renditions.thumb.url} alt="" loading="lazy" className={productImageClass(a, 'thumb')} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={full} onClose={() => setFull(false)} title={current ? altOf(current) : ''} size="xl" hideTitle>
        {current && (
          <div
            className="relative bg-[var(--img-bg)]"
            role="group"
            aria-label={t('portal.product.images')}
          >
            <img src={(current.renditions.original ?? current.renditions.web).url} alt={altOf(current)} className="mx-auto max-h-[86dvh] w-auto object-contain" />
            {images.length > 1 && (
              <div className="absolute inset-x-3 bottom-3 flex items-center justify-between">
                <button type="button" onClick={() => step(-1)} className="grid size-11 place-items-center rounded-full bg-white/90 shadow-sm" aria-label={t('portal.product.previousImage')}>
                  <IconChevronLeft size={20} />
                </button>
                <span className="rounded-full bg-white/90 px-3 py-1 text-xs text-stone-700 tabular" aria-live="polite">
                  {active + 1} / {images.length}
                </span>
                <button type="button" onClick={() => step(1)} className="grid size-11 place-items-center rounded-full bg-white/90 shadow-sm" aria-label={t('portal.product.nextImage')}>
                  <IconChevronLeft size={20} className="rotate-180" />
                </button>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  )
}
