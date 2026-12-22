import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { PortalProductSummary } from '../../api/types'
import { useTheme } from '../../lib/branding'
import { swatchHex } from '../../lib/swatch'
import { localized } from '../../lib/localized'
import { selectionKey } from '../../lib/selection'
import type { Density } from '../../lib/theme'
import { portalProductQuery } from '../../queries/portal'
import { cx } from '../../ui/controls'
import { IconCheck, IconEye, IconImage } from '../../ui/icons'
import { FadeImg, Skeleton, Swatch } from '../../ui/media'
import { productImageClass } from './ProductImage'

export type ProductColorSummary = PortalProductSummary['colors'][number]

export interface ColorTileEntry {
  /** Also the tile's key in the selection: one colour, or the whole article when it has only one. */
  key: string
  product: PortalProductSummary
  color?: ProductColorSummary
}

function colorMatchesFilter(c: ProductColorSummary, active: Set<string>): boolean {
  if (active.has(c.code.trim().toLowerCase())) return true
  if (c.name && typeof c.name === 'object') {
    for (const v of Object.values(c.name)) {
      if (typeof v === 'string' && active.has(v.trim().toLowerCase())) return true
    }
  }
  return false
}

/**
 * Expands multi-colour articles into consecutive per-colour tiles so every colour is visible
 * side-by-side while colours of the same style stay grouped together. When the retailer filters
 * by specific colours, only matching colours of each product are expanded (all colours remain
 * accessible on the product detail page).
 */
export function expandColorTiles(items: readonly PortalProductSummary[], activeColors?: readonly string[]): ColorTileEntry[] {
  const wanted = activeColors?.length ? new Set(activeColors.map((c) => c.trim().toLowerCase()).filter(Boolean)) : null
  const out: ColorTileEntry[] = []
  for (const product of items) {
    if (product.colors.length > 1) {
      const matched = wanted ? product.colors.filter((c) => colorMatchesFilter(c, wanted)) : product.colors
      const list = matched.length > 0 ? matched : product.colors
      for (const color of list) out.push({ key: selectionKey(product.id, color.code), product, color })
    } else {
      out.push({ key: product.id, product, color: product.colors[0] })
    }
  }
  return out
}

/**
 * Grid columns per density, by the width of the portal (container queries, so the Appearance
 * preview's phone frame lays out as a phone). Scales smoothly across full-width desktop and
 * ultrawide screens so tiles keep comfortable fashion-editorial proportions at every width.
 */
export const GRID: Record<Density, string> = {
  compact: 'grid-cols-2 gap-x-3.5 gap-y-7 @[30rem]:grid-cols-3 @3xl:grid-cols-4 @6xl:grid-cols-5 @[96rem]:grid-cols-6 @[120rem]:grid-cols-7 @[144rem]:grid-cols-8',
  comfortable: 'grid-cols-2 gap-x-4 gap-y-8 @3xl:grid-cols-3 @6xl:grid-cols-4 @[96rem]:grid-cols-5 @[124rem]:grid-cols-6',
  editorial: 'grid-cols-1 gap-x-6 gap-y-10 @[30rem]:grid-cols-2 @6xl:grid-cols-3 @[104rem]:grid-cols-4',
}

const titleLine = (density: Density) => (density === 'compact' ? 'h-5' : density === 'editorial' ? 'h-7' : 'h-5')

const MAX_PRELOADED_IMAGES = 64
const preloadedImages = new Set<string>()
function preloadImage(url: string | null | undefined) {
  if (!url || typeof Image === 'undefined' || preloadedImages.has(url)) return
  if (preloadedImages.size >= MAX_PRELOADED_IMAGES) {
    const oldest = preloadedImages.values().next().value
    if (oldest) preloadedImages.delete(oldest)
  }
  preloadedImages.add(url)
  const img = new Image()
  img.decoding = 'async'
  img.src = url
}

/** The place of a tile that is still loading: the same frame and text lines, so the grid never jumps. */
export function TileSkeleton({ density }: { density: Density }) {
  const boxed = useTheme().cardStyle !== 'plain'
  const compact = density === 'compact'
  return (
    <div aria-hidden="true" className={cx('flex h-full flex-col', boxed && 'card overflow-hidden')}>
      <div className={cx('aspect-[3/4] animate-pulse', boxed ? 'bg-[var(--img-bg)]' : 'img-frame')} />
      <div className={cx('flex flex-col', boxed ? 'p-3.5' : 'pt-3', compact ? 'gap-1' : 'gap-1.5')}>
        <span className={cx('flex items-center', titleLine(density))}>
          <Skeleton className="h-3.5 w-3/4" />
        </span>
        <span className="flex h-4 items-center">
          <Skeleton className="h-3 w-1/2" />
        </span>
      </div>
    </div>
  )
}

/**
 * One colour tile in the grid: the image first, hover (or focus) warms the detail query and
 * swaps to the second image of the same colour, clicking opens the article directly on this
 * colour so sibling colours remain grouped on the detail page.
 */
export function ProductTile({
  product,
  color,
  selected,
  onToggle,
  density,
  onQuickView,
}: {
  product: PortalProductSummary
  color?: ProductColorSummary
  selected: boolean
  onToggle?: () => void
  density: Density
  onQuickView?: () => void
}) {
  const { t, i18n } = useTranslation()
  const qc = useQueryClient()
  const theme = useTheme()
  const name = localized(product.name, i18n.language)
  // The second image only shows once it has loaded: until then the first one stays in view.
  const [secondLoaded, setSecondLoaded] = useState<string | null>(null)
  const warmTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // The article's images arrive with its detail, fetched when the pointer or focus first comes near.
  const detail = useQuery({ ...portalProductQuery(product.id), enabled: false })
  const activeColor = color ?? product.colors[0]
  const activeColourCode = activeColor?.code ?? null
  const colorLabel = activeColor ? localized(activeColor.name, i18n.language) || activeColor.code : null
  const hex = activeColor ? swatchHex(activeColor.hex) : null

  const cancelWarm = () => {
    if (warmTimer.current !== null) {
      clearTimeout(warmTimer.current)
      warmTimer.current = null
    }
  }
  useEffect(() => cancelWarm, [])

  const runWarm = () => {
    void qc.prefetchQuery(portalProductQuery(product.id)).then(() => {
      const data = qc.getQueryData(portalProductQuery(product.id).queryKey)
      const match = data?.assets
        .filter((a) => !activeColourCode || (a.color_code ?? '') === activeColourCode)
        .sort((a, b) => a.position - b.position)[0]
      preloadImage(match?.renditions.web?.url)
    })
  }
  const scheduleWarm = () => {
    cancelWarm()
    warmTimer.current = setTimeout(runWarm, 90)
  }

  // For multi-colour products, never borrow another colour's thumbnail when this colour has none.
  const first = product.colors.length > 1 && color ? (color.thumb_url ?? null) : (activeColor?.thumb_url || product.thumb_url)
  const sameColour = detail.data?.assets.filter((a) => (a.color_code ?? '') === (activeColourCode ?? '')).sort((a, b) => a.position - b.position) ?? []
  const firstAsset = sameColour.find((a) => a.renditions.thumb.url === first)
  const second = sameColour[1]
  const compact = density === 'compact'
  const boxed = theme.cardStyle !== 'plain'
  const placeholder = (
    <div className="grid size-full place-items-center text-stone-400">
      <IconImage size={28} />
    </div>
  )
  const productSearch = activeColourCode ? { color: activeColourCode } : undefined
  const ariaName = colorLabel ? `${name} · ${colorLabel} · ${product.style_number}` : `${name} · ${product.style_number}`

  return (
    <article
      className={cx(
        'group relative flex h-full flex-col rounded-[var(--radius-card)] transition-shadow duration-150',
        boxed ? 'card overflow-hidden' : '-m-1 p-1',
        // Calm 1px selection outline + soft wash so selecting dozens of tiles stays quiet while remaining clear.
        selected && 'bg-accent-soft/40 ring-1 ring-accent',
      )}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') scheduleWarm()
      }}
      onPointerLeave={cancelWarm}
      onFocus={runWarm}
    >
      <div className={cx('relative aspect-[3/4] overflow-hidden', boxed ? 'img-surface bg-[var(--img-bg)]' : 'img-frame')}>
        <Link to="/products/$id" params={{ id: product.id }} search={productSearch} className="block size-full" aria-label={ariaName}>
          {first ? (
            <>
              <FadeImg src={first} alt="" loading="lazy" decoding="async" fallback={placeholder} className={cx(productImageClass(firstAsset, 'tile'), 'group-hover:scale-[1.03] motion-reduce:group-hover:scale-100')} />
              {second && (
                <img
                  src={second.renditions.thumb.url}
                  alt=""
                  decoding="async"
                  onLoad={() => setSecondLoaded(second.renditions.thumb.url)}
                  className={cx(productImageClass(second, 'tile'), 'absolute inset-0 opacity-0 transition-opacity duration-200 ease-out', secondLoaded === second.renditions.thumb.url && 'group-hover:opacity-100 group-focus-within:opacity-100')}
                />
              )}
            </>
          ) : (
            placeholder
          )}
        </Link>
        {onToggle && (
          <label
            className={cx(
              'absolute left-2 top-2 grid size-9 cursor-pointer place-items-center rounded-full border shadow-sm backdrop-blur transition-[opacity,background-color,border-color,color,scale] duration-150 active:scale-[0.96] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
              // Out of the way until the pointer is on the tile (always there on touch screens and once selected).
              selected ? 'border-accent bg-accent text-accent-contrast' : 'border-stone-300 bg-white/90 text-transparent hover:text-stone-500 @5xl:opacity-0 @5xl:group-hover:opacity-100 @5xl:has-[:focus-visible]:opacity-100 [@media(hover:none)]:opacity-100',
            )}
          >
            <input type="checkbox" className="sr-only" checked={selected} onChange={onToggle} aria-label={t('portal.tile.select', { name: colorLabel ? `${product.style_number} ${name} ${colorLabel}` : `${product.style_number} ${name}` })} />
            <IconCheck size={18} />
          </label>
        )}
        {onQuickView && !compact && (
          <button
            type="button"
            onClick={onQuickView}
            className="absolute inset-x-3 bottom-3 inline-flex h-10 items-center justify-center gap-2 rounded-control bg-white/95 text-sm font-medium text-stone-900 shadow-sm backdrop-blur transition-[opacity,translate,background-color,scale] duration-200 ease-out hover:bg-white focus-visible:opacity-100 active:scale-[0.96] @5xl:translate-y-2 @5xl:opacity-0 @5xl:group-hover:translate-y-0 @5xl:group-hover:opacity-100 @5xl:focus-visible:translate-y-0 [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100"
          >
            <IconEye size={16} />
            {t('portal.tile.quickView')}
            <span className="sr-only">: {name}</span>
          </button>
        )}
      </div>
      <div className={cx('flex flex-1 flex-col', boxed ? 'p-3.5' : 'pt-3', compact ? 'gap-1' : 'gap-1.5')}>
        <h3 className={cx('line-clamp-2 text-stone-900', compact ? 'text-sm/5 font-medium' : density === 'editorial' ? 'display text-xl/7' : 'text-[15px]/5 font-medium')}>
          <Link to="/products/$id" params={{ id: product.id }} search={productSearch} tabIndex={-1} className="hover:underline hover:underline-offset-4">
            {name}
          </Link>
        </h3>
        <div className={cx('flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-stone-500 tabular-nums', compact ? 'text-xs/4' : density === 'editorial' ? 'text-sm/5' : 'text-[13px]/4')}>
          <span>{product.style_number}</span>
          {colorLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex min-w-0 items-center gap-1.5 text-stone-600">
                {hex ? (
                  <Swatch hex={hex} size="xs" />
                ) : activeColor?.thumb_url ? (
                  <span className="inline-block size-3 shrink-0 overflow-hidden rounded-full border border-stone-300 bg-stone-100">
                    <FadeImg src={activeColor.thumb_url} alt="" loading="lazy" className="size-full scale-[2.6] object-cover" />
                  </span>
                ) : null}
                <span className="truncate">{colorLabel}</span>
              </span>
            </>
          )}
          {!compact && product.season && <span className="text-stone-500">· {product.season}</span>}
        </div>
      </div>
    </article>
  )
}
