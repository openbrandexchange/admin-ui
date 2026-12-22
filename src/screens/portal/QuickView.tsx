import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { Asset, PortalProductSummary } from '../../api/types'
import { localized } from '../../lib/localized'
import { humanize } from '../../lib/prefs'
import type { ColorRef } from '../../lib/selection'
import { portalProductQuery } from '../../queries/portal'
import { swatchHex } from '../../lib/swatch'
import { Button, buttonClass, cx } from '../../ui/controls'
import { Dialog, ErrorNote } from '../../ui/feedback'
import { IconCheck, IconImage, IconPlus } from '../../ui/icons'
import { FadeImg, Skeleton, Swatch } from '../../ui/media'
import { ProductImage, productImageClass } from './ProductImage'
import { SizesTable } from '../shared/ArticleData'
import { byColour } from './Gallery'

interface SelectionProps {
  isSelected: (ref: ColorRef) => boolean
  onToggle: (ref: ColorRef) => void
}

/** The essentials of an article without leaving the grid: images, key data, sizes and EANs. */
export function QuickView({ summary, initialColor, onClose, isSelected, onToggle }: { summary: PortalProductSummary | null; initialColor?: string | null; onClose: () => void } & SelectionProps) {
  const { i18n } = useTranslation()
  const name = summary ? localized(summary.name, i18n.language) : ''
  return (
    <Dialog open={!!summary} onClose={onClose} title={name} size="xl" hideTitle>
      {summary && <QuickViewBody key={`${summary.id}:${initialColor ?? ''}`} summary={summary} initialColor={initialColor} name={name} isSelected={isSelected} onToggle={onToggle} onClose={onClose} />}
    </Dialog>
  )
}

function QuickViewBody({ summary, initialColor, name, isSelected, onToggle, onClose }: { summary: PortalProductSummary; initialColor?: string | null; name: string; onClose: () => void } & SelectionProps) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const product = useQuery(portalProductQuery(summary.id))
  const groups = product.data ? byColour(product.data.assets) : new Map<string, Asset[]>()
  // Until the article's detail is here the grid's own summary already names the colours (those
  // with an image), so the colour buttons stand from the first frame and nothing jumps.
  const variantCodes = product.data ? [...new Set(product.data.variants.map((v) => v.color.code).filter(Boolean))] : []
  const codes = product.data ? [...new Set([...groups.keys(), ...variantCodes])] : summary.colors.map((c) => c.code)
  const [colour, setColour] = useState<string | null>(initialColor ?? null)
  const current = colour ?? codes[0] ?? ''
  // The button selects the colour in view; photos without a colour stand for the whole article.
  const refOf = (color: string): ColorRef => ({ id: summary.id, color, colors: codes.filter(Boolean) })
  const selected = isSelected(refOf(current))
  const images = groups.get(current) ?? []
  const [active, setActive] = useState(0)
  const image = images[Math.min(active, Math.max(0, images.length - 1))]
  const colourName = (code: string) => {
    const v = product.data?.variants.find((x) => x.color.code === code)
    const s = summary.colors.find((x) => x.code === code)
    return (v && localized(v.color.name, lang)) || (s && localized(s.name, lang)) || code || t('portal.product.allColours')
  }
  // The brand's own colour, when the node sends it.
  const colourHex = (code: string) => swatchHex(summary.colors.find((x) => x.code === code)?.hex) ?? swatchHex(product.data?.variants.find((x) => x.color.code === code)?.color.hex)
  const rows = [...(product.data?.variants ?? [])].sort((a, b) => a.color.code.localeCompare(b.color.code)).map((v) => ({ ...v, key: v.id, ean: v.gtin_original ?? v.gtin ?? null }))
  const facts = [
    summary.brand.name,
    summary.item_type && t(`enum.itemType.${summary.item_type}`, { defaultValue: humanize(summary.item_type) }),
    summary.season,
    summary.collection,
  ].filter(Boolean)
  // The image shown first is the grid's own thumbnail; the large one replaces it once loaded.
  const src = (!colour || colour === summary.colors[0]?.code ? summary.thumb_url : summary.colors.find((c) => c.code === colour)?.thumb_url) ?? null
  const placeholder = (
    <div className="grid size-full place-items-center text-stone-400">
      <IconImage size={36} />
    </div>
  )
  // More images than colours: the colour in view will have a strip of thumbnails. Its room is
  // kept while the detail loads.
  const strip = product.isPending ? summary.image_count > Math.max(1, summary.colors.length) : images.length > 1

  return (
    <div className="grid @container md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="space-y-3 bg-[var(--img-bg)] p-3 md:p-4">
        <div className="relative aspect-[3/4] overflow-hidden">
          {image ? (
            <ProductImage asset={image} alt={localized(image.alt_text, lang) || `${summary.style_number} ${colourName(current)} ${image.position}`} fallback={placeholder} />
          ) : src ? (
            <FadeImg src={src} alt="" fallback={placeholder} className="product-img size-full" />
          ) : placeholder}
        </div>
        {strip && (
          <ul className="flex h-16 gap-2 overflow-x-auto scrollbar-none" aria-label={t('portal.product.images')}>
            {images.map((a, i) => (
              <li key={a.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => setActive(i)}
                  aria-label={t('portal.product.showImage', { n: a.position })}
                  aria-current={i === active}
                  className={cx('block aspect-[3/4] w-12 overflow-hidden border-2 transition-[opacity,border-color] duration-150', i === active ? 'border-stone-900' : 'border-transparent opacity-80 hover:opacity-100')}
                >
                  <FadeImg src={a.renditions.thumb.url} alt="" loading="lazy" className={productImageClass(a, 'thumb')} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-5 p-5 md:p-7">
        <div className="space-y-2 pe-10">
          <p className="text-sm text-stone-500 tabular-nums">{summary.style_number}</p>
          <p className="display text-3xl text-stone-900" aria-hidden="true">
            {name}
          </p>
          <p className="text-sm text-stone-600">{facts.join(' · ')}</p>
        </div>
        {codes.length > 1 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-stone-800">{t('portal.product.colours')}</p>
            <div className="flex flex-wrap gap-2">
              {codes.map((c) => {
                const hex = colourHex(c)
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={c === current}
                    onClick={() => {
                      setColour(c)
                      setActive(0)
                    }}
                    className={cx(
                      'inline-flex h-9 items-center gap-2 rounded-full border text-sm transition-[color,background-color,border-color,scale] duration-150 active:scale-[0.96]',
                      hex ? 'pr-3.5 pl-2.5' : 'px-3.5',
                      c === current ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white text-stone-800 hover:border-stone-500',
                    )}
                  >
                    {hex && <Swatch hex={hex} size="sm" onDark={c === current} />}
                    {colourName(c)}
                    {isSelected(refOf(c)) && (
                      <>
                        <IconCheck size={14} />
                        <span className="sr-only">({t('portal.product.inSelection')})</span>
                      </>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {product.isPending ? (
          // About the room the text and the sizes will take, so the dialog does not grow when they arrive.
          <div className="space-y-3" role="status" aria-label={t('common.loading')}>
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-5/6" />
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-36 w-full rounded-lg" />
          </div>
        ) : product.isError ? (
          <ErrorNote error={product.error} onRetry={() => void product.refetch()} />
        ) : (
          <>
            {product.data.description && <p className="line-clamp-4 text-sm leading-relaxed text-stone-700">{localized(product.data.description, lang)}</p>}
            {rows.length > 0 && (
              <div className="max-h-64 overflow-y-auto">
                <SizesTable caption={t('portal.product.sizes')} colourName={colourName} rows={rows} measurements={false} />
              </div>
            )}
          </>
        )}
        <div className="mt-auto flex flex-wrap gap-2 pt-2">
          <Button variant={selected ? 'secondary' : 'primary'} onClick={() => onToggle(refOf(current))}>
            {selected ? <IconCheck size={16} /> : <IconPlus size={16} />}
            {selected ? t('portal.product.inSelection') : t('portal.product.addToSelection')}
          </Button>
          <Link to="/products/$id" params={{ id: summary.id }} search={current ? { color: current } : undefined} className={buttonClass('secondary')} onClick={onClose}>
            {t('portal.tile.openArticle')}
          </Link>
        </div>
      </div>
    </div>
  )
}
