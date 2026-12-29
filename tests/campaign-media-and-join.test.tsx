import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router'
import { I18nextProvider } from 'react-i18next'
import i18next from 'i18next'
import { http, HttpResponse } from 'msw'
import { initI18n } from '../src/i18n'
import { collectionMediaQuery, prefetchCatalog } from '../src/queries/portal'
import { CampaignScreen } from '../src/screens/portal/Campaign'
import { CatalogScreen } from '../src/screens/portal/Catalog'
import { CollectionMediaSection } from '../src/screens/portal/CollectionMedia'
import { JoinScreen } from '../src/screens/public/Join'
import { server } from './setup'

beforeAll(async () => {
  await initI18n('en')
})

afterEach(() => server.resetHandlers())

function renderCollectionMedia(collection: string, initialPath = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const portalLayout = createRoute({ getParentRoute: () => rootRoute, id: 'portal', component: () => <Outlet /> })
  const homeRoute = createRoute({ getParentRoute: () => portalLayout, path: '/', component: () => <CollectionMediaSection collection={collection} /> })
  const catalogRoute = createRoute({ getParentRoute: () => portalLayout, path: '/catalog', component: () => <div>Catalog Page</div> })
  const productRoute = createRoute({ getParentRoute: () => portalLayout, path: '/products/$id', component: () => <div>Product Detail</div> })
  const campaignRoute = createRoute({ getParentRoute: () => portalLayout, path: '/campaign/$collection', component: CampaignScreen })
  const router = createRouter({
    routeTree: rootRoute.addChildren([portalLayout.addChildren([homeRoute, catalogRoute, productRoute, campaignRoute])]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  return {
    router,
    ...render(
      <I18nextProvider i18n={i18next}>
        <QueryClientProvider client={qc}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nextProvider>,
    ),
  }
}

function renderJoinRoute(initialPath: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: () => <div>Portal Home</div> })
  const loginRoute = createRoute({ getParentRoute: () => rootRoute, path: '/login', component: () => <div>Login Page</div> })
  const forgotRoute = createRoute({ getParentRoute: () => rootRoute, path: '/forgot-password', component: () => <div>Forgot Password</div> })
  const requestRoute = createRoute({ getParentRoute: () => rootRoute, path: '/request-access', component: () => <div>Request Access</div> })
  const publicLayout = createRoute({ getParentRoute: () => rootRoute, id: 'public', component: () => <Outlet /> })
  const joinRoute = createRoute({ getParentRoute: () => publicLayout, path: '/join/$token', component: JoinScreen })
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, loginRoute, forgotRoute, requestRoute, publicLayout.addChildren([joinRoute])]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  return render(
    <I18nextProvider i18n={i18next}>
      <QueryClientProvider client={qc}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  )
}

describe('CollectionMediaSection', () => {
  it('renders campaign film, reels, and stills and navigates straight to the campaign page playing the clicked video inline', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/admin/api/portal/collections/:collection/media', ({ params }) => {
        if (params.collection !== 'SS27 Drop 1') return new HttpResponse(null, { status: 404 })
        return HttpResponse.json({
          collection: 'SS27 Drop 1',
          items: [
            {
              id: 'film-1',
              kind: 'film',
              title: 'SS27 Campaign Film',
              url: '/media/film.mp4',
              poster_url: '/media/film.jpg',
              download_url: '/media/film-download.mp4',
              duration_seconds: 28,
            },
            {
              id: 'reel-1',
              kind: 'reel',
              title: 'SS27 Reel 1',
              url: '/media/reel1.mp4',
              poster_url: '/media/reel1.jpg',
              download_url: '/media/reel1-download.mp4',
              duration_seconds: 13,
            },
            {
              id: 'still-1',
              kind: 'still',
              title: 'Lookbook 1',
              url: '/media/still1.jpg',
              poster_url: '/media/still1-thumb.jpg',
              download_url: '/media/still1-download.jpg',
            },
          ],
        })
      }),
    )

    const { router } = renderCollectionMedia('SS27 Drop 1')

    expect(await screen.findByText('SS27 Campaign Film')).toBeInTheDocument()
    expect(screen.getByText('0:28')).toBeInTheDocument()
    expect(screen.getByText('0:13')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'SS27 Reel 1' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lookbook 1' })).toBeInTheDocument()

    // Clicking the reel navigates to the dedicated campaign page and starts playing it inline (no popup dialog).
    await user.click(screen.getByRole('link', { name: 'SS27 Reel 1' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByRole('heading', { name: 'SS27 Drop 1', level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/campaign/SS27 Drop 1')
    const video = document.querySelector('video[controls]')
    expect(video).toHaveAttribute('src', '/media/reel1.mp4')
  })

  it('counts the campaign, links the campaign zip and navigates to the dedicated campaign page on View all', async () => {
    const user = userEvent.setup()
    const stills = Array.from({ length: 9 }, (_, i) => ({ id: `still-${i + 1}`, kind: 'still', title: `Look ${i + 1}`, url: `/media/still${i + 1}.jpg`, download_url: `/media/still${i + 1}-dl.jpg` }))
    const reels = Array.from({ length: 3 }, (_, i) => ({ id: `reel-${i + 1}`, kind: 'reel', title: `Reel ${i + 1}`, url: `/media/reel${i + 1}.mp4`, poster_url: `/media/reel${i + 1}.jpg`, download_url: `/media/reel${i + 1}-dl.mp4` }))
    server.use(
      http.get('/admin/api/portal/collections/:collection/media', () =>
        HttpResponse.json({ items: [{ id: 'film-1', kind: 'film', title: 'The film', url: '/media/film.mp4', poster_url: '/media/film.jpg', download_url: '/media/film-dl.mp4' }, ...reels, ...stills] }),
      ),
    )
    const { router } = renderCollectionMedia('SS27 Drop 1')

    expect(await screen.findByRole('heading', { name: 'Campaign 9 images · 1 film · 3 reels' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Download campaign' }).getAttribute('href')).toMatch(/\/admin\/api\/portal\/collections\/SS27%20Drop%201\/media\/zip$/)
    // Desktop default 4×2 bento beside the film = 8 slots: 3 reels + 4 stills + "+5" link tile.
    expect(screen.getByRole('link', { name: 'Look 4' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Look 5' })).toBeNull()
    expect(screen.getByRole('link', { name: 'View all (+5)' })).toHaveTextContent('+5')

    // "View all" navigates to the dedicated campaign page instead of opening a modal popup.
    await user.click(screen.getByRole('link', { name: 'View all' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(await screen.findByRole('heading', { name: 'SS27 Drop 1', level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/campaign/SS27 Drop 1')
    expect(screen.getByRole('button', { name: 'Look 9' })).toBeInTheDocument()

    // Filter tabs on the dedicated campaign page work, and clicking a reel plays inline without a dialog.
    await user.click(screen.getByRole('radio', { name: 'Reels' }))
    await user.click(screen.getByRole('button', { name: 'Reel 1' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('video[controls]')).toHaveAttribute('src', '/media/reel1.mp4')
    expect(screen.queryByRole('button', { name: 'Look 9' })).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'All' }))

    // Clicking a still on the campaign page opens the full-size lightbox with keyboard navigation.
    await user.click(screen.getByRole('button', { name: 'Look 9' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Look 9')
    expect(dialog).toHaveTextContent('9 / 9')
    expect(within(dialog).getByRole('link', { name: 'Download' })).toHaveAttribute('href', '/media/still9-dl.jpg')
    await user.keyboard('{ArrowLeft}')
    expect(dialog).toHaveTextContent('8 / 9')
  })

  it('navigates to the dedicated campaign page from the "+N" tile', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/admin/api/portal/collections/:collection/media', () =>
        HttpResponse.json({ items: Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, kind: 'still', title: `Look ${i + 1}`, url: `/s${i}.jpg` })) }),
      ),
    )
    const { router } = renderCollectionMedia('SS27 Drop 1')
    await user.click(await screen.findByRole('link', { name: /View all \(\+\d+\)/ }))
    expect(await screen.findByRole('heading', { name: 'SS27 Drop 1', level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/campaign/SS27 Drop 1')
    expect(screen.getByRole('button', { name: 'Look 10' })).toBeInTheDocument()
  })

  it('plays the campaign film inline on the dedicated campaign page', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/admin/api/portal/collections/:collection/media', () =>
        HttpResponse.json({
          items: [{ id: 'film-1', kind: 'film', title: 'SS27 Film', url: '/media/film.mp4', poster_url: '/media/film.jpg', download_url: '/media/film-dl.mp4', duration_seconds: 29 }],
        }),
      ),
    )
    renderCollectionMedia('SS27 Drop 1', '/campaign/SS27%20Drop%201')
    await user.click(await screen.findByRole('button', { name: /play ss27 film/i }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const video = document.querySelector('video')
    expect(video).toHaveAttribute('src', '/media/film.mp4')
  })

  it('shows linked Shop-the-look articles in the still lightbox and toggles selection', async () => {
    const user = userEvent.setup()
    let savedIds: string[] = []
    server.use(
      http.get('/admin/api/portal/viewer', () => HttpResponse.json({ role: 'retailer', branding: { name: 'Atelier' }, limits: { selection_max_products: 100 } })),
      http.get('/admin/api/portal/selection', () => HttpResponse.json({ product_ids: savedIds, image_count: savedIds.length, updated_at: null })),
      http.put('/admin/api/portal/selection', async ({ request }) => {
        const body = (await request.json()) as { product_ids: string[] }
        savedIds = body.product_ids
        return HttpResponse.json({ product_ids: savedIds, image_count: savedIds.length, updated_at: null })
      }),
      http.get('/admin/api/portal/collections/:collection/media', () =>
        HttpResponse.json({
          items: [
            {
              id: 'still-look-1',
              kind: 'still',
              title: 'Station Look 1',
              url: '/media/look1.jpg',
              poster_url: '/media/look1-thumb.jpg',
              articles: [
                {
                  product_id: 'prod_blazer',
                  style_number: 'NKF09001',
                  name: { en: 'Linen Blazer' },
                  color_code: 'SND',
                  color_name: 'Sand',
                  thumb_url: '/media/blazer.jpg',
                },
              ],
            },
          ],
        }),
      ),
    )

    renderCollectionMedia('SS27 Drop 1', '/campaign/SS27%20Drop%201')
    expect(await screen.findByText('1 article')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Station Look 1' }))

    const dialog = await screen.findByRole('dialog')
    const link = within(dialog).getByRole('link', { name: /Linen Blazer/i })
    expect(link).toHaveAttribute('href', '/products/prod_blazer?color=SND')
    expect(dialog).toHaveTextContent('NKF09001 · Sand')

    const toggleBtn = within(dialog).getByRole('button', { name: /Add to selection: Linen Blazer/i })
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false')
    await user.click(toggleBtn)
    await waitFor(() => expect(savedIds).toEqual(['prod_blazer::SND']))
    expect(within(dialog).getByRole('button', { name: /In your selection: Linen Blazer/i })).toHaveAttribute('aria-pressed', 'true')
  })

  it('renders nothing when the endpoint returns 404', async () => {
    server.use(
      http.get('/admin/api/portal/collections/:collection/media', () => new HttpResponse(null, { status: 404 })),
    )
    const { container } = renderCollectionMedia('SS27 Drop 2')
    await waitFor(() => {
      expect(container.querySelector('section')).toBeNull()
    })
  })

  it('auto-shows campaign videos on /catalog when the portal only has a single collection', async () => {
    server.use(
      http.get('*/admin/api/portal/facets', () =>
        HttpResponse.json({
          brands: [],
          item_types: [],
          colors: [],
          seasons: [{ value: 'SS27', count: 70 }],
          collections: [{ value: 'SS27 Drop 1', count: 70, video_count: 4 }],
          target_groups: [],
        }),
      ),
      http.get('*/admin/api/portal/products', () => HttpResponse.json({ items: [], total: 0, next_cursor: null })),
      http.get('*/admin/api/portal/collections/:collection/media', ({ params }) => {
        if (decodeURIComponent(String(params.collection)) !== 'SS27 Drop 1') return new HttpResponse(null, { status: 404 })
        return HttpResponse.json({
          collection: 'SS27 Drop 1',
          items: [
            {
              id: 'med_film',
              kind: 'film',
              title: 'SS27 Campaign Film',
              url: 'https://cdn.example.com/film.mp4',
              poster_url: 'https://cdn.example.com/film.jpg',
              download_url: '/admin/api/portal/media/med_film/download?variant=social',
              duration_seconds: 29,
            },
            {
              id: 'med_reel',
              kind: 'reel',
              title: 'SS27 Teaser Reel',
              url: 'https://cdn.example.com/reel.mp4',
              poster_url: 'https://cdn.example.com/reel.jpg',
              download_url: '/admin/api/portal/media/med_reel/download?variant=social',
              duration_seconds: 13,
            },
          ],
        })
      }),
    )

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const rootRoute = createRootRoute({ component: () => <Outlet /> })
    const portalLayout = createRoute({ getParentRoute: () => rootRoute, id: 'portal', component: () => <Outlet /> })
    const catalogRoute = createRoute({ getParentRoute: () => portalLayout, path: '/catalog', component: CatalogScreen })
    const campaignRoute = createRoute({ getParentRoute: () => portalLayout, path: '/campaign/$collection', component: CampaignScreen })
    const router = createRouter({
      routeTree: rootRoute.addChildren([portalLayout.addChildren([catalogRoute, campaignRoute])]),
      history: createMemoryHistory({ initialEntries: ['/catalog'] }),
    })

    render(
      <I18nextProvider i18n={i18next}>
        <QueryClientProvider client={qc}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nextProvider>,
    )

    expect(await screen.findByText('SS27 Campaign Film')).toBeInTheDocument()
    expect(screen.getByText('1 film · 1 reel')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /View all/i })).toHaveAttribute('href', '/campaign/SS27%20Drop%201')
  })

  it('prefetches single-collection and explicit collection campaign media before catalog paints (render-as-you-fetch)', async () => {
    server.use(
      http.get('*/admin/api/portal/facets', () =>
        HttpResponse.json({
          brands: [],
          item_types: [],
          colors: [],
          seasons: [{ value: 'SS27', count: 70 }],
          collections: [{ value: 'SS27 Drop 1', count: 70, video_count: 2 }],
          target_groups: [],
        }),
      ),
      http.get('*/admin/api/portal/products', () => HttpResponse.json({ items: [], total: 0, next_cursor: null })),
      http.get('*/admin/api/portal/collections/:collection/media', async ({ params }) => {
        // Simulate campaign media responding slower than products: the loader must still have it ready.
        await new Promise((r) => setTimeout(r, 40))
        const col = decodeURIComponent(String(params.collection))
        return HttpResponse.json({
          collection: col,
          items: [{ id: `film-${col}`, kind: 'film', title: `${col} Film`, url: '/media/film.mp4', poster_url: '/media/film.jpg' }],
        })
      }),
    )

    const qc1 = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    await prefetchCatalog(qc1, {}, { awaitCampaign: true })
    expect(qc1.getQueryData(collectionMediaQuery('SS27 Drop 1').queryKey)).toEqual([
      expect.objectContaining({ id: 'film-SS27 Drop 1', title: 'SS27 Drop 1 Film' }),
    ])

    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    await prefetchCatalog(qc2, { collection: ['SS27 Drop 2'] }, { awaitCampaign: true })
    expect(qc2.getQueryData(collectionMediaQuery('SS27 Drop 2').queryKey)).toEqual([
      expect.objectContaining({ id: 'film-SS27 Drop 2', title: 'SS27 Drop 2 Film' }),
    ])
  })

  it('keeps /catalog without campaign media when multiple collections exist and none is chosen', async () => {
    let mediaCalls = 0
    server.use(
      http.get('*/admin/api/portal/facets', () =>
        HttpResponse.json({
          brands: [],
          item_types: [],
          colors: [],
          seasons: [{ value: 'SS27', count: 140 }],
          collections: [
            { value: 'SS27 Drop 1', count: 70, video_count: 4 },
            { value: 'SS27 Drop 2', count: 70, video_count: 4 },
          ],
          target_groups: [],
        }),
      ),
      http.get('*/admin/api/portal/products', () => HttpResponse.json({ items: [], total: 0, next_cursor: null })),
      http.get('*/admin/api/portal/collections/:collection/media', () => {
        mediaCalls += 1
        return HttpResponse.json({ collection: 'SS27 Drop 1', items: [] })
      }),
    )

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const rootRoute = createRootRoute({ component: () => <Outlet /> })
    const portalLayout = createRoute({ getParentRoute: () => rootRoute, id: 'portal', component: () => <Outlet /> })
    const catalogRoute = createRoute({ getParentRoute: () => portalLayout, path: '/catalog', component: CatalogScreen })
    const router = createRouter({
      routeTree: rootRoute.addChildren([portalLayout.addChildren([catalogRoute])]),
      history: createMemoryHistory({ initialEntries: ['/catalog'] }),
    })

    render(
      <I18nextProvider i18n={i18next}>
        <QueryClientProvider client={qc}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </I18nextProvider>,
    )

    expect(await screen.findByRole('button', { name: /SS27 Drop 1/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /SS27 Drop 2/i })).toBeInTheDocument()
    expect(mediaCalls).toBe(0)
  })
})

describe('JoinScreen (/join/$token)', () => {
  it('loads brand name, submits signup details, and navigates to portal home', async () => {
    const user = userEvent.setup()
    let submitted: Record<string, unknown> | null = null
    server.use(
      http.get('/admin/api/branding', () =>
        HttpResponse.json({
          name: 'Atelier Nord',
          access_requests_enabled: true,
        }),
      ),
      http.get('/admin/api/join/:token', ({ params }) =>
        HttpResponse.json({
          portal_name: 'Atelier Nord',
          slug: 'atelier-nord',
          token: params.token,
        }),
      ),
      http.post('/admin/api/join/:token', async ({ request }) => {
        submitted = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({
          role: 'retailer',
          email: 'buyer@boutique.test',
          name: 'Mila',
          organisation: 'Boutique Noord',
          csrf_token: 'csrf-123',
        })
      }),
    )

    renderJoinRoute('/join/abc-token')

    expect(await screen.findByRole('heading', { name: /Atelier Nord/i })).toBeInTheDocument()
    await user.type(screen.getByLabelText(/company|shop|store/i), 'Boutique Noord')
    await user.type(screen.getByLabelText(/your name/i), 'Mila')
    await user.type(screen.getByLabelText(/email/i), 'buyer@boutique.test')
    await user.type(screen.getByLabelText(/^new password|^password/i), 'SuperSecret2026!')
    await user.type(screen.getByLabelText(/confirm|repeat/i), 'SuperSecret2026!')

    await user.click(screen.getByRole('button', { name: /create account/i }))

    await waitFor(() => expect(submitted).not.toBeNull())
    expect(submitted).toMatchObject({
      shop_name: 'Boutique Noord',
      name: 'Mila',
      email: 'buyer@boutique.test',
      password: 'SuperSecret2026!',
    })
    expect(await screen.findByText('Portal Home')).toBeInTheDocument()
  })

  it('shows invalid-link notice when token lookup returns 404', async () => {
    server.use(
      http.get('/admin/api/branding', () =>
        HttpResponse.json({
          name: 'Atelier Nord',
          access_requests_enabled: true,
        }),
      ),
      http.get('/admin/api/join/:token', () => new HttpResponse(null, { status: 404 })),
    )

    renderJoinRoute('/join/expired-token')

    expect(await screen.findByRole('link', { name: /request access/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to log in/i })).toBeInTheDocument()
  })

  it('shows a clear duplicate-account message with login and forgot-password links on email_in_use', async () => {
    const user = userEvent.setup()
    server.use(
      http.get('/admin/api/branding', () => HttpResponse.json({ name: 'Atelier Nord', access_requests_enabled: true })),
      http.get('/admin/api/join/:token', ({ params }) =>
        HttpResponse.json({ portal_name: 'Atelier Nord', slug: 'atelier-nord', token: params.token }),
      ),
      http.post('/admin/api/join/:token', () =>
        HttpResponse.json(
          {
            type: 'https://openbrandexchange.org/errors/email_in_use',
            title: 'Conflict',
            status: 409,
            detail: 'This email address already has an account.',
            obx_error: 'email_in_use',
          },
          { status: 409 },
        ),
      ),
    )

    renderJoinRoute('/join/dup-token')

    expect(await screen.findByRole('heading', { name: /Atelier Nord/i })).toBeInTheDocument()
    await user.type(screen.getByLabelText(/company|shop|store/i), 'Boutique Noord')
    await user.type(screen.getByLabelText(/your name/i), 'Mila')
    await user.type(screen.getByLabelText(/email/i), 'existing@boutique.test')
    await user.type(screen.getByLabelText(/^new password|^password/i), 'SuperSecret2026!')
    await user.type(screen.getByLabelText(/confirm|repeat/i), 'SuperSecret2026!')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(await screen.findByText(/already has an account/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^log in$/i })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: /forgot your password/i })).toHaveAttribute('href', '/forgot-password')
  })
})
