// Collection showcase cards, season switcher and compact drop rail for the retailer catalog.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { FacetValue } from '../../api/types'
import { MAX_RAIL_COLLECTIONS, groupCollectionsBySeason, pickActiveSeason } from '../../lib/collections'
import { formatNumber } from '../../lib/format'
import { collectionMediaQuery, facetsQuery, portalProductsQuery, toPortalFilter } from '../../queries/portal'
import type { CatalogSearch } from '../../router'
import { cx } from '../../ui/controls'
import { Dialog } from '../../ui/feedback'
import { IconArrowRight, IconVideo } from '../../ui/icons'
import { FadeImg, Skeleton } from '../../ui/media'
import { useFacetLabel } from './Filters'

/**
 * Editorial 4:5 collection cards with campaign cover image, video badge and article count.
 * Used on start-page showcases without shifting the catalog grid on filter changes.
 */
export function CollectionShowcase({
  collections,
  onSelect,
}: {
  collections: readonly FacetValue[]
  onSelect: (value: string) => void
}) {
  const { t, i18n } = useTranslation()
  const qc = useQueryClient()
  const label = useFacetLabel()
  const visible = collections.slice(0, MAX_RAIL_COLLECTIONS)
  const warmShowcase = (value: string) => {
    const nextFilter = toPortalFilter({ collection: [value] })
    void qc.prefetchInfiniteQuery(portalProductsQuery(nextFilter))
    void qc.prefetchQuery(facetsQuery(nextFilter))
    void qc.prefetchQuery(collectionMediaQuery(value))
  }
  if (!visible.length) return null
  return (
    <ul
      className={cx(
        'grid grid-cols-2 gap-3 @5xl:gap-4',
        visible.length <= 3 ? '@3xl:grid-cols-3' : visible.length === 4 ? '@3xl:grid-cols-2 @5xl:grid-cols-4' : '@3xl:grid-cols-3 @6xl:grid-cols-6',
      )}
    >
      {visible.map((c) => {
        const name = label(c)
        const hasVideo = (c.video_count ?? 0) > 0
        return (
          <li key={c.value}>
            <button
              type="button"
              onPointerEnter={() => warmShowcase(c.value)}
              onFocus={() => warmShowcase(c.value)}
              onClick={() => onSelect(c.value)}
              className="group relative block aspect-[4/5] w-full overflow-hidden rounded-[var(--radius-image)] border border-stone-200/80 bg-stone-100 text-left shadow-xs transition-[transform,box-shadow] duration-200 hover:shadow-md focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:scale-[0.99]"
            >
              {c.cover_url ? (
                <FadeImg src={c.cover_url} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100" />
              ) : (
                <span aria-hidden="true" className="block size-full bg-gradient-to-br from-stone-200 to-stone-300" />
              )}
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 via-black/30 to-transparent" />
              {hasVideo && (
                <span
                  title={t('portal.collections.videoBadge')}
                  aria-label={t('portal.collections.videoBadge')}
                  className="absolute top-2.5 left-2.5 inline-flex size-7 items-center justify-center rounded-md bg-black/55 text-white backdrop-blur-xs"
                >
                  <IconVideo size={14} />
                </span>
              )}
              <span
                aria-hidden="true"
                className="absolute top-2.5 right-2.5 inline-flex size-7 items-center justify-center rounded-md bg-black/45 text-white backdrop-blur-xs transition-transform duration-150 group-hover:translate-x-0.5"
              >
                <IconArrowRight size={14} />
              </span>
              <span className="absolute inset-x-3.5 bottom-3 block text-snow">
                <span className="block truncate text-base font-semibold leading-tight">{name}</span>
                <span className="mt-0.5 block text-xs text-white/85 tabular-nums">
                  {t('portal.catalog.count', { count: c.count, formatted: formatNumber(c.count, i18n.language) })}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Compact single-row collection rail above the catalog grid: keeps a fixed height
 * while loading and across filter changes so the catalog grid never jumps (CLS = 0).
 */
export function CollectionRail({
  collections,
  loading,
  search,
  onChange,
}: {
  collections: FacetValue[] | undefined
  loading?: boolean
  search: CatalogSearch
  onChange: (next: CatalogSearch) => void
}) {
  const { t, i18n } = useTranslation()
  const qc = useQueryClient()
  const label = useFacetLabel()
  const [seasonPick, setSeasonPick] = useState<{ forCollection: string | undefined; season: string } | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)

  const warmCollection = (value: string | undefined) => {
    const nextFilter = toPortalFilter({ ...search, collection: value ? [value] : undefined })
    void qc.prefetchInfiniteQuery(portalProductsQuery(nextFilter))
    void qc.prefetchQuery(facetsQuery(nextFilter))
    if (value) void qc.prefetchQuery(collectionMediaQuery(value))
  }

  if (loading && !collections) {
    return (
      <div aria-hidden="true" className="flex h-9 min-w-0 flex-1 items-center gap-2 overflow-hidden">
        <Skeleton className="h-9 w-14 rounded-full" />
        <Skeleton className="h-9 w-32 rounded-full" />
        <Skeleton className="h-9 w-28 rounded-full" />
        <Skeleton className="h-9 w-32 rounded-full" />
      </div>
    )
  }

  if (!collections || collections.length < 2) return null

  const { useSeasonTabs, groups } = groupCollectionsBySeason(collections)
  const activeCollection = search.collection?.length === 1 ? search.collection[0] : undefined
  const preferredSeason = seasonPick && seasonPick.forCollection === activeCollection ? seasonPick.season : null
  const activeSeason = pickActiveSeason(groups, activeCollection, preferredSeason)
  const activeGroup = useSeasonTabs ? (groups.find((g) => g.key === activeSeason) ?? groups[0]) : undefined
  const visibleItems = (activeGroup ? activeGroup.items : groups.flatMap((g) => g.items)).slice(0, MAX_RAIL_COLLECTIONS)
  const showAllButton = collections.length > MAX_RAIL_COLLECTIONS || useSeasonTabs

  const selectCollection = (value: string | undefined) => {
    setPickerOpen(false)
    onChange({ ...search, collection: value ? [value] : undefined })
  }

  const seasonLabel = (key: string) => key || t('portal.collections.otherSeason')

  return (
    <div aria-label={t('portal.collections.title')} className="min-w-0 flex-1">
      <div className="flex h-9 items-center gap-2 overflow-x-auto scrollbar-none">
        {useSeasonTabs && (
          <>
            <div className="flex shrink-0 items-center gap-1" role="group" aria-label={t('portal.filters.season')}>
              {groups.map((g) => {
                const on = g.key === activeSeason
                return (
                  <button
                    key={g.key || '__other'}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSeasonPick({ forCollection: activeCollection, season: g.key })}
                    className={cx(
                      'h-8 shrink-0 rounded-full border px-2.5 text-xs font-semibold tracking-wide transition-[color,background-color,border-color,scale] duration-150 active:scale-[0.96]',
                      on ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white text-stone-700 hover:border-stone-500 hover:text-stone-900',
                    )}
                  >
                    {seasonLabel(g.key)}
                  </button>
                )
              })}
            </div>
            <span aria-hidden="true" className="h-5 w-px shrink-0 bg-stone-200" />
          </>
        )}
        <button
          type="button"
          aria-pressed={!activeCollection}
          onPointerEnter={() => warmCollection(undefined)}
          onFocus={() => warmCollection(undefined)}
          onClick={() => selectCollection(undefined)}
          className={cx(
            'inline-flex h-9 shrink-0 items-center rounded-full border px-3.5 text-xs font-medium shadow-xs transition-[color,background-color,border-color,scale] duration-150 active:scale-[0.96]',
            !activeCollection ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white text-stone-700 hover:border-stone-500 hover:text-stone-900',
          )}
        >
          {t('portal.collections.all')}
        </button>
        {visibleItems.map((c) => {
          const on = activeCollection === c.value
          const name = label(c)
          const hasVideo = (c.video_count ?? 0) > 0
          return (
            <button
              key={c.value}
              type="button"
              aria-pressed={on}
              onPointerEnter={() => warmCollection(on ? undefined : c.value)}
              onFocus={() => warmCollection(on ? undefined : c.value)}
              onClick={() => selectCollection(on ? undefined : c.value)}
              className={cx(
                'inline-flex h-9 max-w-60 shrink-0 items-center gap-2 rounded-full border pr-3 text-xs font-medium shadow-xs transition-[color,background-color,border-color,scale] duration-150 active:scale-[0.96]',
                c.cover_url ? 'pl-1.5' : 'pl-3',
                on ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white text-stone-700 hover:border-stone-500 hover:text-stone-900',
              )}
            >
              {c.cover_url && <img src={c.cover_url} alt="" className="size-6 shrink-0 rounded-full object-cover outline-1 -outline-offset-1 outline-black/10" loading="lazy" />}
              <span className="truncate">{name}</span>
              {hasVideo && (
                <span title={t('portal.collections.videoBadge')} aria-label={t('portal.collections.videoBadge')} className={cx('shrink-0', on ? 'text-white/80' : 'text-stone-500')}>
                  <IconVideo size={13} />
                </span>
              )}
              <span className={cx('shrink-0 tabular-nums', on ? 'text-white/75' : 'text-stone-500')}>· {c.count}</span>
            </button>
          )
        })}
        {showAllButton && (
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex h-9 shrink-0 items-center rounded-full border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 shadow-xs transition-[color,background-color,border-color,scale] duration-150 hover:border-stone-500 hover:text-stone-900 active:scale-[0.96]"
          >
            {t('portal.collections.allCount', { count: collections.length })}
          </button>
        )}
      </div>

      <Dialog open={pickerOpen} onClose={() => setPickerOpen(false)} title={t('portal.collections.allCount', { count: collections.length })}>
        <div className="max-h-[65dvh] space-y-5 overflow-y-auto pr-1">
          {groups.map((g) => (
            <section key={g.key || '__other'} className="space-y-2">
              {groups.length > 1 && <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">{seasonLabel(g.key)}</h3>}
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {g.items.map((c) => {
                  const on = activeCollection === c.value
                  return (
                    <li key={c.value}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => selectCollection(c.value)}
                        className={cx(
                          'flex w-full items-center gap-3 rounded-control border p-2 text-left transition-colors',
                          on ? 'border-stone-900 bg-stone-100 text-stone-900' : 'border-stone-200 bg-white text-stone-800 hover:border-stone-400',
                        )}
                      >
                        {c.cover_url && <img src={c.cover_url} alt="" className="size-10 shrink-0 rounded-sm object-cover" loading="lazy" />}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{label(c)}</span>
                          <span className="block text-xs text-stone-500 tabular-nums">
                            {t('portal.catalog.count', { count: c.count, formatted: formatNumber(c.count, i18n.language) })}
                          </span>
                        </span>
                        {(c.video_count ?? 0) > 0 && <IconVideo size={14} className="shrink-0 text-stone-500" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      </Dialog>
    </div>
  )
}
