// Optional collection campaign media strip (campaign film, vertical reels, editorial stills)
// kept compact in one uniform-height horizontal row so product cards stay above the fold.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { CollectionMediaItem, CollectionMediaResponse } from '../../api/types'
import { apiUrl } from '../../api/client'
import { buttonClass, cx } from '../../ui/controls'
import { Dialog } from '../../ui/feedback'
import { IconDownload, IconVideo } from '../../ui/icons'
import { FadeImg } from '../../ui/media'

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

export function CollectionMediaSection({ collection }: { collection: string }) {
  const { t } = useTranslation()
  const [active, setActive] = useState<CollectionMediaItem | null>(null)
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
  const stripHeight = 'h-40 sm:h-44 @5xl:h-48'

  return (
    <section className="space-y-2" aria-label={t('portal.media.film')}>
      <ul className="flex gap-3 overflow-x-auto pb-1">
        {films.map((film) => {
          const dur = formatDuration(film.duration_seconds)
          const label = film.title || t('portal.media.film')
          return (
            <li key={film.id} className={cx('group relative aspect-[16/9] shrink-0 overflow-hidden rounded-[var(--radius-image)] border border-stone-200/80 bg-stone-900 shadow-xs', stripHeight)}>
              <button
                type="button"
                aria-label={`${t('portal.media.play')} ${label}`}
                onClick={() => setActive(film)}
                className="block size-full cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              >
                {film.poster_url ? (
                  <FadeImg src={film.poster_url} alt="" className="size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03]" />
                ) : (
                  <video src={film.url} muted playsInline preload="metadata" className="size-full object-cover" />
                )}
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
          const label = reel.title || `${t('portal.media.reels')} ${idx + 1}`
          return (
            <li key={reel.id} className={cx('aspect-[9/16] shrink-0', stripHeight)}>
              <button
                type="button"
                aria-label={label}
                onClick={() => setActive(reel)}
                className="group relative block size-full cursor-pointer overflow-hidden rounded-[var(--radius-image)] border border-stone-200/80 bg-stone-900 text-left shadow-xs focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              >
                {reel.poster_url ? (
                  <FadeImg src={reel.poster_url} alt="" loading="lazy" className="size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03]" />
                ) : (
                  <video src={reel.url} muted playsInline preload="metadata" className="size-full object-cover" />
                )}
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

        {stills.map((still, idx) => {
          const label = still.title || `${t('portal.media.stills')} ${idx + 1}`
          return (
            <li key={still.id} className={cx('aspect-[4/5] shrink-0', stripHeight)}>
              <button
                type="button"
                aria-label={label}
                onClick={() => setActive(still)}
                className="group block size-full cursor-pointer overflow-hidden rounded-[var(--radius-image)] border border-stone-200/80 bg-stone-100 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              >
                <FadeImg src={still.poster_url || still.url} alt="" loading="lazy" className="size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03]" />
              </button>
            </li>
          )
        })}
      </ul>

      <Dialog
        open={!!active}
        onClose={() => setActive(null)}
        title={active?.title || (active?.kind === 'still' ? t('portal.media.stills') : t('portal.media.film'))}
        footer={
          active?.download_url ? (
            <a href={active.download_url} download className={cx(buttonClass('primary'), 'h-10 px-4')}>
              <IconDownload size={16} />
              {t('portal.jobs.download')}
            </a>
          ) : undefined
        }
      >
        {active &&
          (active.kind === 'still' ? (
            <img src={active.url} alt={active.title || ''} className="max-h-[70dvh] w-full rounded-control object-contain" />
          ) : (
            <video src={active.url} poster={active.poster_url ?? undefined} controls autoPlay playsInline className="max-h-[70dvh] w-full rounded-control bg-black">
              <track kind="captions" />
            </video>
          ))}
      </Dialog>
    </section>
  )
}
