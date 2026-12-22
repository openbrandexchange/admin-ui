import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { addToSelection, isSelected, parseSelectionKey, selectionKey, toggleInSelection } from '../src/lib/selection'
import { db, DEMO } from '../src/mock/db'
import { server } from './setup'
import { renderApp } from './render'

async function loginAsRetailer(path = '/login') {
  localStorage.setItem('obx.lang', 'en')
  const r = await renderApp(path)
  await r.user.type(await screen.findByLabelText(/email address/i), DEMO.retailer.email)
  await r.user.type(screen.getByLabelText(/^password$/i), DEMO.retailer.password)
  await r.user.click(screen.getByRole('button', { name: /log in/i }))
  await screen.findByRole('list', { name: /articles/i })
  return r
}

const productId = (style: string) => db().products.find((p) => p.data.style_number === style)!.id
const saved = () => db().selections.usr_buyer ?? []

describe('selection keys', () => {
  const colors = ['18', '62', '99']
  const olive = { id: 'prd_1', color: '18', colors }

  it('names one colour or the whole article', () => {
    expect(parseSelectionKey(selectionKey('prd_1', '18'))).toEqual({ id: 'prd_1', color: '18' })
    expect(parseSelectionKey(selectionKey('prd_1', null))).toEqual({ id: 'prd_1', color: null })
    expect(parseSelectionKey('prd_1::a::b')).toEqual({ id: 'prd_1', color: 'a::b' })
  })

  it('selects one colour and leaves the others alone', () => {
    const keys = toggleInSelection([], olive)
    expect(keys).toEqual(['prd_1::18'])
    expect(isSelected(new Set(keys), olive)).toBe(true)
    expect(isSelected(new Set(keys), { ...olive, color: '62' })).toBe(false)
    expect(toggleInSelection(keys, olive)).toEqual([])
  })

  it('counts a whole article as every colour, and takes one colour out of it in place', () => {
    const keys = ['prd_0', 'prd_1', 'prd_2']
    expect(colors.every((color) => isSelected(new Set(keys), { id: 'prd_1', color }))).toBe(true)
    expect(toggleInSelection(keys, olive)).toEqual(['prd_0', 'prd_1::62', 'prd_1::99', 'prd_2'])
    expect(toggleInSelection(['prd_1', 'prd_1::18', 'prd_1::62'], olive)).toEqual(['prd_1::62', 'prd_1::99'])
  })

  it('keeps an article with one colour as a whole article, whichever key it was saved with', () => {
    const single = { id: 'prd_1', color: '18', colors: ['18'] }
    expect(toggleInSelection([], single)).toEqual(['prd_1'])
    expect(toggleInSelection(['prd_1'], single)).toEqual([])
    expect(toggleInSelection(['prd_1::18'], single)).toEqual([])
  })

  it('never holds an article and one of its colours at the same time', () => {
    expect(addToSelection(['prd_1::18', 'prd_2'], ['prd_1', 'prd_2::62'])).toEqual(['prd_2', 'prd_1'])
    expect(addToSelection(['prd_1::18'], ['prd_1::62', 'prd_1::18'])).toEqual(['prd_1::18', 'prd_1::62'])
  })
})

describe('selecting per colour', () => {
  const tile = (name: RegExp) => screen.getByRole('checkbox', { name })

  it('ticks only the colour that was clicked, and downloads only that colour', async () => {
    const r = await loginAsRetailer()
    const id = productId('MN-1002')
    await r.user.click(tile(/select mn-1002 .*olive/i))
    expect(tile(/select mn-1002 .*olive/i)).toBeChecked()
    expect(tile(/select mn-1002 .*black/i)).not.toBeChecked()
    await waitFor(() => expect(saved()).toEqual([`${id}::OLV`]))
    await r.user.click(await screen.findByRole('link', { name: /1 article selected/i }))
    const images = db().assets.filter((a) => a.data.product_external_id === 'MN-1002' && a.data.color_code === 'OLV').length
    expect(await screen.findByText(new RegExp(`^1 article, ${images} images`))).toBeInTheDocument()
    const row = await screen.findByRole('link', { name: /mn-1002.*olive/i })
    expect(row).toHaveAttribute('href', `/products/${id}?color=OLV`)
    await r.user.click(screen.getByRole('button', { name: /remove mn-1002 olive/i }))
    await waitFor(() => expect(saved()).toEqual([]))
  })

  it('takes one colour out of a selection saved before colours could be chosen', async () => {
    const id = productId('MN-1002')
    db().selections.usr_buyer = [id]
    const r = await loginAsRetailer()
    await waitFor(() => expect(tile(/select mn-1002 .*olive/i)).toBeChecked())
    expect(tile(/select mn-1002 .*black/i)).toBeChecked()
    await r.user.click(tile(/select mn-1002 .*olive/i))
    await waitFor(() => expect(saved()).toEqual([`${id}::BLK`]))
    expect(tile(/select mn-1002 .*black/i)).toBeChecked()
    expect(tile(/select mn-1002 .*olive/i)).not.toBeChecked()
  })

  it('selects only the filtered colour with "select all"', async () => {
    const r = await loginAsRetailer()
    await r.router.navigate({ to: '/catalog', search: { color: ['OLV'] } })
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: /select mn-1002 .*black/i })).toBeNull())
    await r.user.click(screen.getByRole('button', { name: /^select (all )?\d+$/i }))
    await waitFor(() => expect(saved().length).toBeGreaterThan(0))
    expect(saved()).toContain(`${productId('MN-1002')}::OLV`)
    for (const key of saved()) {
      const { id, color } = parseSelectionKey(key)
      const codes = new Set(db().variants.filter((v) => v.data.product_external_id === db().products.find((p) => p.id === id)!.external_id).map((v) => v.data.color.code))
      expect(color ?? [...codes].join()).toBe('OLV')
    }
  })

  it('selects the colour in view on the article page and marks the chosen colours', async () => {
    const r = await loginAsRetailer()
    const id = productId('MN-1002')
    await r.router.navigate({ to: '/products/$id', params: { id }, search: { color: 'OLV' } })
    await r.user.click(await screen.findByRole('button', { name: /add to selection/i }))
    await waitFor(() => expect(saved()).toEqual([`${id}::OLV`]))
    expect(await screen.findByRole('radio', { name: /olive \(in your selection\)/i })).toBeChecked()
    await r.user.click(screen.getByRole('radio', { name: /^black$/i }))
    await r.user.click(await screen.findByRole('button', { name: /add to selection/i }))
    await waitFor(() => expect(saved()).toEqual([`${id}::OLV`, `${id}::BLK`]))
  })

  it('selects the colour in view in the quick view', async () => {
    const r = await loginAsRetailer()
    const id = productId('MN-1002')
    // Quick view is on the larger tiles only.
    await r.user.click(screen.getByRole('radio', { name: /^medium$/i }))
    const olive = tile(/select mn-1002 .*olive/i).closest('article')!
    await r.user.click(within(olive).getByRole('button', { name: /quick view/i }))
    const dialog = await screen.findByRole('dialog')
    await r.user.click(within(dialog).getByRole('button', { name: /^black/i }))
    await r.user.click(within(dialog).getByRole('button', { name: /add to selection/i }))
    await waitFor(() => expect(saved()).toEqual([`${id}::BLK`]))
    expect(await within(dialog).findByRole('button', { name: /black.*in your selection/i })).toBeInTheDocument()
    await r.user.click(within(dialog).getByRole('button', { name: /^olive/i }))
    expect(within(dialog).getByRole('button', { name: /add to selection/i })).toBeInTheDocument()
  })

  it('adds only the ordered colour of an order', async () => {
    const r = await loginAsRetailer()
    await r.router.navigate({ to: '/ean' })
    await r.user.click(await screen.findByLabelText(/or paste article numbers/i))
    await r.user.paste('MN-1002-OLV')
    await r.user.click(screen.getByRole('button', { name: /find my order/i }))
    await r.user.click(await screen.findByRole('button', { name: /add 1 article to selection/i }))
    await waitFor(() => expect(saved()).toEqual([`${productId('MN-1002')}::OLV`]))
  })

  it('takes one colour out of a whole article from a campaign photo, which does not know the other colours', async () => {
    const id = productId('MN-1002')
    db().selections.usr_buyer = [id]
    server.use(
      http.get('*/admin/api/portal/collections/:collection/media', () =>
        HttpResponse.json({ items: [{ id: 's1', kind: 'still', title: 'Look 1', url: '/l1.jpg', articles: [{ product_id: id, style_number: 'MN-1002', name: { en: 'Trousers' }, color_code: 'OLV', color_name: 'Olive' }] }] }),
      ),
    )
    const r = await loginAsRetailer()
    await r.router.navigate({ to: '/campaign/$collection', params: { collection: 'SS27' } })
    await r.user.click(await screen.findByRole('button', { name: 'Look 1' }))
    const dialog = await screen.findByRole('dialog')
    await r.user.click(within(dialog).getByRole('button', { name: /in your selection: trousers/i }))
    await waitFor(() => expect(saved()).toEqual([`${id}::BLK`]))
    expect(await within(dialog).findByRole('button', { name: /add to selection: trousers/i })).toBeInTheDocument()
  })
})

describe('request access without a portal in the address', () => {
  const generic = { name: 'Brand portal', logo_url: null, languages: ['en', 'nl'], default_language: 'en', access_requests_enabled: false, setup_required: false, brands: [] }
  const branding = (b: object) => server.use(http.get('*/admin/api/public/branding', () => HttpResponse.json({ ...generic, ...b })))

  it('says the link is incomplete instead of blaming the brand', async () => {
    branding({ portal_resolved: false })
    await renderApp('/request-access')
    expect(await screen.findByRole('heading', { name: /this link is incomplete/i })).toBeInTheDocument()
    expect(screen.getByText(/does not belong to a specific brand portal/i)).toBeInTheDocument()
    expect(screen.queryByText(/does not accept new requests/i)).toBeNull()
  })

  it('says so in Dutch', async () => {
    branding({ portal_resolved: false })
    await renderApp('/request-access', 'nl')
    expect(await screen.findByText(/hoort niet bij een specifiek merkportaal/i)).toBeInTheDocument()
    expect(screen.queryByText(/geen nieuwe aanvragen/i)).toBeNull()
  })

  it('recognises an older node that names no brand at all', async () => {
    branding({})
    await renderApp('/request-access')
    expect(await screen.findByRole('heading', { name: /this link is incomplete/i })).toBeInTheDocument()
  })

  it('still says a brand has closed its requests when the portal is known', async () => {
    branding({ name: 'Atelier', portal_resolved: true })
    await renderApp('/request-access')
    expect(await screen.findByText(/does not accept new requests online/i)).toBeInTheDocument()
  })
})
