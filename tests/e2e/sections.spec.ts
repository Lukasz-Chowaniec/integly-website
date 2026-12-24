import { expect, test, type Page } from '@playwright/test'

const stock = (page: Page) => page.locator('.stock')
const numbers = (page: Page) => page.locator('.stock [data-channel] b')
/** Napis bez cyfr, które właśnie wyjeżdżają. */
const shown = (page: Page) => numbers(page).evaluateAll((list) => list.map((element) => (element as HTMLElement).dataset.shown))

let problems: string[] = []
test.beforeEach(({ page }) => {
  problems = []
  page.on('pageerror', (error) => problems.push(String(error)))
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()) })
})
test.afterEach(() => expect(problems, 'błędy strony i naruszenia CSP').toEqual([]))

test('stan maleje w obu kanałach dopiero na ekranie i tylko raz', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#hero')).toHaveAttribute('data-motion', 'on')
  await page.waitForTimeout(1500)
  expect(await shown(page)).toEqual(['48', '48']) // sekcja jest jeszcze pod krawędzią okna
  await expect(stock(page)).not.toHaveClass(/is-in-view/)

  await stock(page).scrollIntoViewIfNeeded()
  await expect(stock(page)).toHaveClass(/is-in-view/)
  await expect.poll(() => shown(page), { intervals: [50] }).toEqual(['47', '47'])
  await expect.poll(() => shown(page)).toEqual(['46', '46'])
  await expect(page.locator('.stock [data-channel]').nth(1)).toHaveClass(/has-new-order/) // ostatnie zamówienie zostaje na ekranie
  await expect(page.locator('.stock [data-channel]').nth(0)).not.toHaveClass(/has-new-order/)
  await expect(numbers(page)).toHaveText(['46', '46']) // po przewinięciu cyfr zostaje zwykły tekst

  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(500)
  await stock(page).scrollIntoViewIfNeeded()
  await page.waitForTimeout(3500)
  await expect(numbers(page)).toHaveText(['46', '46'])
})

test('sto kropek dzieli się tak jak kwoty obok', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.profit__dots i')).toHaveCount(100)
  const [sales, cost, fees, remainder] = (await page.locator('.profit__amounts dd').allInnerTexts()).map((text) => Number(text.replace(/\D/g, '')))
  expect(cost + fees + remainder).toBe(sales)
  for (const [name, amount] of Object.entries({ cost, fees, remainder })) await expect(page.locator(`.profit__dots .${name}`)).toHaveCount(Math.round((amount / sales) * 100))
  await page.locator('.profit').scrollIntoViewIfNeeded()
  await expect(page.locator('.profit')).toHaveClass(/is-in-view/)
})

test.describe('ogranicz ruch', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('od razu widać stan po zamówieniu, ten sam w obu kanałach', async ({ page }) => {
    await page.goto('/')
    await expect(numbers(page)).toHaveText(['47', '47'])
    await expect(page.locator('[data-in-view]:not(.is-in-view)')).toHaveCount(0)
    await expect(page.locator('.stock .has-new-order')).toHaveCount(1)
    await stock(page).scrollIntoViewIfNeeded()
    await page.waitForTimeout(3000)
    await expect(numbers(page)).toHaveText(['47', '47'])
  })
})
