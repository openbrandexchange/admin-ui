import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router'
import { I18nextProvider } from 'react-i18next'
import i18next from 'i18next'
import { http, HttpResponse } from 'msw'
import { initI18n } from '../src/i18n'
import type { FacetValue } from '../src/api/types'
import { groupCollectionsBySeason, orderCollections, pickActiveSeason } from '../src/lib/collections'
import { CollectionRail } from '../src/screens/portal/CollectionRail'
import { BackgroundZipDialog } from '../src/screens/portal/DownloadTools'
import { server } from './setup'

beforeAll(async () => {
  await initI18n('en')
})

afterEach(() => server.resetHandlers())

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const rootRoute = createRootRoute({ component: () => ui })
  const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: ['/'] }) })
  return render(
    <I18nextProvider i18n={i18next}>
      <QueryClientProvider client={qc}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>,
  )
}

describe('collection ordering & season grouping', () => {
  it('orders seasons newest-first and drops in natural numeric order', () => {
    const input: FacetValue[] = [
      { value: 'SS26 Drop 10', count: 25 },
      { value: 'SS27 Drop 2', count: 70 },
      { value: 'SS27 Drop 10', count: 35 },
      { value: 'SS27 Drop 1', count: 71 },
      { value: 'AW26 Drop 1', count: 40 },
      { value: 'SS26 Drop 2', count: 25 },
    ]
    expect(orderCollections(input).map((c) => c.value)).toEqual([
      'SS27 Drop 1',
      'SS27 Drop 2',
      'SS27 Drop 10',
      'AW26 Drop 1',
      'SS26 Drop 2',
      'SS26 Drop 10',
    ])
  })

  it('pushes tiny unreleased trickle drops behind main drops, unless explicitly released', () => {
    const input: FacetValue[] = [
      { value: 'SS27 Drop 3', count: 3 },
      { value: 'SS27 Drop 1', count: 70 },
      { value: 'SS27 Drop 2', count: 65 },
      { value: 'SS27 Drop 4', count: 4, released_at: '2026-12-10T09:00:00Z' },
    ]
    expect(orderCollections(input).map((c) => c.value)).toEqual([
      'SS27 Drop 1',
      'SS27 Drop 2',
      'SS27 Drop 4',
      'SS27 Drop 3',
    ])
  })

  it('groups 24 drops across 4 seasons and keeps the active URL drop season open', () => {
    const seasons = ['AW25', 'SS26', 'AW26', 'SS27']
    const drops: FacetValue[] = []
    for (const s of seasons) {
      for (let d = 1; d <= 6; d++) drops.push({ value: `${s} Drop ${d}`, count: 25 })
    }
    const grouped = groupCollectionsBySeason(drops)
    expect(grouped.useSeasonTabs).toBe(true)
    expect(grouped.groups.map((g) => g.key)).toEqual(['SS27', 'AW26', 'SS26', 'AW25'])
    expect(pickActiveSeason(grouped.groups, 'SS26 Drop 4', null)).toBe('SS26')
    expect(pickActiveSeason(grouped.groups, undefined, null)).toBe('SS27')
  })
})

describe('CollectionRail UI', () => {
  it('renders editorial cover cards with video badge when unfiltered and switches drop on click', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const collections: FacetValue[] = [
      { value: 'SS27 Drop 2', count: 71, cover_url: '/img/d2.jpg', video_count: 2 },
      { value: 'SS27 Drop 1', count: 70, cover_url: '/img/d1.jpg', video_count: 0 },
    ]
    renderWithProviders(<CollectionRail collections={collections} search={{}} onChange={onChange} unfiltered />)

    const buttons = await screen.findAllByRole('button')
    expect(buttons[0]).toHaveTextContent('SS27 Drop 1')
    expect(buttons[1]).toHaveTextContent('SS27 Drop 2')
    expect(screen.getByLabelText(/video/i)).toBeInTheDocument()

    await user.click(buttons[1])
    expect(onChange).toHaveBeenCalledWith({ collection: ['SS27 Drop 2'] })
  })

  it('shows season switcher and caps rail at 6 drops for 24-drop catalogue', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const collections: FacetValue[] = []
    for (const s of ['SS27', 'AW26', 'SS26', 'AW25']) {
      for (let d = 1; d <= 6; d++) collections.push({ value: `${s} Drop ${d}`, count: 25 })
    }
    renderWithProviders(<CollectionRail collections={collections} search={{ collection: ['SS26 Drop 4'] }} onChange={onChange} unfiltered={false} />)

    expect(await screen.findByRole('button', { name: 'SS26' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /SS26 Drop 4/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /SS27 Drop 1/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'SS27' }))
    expect(screen.getByRole('button', { name: /SS27 Drop 1/ })).toBeInTheDocument()
  })
})

describe('BackgroundZipDialog large download shortcut', () => {
  it('offers the 30-day shortcut at 150+ articles and submits updated_since', async () => {
    const user = userEvent.setup()
    let postedBody: Record<string, unknown> | null = null
    server.use(
      http.post('/admin/api/portal/download-jobs', async ({ request }) => {
        postedBody = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ id: 'job_1', status: 'queued', source: 'filter', variant: 'web', created_at: new Date().toISOString() })
      }),
    )
    renderWithProviders(
      <BackgroundZipDialog
        open
        onClose={() => {}}
        title="Download all 600 articles"
        total={600}
        input={{ source: 'filter', filter: {} }}
      />,
    )

    const recentBtn = await screen.findByRole('button', { name: /only new/i })
    expect(recentBtn).toBeInTheDocument()
    await user.click(recentBtn)

    await waitFor(() => expect(postedBody).not.toBeNull())
    const filter = (postedBody as unknown as { filter?: { updated_since?: string } }).filter
    expect(filter?.updated_since).toBeTruthy()
  })

  it('hides the 30-day shortcut below 150 articles', async () => {
    renderWithProviders(
      <BackgroundZipDialog
        open
        onClose={() => {}}
        title="Download all 40 articles"
        total={40}
        input={{ source: 'filter', filter: {} }}
      />,
    )
    await screen.findByRole('button', { name: /prepare zip/i })
    expect(screen.queryByRole('button', { name: /only new/i })).not.toBeInTheDocument()
  })
})
