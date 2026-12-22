import { useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { localized } from '../../lib/localized'
import { parseSelectionKey } from '../../lib/selection'
import { portalProductQuery, useClearSelection, useDownloadJobs, useSelection, useSetSelection, useViewer } from '../../queries/portal'
import { Button, Loading, Segmented, cx } from '../../ui/controls'
import { ConfirmButton, EmptyState, ErrorNote, Notice } from '../../ui/feedback'
import { IconDownload, IconImage, IconTrash } from '../../ui/icons'
import { BackgroundZipDialog, CsvButton, DownloadButton, VariantHelp, VariantPicker, useVariant } from './DownloadTools'
import { PAGE_TITLE, READING_COLUMN } from '../../shell/layout'
import { FadeImg, Skeleton } from '../../ui/media'

const SHOW_STEP = 48

export function SelectionScreen() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const selection = useSelection()
  const jobs = useDownloadJobs()
  const viewer = useViewer()
  const setSelection = useSetSelection()
  const clear = useClearSelection()
  const [variant] = useVariant()
  const [shown, setShown] = useState(SHOW_STEP)
  const [jobOpen, setJobOpen] = useState(false)
  const ids = selection.data?.product_ids ?? []
  const jobCount = jobs.data?.items.length ?? 0
  const rows = ids.slice(0, shown).map((key) => ({ key, ...parseSelectionKey(key) }))
  // Colours of the same article share one request.
  const productIds = [...new Set(rows.map((r) => r.id))]
  const products = useQueries({ queries: productIds.map((id) => portalProductQuery(id)) })

  if (selection.isPending) return <Loading />
  if (selection.isError) return <ErrorNote error={selection.error} onRetry={() => void selection.refetch()} />

  const images = selection.data.image_count
  const syncMax = viewer.data?.limits?.sync_zip_max_images ?? 400
  const tooBig = images > syncMax

  return (
    <div className={cx(READING_COLUMN, 'space-y-6')}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className={PAGE_TITLE}>{t('portal.selection.title')}</h1>
          <p className="text-sm text-stone-600 tabular-nums">{t('portal.selection.summary', { count: ids.length, images })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Segmented
            label={t('portal.nav.selection')}
            value="selection"
            onChange={(v) => {
              if (v === 'downloads') void navigate({ to: '/downloads' })
            }}
            options={[
              { value: 'selection', label: t('portal.nav.selection') },
              { value: 'downloads', label: jobCount > 0 ? `${t('portal.nav.downloads')} (${jobCount})` : t('portal.nav.downloads') },
            ]}
          />
          {ids.length > 0 && (
            <ConfirmButton
              label={
                <>
                  <IconTrash size={16} />
                  {t('portal.selection.clear')}
                </>
              }
              title={t('portal.selection.clearTitle')}
              body={t('portal.selection.clearBody')}
              confirmLabel={t('portal.selection.clear')}
              onConfirm={() => clear.mutateAsync()}
              size="sm"
            />
          )}
        </div>
      </div>

      <ErrorNote error={setSelection.error} />
      {ids.length === 0 ? (
        <EmptyState
          title={t('portal.selection.emptyTitle')}
          action={
            <Link to="/catalog" className="text-sm font-medium text-accent-strong underline underline-offset-2">
              {t('portal.selection.browse')}
            </Link>
          }
        >
          {t('portal.selection.empty')}
        </EmptyState>
      ) : (
        <>
          <div className="card space-y-4 p-5">
            <h2 className="font-semibold">{t('portal.selection.download')}</h2>
            <VariantPicker />
            <VariantHelp />
            <div className="flex flex-wrap gap-2">
              {tooBig ? (
                <Button variant="primary" onClick={() => setJobOpen(true)}>
                  <IconDownload size={16} />
                  {t('portal.selection.prepareZip')}
                </Button>
              ) : (
                <DownloadButton variant="primary" path="/admin/api/portal/selection/download.zip" query={{ variant }} fallbackName="selection.zip">
                  {t('portal.selection.zip', { count: images })}
                </DownloadButton>
              )}
              <CsvButton path="/admin/api/portal/selection/data.csv">{t('portal.selection.csv')}</CsvButton>
            </div>
            {tooBig && <Notice>{t('portal.selection.tooBig', { max: syncMax })}</Notice>}
          </div>

          <ul className="card divide-y divide-stone-100 overflow-hidden">
            {rows.map(({ key, id, color }) => {
              const product = products[productIds.indexOf(id)]
              const p = product?.data
              // One colour: its own photos and those the brand gave no colour.
              const assets = p?.assets.filter((a) => !color || !a.color_code || a.color_code === color) ?? []
              const thumb = assets.find((a) => a.color_code === color) ?? assets[0]
              const colorName = color && (localized(p?.variants.find((v) => v.color.code === color)?.color.name, i18n.language) || color)
              return (
                // Every row is two lines high from the start: the list keeps its height while the articles load one by one.
                <li key={key} className="flex h-20 items-center gap-4 px-4">
                  <div className="img-frame grid size-14 shrink-0 place-items-center overflow-hidden text-stone-400">
                    {thumb ? <FadeImg src={thumb.renditions.thumb.url} alt="" className="size-full object-contain" loading="lazy" fallback={<IconImage />} /> : p ? <IconImage /> : null}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    {p ? (
                      <>
                        <Link to="/products/$id" params={{ id }} search={color ? { color } : undefined} className="block truncate text-sm font-medium text-stone-900 hover:underline hover:underline-offset-4">
                          <span className="mr-2 text-xs font-normal text-stone-500 tabular-nums">{p.style_number}</span>
                          {[localized(p.name, i18n.language), colorName].filter(Boolean).join(' · ')}
                        </Link>
                        <p className="text-xs text-stone-500 tabular-nums">{t('portal.tile.images', { count: assets.length })}</p>
                      </>
                    ) : product?.isError ? (
                      <span className="text-sm text-stone-500">{t('portal.selection.unavailable')}</span>
                    ) : (
                      <span role="status" aria-label={t('common.loading')} className="block space-y-2.5 py-1">
                        <Skeleton className="h-3 w-56 max-w-full" />
                        <Skeleton className="h-2.5 w-20" />
                      </span>
                    )}
                  </div>
                  <Button size="sm" variant="ghost" className="size-10" onClick={() => setSelection.mutate(ids.filter((x) => x !== key))} aria-label={t('portal.selection.remove', { name: [p?.style_number ?? id, colorName].filter(Boolean).join(' ') })}>
                    <IconTrash size={16} />
                  </Button>
                </li>
              )
            })}
          </ul>
          {shown < ids.length && (
            <div className="flex justify-center">
              <Button onClick={() => setShown(shown + SHOW_STEP)}>{t('common.loadMore')}</Button>
            </div>
          )}
        </>
      )}
      <BackgroundZipDialog open={jobOpen} onClose={() => setJobOpen(false)} title={t('portal.selection.prepareZip')} description={t('portal.jobs.intro')} input={{ source: 'selection' }} />
    </div>
  )
}
