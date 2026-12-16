// Optional collection campaign media (campaign film, vertical reels, editorial stills): a header
// with the counts and "View all" / "Download campaign", then one compact uniform-height row so
// product cards stay above the fold. Every item opens the full gallery at that item.
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { CollectionMediaItem, CollectionMediaResponse } from '../../api/types'
import { apiUrl } from '../../api/client'
import { buttonClass, cx } from '../../ui/controls'
import { Dialog } from '../../ui/feedback'
import { IconChevronLeft, IconDownload, IconGrid, IconVideo } from '../../ui/icons'
import { FadeImg } from '../../ui/media'

/** Stills shown in the row; the rest sit behind a "+N" tile that opens the gallery. */
const STRIP_STILLS = 6

function formatDuration(seconds: number | null | undefined): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null
  const s = Math.round(seconds)
  const mins = Math.floor(s / 60)
  const rem = s % 60
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`
}

async function fetchCollectionMedia(collection: string): Promise<CollectionMediaItem[]> {
  const res = await fetch(apiUrl(`/admin/api/portal/collections/${encodeURIComponent(collection)}/media`), { credentials: 'include' })
  if (res.status === 404 || res.status === 204) return []
  if (!res.ok) return []
  const data = (await res.json().catch(() => null)) as CollectionMediaResponse | null
  return Array.isArray(data?.items) ? data.items : []
}

const tileCls = 'group relative block size-full cursor-pointer overflow-hidden rounded-[var(--radius-image)] border border-stone-200/80 text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none'
const zoomCls = 'size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03]'

export function CollectionMediaSection({ collection }: { collection: string }) {
  const { t } = useTranslation()
  const [active, setActive] = useState<number | null>(null)
  const query = useQuery({
    queryKey: ['portal', 'collection-media', collection],
    queryFn: () => fetchCollectionMedia(collection),
    staleTime: 60_000,
    retry: false,
  })

  const items = query.data ?? []
  if (!items.length) return null

  const films = items.filter((m) => m.kind === 'film')
  const reels = items.filter((m) => m.kind === 'reel')
  const stills = items.filter((m) => m.kind === 'still')
  // The gallery's order is the row's order: film, reels, stills.
  const all = [...films, ...reels, ...stills]
  const open = (m: CollectionMediaItem) => setActive(all.indexOf(m))
  const more = stills.length - STRIP_STILLS
  const stripHeight = 'h-40 sm:h-44 @5xl:h-48'
  const counts = [
    stills.length ? t('portal.tile.images', { count: stills.length }) : null,
    films.length ? t('portal.media.films', { count: films.length }) : null,
    reels.length ? t('portal.media.reelCount', { count: reels.length }) : null,
  ].filter(Boolean)

  return (
    <section className="space-y-2" aria-labelledby="campaign-media">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="campaign-media" className="text-sm text-stone-600 tabular-nums">
          <span className="font-semibold text-stone-900">{t('portal.media.campaign')}</span>
          {counts.map((c) => ` · ${c}`).join('')}
        </h2>
        <div className="flex flex-wrap gap-2">
          {all.length > STRIP_STILLS && (
            <button type="button" className={buttonClass('secondary', 'sm')} onClick={() => setActive(0)}>
              <IconGrid size={15} />
              {t('common.viewAll')}
            </button>
          )}
          {stills.length > 0 && (
            <a href={apiUrl(`/admin/api/portal/collections/${encodeURIComponent(collection)}/media/zip`)} download className={buttonClass('secondary', 'sm')}>
              <IconDownload size={15} />
              {t('portal.media.download')}
            </a>
          )}
        </div>
      </div>

      <ul className="flex gap-3 overflow-x-auto pb-1">
        {films.map((film) => {
          const dur = formatDuration(film.duration_seconds)
          const label = film.title || t('portal.media.film')
          return (
            <li key={film.id} className={cx('group relative aspect-[16/9] shrink-0 overflow-hidden rounded-[var(--radius-image)] border border-stone-200/80 bg-stone-900 shadow-xs', stripHeight)}>
              <button
                type="button"
                aria-label={`${t('portal.media.play')} ${label}`}
                onClick={() => open(film)}
                className="block size-full cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              >
                {film.poster_url ? <FadeImg src={film.poster_url} alt="" className={zoomCls} /> : <video src={film.url} muted playsInline preload="metadata" className="size-full object-cover" />}
                <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                <span className="absolute inset-x-3 bottom-2.5 flex items-end justify-between gap-2">
                  <span className="min-w-0 space-y-1 text-snow">
                    {dur && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium backdrop-blur-xs tabular-nums">
                        <IconVideo size={11} />
                        {dur}
                      </span>
                    )}
                    <span className="display block truncate text-base leading-tight">{label}</span>
                  </span>
                  <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control bg-white/95 px-2.5 text-xs font-medium text-stone-900 shadow-xs transition-colors group-hover:bg-white">
                    <IconVideo size={13} />
                    {t('portal.media.play')}
                  </span>
                </span>
              </button>
              {film.download_url && (
                <a
                  href={film.download_url}
                  download
                  aria-label={t('portal.jobs.download')}
                  title={t('portal.jobs.download')}
                  className="absolute top-2.5 right-2.5 inline-flex size-8 items-center justify-center rounded-control border border-white/35 bg-black/60 text-white backdrop-blur-xs transition-colors hover:bg-black/85 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                >
                  <IconDownload size={14} />
                </a>
              )}
            </li>
          )
        })}

        {reels.map((reel, idx) => {
          const dur = formatDuration(reel.duration_seconds)
          return (
            <li key={reel.id} className={cx('aspect-[9/16] shrink-0', stripHeight)}>
              <button type="button" aria-label={reel.title || `${t('portal.media.reels')} ${idx + 1}`} onClick={() => open(reel)} className={cx(tileCls, 'bg-stone-900 shadow-xs')}>
                {reel.poster_url ? <FadeImg src={reel.poster_url} alt="" loading="lazy" className={zoomCls} /> : <video src={reel.url} muted playsInline preload="metadata" className="size-full object-cover" />}
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/65 to-transparent" />
                {dur && (
                  <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs tabular-nums">
                    <IconVideo size={11} />
                    {dur}
                  </span>
                )}
              </button>
            </li>
          )
        })}

        {stills.slice(0, STRIP_STILLS).map((still, idx) => (
          <li key={still.id} className={cx('aspect-[4/5] shrink-0', stripHeight)}>
            <button type="button" aria-label={still.title || `${t('portal.media.stills')} ${idx + 1}`} onClick={() => open(still)} className={cx(tileCls, 'bg-stone-100')}>
              <FadeImg src={still.poster_url || still.url} alt="" loading="lazy" className={zoomCls} />
            </button>
          </li>
        ))}

        {more > 0 && (
          <li className={cx('aspect-[4/5] shrink-0', stripHeight)}>
            <button
              type="button"
              aria-label={`${t('common.viewAll')} (${stills.length})`}
              onClick={() => open(stills[STRIP_STILLS])}
              className={cx(tileCls, 'grid place-items-center bg-stone-100 text-2xl font-semibold text-stone-700 tabular-nums hover:bg-stone-200')}
            >
              +{more}
            </button>
          </li>
        )}
      </ul>

      <Gallery items={all} index={active} onIndex={setActive} />
    </section>
  )
}

/** Every campaign item, large, with arrow keys, a thumbnail grid and a download per item. */
function Gallery({ items, index, onIndex }: { items: CollectionMediaItem[]; index: number | null; onIndex: (i: number | null) => void }) {
  const { t } = useTranslation()
  const item = index === null ? null : items[index]
  const n = items.length
  const go = (step: number) => index !== null && onIndex((index + step + n) % n)

  // Arrow keys anywhere in the open gallery, except inside a playing video's own controls.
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

  const arrowCls = 'absolute top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-stone-800 shadow-sm hover:bg-white focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none'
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
        item?.download_url ? (
          <a href={item.download_url} download className={buttonClass('primary')}>
            <IconDownload size={16} />
            {t('portal.jobs.download')}
          </a>
        ) : undefined
      }
    >
      {item && (
        <div className="space-y-4 p-4 @[40rem]:p-5">
          <div className="relative grid place-items-center rounded-control bg-stone-100">
            {item.kind === 'still' ? (
              <img src={item.url} alt={item.title || ''} className="max-h-[62dvh] w-full rounded-control object-contain" />
            ) : (
              <video key={item.id} src={item.url} poster={item.poster_url ?? undefined} controls autoPlay playsInline className="max-h-[62dvh] w-full rounded-control bg-black">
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
                    className={cx('relative block aspect-square w-full overflow-hidden rounded-md bg-stone-100 ring-offset-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none', i === index ? 'ring-2 ring-stone-900' : 'opacity-80 hover:opacity-100')}
                  >
                    {m.poster_url || m.kind === 'still' ? <FadeImg src={m.poster_url || m.url} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center bg-stone-900 text-white"><IconVideo size={16} /></span>}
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
