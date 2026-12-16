import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router'
import { I18nextProvider } from 'react-i18next'
import i18next from 'i18next'
import { http, HttpResponse } from 'msw'
import { initI18n } from '../src/i18n'
import { CollectionMediaSection } from '../src/screens/portal/CollectionMedia'
import { JoinScreen } from '../src/screens/public/Join'
import { server } from './setup'

beforeAll(async () => {
  await initI18n('en')
})

afterEach(() => server.resetHandlers())

function renderCollectionMedia(collection: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const rootRoute = createRootRoute({ component: () => <CollectionMediaSection collection={collection} /> })
  const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: ['/'] }) })
  return render(
    <I18nextProvider i18n={i18next}>
      <QueryClientProvider client={qc}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  )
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
  it('renders campaign film, reels, and stills and opens the theater dialog', async () => {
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

    renderCollectionMedia('SS27 Drop 1')

    expect(await screen.findByText('SS27 Campaign Film')).toBeInTheDocument()
    expect(screen.getByText('0:28')).toBeInTheDocument()
    expect(screen.getByText('0:13')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'SS27 Reel 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lookbook 1' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /play/i }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    const video = document.querySelector('dialog video, [role="dialog"] video')
    expect(video).toHaveAttribute('src', '/media/film.mp4')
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
