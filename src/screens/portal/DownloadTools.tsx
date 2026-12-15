// Download helpers shared by the portal screens: variant choice, one-click downloads with
// inline errors, and background jobs for large sets.
import { useState, type ReactNode } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { downloadExcel, downloadFile } from '../../lib/download'
import { LARGE_DOWNLOAD_THRESHOLD } from '../../lib/collections'
import { sinceDays, usePref } from '../../lib/prefs'
import { csvDelimiter } from '../../i18n/languages'
import { useCreateDownloadJob, useViewer } from '../../queries/portal'
import type { DownloadJobInput } from '../../api/types'
import { Button, Checkbox, Segmented } from '../../ui/controls'
import { Dialog, ErrorNote, Notice } from '../../ui/feedback'
import { IconDownload } from '../../ui/icons'

export type DownloadVariant = 'original' | 'web' | 'square'
const VARIANTS = ['original', 'web', 'square'] as const

/**
 * The remembered variant, never "original" when the viewer may not download originals. Until the
 * viewer picks one it is "web": ready for a webshop and much smaller than the brand's originals.
 */
export function useVariant(): [DownloadVariant, (v: DownloadVariant) => void, DownloadVariant[]] {
  const viewer = useViewer()
  const allowed: DownloadVariant[] = viewer.data?.permissions.original_download ? [...VARIANTS] : ['web', 'square']
  const [v, setV] = usePref<DownloadVariant>('obx.variant', VARIANTS, 'web')
  return [allowed.includes(v) ? v : allowed[0], setV, allowed]
}

export function VariantPicker() {
  const { t } = useTranslation()
  const [variant, setVariant, allowed] = useVariant()
  return (
    <Segmented
      label={t('portal.variant.label')}
      value={variant}
      onChange={setVariant}
      options={allowed.map((v) => ({ value: v, label: t(`portal.variant.${v}`) }))}
    />
  )
}

export function VariantHelp() {
  const { t } = useTranslation()
  const [, , allowed] = useVariant()
  return (
    <ul className="space-y-0.5 text-xs text-stone-500">
      {allowed.map((v) => (
        <li key={v}>
          <strong className="font-medium text-stone-700">{t(`portal.variant.${v}`)}</strong> — {t(`portal.variant.${v}Help`)}
        </li>
      ))}
    </ul>
  )
}

/** A button that downloads an API file and shows problems inline next to it. */
export function DownloadButton({
  path,
  query,
  children,
  variant = 'secondary',
  size = 'md',
  fallbackName,
  run,
}: {
  path: string
  query?: Record<string, unknown>
  children: ReactNode
  variant?: 'primary' | 'secondary' | 'ghost'
  size?: 'sm' | 'md'
  fallbackName: string
  /** Instead of saving the file as it comes: e.g. turn the CSV into a workbook first. */
  run?: () => Promise<unknown>
}) {
  const dl = useMutation({ mutationFn: run ?? (() => downloadFile(path, query, fallbackName)) })
  return (
    <span className="inline-flex flex-col gap-1">
      <Button variant={variant} size={size} loading={dl.isPending} onClick={() => dl.mutate()}>
        <IconDownload size={16} />
        {children}
      </Button>
      {dl.error && <ErrorNote error={dl.error} className="max-w-xs" />}
    </span>
  )
}

/**
 * Article data as CSV and as Excel (the same columns as the CSV and the import template);
 * hidden when the brand switched article data export off.
 */
export function CsvButton({ path, query, children, size = 'md' }: { path: string; query?: Record<string, unknown>; children: ReactNode; size?: 'sm' | 'md' }) {
  const { t, i18n } = useTranslation()
  const viewer = useViewer()
  if (!viewer.data?.permissions.article_data_export) return null
  return (
    <>
      <DownloadButton size={size} path={path} query={{ ...query, delimiter: csvDelimiter(i18n.language) }} fallbackName="products.csv">
        {children}
      </DownloadButton>
      <DownloadButton size={size} path={path} fallbackName="products.xlsx" run={() => downloadExcel(path, query)}>
        {t('portal.excel')}
      </DownloadButton>
    </>
  )
}

/** "Prepare a zip" dialog for big sets: built in the background, then listed under Downloads (and e-mailed when the portal sends e-mail). */
export function BackgroundZipDialog({
  open,
  onClose,
  input,
  title,
  description,
  total,
}: {
  open: boolean
  onClose: () => void
  input: Omit<DownloadJobInput, 'variant' | 'include_data_csv'>
  title: ReactNode
  description?: ReactNode
  total?: number
}) {
  const { t } = useTranslation()
  const [variant] = useVariant()
  const viewer = useViewer()
  const [withCsv, setWithCsv] = useState(true)
  const create = useCreateDownloadJob()
  const canCsv = !!viewer.data?.permissions.article_data_export
  const showLargeShortcut = total !== undefined && total >= LARGE_DOWNLOAD_THRESHOLD && input.source === 'filter' && !input.filter?.updated_since
  const close = () => {
    create.reset()
    onClose()
  }
  const startRecent = () => {
    if (input.source !== 'filter') return
    create.mutate({
      ...input,
      filter: { ...input.filter, updated_since: sinceDays(30) },
      variant,
      include_data_csv: canCsv && withCsv,
    })
  }
  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      footer={
        create.isSuccess ? (
          <Link to="/downloads" className="inline-flex h-10 items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-contrast">
            {t('portal.jobs.goToDownloads')}
          </Link>
        ) : (
          <>
            <Button onClick={close}>{t('common.cancel')}</Button>
            <Button variant="primary" loading={create.isPending} onClick={() => create.mutate({ ...input, variant, include_data_csv: canCsv && withCsv })}>
              {t('portal.jobs.start')}
            </Button>
          </>
        )
      }
    >
      {create.isSuccess ? (
        <Notice tone="ok">{t('portal.jobs.started')}</Notice>
      ) : (
        <>
          {description && <p className="text-sm text-stone-600">{description}</p>}
          {showLargeShortcut && (
            <div className="space-y-2.5 rounded-control border border-stone-200 bg-stone-50 p-3.5">
              <p className="text-xs text-stone-700">{t('portal.jobs.largeHint')}</p>
              <Button variant="primary" size="sm" loading={create.isPending} onClick={startRecent}>
                <IconDownload size={15} />
                {t('portal.jobs.recentOnly')}
              </Button>
            </div>
          )}
          <div className="space-y-2">
            <VariantPicker />
            <VariantHelp />
          </div>
          {canCsv && <Checkbox label={t('portal.jobs.includeCsv')} checked={withCsv} onChange={(e) => setWithCsv(e.target.checked)} />}
          <ErrorNote error={create.error} />
        </>
      )}
    </Dialog>
  )
}
