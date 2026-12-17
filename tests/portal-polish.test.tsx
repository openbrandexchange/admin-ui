// The retailer portal's finish: the brand's own colours as swatches (`hex`, additive to the
// spec), the footer that names who hosts the installation (`branding.hosted_by`), a search box
// that follows the address, and the look remembered between visits (no flash on load).
import { afterEach, describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { db, DEMO } from '../src/mock/db'
import { swatchHex, webUrl } from '../src/lib/swatch'
import { applyRememberedLook, rememberLook, rememberedLook, resolveTheme } from '../src/lib/theme'
import { server } from './setup'
import { renderApp } from './render'

// Answers a test replaces (server.use) end with that test.
afterEach(() => server.resetHandlers())

async function loginAs(who: 'admin' | 'retailer', path = '/login') {
  localStorage.setItem('obx.lang', 'en')
  const r = await renderApp(path)
  await r.user.type(await screen.findByLabelText(/email address/i), DEMO[who].email)
  await r.user.type(screen.getByLabelText(/^password$/i), DEMO[who].password)
  await r.user.click(screen.getByRole('button', { name: /log in/i }))
  return r
}

describe('a colour as a node sends it (hex)', () => {
  it('is a swatch only for #RGB and #RRGGBB', () => {
    expect(swatchHex('#1B2A4A')).toBe('#1b2a4a')
    expect(swatchHex(' #fff ')).toBe('#ffffff')
    for (const bad of ['1B2A4A', '#1B2A4', '#1B2A4A80', 'navy', 'rgb(0,0,0)', 'url(x)', '#12345g', '', null, undefined, 7]) expect(swatchHex(bad)).toBeNull()
  })

  it('links a host only to an http(s) address', () => {
    expect(webUrl('https://atelier-cloud.example')).toBe('https://atelier-cloud.example')
    expect(webUrl('http://localhost:3000')).toBe('http://localhost:3000')
    for (const bad of ['javascript:alert(1)', '//evil.example', '/admin', 'mailto:a@b.example', 'atelier-cloud.example', 'https://', '', null, undefined]) expect(webUrl(bad)).toBeNull()
  })
})

describe('colour swatches in the portal', () => {
  it('shows the brand’s own colour on each colour tile, in the colour filter and on its chip', async () => {
    const r = await loginAs('retailer')
    const grid = await screen.findByRole('list', { name: /articles/i })
    // MN-1001 comes in Navy and Oatmeal: two separate colour tiles side-by-side with real swatches.
    const navyLink = within(grid).getAllByRole('link', { name: /Fine Merino Crew-Neck Sweater · Navy · MN-1001/i })[0]
    const navyCard = navyLink.closest('article')!
    expect(navyCard.querySelector('[data-swatch]')).toHaveAttribute('data-swatch', '#1b2a4a')
    expect(navyCard.querySelector('[data-swatch]')).toHaveStyle({ backgroundColor: 'rgb(27, 42, 74)' })
    expect(within(grid).getByRole('link', { name: /Fine Merino Crew-Neck Sweater · Oatmeal · MN-1001/i })).toBeInTheDocument()

    await r.user.click(await screen.findByRole('button', { name: /^colour/i }))
    const colours = await screen.findByRole('group', { name: /^colour$/i })
    const black = within(colours).getByRole('checkbox', { name: /black/i })
    expect(black.closest('label')!.querySelector('[data-swatch="#161616"]')).not.toBeNull()
    await r.user.click(black)

    await r.user.click(screen.getByRole('button', { name: /^product type/i }))
    expect((await screen.findByRole('group', { name: /product type/i })).querySelector('[data-swatch]')).toBeNull()

    const chips = await screen.findByRole('list', { name: /chosen filters/i })
    expect(within(chips).getByRole('button', { name: /black/i }).querySelector('[data-swatch="#161616"]')).not.toBeNull()
    // Filtering by Black only expands the Black tile of MN-1002, never its Olive sibling.
    await waitFor(() => {
      const links = within(screen.getByRole('list', { name: /articles/i })).getAllByRole('link')
      expect(links.some((a) => /MN-1002/i.test(a.getAttribute('aria-label') ?? '') && /Black/i.test(a.getAttribute('aria-label') ?? ''))).toBe(true)
      expect(links.some((a) => /MN-1002/i.test(a.getAttribute('aria-label') ?? '') && /Olive/i.test(a.getAttribute('aria-label') ?? ''))).toBe(false)
    })
  })

  it('opens the clicked colour on the product page and syncs the colour query param when switching', async () => {
    const r = await loginAs('retailer')
    const grid = await screen.findByRole('list', { name: /articles/i })
    await r.user.click(within(grid).getByRole('link', { name: /Fine Merino Crew-Neck Sweater · Oatmeal · MN-1001/i }))
    const picker = await screen.findByRole('radiogroup', { name: /colours/i })
    expect(within(picker).getByRole('radio', { name: /oatmeal/i })).toBeChecked()
    await r.user.click(within(picker).getByRole('radio', { name: /navy/i }))
    await waitFor(() => expect(r.router.state.location.search).toMatchObject({ color: 'NVY' }))
  })

  it('shows them on the article page and in the sizes table', async () => {
    const r = await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    await r.router.navigate({ to: '/products/$id', params: { id: 'MN-1001' } })
    const picker = await screen.findByRole('radiogroup', { name: /colours/i })
    const options = within(picker).getAllByRole('radio')
    expect(options.map((o) => o.querySelector('[data-swatch]')?.getAttribute('data-swatch'))).toEqual(['#1b2a4a', '#d8cbb5'])
    expect(within(picker).getByRole('radio', { name: /navy/i })).toBeChecked()
    await r.user.click(within(picker).getByRole('radio', { name: /oatmeal/i }))
    expect(within(picker).getByRole('radio', { name: /oatmeal/i })).toBeChecked()
    const sizes = await screen.findByRole('region', { name: /sizes/i })
    expect(sizes.querySelectorAll('[data-swatch="#1b2a4a"]').length).toBeGreaterThan(0)
  })

  it('falls back to the colour’s image when the node sends no hex, or something that is not a colour', async () => {
    const colour = (code: string, hex?: unknown) => ({ code, name: { en: code }, thumb_url: `http://localhost/${code}.png`, ...(hex !== undefined && { hex }) })
    const product = {
      id: 'p1',
      style_number: 'X-1',
      name: { en: 'Plain Tee' },
      brand: { id: 'b1', name: 'MAISON NOOR' },
      thumb_url: 'http://localhost/a.png',
      colors: [colour('AAA'), colour('BBB', null), colour('CCC', 'navy'), colour('DDD', '#FFF')],
      image_count: 4,
      variant_count: 4,
      updated_at: '2026-11-01T00:00:00Z',
    }
    server.use(http.get('*/admin/api/portal/products', () => HttpResponse.json({ items: [product], total: 1, next_cursor: null })))
    await loginAs('retailer')
    const grid = await screen.findByRole('list', { name: /articles/i })
    const tileFor = (code: string) => within(grid).getByRole('link', { name: new RegExp(`Plain Tee · ${code} · X-1`, 'i') }).closest('article')!
    for (const code of ['AAA', 'BBB', 'CCC']) {
      expect(tileFor(code).querySelector('[data-swatch]')).toBeNull()
      expect(tileFor(code).querySelector('img[src="http://localhost/' + code + '.png"]')).not.toBeNull()
    }
    expect(tileFor('DDD').querySelector('[data-swatch]')).toHaveAttribute('data-swatch', '#ffffff')
  })
})

describe('footer: Open Brand Exchange · hosted by …', () => {
  const footer = async () => (await screen.findByTestId('powered-by')) as HTMLElement

  it('names the project and the host the node states, each a link in a new tab', async () => {
    await loginAs('retailer')
    await screen.findByRole('list', { name: /articles/i })
    const f = await footer()
    const [obx, host] = within(f).getAllByRole('link')
    expect(obx).toHaveTextContent(/^Open Brand Exchange/)
    expect(obx).toHaveAttribute('href', 'https://openbrandexchange.com')
    expect(host).toHaveTextContent(/^hosted by Atelier Cloud/)
    expect(host).toHaveAttribute('href', 'https://atelier-cloud.example')
    for (const a of [obx, host]) {
      expect(a).toHaveAttribute('target', '_blank')
      expect(a).toHaveAttribute('rel', 'noopener noreferrer')
    }
  })

  it('shows it on the login page too, in the reader’s language', async () => {
    localStorage.setItem('obx.lang', 'nl')
    await renderApp('/login', 'nl')
    await screen.findByLabelText(/e-mailadres/i)
    const f = await footer()
    expect(f).toHaveTextContent(/^Open Brand Exchange/)
    expect(within(f).getAllByRole('link')[1]).toHaveTextContent(/^gehost door Atelier Cloud/)
  })

  it('never links an address that is not http(s)', async () => {
    db().hostedBy = { name: 'Atelier Cloud', url: 'javascript:alert(1)' }
    await renderApp('/login')
    await screen.findByLabelText(/email address/i)
    const f = await footer()
    expect(f).toHaveTextContent(/hosted by Atelier Cloud/)
    expect(within(f).getAllByRole('link')).toHaveLength(1)
  })

  it('names no host when the node states none', async () => {
    db().hostedBy = null
    await renderApp('/login')
    await screen.findByLabelText(/email address/i)
    const f = await footer()
    expect(f).toHaveTextContent(/^Open Brand Exchange/)
    expect(f).not.toHaveTextContent(/hosted/i)
    expect(document.body).not.toHaveTextContent(/photopilot/i)
  })
})

describe('the catalogue stays where the reader is', () => {
  it('lets the search box follow the address instead of putting old text back', async () => {
    const r = await loginAs('retailer')
    const box = await screen.findByRole('searchbox')
    await r.user.type(box, 'jeans')
    await waitFor(() => expect(r.router.state.location.search).toMatchObject({ q: 'jeans' }))
    await waitFor(() => expect(within(screen.getByRole('list', { name: /articles/i })).getAllByRole('listitem')).toHaveLength(1))
    // As the "Catalog" link in the navigation does: the catalogue without a search.
    await r.router.navigate({ to: '/', search: {} })
    await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue(''))
    await waitFor(() => expect(screen.getByText(/^11 articles$/i)).toBeInTheDocument())
    // …and the text typed before does not come back by itself.
    await new Promise((done) => setTimeout(done, 450))
    expect((r.router.state.location.search as { q?: string }).q).toBeUndefined()
    expect(screen.getByRole('searchbox')).toHaveValue('')
  })

  it('keeps the count and the chosen filters on one line that is always there', async () => {
    const r = await loginAs('retailer')
    const count = await screen.findByText(/^11 articles$/i)
    const line = count.parentElement!
    expect(within(line).queryByRole('list', { name: /chosen filters/i })).toBeNull()
    await r.user.click(await screen.findByRole('button', { name: /^product type/i }))
    await r.user.click(within(await screen.findByRole('group', { name: /product type/i })).getByRole('checkbox', { name: /jeans/i }))
    // The chips arrive on the count's own line: nothing is inserted above the grid.
    expect(await within(line).findByRole('list', { name: /chosen filters/i })).toBeInTheDocument()
    await waitFor(() => expect(within(line).getByText(/^1 article$/i)).toBeInTheDocument())
  })

  it('always shows the selection’s count in the navigation, also at zero, and lets the floating pill clear it inline', async () => {
    const r = await loginAs('retailer')
    const grid = await screen.findByRole('list', { name: /articles/i })
    const nav = screen.getAllByRole('navigation', { name: /portal|menu|navigation/i })[0]
    const link = within(nav).getByRole('link', { name: /^selection/i })
    expect(link).toHaveTextContent(/^Selection0$/)
    expect(link).toHaveAccessibleName('Selection')
    await r.user.click(within(grid).getAllByRole('checkbox', { name: /^select /i })[0])
    await waitFor(() => expect(link).toHaveTextContent(/^Selection1$/))
    expect(link).toHaveAccessibleName(/Selection\s*1/)
    // Floating pill exposes both the Selection link and a direct one-click Clear button.
    const clearBtn = await screen.findByRole('button', { name: /empty selection/i })
    await r.user.click(clearBtn)
    await waitFor(() => expect(link).toHaveTextContent(/^Selection0$/))
    expect(screen.queryByRole('button', { name: /empty selection/i })).toBeNull()
  })
})

describe('the look is remembered between visits', () => {
  it('stores what a theme sets and gives it back for the same area only', () => {
    const theme = resolveTheme({ colors: { primary: '#1f4e5f', background: '#f4f1ea' }, heading_font: 'fraunces' })
    rememberLook('portal', theme, 'MAISON NOOR · Brand portal', 'https://node.example/icon.png')
    const look = rememberedLook('portal')!
    expect(look.vars['--accent']).toBe('#1f4e5f')
    expect(look.vars['--obx-bg']).toBe('#f4f1ea')
    expect(look).toMatchObject({ scheme: 'light', headingFont: 'fraunces', bodyFont: 'system', title: 'MAISON NOOR · Brand portal', favicon: 'https://node.example/icon.png' })
    expect(rememberedLook('admin')).toBeNull()
  })

  it('puts it on the page before anything renders', () => {
    rememberLook('portal', resolveTheme({ color_scheme: 'dark', colors: { primary: '#c8a46a' } }))
    const el = document.createElement('div')
    expect(applyRememberedLook('portal', el)?.scheme).toBe('dark')
    expect(el.dataset.scheme).toBe('dark')
    expect(el.style.getPropertyValue('--accent')).toBe('#c8a46a')
    expect(applyRememberedLook('admin', el)).toBeNull()
  })

  it('ignores anything that is not a look this version wrote', () => {
    for (const junk of ['', 'null', '{', '[]', '"x"', '{"scheme":"neon","vars":{}}', '{"scheme":"light"}']) {
      localStorage.setItem('obx.look.portal', junk)
      expect(rememberedLook('portal')).toBeNull()
    }
    localStorage.setItem('obx.look.portal', JSON.stringify({ scheme: 'light', vars: { '--accent': '#112233', color: 'red', '--x': 7, '--long': 'a'.repeat(400) }, headingFont: 'comic-sans' }))
    const look = rememberedLook('portal')!
    expect(look.vars).toEqual({ '--accent': '#112233' })
    expect(look.headingFont).toBe('system')
  })

  it('shows the login page in the brand’s look at once on a second visit', async () => {
    const first = await renderApp('/login')
    await screen.findByLabelText(/email address/i)
    await waitFor(() => expect(localStorage.getItem('obx.branding')).toContain('MAISON NOOR'))
    await waitFor(() => expect(rememberedLook('portal')?.title).toMatch(/MAISON NOOR/))
    first.unmount()
    // The node is slow now: the brand is on the page before it answers.
    let release: () => void = () => {}
    const slow = new Promise<void>((done) => (release = done))
    server.use(
      http.get('*/admin/api/public/branding', async () => {
        await slow
        return HttpResponse.json({ name: 'MAISON NOOR', languages: ['en'], default_language: 'en', access_requests_enabled: false, setup_required: false })
      }),
    )
    await renderApp('/login')
    expect(await screen.findByRole('heading', { name: /log in to maison noor/i })).toBeInTheDocument()
    release()
  })

  it('offers a back-to-login link on the request-access page', async () => {
    const r = await renderApp('/request-access')
    const back = await screen.findByRole('link', { name: /back to log in/i })
    expect(back).toBeInTheDocument()
    await r.user.click(back)
    expect(await screen.findByLabelText(/email address/i)).toBeInTheDocument()
  })

  it('adopts the brand default_language on first visit when no device choice is stored', async () => {
    db().settings.portal!.default_language = 'nl'
    await renderApp('/login')
    expect(await screen.findByLabelText(/e-mailadres/i)).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('nl')
    expect(localStorage.getItem('obx.lang')).toBeNull()
  })

  it('adopts the account or brand default language on SSO entry without localStorage choice', async () => {
    db().settings.portal!.default_language = 'nl'
    db().sessionUserId = db().users.find((u) => u.role === 'retailer')!.id
    await renderApp('/catalog')
    expect(await screen.findByRole('list', { name: /artikelen/i })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('nl')
  })

  it('keeps an explicit device language choice over branding default_language', async () => {
    db().settings.portal!.default_language = 'nl'
    localStorage.setItem('obx.lang', 'en')
    await renderApp('/login')
    expect(await screen.findByLabelText(/email address/i)).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
  })
})
