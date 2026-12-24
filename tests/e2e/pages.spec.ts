import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const UNKNOWN = '/nie-ma/takiej/strony'
const PAGES = [
  { address: '/', status: 200, title: '[DEV] Integly – zarządzanie sprzedażą wielokanałową', heading: 'Integly to nowy system do zarządzania sprzedażą w sklepach internetowych i na platformach marketplace.' },
  { address: '/polityka-prywatnosci/', status: 200, title: '[DEV] Polityka prywatności – Integly', heading: 'Polityka prywatności' },
  { address: '/zasady-zgloszen/', status: 200, title: '[DEV] Zasady zgłoszeń do testów – Integly', heading: 'Zasady zgłoszeń do testów' },
  { address: UNKNOWN, status: 404, title: '[DEV] Nie ma takiej strony – Integly', heading: 'Nie ma takiej strony.' },
]
const DOCUMENTS = PAGES.slice(1, 3)

const fontsReady = (page: Page) => expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded')
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** Zbiera to, czego na stronie nie może być: błędy w konsoli, naruszenia CSP, zapytania na zewnątrz i nieudane. */
async function watch(page: Page, baseURL: string): Promise<string[]> {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(`błąd skryptu: ${error.message}`))
  page.on('console', (message) => {
    if (message.text().startsWith('CSP ')) problems.push(message.text())
    // o kodzie 404 przeglądarka pisze w konsoli także przy stronie 404; brakujące pliki wyłapuje odpowiedź serwera niżej
    else if (message.type() === 'error' && !message.text().includes('status of 404')) problems.push(`konsola: ${message.text()}`)
  })
  page.on('request', (request) => {
    if (!request.url().startsWith(`${baseURL}/`)) problems.push(`zapytanie na zewnątrz: ${request.url()}`)
  })
  page.on('response', (response) => {
    if (response.status() >= 400 && !response.url().endsWith(UNKNOWN)) problems.push(`${response.status()}: ${response.url()}`)
  })
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (event) => console.log(`CSP ${event.violatedDirective}: ${event.blockedURI}`)))
  return problems
}

for (const { address, status, title, heading } of PAGES) {
  test.describe(address, () => {
    test('odpowiada właściwym kodem, tytułem i nagłówkiem', async ({ page }) => {
      const response = await page.goto(address)
      expect(response?.status()).toBe(status)
      await expect(page).toHaveTitle(title)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
    })

    test('bez błędów, naruszeń CSP, zapytań na zewnątrz, plików cookie i pamięci przeglądarki', async ({ page, context, baseURL }) => {
      const problems = await watch(page, baseURL!)
      await page.goto(address)
      await fontsReady(page)
      // przewinięcie do końca wczytuje też obrazy odłożone na później
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.waitForLoadState('networkidle')
      expect(problems).toEqual([])
      expect(await context.cookies()).toEqual([])
      expect(await page.evaluate(async () => [localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, (await navigator.serviceWorker?.getRegistrations())?.length ?? 0])).toEqual([0, 0, 0, 0])
    })

    for (const width of [390, 1440]) {
      test(`axe bez niezgodności, ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.goto(address)
        await fontsReady(page)
        await page.evaluate(AXE)
        const violations = await page.evaluate(async () => {
          const { axe } = window as unknown as { axe: { run(context: Document, options: object): Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }
          const result = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })
          return result.violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(' ')).join(', ')}`)
        })
        expect(violations).toEqual([])
      })
    }

    test('nic nie wychodzi poza okno', async ({ page }) => {
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(address)
        await fontsReady(page)
        expect(await overflow(page), `${width} px`).toBeLessThanOrEqual(0)
      }
    })

    test('teksty bez zakazanych słów, a poza dokumentami bez danych firmy', async ({ page }) => {
      await page.goto(address)
      const text = (await page.locator('body').textContent())!
      expect(text).not.toMatch(/\bpartner(?!stwa ani rekomendacji)|innowacyj|kompleksow|rewolucj|certyfikowan|zaloguj|!/i)
      if (!DOCUMENTS.some((document) => document.address === address)) expect(text).not.toMatch(/@|\bNIP\s*\d|REGON|Chowaniec/i)
    })
  })
}

test('dane strukturalne nie naruszają polityki CSP', async ({ page, baseURL }) => {
  const problems = await watch(page, baseURL!)
  await page.goto('/')
  const data = page.locator('script[type="application/ld+json"]')
  expect(JSON.parse((await data.textContent())!)).toMatchObject({ '@type': 'WebSite', url: 'https://integly.pl/' })
  expect(problems).toEqual([])
})

test.describe('nieznany adres', () => {
  for (const address of ['/nie-ma', UNKNOWN, '/polityka-prywatnosci/nie-ma/', '/404']) {
    test(`${address} pokazuje stronę 404 z wyglądem i odnośnikami`, async ({ page, request }) => {
      expect((await page.goto(address))?.status()).toBe(404)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
      await expect(page.getByRole('contentinfo')).toHaveCSS('background-color', 'rgb(10, 10, 10)')
      await expect.poll(() => page.locator('main img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
      const links = await page.locator('a[href]:not([href^="#"])').evaluateAll((all) => all.map((link) => link.getAttribute('href')!))
      expect(links.length).toBeGreaterThan(5)
      for (const link of new Set(links)) {
        expect(link).toMatch(/^\//)
        expect((await request.get(link)).status(), link).toBe(200)
      }
      await page.getByRole('main').getByRole('link', { name: 'Strona główna' }).click()
      await expect(page).toHaveURL('/')
    })
  }

  test('adres podstrony bez ukośnika przenosi pod właściwy', async ({ page }) => {
    await page.goto('/zasady-zgloszen')
    await expect(page).toHaveURL('/zasady-zgloszen/')
  })
})

test.describe('dokumenty', () => {
  test('„Dane firmy” w stopce prowadzi prosto do bloku z danymi', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('contentinfo').getByRole('link', { name: 'Dane firmy' }).click()
    await expect(page).toHaveURL('/polityka-prywatnosci/#dane-administratora')
    const heading = page.getByRole('heading', { name: 'Dane administratora' })
    await expect(heading).toBeInViewport()
    // nagłówek strony stoi na wierzchu, więc nie może zasłaniać miejsca, w którym strona staje
    const [title, header] = await Promise.all([heading.boundingBox(), page.getByRole('banner').first().boundingBox()])
    expect(title!.y).toBeGreaterThanOrEqual(header!.y + header!.height)
    await expect(page.getByText('contact@integly.pl')).toBeInViewport()
  })

  for (const { address } of DOCUMENTS) {
    test(`${address}: każda pozycja spisu prowadzi do swojego punktu`, async ({ page }) => {
      await page.goto(address)
      const entries = page.getByRole('navigation', { name: 'Spis treści' }).getByRole('link')
      const count = await entries.count()
      expect(count).toBeGreaterThan(8)
      for (let i = 0; i < count; i++) {
        await entries.nth(i).click()
        await expect(page.locator(':target')).toHaveCount(1)
        await expect(page.locator(':target')).toHaveText((await entries.nth(i).textContent())!)
        await expect(page.locator(':target')).toBeInViewport()
      }
    })

    test(`${address}: na wydruku zostaje sam dokument, z danymi firmy`, async ({ page, browserName }) => {
      await page.goto(address)
      await page.emulateMedia({ media: 'print' })
      await expect(page.getByRole('banner').first()).toBeHidden()
      await expect(page.locator('body > footer')).toBeHidden()
      await expect(page.locator('.document__toc')).toBeHidden()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('.document__version')).toBeVisible()
      await expect(page.getByText('NIP 547-016-06-89')).toBeVisible()
      if (browserName === 'chromium') expect((await page.pdf({ preferCSSPageSize: true })).length).toBeGreaterThan(10_000)
    })
  }

  for (const form of ['Testy zamknięte', 'Kontakt']) {
    test(`przy formularzu „${form}” otwierają się w nowej karcie, a formularz zostaje`, async ({ page, context }) => {
      await page.goto('/')
      const links = page.getByRole('form', { name: form }).getByRole('link')
      await expect(links).toHaveText(['Administrator danych', 'polityka prywatności', /^zasady/])
      for (const [i, address] of ['/polityka-prywatnosci/#dane-administratora', '/polityka-prywatnosci/', '/zasady-zgloszen/'].entries()) {
        const [opened] = await Promise.all([context.waitForEvent('page'), links.nth(i).click()])
        await expect(opened).toHaveURL(address)
        await opened.close()
      }
      await expect(page).toHaveURL('/')
    })
  }
})

test.describe('bez JavaScriptu', () => {
  test.use({ javaScriptEnabled: false })

  test('strona główna pokazuje całą treść, a zamiast formularzy zdanie, dlaczego ich nie ma', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    for (const name of ['Kanały sprzedaży', 'Testy zamknięte', 'Kontakt']) await expect(page.getByRole('heading', { name, exact: true }).last()).toBeVisible()
    // szukanie po tekście pomija <noscript>, więc tu wyjątkowo po klasie
    await expect(page.locator('.no-script')).toHaveText(Array(2).fill('Formularz działa po włączeniu JavaScriptu w przeglądarce.'))
    for (const sentence of await page.locator('.no-script').all()) await expect(sentence).toBeVisible()
    for (const form of await page.locator('form').all()) await expect(form).toBeHidden()
    await expect(page.getByRole('button', { name: /^Scena|animację/ })).toHaveCount(0)
  })

  for (const { address, heading } of PAGES.slice(1)) {
    test(`${address} wygląda i czyta się tak samo`, async ({ page }) => {
      await page.goto(address)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
      await expect(page.getByRole('contentinfo')).toHaveCSS('background-color', 'rgb(10, 10, 10)')
    })
  }
})

test('z JavaScriptem formularze widać, a zdań o jego braku nie', async ({ page }) => {
  await page.goto('/')
  for (const form of await page.locator('form').all()) await expect(form).toBeVisible()
  await expect(page.locator('.no-script')).toHaveCount(0)
})

test('ikony i obraz do udostępniania istnieją', async ({ page, request }) => {
  await page.goto('/')
  const icons = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((all) => all.map((link) => link.getAttribute('href')!))
  expect(icons).toEqual(['/favicon.svg', '/favicon-32.png', '/favicon-16.png', '/apple-touch-icon.png'])
  const image = new URL((await page.locator('meta[property="og:image"]').getAttribute('content'))!)
  for (const file of [...icons, image.pathname]) {
    const response = await request.get(file)
    expect(response.status(), file).toBe(200)
    expect(response.headers()['content-type'], file).toMatch(file.endsWith('.svg') ? /^image\/svg\+xml/ : /^image\/png/)
  }
})

for (const { name, viewport, deviceScaleFactor } of [
  { name: 'komputer', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: 'komputer z gęstym ekranem', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  { name: 'telefon', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 },
]) {
  test(`pierwsze otwarcie bez wideo waży do 300 kB: ${name}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport, deviceScaleFactor })
    const page = await context.newPage()
    const bodies: Promise<[string, number]>[] = []
    page.on('response', (response) => {
      const url = new URL(response.url())
      if (/\.(webm|mp4)$/.test(url.pathname)) return
      // serwer produkcyjny kompresuje teksty, a podgląd nie, więc wagę liczy się po kompresji
      bodies.push(response.body().then((body) => [url.pathname, /\.(woff2|webp|png)$/.test(url.pathname) ? body.length : gzipSync(body).length]))
    })
    await page.goto('/', { waitUntil: 'load' })
    await fontsReady(page)
    const files = await Promise.all(bodies)
    await context.close()
    expect(files.length).toBeGreaterThan(3)
    expect(files.reduce((sum, [, size]) => sum + size, 0), files.map(([file, size]) => `${file} ${size}`).join('\n')).toBeLessThan(300_000)
  })
}
