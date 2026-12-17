import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ThemeContext, homeBlocks, useApplyBranding, usePortalTitle, usePreview, useResolvedTheme } from '../lib/branding'
import { selectionQuery, viewerQuery } from '../queries/portal'
import { sessionQuery, useKnownBranding, useLogout } from '../queries/session'
import { Loading, cx, buttonClass } from '../ui/controls'
import { ErrorNote } from '../ui/feedback'
import { IconLogout, IconMenu, IconUser, IconX } from '../ui/icons'
import { BrandMark, LanguageSwitcher, WorksWithBadge, SkipLink } from './common'
import { InMainContext } from './Fallbacks'
import { DemoBanner } from './DemoBanner'
import { PORTAL_CONTAINER } from './layout'

// Navigation as quiet text links with an underline for the current page: the brand's images
// carry the page, the frame stays out of the way.
const navCls =
  'relative inline-flex h-10 items-center gap-1.5 px-1 text-sm font-medium text-stone-600 transition-colors hover:text-stone-900 after:absolute after:inset-x-1 after:bottom-0.5 after:h-0.5 after:rounded-full after:bg-transparent after:transition-colors'
const activeCls = 'text-stone-900 after:bg-accent'

/** Two-letter initials for the account avatar button. */
function userInitials(name?: string | null, email?: string | null): string | null {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  if (parts.length === 1 && parts[0].length >= 2) return parts[0].slice(0, 2).toUpperCase()
  if (parts.length === 1) return parts[0].toUpperCase()
  const local = (email ?? '').split('@')[0]?.trim()
  return local ? local.slice(0, 2).toUpperCase() : null
}

/**
 * The selection's count. Always there (a quiet 0 until something is chosen), so the navigation
 * never moves when the count arrives or the first article is selected.
 */
function Count({ n }: { n: number }) {
  return (
    <span
      aria-hidden={n === 0 || undefined}
      className={cx('inline-grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] leading-none font-semibold tabular-nums transition-colors', n > 0 ? 'bg-accent text-accent-contrast' : 'bg-stone-100 text-stone-600')}
    >
      {n}
    </span>
  )
}

/**
 * Compact initials avatar button in the top-right header combining Account and Log out
 * (and showing the signed-in name/retailer in context instead of in the footer).
 */
function AccountMenu({
  name,
  email,
  retailer,
  onLogout,
}: {
  name?: string | null
  email?: string | null
  retailer?: string | null
  onLogout: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const initials = userInitials(name, email)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div
      ref={ref}
      className="relative"
      onBlur={(e) => {
        if (open && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t('portal.nav.account')}
        title={name || email || t('portal.nav.account')}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'inline-grid size-9 place-items-center rounded-full border text-xs font-semibold tracking-wide transition-[border-color,background-color,scale] duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          open ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-stone-100 text-stone-800 hover:border-stone-500 hover:bg-stone-200/70',
        )}
      >
        {initials ?? <IconUser size={16} />}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t('portal.nav.account')}
          className="absolute right-0 top-full z-30 mt-2 w-60 rounded-[var(--radius-card)] border border-stone-200 bg-white p-1.5 shadow-lg ring-1 ring-black/5"
        >
          {(name || email || retailer) && (
            <div className="border-b border-stone-100 px-3 py-2.5">
              {name && <p className="truncate text-sm font-medium text-stone-900">{name}</p>}
              {(retailer || email) && <p className="truncate text-xs text-stone-500">{retailer || email}</p>}
            </div>
          )}
          <div className="py-1">
            <Link
              to="/account"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex h-9 w-full items-center gap-2.5 rounded-[var(--radius-control)] px-3 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900"
            >
              <IconUser size={15} />
              {t('portal.nav.account')}
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onLogout()
              }}
              className="flex h-9 w-full items-center gap-2.5 rounded-[var(--radius-control)] px-3 text-left text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100 hover:text-stone-900"
            >
              <IconLogout size={15} />
              {t('common.logout')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Where "Back" leads from the preview banner. An admin goes to the brand admin; anyone else would
 * be sent from /admin straight back to the portal, so they go back to the page that opened the
 * preview (a host app on the same site), or to the host app's delivery screen when the portal is
 * mounted under /obx-portal/ (Photopilot), or the link is left out.
 */
export function previewBackHref(isAdmin: boolean, referrer: string, base: string, origin: string): string | null {
  if (isAdmin) return null
  try {
    const from = new URL(referrer)
    if (from.origin === origin && !from.pathname.startsWith(base)) return from.href
  } catch {
    /* no referrer */
  }
  return base.startsWith('/obx-portal') ? '/app/leveren' : null
}

function PreviewBack({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useTranslation()
  const cls = 'font-semibold underline underline-offset-2'
  if (isAdmin)
    return (
      <Link to="/admin" className={cls}>
        {t('portal.preview.back')}
      </Link>
    )
  const href = previewBackHref(false, document.referrer, new URL(document.baseURI).pathname, location.origin)
  return href ? (
    <a href={href} className={cls}>
      {t('common.back')}
    </a>
  ) : null
}

export function PortalShell() {
  const { t } = useTranslation()
  const viewer = useQuery(viewerQuery)
  const session = useQuery(sessionQuery)
  const selection = useQuery(selectionQuery)
  const logout = useLogout()
  const navigate = useNavigate()
  const preview = usePreview()
  const [menu, setMenu] = useState(false)
  // Until the viewer answers, the frame already stands in the brand's look: the public branding
  // this browser has (from the login page or an earlier visit) names the brand and its theme.
  const known = useKnownBranding()
  const branding = preview?.branding ?? viewer.data?.branding ?? known
  const title = usePortalTitle(branding)
  const theme = useResolvedTheme(branding?.theme, branding?.accent_color)
  useApplyBranding(theme, title.full, branding?.favicon_url, {
    known: !!branding,
    defaultLanguage: session.data?.user?.language ?? branding?.default_language,
  })
  const location = useRouterState({ select: (s) => s.location })

  // The frame (header, column, footer) renders at once and keeps its size; what depends on the
  // viewer (navigation, the page) comes in when it is known, without moving anything.
  const ready = !!preview || viewer.isSuccess
  const hasHome = homeBlocks(preview?.branding ?? viewer.data?.branding).length > 0
  // The start page is full-bleed when it shows the brand's blocks; every other page sits in the content column.
  const onHome = ready && location.pathname === '/' && hasHome && !Object.values(location.search as Record<string, unknown>).some((v) => v !== undefined)
  const count = selection.data?.product_ids.length ?? viewer.data?.selection_count ?? 0
  const onSelectionOrDownloads = location.pathname === '/selection' || location.pathname === '/downloads'
  // Selection & Downloads share one calm top-bar destination; Account & Log out live in the initials menu.
  const links: { to: '/' | '/catalog' | '/ean' | '/selection'; label: string; count?: number; exact?: boolean; active?: boolean }[] = [
    ...(hasHome ? [{ to: '/' as const, label: t('portal.nav.home'), exact: true }] : []),
    { to: hasHome ? '/catalog' : '/', label: t('portal.nav.catalog'), exact: !hasHome },
    { to: '/ean', label: t('portal.nav.ean') },
    { to: '/selection', label: t('portal.nav.selection'), count, active: onSelectionOrDownloads },
  ]
  const doLogout = () => logout.mutate(undefined, { onSettled: () => navigate({ to: '/login' }) })

  // In the Appearance preview the shell is a plain frame: no landmarks or skip link that would
  // repeat the admin page's own.
  const Main = preview ? 'div' : 'main'
  const Header = preview ? 'div' : 'header'

  return (
    <ThemeContext.Provider value={theme}>
      <div className="@container flex min-h-dvh flex-col" data-shell={preview ? undefined : 'portal'}>
        {!preview && <SkipLink />}
        {!preview && <DemoBanner />}
        {viewer.data?.preview && !preview && (
          <div className="bg-stone-900 px-4 py-2 text-center text-sm text-white" role="status">
            {t('portal.preview.banner')} <PreviewBack isAdmin={session.data?.user?.role === 'admin'} />
          </div>
        )}
        <Header className="sticky top-0 z-20 border-b border-stone-200 bg-white/92 backdrop-blur-md">
          {/* A fixed height: the bar is the same whether the brand has a logo, a long name or nothing yet. */}
          <div className={cx(PORTAL_CONTAINER, 'flex h-15 items-center gap-6 @[40rem]:h-16')}>
            <Link to="/" className="flex min-w-0 shrink-0 items-center gap-3.5" aria-label={title.full}>
              {branding && <BrandMark name={title.brand} logo={branding.logo_url} />}
              {branding?.logo_url ? (
                <>
                  <span className="sr-only">{title.brand}</span>
                  <span aria-hidden="true" className="hidden h-5 w-px bg-stone-200 @[40rem]:block" />
                  <span className="hidden truncate text-[11px] font-medium tracking-[0.14em] uppercase text-stone-500 @[40rem]:block">{title.word}</span>
                </>
              ) : (
                <span className="block min-w-0 leading-tight">
                  <span className="display block truncate text-lg text-stone-900">{title.brand}</span>
                  <span className="hidden truncate text-xs text-stone-500 @[40rem]:block">{branding ? title.word : ''}</span>
                </span>
              )}
            </Link>
            {ready && (
              <NavList label={t('portal.nav.label')} className="ml-auto hidden items-center gap-6 @5xl:flex">
                {links.map((l) => (
                  <Link
                    key={l.to + l.label}
                    to={l.to}
                    activeOptions={{ exact: l.exact, includeSearch: false }}
                    className={cx(navCls, l.active && activeCls)}
                    activeProps={{ className: activeCls, 'aria-current': 'page' }}
                    aria-current={l.active ? 'page' : undefined}
                  >
                    {l.label}
                    {l.count !== undefined && <Count n={l.count} />}
                  </Link>
                ))}
              </NavList>
            )}
            <div className={cx('ml-auto flex items-center gap-3', ready && '@5xl:ml-2')}>
              <div className="hidden @[40rem]:block">
                <LanguageSwitcher />
              </div>
              <div className="hidden @5xl:block">
                <AccountMenu
                  name={session.data?.user?.name}
                  email={session.data?.user?.email}
                  retailer={viewer.data?.retailer?.name}
                  onLogout={doLogout}
                />
              </div>
              <button type="button" className={cx(buttonClass('ghost', 'sm'), 'relative -mr-2 size-10 @5xl:hidden')} aria-expanded={menu} aria-controls="portal-menu" onClick={() => setMenu(!menu)}>
                {menu ? <IconX /> : <IconMenu />}
                <span className="sr-only">{t('common.menu')}</span>
                {!menu && count > 0 && <span className="absolute translate-x-2.5 -translate-y-2.5 size-2 rounded-full bg-accent" aria-hidden="true" />}
              </button>
            </div>
          </div>
          {menu && (
            <NavList id="portal-menu" label={t('portal.nav.label')} className="border-t border-stone-100 px-4 pt-1 pb-4 @[40rem]:px-6 @5xl:hidden">
              {links.map((l) => (
                <Link
                  key={l.to + l.label}
                  to={l.to}
                  onClick={() => setMenu(false)}
                  activeOptions={{ exact: l.exact, includeSearch: false }}
                  className={cx('flex h-12 items-center justify-between border-b border-stone-100 text-base text-stone-700', l.active && 'font-semibold text-stone-900')}
                  activeProps={{ className: 'font-semibold text-stone-900', 'aria-current': 'page' }}
                >
                  {l.label}
                  {l.count !== undefined && <Count n={l.count} />}
                </Link>
              ))}
              <Link
                to="/account"
                onClick={() => setMenu(false)}
                className="flex h-12 items-center justify-between border-b border-stone-100 text-base text-stone-700"
                activeProps={{ className: 'font-semibold text-stone-900', 'aria-current': 'page' }}
              >
                {t('portal.nav.account')}
              </Link>
              <div className="mt-3 flex items-center justify-between">
                <LanguageSwitcher />
                <button type="button" className={buttonClass('ghost', 'sm')} onClick={doLogout}>
                  <IconLogout size={16} />
                  {t('common.logout')}
                </button>
              </div>
            </NavList>
          )}
        </Header>
        {/* The landmark itself always spans the page; the content column is a box inside it, so
            going from the loading note to a page (full-bleed or not) never moves the landmark. */}
        <Main id={preview ? undefined : 'main'} tabIndex={preview ? undefined : -1} className="w-full flex-1">
          <InMainContext.Provider value={true}>
            {onHome ? (
              <Outlet />
            ) : (
              <div className={cx(PORTAL_CONTAINER, 'py-6 @[40rem]:py-8')}>{ready ? <Outlet /> : viewer.isError ? <ErrorNote error={viewer.error} onRetry={() => void viewer.refetch()} /> : <Loading />}</div>
            )}
          </InMainContext.Provider>
        </Main>
        {/* With the page, not before it: a footer under the loading note would be pushed down a moment later. */}
        {ready && (
          <footer className="border-t border-stone-200">
            <div className={cx(PORTAL_CONTAINER, 'flex min-h-14 flex-wrap items-center justify-center py-4 text-xs text-stone-500')}>
              <WorksWithBadge hostedBy={branding?.hosted_by} />
            </div>
          </footer>
        )}
      </div>
    </ThemeContext.Provider>
  )
}

/** A navigation landmark, except inside the preview (a list of links there). */
function NavList({ label, id, className, children }: { label: string; id?: string; className?: string; children: ReactNode }) {
  const preview = usePreview()
  if (preview) return <div id={id} className={className}>{children}</div>
  return (
    <nav id={id} aria-label={label} className={className}>
      {children}
    </nav>
  )
}
