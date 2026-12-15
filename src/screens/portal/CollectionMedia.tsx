// Optional collection campaign media section (campaign film, vertical reels, editorial stills)
// with built-in Theater playback modal and direct downloads. Lazily loaded per drop.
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

  return (
    <section className="space-y-6 pb-2" aria-label={t('portal.media.film')}>
      {films.map((film) => {
        const dur = formatDuration(film.duration_seconds)
        return (
          <div key={film.id} className="group relative overflow-hidden rounded-[var(--radius-image)] border border-stone-200/80 bg-stone-900 shadow-xs">
            <div className="relative aspect-[16/9] max-h-[30rem] w-full overflow-hidden">
              {film.poster_url ? (
                <FadeImg src={film.poster_url} alt="" className="size-full object-cover object-[50%_20%]" />
              ) : (
                <video src={film.url} muted playsInline preload="metadata" className="size-full object-cover" />
              )}
              <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <div className="absolute inset-x-5 bottom-5 flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1.5 text-snow">
                  {dur && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium backdrop-blur-xs tabular-nums">
                      <IconVideo size={13} />
                      {dur}
                    </span>
                  )}
                  <h2 className="display text-2xl @5xl:text-3xl">{film.title || t('portal.media.film')}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActive(film)}
                    className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-control bg-white/95 px-4 text-sm font-medium text-stone-900 shadow-xs transition-colors hover:bg-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                  >
                    <IconVideo size={15} />
                    {t('portal.media.play')}
                  </button>
                  {film.download_url && (
                    <a
                      href={film.download_url}
                      download
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-control border border-white/40 bg-black/65 px-4 text-sm font-medium text-white backdrop-blur-xs transition-colors hover:bg-black/85 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                    >
                      <IconDownload size={15} />
                      {t('portal.jobs.download')}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      })}

      {reels.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h3 className="display text-xl text-stone-900">
              {t('portal.media.reels')} <span className="text-sm font-sans font-normal text-stone-500 tabular-nums">{reels.length}</span>
            </h3>
          </div>
          <ul className="flex gap-3 overflow-x-auto pb-1">
            {reels.map((reel, idx) => {
              const dur = formatDuration(reel.duration_seconds)
              const label = reel.title || `${t('portal.media.reels')} ${idx + 1}`
              return (
                <li key={reel.id} className="w-44 shrink-0 @5xl:w-52">
                  <button
                    type="button"
                    aria-label={label}
                    onClick={() => setActive(reel)}
                    className="group relative block aspect-[9/16] w-full overflow-hidden rounded-[var(--radius-image)] border border-stone-200/80 bg-stone-900 text-left shadow-xs focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                  >
                    {reel.poster_url ? (
                      <FadeImg src={reel.poster_url} alt="" loading="lazy" className="size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03]" />
                    ) : (
                      <video src={reel.url} muted playsInline preload="metadata" className="size-full object-cover" />
                    )}
                    <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/65 to-transparent" />
                    {dur && (
                      <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs tabular-nums">
                        <IconVideo size={12} />
                        {dur}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {stills.length > 0 && (
        <div className="space-y-3">
          <h3 className="display text-xl text-stone-900">
            {t('portal.media.stills')} <span className="text-sm font-sans font-normal text-stone-500 tabular-nums">{stills.length}</span>
          </h3>
          <ul className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @5xl:grid-cols-6">
            {stills.map((still, idx) => {
              const label = still.title || `${t('portal.media.stills')} ${idx + 1}`
              return (
                <li key={still.id}>
                  <button
                    type="button"
                    aria-label={label}
                    onClick={() => setActive(still)}
                    className="group block aspect-[4/5] w-full overflow-hidden rounded-[var(--radius-image)] border border-stone-200/80 bg-stone-100 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                  >
                    <FadeImg src={still.poster_url || still.url} alt="" loading="lazy" className="size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03]" />
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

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
