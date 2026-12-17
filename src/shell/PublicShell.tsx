import { createContext, useContext, type ReactNode } from 'react'
import { Outlet, useRouterState } from '@tanstack/react-router'
import type { PublicBranding } from '../api/types'
import { useBranding } from '../queries/session'
import { ThemeContext, brandingImageUrl, useApplyBranding, usePortalTitle, usePreview, useResolvedTheme } from '../lib/branding'
import { cx } from '../ui/controls'
import { FadeImg } from '../ui/media'
import { BrandMark, LanguageSwitcher, WorksWithBadge, SkipLink } from './common'
import { InMainContext } from './Fallbacks'
import { DemoBanner } from './DemoBanner'

/** How the public pages are laid out (branding.login.layout): cards sit on the page or on the form side. */
export const PublicLayoutContext = createContext<'centered' | 'split'>('centered')
export const usePublicLayout = () => useContext(PublicLayoutContext)

/** Login, invite, reset, request access and setup in the brand's look. */
export function PublicShell() {
  const branding = useBranding()
  const setup = useRouterState({ select: (s) => s.location.pathname.endsWith('/setup') })
  // The first-run wizard has no brand yet.
  // A first visit (nothing remembered) waits for the branding instead of showing the page in the
  // default look and rebuilding it a moment later: the brand's layout, image and logo are there
  // from the first frame. A branding that cannot be loaded still shows the page.
  if (!setup && !branding.data && branding.isPending) return <div className="min-h-dvh" aria-busy="true" />
  return (
    <PublicFrame branding={setup ? undefined : branding.data} known={setup || !!branding.data}>
      <Outlet />
    </PublicFrame>
  )
}

/**
 * The frame of the public pages. `centered`: a card in the middle, on the background image
 * when there is one. `split`: the image fills the start half (left in left-to-right
 * languages), the page the other; on narrow screens the image is a band above the page.
 */
export function PublicFrame({ branding, known = true, children }: { branding: PublicBranding | undefined; known?: boolean; children: ReactNode }) {
  const preview = usePreview()
  const title = usePortalTitle(branding)
  const theme = useResolvedTheme(branding?.theme, branding?.accent_color)
  // `known` is false only while the branding is still loading: the page then keeps the look it has.
  useApplyBranding(theme, title.full, branding?.favicon_url, {
    known,
    defaultLanguage: branding && !branding.setup_required ? branding.default_language : undefined,
  })
  const login = branding?.login
  const image = brandingImageUrl(login?.background_image, login?.background_image_url)
  const split = login?.layout === 'split' && !!image
  const showBrand = !!branding && !branding.setup_required
  const Main = preview ? 'div' : 'main'

  const header = (
    <header className="flex items-center justify-end gap-4 px-4 py-4 @[40rem]:px-8">
      <LanguageSwitcher />
    </header>
  )
  const brandHeader = showBrand && (
    <div className={cx('flex flex-col gap-2.5', split ? 'items-start text-left' : 'items-center text-center')}>
      <BrandMark name={branding.name} logo={branding.logo_url} size="lg" />
      {!branding.logo_url && <p className="display text-2xl text-stone-900">{title.brand}</p>}
      <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-stone-500">{title.word}</p>
    </div>
  )
  const content = (
    <Main id={preview ? undefined : 'main'} tabIndex={preview ? undefined : -1} className={cx('flex flex-1 justify-center px-4 pb-12', split ? 'items-center pt-4' : 'items-start pt-4 @[40rem]:pt-10')}>
      <div className={cx('w-full space-y-6', split ? 'max-w-sm' : 'max-w-md')}>
        {brandHeader}
        <InMainContext.Provider value={true}>{children}</InMainContext.Provider>
      </div>
    </Main>
  )
  const footer = (
    <footer className="flex justify-center px-4 pb-6">
      <WorksWithBadge hostedBy={branding?.hosted_by} />
    </footer>
  )

  return (
    <ThemeContext.Provider value={theme}>
      <PublicLayoutContext.Provider value={split ? 'split' : 'centered'}>
        <div className="@container flex min-h-dvh flex-col">
          {!preview && <SkipLink />}
          {!preview && <DemoBanner />}
          {split ? (
            // Narrow: the image band keeps its own height and the page takes the rest (two auto rows
            // would share the spare room and open a gap under the image on a short page).
            <div className="grid flex-1 grid-rows-[auto_1fr] @5xl:grid-cols-2 @5xl:grid-rows-1">
              <div className="relative h-44 overflow-hidden @[40rem]:h-64 @5xl:h-auto">
                <FadeImg src={image} alt="" className="absolute inset-0 size-full object-cover object-[50%_20%]" />
              </div>
              <div className="flex min-w-0 flex-col bg-white">
                {header}
                {content}
                {footer}
              </div>
            </div>
          ) : (
            <div className="relative isolate flex flex-1 flex-col">
              {image && (
                <>
                  <FadeImg src={image} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
                  <div aria-hidden="true" className="absolute inset-0 -z-10 bg-stone-50/30" />
                </>
              )}
              <div className={cx(image && 'bg-white/85 backdrop-blur')}>{header}</div>
              {content}
              {footer}
            </div>
          )}
        </div>
      </PublicLayoutContext.Provider>
    </ThemeContext.Provider>
  )
}
