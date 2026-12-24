import { spawn, type ChildProcess } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, test as base, type Locator, type Page, type Route } from '@playwright/test'
import { expectAccessible as expectPageAccessible, expectNothingStored, watchPage } from './support'

/*
  Cała droga obu formularzy na zbudowanej stronie. Odpowiedzi serwera są podstawione w przeglądarce; niepodstawiona trafiłaby w pusty port, a nie do core.
  Po każdym teście fikstura sprawdza prywatność: zapytania, pamięć przeglądarki, politykę CSP i konsolę.
*/

const root = join(import.meta.dirname, '../..')
const MESSAGES = '/website/v1/messages'
const DOCUMENTS_VERSION = readFileSync(join(root, 'src/documents/polityka-prywatnosci.md'), 'utf8').match(/Wersja (\d+)\./)![1]
const NBSP = '\u00a0'
const SENT_AT = '2026-12-24T18:41:07Z'

/* ---------- strażnik prywatności ---------- */
const test = base.extend<{ guard: void }>({
  guard: [async ({ page, context }, use) => {
    const problems = await watchPage(page, new RegExp(`^${MESSAGES}$`))
    context.on('request', (request) => {
      const { pathname, search } = new URL(request.url())
      if ((['xhr', 'fetch', 'ping', 'eventsource', 'websocket'].includes(request.resourceType()) || request.method() !== 'GET') && pathname !== MESSAGES) problems.push(`zapytanie ${request.method()} ${pathname}`)
      if (search) problems.push(`dane w adresie: ${request.url()}`)
    })
    await use()
    expect(problems).toEqual([])
    await expectNothingStored(page, context)
    expect(new URL(page.url()).search).toBe('')
  }, { auto: true }],
})

/* ---------- formularze i dane ---------- */
type FormId = 'zgloszenie' | 'kontakt'
interface Form {
  topic: string
  number: string
  submit: string
  expand: string
  title: string
  failed: string
  unconfirmed: [title: string, reason: string]
  /** Zarazem wzór wysyłki: listą są tylko kanały, reszta to teksty. Te same kształty ma GuestMessageFixture w testach core. */
  fields: Record<string, string | string[]>
  /** Podpisy i wartości na potwierdzeniu, w kolejności karty. */
  copy: [label: string, value: string][]
}
const FORMS: Record<FormId, Form> = {
  zgloszenie: {
    topic: 'beta_test', number: 'T-4K7P2', submit: 'Wyślij zgłoszenie', expand: 'Treść zgłoszenia', title: 'Zgłoszenie wysłane', failed: 'Zgłoszenia nie udało się wysłać.',
    unconfirmed: ['Nie ma potwierdzenia, że zgłoszenie dotarło.', 'Ponowne wysłanie nie utworzy drugiego zgłoszenia.'],
    fields: {
      company: 'Półcień Oświetlenie', taxId: '123-456-32-18', street: 'ul. Przykładowa 8', postalCode: '00-001', city: 'Warszawa', industry: 'Dom i ogród', website: 'polcien.example.com',
      channels: ['Sklep internetowy', 'Allegro'], monthlyOrders: '1 000–10 000', software: 'Arkusz kalkulacyjny', person: 'Anna Przykładowa', position: 'Właścicielka',
      email: 'biuro@example.com', phone: '500 000 000', message: 'Dwa sklepy.\nJeden magazyn.',
    },
    copy: [
      ['Nazwa firmy', 'Półcień Oświetlenie'], ['NIP', '1234563218'], ['Ulica i numer', 'ul. Przykładowa 8'], ['Kod pocztowy', '00-001'], ['Miejscowość', 'Warszawa'], ['Branża', 'Dom i ogród'],
      ['Strona lub sklep internetowy', 'polcien.example.com'], ['Kanały sprzedaży', 'Sklep internetowy, Allegro'], ['Miesięczna liczba zamówień', '1 000–10 000'],
      ['Program magazynowy lub sprzedażowy', 'Arkusz kalkulacyjny'], ['Imię i nazwisko', 'Anna Przykładowa'], ['Stanowisko', 'Właścicielka'], ['E-mail', 'biuro@example.com'],
      ['Telefon', '500 000 000'], ['Wiadomość', 'Dwa sklepy.\nJeden magazyn.'],
    ],
  },
  kontakt: {
    topic: 'contact', number: 'K-7R3XD', submit: 'Wyślij wiadomość', expand: 'Treść wiadomości', title: 'Wiadomość wysłana', failed: 'Wiadomości nie udało się wysłać.',
    unconfirmed: ['Nie ma potwierdzenia, że wiadomość dotarła.', 'Ponowne wysłanie nie utworzy drugiej wiadomości.'],
    fields: { person: 'Anna Przykładowa', email: 'biuro@example.com', company: '', message: 'Dzień dobry.\nProszę o kontakt.' },
    copy: [['Imię i nazwisko', 'Anna Przykładowa'], ['E-mail', 'biuro@example.com'], ['Wiadomość', 'Dzień dobry.\nProszę o kontakt.']],
  },
}
const IDS = Object.keys(FORMS) as FormId[]

const section = (page: Page, id: FormId) => page.locator(`#${id}`)
const control = (page: Page, id: FormId, name: string) => section(page, id).locator(`[name="${name}"]`)
const submitButton = (page: Page, id: FormId) => section(page, id).locator('button[type=submit]')
const receipt = (page: Page, id: FormId) => section(page, id).getByRole('heading', { name: FORMS[id].title })
const retryButton = (page: Page, id: FormId) => section(page, id).getByRole('button', { name: 'Wyślij ponownie' })
const errorText = (page: Page, id: FormId, name: string) => section(page, id).locator(`#${id === 'zgloszenie' ? 'beta' : 'contact'}-${name}-error`)

async function fill(page: Page, id: FormId, changes: Record<string, string | string[]> = {}): Promise<void> {
  for (const [name, value] of Object.entries({ ...FORMS[id].fields, ...changes })) {
    if (name === 'industry') await control(page, id, name).selectOption(String(value))
    else if (name === 'channels' || name === 'monthlyOrders') for (const item of [value].flat()) await section(page, id).locator(`[name="${name}"][value="${item}"]`).check()
    else await control(page, id, name).fill(String(value))
  }
}

/* ---------- serwer podstawiony w przeglądarce ---------- */
interface Sent { topic: string; attemptId: string; documentsVersion: string; fax: string; fields: Record<string, string | string[]> }
type Reply = { status: number; headers?: Record<string, string>; json?: unknown; body?: string } | 'reset' | 'silence'

/** Tak odpowiada core: przycina, NIP zapisuje jako cyfry, puste pola pomija. */
function saved(id: FormId, sent: Sent, changes: Record<string, unknown> = {}): Reply {
  const fields = Object.fromEntries(Object.entries(sent.fields).filter(([, value]) => value.length).map(([name, value]) => [name, name === 'taxId' ? String(value).replace(/\D/g, '') : value]))
  return { status: 201, headers: { 'Cache-Control': 'no-store' }, json: { number: FORMS[id].number, sentAt: SENT_AT, fields: { ...fields, ...changes } } }
}
/** Kolejne odpowiedzi; po ostatniej serwer już zapisuje. Oddaje listę tego, co przyszło. */
async function serve(page: Page, id: FormId, replies: (Reply | ((sent: Sent) => Reply | Promise<Reply>))[] = []): Promise<Sent[]> {
  const received: Sent[] = []
  await page.route(`**${MESSAGES}`, async (route: Route) => {
    const sent = route.request().postDataJSON() as Sent
    received.push(sent)
    const next = replies[received.length - 1] ?? saved(id, sent)
    const reply = typeof next === 'function' ? await next(sent) : next
    if (reply === 'reset') await route.abort('connectionreset')
    else if (reply !== 'silence') await route.fulfill(reply)
  })
  return received
}

const expectAccessible = (page: Page, id: FormId) => expectPageAccessible(page, `#${id}`)

const expectReceipt = async (page: Page, id: FormId, copy = FORMS[id].copy): Promise<void> => {
  const form = FORMS[id], area = section(page, id)
  await expect(receipt(page, id)).toBeFocused()
  await expect(area.locator('form')).toBeHidden()
  await expect(area.locator('[data-number]')).toHaveText(form.number)
  await expect(area.locator('[data-time]')).toHaveText('24 grudnia 2026, 19:41')
  await expect(area.getByRole('status')).toHaveText(new RegExp(`^Numer (zgłoszenia|wiadomości) ${form.number}$`))
  const expand = area.getByRole('button', { name: form.expand })
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  await expect(area.locator('[data-copy]')).toBeHidden()
  await expand.click()
  await expect(expand).toHaveAttribute('aria-expanded', 'true')
  expect(await area.locator('[data-copy] > div').evaluateAll((rows) => rows.map((row) => [row.querySelector('dt')?.textContent, row.querySelector('dd')?.textContent]))).toEqual(
    copy.map(([label, value]) => [expect.stringMatching(asPattern(label)), expect.stringMatching(asPattern(value))]),
  )
}
/** Twarda spacja w tekście strony liczy się jak zwykła. */
const asPattern = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, `[ ${NBSP}]`)}$`)

test.beforeEach(async ({ page }) => { await page.goto('/') })

/* ---------- cała droga ---------- */
for (const id of IDS) {
  const form = FORMS[id]

  test.describe(`${id}: droga`, () => {
    test('myszą, z ruchem: wysłana treść, potwierdzenie z odpowiedzi serwera, wysokość karty', async ({ page }) => {
      const received = await serve(page, id)
      await fill(page, id)
      const height = (await section(page, id).boundingBox())?.height
      await submitButton(page, id).click()
      await expectReceipt(page, id)
      expect(received).toHaveLength(1)
      expect(received[0]).toEqual({ topic: form.topic, attemptId: expect.stringMatching(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/), documentsVersion: DOCUMENTS_VERSION, fax: '', fields: form.fields })
      await section(page, id).getByRole('button', { name: form.expand }).click()
      expect((await section(page, id).boundingBox())?.height).toBeCloseTo(height ?? 0, 0)
    })

    test('samą klawiaturą', async ({ page, browserName }) => {
      const received = await serve(page, id)
      const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab' // Safari pomija tabulatorem odnośniki i przyciski, a z Alt wchodzi wszędzie
      const reach = async (target: Locator) => {
        for (let i = 0; i < 12 && !(await target.evaluate((element) => element === document.activeElement)); i++) await page.keyboard.press(tab)
        await expect(target).toBeFocused()
      }
      const first = id === 'zgloszenie' ? 'company' : 'person'
      await control(page, id, first).focus()
      for (const [name, value] of Object.entries(form.fields)) {
        if (name === 'industry') {
          await reach(control(page, id, name))
          await page.keyboard.type(String(value).split(' ')[0]) // pierwsze słowo wskazuje pozycję, a odstęp rozwinąłby listę
        } else if (name === 'channels') {
          for (const item of value) {
            await reach(section(page, id).locator(`[name="channels"][value="${item}"]`))
            await page.keyboard.press('Space')
          }
        } else if (name === 'monthlyOrders') {
          await reach(section(page, id).locator('[name="monthlyOrders"]').first())
          await page.keyboard.press('Space')
          await page.keyboard.press('ArrowRight')
          await page.keyboard.press('ArrowRight')
        } else {
          await reach(control(page, id, name))
          for (const [i, line] of String(value).split('\n').entries()) {
            if (i) await page.keyboard.press('Enter')
            await page.keyboard.type(line)
          }
        }
      }
      await reach(submitButton(page, id))
      await page.keyboard.press('Enter')
      await expect(receipt(page, id)).toBeFocused()
      expect(received).toHaveLength(1)
      expect(received[0].fields).toEqual(form.fields)
      await reach(section(page, id).getByRole('button', { name: form.expand }))
      await page.keyboard.press('Enter')
      await expect(section(page, id).locator('[data-copy]')).toBeVisible()
      await reach(section(page, id).getByRole('button', { name: 'Wydrukuj' }))
    })

    test('jedno kliknięcie zaznacza cały numer', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await serve(page, id)
      await fill(page, id)
      await submitButton(page, id).click()
      await section(page, id).locator('[data-number]').click()
      expect(await page.evaluate(() => getSelection()?.toString().trim())).toBe(form.number)
    })
  })

  /* ---------- błędy na stronie ---------- */
  test.describe(`${id}: błędy`, () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } })
    const required = id === 'zgloszenie'
      ? { company: 'Brak nazwy firmy', taxId: 'Brak NIP', street: 'Brak ulicy i numeru', postalCode: 'Brak kodu', city: 'Brak miejscowości', industry: 'Nie wybrano branży', channels: 'Nie wybrano kanału sprzedaży', monthlyOrders: 'Nie wybrano liczby zamówień', person: 'Brak imienia i nazwiska', email: 'Brak adresu e-mail', phone: 'Brak numeru telefonu' }
      : { person: 'Brak imienia i nazwiska', email: 'Brak adresu e-mail', message: 'Brak treści wiadomości' }
    const summary = (page: Page) => section(page, id).getByRole('group', { name: /^(Do poprawy|Pola poprawione)/ })

    test('puste pola: niczego nie wysyła, opisuje każde, prowadzi do pola, a poprawione skreśla', async ({ page }) => {
      const received = await serve(page, id), names = Object.keys(required)
      await submitButton(page, id).click()
      await expect(summary(page)).toBeFocused()
      await expect(summary(page)).toContainText(id === 'zgloszenie' ? 'Do poprawy: 11 pól' : 'Do poprawy: 3 pola')
      await expect(summary(page).getByRole('link')).toHaveCount(names.length)
      for (const [name, reason] of Object.entries(required)) {
        await expect(errorText(page, id, name)).toHaveText(reason)
        // przy liczbie zamówień błąd niesie cała grupa, a nie pojedynczy przycisk
        await expect(name === 'monthlyOrders' ? section(page, id).getByRole('radiogroup') : control(page, id, name).first()).toHaveAttribute('aria-invalid', 'true')
      }
      for (const [i, name] of names.entries()) {
        await summary(page).getByRole('link').nth(i).click()
        await expect(control(page, id, name).first()).toBeFocused()
      }
      const heightWithErrors = (await section(page, id).locator('form').boundingBox())?.height
      await control(page, id, 'person').fill('Anna Przykładowa')
      await expect(errorText(page, id, 'person')).toHaveText('')
      await expect(summary(page).locator('li.is-corrected')).toHaveText(asPattern('Imię i nazwisko'))
      expect((await section(page, id).locator('form').boundingBox())?.height).toBe(heightWithErrors)
      await fill(page, id)
      await expect(summary(page)).toContainText('Pola poprawione')
      await expect(section(page, id).locator('[aria-invalid]')).toHaveCount(0)
      expect(received).toHaveLength(0)
      await submitButton(page, id).click()
      await expect(receipt(page, id)).toBeFocused()
      expect(received).toHaveLength(1)
    })

    test('nowy błąd pojawia się dopiero po wyjściu z pola i tylko po nieudanej wysyłce', async ({ page }) => {
      const email = control(page, id, 'email')
      await email.fill('biuro@example')
      await email.blur()
      await expect(errorText(page, id, 'email')).toHaveText('')
      await submitButton(page, id).click()
      await expect(errorText(page, id, 'email')).toHaveText('Adres e-mail jest nieprawidłowy')
      await email.fill('biuro@example.com')
      await expect(errorText(page, id, 'email')).toHaveText('')
      await email.fill('biuro@')
      await expect(errorText(page, id, 'email')).toHaveText('')
      await email.blur()
      await expect(errorText(page, id, 'email')).toHaveText('Adres e-mail jest nieprawidłowy')
    })

    test('licznik i granica 2 000 znaków', async ({ page }) => {
      const message = control(page, id, 'message'), counter = section(page, id).locator('.counter')
      await message.fill('a'.repeat(1799))
      await expect(counter).toHaveText('')
      await message.fill('a'.repeat(1800))
      await expect(counter).toHaveText('1 800 z 2 000 znaków')
      await message.fill('a'.repeat(2001))
      await submitButton(page, id).click()
      await expect(errorText(page, id, 'message')).toHaveText('Najwięcej 2 000 znaków, jest 2 001')
    })
  })

  /* ---------- odmowy ---------- */
  test.describe(`${id}: odmowy`, () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } })
    const html = '<!DOCTYPE html><title>Błąd</title>', robots = 'Wysyłkę zatrzymała ochrona przed robotami.'
    const limit = (time: string) => `Osiągnięto limit wysyłek. Następna będzie możliwa ${time}.`
    const refusals: [string, Reply, string, string][] = [
      ['201 bez numeru', { status: 201, json: { sentAt: SENT_AT, fields: { person: 'Anna' } } }, ...form.unconfirmed],
      ['201 z niepełną treścią', { status: 201, json: { number: form.number } }, ...form.unconfirmed],
      ['201 ucięte w połowie', { status: 201, body: '{"number":"T-4K' }, ...form.unconfirmed],
      ['200', { status: 200, json: { number: form.number, sentAt: SENT_AT, fields: { person: 'Anna' } } }, form.failed, ''],
      ['403', { status: 403, json: { error: 'origin_refused' } }, form.failed, ''],
      ['404 z HTML', { status: 404, body: html }, form.failed, ''],
      ['413', { status: 413, json: { error: 'too_large' } }, form.failed, ''],
      ['415', { status: 415, json: { error: 'json_required' } }, form.failed, ''],
      ['500 z pustą treścią', { status: 500, body: '' }, form.failed, ''],
      ['503', { status: 503, json: { error: 'unavailable' } }, form.failed, ''],
      ['422 z nieznanym polem', { status: 422, json: { error: 'invalid', fields: { email: 'Adres e-mail jest nieprawidłowy', address: 'Nieznane pole' } } }, form.failed, ''],
      ['422 bez pól', { status: 422, json: { error: 'invalid' } }, form.failed, ''],
      ['422 stopped', { status: 422, json: { error: 'stopped' } }, form.failed, robots],
      ['429 z sekundami', { status: 429, headers: { 'Retry-After': '18000' }, json: { error: 'too_many' } }, form.failed, limit('jutro po 0:42')],
      ['429 z datą', { status: 429, headers: { 'Retry-After': 'Thu, 24 Dec 2026 20:10:00 GMT' }, json: { error: 'too_many' } }, form.failed, limit('po 21:10')],
      ['429 z zerem', { status: 429, headers: { 'Retry-After': '0' }, body: html }, form.failed, limit('za minutę')],
      ['429 bez nagłówka', { status: 429, body: html }, form.failed, limit('za minutę')],
      ['502', { status: 502, body: html }, ...form.unconfirmed],
      ['504', { status: 504, body: html }, ...form.unconfirmed],
      ['524', { status: 524, body: html }, ...form.unconfirmed],
      ['zerwane połączenie', 'reset', ...form.unconfirmed],
    ]
    for (const [name, reply, title, reason] of refusals) {
      test(`${name}: mówi dlaczego, zostawia dane, ponawia tę samą próbę`, async ({ page }) => {
        await page.clock.setFixedTime(new Date(SENT_AT))
        const received = await serve(page, id, [reply])
        await fill(page, id)
        await submitButton(page, id).click()
        const area = section(page, id)
        await expect(retryButton(page, id)).toBeFocused()
        await expect(area.getByRole('heading', { name: title })).toBeVisible()
        await expect(area.locator('.failure .title-medium')).toHaveText(`${reason} Wpisane dane pozostały w formularzu.`.trim())
        await expect(area.getByRole('status')).toHaveText(`${title} ${reason ? `${reason} ` : ''}Wpisane dane pozostały w formularzu.`)
        // z powrotem do pól: wszystko, co wpisano, nadal tam jest
        await area.getByRole('button', { name: 'formularzu' }).click()
        await expect(submitButton(page, id)).toHaveText(new RegExp(form.submit))
        for (const [field, value] of Object.entries(form.fields)) if (typeof value === 'string' && field !== 'monthlyOrders') await expect(control(page, id, field)).toHaveValue(value)
        await submitButton(page, id).click()
        await expect(receipt(page, id)).toBeFocused()
        expect(received).toHaveLength(2)
        expect(received[1]).toEqual(received[0])
      })
    }

    test('brak odpowiedzi po 20 sekundach', async ({ page }) => {
      await page.clock.install({ time: new Date(SENT_AT) })
      const received = await serve(page, id, ['silence'])
      await fill(page, id)
      await submitButton(page, id).click()
      await expect.poll(() => received.length).toBe(1)
      await page.clock.runFor(19_000)
      await expect(submitButton(page, id)).toHaveText(/Wysyłanie/)
      await page.clock.runFor(1_500)
      await expect(section(page, id).getByRole('heading', { name: form.unconfirmed[0] })).toBeVisible()
      await retryButton(page, id).click()
      await expect(receipt(page, id)).toBeFocused()
      expect(received[1].attemptId).toBe(received[0].attemptId)
    })

    test('drugie kliknięcie i Enter w trakcie wysyłania niczego nie wysyłają', async ({ page }) => {
      let answer = () => {}
      const waiting = new Promise<void>((resolve) => { answer = resolve })
      const received = await serve(page, id, [async (sent) => { await waiting; return saved(id, sent) }])
      await fill(page, id)
      await submitButton(page, id).dblclick()
      await expect(submitButton(page, id)).toHaveAttribute('aria-disabled', 'true')
      await expect(section(page, id).locator('form')).toHaveAttribute('aria-busy', 'true')
      await expect(section(page, id).getByRole('status')).toHaveText('Wysyłanie')
      await submitButton(page, id).click({ force: true }) // bez force Playwright czeka, aż przycisk przestanie być wyłączony
      await page.keyboard.press('Enter')
      await expectAccessible(page, id)
      answer()
      await expect(receipt(page, id)).toBeFocused()
      expect(received).toHaveLength(1)
    })

    test('„invalid” wraca do pól z powodem serwera; po poprawce idzie ta sama próba', async ({ page }) => {
      const reasons = { email: 'Adres e-mail jest nieprawidłowy', person: 'Najwięcej 200 znaków, jest 201' }
      const received = await serve(page, id, [{ status: 503, json: { error: 'unavailable' } }, { status: 422, json: { error: 'invalid', fields: reasons } }])
      await fill(page, id)
      await submitButton(page, id).click()
      await retryButton(page, id).click() // odmowa przychodzi na karcie z awarią, więc karta musi się rozwinąć do pól
      const area = section(page, id), summary = area.getByRole('group', { name: 'Do poprawy: 2 pola' })
      await expect(summary).toBeFocused()
      await expect(summary).toBeInViewport()
      await expect(submitButton(page, id)).toHaveText(new RegExp(form.submit))
      await expect(area.getByRole('status')).toHaveText('')
      for (const [name, reason] of Object.entries(reasons)) await expect(errorText(page, id, name)).toHaveText(reason)
      await expect(control(page, id, 'email')).toHaveValue('biuro@example.com')
      await control(page, id, 'email').fill('sklep@example.com')
      await control(page, id, 'person').fill('Anna Przykładowa-Druga')
      await expect(area.getByRole('group', { name: 'Pola poprawione' })).toBeVisible()
      await submitButton(page, id).click()
      await expect(receipt(page, id)).toBeFocused()
      expect(received).toHaveLength(3)
      expect(new Set(received.map((sent) => sent.attemptId)).size).toBe(1)
      expect(received[2].fields).toMatchObject({ email: 'sklep@example.com', person: 'Anna Przykładowa-Druga' })
    })

    test('po „stopped” ponowienie idzie z pustą pułapką', async ({ page }) => {
      const received = await serve(page, id, [{ status: 422, json: { error: 'stopped' } }])
      await fill(page, id)
      await control(page, id, 'fax').evaluate((input) => { (input as HTMLInputElement).value = '22 500 00 00' })
      await submitButton(page, id).click()
      await retryButton(page, id).click()
      await expect(receipt(page, id)).toBeFocused()
      expect(received.map((sent) => sent.fax)).toEqual(['22 500 00 00', ''])
    })
  })

  /* ---------- potwierdzenie ---------- */
  test.describe(`${id}: potwierdzenie`, () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } })

    test('pokazuje to, co oddał serwer, i tylko jako tekst', async ({ page }) => {
      const attack = '<img src=x onerror="document.title=\'zle\'"><b>x</b>'
      await serve(page, id, [(sent) => saved(id, sent, { person: attack, message: `${attack}\ndrugi wiersz`, company: '' })])
      await fill(page, id)
      await submitButton(page, id).click()
      const changed: Record<string, string> = { 'Imię i nazwisko': attack, Wiadomość: `${attack}\ndrugi wiersz` }
      await expectReceipt(page, id, form.copy.filter(([label]) => label !== 'Nazwa firmy').map(([label, value]) => [label, changed[label] ?? value]))
      await expect(section(page, id).locator('[data-copy] :is(img, b)')).toHaveCount(0)
      expect(await page.title()).not.toBe('zle')
    })

    for (const timezoneId of ['Pacific/Auckland', 'America/New_York']) {
      test.describe(timezoneId, () => {
        test.use({ timezoneId })
        test('data i godzina czasu polskiego', async ({ page }) => {
          expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(timezoneId)
          await serve(page, id)
          await fill(page, id)
          await submitButton(page, id).click()
          await expect(section(page, id).locator('[data-time]')).toHaveText('24 grudnia 2026, 19:41')
        })
      })
    }

    test('wydruk: samo potwierdzenie z treścią, także zwiniętą', async ({ page }) => {
      await page.evaluate(() => { window.print = () => { document.documentElement.dataset.printed = 'tak'; window.dispatchEvent(new Event('beforeprint')) } })
      await serve(page, id)
      await fill(page, id)
      await submitButton(page, id).click()
      await section(page, id).getByRole('button', { name: 'Wydrukuj' }).click()
      await expect(page.locator('html[data-printed]')).toHaveCount(1)
      await page.emulateMedia({ media: 'print' })
      const area = section(page, id)
      await expect(area.locator('[data-copy]')).toBeVisible()
      await expect(area.locator('[data-number]')).toBeVisible()
      await expect(area.getByText('Zasady zgłoszeń do testów.')).toBeVisible()
      await expect(area.getByRole('button', { name: form.expand })).toBeHidden()
      for (const hidden of ['.footer', '.header__contact', '#hero', id === 'kontakt' ? '#zgloszenie' : '#kontakt']) await expect(page.locator(hidden)).toBeHidden()
      await page.evaluate(() => { window.dispatchEvent(new Event('afterprint')) })
      await expect(page.locator('[data-printing]')).toHaveCount(0)
    })
  })

  test(`${id}: wydruk potwierdzenia nie ma pustej strony`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'tylko Chromium oddaje wydruk do sprawdzenia')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await serve(page, id)
    await fill(page, id, { message: 'Proszę o kontakt w sprawie testów. '.repeat(id === 'kontakt' ? 20 : 3) }) // zgłoszenie ma piętnaście pól i z długą wiadomością naprawdę zajmuje dwie strony
    await submitButton(page, id).click()
    await expect(receipt(page, id)).toBeFocused()
    const pdf = await page.pdf({ format: 'A4', margin: { top: '10mm', right: '10mm', bottom: '10mm', left: '10mm' } })
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  })

  /* ---------- dostępność w każdym stanie ---------- */
  for (const width of [390, 1440]) {
    test.describe(`${id}: axe, ${width} px`, () => {
      test.use({ viewport: { width, height: 900 }, contextOptions: { reducedMotion: 'reduce' } })
      test('każdy stan bez niezgodności', async ({ page }) => {
        test.slow()
        const replies: Reply[] = [{ status: 503, json: {} }, { status: 429, json: {} }, { status: 422, json: { error: 'stopped' } }, 'reset', { status: 422, json: { error: 'invalid', fields: { email: 'Adres e-mail jest nieprawidłowy' } } }]
        await serve(page, id, replies)
        await test.step('pusty', () => expectAccessible(page, id))
        await submitButton(page, id).click()
        await test.step('błędy', () => expectAccessible(page, id))
        await control(page, id, 'person').fill('Anna Przykładowa')
        await test.step('jedno pole poprawione', () => expectAccessible(page, id))
        await fill(page, id)
        await page.waitForTimeout(400) // wybrane przyciski kończą przejście
        await test.step('wypełniony', () => expectAccessible(page, id))
        await submitButton(page, id).click()
        for (const text of ['503', '429', 'stopped', 'brak połączenia']) {
          await expect(retryButton(page, id)).toHaveAttribute('aria-disabled', 'false')
          await page.waitForTimeout(400)
          await test.step(text, () => expectAccessible(page, id))
          await retryButton(page, id).click()
        }
        await expect(errorText(page, id, 'email')).toHaveText('Adres e-mail jest nieprawidłowy')
        await page.waitForTimeout(400)
        await test.step('invalid', () => expectAccessible(page, id))
        await control(page, id, 'email').fill('sklep@example.com')
        await submitButton(page, id).click()
        await expect(receipt(page, id)).toBeFocused()
        await test.step('potwierdzenie', () => expectAccessible(page, id))
        await section(page, id).getByRole('button', { name: form.expand }).click()
        await test.step('rozwinięta treść', () => expectAccessible(page, id))
      })
    })
  }

  /* ---------- telefon ---------- */
  test.describe(`${id}: telefon`, () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
    test('„Dalej” prowadzi przez pola, awaria i potwierdzenie stoją pod nagłówkiem, strona nie wychodzi na boki', async ({ page, browserName }) => {
      const received = await serve(page, id, [{ status: 503, json: {} }])
      const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
      if (coarse) {
        await control(page, id, 'person').tap()
        await page.keyboard.press('Enter')
        await expect(control(page, id, id === 'zgloszenie' ? 'position' : 'email')).toBeFocused()
        expect(received).toHaveLength(0)
        await expect(errorText(page, id, 'email')).toHaveText('')
      } else expect(browserName).not.toBe('chromium') // tylko Chromium udaje tu wskaźnik dotykowy na pewno
      await fill(page, id)
      await submitButton(page, id).tap()
      const headerBottom = (await page.locator('.header').boundingBox())?.height ?? 0
      const belowHeader = async (title: Locator) => {
        await expect(title).toBeInViewport({ ratio: 1 })
        await expect.poll(async () => (await title.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(headerBottom)
      }
      await expect(retryButton(page, id)).toBeInViewport()
      await belowHeader(section(page, id).getByRole('heading', { name: form.failed }))
      await retryButton(page, id).tap()
      await expect(receipt(page, id)).toBeFocused()
      await belowHeader(receipt(page, id))
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    })
  })
}

/* ---------- tylko zgłoszenie ---------- */
test.describe('zgłoszenie: pola zależne', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  const id = 'zgloszenie'

  test('branża „Inna” pyta o nazwę, wysyła ją jako branżę i tak ją pokazuje', async ({ page }) => {
    const other = control(page, id, 'otherIndustry')
    const received = await serve(page, id, [{ status: 422, json: { error: 'invalid', fields: { industry: 'Najwięcej 100 znaków, jest 101' } } }])
    await expect(other).toBeHidden()
    await fill(page, id, { industry: 'Inna' })
    await expect(other).toBeVisible()
    await submitButton(page, id).click()
    await expect(errorText(page, id, 'otherIndustry')).toHaveText('Brak nazwy branży')
    expect(received).toHaveLength(0)
    await other.fill('Oświetlenie sceniczne')
    await submitButton(page, id).click()
    // powód serwera przy branży trafia do pola, w którym gość ją wpisał
    await expect(errorText(page, id, 'otherIndustry')).toHaveText('Najwięcej 100 znaków, jest 101')
    await expect(errorText(page, id, 'industry')).toHaveText('')
    await other.fill('Oświetlenie')
    await submitButton(page, id).click()
    await expectReceipt(page, id, FORMS[id].copy.map(([label, value]) => [label, label === 'Branża' ? 'Oświetlenie' : value]))
    expect(received[1].fields.industry).toBe('Oświetlenie')
    expect(received[1].fields).not.toHaveProperty('otherIndustry')
  })

  test('zmiana „Inna” na inną branżę chowa pole razem z błędem', async ({ page }) => {
    await fill(page, id, { industry: 'Inna' })
    await submitButton(page, id).click()
    await control(page, id, 'industry').selectOption('Moda')
    await expect(control(page, id, 'otherIndustry')).toBeHidden()
    await expect(errorText(page, id, 'otherIndustry')).toHaveText('')
    const received = await serve(page, id)
    await submitButton(page, id).click()
    await expect(receipt(page, id)).toBeFocused()
    expect(received[0].fields.industry).toBe('Moda')
  })

  test('niewidoczne znaki ze schowka nie przeszkadzają i nie idą na serwer', async ({ page }) => {
    const received = await serve(page, id)
    await fill(page, id, { taxId: '\u202d1234563218\u202c', phone: '500\u00ad000\u00ad000', email: '\u202abiuro@example.com\u202c' })
    await submitButton(page, id).click()
    await expect(receipt(page, id)).toBeFocused()
    expect(received[0].fields).toMatchObject({ taxId: '1234563218', phone: '500000000', email: 'biuro@example.com' })
  })

  test('kod pocztowy sam dostaje kreskę, a kursor zostaje na miejscu', async ({ page }) => {
    const code = control(page, id, 'postalCode')
    await code.pressSequentially('43300')
    await expect(code).toHaveValue('43-300')
    await code.evaluate((input) => { (input as HTMLInputElement).setSelectionRange(1, 1) })
    await page.keyboard.press('Delete')
    await expect(code).toHaveValue('43-00')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.type('9')
    await expect(code).toHaveValue('94-300')
  })
})

test('po odświeżeniu strony następna wiadomość jest nową próbą', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const received = await serve(page, 'kontakt')
  for (let i = 0; i < 2; i++) {
    await fill(page, 'kontakt')
    await submitButton(page, 'kontakt').click()
    await expect(receipt(page, 'kontakt')).toBeFocused()
    await page.reload()
  }
  expect(received[1].attemptId).not.toBe(received[0].attemptId)
})

test('długa wiadomość widać całą także po „wstecz” i po zmianie szerokości okna', async ({ page }) => {
  const whole = () => page.locator('#kontakt textarea').evaluate((input) => input.clientHeight >= input.scrollHeight - 1)
  const text = 'Dzień dobry, proszę o kontakt w sprawie testów. '.repeat(28)
  await page.setViewportSize({ width: 800, height: 900 })
  await expect(control(page, 'kontakt', 'message')).not.toHaveAttribute('style') // puste pole zostaje przy wysokości z arkusza
  await control(page, 'kontakt', 'message').fill(text)
  await expect.poll(whole).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(whole).toBe(true)
  await page.goto('/polityka-prywatnosci/')
  await page.goBack()
  await expect(control(page, 'kontakt', 'message')).toHaveValue(text)
  await expect.poll(whole).toBe(true)
})

/* ---------- skrypt, który nie doszedł ---------- */
test.describe('bez pliku skryptu', () => {
  for (const id of IDS) {
    test(`${id}: Enter i przycisk niczego nie wysyłają, a wpisane dane zostają`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ baseURL }), page = await context.newPage() // własna karta: zablokowany plik zgłosiłby strażnik
      const posts: string[] = []
      page.on('request', (request) => { if (request.method() !== 'GET') posts.push(request.url()) })
      await page.route('**/*.js', (route) => route.abort())
      await page.goto('/')
      await control(page, id, 'person').fill('Anna Przykładowa')
      await control(page, id, 'email').fill('biuro@example.com')
      await control(page, id, 'message').fill('Dzień dobry')
      await control(page, id, 'email').press('Enter')
      await section(page, id).locator('.submit').click()
      await page.waitForTimeout(500)
      expect(posts).toEqual([])
      await expect(page).toHaveURL('/')
      await expect(control(page, id, 'message')).toHaveValue('Dzień dobry')
      await context.close()
    })
  }
})

/* ---------- strona z samym kontaktem ---------- */
test.describe('budowanie contact', () => {
  test.describe.configure({ mode: 'serial' })
  let address = ''
  let preview: ChildProcess | undefined
  const vite = (args: string[], env: Record<string, string>) => spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), ...args], { cwd: root, env: { ...process.env, CORE_ORIGIN: 'http://127.0.0.1:9', ...env }, stdio: 'ignore' })

  test.beforeAll(async ({}, info) => {
    const env = { VITE_FORMS: 'contact', SITE_DIST: join(root, `.cache/e2e-contact-${info.project.name}`) }
    const build = vite(['build'], env)
    expect(await new Promise((resolve) => build.on('exit', resolve))).toBe(0)
    const port = await new Promise<number>((resolve) => {
      const server = createServer().listen(0, '127.0.0.1', () => { const { port: free } = server.address() as AddressInfo; server.close(() => resolve(free)) })
    })
    address = `http://127.0.0.1:${port}`
    preview = vite(['preview', '--port', String(port)], env)
    await expect.poll(() => fetch(address).then((response) => response.status, () => 0), { timeout: 20_000 }).toBe(200)
  })
  test.afterAll(() => { preview?.kill() })

  test('kontakt działa, a zapisów i ich przycisku nie ma', async ({ page }) => {
    const received = await serve(page, 'kontakt', [{ status: 503, json: {} }])
    await page.goto(address)
    await expect(page.locator('#zgloszenie')).toHaveCount(0)
    await expect(page.locator('a[href*="zgloszenie"]')).toHaveCount(0)
    await submitButton(page, 'kontakt').click()
    await expect(errorText(page, 'kontakt', 'email')).toHaveText('Brak adresu e-mail')
    await fill(page, 'kontakt')
    await submitButton(page, 'kontakt').click()
    await retryButton(page, 'kontakt').click()
    await expectReceipt(page, 'kontakt')
    expect(received).toHaveLength(2)
  })
})
