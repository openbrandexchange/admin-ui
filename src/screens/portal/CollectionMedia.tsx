// Optional collection campaign media (campaign film, vertical reels, editorial stills):
// on the catalog page, an editorial surface card with the campaign film twice as large on the left
// and a matching 2-row portrait grid of reels & stills beside it. Every tile and "View all"
// navigates directly to the dedicated Campaign page (/campaign/$collection) — no catalog popup.
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { CollectionMediaArticle, CollectionMediaItem } from '../../api/types'
import { apiUrl } from '../../api/client'
import { localized } from '../../lib/localized'
import { selectionKey, type ColorRef } from '../../lib/selection'
import { collectionMediaQuery } from '../../queries/portal'
import { buttonClass, cx } from '../../ui/controls'
import { Dialog } from '../../ui/feedback'
import { IconCheck, IconChevronLeft, IconDownload, IconGrid, IconImage, IconPlus, IconVideo } from '../../ui/icons'
import { FadeImg } from '../../ui/media'

export { collectionMediaQuery }

export function formatDuration(seconds: number | null | undefined): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null
  const s = Math.round(seconds)
  const mins = Math.floor(s / 60)
  const rem = s % 60
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`
}

export function mediaSummaryCounts(items: CollectionMediaItem[], t: TFunction) {
  const films = items.filter((m) => m.kind === 'film')
  const reels = items.filter((m) => m.kind === 'reel')
  const stills = items.filter((m) => m.kind === 'still')
  const all = [...films, ...reels, ...stills]
  const counts = [
    stills.length ? t('portal.tile.images', { count: stills.length }) : null,
    films.length ? t('portal.media.films', { count: films.length }) : null,
    reels.length ? t('portal.media.reelCount', { count: reels.length }) : null,
  ].filter(Boolean) as string[]
  return { films, reels, stills, all, counts }
}

/**
 * Computes the hero-bento geometry from the section's real pixel width so the 16:9 campaign film
 * sits ~2x taller and wider on the left while a 2-row portrait grid fills the remaining width
 * with natural ~4:5 proportions and zero distortion across desktop and ultrawide screens.
 */
function bentoLayout(width: number, hasFilm: boolean, restCount: number): { stacked: boolean; height: number; cols: number; slots: number } {
  if (width > 0 && width < 960) {
    const cols = width < 520 ? 3 : 4
    return { stacked: true, height: 0, cols, slots: cols * 2 }
  }
  // Default (SSR / jsdom tests where width is 0): clean 4×2 desktop bento beside the 16:9 film.
  const w = width ? Math.max(320, width - 40) : 1360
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
  'group relative block size-full overflow-hidden rounded-[var(--radius-image)] outline-1 -outline-offset-1 outline-black/10 scheme-dark:outline-white/12 text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none'
const zoomCls = 'size-full object-cover object-[50%_20%] transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100'

export function CollectionMediaSection({ collection }: { collection: string }) {
  const { t } = useTranslation()
  const [sectionEl, setSectionEl] = useState<HTMLElement | null>(null)
  const width = useContainerWidth(sectionEl)
  const query = useQuery(collectionMediaQuery(collection))

  const items = query.data ?? []
  if (!items.length) return null

  const { films, stills, all, counts } = mediaSummaryCounts(items, t)
  const heroFilm = films[0] ?? null
  const rest = heroFilm ? all.slice(1) : all
  const layout = bentoLayout(width, !!heroFilm, rest.length)
  const hasOverflow = rest.length > layout.slots
  const visibleRest = hasOverflow ? rest.slice(0, Math.max(1, layout.slots - 1)) : rest
  const overflowCount = rest.length - visibleRest.length
  const overflowPreview = hasOverflow ? rest[visibleRest.length] : null

  return (
    <section
      ref={setSectionEl}
      className="space-y-3.5 rounded-[var(--radius-card)] border border-stone-200/80 bg-white p-4 shadow-xs @[40rem]:p-5"
      aria-labelledby="campaign-media"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="campaign-media" className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className="display text-xl text-stone-900">{t('portal.media.campaign')}</span>
          {counts.length > 0 && <span className="font-sans text-sm font-normal tracking-normal text-stone-500 tabular-nums">{counts.join(' · ')}</span>}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/campaign/$collection" params={{ collection }} className={cx(buttonClass('secondary', 'sm'), 'h-9 px-2.5 text-xs @[30rem]:px-3 @[30rem]:text-sm')}>
            <IconGrid size={15} />
            {t('common.viewAll')}
          </Link>
          {stills.length > 0 && (
            <a href={apiUrl(`/admin/api/portal/collections/${encodeURIComponent(collection)}/media/zip`)} download className={cx(buttonClass('secondary', 'sm'), 'h-9 px-2.5 text-xs @[30rem]:px-3 @[30rem]:text-sm')}>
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
            <Link
              to="/campaign/$collection"
              params={{ collection }}
              search={{ play: heroFilm.id }}
              aria-label={`${t('portal.media.play')} ${heroFilm.title || t('portal.media.film')}`}
              className="block size-full text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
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
            </Link>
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
              className="grid min-w-0 flex-1 gap-2.5"
              style={{
                gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
                gridTemplateRows: layout.stacked ? undefined : 'repeat(2, minmax(0, 1fr))',
                height: layout.stacked ? undefined : `${layout.height}px`,
              }}
            >
              {visibleRest.map((m, idx) => (
                <li key={m.id} className={cx('min-h-0 min-w-0', layout.stacked && 'aspect-[4/5]')}>
                  <BentoTile item={m} idx={idx} collection={collection} />
                </li>
              ))}
              {hasOverflow && (
                <li className={cx('min-h-0 min-w-0', layout.stacked && 'aspect-[4/5]')}>
                  <OverflowTile collection={collection} preview={overflowPreview} count={overflowCount} />
                </li>
              )}
            </ul>
          )}
        </div>
      ) : (
        <ul className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))` }}>
          {visibleRest.map((m, idx) => (
            <li key={m.id} className="aspect-[4/5] min-w-0">
              <BentoTile item={m} idx={idx} collection={collection} />
            </li>
          ))}
          {hasOverflow && (
            <li className="aspect-[4/5] min-w-0">
              <OverflowTile collection={collection} preview={overflowPreview} count={overflowCount} />
            </li>
          )}
        </ul>
      )}
    </section>
  )
}

function BentoTile({ item, idx, collection }: { item: CollectionMediaItem; idx: number; collection: string }) {
  const { t } = useTranslation()
  const isVideo = item.kind === 'film' || item.kind === 'reel'
  const dur = isVideo ? formatDuration(item.duration_seconds) : null
  const label = item.title || (item.kind === 'reel' ? `${t('portal.media.reels')} ${idx + 1}` : item.kind === 'film' ? t('portal.media.film') : `${t('portal.media.stills')} ${idx + 1}`)
  return (
    <Link
      to="/campaign/$collection"
      params={{ collection }}
      search={isVideo ? { play: item.id } : undefined}
      aria-label={label}
      className={cx(tileCls, isVideo ? 'bg-stone-900' : 'img-surface bg-stone-100')}
    >
      {item.poster_url || !isVideo ? (
        <FadeImg src={item.poster_url || item.url} alt="" loading="lazy" className={zoomCls} />
      ) : (
        <video src={item.url} muted playsInline preload="metadata" className="size-full object-cover" />
      )}
      {isVideo && (
        <>
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs tabular-nums">
            <IconVideo size={11} />
            {dur ?? t('portal.media.play')}
          </span>
        </>
      )}
    </Link>
  )
}

function OverflowTile({ collection, preview, count }: { collection: string; preview: CollectionMediaItem | null; count: number }) {
  const { t } = useTranslation()
  return (
    <Link
      to="/campaign/$collection"
      params={{ collection }}
      aria-label={`${t('common.viewAll')} (+${count})`}
      className={cx(tileCls, 'bg-stone-900')}
    >
      {preview && (preview.poster_url || preview.kind === 'still') && (
        <FadeImg src={preview.poster_url || preview.url} alt="" loading="lazy" className="size-full scale-105 object-cover object-[50%_20%] brightness-60 transition-transform duration-300 group-hover:scale-110 motion-reduce:group-hover:scale-105" />
      )}
      <span aria-hidden="true" className="absolute inset-0 bg-black/45 backdrop-blur-[2px] transition-colors duration-200 group-hover:bg-black/55" />
      <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-2 text-center text-white">
        <span className="text-xl font-semibold leading-none tabular-nums">+{count}</span>
        <span className="text-xs font-medium text-white/90">{t('common.viewAll')}</span>
      </span>
    </Link>
  )
}

function mediaArticleColor(a: CollectionMediaArticle, lang: string): string | null {
  if (!a.color_name) return a.color_code ?? null
  if (typeof a.color_name === 'string') return a.color_name
  return localized(a.color_name, lang) || a.color_code || null
}

export function MediaLightbox({
  items,
  index,
  onIndex,
  isSelected,
  onToggle,
}: {
  items: CollectionMediaItem[]
  index: number | null
  onIndex: (i: number | null) => void
  isSelected?: (ref: ColorRef) => boolean
  onToggle?: (ref: ColorRef) => void
}) {
  const { t, i18n } = useTranslation()
  const item = index !== null ? items[index] : null
  const articles = item?.articles ?? []
  const prev = () => index !== null && index > 0 && onIndex(index - 1)
  const next = () => index !== null && index < items.length - 1 && onIndex(index + 1)

  useEffect(() => {
    if (index === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1)
      if (e.key === 'ArrowRight' && index < items.length - 1) onIndex(index + 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, items.length, onIndex])

  return (
    <Dialog open={!!item} onClose={() => onIndex(null)} title={item?.title || t('portal.media.campaign')} size="xl" hideTitle>
      {item && (
        <div className="flex flex-col bg-stone-950 text-white">
          <div className={cx('flex min-h-[60dvh] flex-col', articles.length > 0 && '@5xl:flex-row')}>
            <div className="relative flex flex-1 max-h-[78dvh] items-center justify-center p-4">
              {item.kind === 'still' ? (
                <img src={item.url} alt={item.title || ''} className="max-h-[74dvh] max-w-full rounded-[var(--radius-image)] object-contain" />
              ) : (
                <video key={item.id} src={item.url} poster={item.poster_url ?? undefined} controls autoPlay playsInline className="max-h-[74dvh] max-w-full rounded-[var(--radius-image)] bg-black">
                  <track kind="captions" />
                </video>
              )}
              {index !== null && index > 0 && (
                <button
                  type="button"
                  aria-label={t('portal.product.previousImage')}
                  onClick={prev}
                  className="absolute top-1/2 left-3 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/80"
                >
                  <IconChevronLeft size={20} />
                </button>
              )}
              {index !== null && index < items.length - 1 && (
                <button
                  type="button"
                  aria-label={t('portal.product.nextImage')}
                  onClick={next}
                  className="absolute top-1/2 right-3 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-black/80"
                >
                  <IconChevronLeft size={20} className="rotate-180" />
                </button>
              )}
            </div>

            {articles.length > 0 && (
              <aside aria-label={t('portal.catalog.results')} className="flex max-h-[74dvh] w-full shrink-0 flex-col border-t border-white/10 bg-stone-900 @5xl:max-w-xs">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                  <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-white/75">{t('portal.catalog.results')}</h3>
                  <span className="text-xs text-white/65 tabular-nums">{articles.length}</span>
                </div>
                <ul className="space-y-1 overflow-y-auto p-2">
                  {articles.map((a) => {
                    const name = localized(a.name, i18n.language) || a.style_number
                    const color = mediaArticleColor(a, i18n.language)
                    const ref = { id: a.product_id, color: a.color_code }
                    const inSelection = !!isSelected?.(ref)
                    return (
                      <li key={selectionKey(a.product_id, a.color_code)} className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-white/20">
                        <Link
                          to="/products/$id"
                          params={{ id: a.product_id }}
                          search={a.color_code ? { color: a.color_code } : undefined}
                          onClick={() => onIndex(null)}
                          className="flex min-w-0 flex-1 items-center gap-3 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                        >
                          <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-sm bg-white/10">
                            {a.thumb_url ? <FadeImg src={a.thumb_url} alt="" className="size-full object-cover" /> : <IconImage size={16} className="text-white/65" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-white">{name}</span>
                            <span className="block truncate text-xs text-white/65 tabular-nums">
                              {a.style_number}
                              {color ? ` · ${color}` : ''}
                            </span>
                          </span>
                        </Link>
                        {onToggle && (
                          <button
                            type="button"
                            aria-pressed={inSelection}
                            aria-label={`${inSelection ? t('portal.product.inSelection') : t('portal.product.addToSelection')}: ${name}`}
                            title={inSelection ? t('portal.product.inSelection') : t('portal.product.addToSelection')}
                            onClick={() => onToggle(ref)}
                            className={cx(
                              'inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
                              inSelection ? 'border-accent bg-accent text-accent-contrast' : 'border-white/25 bg-white/10 text-white hover:bg-white/20',
                            )}
                          >
                            {inSelection ? <IconCheck size={15} /> : <IconPlus size={15} />}
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </aside>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium">{item.title || t('portal.media.campaign')}</p>
              <p className="text-xs text-white/65 tabular-nums">
                {(index ?? 0) + 1} / {items.length}
              </p>
            </div>
            {item.download_url && (
              <a href={item.download_url} download className={cx(buttonClass('secondary', 'sm'), 'border-white/25 bg-white/10 text-white hover:bg-white/20')}>
                <IconDownload size={15} />
                {t('portal.jobs.download')}
              </a>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}
