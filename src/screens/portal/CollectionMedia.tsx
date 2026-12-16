// Optional collection campaign media (campaign film, vertical reels, editorial stills):
// on the catalog page, an editorial bento with the campaign film twice as large on the left
// and a matching 2-row portrait grid of reels & stills beside it. "View all" and the "+N" tile
// navigate to the dedicated Campaign page (/campaign/$collection) instead of opening a popup.
import { useEffect, useState } from 'react'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { CollectionMediaItem, CollectionMediaResponse } from '../../api/types'
import { apiUrl } from '../../api/client'
import { buttonClass, cx } from '../../ui/controls'
import { Dialog } from '../../ui/feedback'
import { IconChevronLeft, IconDownload, IconGrid, IconVideo } from '../../ui/icons'
import { FadeImg } from '../../ui/media'

export function formatDuration(seconds: number | null | undefined): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null
  const s = Math.round(seconds)
  const mins = Math.floor(s / 60)
  const rem = s % 60
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`
}

export async function fetchCollectionMedia(collection: string): Promise<CollectionMediaItem[]> {
  const res = await fetch(apiUrl(`/admin/api/portal/collections/${encodeURIComponent(collection)}/media`), { credentials: 'include' })
  if (res.status === 404 || res.status === 204) return []
  if (!res.ok) return []
  const data = (await res.json().catch(() => null)) as CollectionMediaResponse | null
  return Array.isArray(data?.items) ? data.items : []
}

export function collectionMediaQuery(collection: string) {
  return queryOptions({
    queryKey: ['portal', 'collection-media', collection],
    queryFn: () => fetchCollectionMedia(collection),
    staleTime: 60_000,
    retry: false,
  })
}

export function mediaSummaryCounts(items: CollectionMediaItem[], t: TFunction) {
  const films = items.filter((m) => m.kind === 'film')
  const reels = items.filter((m) => m.kind === 'reel')
  const stills = items.filter((m) => m.kind === 'still')
  const counts = [
    stills.length ? t('portal.tile.images', { count: stills.length }) : null,
    films.length ? t('portal.media.films', { count: films.length }) : null,
    reels.length ? t('portal.media.reelCount', { count: reels.length }) : null,
  ].filter((c): c is string => Boolean(c))
  return { films, reels, stills, all: [...films, ...reels, ...stills], counts }
}

/**
 * Computes the hero bento dimensions from the section width so the 16:9 campaign film stays
 * prominent (~2× taller & wider than a single strip row) while every adjacent portrait tile
 * keeps clean ~4:5 proportions edge-to-edge on any screen from laptop to ultrawide.
 */
function bentoLayout(width: number, hasFilm: boolean, restCount: number): { stacked: boolean; height: number; cols: number; slots: number } {
  if (width > 0 && width < 960) {
    const cols = width < 520 ? 3 : 4
    return { stacked: true, height: 0, cols, slots: hasFilm ? cols * 2 : cols * 2 }
  }
  // Default (SSR / jsdom tests where width is 0): clean 4×2 desktop bento beside the 16:9 film.
  const w = width || 1360
  const height = w >= 2000 ? 432 : w >= 1650 ? 408 : w >= 1240 ? 384 : 336
  const gap = 12
  const tileGap = 10
  if (!hasFilm) {
    const cols = Math.max(4, Math.min(8, Math.round((w + tileGap) / (210 + tileGap))))
    return { stacked: false, height: 0, cols, slots: restCount > cols ? cols : restCount }
  }
  const filmWidth = (height * 16) / 9
  const rightWidth = Math.max(300, w - filmWidth - gap)
  const tileTargetW = (height / 2) * 0.82
  const maxCols = Math.max(3, Math.min(8, Math.round((rightWidth + tileGap) / (tileTargetW + tileGap))))
  const cols = restCount <= 2 ? Math.max(1, restCount) : Math.max(2, Math.min(maxCols, Math.ceil(restCount / 2)))
  return { stacked: false, height, cols, slots: cols * 2 }
}

function useContainerWidth(node: HTMLElement | null): number {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!node || typeof ResizeObserver === 'undefined') return
    const measure = () => setWidth(Math.round(node.getBoundingClientRect().width))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(node)
    return () => ro.disconnect()
  }, [node])
  return width
}

const tileCls =
  'group relative block size-full cursor-pointer overflow-hidden rounded-[var(--radius-image)] outline-1 -outline-offset-1 outline-black/10 scheme-dark:outline-white/12 text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none'
const zoomCls = 'size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100'

export function CollectionMediaSection({ collection }: { collection: string }) {
  const { t } = useTranslation()
  const [sectionEl, setSectionEl] = useState<HTMLElement | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const width = useContainerWidth(sectionEl)
  const query = useQuery(collectionMediaQuery(collection))

  const items = query.data ?? []
  if (!items.length) return null

  const { films, stills, all, counts } = mediaSummaryCounts(items, t)
  const heroFilm = films[0] ?? null
  const rest = heroFilm ? all.slice(1) : all
  const open = (m: CollectionMediaItem) => setActive(all.indexOf(m))
  const layout = bentoLayout(width, !!heroFilm, rest.length)
  const hasOverflow = rest.length > layout.slots
  const visibleRest = hasOverflow ? rest.slice(0, Math.max(1, layout.slots - 1)) : rest
  const overflowCount = rest.length - visibleRest.length
  const overflowPreview = hasOverflow ? rest[visibleRest.length] : null

  return (
    <section ref={setSectionEl} className="space-y-3" aria-labelledby="campaign-media">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="campaign-media" className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className="display text-xl text-stone-900">{t('portal.media.campaign')}</span>
          {counts.length > 0 && <span className="font-sans text-sm font-normal tracking-normal text-stone-500 tabular-nums">{counts.join(' · ')}</span>}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/campaign/$collection" params={{ collection }} className={cx(buttonClass('secondary', 'sm'), 'h-9 px-3')}>
            <IconGrid size={15} />
            {t('common.viewAll')}
          </Link>
          {stills.length > 0 && (
            <a href={apiUrl(`/admin/api/portal/collections/${encodeURIComponent(collection)}/media/zip`)} download className={cx(buttonClass('secondary', 'sm'), 'h-9 px-3')}>
              <IconDownload size={15} />
              {t('portal.media.download')}
            </a>
          )}
        </div>
      </div>

      {heroFilm ? (
        <div className={cx('flex gap-3', layout.stacked ? 'flex-col' : 'flex-row items-stretch')}>
          <div
            className={cx(
              'group relative aspect-[16/9] shrink-0 overflow-hidden rounded-[var(--radius-image)] bg-stone-900 shadow-xs outline-1 -outline-offset-1 outline-black/10 scheme-dark:outline-white/12',
              layout.stacked && 'w-full',
              !rest.length && !layout.stacked && 'w-full max-w-3xl',
            )}
            style={!layout.stacked && rest.length > 0 ? { height: `${layout.height}px` } : undefined}
          >
            <button
              type="button"
              aria-label={`${t('portal.media.play')} ${heroFilm.title || t('portal.media.film')}`}
              onClick={() => open(heroFilm)}
              className="block size-full cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              {heroFilm.poster_url ? <FadeImg src={heroFilm.poster_url} alt="" className={zoomCls} /> : <video src={heroFilm.url} muted playsInline preload="metadata" className="size-full object-cover" />}
              <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
              <span className="absolute inset-x-4 bottom-3.5 flex items-end justify-between gap-3">
                <span className="min-w-0 space-y-1.5 text-snow">
                  {formatDuration(heroFilm.duration_seconds) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-medium backdrop-blur-xs tabular-nums">
                      <IconVideo size={12} />
                      {formatDuration(heroFilm.duration_seconds)}
                    </span>
                  )}
                  <span className="display block truncate text-xl leading-tight @[40rem]:text-2xl">{heroFilm.title || t('portal.media.film')}</span>
                </span>
                <span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-control bg-white/95 px-3.5 text-sm font-medium text-stone-900 shadow-xs transition-[background-color,scale] duration-150 group-hover:bg-white active:scale-[0.96]">
                  <IconVideo size={14} />
                  {t('portal.media.play')}
                </span>
              </span>
            </button>
            {heroFilm.download_url && (
              <a
                href={heroFilm.download_url}
                download
                aria-label={t('portal.jobs.download')}
                title={t('portal.jobs.download')}
                className="absolute top-3 right-3 inline-flex size-9 items-center justify-center rounded-control border border-white/30 bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
              >
                <IconDownload size={15} />
              </a>
            )}
          </div>

          {rest.length > 0 && (
            <ul
              className={cx('grid min-w-0 flex-1 gap-2.5', !layout.stacked && (rest.length > 2 ? 'grid-rows-2' : 'grid-rows-1'))}
              style={{
                gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
                ...(!layout.stacked ? { height: `${layout.height}px` } : {}),
              }}
            >
              {visibleRest.map((item, idx) => (
                <li key={item.id} className={cx('min-h-0 min-w-0', layout.stacked && 'aspect-[4/5]')}>
                  <MediaPreviewTile item={item} idx={idx} onOpen={() => open(item)} />
                </li>
              ))}
              {hasOverflow && (
                <li className={cx('min-h-0 min-w-0', layout.stacked && 'aspect-[4/5]')}>
                  <Link
                    to="/campaign/$collection"
                    params={{ collection }}
                    aria-label={`${t('common.viewAll')} (${all.length})`}
                    className={cx(tileCls, 'bg-stone-900')}
                  >
                    {overflowPreview && <FadeImg src={overflowPreview.poster_url || overflowPreview.url} alt="" loading="lazy" className="size-full scale-105 object-cover object-[50%_20%] opacity-60 blur-[1px] transition-transform duration-300 group-hover:scale-110" />}
                    <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 bg-black/45 px-2 text-center text-snow transition-colors group-hover:bg-black/55">
                      <span className="text-2xl font-semibold tabular-nums">+{overflowCount}</span>
                      <span className="text-xs font-medium text-white/90">{t('common.viewAll')}</span>
                    </span>
                  </Link>
                </li>
              )}
            </ul>
          )}
        </div>
      ) : (
        <ul className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))` }}>
          {visibleRest.map((item, idx) => (
            <li key={item.id} className="aspect-[4/5] min-w-0">
              <MediaPreviewTile item={item} idx={idx} onOpen={() => open(item)} />
            </li>
          ))}
          {hasOverflow && (
            <li className="aspect-[4/5] min-w-0">
              <Link to="/campaign/$collection" params={{ collection }} aria-label={`${t('common.viewAll')} (${all.length})`} className={cx(tileCls, 'bg-stone-900')}>
                {overflowPreview && <FadeImg src={overflowPreview.poster_url || overflowPreview.url} alt="" loading="lazy" className="size-full scale-105 object-cover object-[50%_20%] opacity-60 blur-[1px] transition-transform duration-300 group-hover:scale-110" />}
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 bg-black/45 px-2 text-center text-snow transition-colors group-hover:bg-black/55">
                  <span className="text-2xl font-semibold tabular-nums">+{overflowCount}</span>
                  <span className="text-xs font-medium text-white/90">{t('common.viewAll')}</span>
                </span>
              </Link>
            </li>
          )}
        </ul>
      )}

      <MediaLightbox items={all} index={active} onIndex={setActive} collection={collection} />
    </section>
  )
}

function MediaPreviewTile({ item, idx, onOpen }: { item: CollectionMediaItem; idx: number; onOpen: () => void }) {
  const { t } = useTranslation()
  const isVideo = item.kind !== 'still'
  const dur = formatDuration(item.duration_seconds)
  const fallbackLabel = item.kind === 'still' ? `${t('portal.media.stills')} ${idx + 1}` : item.kind === 'reel' ? `${t('portal.media.reels')} ${idx + 1}` : t('portal.media.film')
  return (
    <button type="button" aria-label={item.title || fallbackLabel} onClick={onOpen} className={cx(tileCls, isVideo ? 'bg-stone-900 shadow-xs' : 'bg-stone-100')}>
      {item.poster_url || !isVideo ? (
        <FadeImg src={item.poster_url || item.url} alt="" loading="lazy" className={zoomCls} />
      ) : (
        <video src={item.url} muted playsInline preload="metadata" className="size-full object-cover" />
      )}
      {isVideo && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/65 to-transparent" />}
      {isVideo && (
        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs tabular-nums">
          <IconVideo size={11} />
          {dur ?? t('portal.media.play')}
        </span>
      )}
    </button>
  )
}

/** Lightbox for a single campaign item with arrow keys, thumbnail strip, and download. */
export function MediaLightbox({
  items,
  index,
  onIndex,
  collection,
}: {
  items: CollectionMediaItem[]
  index: number | null
  onIndex: (i: number | null) => void
  /** When opened from the catalog preview, offers a link to the dedicated campaign page. */
  collection?: string
}) {
  const { t } = useTranslation()
  const item = index === null ? null : items[index]
  const n = items.length
  const go = (step: number) => index !== null && onIndex((index + step + n) % n)

  useEffect(() => {
    if (index === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLVideoElement) return
      if (e.key === 'ArrowRight') onIndex((index + 1) % n)
      else if (e.key === 'ArrowLeft') onIndex((index - 1 + n) % n)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, n, onIndex])

  const arrowCls =
    'absolute top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-stone-800 shadow-sm hover:bg-white focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none'
  return (
    <Dialog
      open={!!item}
      onClose={() => onIndex(null)}
      size="xl"
      title={
        <>
          {item?.title || (item?.kind === 'still' ? t('portal.media.stills') : item?.kind === 'reel' ? t('portal.media.reels') : t('portal.media.film'))}
          <span className="ml-2 text-sm font-normal text-stone-500 tabular-nums">
            {(index ?? 0) + 1} / {n}
          </span>
        </>
      }
      footer={
        collection || item?.download_url ? (
          <>
            {collection && (
              <Link to="/campaign/$collection" params={{ collection }} onClick={() => onIndex(null)} className={buttonClass('secondary')}>
                <IconGrid size={16} />
                {t('common.viewAll')}
              </Link>
            )}
            {item?.download_url && (
              <a href={item.download_url} download className={buttonClass('primary')}>
                <IconDownload size={16} />
                {t('portal.jobs.download')}
              </a>
            )}
          </>
        ) : undefined
      }
    >
      {item && (
        <div className="space-y-4 p-4 @[40rem]:p-5">
          <div className="relative grid place-items-center rounded-control bg-stone-100">
            {item.kind === 'still' ? (
              <img src={item.url} alt={item.title || ''} className="max-h-[68dvh] w-full rounded-control object-contain" />
            ) : (
              <video key={item.id} src={item.url} poster={item.poster_url ?? undefined} controls autoPlay playsInline className="max-h-[68dvh] w-full rounded-control bg-black">
                <track kind="captions" />
              </video>
            )}
            {n > 1 && (
              <>
                <button type="button" className={cx(arrowCls, 'left-3')} onClick={() => go(-1)} aria-label={t('portal.product.previousImage')}>
                  <IconChevronLeft />
                </button>
                <button type="button" className={cx(arrowCls, 'right-3')} onClick={() => go(1)} aria-label={t('portal.product.nextImage')}>
                  <IconChevronLeft className="rotate-180" />
                </button>
              </>
            )}
          </div>
          {n > 1 && (
            <ul className="grid grid-cols-5 gap-2 @[40rem]:grid-cols-8 @5xl:grid-cols-10">
              {items.map((m, i) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onIndex(i)}
                    aria-label={m.title || `${m.kind === 'still' ? t('portal.media.stills') : m.kind === 'reel' ? t('portal.media.reels') : t('portal.media.film')} ${i + 1}`}
                    aria-current={i === index || undefined}
                    className={cx(
                      'relative block aspect-square w-full overflow-hidden rounded-md bg-stone-100 ring-offset-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
                      i === index ? 'ring-2 ring-stone-900' : 'opacity-80 hover:opacity-100',
                    )}
                  >
                    {m.poster_url || m.kind === 'still' ? (
                      <FadeImg src={m.poster_url || m.url} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      <span className="grid size-full place-items-center bg-stone-900 text-white">
                        <IconVideo size={16} />
                      </span>
                    )}
                    {m.kind !== 'still' && (
                      <span aria-hidden="true" className="absolute bottom-1 left-1 rounded-full bg-black/60 p-0.5 text-white">
                        <IconVideo size={10} />
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Dialog>
  )
}
