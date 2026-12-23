import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import type { LocalizedText, OrderLookupResult } from '../../api/types'
import { localized } from '../../lib/localized'
import { addToSelection, selectionKey } from '../../lib/selection'
import { ORDER_TEXT_MAX_BYTES, isOrderFile, unsupportedFile, useOrderLookup, useSelection, useSetSelection, useViewer } from '../../queries/portal'
import { Badge, Button, CopyButton, cx } from '../../ui/controls'
import { ErrorNote, Notice } from '../../ui/feedback'
import { IconClock, IconDownload, IconFile, IconImage, IconPlus, IconUpload, IconX } from '../../ui/icons'
import { BackgroundZipDialog } from './DownloadTools'
import { PAGE_TITLE, READING_COLUMN } from '../../shell/layout'

/** A name the node sends as plain text or per language. */
const text = (v: string | LocalizedText | null | undefined, lang: string) => (v ? (typeof v === 'string' ? v : localized(v, lang)) : null)

const ACCEPT =
  '.pdf,.xlsx,.xlsm,.xlsb,.xls,.ods,.csv,.tsv,.txt,application/pdf,text/csv,text/tab-separated-values,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.oasis.opendocument.spreadsheet'

/**
 * Download an order: drop the order itself (PDF, Excel, CSV) or paste article numbers, style
 * numbers or EANs. The node sorts the lines into what can be downloaded now, what the brand
 * knows but has no photos of yet (with the drop they come with) and what it does not know.
 */
export function EanListScreen() {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const lookup = useOrderLookup()
  const viewer = useViewer()
  // Pasted rows, not words: names, colours and quantities on a row are no codes of their own.
  const lines = text.split('\n').filter((l) => l.trim()).length
  // The node limits the text by size only: an order of a season has thousands of rows.
  const tooLarge = text.length * 3 > ORDER_TEXT_MAX_BYTES && new Blob([text]).size > ORDER_TEXT_MAX_BYTES
  const result = lookup.data

  return (
    <div className={`${READING_COLUMN} space-y-6`}>
      <div>
        <h1 className={PAGE_TITLE}>{t('portal.ean.title')}</h1>
        <p className="mt-1 max-w-prose text-sm text-stone-600">{t('portal.ean.intro')}</p>
      </div>
      <form
        className="card space-y-3 p-5"
        onSubmit={(e) => {
          e.preventDefault()
          lookup.mutate({ text, file, gtinLookupMax: viewer.data?.limits?.gtin_lookup_max })
        }}
      >
        <DropZone file={file} onFile={setFile} />
        <label htmlFor="ean-input" className="block pt-1 text-sm font-medium">
          {t('portal.ean.label')}
        </label>
        <textarea
          id="ean-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          className="input font-mono text-sm"
          placeholder={'NKS01219-62\nMN-1001\n2000100101018'}
          aria-describedby="ean-count"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p id="ean-count" className="text-xs text-stone-500" aria-live="polite">
            {lines > 0 && t('portal.ean.lines', { lines })}
            {tooLarge && <span className="ml-2 font-medium text-red-700">{t('errors.limit_exceeded')}</span>}
          </p>
          <Button type="submit" variant="primary" loading={lookup.isPending} disabled={(!lines && !file) || tooLarge}>
            {t('portal.ean.submit')}
          </Button>
        </div>
        <ErrorNote error={lookup.error} />
      </form>

      {result && <OrderResult key={lookup.submittedAt} result={result} />}
    </div>
  )
}

/** The order as a file: dropped on the zone or chosen with the (keyboard reachable) file input. */
function DropZone({ file, onFile }: { file: File | null; onFile: (f: File | null) => void }) {
  const { t } = useTranslation()
  const [over, setOver] = useState(false)
  const [refused, setRefused] = useState(false)
  const take = (f: File | undefined) => {
    if (!f) return
    setRefused(!isOrderFile(f))
    if (isOrderFile(f)) onFile(f)
  }
  if (file)
    return (
      <div className="flex items-center gap-3 rounded-control border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm">
        <IconFile size={18} className="shrink-0 text-stone-500" />
        <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
        <button type="button" onClick={() => onFile(null)} className="grid size-8 place-items-center rounded-full text-stone-600 hover:bg-stone-200" aria-label={t('portal.ean.removeFile')}>
          <IconX size={16} />
        </button>
      </div>
    )
  return (
    <div className="space-y-2">
      <label
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          take(e.dataTransfer.files[0])
        }}
        className={cx(
          'flex cursor-pointer flex-col items-center gap-1 rounded-control border-2 border-dashed px-4 py-6 text-center transition-colors focus-within:ring-2 focus-within:ring-accent',
          over ? 'border-accent bg-stone-50' : 'border-stone-300 hover:border-stone-500',
        )}
      >
        <IconUpload size={22} className="text-stone-500" />
        <span className="text-sm font-medium text-stone-800">{t('portal.ean.drop')}</span>
        <span className="text-xs text-stone-500">{t('portal.ean.dropTypes')}</span>
        <input
          type="file"
          accept={ACCEPT}
          className="sr-only"
          onChange={(e) => {
            take(e.target.files?.[0])
            // The same file can be chosen again after it was removed or refused.
            e.target.value = ''
          }}
        />
      </label>
      {refused && <ErrorNote error={unsupportedFile()} />}
    </div>
  )
}

function OrderResult({ result }: { result: OrderLookupResult }) {
  const { t, i18n } = useTranslation()
  const selection = useSelection()
  const setSelection = useSetSelection()
  const [jobOpen, setJobOpen] = useState(false)
  const [added, setAdded] = useState<number | null>(null)
  const { ready, coming_soon: soon, unknown } = result
  const productIds = [...new Set(ready.map((r) => r.product_id))]
  // The ordered colours, not every colour of their articles.
  const keys = addToSelection([], ready.map((r) => selectionKey(r.product_id, r.color_code)))
  const articleIds = ready.flatMap((r) => (r.article_id ? [r.article_id] : []))
  // The node's own count when it sends one: a photo on two ordered articles is one file.
  const images = result.total_images ?? ready.reduce((n, r) => n + (r.image_count ?? 0), 0)
  const viewer = useViewer()
  const formats = (result.data_formats?.length ? result.data_formats : ['csv']).map((f) => (f === 'xlsx' ? 'Excel' : f.toUpperCase())).join(', ')
  const about = [images ? t('portal.tile.images', { count: images }) : '', viewer.data?.permissions.article_data_export ? t('portal.ean.withData', { formats }) : '', t('portal.jobs.intro')]

  return (
    <section className="space-y-8" aria-labelledby="ean-results">
      <h2 id="ean-results" className="sr-only">
        {t('portal.ean.results')}
      </h2>

      <div className="space-y-3">
        <GroupTitle tone="green" count={ready.length}>
          {t('portal.ean.ready')}
        </GroupTitle>
        {ready.length > 0 && (
          <>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => setJobOpen(true)}>
                <IconDownload size={16} />
                {t('portal.ean.download')}
              </Button>
              <Button
                loading={setSelection.isPending}
                onClick={() => {
                  const current = selection.data?.product_ids ?? []
                  setSelection.mutate(addToSelection(current, keys), { onSuccess: (s) => setAdded(Math.max(0, s.product_ids.length - current.length)) })
                }}
              >
                <IconPlus size={16} />
                {t('portal.ean.addAll', { count: keys.length })}
              </Button>
            </div>
            <ErrorNote error={setSelection.error} />
            {added !== null && (
              <Notice tone="ok">
                {t('portal.ean.added', { count: added })}{' '}
                <Link to="/selection" className="font-medium underline">
                  {t('portal.ean.viewSelection')}
                </Link>
              </Notice>
            )}
            <ul className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @5xl:grid-cols-4" aria-label={t('portal.ean.ready')}>
              {ready.map((r, i) => (
                <li key={`${r.article_id ?? r.product_id}-${i}`} className="overflow-hidden rounded-xl border border-stone-200 bg-white">
                  <Link to="/products/$id" params={{ id: r.product_id }} search={r.color_code ? { color: r.color_code } : undefined} className="block">
                    <div className="aspect-[4/5] bg-stone-100">
                      {r.thumb_url ? <img src={r.thumb_url} alt="" className="size-full object-contain" loading="lazy" /> : <IconImage className="m-auto mt-10 text-stone-400" />}
                    </div>
                    <div className="space-y-0.5 p-2">
                      <p className="truncate font-mono text-xs text-stone-500">{[r.style_number, text(r.color_name, i18n.language) ?? r.color_code].filter(Boolean).join(' · ')}</p>
                      <p className="line-clamp-2 text-sm">{r.name ? localized(r.name, i18n.language) : r.style_number}</p>
                      {r.image_count != null && <p className="text-xs text-stone-500 tabular-nums">{t('portal.tile.images', { count: r.image_count })}</p>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {soon.length > 0 && (
        <div className="space-y-3">
          <GroupTitle tone="blue" count={soon.length}>
            {t('portal.ean.soon')}
          </GroupTitle>
          <p className="text-xs text-stone-500">{t('portal.ean.soonHint')}</p>
          <ul className="card divide-y divide-stone-100" aria-label={t('portal.ean.soon')}>
            {soon.map((s, i) => (
              <li key={`${s.input}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                <IconClock size={16} className="shrink-0 text-stone-400" />
                <span className="font-mono text-xs text-stone-600">{s.input}</span>
                <span className="min-w-0 flex-1 truncate">{[text(s.name, i18n.language), text(s.color_name, i18n.language)].filter(Boolean).join(' · ')}</span>
                {s.collection && <Badge tone="blue">{s.collection}</Badge>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {unknown.length > 0 && (
        <div className="card space-y-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <GroupTitle tone="amber" count={unknown.length}>
              {t('portal.ean.unknown')}
            </GroupTitle>
            <CopyButton value={unknown.map((r) => r.input).join('\n')} label={t('portal.ean.copyNotFound')} />
          </div>
          <p className="text-xs text-stone-500">{t('portal.ean.notFoundHint')}</p>
          <ul className="flex flex-wrap gap-1.5 font-mono text-xs" aria-label={t('portal.ean.unknown')}>
            {unknown.map((r, i) => (
              <li key={`${r.input}-${i}`} className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-900">
                {r.input}
              </li>
            ))}
          </ul>
        </div>
      )}

      <BackgroundZipDialog
        open={jobOpen}
        onClose={() => setJobOpen(false)}
        title={t('portal.ean.download')}
        description={about.filter(Boolean).join(' · ')}
        input={{ source: 'products', product_ids: productIds, ...(articleIds.length ? { article_ids: articleIds } : {}) }}
      />
    </section>
  )
}

function GroupTitle({ tone, count, children }: { tone: 'green' | 'blue' | 'amber'; count: number; children: string }) {
  return (
    <h3 className="flex items-center gap-2 text-base font-semibold text-stone-900">
      {children}
      <Badge tone={count ? tone : 'neutral'}>{count}</Badge>
    </h3>
  )
}
