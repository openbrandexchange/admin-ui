import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Asset } from '../../api/types'
import { downloadFile } from '../../lib/download'
import { humanize } from '../../lib/prefs'
import { Badge, Button, Spinner, cx } from '../../ui/controls'
import { Dialog, ErrorNote } from '../../ui/feedback'
import { IconChevronLeft, IconDownload, IconImage, IconSparkle } from '../../ui/icons'
import { FadeImg } from '../../ui/media'
import type { DownloadVariant } from './DownloadTools'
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

function frameRatio(asset: Asset | undefined) {
  return asset && asset.width > 0 && asset.height > 0 ? Math.max(2 / 3, Math.min(4 / 3, asset.width / asset.height)) : 3 / 4
}

function PhotoDownload({
  asset,
  alt,
  variant,
  onError,
  inline = false,
}: {
  asset: Asset
  alt: string
  variant: DownloadVariant
  onError: (error: unknown) => void
  inline?: boolean
}) {
  const { t } = useTranslation()
  const [pending, setPending] = useState(false)
  const run = async () => {
    if (pending) return
    setPending(true)
    onError(null)
    try {
      await downloadFile(`/admin/api/portal/assets/${encodeURIComponent(asset.id)}/download`, { variant }, asset.filename)
    } catch (err) {
      onError(err)
    } finally {
      setPending(false)
    }
  }
  if (inline)
    return (
      <Button size="sm" loading={pending} onClick={() => void run()}>
        <IconDownload size={15} />
        {t('portal.product.downloadImage')}
      </Button>
    )
  return (
    <button
      type="button"
      onClick={() => void run()}
      aria-disabled={pending || undefined}
      aria-busy={pending || undefined}
      aria-label={`${t('portal.product.downloadImage')} — ${alt}`}
      title={t('portal.product.downloadImage')}
      className={cx(
        'absolute right-3 bottom-3 inline-flex h-10 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-xs font-medium text-stone-900 shadow-sm backdrop-blur transition-[opacity,background-color,border-color,color,scale] duration-150 hover:bg-white active:scale-[0.96]',
        pending ? 'cursor-wait opacity-100' : '@5xl:opacity-0 @5xl:group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100',
      )}
    >
      {pending ? <Spinner size={14} /> : <IconDownload size={15} />}
      <span>{t('portal.selection.download')}</span>
    </button>
  )
}

/**
 * Editorial product gallery: on wide screens, a 2-column full-bleed photo grid in normal page flow
 * (no scroll-in-scroll); on narrow screens, a single large image with a compact thumbnail strip.
 * Every photo opens the fullscreen lightbox on click and carries a direct download button in the
 * chosen file format.
 */
export function Gallery({
  images,
  active,
  onActive,
  altOf,
  variant = 'web',
}: {
  images: Asset[]
  active: number
  onActive: (i: number) => void
  altOf: (a: Asset) => string
  /** Chosen download format (`original` | `web` | `square`), shared with the product's picker. */
  variant?: DownloadVariant
}) {
  const { t } = useTranslation()
  const index = Math.min(active, Math.max(0, images.length - 1))
  const current = images[index]
  // Warm adjacent web images on narrow viewports so tapping the next thumbnail feels instant.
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

  const [full, setFull] = useState(false)
  const [zoomAt, setZoomAt] = useState<{ i: number; x: number; y: number } | null>(null)
  const [downloadError, setDownloadError] = useState<unknown>(null)
  const zoom = zoomAt && zoomAt.i === index ? zoomAt : null
  const setZoom = (p: { x: number; y: number } | null) => setZoomAt(p && { i: index, ...p })
  const stage = useRef<HTMLDivElement>(null)

  const point = (e: PointerEvent<HTMLElement>) => {
    const r = stage.current?.getBoundingClientRect()
    if (!r) return { x: 50, y: 50 }
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }
  }
  const step = (d: number) => images.length > 1 && onActive((index + d + images.length) % images.length)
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

  const openFull = (i: number) => {
    onActive(i)
    setZoomAt(null)
    setFull(true)
  }

  return (
    <div className="space-y-3">
      {images.length === 0 ? (
        <div className="img-frame grid aspect-[3/4] place-items-center text-stone-400 @5xl:max-w-2xl">
          <IconImage size={40} />
        </div>
      ) : (
        <div className={cx('grid gap-3 @7xl:gap-4', images.length > 1 ? '@5xl:grid-cols-2' : '@5xl:max-w-2xl')}>
          {images.map((a, i) => {
            const alt = altOf(a)
            const wide = images.length > 1 && a.width > 0 && a.height > 0 && a.width / a.height > 1.15
            const ratio = images.length === 1 || wide ? frameRatio(a) : undefined
            const eager = i < 2 || i === index
            return (
              <div
                key={a.id}
                className={cx(
                  'group img-frame relative overflow-hidden',
                  !ratio && 'aspect-[3/4]',
                  wide && '@5xl:col-span-2',
                  i !== index && 'hidden @5xl:block',
                )}
                style={ratio ? { aspectRatio: ratio } : undefined}
              >
                <button
                  type="button"
                  onClick={() => openFull(i)}
                  aria-label={images.length > 1 ? `${t('portal.product.zoom')} · ${alt}` : t('portal.product.zoom')}
                  className="block size-full cursor-zoom-in text-left"
                >
                  <ProductImage
                    asset={a}
                    alt={alt}
                    loading={eager ? 'eager' : 'lazy'}
                    fetchPriority={eager ? 'high' : 'low'}
                    className="group-hover:scale-[1.03] motion-reduce:group-hover:scale-100"
                    draggable={false}
                  />
                </button>
                {(a.provenance.ai_generated || a.provenance.ai_edited) && (
                  <span className="pointer-events-none absolute top-3 left-3">
                    <Badge tone="blue">
                      <IconSparkle size={14} />
                      {a.provenance.ai_generated ? t('portal.product.aiGenerated') : t('portal.product.aiEdited')}
                    </Badge>
                  </span>
                )}
                <PhotoDownload asset={a} alt={alt} variant={variant} onError={setDownloadError} />
              </div>
            )
          })}
        </div>
      )}

      {images.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1 scrollbar-none @5xl:hidden" aria-label={t('portal.product.images')}>
          {images.map((a, i) => (
            <li key={a.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onActive(i)}
                aria-label={t('portal.product.showImage', { n: a.position })}
                aria-current={i === index}
                className={cx('img-frame block aspect-[3/4] w-16 overflow-hidden border-2 transition-opacity', i === index ? 'border-stone-900' : 'border-transparent opacity-75 hover:opacity-100')}
              >
                <FadeImg src={a.renditions.thumb.url} alt="" loading="lazy" className={productImageClass(a, 'thumb')} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <ErrorNote error={downloadError} />

      <Dialog open={full} onClose={() => { setFull(false); setZoomAt(null) }} title={current ? altOf(current) : ''} size="xl" hideTitle>
        {current && (
          <div className="bg-white" role="group" aria-label={t('portal.product.images')}>
            <div ref={stage} className="relative overflow-hidden bg-[var(--img-bg)]">
              <img
                src={(current.renditions.original ?? current.renditions.web).url}
                alt={altOf(current)}
                onPointerDown={(e) => e.pointerType === 'mouse' && setZoom(zoom ? null : point(e))}
                onPointerMove={(e) => zoom && e.pointerType === 'mouse' && setZoom(point(e))}
                onPointerLeave={() => setZoom(null)}
                className={cx('mx-auto max-h-[86dvh] w-auto object-contain transition-transform duration-150', zoom ? 'cursor-zoom-out' : 'cursor-zoom-in')}
                style={zoom ? { transform: 'scale(2.4)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
                draggable={false}
              />
              {(current.provenance.ai_generated || current.provenance.ai_edited) && (
                <span className="pointer-events-none absolute top-3 left-3">
                  <Badge tone="blue">
                    <IconSparkle size={14} />
                    {current.provenance.ai_generated ? t('portal.product.aiGenerated') : t('portal.product.aiEdited')}
                  </Badge>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 px-4 py-3">
              <div className="min-w-0 text-xs text-stone-600">
                <p className="font-medium text-stone-800">
                  {t(`enum.role.${current.role}`, { defaultValue: humanize(current.role) })}
                  {current.view && ` · ${t(`enum.view.${current.view}`, { defaultValue: humanize(current.view) })}`}
                  {current.width > 0 && current.height > 0 && <span className="tabular font-normal text-stone-500">{` · ${current.width}×${current.height}`}</span>}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <PhotoDownload asset={current} alt={altOf(current)} variant={variant} onError={setDownloadError} inline />
                {images.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => step(-1)} className="grid size-10 place-items-center rounded-full border border-stone-200 bg-white text-stone-800 transition-[background-color,scale] duration-150 hover:bg-stone-50 active:scale-[0.96]" aria-label={t('portal.product.previousImage')}>
                      <IconChevronLeft size={18} />
                    </button>
                    <span className="min-w-12 text-center text-xs text-stone-700 tabular" aria-live="polite">
                      {index + 1} / {images.length}
                    </span>
                    <button type="button" onClick={() => step(1)} className="grid size-10 place-items-center rounded-full border border-stone-200 bg-white text-stone-800 transition-[background-color,scale] duration-150 hover:bg-stone-50 active:scale-[0.96]" aria-label={t('portal.product.nextImage')}>
                      <IconChevronLeft size={18} className="rotate-180" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  )
}
