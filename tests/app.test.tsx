import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { db, DEMO, resetDb } from '../src/mock/db'
import { parseCsv } from '../src/mock/csv'
import { readWorkbook } from '../src/mock/xlsx-read'
import { workbookParts, zip } from '../src/lib/xlsx'
import { lookupOrder } from '../src/queries/portal'
import { server } from './setup'
import { renderApp } from './render'

// The demo accounts are set to Dutch; these tests read English, so they start from a device
// where the visitor already picked English (an explicit choice wins over the account language).
/** jsdom's Blob has neither text() nor arrayBuffer(). */
function read(b: Blob, as: 'text'): Promise<string>
function read(b: Blob, as: 'bytes'): Promise<ArrayBuffer>
function read(b: Blob, as: 'text' | 'bytes') {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = () => reject(r.error)
    if (as === 'text') r.readAsText(b)
    else r.readAsArrayBuffer(b)
  })
}

async function loginAs(who: 'admin' | 'retailer', path = '/login', { deviceChoice = 'en' as string | null } = {}) {
  if (deviceChoice) localStorage.setItem('obx.lang', deviceChoice)
  const r = await renderApp(path)
  await r.user.type(await screen.findByLabelText(/email address/i), DEMO[who].email)
  await r.user.type(screen.getByLabelText(/^password$/i), DEMO[who].password)
  await r.user.click(screen.getByRole('button', { name: /log in/i }))
  return r
}

describe('sign-in', () => {
  it('sends logged-out visitors to the login page', async () => {
    await renderApp('/admin/catalog')
    expect(await screen.findByRole('heading', { name: /log in to maison noor · brand portal/i })).toBeInTheDocument()
  })

  it('shows a clear message for a wrong password', async () => {
    const r = await renderApp('/login')
    await r.user.type(await screen.findByLabelText(/email address/i), DEMO.admin.email)
    await r.user.type(screen.getByLabelText(/^password$/i), 'not-the-password')
    await r.user.click(screen.getByRole('button', { name: /log in/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/email address or password is not correct/i)
  })

  it('takes an admin to the brand admin', async () => {
    await loginAs('admin')
    expect(await screen.findByRole('heading', { name: /hello iris/i })).toBeInTheDocument()
    expect(await screen.findByText('Nordlys Klær')).toBeInTheDocument()
  })

  it('keeps retailers out of the brand admin', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.router.navigate({ to: '/admin' })
    await waitFor(() => expect(r.router.state.location.pathname).toBe('/'))
  })

  it('refreshes the CSRF token once when the node rotated it', async () => {
    await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    db().csrf = 'rotated-token'
    // A mutation after rotation still succeeds: the client re-reads the session and retries.
    const r = await import('../src/api/client')
    await expect(r.req(() => r.api.PATCH('/admin/api/me', { body: { name: 'Iris' } }))).resolves.toMatchObject({ authenticated: true })
  })
})

describe('languages', () => {
  it('follows the account language after login when this device has no choice yet', async () => {
    await loginAs('admin', '/login', { deviceChoice: null })
    expect(await screen.findByRole('heading', { name: /hallo iris/i })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('nl')
  })

  it('switches the login page to Greek and remembers the choice', async () => {
    const r = await renderApp('/login')
    await r.user.selectOptions(await screen.findByTestId('language-switcher'), 'el')
    expect(await screen.findByRole('button', { name: 'Σύνδεση' })).toBeInTheDocument()
    expect(screen.getByLabelText('Διεύθυνση email')).toBeInTheDocument()
    expect(localStorage.getItem('obx.lang')).toBe('el')
    expect(document.documentElement.lang).toBe('el')
  })

  it('keeps an explicit device choice over the account language', async () => {
    localStorage.setItem('obx.lang', 'bg')
    const r = await renderApp('/login', 'bg')
    await r.user.type(await screen.findByLabelText('Имейл адрес'), DEMO.retailer.email)
    await r.user.type(screen.getByLabelText('Парола'), DEMO.retailer.password)
    await r.user.click(screen.getByRole('button', { name: 'Вход' }))
    expect(await screen.findByRole('list', { name: 'Артикули' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('bg')
  })
})

describe('first-run wizard', () => {
  it('sets up a fresh portal with a setup code and the admin’s own password', async () => {
    resetDb('fresh')
    const r = await renderApp('/admin')
    await screen.findByRole('heading', { name: /set up your brand portal/i })
    await r.user.type(screen.getByLabelText(/setup code/i), 'WRONG-CODE')
    await r.user.click(screen.getByRole('button', { name: /next/i }))
    await r.user.type(await screen.findByLabelText(/company name/i), 'MAISON NOOR Group')
    await r.user.click(screen.getByRole('button', { name: /next/i }))
    await r.user.click(await screen.findByRole('button', { name: /next/i }))
    await r.user.type(await screen.findByLabelText(/your name/i), 'Iris')
    await r.user.type(screen.getByLabelText(/email address/i), 'iris@maison-noor.example')
    await r.user.type(screen.getByLabelText(/^password$/i), 'short')
    await r.user.type(screen.getByLabelText(/repeat the password/i), 'short')
    await r.user.click(screen.getByRole('button', { name: /finish/i }))
    expect(await screen.findByText(/use at least 10 characters/i)).toBeInTheDocument()

    await r.user.clear(screen.getByLabelText(/^password$/i))
    await r.user.type(screen.getByLabelText(/^password$/i), 'a long passphrase')
    await r.user.clear(screen.getByLabelText(/repeat the password/i))
    await r.user.type(screen.getByLabelText(/repeat the password/i), 'a long passphrase')
    await r.user.click(screen.getByRole('button', { name: /finish/i }))
    // The wrong code sends the user back to step 1 with an inline message.
    expect(await screen.findByText(/this setup code is not correct/i)).toBeInTheDocument()
    await r.user.clear(screen.getByLabelText(/setup code/i))
    await r.user.type(screen.getByLabelText(/setup code/i), DEMO.setupCode)
    await r.user.click(await screen.findByRole('button', { name: /next/i }))
    // The refusal of the old code does not follow the user to the next step.
    await screen.findByLabelText(/company name/i)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    for (let i = 0; i < 2; i++) await r.user.click(await screen.findByRole('button', { name: /next/i }))
    await r.user.click(await screen.findByRole('button', { name: /finish/i }))
    expect(await screen.findByRole('heading', { name: /hello iris/i })).toBeInTheDocument()
    expect(db().users[0]).toMatchObject({ email: 'iris@maison-noor.example', role: 'admin' })
  })

  it('takes over the setup code an installer put in the address fragment', async () => {
    resetDb('fresh')
    await renderApp(`/setup#code=${DEMO.setupCode}`)
    expect(await screen.findByLabelText(/setup code/i)).toHaveValue(DEMO.setupCode)
  })
})

describe('retailer portal', () => {
  it('lists the visible catalog and filters by product type', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    expect(await screen.findByText(/^11 articles$/i)).toBeInTheDocument()
    await r.user.click(await screen.findByRole('button', { name: /^product type/i }))
    await r.user.click(within(await screen.findByRole('group', { name: /product type/i })).getByRole('checkbox', { name: /jeans/i }))
    await waitFor(() => expect(within(screen.getByRole('list', { name: /articles/i })).getAllByRole('listitem')).toHaveLength(1))
    expect(r.router.state.location.search).toMatchObject({ item_type: ['jeans'] })
  })

  it('filters on two material claims at once and downloads exactly that filter', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.user.click(await screen.findByRole('button', { name: /^sustainability/i }))
    const claims = await screen.findByRole('group', { name: /^sustainability$/i })
    // Names from the node's vocabulary, with counts.
    expect(within(claims).getByRole('checkbox', { name: /^post-consumer/i })).toBeInTheDocument()
    await r.user.click(within(claims).getByRole('checkbox', { name: /^organic/i }))
    await waitFor(() => expect(screen.getByText(/^1 article$/i)).toBeInTheDocument())
    await r.user.click(within(screen.getByRole('group', { name: /^sustainability$/i })).getByRole('checkbox', { name: /^post-consumer/i }))
    await waitFor(() => expect(screen.getByText(/^2 articles$/i)).toBeInTheDocument())
    const grid = screen.getByRole('list', { name: /articles/i })
    expect(within(grid).getAllByRole('link', { name: /MN-1003|MN-1009/ }).length).toBeGreaterThanOrEqual(2)
    expect(r.router.state.location.search).toMatchObject({ qualifier: ['organic', 'post_consumer'] })
    expect(within(screen.getByRole('group', { name: /^sustainability$/i })).getByRole('checkbox', { name: /^organic/i })).toBeChecked()
    // The filter count on the phone's "Filters" button includes both.
    expect(screen.getByRole('button', { name: /^filters/i })).toHaveTextContent('2')
    const sent: unknown[] = []
    const listen = async ({ request }: { request: Request }) => {
      if (request.method === 'POST' && request.url.endsWith('/portal/download-jobs')) sent.push(await request.clone().json())
    }
    server.events.on('request:start', listen)
    await r.user.click(screen.getByRole('button', { name: /^download all$/i }))
    const dialog = await screen.findByRole('dialog')
    await r.user.click(within(dialog).getByRole('button', { name: /prepare zip/i }))
    await waitFor(() => expect(db().downloadJobs).toHaveLength(1))
    server.events.removeListener('request:start', listen)
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ source: 'filter', filter: { qualifier: ['organic', 'post_consumer'] } })
  })

  it('hides the sustainability filter when the node sends no qualifiers facet', async () => {
    server.use(
      http.get('*/admin/api/portal/facets', () => HttpResponse.json({ brands: [], item_types: [{ value: 'jeans', count: 1 }], colors: [], seasons: [], collections: [], target_groups: [] })),
    )
    await loginAs('retailer')
    await screen.findByRole('button', { name: /^product type/i })
    expect(screen.queryByRole('button', { name: /^sustainability/i })).toBeNull()
  })

  it('only shows what the retailer’s grant allows', async () => {
    const d = db()
    const trail = d.brands.find((b) => b.external_id === 'noor-atelier')!
    d.retailers[0].brand_ids = [trail.id]
    await loginAs('retailer')
    const grid = await screen.findByRole('list', { name: /articles/i })
    await waitFor(() => expect(within(grid).getAllByRole('listitem')).toHaveLength(2))
  })

  it('selects articles optimistically and keeps the selection on the server', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.user.click(screen.getAllByRole('checkbox', { name: /select mn-1001/i })[0])
    expect(await screen.findByRole('link', { name: /1 article selected/i })).toBeInTheDocument()
    await waitFor(() => expect(db().selections.usr_buyer).toHaveLength(1))
    await r.user.click(screen.getByRole('link', { name: /1 article selected/i }))
    expect(await screen.findByRole('heading', { name: /your selection/i })).toBeInTheDocument()
    expect(await screen.findByText(/1 article, 2 images/i)).toBeInTheDocument()
  })

  it('sorts a pasted order into ready, photos to follow and not recognised', async () => {
    // MN-1003 in rust has no photos yet: known to the brand, so "photos to follow", not "not found".
    for (const a of db().assets) if (a.data.product_external_id === 'MN-1003' && a.data.color_code === 'RST') a.status = 'unpublished'
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.router.navigate({ to: '/ean' })
    expect(await screen.findByRole('heading', { name: /download your order/i })).toBeInTheDocument()
    await r.user.click(screen.getByLabelText(/or paste article numbers/i))
    // An article number keeps its dash: never cut into "01219" and "62".
    await r.user.paste('MN-1001-NVY; 2000100101025\nMN-1002 NKS01219-62\tMN-1003-RST')
    // Pasted lines; what is a code is the node's to say.
    expect(screen.getByText('Lines: 2')).toBeInTheDocument()
    await r.user.click(screen.getByRole('button', { name: /find my order/i }))
    const ready = await screen.findByRole('list', { name: /ready to download/i })
    // MN-1001 navy (two codes), MN-1002 in both its colours.
    expect(within(ready).getAllByRole('listitem')).toHaveLength(3)
    const soon = screen.getByRole('list', { name: /photos to follow/i })
    expect(within(soon).getByText('MN-1003-RST')).toBeInTheDocument()
    expect(within(soon).getByText(/Boxy Tee · Rust/)).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: /not recognised/i })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['NKS01219-62'])

    const sent: unknown[] = []
    const listen = async ({ request }: { request: Request }) => {
      if (request.method === 'POST' && request.url.endsWith('/portal/download-jobs')) sent.push(await request.clone().json())
    }
    server.events.on('request:start', listen)
    await r.user.click(screen.getByRole('button', { name: /download my order/i }))
    const dialog = await screen.findByRole('dialog')
    // Article data always goes along; there is no box to tick.
    expect(within(dialog).getByText(/article data \(CSV, Excel\) is in the zip/i)).toBeInTheDocument()
    expect(within(dialog).queryByRole('checkbox')).toBeNull()
    await r.user.click(within(dialog).getByRole('button', { name: /prepare zip/i }))
    await waitFor(() => expect(sent).toHaveLength(1))
    server.events.removeListener('request:start', listen)
    expect(sent[0]).toMatchObject({ source: 'products', variant: 'web', include_data_csv: true })
    expect((sent[0] as { product_ids: string[] }).product_ids).toHaveLength(2)
    expect([...(sent[0] as { article_ids: string[] }).article_ids].sort()).toEqual(['MN-1001-NVY', 'MN-1002-BLK', 'MN-1002-OLV'])
  })

  it('adds a found order to the selection', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.router.navigate({ to: '/ean' })
    await r.user.click(await screen.findByLabelText(/or paste article numbers/i))
    await r.user.paste('2000100101018')
    await r.user.click(screen.getByRole('button', { name: /find my order/i }))
    await r.user.click(await screen.findByRole('button', { name: /add 1 article to selection/i }))
    expect(await screen.findByText(/1 article added/i)).toBeInTheDocument()
  })

  it('links an ordered colour to that colour, and counts the files of the download as the node does', async () => {
    const line = (color: string) => ({ product_id: db().products.find((p) => p.data.style_number === 'MN-1002')!.id, article_id: `a-${color}`, style_number: 'MN-1002', name: { en: 'Coat' }, color_code: color, color_name: color, thumb_url: null, image_count: 4, inputs: [] })
    // The same number twice (two colours of a held drop): both are listed.
    const soon = { input: 'MN-1003', style_number: 'MN-1003', name: null, color_name: null, collection: null }
    server.use(http.post('*/admin/api/portal/order-lookup', () => HttpResponse.json({ ready: [line('BLK'), line('OLV')], coming_soon: [soon, soon], unknown: [], total_images: 6 })))
    const warnings = vi.spyOn(console, 'error').mockImplementation(() => {})
    db().settings.portal!.allow_article_data_export = false
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.router.navigate({ to: '/ean' })
    await r.user.click(await screen.findByLabelText(/or paste article numbers/i))
    await r.user.paste('MN-1002')
    await r.user.click(screen.getByRole('button', { name: /find my order/i }))
    const ready = await screen.findByRole('list', { name: /ready to download/i })
    const colours = within(ready).getAllByRole('link').map((a) => new URL((a as HTMLAnchorElement).href).searchParams.get('color'))
    expect(colours).toEqual(['BLK', 'OLV'])
    expect(within(screen.getByRole('list', { name: /photos to follow/i })).getAllByRole('listitem')).toHaveLength(2)
    expect(warnings.mock.calls.flat().filter((w) => String(w).includes('same key'))).toEqual([])
    warnings.mockRestore()
    await r.user.click(screen.getByRole('button', { name: /download my order/i }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/6 images/i)).toBeInTheDocument()
    // The brand switched its article data off: the dialog does not promise it.
    expect(within(dialog).queryByText(/article data/i)).toBeNull()
  })

  it('takes an order of thousands of words, and stops only at the size a node takes', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.router.navigate({ to: '/ean' })
    const box = await screen.findByLabelText(/or paste article numbers/i)
    const submit = screen.getByRole('button', { name: /find my order/i })
    fireEvent.change(box, { target: { value: 'MN-1001-NVY Sweater Navy 2 4 6 49.95\n'.repeat(600) } })
    expect(submit).toBeEnabled()
    expect(screen.getByText('Lines: 600')).toBeInTheDocument()
    fireEvent.change(box, { target: { value: 'é'.repeat(1024 * 1024 + 1) } })
    expect(submit).toBeDisabled()
    expect(screen.getByText(/more than allowed at once/i)).toBeInTheDocument()
    fireEvent.change(box, { target: { value: '  \n ' } })
    expect(submit).toBeDisabled()
  })

  it('says so when a dropped file is no order, and takes the files a node reads', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.router.navigate({ to: '/ean' })
    const zone = await screen.findByText(/drop your order here/i)
    fireEvent.drop(zone, { dataTransfer: { files: [new File(['x'], 'order.docx')] } })
    expect(await screen.findByRole('alert')).toHaveTextContent(/file type is not supported/i)
    expect(screen.getByRole('button', { name: /find my order/i })).toBeDisabled()
    for (const name of ['order.tsv', 'order.ods', 'order.XLSM', 'order.xlsb', 'order.pdf']) {
      fireEvent.drop(screen.getByText(/drop your order here/i), { dataTransfer: { files: [new File(['x'], name)] } })
      expect(await screen.findByText(name)).toBeInTheDocument()
      expect(screen.queryByRole('alert')).toBeNull()
      await r.user.click(screen.getByRole('button', { name: /remove file/i }))
    }
  })

  it('sends a long order to an older node in parts, a UTF-16 file included', async () => {
    server.use(http.post('*/admin/api/portal/order-lookup', () => HttpResponse.json({ obx_error: 'not_found', status: 404, title: 'x', type: 'x' }, { status: 404 })))
    const sent: string[][] = []
    server.use(
      http.post('*/admin/api/portal/gtin-lookup', async ({ request }) => {
        const { gtins } = (await request.json()) as { gtins: string[] }
        sent.push(gtins)
        return HttpResponse.json({ results: gtins.map((input) => ({ input, gtin: null, status: 'unmatched', product_id: null, variant_id: null })), products: [] })
      }),
    )
    const text = Array.from({ length: 2500 }, (_, i) => `NKS${i}`).join('\r\n')
    const utf16 = new Uint8Array(2 + text.length * 2)
    utf16.set([0xff, 0xfe])
    for (let i = 0; i < text.length; i++) utf16[2 + 2 * i] = text.charCodeAt(i)
    const file = new File([utf16], 'order.tsv')
    Object.assign(file, { arrayBuffer: () => read(file, 'bytes') })
    const answer = await lookupOrder({ text: '', file })
    expect(sent.map((s) => s.length)).toEqual([2000, 500])
    expect(answer.unknown).toHaveLength(2500)
    expect(answer.unknown[0]).toEqual({ input: 'NKS0' })
  })

  it('falls back to the EAN lookup on a node without order lookup', async () => {
    server.use(http.post('*/admin/api/portal/order-lookup', () => HttpResponse.json({ obx_error: 'not_found', status: 404, title: 'x', type: 'x' }, { status: 404 })))
    const sent: unknown[] = []
    const listen = async ({ request }: { request: Request }) => {
      if (request.url.endsWith('/portal/gtin-lookup')) sent.push(await request.clone().json())
    }
    server.events.on('request:start', listen)
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.router.navigate({ to: '/ean' })
    await r.user.click(await screen.findByLabelText(/or paste article numbers/i))
    await r.user.paste('2000100101018; 2000100101025\nNKS01219-62')
    await r.user.click(screen.getByRole('button', { name: /find my order/i }))
    const ready = await screen.findByRole('list', { name: /ready to download/i })
    server.events.removeListener('request:start', listen)
    expect(within(ready).getAllByRole('listitem')).toHaveLength(1)
    expect(within(screen.getByRole('list', { name: /not recognised/i })).getByText('NKS01219-62')).toBeInTheDocument()
    expect(sent[0]).toEqual({ gtins: ['2000100101018', '2000100101025', 'NKS01219-62'] })
    // Such a node does not say what its zip holds: a CSV.
    await r.user.click(screen.getByRole('button', { name: /download my order/i }))
    expect(within(await screen.findByRole('dialog')).getByText(/article data \(CSV\) is in the zip/i)).toBeInTheDocument()
  })

  it('offers the web version first, even when originals are allowed', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.user.click(screen.getAllByRole('link', { name: /MN-1001/ })[0])
    const versions = await screen.findByRole('radiogroup', { name: /file version/i })
    expect(within(versions).getByRole('radio', { name: /original/i })).not.toBeChecked()
    expect(within(versions).getByRole('radio', { name: /web/i })).toBeChecked()
  })

  it('hides original downloads when the brand does not allow them', async () => {
    db().settings.portal!.allow_original_download = false
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.user.click(screen.getAllByRole('link', { name: /MN-1001/ })[0])
    const versions = await screen.findByRole('radiogroup', { name: /file version/i })
    expect(within(versions).queryByRole('radio', { name: /original/i })).toBeNull()
    expect(within(versions).getByRole('radio', { name: /web/i })).toBeChecked()
  })

  it('prepares the zip in the file version picked in the dialog', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.router.navigate({ to: '/ean' })
    await r.user.click(await screen.findByLabelText(/or paste article numbers/i))
    await r.user.paste('2000100101018')
    await r.user.click(screen.getByRole('button', { name: /find my order/i }))
    await r.user.click(await screen.findByRole('button', { name: /download my order/i }))
    const dialog = await screen.findByRole('dialog')
    const versions = within(dialog).getByRole('radiogroup', { name: /file version/i })
    await r.user.click(within(versions).getByRole('radio', { name: /^square$/i }))
    expect(within(versions).getByRole('radio', { name: /^square$/i })).toBeChecked()
    await r.user.click(within(dialog).getByRole('button', { name: /prepare zip/i }))
    await waitFor(() => expect(db().downloadJobs[0]?.variant).toBe('square'))
  })

  it('shows the label information and measurements of a suitcase', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.user.click(screen.getAllByRole('link', { name: /MN-1008/ })[0])
    const label = await screen.findByRole('region', { name: /label information/i })
    expect(within(label).getByText(/100% Polypropylene/)).toBeInTheDocument()
    expect(within(label).getByText(/100% Polyester \(Recycled\)/)).toBeInTheDocument()
    expect(within(label).getByText('Do not wash')).toBeInTheDocument()
    expect(within(label).getByText('China')).toBeInTheDocument()
    expect(within(label).queryByText(/animal origin/i)).toBeNull()
    const sizes = screen.getByRole('region', { name: /sizes and ean/i })
    expect(within(sizes).getAllByText('Black').length).toBeGreaterThan(0)
    expect(within(sizes).getByText('CABIN PLUS')).toBeInTheDocument()
    const measures = screen.getByRole('region', { name: /^measurements$/i })
    expect(within(measures).getByText('55 × 40 × 20 cm')).toBeInTheDocument()
    expect(within(measures).getByText('55 × 40 × 23 cm')).toBeInTheDocument()
    expect(within(measures).getByText('2.6 kg')).toBeInTheDocument()
    expect(within(measures).getByText(/36 L · 42 L expanded/)).toBeInTheDocument()
    const features = screen.getByRole('region', { name: /features/i })
    expect(within(features).getByText('Hard shell')).toBeInTheDocument()
    expect(within(features).getByText('TSA combination lock')).toBeInTheDocument()
    expect(within(features).getByText('4')).toBeInTheDocument()
    expect(screen.getByText('Cabin size')).toBeInTheDocument()
  })

  it('shows footwear materials, certifications, the animal-origin line and second sizes', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.user.click(screen.getAllByRole('link', { name: /MN-1010/ })[0])
    const label = await screen.findByRole('region', { name: /label information/i })
    expect(within(label).getByText('Footwear materials')).toBeInTheDocument()
    expect(within(label).getByText('Other materials')).toBeInTheDocument()
    expect(within(label).getByText('LWG')).toBeInTheDocument()
    expect(within(label).getByText(/a material is certified/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: /^measurements$/i })).toHaveTextContent(/Shaft height/)
    expect(screen.getByRole('region', { name: /features/i })).toHaveTextContent('Detachableinsole')

    await r.router.navigate({ to: '/' })
    await r.user.click((await screen.findAllByRole('link', { name: /MN-1004/ }))[0])
    const jeans = await screen.findByRole('region', { name: /label information/i })
    expect(within(jeans).getByText('Contains non-textile parts of animal origin')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: /sizes and ean/i })).getByText('30/32')).toBeInTheDocument()
    const measures = screen.getByRole('region', { name: /^measurements$/i })
    expect(within(measures).getByText('34/32')).toBeInTheDocument()
    expect(within(measures).getAllByText('81 cm').length).toBe(3)
  })

  it('exports measurements and features in the import format’s columns', async () => {
    await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    const res = await fetch('http://localhost/admin/api/portal/products/data.csv?delimiter=comma')
    const text = await res.text()
    const [head, ...lines] = (text).replace(/^\uFEFF/, '').trim().split('\r\n')
    const cols = head.split(',')
    for (const c of ['item_subtype', 'contains_animal_origin', 'footwear_materials', 'certifications', 'feature:wheels', 'feature:detachable_parts', 'color_family', 'size_length', 'height_cm', 'weight_kg', 'volume_expanded_l', 'strap_length_cm', 'laptop_max_inch', 'inseam_cm']) expect(cols, c).toContain(c)
    const rows = lines.map((l) => Object.fromEntries(parseCsv(l)[0].map((v, i) => [cols[i], v])))
    const cabin = rows.find((x) => x.sku === 'MN-1008-BLK-CABIN')!
    expect(cabin).toMatchObject({ 'feature:wheels': '4', 'feature:expandable': 'yes', height_cm: '55', weight_kg: '2.6', volume_expanded_l: '42', color_family: 'black', materials: 'shell: 100% polypropylene; lining: 100% polyester (recycled)' })
    const satchel = rows.find((x) => x.sku === 'MN-1009-CHR-ONESIZE')!
    expect(satchel).toMatchObject({ strap_length_cm: '85-140', laptop_max_inch: '15.6', 'feature:detachable_parts': 'shoulder_strap', certifications: 'grs:CU 200901 (material)', contains_animal_origin: 'no' })
  })

  it('downloads the article data as Excel with the CSV export\'s columns and rows', async () => {
    const saved: Blob[] = []
    const had = URL.createObjectURL
    URL.createObjectURL = (b: Blob) => (saved.push(b), 'blob:x')
    try {
      const r = await loginAs('retailer')
      await screen.findByRole('list', { name: /articles/i })
      await r.user.click(screen.getByRole('button', { name: 'Article data (Excel)' }))
      await waitFor(() => expect(saved).toHaveLength(1))
      expect(saved[0].type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      const book = readWorkbook(new Uint8Array(await read(saved[0], 'bytes'))).map((row) => row.map((c) => c.text))
      const csv = await (await fetch('http://localhost/admin/api/portal/products/data.csv?delimiter=comma')).text()
      expect(book).toEqual(parseCsv(csv))
      expect(book[0][0]).toBe('brand')
    } finally {
      URL.createObjectURL = had
    }
  })

  it('downloads Excel and CSV of the chosen collection only', async () => {
    const asked: URL[] = []
    const listen = ({ request }: { request: Request }) => void (request.url.includes('/portal/products/data.csv') && asked.push(new URL(request.url)))
    const had = URL.createObjectURL
    URL.createObjectURL = () => 'blob:x'
    server.events.on('request:start', listen)
    try {
      const r = await loginAs('retailer', '/login?redirect=%2F%3Fcollection%3DNocturne')
      await screen.findByRole('list', { name: /articles/i })
      await r.user.click(screen.getByRole('button', { name: 'Article data (Excel)' }))
      await r.user.click(screen.getByRole('button', { name: 'Article data (CSV)' }))
      await waitFor(() => expect(asked).toHaveLength(2))
      for (const url of asked) expect(url.searchParams.getAll('collection')).toEqual(['Nocturne'])
    } finally {
      server.events.removeListener('request:start', listen)
      URL.createObjectURL = had
    }
  })

  it('links a finished background zip directly, so the browser saves it to disk', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    const u = db().users.find((x) => x.role === 'retailer')!
    db().downloadJobs.unshift({ id: 'job_done', user_id: u.id, status: 'succeeded', source: 'products', variant: 'web', include_data_csv: true, created_at: new Date().toISOString(), finished_at: new Date().toISOString(), expires_at: new Date(Date.now() + 864e5).toISOString(), progress: { done: 4, total: 4 }, file_url: null, bytes: 1024, files: 4, error: null })
    await r.router.navigate({ to: '/downloads' })
    const link = await screen.findByRole('link', { name: /^download$/i })
    expect(link).toHaveAttribute('download')
    expect(link.getAttribute('href')).toMatch(/\/admin\/api\/portal\/download-jobs\/job_done\/file$/)
    expect(screen.getByText(/^Order · Web/)).toBeInTheDocument()
  })

  it('sends the user to the login page when the session ends', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    server.use(http.get('*/admin/api/portal/download-jobs', () => ((db().sessionUserId = null), HttpResponse.json({ obx_error: 'unauthorized', status: 401, title: 'x', type: 'x' }, { status: 401 }))))
    await r.router.navigate({ to: '/downloads' })
    await waitFor(() => expect(r.router.state.location.pathname).toBe('/login'))
  })
})

describe('brand admin', () => {
  it('shows the cron address again on a portal that needs one', async () => {
    db().settings.node!.cron = { url: 'https://brands.maison-noor.example/cron?key=abc123', command: null, last_run_at: null }
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/settings', search: { tab: 'system' } })
    expect(await screen.findByText('https://brands.maison-noor.example/cron?key=abc123')).toBeInTheDocument()
    expect(screen.getByText(/not called yet/i)).toBeInTheDocument()
  })

  it('approves an access request and shows the invitation link when email is off', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/requests' })
    await r.user.click(await screen.findByRole('button', { name: /^approve$/i }))
    const dialog = await screen.findByRole('dialog')
    await r.user.click(within(dialog).getByRole('button', { name: /^approve$/i }))
    expect(await screen.findByText(/nordlys klær is approved/i)).toBeInTheDocument()
    expect((screen.getByRole('textbox', { name: /invitation link/i }) as HTMLInputElement).value).toMatch(/\/invite\/inv_/)
    expect(db().retailers.some((x) => x.name === 'Nordlys Klær')).toBe(true)
  })

  it('shows the requested API key once when the retailer asked on the web page', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/requests' })
    await r.user.click(await screen.findByRole('button', { name: /^approve$/i }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('checkbox', { name: /create an api key/i })).toBeChecked()
    await r.user.click(within(dialog).getByRole('button', { name: /^approve$/i }))
    await r.user.click(await screen.findByRole('button', { name: /show the key/i }))
    const secret = (await screen.findByRole('textbox', { name: /client secret/i })) as HTMLInputElement
    const client = db().apiClients.find((c) => c.name === 'Nordlys Klær (requested)')!
    expect(secret.value).toBe(client.secret)
  })

  it('writes an invitation in the shop’s language, from its country', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    const shop = db().retailers.find((x) => x.name === 'Alpenhaus Mode')!
    await r.router.navigate({ to: '/admin/retailers/$id', params: { id: shop.id } })
    expect(await screen.findByLabelText(/language of the email/i)).toHaveValue('de')
    await r.user.type(screen.getByLabelText(/email address/i), 'lena@alpenhaus.example')
    await r.user.click(screen.getByRole('button', { name: /^invite$/i }))
    await waitFor(() => expect(db().users.find((u) => u.email === 'lena@alpenhaus.example')).toMatchObject({ language: 'de', retailer_id: shop.id }))
  })

  it('says a scheduled import needs an https address, without codes or repeats', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/automation/sources/new' })
    await r.user.type(await screen.findByLabelText(/^name$/i), 'Nightly PIM export')
    await r.user.type(screen.getByLabelText(/web address of the csv or zip/i), 'http://exports.maison-noor.example/products.csv')
    await r.user.click(screen.getByRole('button', { name: /save scheduled import/i }))
    expect(await screen.findByText(/starting with https:\/\//i)).toBeInTheDocument()
    expect(screen.queryByText(/this address is not allowed/i)).not.toBeInTheDocument()
    expect(screen.queryByText('/config/url')).not.toBeInTheDocument()
    expect(db().importSources).toHaveLength(0)
  })

  it('declines a request with a reason', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/requests' })
    await r.user.click(await screen.findByRole('button', { name: /^decline$/i }))
    await r.user.type(await screen.findByLabelText(/reason/i), 'We only supply shops in the Benelux.')
    await r.user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^decline$/i }))
    await waitFor(() => expect(db().accessRequests[0]).toMatchObject({ status: 'rejected', reason: 'We only supply shops in the Benelux.' }))
  })

  it('creates an access key that is shown once and fills in the recipes', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/automation', search: { tab: 'tokens' } })
    await r.user.type(await screen.findByLabelText(/^name$/i), 'PIM nightly')
    await r.user.click(screen.getByRole('button', { name: /create access key/i }))
    const secret = (await screen.findByRole('textbox', { name: /access key for pim nightly/i })) as HTMLInputElement
    expect(secret.value).toMatch(/^obxi_/)
    await r.user.click(screen.getByRole('button', { name: /show ready-made recipes/i }))
    expect(await screen.findByTestId('recipe-code')).toHaveTextContent(secret.value)
    // The list never shows the secret again, only its prefix.
    await r.router.navigate({ to: '/admin/automation', search: { tab: 'tokens' } })
    expect(await screen.findByText('PIM nightly')).toBeInTheDocument()
  })

  it('publishes and unpublishes an article with an optimistic switch', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/catalog/$externalId', params: { externalId: 'MN-1001' } })
    const sw = await screen.findByRole('switch', { name: /published/i })
    expect(sw).toHaveAttribute('aria-checked', 'true')
    await r.user.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await waitFor(() => expect(db().products.find((p) => p.external_id === 'MN-1001')!.status).toBe('unpublished'))
  })

  it('adds a retailer whose website was typed without https://', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/retailers/new' })
    await r.user.type(await screen.findByLabelText(/shop or company name/i), 'Modehaus Berg')
    await r.user.type(screen.getByLabelText(/^website$/i), 'www.modehaus-berg.example')
    await r.user.click(screen.getByRole('button', { name: /add retailer/i }))
    await waitFor(() => expect(db().retailers.find((x) => x.name === 'Modehaus Berg')?.website).toBe('https://www.modehaus-berg.example'))
  })

  it('shows label warnings with their legal basis, as warnings that do not block', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    const run = db().importRuns.find((x) => x.dry_run)!
    await r.router.navigate({ to: '/admin/imports/$id', params: { id: run.id } })
    expect(await screen.findByText(/these are warnings, not errors/i)).toBeInTheDocument()
    expect(screen.getByText('Fibre composition missing')).toBeInTheDocument()
    expect(screen.getByText('Animal origin not stated')).toBeInTheDocument()
    expect(screen.getAllByText('Footwear materials missing')).toHaveLength(2)
    expect(screen.getByText(/Percentages do not add up to 100%/)).toBeInTheDocument()
    expect(screen.getAllByText(/Regulation \(EU\) No 1007\/2011/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Directive 94/11/EC')).toHaveLength(2)
    expect(screen.queryByText(/rows with a problem were skipped/i)).toBeNull()
  })

  it('shows the article data on the article screen and keeps it when saving', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/catalog/$externalId', params: { externalId: 'MN-1009' } })
    expect(await screen.findByText('GRS')).toBeInTheDocument()
    expect(screen.getByText('Laptop compartment')).toBeInTheDocument()
    expect(screen.getByText('up to 15.6 inches')).toBeInTheDocument()
    expect(screen.getByText('85–140 cm')).toBeInTheDocument()
    await r.user.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(screen.getByText(/^saved$/i)).toBeInTheDocument())
    const p = db().products.find((x) => x.external_id === 'MN-1009')!
    expect(p.data.features).toMatchObject({ laptop_compartment: true, detachable_parts: ['shoulder_strap'] })
    expect(p.data.certifications).toEqual([{ scheme: 'grs', licence_number: 'CU 200901', scope: 'material' }])
    expect(p.data.contains_animal_origin).toBe(false)
    expect(p.data.item_subtype).toBe('laptop_bag')
  })

  it('edits the composition with codes from the vocabularies and saves codes only', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/catalog/$externalId', params: { externalId: 'MN-1009' } })
    const outer = await screen.findByRole('group', { name: 'Outer' })
    expect(within(outer).getByLabelText('Material')).toHaveValue('polyester')
    // Two claims on one fibre: both ticked, in a group named after the fibre.
    const claims = within(outer).getByRole('group', { name: /^sustainability\b.*100% polyester/i })
    expect(within(claims).getByRole('checkbox', { name: 'Recycled' })).toBeChecked()
    expect(within(claims).getByRole('checkbox', { name: 'Post-consumer' })).toBeChecked()
    expect(within(claims).getByRole('checkbox', { name: 'Organic' })).not.toBeChecked()
    await r.user.click(within(claims).getByRole('checkbox', { name: 'Post-consumer' }))
    await r.user.click(within(claims).getByRole('checkbox', { name: 'Pre-consumer' }))
    await r.user.click(within(outer).getByRole('button', { name: 'Add material' }))
    const pct = within(outer).getAllByLabelText('Percentage')
    await r.user.type(pct[1], '5')
    await r.user.click(screen.getByRole('button', { name: /^save$/i }))
    expect(await screen.findByText(/choose a material on every line you use/i)).toBeInTheDocument()
    await r.user.selectOptions(within(outer).getAllByLabelText('Material')[1], 'elastane')
    await r.user.clear(pct[0])
    await r.user.type(pct[0], '95')
    await r.user.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(screen.getByText(/^saved$/i)).toBeInTheDocument())
    const p = db().products.find((x) => x.external_id === 'MN-1009')!
    expect(p.data.materials).toEqual([
      { part: { code: 'outer' }, fibers: [{ material: { code: 'polyester' }, percentage: 95, qualifiers: [{ code: 'recycled' }, { code: 'pre_consumer' }] }, { material: { code: 'elastane' }, percentage: 5, qualifiers: [] }] },
      { part: { code: 'lining' }, fibers: [{ material: { code: 'polyamide' }, percentage: 100, qualifiers: [] }] },
    ])
    expect(p.data.care).toEqual(['hand_wash', 'do_not_bleach', 'do_not_tumble_dry', 'do_not_iron', 'do_not_dry_clean'].map((code) => ({ code })))
  })

  it('gives a fibre without claims two of them and saves them in the order ticked', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/catalog/$externalId', params: { externalId: 'MN-1004' } })
    const main = await screen.findByRole('group', { name: 'Main fabric' })
    const claims = within(main).getAllByRole('group', { name: /^sustainability/i })
    expect(claims).toHaveLength(2)
    expect(within(claims[0]).getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked)).toHaveLength(0)
    await r.user.click(within(claims[0]).getByRole('checkbox', { name: 'Regenerative' }))
    await r.user.click(within(claims[0]).getByRole('checkbox', { name: 'Organic' }))
    await r.user.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(screen.getByText(/^saved$/i)).toBeInTheDocument())
    const p = db().products.find((x) => x.external_id === 'MN-1004')!
    expect(p.data.materials[0].fibers[0]).toEqual({ material: { code: 'cotton' }, percentage: 98, qualifiers: [{ code: 'regenerative' }, { code: 'organic' }] })
    expect(p.data.materials[0].fibers[1]).toEqual({ material: { code: 'elastane' }, percentage: 2, qualifiers: [] })
    // The article screen shows them as the retailer will read them.
    expect(await screen.findByText(/98% Cotton \(Regenerative, Organic\)/)).toBeInTheDocument()
  })

  it('shows names in the reader\'s language, the qualifier next to the material and care by category', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.user.click(screen.getAllByRole('link', { name: /MN-1009/ })[0])
    const label = await screen.findByRole('region', { name: /label information/i })
    expect(within(label).getByText(/100% Polyester \(Recycled, Post-consumer\)/)).toBeInTheDocument()
    expect(within(label).getByText('Outer fabric:')).toBeInTheDocument()
    expect(within(label).getByText('Washing')).toBeInTheDocument()
    expect(within(label).getByText('Hand wash')).toBeInTheDocument()
  })

  it('saves a material without a percentage and keeps extension members (x-…) when saving', async () => {
    const p = db().products.find((x) => x.external_id === 'MN-1005')!
    p.data['x-acme-erp'] = { id: 4711 }
    p.data.materials[0]['x-acme-part'] = 'P1'
    p.data.materials[0].fibers[0]['x-acme-lot'] = 'L9'
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/catalog/$externalId', params: { externalId: 'MN-1005' } })
    const outer = await screen.findByRole('group', { name: 'Outer' })
    expect(within(outer).getByLabelText('Percentage')).toHaveValue('')
    expect(within(outer).getByLabelText('Material')).toHaveValue('leather')
    await r.user.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(screen.getByText(/^saved$/i)).toBeInTheDocument())
    const saved = db().products.find((x) => x.external_id === 'MN-1005')!.data
    expect(saved['x-acme-erp']).toEqual({ id: 4711 })
    expect(saved.materials[0]).toEqual({ 'x-acme-part': 'P1', part: { code: 'outer' }, fibers: [{ 'x-acme-lot': 'L9', material: { code: 'leather' }, percentage: null, qualifiers: [] }] })
    expect(saved.materials[1].fibers[0]).toMatchObject({ material: { code: 'cotton' }, percentage: 100 })
  })

  it('proposes the variant ID from article number, colour and size, never the EAN', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/catalog/$externalId', params: { externalId: 'MN-1001' } })
    const sizes = await screen.findByRole('region', { name: /colours and sizes/i })
    expect(sizes).toBeInTheDocument()
    await r.user.click(screen.getByRole('button', { name: /add size/i }))
    const dialog = await screen.findByRole('dialog')
    await r.user.type(within(dialog).getByLabelText(/^EAN$/), '2000100109991')
    await r.user.type(within(dialog).getByLabelText(/^colour code$/i), 'RED')
    await r.user.type(within(dialog).getByLabelText(/^size$/i), 'XL')
    const id = within(dialog).getByLabelText(/^variant ID$/i)
    expect(id).toHaveAttribute('placeholder', 'MN-1001-RED-XL')
    expect(within(dialog).getByText(/leave empty to use MN-1001-RED-XL/i)).toBeInTheDocument()
    await r.user.click(within(dialog).getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(db().variants.find((v) => v.external_id === 'MN-1001-RED-XL')?.data.gtin).toBe('2000100109991'))
    // The MAISON NOOR sizes have their default ids too.
    expect(db().variants.some((v) => v.external_id === 'MN-1001-NVY-M')).toBe(true)
  })

  it('adds a content language with script or numeric region in canonical case', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/settings', search: { tab: 'portal' } })
    const field = await screen.findByLabelText(/^other language$/i)
    await r.user.type(field, 'english{Enter}')
    expect(await screen.findByText(/not a language code/i)).toBeInTheDocument()
    await r.user.clear(field)
    await r.user.type(field, 'ZH_hant{Enter}')
    expect(await screen.findByRole('checkbox', { name: /zh-Hant/ })).toBeChecked()
    await r.user.type(field, 'es-419{Enter}')
    expect(await screen.findByRole('checkbox', { name: /es-419/ })).toBeChecked()
    const section = field.closest('section')!
    await r.user.click(within(section).getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(db().settings.portal?.languages).toEqual(expect.arrayContaining(['zh-Hant', 'es-419'])))
  })

  it('edits the measurements of a size', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/catalog/$externalId', params: { externalId: 'MN-1008' } })
    const sizes = await screen.findByRole('region', { name: /colours and sizes/i })
    await r.user.click(within(sizes).getAllByRole('button', { name: /^edit$/i })[0])
    const dialog = await screen.findByRole('dialog')
    const weight = within(dialog).getByLabelText(/^weight \(kg\)$/i)
    expect(weight).toHaveValue('2.6')
    await r.user.clear(weight)
    await r.user.type(weight, '2,4 kg')
    await r.user.click(within(dialog).getByRole('button', { name: /^save$/i }))
    expect(within(dialog).getByText(/enter a number/i)).toBeInTheDocument()
    await r.user.clear(weight)
    await r.user.type(weight, '2,4')
    await r.user.click(within(dialog).getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(db().variants.find((v) => v.data.sku === 'MN-1008-BLK-CABIN')!.data.measurements).toEqual({ height_cm: 55, width_cm: 40, depth_cm: 20, weight_kg: 2.4, volume_l: 36, volume_expanded_l: 42 }))
    expect(db().variants.find((v) => v.data.sku === 'MN-1008-BLK-CABIN')!.data.color.family).toBe('black')
  })

  it('does not call warnings skipped rows', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/imports' })
    const csv = 'style_number,name:en,gtin,color_code,size,colour_mood\nKO-9001,Rain Jacket,2000100909010,NVY,M,calm\n'
    await r.user.upload(await screen.findByTestId('import-file-input'), new File([csv], 'products.csv', { type: 'text/csv' }))
    await r.user.click(await screen.findByRole('button', { name: /start import/i }))
    expect(await screen.findByText(/problems and warnings/i, {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText(/unknown column/i)).toBeInTheDocument()
    expect(screen.queryByText(/rows with a problem were skipped/i)).toBeNull()
  })

  it('imports a CSV and shows row problems inline', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/imports' })
    const csv = 'style_number,name:en,gtin,color_code,size\nKO-9001,Rain Jacket,2000100101019,NVY,M\nKO-9002,Wind Jacket,2000100101018,NVY,L\n'
    await r.user.upload(await screen.findByTestId('import-file-input'), new File([csv], 'products.csv', { type: 'text/csv' }))
    await r.user.click(await screen.findByRole('button', { name: /start import/i }))
    expect(await screen.findByText(/problems and warnings/i, {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('Invalid EAN')).toBeInTheDocument()
    expect(screen.getByText('Row 1, column EAN')).toBeInTheDocument()
  })

  it.each([
    ['succeeded', 1],
    ['failed', 0],
  ] as const)('shows a refused workbook as a problem (run %s)', async (status, errors) => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    const row = { file: 'products.xlsx', row: null, column: null, severity: 'error', obx_error: 'workbook_invalid', detail: 'not a zip file', value: null }
    const run = { id: 'imp_x', source_id: null, trigger: 'upload', status, mode: 'upsert', dry_run: false, created_at: new Date().toISOString(), started_at: null, finished_at: new Date().toISOString(), files: [{ name: 'products.xlsx', bytes: 10, sha256: null }], counts: { rows: 0, files: 0, created: 0, updated: 0, unchanged: 0, unpublished: 0, errors, warnings: 0 }, error: null, errors_preview: [] }
    server.use(
      http.get('*/admin/api/imports/imp_x', () => HttpResponse.json(run)),
      http.get('*/admin/api/imports/imp_x/errors', () => HttpResponse.json({ items: [row], next_cursor: null })),
    )
    await r.router.navigate({ to: '/admin/imports/$id', params: { id: 'imp_x' } })
    expect(await screen.findByText('Not a readable Excel file')).toBeInTheDocument()
    expect(screen.getByText('not a zip file')).toBeInTheDocument()
    expect(screen.queryByText(/imported without problems/i)).toBeNull()
  })

  it('imports an Excel file and names the cell of every problem', async () => {
    const r = await loginAs('admin')
    await screen.findByRole('heading', { name: /hello iris/i })
    await r.router.navigate({ to: '/admin/imports' })
    const rows = [
      ['style_number', 'name:en', 'ean', 'color_code', 'size'],
      ['MN-9001', 'Rain Jacket', '2000100101019', 'NVY', 'M'],
      ['MN-9002', 'Wind Jacket', '2000100909010', 'NVY', 'L'],
      ['MN-9003', 'Fleece', '2000100909027', 'GRN', 'S'],
    ]
    const parts = workbookParts(rows).map(([name, xml]): [string, Uint8Array] => [
      name,
      new TextEncoder().encode(name.endsWith('sheet1.xml') ? xml.replace(/<c r="E4"[^>]*>.*?<\/c>/, '<c r="E4" t="e"><v>#N/A</v></c>') : xml),
    ])
    const file = new File([(await zip(parts)) as BlobPart], 'products.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    await r.user.upload(await screen.findByTestId('import-file-input'), file)
    expect(await screen.findByText('products.xlsx')).toBeInTheDocument()
    await r.user.click(await screen.findByRole('button', { name: /start import/i }))
    expect(await screen.findByText(/problems and warnings/i, {}, { timeout: 5000 })).toBeInTheDocument()
    const table = screen.getByRole('region', { name: /problems and warnings/i })
    expect(within(table).getByText('Row 2, column EAN (C)')).toBeInTheDocument()
    expect(within(table).getByText('Invalid EAN')).toBeInTheDocument()
    expect(within(table).getByText('Row 4, column Size (E)')).toBeInTheDocument()
    expect(within(table).getByText('Excel error value: type the value itself')).toBeInTheDocument()
    expect(within(table).getAllByText('products.xlsx').length).toBeGreaterThan(0)
    // Sorted by row: row 2 before row 4; by problem the Excel error (E…) comes before the EAN.
    const places = () => within(table).getAllByText(/^Row \d/).map((e) => e.textContent)
    expect(places()).toEqual(['Row 2, column EAN (C)', 'Row 4, column Size (E)'])
    await r.user.click(screen.getByRole('radio', { name: 'By problem' }))
    expect(places()).toEqual(['Row 4, column Size (E)', 'Row 2, column EAN (C)'])

    const saved: Blob[] = []
    const had = URL.createObjectURL
    URL.createObjectURL = (b: Blob) => (saved.push(b), 'blob:x')
    try {
      await r.user.click(screen.getByRole('button', { name: 'Download list (CSV)' }))
      await waitFor(() => expect(saved).toHaveLength(1))
      const list = parseCsv(await read(saved[0], 'text'))
      expect(list[0]).toEqual(['file', 'row', 'column', 'where', 'severity', 'problem', 'detail', 'value', 'code'])
      expect(list[1].slice(0, 4)).toEqual(['products.xlsx', '2', 'gtin', 'Row 2, column EAN (C)'])
      expect(list[2]).toContain("'#N/A".slice(1))
    } finally {
      URL.createObjectURL = had
    }
  })
})
