import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { LANGUAGES, isLang } from '../i18n/languages'
import { setLanguage } from '../i18n'
import type { HostedBy } from '../api/types'
import { webUrl } from '../lib/swatch'
import { sessionQuery, useKnownBranding, useUpdateMe } from '../queries/session'
import { IconGlobe } from '../ui/icons'
import { cx } from '../ui/controls'

/** Language picker: every UI language in its own name. Remembered in the browser and, when logged in, on the account. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const { t, i18n } = useTranslation()
  const session = useQuery(sessionQuery)
  const updateMe = useUpdateMe()
  return (
    <label className={cx('relative inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-sm text-stone-600 transition-colors hover:bg-stone-100/80 hover:text-stone-900 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent', className)}>
      <IconGlobe size={16} />
      <span className="sr-only">{t('common.language')}</span>
      <select
        value={i18n.language}
        onChange={async (e) => {
          const lang = e.target.value
          if (!isLang(lang)) return
          await setLanguage(lang)
          if (session.data?.authenticated) updateMe.mutate({ language: lang })
        }}
        // As wide as the chosen language (where the browser can), not as the longest name in the list.
        className="cursor-pointer appearance-none bg-transparent pr-1 font-medium text-stone-700 outline-none transition-colors field-sizing-content hover:text-stone-900"
        data-testid="language-switcher"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  )
}

/**
 * The footer line: the project's name, and who runs this installation when the node says so
 * (`branding.hosted_by`): "Open Brand Exchange · hosted by <name>". The only place the project
 * name appears to users. No provider is ever assumed: without `hosted_by` the name stands alone.
 */
export function WorksWithBadge({ hostedBy }: { hostedBy?: HostedBy | null }) {
  const { t } = useTranslation()
  // The admin and the Appearance preview do not carry it themselves: the public branding does.
  const known = useKnownBranding()
  const host = hostedBy ?? known?.hosted_by
  const name = typeof host?.name === 'string' ? host.name.trim() : ''
  const url = webUrl(host?.url)
  const link = 'inline-flex min-h-6 items-center gap-1.5 rounded-sm underline-offset-4 hover:text-stone-800 hover:underline'
  const newTab = <span className="sr-only"> ({t('common.opensInNewTab')})</span>
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-xs text-stone-500" data-testid="powered-by">
      <a href="https://openbrandexchange.com" target="_blank" rel="noopener noreferrer" className={link}>
        <svg width="12" height="12" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="currentColor" />
          <path d="M9 16h14M16 9v14" stroke="var(--obx-bg, white)" strokeWidth="3" strokeLinecap="round" />
        </svg>
        Open Brand Exchange
        {newTab}
      </a>
      {name && (
        <>
          <span aria-hidden="true">·</span>
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" className={link}>
              {t('common.hostedBy', { name })}
              {newTab}
            </a>
          ) : (
            <span className="inline-flex min-h-6 items-center">{t('common.hostedBy', { name })}</span>
          )}
        </>
      )}
    </p>
  )
}

export function BrandMark({ name, logo, size = 'md' }: { name: string; logo?: string | null; size?: 'md' | 'lg' }) {
  const box = size === 'lg' ? 'h-16' : 'h-10'
  if (logo)
    return (
      <span className={cx('inline-flex items-center scheme-dark:rounded-md scheme-dark:bg-snow/95 scheme-dark:px-2.5 scheme-dark:py-1', box)}>
        <img src={logo} alt={name} className={cx('max-h-full w-auto object-contain', size === 'lg' ? 'max-w-56' : 'max-w-44')} />
      </span>
    )
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className={cx('grid aspect-square place-items-center rounded-lg bg-accent font-semibold text-accent-contrast', box, size === 'lg' ? 'text-xl' : 'text-sm')}>
        {name.trim().charAt(0).toUpperCase() || '·'}
      </span>
    </span>
  )
}

/** First focusable element on every page: jumps past the header and menu to the content. */
export function SkipLink() {
  const { t } = useTranslation()
  return (
    <a href="#main" onClick={(e) => (e.preventDefault(), document.getElementById('main')?.focus())} className="sr-only z-50 rounded-control bg-white px-4 py-2 text-sm font-medium text-stone-900 shadow-lg focus-visible:not-sr-only focus-visible:fixed focus-visible:left-4 focus-visible:top-4">
      {t('common.skipToContent')}
    </a>
  )
}
