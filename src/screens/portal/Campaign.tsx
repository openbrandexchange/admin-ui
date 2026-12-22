// Dedicated campaign page for a collection (/campaign/$collection): full-width editorial
// showcase on clean surface panels where the campaign film and every vertical reel play inline
// directly on click (no video popup), plus full-width stills with per-item downloads.
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import type { CollectionMediaItem } from '../../api/types'
import { apiUrl } from '../../api/client'
import { PAGE_TITLE } from '../../shell/layout'
import { Segmented, buttonClass, cx } from '../../ui/controls'
import { EmptyState, ErrorNote } from '../../ui/feedback'
import { IconChevronLeft, IconDownload, IconVideo } from '../../ui/icons'
import { FadeImg, Skeleton } from '../../ui/media'
import { useSelectionToggle } from '../../queries/portal'
import { MediaLightbox, collectionMediaQuery, formatDuration, mediaSummaryCounts } from './CollectionMedia'

type MediaTab = 'all' | 'film' | 'reel' | 'still'

const surfaceCls = 'rounded-[var(--radius-card)] border border-stone-200/80 bg-white p-4 shadow-xs @[40rem]:p-6'

export function CampaignScreen() {
  const { t } = useTranslation()
  const { collection } = useParams({ from: '/portal/campaign/$collection' })
  const { play } = useSearch({ from: '/portal/campaign/$collection' })
  const query = useQuery(collectionMediaQuery(collection))
  const { isSelected, toggle } = useSelectionToggle()
  const [tab, setTab] = useState<MediaTab>('all')
  // One active inline video (campaign film or reel) at a time; pre-seeded when arriving via `?play=`.
  const [playingId, setPlayingId] = useState<string | null>(play ?? null)
  const [activeStill, setActiveStill] = useState<number | null>(null)

  const items = query.data ?? []
  const { films, reels, stills, all, counts } = mediaSummaryCounts(items, t)

  const availableTabs: { value: MediaTab; label: string }[] = [
    { value: 'all', label: t('portal.collections.all') },
    ...(films.length ? [{ value: 'film' as const, label: t('portal.media.film') }] : []),
    ...(reels.length ? [{ value: 'reel' as const, label: t('portal.media.reels') }] : []),
    ...(stills.length ? [{ value: 'still' as const, label: t('portal.media.stills') }] : []),
  ]
  const activeTab = availableTabs.some((o) => o.value === tab) ? tab : 'all'
  const showFilms = films.length > 0 && (activeTab === 'all' || activeTab === 'film')
  const showReels = reels.length > 0 && (activeTab === 'all' || activeTab === 'reel')
  const showStills = stills.length > 0 && (activeTab === 'all' || activeTab === 'still')
  // On wide screens in "All" view, pair a single campaign film with up to 4 reels side-by-side
  // so both videos and the start of the stills gallery stay comfortably above the fold.
  const pairFilmAndReels = activeTab === 'all' && films.length === 1 && reels.length > 0 && reels.length <= 4

  const singleDownloadUrl = stills.length > 0 ? apiUrl(`/admin/api/portal/collections/${encodeURIComponent(collection)}/media/zip`) : films[0]?.download_url ?? null

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link to="/catalog" search={{ collection: [collection] }} className="inline-flex h-6 items-center gap-1 text-sm text-stone-600 transition-colors hover:text-stone-900">
          <IconChevronLeft size={16} />
          {t('portal.product.back')}
        </Link>

        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="space-y-1">
            <h1 className={PAGE_TITLE}>{collection}</h1>
            <p className="font-sans text-sm text-stone-500 tabular-nums">
              {t('portal.media.campaign')}
              {counts.length > 0 && ` · ${counts.join(' · ')}`}
            </p>
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-3">
            {availableTabs.length > 2 && (
              <div className="max-w-full overflow-x-auto scrollbar-none">
                <Segmented label={t('portal.media.campaign')} value={activeTab} onChange={setTab} options={availableTabs} />
              </div>
            )}
            {singleDownloadUrl && (
              <a href={singleDownloadUrl} download className={buttonClass('primary')}>
                <IconDownload size={16} />
                {t('portal.media.download')}
              </a>
            )}
          </div>
        </div>
      </div>

      {query.isPending ? (
        <CampaignSkeleton />
      ) : query.isError ? (
        <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
      ) : !all.length ? (
        <EmptyState
          title={t('portal.catalog.emptyTitle')}
          action={
            <Link to="/catalog" search={{ collection: [collection] }} className="text-sm font-medium text-accent-strong underline underline-offset-4">
              {t('portal.product.back')}
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          {pairFilmAndReels ? (
            <div
              className={cx(
                surfaceCls,
                'grid gap-6 @7xl:gap-8',
                reels.length === 1
                  ? '@5xl:grid-cols-[minmax(0,2.8fr)_minmax(0,1fr)]'
                  : reels.length === 2
                    ? '@5xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]'
                    : reels.length === 3
                      ? '@5xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]'
                      : '@5xl:grid-cols-[minmax(0,0.82fr)_minmax(0,1fr)]',
              )}
            >
              <section className="flex min-w-0 flex-col gap-3" aria-labelledby="campaign-films-heading">
                <div className="flex h-9 items-center justify-between gap-3">
                  <h2 id="campaign-films-heading" className="display text-2xl text-stone-900">
                    {t('portal.media.film')}
                  </h2>
                  {films[0].download_url && (
                    <a href={films[0].download_url} download className={cx(buttonClass('secondary', 'sm'), 'h-9 px-3')}>
                      <IconDownload size={15} />
                      {t('portal.jobs.download')}
                    </a>
                  )}
                </div>
                <FilmCard film={films[0]} playing={playingId === films[0].id} autoFocusPlay={play === films[0].id} onPlay={() => setPlayingId(films[0].id)} />
              </section>

              <section className="flex min-w-0 flex-col gap-3" aria-labelledby="campaign-reels-heading">
                <div className="flex h-9 items-center gap-2.5">
                  <h2 id="campaign-reels-heading" className="display text-2xl text-stone-900">
                    {t('portal.media.reels')}
                  </h2>
                  <span className="font-sans text-sm text-stone-500 tabular-nums">{t('portal.media.reelCount', { count: reels.length })}</span>
                </div>
                <ul
                  className={cx(
                    'grid flex-1 gap-3',
                    reels.length === 1 ? 'grid-cols-1 max-w-xs' : reels.length === 2 ? 'grid-cols-2' : reels.length === 3 ? 'grid-cols-3' : 'grid-cols-2 @[36rem]:grid-cols-4',
                  )}
                >
                  {reels.map((reel, idx) => (
                    <ReelCard key={reel.id} reel={reel} idx={idx} playing={playingId === reel.id} autoFocusPlay={play === reel.id} onPlay={() => setPlayingId(reel.id)} />
                  ))}
                </ul>
              </section>
            </div>
          ) : (
            <>
              {showFilms && (
                <section className={cx(surfaceCls, 'space-y-4')} aria-labelledby="campaign-films-heading">
                  <h2 id="campaign-films-heading" className="display text-2xl text-stone-900">
                    {t('portal.media.film')}
                  </h2>
                  <div className={cx('grid gap-5', films.length > 1 ? '@5xl:grid-cols-2' : 'max-w-4xl')}>
                    {films.map((film) => (
                      <div key={film.id} className="space-y-2.5">
                        <FilmCard film={film} playing={playingId === film.id} autoFocusPlay={play === film.id} onPlay={() => setPlayingId(film.id)} />
                        {film.download_url && (
                          <div className="flex justify-end">
                            <a href={film.download_url} download className={cx(buttonClass('secondary', 'sm'), 'h-9 px-3')}>
                              <IconDownload size={15} />
                              {t('portal.jobs.download')}
                            </a>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {showReels && (
                <section className={cx(surfaceCls, 'space-y-4')} aria-labelledby="campaign-reels-heading">
                  <div className="flex items-baseline gap-2.5">
                    <h2 id="campaign-reels-heading" className="display text-2xl text-stone-900">
                      {t('portal.media.reels')}
                    </h2>
                    <span className="font-sans text-sm text-stone-500 tabular-nums">{t('portal.media.reelCount', { count: reels.length })}</span>
                  </div>
                  <ul className="grid grid-cols-2 gap-3 @[36rem]:grid-cols-3 @5xl:grid-cols-4 @7xl:grid-cols-5 @[104rem]:grid-cols-6 @5xl:gap-4">
                    {reels.map((reel, idx) => (
                      <ReelCard key={reel.id} reel={reel} idx={idx} playing={playingId === reel.id} onPlay={() => setPlayingId(reel.id)} />
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          {showStills && (
            <section className={cx(surfaceCls, 'space-y-4')} aria-labelledby="campaign-stills-heading">
              <div className="flex items-baseline gap-2.5">
                <h2 id="campaign-stills-heading" className="display text-2xl text-stone-900">
                  {t('portal.media.stills')}
                </h2>
                <span className="font-sans text-sm text-stone-500 tabular-nums">{t('portal.tile.images', { count: stills.length })}</span>
              </div>
              <ul className="grid grid-cols-2 gap-3 @[36rem]:grid-cols-3 @5xl:grid-cols-4 @7xl:grid-cols-5 @[104rem]:grid-cols-6 @[132rem]:grid-cols-7 @5xl:gap-4">
                {stills.map((still, idx) => {
                  const label = still.title || `${t('portal.media.stills')} ${idx + 1}`
                  const nArticles = still.articles?.length ?? 0
                  return (
                    <li key={still.id} className="img-surface group relative aspect-[4/5] overflow-hidden rounded-[var(--radius-image)] bg-stone-100 outline-1 -outline-offset-1 outline-black/10 scheme-dark:outline-white/12">
                      <button
                        type="button"
                        aria-label={label}
                        onClick={() => setActiveStill(idx)}
                        className="block size-full cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                      >
                        <FadeImg src={still.poster_url || still.url} alt="" loading="lazy" className="size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100" />
                      </button>
                      {nArticles > 0 && (
                        <span className="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs tabular-nums">
                          {t('portal.catalog.count', { count: nArticles, formatted: String(nArticles) })}
                        </span>
                      )}
                      {still.download_url && (
                        <a
                          href={still.download_url}
                          download
                          aria-label={`${t('portal.jobs.download')} ${label}`}
                          title={t('portal.jobs.download')}
                          className="absolute top-2.5 right-2.5 inline-flex size-9 items-center justify-center rounded-control border border-white/30 bg-black/55 text-white opacity-0 backdrop-blur-xs transition-[opacity,background-color] duration-150 hover:bg-black/80 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                        >
                          <IconDownload size={15} />
                        </a>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </div>
      )}

      <MediaLightbox items={stills} index={activeStill} onIndex={setActiveStill} isSelected={isSelected} onToggle={toggle} />
    </div>
  )
}

/**
 * Inline `<video>` player that attempts playback immediately when activated, falls back to muted
 * autoplay if the browser blocks unmuted playback after client-side navigation, and scrolls the
 * clicked video into view on narrow screens when arriving via `?play=`.
 */
function InlineVideo({ item, className, scrollIntoView }: { item: CollectionMediaItem; className: string; scrollIntoView?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (scrollIntoView && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
    const p = el.play?.()
    if (p && typeof p.catch === 'function') {
      void p.catch(() => {
        el.muted = true
        void el.play?.().catch(() => {})
      })
    }
  }, [item.id, scrollIntoView])
  return (
    <video ref={ref} key={item.id} src={item.url} poster={item.poster_url ?? undefined} controls autoPlay playsInline className={className}>
      <track kind="captions" />
    </video>
  )
}

function FilmCard({ film, playing, autoFocusPlay, onPlay }: { film: CollectionMediaItem; playing: boolean; autoFocusPlay?: boolean; onPlay: () => void }) {
  const { t } = useTranslation()
  const dur = formatDuration(film.duration_seconds)
  const label = film.title || t('portal.media.film')
  return (
    <div className="group relative aspect-[16/9] overflow-hidden rounded-[var(--radius-image)] bg-stone-900 shadow-sm outline-1 -outline-offset-1 outline-black/10 scheme-dark:outline-white/12">
      {playing ? (
        <InlineVideo item={film} scrollIntoView={autoFocusPlay} className="size-full bg-black object-contain" />
      ) : (
        <button type="button" aria-label={`${t('portal.media.play')} ${label}`} onClick={onPlay} className="block size-full cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none">
          {film.poster_url ? (
            <FadeImg src={film.poster_url} alt="" className="size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:group-hover:scale-100" />
          ) : (
            <video src={film.url} muted playsInline preload="metadata" className="size-full object-cover" />
          )}
          <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
          <span className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-4 @[40rem]:inset-x-5">
            <span className="min-w-0 space-y-1.5 text-snow">
              {dur && (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-medium backdrop-blur-xs tabular-nums">
                  <IconVideo size={12} />
                  {dur}
                </span>
              )}
              <span className="display block truncate text-xl leading-tight @[40rem]:text-2xl">{label}</span>
            </span>
            <span className="inline-flex h-10 shrink-0 items-center gap-2 rounded-control bg-white/95 px-4 text-sm font-medium text-stone-900 shadow-xs transition-[background-color,scale] duration-150 group-hover:bg-white active:scale-[0.96]">
              <IconVideo size={15} />
              {t('portal.media.play')}
            </span>
          </span>
        </button>
      )}
    </div>
  )
}

function ReelCard({ reel, idx, playing, autoFocusPlay, onPlay }: { reel: CollectionMediaItem; idx: number; playing: boolean; autoFocusPlay?: boolean; onPlay: () => void }) {
  const { t } = useTranslation()
  const dur = formatDuration(reel.duration_seconds)
  const label = reel.title || `${t('portal.media.reels')} ${idx + 1}`
  return (
    <li className="group relative aspect-[9/16] overflow-hidden rounded-[var(--radius-image)] bg-stone-900 shadow-xs outline-1 -outline-offset-1 outline-black/10 scheme-dark:outline-white/12">
      {playing ? (
        <InlineVideo item={reel} scrollIntoView={autoFocusPlay} className="size-full bg-black object-cover" />
      ) : (
        <button type="button" aria-label={label} onClick={onPlay} className="block size-full cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none">
          {reel.poster_url ? (
            <FadeImg src={reel.poster_url} alt="" loading="lazy" className="size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100" />
          ) : (
            <video src={reel.url} muted playsInline preload="metadata" className="size-full object-cover" />
          )}
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/70 to-transparent" />
          <span className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-medium text-white backdrop-blur-xs tabular-nums">
              <IconVideo size={11} />
              {dur ?? t('portal.media.play')}
            </span>
          </span>
        </button>
      )}
      {reel.download_url && (
        <a
          href={reel.download_url}
          download
          aria-label={`${t('portal.jobs.download')} ${label}`}
          title={t('portal.jobs.download')}
          className="absolute top-2.5 right-2.5 inline-flex size-9 items-center justify-center rounded-control border border-white/30 bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
        >
          <IconDownload size={15} />
        </a>
      )}
    </li>
  )
}

function CampaignSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="space-y-6" role="status" aria-label={t('common.loading')}>
      <div className={surfaceCls}>
        <Skeleton className="aspect-[16/9] max-w-4xl rounded-[var(--radius-image)]" />
      </div>
      <div className={cx(surfaceCls, 'grid grid-cols-2 gap-3 @[36rem]:grid-cols-3 @5xl:grid-cols-4 @7xl:grid-cols-5 @[104rem]:grid-cols-6 @5xl:gap-4')}>
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="aspect-[4/5] rounded-[var(--radius-image)]" />
        ))}
      </div>
    </div>
  )
}
