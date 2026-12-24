import { spawn, type ChildProcess } from 'node:child_process'
import { createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { expectAccessible, expectNothingStored, watchPage } from './support'

/** Strona produkcyjna bez formularzy: ma wyglądać na skończoną, bez miejsc po tym, czego w niej nie ma. */
const root = join(import.meta.dirname, '../..')
const ADDRESSES = ['/', '/polityka-prywatnosci/', '/nie-ma/takiej/strony']

test.describe('budowanie none', () => {
  test.describe.configure({ mode: 'serial' })
  let site = ''
  let preview: ChildProcess | undefined
  const vite = (args: string[], env: Record<string, string>) => spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), ...args], { cwd: root, env: { ...process.env, CORE_ORIGIN: 'http://127.0.0.1:9', ...env }, stdio: 'ignore' })

  test.beforeAll(async ({}, info) => {
    const env = { VITE_APP_ENV: 'production', VITE_FORMS: 'none', VITE_DOCUMENTS_DATE: '2027-01-05', SITE_DIST: join(root, `.cache/e2e-none-${info.project.name}`) }
    const build = vite(['build'], env)
    expect(await new Promise((resolve) => build.on('exit', resolve))).toBe(0)
    const port = await new Promise<number>((resolve) => {
      const server = createServer().listen(0, '127.0.0.1', () => { const { port: free } = server.address() as AddressInfo; server.close(() => resolve(free)) })
    })
    site = `http://127.0.0.1:${port}`
    preview = vite(['preview', '--port', String(port)], env)
    await expect.poll(() => fetch(site).then((response) => response.status, () => 0), { timeout: 20_000 }).toBe(200)
  })
  test.afterAll(() => { preview?.kill() })

  test('bez formularzy, bez błędów i niczego nie zapisuje', async ({ page, context }) => {
    const problems = await watchPage(page, /^\/nie-ma\//)
    for (const address of ADDRESSES) {
      await page.goto(site + address)
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.waitForLoadState('networkidle')
      await expect(page.locator('form, input, textarea, #zgloszenie, #kontakt')).toHaveCount(0)
      await expect(page.locator('body')).not.toContainText(/zapisy|zgłosz|Zgłoś/i)
      for (const link of await page.locator('a[href^="/"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')!))) expect((await page.request.get(site + link)).status(), link).toBe(200)
    }
    expect(problems).toEqual([])
    await expectNothingStored(page, context)
  })

  test('zasad zgłoszeń nie ma', async ({ page }) => {
    for (const address of ['/zasady-zgloszen/', '/zasady-zgloszen']) expect((await page.goto(site + address))?.status()).toBe(404)
  })

  test('sceny otwarcia przełączają się same', async ({ page }) => {
    await page.goto(site)
    await expect(page.locator('.scene.is-current')).toHaveAttribute('data-scene', 'parcels')
    await expect(page.locator('.scene.is-current')).toHaveAttribute('data-scene', 'dots', { timeout: 15_000 })
  })

  test('„Dane firmy i kontakt” prowadzi do adresu e-mail', async ({ page }) => {
    await page.goto(site)
    await page.getByRole('contentinfo').getByRole('link', { name: 'Dane firmy i kontakt' }).click()
    await expect(page.getByText('contact@integly.pl')).toBeInViewport()
  })

  test('axe bez niezgodności i nic nie wychodzi poza okno', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const address of ADDRESSES) for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(site + address)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${address} ${width} px`).toBeLessThanOrEqual(0)
      if (width === 390 || width === 1440) await expectAccessible(page)
    }
  })
})
