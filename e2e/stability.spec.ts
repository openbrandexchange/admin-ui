// Nothing jumps: the portal keeps its layout and the reader's place while pages load, filters
// change and articles are selected; colours are the brand's own swatches; the footer names the
// host. Measured in a real browser (layout shifts as the browser reports them).
import { expect, test, type Page } from '@playwright/test'
import { buyer, chooseEnglish, expectNoSideways, failOnCspViolations, logIn } from './helpers'

failOnCspViolations()

/** Collect the browser's layout-shift entries from the next navigation on. */
async function watchShifts(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __shifts: number[] }
    w.__shifts = []
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__shifts.push((e as unknown as { value: number }).value)
    }).observe({ type: 'layout-shift', buffered: true })
  })
}
/** The sum of the shifts since the last call (0 = nothing moved; 0.1 is Google's "good" limit for a whole page). */
async function shifted(page: Page) {
  await page.waitForTimeout(400)
  return page.evaluate(() => {
    const w = window as unknown as { __shifts: number[] }
    const sum = w.__shifts.reduce((a, b) => a + b, 0)
    w.__shifts = []
    return sum
  })
}
const top = (page: Page, name: string) => page.getByRole('list', { name }).evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY))

test.beforeEach(async ({ page }) => {
  await chooseEnglish(page)
  await watchShifts(page)
})

test('pages load without moving: catalog, article, selection and the branded start page', async ({ page }) => {
  await logIn(page, buyer, 'showroom')
  await expect(page.getByRole('heading', { name: 'Autumn/Winter 2026' })).toBeVisible()
  await shifted(page)
  for (const [path, ready] of [
    ['./catalog', () => page.getByRole('list', { name: 'Articles' }).getByRole('listitem').first()],
    ['./products/MN-1001', () => page.getByRole('heading', { name: 'Fine Merino Crew-Neck Sweater' })],
    ['./selection', () => page.getByRole('heading', { name: 'Selection' })],
    ['./', () => page.getByRole('heading', { name: 'Autumn/Winter 2026' })],
  ] as const) {
    await page.goto(path)
    await expect(ready()).toBeVisible()
    await expect(page.getByRole('status', { name: 'Loading…' })).toHaveCount(0)
    expect(await shifted(page), `layout shift while loading ${path}`).toBeLessThan(0.02)
    await expectNoSideways(page)
  }
})

test('a reload shows the brand’s look from the first frame', async ({ page }) => {
  await logIn(page, buyer, 'showroom')
  await expect(page.getByRole('contentinfo')).toBeVisible()
  const look = () => page.evaluate(() => ({ bg: getComputedStyle(document.documentElement).backgroundColor, accent: document.documentElement.style.getPropertyValue('--accent'), title: document.title }))
  const settled = await look()
  expect(settled.accent).not.toBe('')
  // Hold the node's answers back: what is on the page now is what the browser remembered.
  await page.route('**/admin/api/**', async (route) => {
    await new Promise((done) => setTimeout(done, 1500))
    await route.fallback()
  })
  await page.reload({ waitUntil: 'commit' })
  await expect.poll(look, { timeout: 1200 }).toEqual(settled)
})

test('choosing a filter keeps the reader’s place and the grid where it is', async ({ page, isMobile }) => {
  test.skip(isMobile, 'on a phone the filters are a sheet over the page')
  await logIn(page, buyer)
  const list = page.getByRole('list', { name: 'Articles' })
  await expect(list.getByRole('listitem')).toHaveCount(16)
  const before = await top(page, 'Articles')
  await page.evaluate(() => window.scrollTo(0, 120))
  await page.getByRole('button', { name: /^Colour/ }).click()
  await page.getByRole('group', { name: 'Colour', exact: true }).getByRole('checkbox', { name: /Black/ }).check()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('list', { name: 'Chosen filters' }).getByRole('button', { name: /Black/ })).toBeVisible()
  await expect(page.getByText('4 articles')).toBeVisible()
  // The page did not go back to the top, and the chips did not push the grid down.
  expect(await page.evaluate(() => window.scrollY)).toBe(120)
  expect(await top(page, 'Articles')).toBe(before)
  // Typing in the search box narrows the list in place too.
  await page.getByRole('searchbox').fill('tee')
  await expect(page.getByText('1 article')).toBeVisible()
  expect(await top(page, 'Articles')).toBe(before)
})

test('selecting the first article moves nothing', async ({ page, isMobile }) => {
  await logIn(page, buyer)
  const list = page.getByRole('list', { name: 'Articles' })
  await expect(list.getByRole('listitem')).toHaveCount(16)
  await shifted(page)
  const height = () => page.evaluate(() => document.documentElement.scrollHeight)
  const before = await height()
  const first = list.getByRole('listitem').first()
  if (!isMobile) await first.hover()
  await first.locator('label').click()
  await expect(first.getByRole('checkbox')).toBeChecked()
  await expect(page.getByRole('link', { name: /1 article selected/ })).toBeVisible()
  expect(await shifted(page)).toBeLessThan(0.02)
  expect(await height()).toBe(before)
})

test('colours are the brand’s own swatches; the footer names the host', async ({ page, isMobile }) => {
  await logIn(page, buyer)
  const list = page.getByRole('list', { name: 'Articles' })
  const navyTile = list.locator('article', { hasText: 'Navy' }).first()
  await expect(navyTile.locator('[data-swatch]')).toHaveCSS('background-color', 'rgb(27, 42, 74)')
  if (isMobile) await page.getByRole('button', { name: /^Filters/ }).click()
  else await page.getByRole('button', { name: /^Colour/ }).click()
  const colours = page.getByRole('group', { name: 'Colour', exact: true })
  await expect(colours.locator('label', { hasText: 'Black' }).locator('[data-swatch]')).toHaveAttribute('data-swatch', '#161616')
  await page.keyboard.press('Escape')

  await page.goto('./products/MN-1001')
  const picker = page.getByRole('radiogroup', { name: /Colours/ })
  await expect(picker.getByRole('radio', { name: 'Navy' }).locator('[data-swatch]')).toHaveCSS('background-color', 'rgb(27, 42, 74)')
  await picker.getByRole('radio', { name: 'Oatmeal' }).click()
  await expect(picker.getByRole('radio', { name: 'Oatmeal' })).toBeChecked()

  const footer = page.getByRole('contentinfo')
  await expect(footer.getByRole('link', { name: /^Open Brand Exchange/ })).toHaveAttribute('href', 'https://openbrandexchange.com')
  const host = footer.getByRole('link', { name: /^hosted by Atelier Cloud/ })
  await expect(host).toHaveAttribute('href', 'https://atelier-cloud.example')
  await expect(host).toHaveAttribute('rel', 'noopener noreferrer')
  await expectNoSideways(page)
})
