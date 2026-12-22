import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import type { Asset, ProductDetail } from '../../api/types'
import { countryName, formatDate } from '../../lib/format'
import { localized } from '../../lib/localized'
import { humanize } from '../../lib/prefs'
import { portalProductQuery, useSelectionToggle, useViewer } from '../../queries/portal'
import { swatchHex } from '../../lib/swatch'
import { BELOW_HEADER, DETAIL_COLUMN, PAGE_TITLE } from '../../shell/layout'
import { Badge, Button, cx } from '../../ui/controls'
import { FadeImg, Skeleton, Swatch } from '../../ui/media'
import { productImageClass } from './ProductImage'
import { Gallery, byColour } from './Gallery'
import { EmptyState, ErrorNote, Notice } from '../../ui/feedback'
import { IconCheck, IconChevronLeft, IconPlus } from '../../ui/icons'
import { AttributeList, FeatureList, LabelInfo, MeasurementsTable, SizesTable } from '../shared/ArticleData'
import { DownloadButton, VariantHelp, VariantPicker, useVariant } from './DownloadTools'

export function PortalProductScreen() {
  const { id } = useParams({ from: '/portal/products/$id' })
  const { color: initialColor } = useSearch({ from: '/portal/products/$id' })
  const product = useQuery(portalProductQuery(id))
  if (product.isError)
    return (
      <div className={cx(DETAIL_COLUMN, 'space-y-4')}>
        <BackLink />
        <ErrorNote error={product.error} onRetry={() => void product.refetch()} />
      </div>
    )
  return (
    <div className={cx(DETAIL_COLUMN, 'space-y-5')}>
      <BackLink />
      {/* `key`: another article or chosen colour starts with its own colour and image. */}
      {product.isPending ? <ProductSkeleton /> : <Product key={`${product.data.id}:${initialColor ?? ''}`} product={product.data} initialColor={initialColor} />}
    </div>
  )
}

const LAYOUT = 'grid gap-8 @5xl:grid-cols-[minmax(0,1.6fr)_minmax(26rem,1fr)] @7xl:gap-12'

/** The article page's own shape while it loads: editorial 2-column gallery + sticky info column, so nothing jumps. */
function ProductSkeleton() {
  const { t } = useTranslation()
  return (
    <div className={cx(LAYOUT, 'min-h-dvh content-start')} role="status" aria-label={t('common.loading')}>
      <div>
        <div className="grid gap-3 @5xl:grid-cols-2 @7xl:gap-4">
          <div className="img-frame aspect-[3/4] animate-pulse" />
          <div className="img-frame hidden aspect-[3/4] animate-pulse @5xl:block" />
        </div>
        <div className="mt-3 flex gap-2 @5xl:hidden">
          {[0, 1].map((i) => (
            <div key={i} className="img-frame aspect-[3/4] w-16 animate-pulse" />
          ))}
        </div>
      </div>
      <div className="space-y-4" aria-hidden="true">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-8 w-4/5" />
        <div className="flex gap-1.5">
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="h-5 w-14 rounded-full" />
        </div>
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-2/3" />
        <Skeleton className="mt-6 h-44 w-full rounded-card" />
      </div>
    </div>
  )
}

function BackLink() {
  const { t } = useTranslation()
  return (
    <Link to="/catalog" className="inline-flex h-6 items-center gap-1 text-sm text-stone-600 transition-colors hover:text-stone-900">
      <IconChevronLeft size={16} />
      {t('portal.product.back')}
    </Link>
  )
}

function Product({ product, initialColor }: { product: ProductDetail; initialColor?: string }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const lang = i18n.language
  const viewer = useViewer()
  const { isSelected, toggle, full, max, error: selectionError } = useSelectionToggle()
  const [variant] = useVariant()
  const groups = byColour(product.assets)
  // Include variant colours that have no photos yet so navigating to them preserves the chosen colour.
  const variantCodes = [...new Set(product.variants.map((v) => v.color.code).filter(Boolean))]
  const colourCodes = [...new Set([...groups.keys(), ...variantCodes])]
  const [colour, setColour] = useState(() => (initialColor && colourCodes.includes(initialColor) ? initialColor : (colourCodes[0] ?? '')))
  const images = groups.get(colour) ?? []
  const [active, setActive] = useState(0)
  const brand = viewer.data?.brands.find((b) => b.id === product.brand_id)
  // The button selects the colour in view; photos without a colour stand for the whole article.
  const refOf = (color: string) => ({ id: product.id, color, colors: colourCodes.filter(Boolean) })
  const selected = isSelected(refOf(colour))
  const colourName = (code: string) => {
    const v = product.variants.find((x) => x.color.code === code)
    return (v && localized(v.color.name, lang)) || code || t('portal.product.allColours')
  }
  // The brand's own colour per colour code, when the node sends it (color.hex).
  const colourHex = (code: string) => swatchHex(product.variants.find((x) => x.color.code === code)?.color.hex)
  // Real swatches when every colour has a distinct hex; when two variants share the same hex
  // (e.g. two off-white stripe combinations), show the colours' own photos so they stay distinct.
  const hexes = colourCodes.map(colourHex)
  const swatches = hexes.every(Boolean) && new Set(hexes).size === hexes.length

  return (
    <div className={LAYOUT}>
      <section aria-label={t('portal.product.images')} className={cx('min-w-0 @5xl:sticky @5xl:self-start', BELOW_HEADER)}>
        <Gallery
          images={images}
          active={active}
          onActive={setActive}
          variant={variant}
          altOf={(a) => localized(a.alt_text, lang) || `${product.style_number} ${colourName(a.color_code ?? '')} ${a.position}`}
        />
      </section>

      <section className={cx('min-w-0 space-y-6 @5xl:sticky @5xl:self-start', BELOW_HEADER)}>
        <div className="space-y-3">
          <p className="text-sm text-stone-500 tabular-nums">{product.style_number}</p>
          <h1 className={PAGE_TITLE}>{localized(product.name, lang)}</h1>
          <div className="flex flex-wrap gap-1.5">
            {brand && <Badge tone="accent">{brand.name}</Badge>}
            {product.item_type && <Badge>{t(`enum.itemType.${product.item_type}`, { defaultValue: humanize(product.item_type) })}</Badge>}
            {product.item_subtype && <Badge>{t(`enum.itemSubtype.${product.item_subtype}`, { defaultValue: humanize(product.item_subtype) })}</Badge>}
            {product.target_group && <Badge>{t(`enum.targetGroup.${product.target_group}`, { defaultValue: humanize(product.target_group) })}</Badge>}
            {product.season && <Badge>{product.season}</Badge>}
            {product.collection && <Badge>{product.collection}</Badge>}
          </div>
          {product.description && <p className="max-w-prose whitespace-pre-line text-sm leading-relaxed text-stone-700">{localized(product.description, lang)}</p>}
        </div>

        {colourCodes.length > 1 && (
          <div className="space-y-2">
            <p id="colour-label" className="text-sm font-medium text-stone-800">
              {t('portal.product.colours')}: <span className="font-normal text-stone-600">{colourName(colour)}</span>
            </p>
            <div role="radiogroup" aria-labelledby="colour-label" className={cx('flex flex-wrap', swatches ? '-ml-1.5 gap-0.5' : 'gap-2')}>
              {colourCodes.map((c) => {
                const on = c === colour
                const hex = colourHex(c)
                const picked = isSelected(refOf(c))
                const label = picked ? `${colourName(c)} (${t('portal.product.inSelection')})` : colourName(c)
                const pick = () => {
                  setColour(c)
                  setActive(0)
                  void navigate({ to: '/products/$id', params: { id: product.id }, search: c ? { color: c } : {}, replace: true, resetScroll: false })
                }
                if (swatches && hex)
                  return (
                    <button key={c} type="button" role="radio" aria-checked={on} aria-label={label} title={label} onClick={pick} className="group/sw relative grid size-10 place-items-center rounded-full transition-[scale] duration-150 active:scale-[0.96]">
                      <Swatch hex={hex} size="lg" className={cx('outline-offset-2 transition-[outline-color] duration-150', on ? 'outline-2 outline-stone-900' : 'outline-2 outline-transparent group-hover/sw:outline-stone-300')} />
                      {picked && <PickedMark />}
                    </button>
                  )
                const thumb = groups.get(c)?.[0]
                return (
                  <button key={c} type="button" role="radio" aria-checked={on} aria-label={label} title={label} onClick={pick} className={cx('img-frame relative block aspect-[3/4] w-14 overflow-hidden border-2 transition-[border-color] duration-150', on ? 'border-stone-900' : 'border-transparent hover:border-stone-300')}>
                    {thumb ? <FadeImg src={thumb.renditions.thumb.url} alt="" className={productImageClass(thumb, 'thumb')} /> : <span className="block p-1 text-xs">{colourName(c)}</span>}
                    {picked && <PickedMark />}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div className="card space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant={selected ? 'secondary' : 'primary'} onClick={() => toggle(refOf(colour))}>
              {selected ? <IconCheck size={16} /> : <IconPlus size={16} />}
              {selected ? t('portal.product.inSelection') : t('portal.product.addToSelection')}
            </Button>
            {product.assets.length > 0 && (
              <DownloadButton variant="secondary" path={`/admin/api/portal/products/${encodeURIComponent(product.id)}/download.zip`} query={{ variant }} fallbackName={`${product.style_number}.zip`}>
                {t('portal.product.downloadAll', { count: product.assets.length })}
              </DownloadButton>
            )}
          </div>
          {full && <Notice tone="warn">{t('portal.catalog.selectionFull', { max })}</Notice>}
          <ErrorNote error={selectionError} />
          <VariantPicker />
          <VariantHelp />
        </div>

        <Details product={product} colourName={colourName} />
        {images.length > 0 && <RightsSummary assets={images} />}
      </section>
      {product.assets.length === 0 && (
        <div className="@5xl:col-span-2">
          <EmptyState title={t('portal.product.noImages')}>{t('portal.product.noImagesHint')}</EmptyState>
        </div>
      )}
    </div>
  )
}

/** On a colour that is in the selection. */
function PickedMark() {
  return (
    <span aria-hidden="true" className="absolute right-0 bottom-0 grid size-4 place-items-center rounded-full bg-accent text-accent-contrast ring-2 ring-white">
      <IconCheck size={10} />
    </span>
  )
}

function RightsSummary({ assets }: { assets: Asset[] }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const usageLine = (a: Asset) => {
    const channels = a.rights.channels.map((c) => t(`enum.channel.${c}`, { defaultValue: humanize(c) })).join(', ') || '—'
    const territories = a.rights.territories?.length ? a.rights.territories.map((c) => countryName(c, lang)).join(', ') : t('portal.product.worldwide')
    return `${channels} · ${territories}`
  }
  const usages = [...new Set(assets.map(usageLine))]
  // oxlint-disable-next-line react/purity
  const now = new Date()
  const embargos = [...new Set(assets.map((a) => a.rights.embargo_until).filter((d): d is string => !!d && new Date(d) > now))]
  const expiries = [...new Set(assets.map((a) => a.rights.expires_at).filter((d): d is string => !!d))]
  const credits = [...new Set(assets.map((a) => a.rights.credit).filter((c): c is string => !!c))]
  const licences = [...new Set(assets.filter((a) => a.rights.license === 'custom' && a.rights.license_text).map((a) => a.rights.license_text!))]
  const anyAiGen = assets.some((a) => a.provenance.ai_generated)
  const anyAiEdit = assets.some((a) => a.provenance.ai_edited)

  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-stone-200 pt-4 text-xs text-stone-600">
      <dt className="font-medium text-stone-500">{t('portal.product.usage')}</dt>
      <dd className="space-y-0.5">
        {usages.map((u) => (
          <p key={u}>{u}</p>
        ))}
      </dd>
      {embargos.length > 0 && (
        <>
          <dt className="font-medium text-amber-700">{t('portal.product.embargo')}</dt>
          <dd className="text-amber-800">{embargos.map((d) => t('portal.product.embargoUntil', { date: formatDate(d, lang, true) })).join(' · ')}</dd>
        </>
      )}
      {expiries.length > 0 && (
        <>
          <dt className="font-medium text-stone-500">{t('portal.product.expires')}</dt>
          <dd>{expiries.map((d) => formatDate(d, lang)).join(' · ')}</dd>
        </>
      )}
      {credits.length > 0 && (
        <>
          <dt className="font-medium text-stone-500">{t('portal.product.credit')}</dt>
          <dd>{credits.join(' · ')}</dd>
        </>
      )}
      {licences.length > 0 && (
        <>
          <dt className="font-medium text-stone-500">{t('portal.product.licence')}</dt>
          <dd className="whitespace-pre-line">{licences.join('\n')}</dd>
        </>
      )}
      {(anyAiGen || anyAiEdit) && (
        <>
          <dt className="font-medium text-sky-700">{t('portal.product.ai')}</dt>
          <dd>{anyAiGen ? t('portal.product.aiGeneratedHelp') : t('portal.product.aiEditedHelp')}</dd>
        </>
      )}
    </dl>
  )
}

function Details({ product, colourName }: { product: ProductDetail; colourName: (c: string) => string }) {
  const { t } = useTranslation()
  const variants = [...product.variants].sort((a, b) => a.color.code.localeCompare(b.color.code))
  const rows = variants.map((v) => ({ ...v, key: v.id, ean: v.gtin_original ?? v.gtin ?? null }))
  return (
    <div className="space-y-6">
      <LabelInfo product={product} />
      {variants.length > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-semibold">{t('portal.product.sizes')}</h2>
          <SizesTable caption={t('portal.product.sizes')} colourName={colourName} rows={rows} measurements={false} />
        </div>
      )}
      <MeasurementsTable rows={rows} colourName={colourName} />
      <FeatureList features={product.features} />
      <AttributeList attributes={product.attributes} />
    </div>
  )
}
