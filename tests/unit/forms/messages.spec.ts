import { afterEach, describe, expect, it } from 'vitest'
import { correctionsText, failureText, formatRetryTime, formatSentAt } from '../../../src/scripts/forms/messages'

const NOW = new Date('2026-12-24T18:41:00Z')

describe('czas polski w każdej strefie gościa', () => {
  const { TZ } = process.env
  afterEach(() => {
    if (TZ === undefined) delete process.env.TZ
    else process.env.TZ = TZ
  })
  it.each(['Europe/Warsaw', 'Pacific/Auckland', 'America/New_York'])('%s', (zone) => {
    process.env.TZ = zone
    expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone)
    expect(formatSentAt(new Date('2026-12-24T18:41:07Z'))).toBe('24\u00a0grudnia 2026, 19:41')
    expect(formatSentAt(new Date('2026-07-01T22:05:00Z'))).toBe('2\u00a0lipca 2026, 00:05')
    expect(formatRetryTime(new Date('2026-12-24T22:41:00Z'), NOW)).toBe('po\u00a023:41')
    expect(formatRetryTime(new Date('2026-12-25T06:40:00Z'), NOW)).toBe('jutro po\u00a07:40')
  })
})

describe('pora następnej wysyłki', () => {
  it('zaokrągla w górę do minuty, także przez północ', () => {
    expect(formatRetryTime(new Date('2026-12-24T18:50:01Z'), NOW)).toBe('po\u00a019:51')
    expect(formatRetryTime(new Date('2026-12-24T22:59:30Z'), NOW)).toBe('jutro po\u00a00:00')
  })
  it('pełna doba to jeszcze jutro, a później nie podaje pory', () => {
    expect(formatRetryTime(new Date(NOW.getTime() + 86_400_000), NOW)).toBe('jutro po\u00a019:41')
    expect(formatRetryTime(new Date(NOW.getTime() + 2 * 86_400_000), NOW)).toBe('')
  })
})

describe('dlaczego nie wysłano', () => {
  const beta = 'Zgłoszenia nie\u00a0udało się wysłać.', contact = 'Wiadomości nie\u00a0udało się wysłać.'
  it('zwykła awaria nie ma powodu', () => {
    expect(failureText('beta_test', { kind: 'failed' }, NOW)).toEqual({ title: beta, reason: '' })
    expect(failureText('contact', { kind: 'failed' }, NOW)).toEqual({ title: contact, reason: '' })
  })
  it('ochrona przed robotami', () => expect(failureText('contact', { kind: 'stopped' }, NOW)).toEqual({ title: contact, reason: 'Wysyłkę zatrzymała ochrona przed robotami.' }))
  it.each([
    ['z porą', new Date('2026-12-24T18:50:00Z'), 'Osiągnięto limit wysyłek. Następna będzie możliwa po\u00a019:50.'],
    ['na jutro', new Date('2026-12-25T06:40:00Z'), 'Osiągnięto limit wysyłek. Następna będzie możliwa jutro po\u00a07:40.'],
    ['bez pory', null, 'Osiągnięto limit wysyłek. Następna będzie możliwa za\u00a0minutę.'],
    ['na pojutrze', new Date('2026-12-26T18:50:00Z'), 'Osiągnięto limit wysyłek.'],
  ])('limit %s', (_, retryAt, reason) => expect(failureText('beta_test', { kind: 'limit', retryAt }, NOW)).toEqual({ title: beta, reason }))
  it('brak potwierdzenia nie mówi, że nie zapisano', () => {
    expect(failureText('beta_test', { kind: 'unconfirmed' }, NOW)).toEqual({ title: 'Nie\u00a0ma potwierdzenia, że\u00a0zgłoszenie dotarło.', reason: 'Ponowne wysłanie nie\u00a0utworzy drugiego zgłoszenia.' })
    expect(failureText('contact', { kind: 'unconfirmed' }, NOW)).toEqual({ title: 'Nie\u00a0ma potwierdzenia, że\u00a0wiadomość dotarła.', reason: 'Ponowne wysłanie nie\u00a0utworzy drugiej wiadomości.' })
  })
})

it.each([[0, 'Pola poprawione'], [1, 'Do poprawy: 1 pole'], [2, 'Do poprawy: 2 pola'], [4, 'Do poprawy: 4 pola'], [5, 'Do poprawy: 5 pól'], [12, 'Do poprawy: 12 pól'], [22, 'Do poprawy: 22 pola']])(
  'liczba pól do poprawy: %i', (count, text) => expect(correctionsText(count)).toBe(text),
)
