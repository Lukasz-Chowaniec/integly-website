import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildMessage, readAnswer, sendMessage, type Answer, type Message, type Outcome } from '../../../src/scripts/forms/client'

const NOW = new Date('2026-12-24T18:41:00Z')
const CORRECTABLE = ['company', 'taxId', 'industry', 'email']
const HTML = '<!DOCTYPE html><html lang="pl"><body><h1>Błąd</h1></body></html>'
const SAVED = { number: 'T-4K7P2', sentAt: '2026-12-24T18:41:07Z', fields: { company: 'Półcień Oświetlenie', channels: ['Allegro'] } }

const read = (status: number, body: unknown = '', retryAfter: string | null = null): Outcome =>
  readAnswer({ status, retryAfter, body: typeof body === 'string' ? body : JSON.stringify(body) } satisfies Answer, CORRECTABLE, NOW)

describe('rozpoznanie odpowiedzi: zapisano', () => {
  it('201 z numerem, chwilą i polami', () => {
    expect(read(201, SAVED)).toEqual({ kind: 'saved', number: 'T-4K7P2', sentAt: new Date('2026-12-24T18:41:07Z'), fields: SAVED.fields })
  })
})

describe('rozpoznanie odpowiedzi: 201 z uszkodzoną treścią', () => {
  // serwer mógł już zapisać, więc strona nie mówi ani „wysłano”, ani „nie udało się”
  const cases: [string, unknown][] = [
    ['201 bez numeru', { ...SAVED, number: undefined }],
    ['201 z pustym numerem', { ...SAVED, number: ' ' }],
    ['201 z numerem, który nie jest tekstem', { ...SAVED, number: 5 }],
    ['201 bez chwili zapisania', { ...SAVED, sentAt: undefined }],
    ['201 z chwilą, której nie da się odczytać', { ...SAVED, sentAt: 'wczoraj' }],
    ['201 bez pól', { ...SAVED, fields: undefined }],
    ['201 z pustą listą pól', { ...SAVED, fields: {} }],
    ['201 z polem, które nie jest tekstem', { ...SAVED, fields: { company: 7 } }],
    ['201 ucięte w połowie', JSON.stringify(SAVED).slice(0, 60)],
    ['201 z HTML', HTML],
    ['201 z pustą treścią', ''],
  ]
  it.each(cases)('%s: brak potwierdzenia', (_, body) => expect(read(201, body)).toEqual({ kind: 'unconfirmed' }))
})

describe('rozpoznanie odpowiedzi: zwykła awaria', () => {
  const cases: [string, number, unknown][] = [
    ['200, nawet z numerem', 200, SAVED],
    ['204', 204, ''],
    ['403', 403, { error: 'origin_refused' }],
    ['404 z HTML', 404, HTML],
    ['413', 413, { error: 'too_large' }],
    ['415', 415, { error: 'json_required' }],
    ['422 bez kodu', 422, {}],
    ['422 z HTML', 422, HTML],
    ['422 z pustą treścią', 422, ''],
    ['422 z innym kodem', 422, { error: 'other', fields: { email: 'Brak adresu e-mail' } }],
    ['500', 500, HTML],
    ['503', 503, { error: 'unavailable' }],
    ['null zamiast obiektu', 422, 'null'],
    ['lista zamiast obiektu', 422, '[]'],
  ]
  it.each(cases)('%s', (_, status, body) => expect(read(status, body)).toEqual({ kind: 'failed' }))
})

describe('rozpoznanie odpowiedzi: 422', () => {
  it('invalid ze znanymi polami oddaje powody', () => {
    const fields = { email: 'Adres e-mail jest nieprawidłowy', taxId: 'NIP ma 10 cyfr' }
    expect(read(422, { error: 'invalid', fields })).toEqual({ kind: 'invalid', reasons: fields })
  })
  it.each([
    ['nieznanym polem', { address: 'Nieznane pole' }],
    ['znanym i nieznanym polem', { email: 'Adres e-mail jest nieprawidłowy', address: 'Nieznane pole' }],
    ['polem bez miejsca na powód', { software: 'Nieprawidłowa wartość' }],
    ['polem spoza karty', { attemptId: 'Nieprawidłowa wartość' }],
    ['nazwą, którą ma każdy obiekt', { constructor: 'Nieznane pole' }],
    ['powodem, który nie jest tekstem', { email: 5 }],
    ['pustym powodem', { email: '' }],
    ['pustą listą pól', {}],
  ])('invalid z %s to awaria, żaden powód nie znika po cichu', (_, fields) => expect(read(422, { error: 'invalid', fields })).toEqual({ kind: 'failed' }))
  it('invalid bez pól to awaria', () => {
    expect(read(422, { error: 'invalid' })).toEqual({ kind: 'failed' })
    expect(read(422, { error: 'invalid', fields: ['email'] })).toEqual({ kind: 'failed' })
  })
  it('stopped to ochrona przed robotami', () => expect(read(422, { error: 'stopped' })).toEqual({ kind: 'stopped' }))
})

describe('rozpoznanie odpowiedzi: 429', () => {
  const limit = (retryAfter: string | null, body: unknown = { error: 'too_many' }) => read(429, body, retryAfter)
  it('Retry-After w sekundach', () => expect(limit('18000')).toEqual({ kind: 'limit', retryAt: new Date('2026-12-24T23:41:00Z') }))
  it('limit dobowy do jutra', () => expect(limit('43200', { error: 'daily_limit' })).toEqual({ kind: 'limit', retryAt: new Date('2026-12-25T06:41:00Z') }))
  it('Retry-After z datą', () => expect(limit('Thu, 24 Dec 2026 19:10:00 GMT')).toEqual({ kind: 'limit', retryAt: new Date('2026-12-24T19:10:00Z') }))
  it.each([['brak nagłówka', null], ['zero', '0'], ['pusty', ''], ['data z przeszłości', 'Thu, 24 Dec 2026 10:00:00 GMT'], ['nie do odczytania', 'za chwilę'], ['liczba ponad miarę', '9'.repeat(30)]])(
    '%s: bez podanej pory', (_, retryAfter) => expect(limit(retryAfter)).toEqual({ kind: 'limit', retryAt: null }),
  )
  it('strona HTML z serwera przed Integly', () => expect(limit(null, HTML)).toEqual({ kind: 'limit', retryAt: null }))
})

it.each([502, 504, 520, 521, 522, 523, 524])('%i: brak potwierdzenia', (status) => expect(read(status, HTML)).toEqual({ kind: 'unconfirmed' }))

describe('wysyłana treść', () => {
  const typed: Record<string, string | string[]> = { person: 'Anna Przykładowa', email: 'biuro@example.com', company: '', message: 'Dzień dobry', phone: 'nie z tego formularza' }
  const base = { topic: 'contact', attemptId: '3f0c9f8e-6b1d-4a57-9d0e-2f6d3c1a7b42', documentsVersion: '1', fax: '' } as const
  it('ma dokładnie pola kontraktu i nic więcej', () => {
    const message = buildMessage({ ...base, extra: 'x' } as typeof base, (name) => typed[name])
    expect(message).toEqual({ ...base, fields: { person: 'Anna Przykładowa', email: 'biuro@example.com', company: '', message: 'Dzień dobry' } })
  })
  it('w zgłoszeniu ma piętnaście pól, a pola „Jaka?” wśród nich nie ma', () => {
    const { fields } = buildMessage({ ...base, topic: 'beta_test' }, (name) => (name === 'channels' ? ['Allegro'] : name))
    expect(Object.keys(fields)).toEqual(['company', 'taxId', 'street', 'postalCode', 'city', 'industry', 'website', 'channels', 'monthlyOrders', 'software', 'person', 'position', 'email', 'phone', 'message'])
  })
})

describe('wysyłka', () => {
  const message: Message = { topic: 'contact', attemptId: '3f0c9f8e-6b1d-4a57-9d0e-2f6d3c1a7b42', documentsVersion: '1', fax: '', fields: { person: 'Anna' } }
  const fetchMock = vi.fn<typeof fetch>()
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW })
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })
  /** Serwer, który nie odpowiada, dopóki strona nie przerwie zapytania. */
  const untilAborted = (signal: AbortSignal | null | undefined) => new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(new DOMException('przerwane', 'AbortError'))))

  it('idzie bez ciasteczek i bez adresu strony, z samą treścią w JSON', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(SAVED), { status: 201 }))
    expect((await sendMessage(message, [])).kind).toBe('saved')
    const [address, init] = fetchMock.mock.calls[0]
    expect(address).toBe('/website/v1/messages')
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json' } })
    // z mode „same-origin” przeglądarka wysłałaby przy no-referrer „Origin: null”, a serwer takie zapytanie odrzuca
    expect(init).not.toHaveProperty('mode')
    expect(JSON.parse(String(init?.body))).toEqual(message)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('czyta Retry-After z nagłówka', async () => {
    fetchMock.mockResolvedValue(new Response('{"error":"too_many"}', { status: 429, headers: { 'Retry-After': '60' } }))
    expect(await sendMessage(message, [])).toEqual({ kind: 'limit', retryAt: new Date('2026-12-24T18:42:00Z') })
  })
  it('zerwane połączenie: brak potwierdzenia', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await sendMessage(message, [])).toEqual({ kind: 'unconfirmed' })
  })
  it('brak odpowiedzi: czeka 20 sekund, potem brak potwierdzenia', async () => {
    fetchMock.mockImplementation((_, init) => untilAborted(init?.signal))
    let outcome: Outcome | undefined
    void sendMessage(message, []).then((result) => { outcome = result })
    await vi.advanceTimersByTimeAsync(19_999)
    expect(outcome).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(outcome).toEqual({ kind: 'unconfirmed' })
  })
  it('treść, która utknęła po nagłówkach, też liczy się do 20 sekund', async () => {
    fetchMock.mockImplementation((_, init) => Promise.resolve({ status: 201, headers: new Headers(), text: () => untilAborted(init?.signal) } as unknown as Response))
    const sending = sendMessage(message, [])
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await sending).toEqual({ kind: 'unconfirmed' })
  })
})
