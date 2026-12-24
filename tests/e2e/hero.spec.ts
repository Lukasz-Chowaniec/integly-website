import { expect, test, type Page } from '@playwright/test'
import { CHANNELS, formatAmount, summarize, today } from '../../src/scripts/demo-data'
import { formatNumber } from '../../src/scripts/polish'
import { expectAccessible, watchPage } from './support'

const SCENES = ['parcels', 'dots', 'dashboard']
const START = summarize(today)

const segment = (page: Page, number: number) => page.getByRole('button', { name: new RegExp(`^Scena ${number} z 3`) })
const pauseButton = (page: Page) => page.getByRole('button', { name: 'Zatrzymaj animację' })
const currentScene = (page: Page) => page.locator('#hero [data-scene].is-current')
const expectScene = (page: Page, scene: string) => expect(currentScene(page)).toHaveAttribute('data-scene', scene)

async function open(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.locator('#hero')).toHaveAttribute('data-motion', /on|off/) // skrypt otwarcia już prowadzi sceny
}

/** Pasek bieżącej sceny; to on odlicza czas do następnej. null: nic nie odlicza. */
function progress(page: Page) {
  return page.evaluate(() => {
    const bar = document.getAnimations().find((item) => (item.effect as KeyframeEffect).pseudoElement === '::after' && (item.effect as KeyframeEffect).target!.closest('.scene-segment'))
    return bar ? { state: bar.playState, time: Number(bar.currentTime) } : null
  })
}
const expectProgress = (page: Page, state: string, timeout?: number) => expect.poll(async () => (await progress(page))?.state, { timeout }).toBe(state)
async function moveProgress(page: Page, to: 'start' | 'end'): Promise<void> {
  await page.evaluate((place) => {
    for (const item of document.getAnimations()) {
      const effect = item.effect as KeyframeEffect
      if (effect.pseudoElement === '::after' && effect.target!.closest('.scene-segment')) item.currentTime = place === 'end' ? Number(effect.getTiming().duration) - 250 : 0
    }
  }, to)
}
/** Tuż przed koniec sceny, żeby test nie czekał całych dziewięciu sekund. */
const skipToEnd = (page: Page) => moveProgress(page, 'end')
/** Od początku sceny: wolna przeglądarka rysuje wejście dłużej, niż trwa scena, a test chce obejrzeć ją całą. */
const stayInScene = (page: Page) => moveProgress(page, 'start')
const video = (page: Page) => page.locator('#hero video')
/** WebKit na Linuksie bywa bez dekodera H.264; nie ma wtedy filmu, tylko nieruchomy obraz. */
const playsVideo = (page: Page) => video(page).evaluate((element: HTMLVideoElement) => ['video/mp4; codecs="avc1.640028"', 'video/webm; codecs="av01.0.08M.08"'].some((type) => element.canPlayType(type) !== ''))
const videoPaused = (page: Page) => video(page).evaluate((element: HTMLVideoElement) => element.paused)

/** Scena „dots” po wejściu: wszystkie dzisiejsze zamówienia siedzą na miejscach. */
async function openDots(page: Page): Promise<void> {
  await segment(page, 2).click()
  await expectScene(page, 'dots')
  await expect.poll(async () => {
    await stayInScene(page)
    return Number((await page.locator('.dots__count').innerText()).replace(/\D/g, ''))
  }, { timeout: 60_000 }).toBeGreaterThanOrEqual(START.orders)
}
const hour = (page: Page, time: string) => page.getByRole('button', { name: new RegExp(`^${time}, `) })

let problems: string[] = []
test.beforeEach(async ({ page, browserName }) => {
  test.slow(browserName === 'webkit', 'WebKit na Linuksie rysuje bez karty graficznej, po kilka klatek na sekundę')
  problems = await watchPage(page)
})
test.afterEach(() => expect(problems, 'błędy strony i naruszenia CSP').toEqual([]))

/* ---------- warunek właściciela: sceny przełączają się same, po kolei, przy nieruchomym nagłówku ---------- */

for (const [name, viewport] of Object.entries({ komputer: { width: 1440, height: 900 }, telefon: { width: 390, height: 844 } })) {
  test.describe(`nietknięta strona, ${name}`, () => {
    test.use({ viewport })

    test('sama przechodzi przez sceny 1, 2, 3 i wraca do 1, a nagłówek stoi', async ({ page }) => {
      test.setTimeout(180_000) // cały obieg trwa 28,8 s, a komputer bywa zajęty
      await open(page)
      await page.evaluate(() => {
        const slogans = [...document.querySelectorAll('.slogan')]
        const scenes = [...document.querySelectorAll('#hero [data-scene]')]
        const segments = [...document.querySelectorAll('.scene-segment')]
        const steady = ['.header', '.header .logo', '.header__contact', '.header__beta', '#hero h1', '.scene-controls'].map((selector) => document.querySelector(selector)!)
        const log = { slogans: [] as number[], scenes: [] as number[], segments: [] as number[], starts: [] as number[], mismatches: 0, unseen: 0, positions: [] as string[], samples: 0 }
        const note = <T>(list: T[], value: T) => { if (list.at(-1) !== value) list.push(value) }
        const shown = (list: Element[]) => list.findIndex((element) => element.classList.contains('is-current'))
        /** Naprawdę widać, a nie tylko ma klasę; hasło i obraz wchodzą po chwili, więc liczą się dopiero sekundę po zmianie. */
        const seen = (element: Element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
        const sample = () => {
          const slogan = shown(slogans)
          const scene = shown(scenes) // -1, gdy stara schodzi, a nowa jeszcze nie weszła
          note(log.slogans, slogan)
          note(log.segments, segments.findIndex((element) => element.getAttribute('aria-current') === 'true'))
          if (scene !== -1) {
            if (log.scenes.at(-1) !== scene) log.starts.push(performance.now())
            note(log.scenes, scene)
            if (scene !== slogan) log.mismatches++
            if (performance.now() - log.starts.at(-1)! > 1000 && !(seen(scenes[scene]) && seen(slogans[scene]))) log.unseen++
          }
          note(log.positions, steady.map((element) => { const { x, y, width, height } = element.getBoundingClientRect(); return [x, y, width, height, getComputedStyle(element).opacity, seen(element)].join() }).join(' | '))
          log.samples++
          requestAnimationFrame(sample)
        }
        Object.assign(window, { log })
        sample()
      })
      const log = () => page.evaluate(() => (window as unknown as { log: { slogans: number[], scenes: number[], segments: number[], starts: number[], mismatches: number, unseen: number, positions: string[], samples: number } }).log)
      await expect.poll(async () => (await log()).scenes.length, { timeout: 150_000, intervals: [1000] }).toBeGreaterThanOrEqual(4)
      const result = await log()
      expect(result.scenes.slice(0, 4), 'kolejność obrazów').toEqual([0, 1, 2, 0])
      expect(result.slogans.slice(0, 4), 'kolejność haseł').toEqual([0, 1, 2, 0])
      expect(result.segments.slice(0, 4), 'kolejność odcinków').toEqual([0, 1, 2, 0])
      expect(result.mismatches, 'obraz stoi zawsze przy swoim haśle').toBe(0)
      expect(result.unseen, 'hasło i obraz bieżącej sceny naprawdę widać').toBe(0)
      for (const i of [1, 2, 3]) expect(result.starts[i] - result.starts[i - 1], 'scena trwa tyle, żeby dało się ją obejrzeć').toBeGreaterThan(7000)
      expect(result.positions, 'nagłówek, znak, oba przyciski, zdanie i przełącznik stoją i są widoczne').toHaveLength(1)
      expect(result.positions[0]).not.toContain('false')
      for (const name of ['Kontakt', /^Zgłoś/]) await expect(page.getByRole('banner').getByRole('link', { name })).toBeInViewport({ ratio: 1 })
    })
  })
}

test('kursor zostawiony nad obrazem nie zatrzymuje scen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await page.mouse.move(720, 700) // tu w scenie 2 wjeżdża wykres godzin
  await skipToEnd(page)
  await expectScene(page, 'dots')
  await expect(page.locator('.dots')).not.toHaveClass(/is-entering/)
  await expect(page.locator('.dots')).not.toHaveClass(/is-browsing/)
  await expectProgress(page, 'running')
  await skipToEnd(page)
  await expectScene(page, 'dashboard')
  await skipToEnd(page)
  await expectScene(page, 'parcels')
  await skipToEnd(page)
  await expectScene(page, 'dots')
  await expect(page.locator('.dots')).not.toHaveClass(/is-entering/)
  await page.mouse.move(725, 700) // dopiero ruch myszy to czytanie wykresu
  await expect(page.locator('.dots')).toHaveClass(/is-browsing/)
  await expectProgress(page, 'paused')
  await expectProgress(page, 'running', 15_000) // mysz leży kilka sekund, więc sceny idą dalej
  await expect(page.locator('.dots')).toHaveClass(/is-browsing/)
  await page.mouse.move(730, 700)
  await expectProgress(page, 'paused')
  await expectProgress(page, 'running', 15_000)
  await skipToEnd(page)
  await expectScene(page, 'dashboard')
})

/* ---------- sterowanie ---------- */

test('pauza zatrzymuje przełączanie, a wznowienie je przywraca', async ({ page }) => {
  await open(page)
  await expectProgress(page, 'running')
  await pauseButton(page).click()
  await skipToEnd(page)
  const before = await progress(page)
  expect(before!.state).toBe('paused')
  await expect.poll(() => videoPaused(page)).toBe(true)
  await page.waitForTimeout(1500)
  expect(await progress(page)).toEqual(before)
  await expectScene(page, 'parcels')

  await page.getByRole('button', { name: 'Wznów animację' }).click()
  await expectScene(page, 'dots')
  await expectProgress(page, 'running')
  await expect(pauseButton(page)).toBeVisible()
})

for (const [number, delay] of [[2, 200], [2, 700], [3, 200], [3, 700]]) {
  test(`pauza ${delay} ms po wejściu w scenę ${number} pokazuje ją od razu całą`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    const amount = page.locator(number === 2 ? '.dots__count' : '.dashboard__count')
    // zegar idzie w przeglądarce, żeby pauza trafiła w tę chwilę także na zajętym komputerze
    await page.evaluate(([i, ms]) => { document.querySelectorAll<HTMLElement>('.scene-segment')[i].click(); setTimeout(() => document.querySelector<HTMLElement>('.scene-pause')!.click(), ms) }, [number - 1, delay])
    await expectScene(page, SCENES[number - 1])
    await expect(page.getByRole('button', { name: 'Wznów animację' })).toBeVisible()
    await expect(amount).toHaveText(formatNumber(START.orders))
    await page.waitForTimeout(1000)
    await expect(amount).toHaveText(formatNumber(START.orders))
    await expect(page.locator('#hero [data-scene]:not([inert])')).toHaveCount(1)
    await page.getByRole('button', { name: 'Wznów animację' }).click()
    await expectProgress(page, 'running')
    await expect.poll(async () => {
      await stayInScene(page)
      return Number((await amount.innerText()).replace(/\D/g, ''))
    }, { timeout: 20_000 }).toBeGreaterThan(START.orders)
  })
}

test('przy pauzie przycisk sceny pokazuje ją od razu całą i nic się w niej nie rusza', async ({ page }) => {
  await open(page)
  await pauseButton(page).click()
  await segment(page, 3).click()
  await expectScene(page, 'dashboard')
  await expect(page.locator('[data-total]')).toHaveText(formatNumber(Math.round(START.amount / 100)))
  await expectProgress(page, 'paused')
  const rows = await page.locator('[data-rows]').innerText()
  await page.waitForTimeout(1500)
  expect(await page.locator('[data-rows]').innerText()).toBe(rows)
})

test('przyciski scen przechodzą do wskazanej sceny, także klikane szybko', async ({ page }) => {
  await open(page)
  for (const number of [3, 2, 1]) {
    await segment(page, number).click()
    await expectScene(page, SCENES[number - 1])
    await expect(segment(page, number)).toHaveAttribute('aria-current', 'true')
    await expect(page.locator('.slogan.is-current')).toHaveCount(1)
    await expect(page.locator('.slogan').nth(number - 1)).toHaveClass(/is-current/)
  }
  await page.evaluate(() => { for (const i of [1, 2, 0, 1, 2]) document.querySelectorAll<HTMLElement>('.scene-segment')[i].click() })
  await expectScene(page, 'dashboard')
  await expect(page.locator('#hero .is-leaving')).toHaveCount(0)
  await expect(page.locator('#hero [data-scene]:not([inert])')).toHaveCount(1)
})

test('karta w tle zatrzymuje ruch, powrót go wznawia', async ({ page }) => {
  await page.addInitScript(() => {
    let hidden = false
    Object.defineProperty(document, 'hidden', { get: () => hidden })
    Object.assign(window, { setHidden(value: boolean) { hidden = value; document.dispatchEvent(new Event('visibilitychange')) } })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  const setHidden = (value: boolean) => page.evaluate((next) => (window as unknown as { setHidden(value: boolean): void }).setHidden(next), value)
  await open(page)
  await expectProgress(page, 'running')
  await setHidden(true)
  await expectProgress(page, 'paused')
  expect(await videoPaused(page)).toBe(true)
  await setHidden(false)
  await expectProgress(page, 'running')
  if (await playsVideo(page)) expect(await videoPaused(page)).toBe(false)
})

test('otwarcie poza ekranem stoi i rusza dalej po powrocie', async ({ page }) => {
  await open(page)
  await expectProgress(page, 'running')
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expectProgress(page, 'paused')
  expect(await videoPaused(page)).toBe(true)
  await skipToEnd(page)
  await page.waitForTimeout(1000)
  await expectScene(page, 'parcels')
  await page.evaluate(() => window.scrollTo(0, 0))
  await expectScene(page, 'dots')
})

/* ---------- film ---------- */

for (const [name, viewport, file] of [['komputer', { width: 1440, height: 900 }, 'parcels'], ['telefon', { width: 390, height: 844 }, 'parcels-phone']] as const) {
  test(`film rusza i dopisuje zamówienia do listy, ${name}`, async ({ page, browserName }) => {
    test.setTimeout(60_000)
    await page.setViewportSize(viewport)
    await open(page)
    const extension = browserName === 'webkit' ? 'mp4' : 'webm' // Safari gra H.264, pozostałe AV1
    await expect(video(page)).toHaveAttribute('src', new RegExp(`^/assets/${file}-[\\w-]{8}\\.${extension}$`))
    test.skip(!(await playsVideo(page)), 'ta przeglądarka nie ma dekodera żadnego z dwóch filmów')
    await expect(video(page)).toHaveClass(/is-playing/, { timeout: 20_000 })
    await expect.poll(async () => Number((await page.locator('[data-orders]').innerText()).replace(/\D/g, '')), { timeout: 20_000 }).toBeGreaterThan(START.orders)
    await expect(page.locator('.parcels__rows > li')).toHaveCount(4)
  })
}

/* ---------- ograniczony ruch i oszczędzanie danych ---------- */

test.describe('ogranicz ruch', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('nic nie zmienia się samo, a przyciski scen działają', async ({ page }) => {
    const films: string[] = []
    page.on('request', (request) => { if (/\.(webm|mp4)$/.test(request.url())) films.push(request.url()) })
    await open(page)
    await expect(page.locator('#hero')).toHaveAttribute('data-motion', 'off')
    await expect(page.locator('.scene-pause')).toBeHidden()
    for (const number of [1, 2, 3]) {
      if (number > 1) await segment(page, number).click()
      await expectScene(page, SCENES[number - 1])
      const changes = await page.evaluate(async () => {
        let count = 0
        const observer = new MutationObserver((records) => { count += records.length })
        observer.observe(document.getElementById('hero')!, { subtree: true, childList: true, attributes: true, characterData: true })
        await new Promise((resolve) => setTimeout(resolve, 1500))
        observer.disconnect()
        return { count, animations: document.getAnimations().length }
      })
      expect(changes).toEqual({ count: 0, animations: 0 })
    }
    expect(films).toEqual([])
  })

  for (const width of [320, 390, 1440]) { // 320: także powiększenie 400% na ekranie 1280
    test(`axe bez niezgodności w każdej scenie, ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await open(page)
      for (const number of [1, 2, 3]) {
        if (number > 1) await segment(page, number).click()
        await expectScene(page, SCENES[number - 1])
        await test.step(SCENES[number - 1], () => expectAccessible(page, '#hero'))
      }
    })
  }

  test('na wąskim ekranie pauza ma pełny rozmiar i cały rząd się mieści', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    for (const width of [320, 340, 359, 360, 390]) {
      await page.setViewportSize({ width, height: 700 })
      await open(page)
      expect((await page.locator('.scene-pause').boundingBox())!.width, `${width} px`).toBe(44)
      const label = (await page.locator('.scene-controls .sample-label').boundingBox())!
      expect(label.x + label.width, `${width} px`).toBeLessThanOrEqual(width - 20)
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width} px`).toBe(width)
    }
  })

  test('napisy w polach ostatniej sceny nie nachodzą na siebie, a „Dane przykładowe” widać', async ({ page }) => {
    for (const width of [640, 667, 699, 700, 768]) {
      await page.setViewportSize({ width, height: 900 })
      await open(page)
      await segment(page, 3).click()
      await expectScene(page, 'dashboard')
      const gap = await page.evaluate(() => {
        const right = document.createRange()
        right.selectNodeContents(document.querySelector('.dashboard__list-panel h2')!)
        const label = document.querySelector('.dashboard__list-panel .sample-label')!.getBoundingClientRect()
        return label.width ? label.left - right.getBoundingClientRect().right : Infinity
      })
      expect(gap, `${width} px`).toBeGreaterThan(8)
      await expect(page.locator('.dashboard__amount-panel .sample-label')).toBeVisible()
    }
  })

  test('wykres godzin rysuje się także bez funkcji round()', async ({ page }) => {
    await page.route('**/*.css', async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replaceAll('round(', 'nieznana(') })
    })
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    await segment(page, 3).click()
    await expectScene(page, 'dashboard')
    const bars = await page.locator('.dashboard__bars b').evaluateAll((all) => all.map((bar) => bar.getBoundingClientRect().width))
    expect(bars).toHaveLength(24)
    expect(Math.min(...bars)).toBeGreaterThan(10)
  })

  test('sumy na ekranie zgadzają się z danymi w każdej scenie', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page)
    await expect(page.locator('[data-orders]')).toHaveText(formatNumber(START.orders))
    await expect(page.locator('.parcels__total [data-amount]')).toHaveText(formatAmount(START.amount, true))

    await segment(page, 2).click()
    await expect(page.locator('.dots__count')).toHaveText(formatNumber(START.orders))
    await expect(page.locator('.dots__amount')).toHaveText(formatAmount(START.amount))
    for (const time of [0, 9, 19]) {
      const inHour = summarize(today.filter((order) => order.hour === time))
      const label = await hour(page, `${String(time).padStart(2, '0')}:00`).getAttribute('aria-label')
      expect(label).toContain(`, ${formatNumber(inHour.orders)}\u00a0`)
      expect(label).toContain(formatAmount(inHour.amount))
    }

    await segment(page, 3).click()
    await expect(page.locator('[data-total]')).toHaveText(formatNumber(Math.round(START.amount / 100)))
    await expect(page.locator('.dashboard__count')).toHaveText(formatNumber(START.orders))
    for (const { id, name } of CHANNELS) {
      const share = page.getByRole('listitem').filter({ hasText: name }).filter({ has: page.locator('.name') })
      await expect(share.locator('.count')).toContainText(formatNumber(summarize(today.filter((order) => order.channel === id)).orders))
    }
  })
})

test('ograniczenie ruchu włączone w trakcie sceny zatrzymuje ją od razu', async ({ page }) => {
  await open(page)
  if (await playsVideo(page)) await expect.poll(() => videoPaused(page)).toBe(false)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('#hero')).toHaveAttribute('data-motion', 'off')
  expect(await videoPaused(page)).toBe(true)
  const rows = await page.locator('.parcels__rows').innerText()
  await page.waitForTimeout(4500) // dłużej niż jeden krok paczek
  expect(await page.locator('.parcels__rows').innerText()).toBe(rows)
  await expectScene(page, 'parcels')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expectProgress(page, 'running')
})

test('po „ogranicz ruch” włączonym i wyłączonym przy wskazanej godzinie sceny idą dalej', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await openDots(page)
  await hour(page, '10:00').hover()
  await expectProgress(page, 'paused')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('#hero')).toHaveAttribute('data-motion', 'off')
  await page.mouse.move(400, 100)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expectProgress(page, 'running')
  await skipToEnd(page)
  await expectScene(page, 'dashboard')
})

test('„ogranicz ruch” włączone i wyłączone przy pauzie zostawia pełną scenę', async ({ page }) => {
  await open(page)
  await pauseButton(page).click()
  await segment(page, 3).click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('#hero')).toHaveAttribute('data-motion', 'off')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(page.locator('#hero')).toHaveAttribute('data-motion', 'on')
  await page.waitForTimeout(500)
  await expect(page.locator('[data-total]')).toHaveText(formatNumber(Math.round(START.amount / 100)))
  await expectProgress(page, 'paused')
})

test('oszczędzanie danych: bez filmu, stoi obraz', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }))
  const films: string[] = []
  page.on('request', (request) => { if (/\.(webm|mp4)$/.test(request.url())) films.push(request.url()) })
  await open(page)
  await expect(page.locator('#hero')).toHaveAttribute('data-motion', 'off')
  await page.waitForTimeout(1500)
  expect(films).toEqual([])
  await expect(video(page)).not.toHaveAttribute('src')
  await expect(page.locator('.parcels__stream img')).toBeVisible()
  await segment(page, 2).click()
  await expectScene(page, 'dots')
})

/* ---------- sumy w ruchu ---------- */

test.describe('sumy w trakcie ruchu', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('licznik kropek równa się sumie godzin, gdy spadają nowe zamówienia', async ({ page }) => {
    await open(page)
    await openDots(page)
    const read = () => page.evaluate(() => {
      const digits = (text: string) => Number(text.replace(/\D/g, ''))
      const labels = [...document.querySelectorAll('[data-hour]')].map((button) => button.getAttribute('aria-label')!).filter((label) => !label.includes('średnio'))
      return {
        orders: digits(document.querySelector('.dots__count')!.textContent!),
        amount: digits(document.querySelector('.dots__amount')!.textContent!),
        byHours: labels.reduce((sum, label) => sum + digits(label.slice(6).split(' · ')[0]), 0),
        amountByHours: labels.reduce((sum, label) => sum + digits(label.split(' · ')[1]), 0),
      }
    })
    await expect.poll(async () => {
      await stayInScene(page)
      const shown = await read()
      expect({ orders: shown.byHours, amount: shown.amountByHours }).toEqual({ orders: shown.orders, amount: shown.amount })
      return shown.orders
    }, { timeout: 40_000 }).toBeGreaterThan(START.orders)
  })

  test('kwota i liczba na ekranie równają się sumie kanałów w każdej klatce', async ({ page }) => {
    await open(page)
    await segment(page, 3).click()
    await expectScene(page, 'dashboard')
    const result = await page.evaluate(async (start) => {
      const bar = document.getAnimations().find((item) => (item.effect as KeyframeEffect).pseudoElement === '::after' && (item.effect as KeyframeEffect).target!.closest('.scene-segment'))!
      const digits = (element: Element) => Number((element as HTMLElement).dataset.shown!.replace(/\D/g, ''))
      const total = document.querySelector('[data-total]')!
      const count = document.querySelector('.dashboard__count')!
      const values = [...document.querySelectorAll('.dashboard__share .value')]
      const counts = [...document.querySelectorAll('.dashboard__share .count > :first-child')]
      const sum = (list: Element[]) => list.reduce((all, element) => all + digits(element), 0)
      let wrong = 0
      const seen = new Set<number>()
      const end = performance.now() + 60_000
      while (digits(count) < start + 2 && performance.now() < end) {
        await new Promise(requestAnimationFrame)
        bar.currentTime = 0 // scena nie kończy się, dopóki nie przyjdą dwa nowe zamówienia
        if (sum(values) !== digits(total) || sum(counts) !== digits(count)) wrong++
        seen.add(digits(count))
      }
      return { wrong, last: digits(count), states: seen.size }
    }, START.orders)
    expect(result.wrong).toBe(0)
    expect(result.states).toBeGreaterThan(3) // dzień odtworzył się zamówienie po zamówieniu
    expect(result.last).toBe(START.orders + 2)
  })
})

/* ---------- wykres godzin ---------- */

test.describe('wykres godzin', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  const value = (page: Page) => page.locator('.dots__value')
  const browsing = /is-browsing/

  /** Podpis nad słupkiem mówi to samo, co przycisk godziny; oba czyta się naraz, bo do bieżącej godziny wciąż dochodzą zamówienia. */
  async function expectPointed(page: Page, time: string): Promise<void> {
    await expect(page.locator('.dots__axis .is-pointed')).toHaveText(time)
    const matches = () => hour(page, time).evaluate((button, from) => button.getAttribute('aria-label')!.slice(from) === document.querySelector('.dots__value')!.textContent, time.length + 2)
    await expect.poll(matches).toBe(true)
    await expect(value(page)).toHaveCSS('opacity', '1')
  }

  test('mysz pokazuje godzinę i wstrzymuje przejście do następnej sceny', async ({ page }) => {
    await open(page)
    await openDots(page)
    await hour(page, '10:00').hover()
    await expectPointed(page, '10:00')
    await expectProgress(page, 'paused')
    await hour(page, '22:00').hover()
    await expectPointed(page, '22:00')
    await expect(value(page)).toContainText('średnio')
    await page.getByRole('heading', { level: 1 }).hover()
    await expect(page.locator('.dots')).not.toHaveClass(browsing)
    await expectProgress(page, 'running')
  })

  test('klawiatura: jeden przystanek Tab, dalej strzałki, Home, End i Escape', async ({ page }) => {
    await open(page)
    await openDots(page)
    await pauseButton(page).focus()
    await page.keyboard.press('Tab')
    await expect(hour(page, '19:00')).toBeFocused()
    await expectPointed(page, '19:00')
    await expectProgress(page, 'paused')
    for (const [key, time] of [['ArrowLeft', '18:00'], ['ArrowRight', '19:00'], ['Home', '00:00'], ['ArrowLeft', '00:00'], ['End', '23:00']]) {
      await page.keyboard.press(key)
      await expect(hour(page, time)).toBeFocused()
      await expectPointed(page, time)
    }
    await expect(page.locator('[data-hour][tabindex="0"]')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(page.locator('.dots')).not.toHaveClass(browsing)
    await expect(hour(page, '23:00')).toHaveCSS('outline-style', 'solid') // godzina zgasła, a fokus nadal widać
    await expectProgress(page, 'running')
  })

  test('film nie jest przystankiem klawisza Tab', async ({ page, browserName }) => {
    await open(page)
    await pauseButton(page).focus()
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab') // Safari z Alt wchodzi wszędzie
    await expect(page.locator('#zgloszenie [name=company]')).toBeFocused()
  })
})

test.describe('telefon', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('dotknięcie godziny pokazuje ją, drugie albo dotknięcie obok zamyka', async ({ page }) => {
    await open(page)
    await openDots(page)
    await expect(page.locator('[data-hour]')).toHaveCount(12)
    await hour(page, '14:00').tap()
    await expect(page.locator('.dots__axis .is-pointed')).toHaveText('14:00')
    await expect(page.locator('.dots')).toHaveClass(/is-browsing/)
    await expectProgress(page, 'paused')
    await hour(page, '14:00').tap()
    await expect(page.locator('.dots')).not.toHaveClass(/is-browsing/)
    await hour(page, '12:00').tap()
    await expect(page.locator('.dots')).toHaveClass(/is-browsing/)
    await page.getByRole('heading', { level: 1 }).tap()
    await expect(page.locator('.dots')).not.toHaveClass(/is-browsing/)
    await expectProgress(page, 'running')
  })

  /** Chromium dostaje prawdziwy dotyk, pozostałe przeglądarki zdarzenia o tym samym kształcie. */
  async function swipe(page: Page, browserName: string, dx: number, dy = 0): Promise<void> {
    const from = { x: 195, y: 330 }
    if (browserName === 'chromium') {
      const session = await page.context().newCDPSession(page)
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
      for (let i = 1; i <= 5; i++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (dx * i) / 5, y: from.y + (dy * i) / 5 }] })
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      return
    }
    await page.locator('.scenes').evaluate((element, { x, y, dx, dy }) => {
      const send = (type: string, points: object) => element.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), points))
      send('touchstart', { touches: [{ clientX: x, clientY: y }] })
      send('touchend', { changedTouches: [{ clientX: x + dx, clientY: y + dy }] })
    }, { ...from, dx, dy })
  }

  test('przesunięcie palcem w bok zmienia scenę w obie strony', async ({ page, browserName }) => {
    await open(page)
    await swipe(page, browserName, -120)
    await expectScene(page, 'dots')
    await swipe(page, browserName, 120)
    await expectScene(page, 'parcels')
    await swipe(page, browserName, 120)
    await expectScene(page, 'dashboard')
    await swipe(page, browserName, -40) // za krótkie
    await page.waitForTimeout(700)
    await expectScene(page, 'dashboard')
  })
})

/* ---------- rozmiar okna ---------- */

test('zmiana rozmiaru okna układa wykres i film od nowa', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await expect(video(page)).toHaveAttribute('src', /\/parcels-[\w-]{8}\./)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(video(page)).toHaveAttribute('src', /\/parcels-phone-/)
  await openDots(page)
  const fits = () => page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-day]')!
    const scene = document.querySelector('.dots')!.getBoundingClientRect()
    return { hours: document.querySelectorAll('[data-hour]').length, width: canvas.width === Math.round(scene.width * devicePixelRatio), overflow: document.documentElement.scrollWidth > innerWidth }
  })
  expect(await fits()).toEqual({ hours: 12, width: true, overflow: false })
  for (const [width, hours] of [[1024, 24], [390, 12], [1920, 24]]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(fits).toEqual({ hours, width: true, overflow: false })
  }
})
