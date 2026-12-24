import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { clean, MESSAGE_LIMIT, reasonFor, RULES, TOPIC_FIELDS } from '../../../src/scripts/forms/rules'

/** Kopia listy z core (tests/Fixtures/GuestMessages/field-examples.json): te same przykłady sprawdza serwer. */
type Examples = Record<string, { accepted: [typed: string, saved: string][]; refused: [typed: string, reason: string][] }>
const { about, ...examples } = JSON.parse(readFileSync(join(import.meta.dirname, '../../fixtures/field-examples.json'), 'utf8')) as Examples & { about: unknown }

describe('wspólna lista przykładów strony i serwera', () => {
  it('ma opis i obejmuje każde pole z regułą', () => {
    expect(about).toBeTypeOf('string')
    expect(Object.keys(examples).sort()).toEqual(Object.keys(RULES).filter((name) => RULES[name].reason).sort())
  })
  for (const [name, { accepted, refused }] of Object.entries(examples)) {
    it.each(accepted)(`${name}: %j jest dobre`, (typed) => expect(reasonFor(name, typed, true)).toBe(''))
    if (refused.length) it.each(refused)(`${name}: %j daje „%s”`, (typed, reason) => expect(reasonFor(name, typed, true)).toBe(reason))
  }
})

describe('brak wartości', () => {
  it.each([
    ['company', 'Brak nazwy firmy'], ['taxId', 'Brak NIP'], ['street', 'Brak ulicy i numeru'], ['postalCode', 'Brak kodu'], ['city', 'Brak miejscowości'],
    ['industry', 'Nie wybrano branży'], ['otherIndustry', 'Brak nazwy branży'], ['person', 'Brak imienia i nazwiska'], ['email', 'Brak adresu e-mail'],
    ['phone', 'Brak numeru telefonu'], ['message', 'Brak treści wiadomości'],
  ])('%s: „%s”, także przy samych odstępach', (name, reason) => {
    expect(reasonFor(name, '', true)).toBe(reason)
    expect(reasonFor(name, ' \u00a0\n', true)).toBe(reason)
    expect(reasonFor(name, '', false)).toBe('')
  })
  it('listy wyboru', () => {
    expect(reasonFor('channels', [], true)).toBe('Nie wybrano kanału sprzedaży')
    expect(reasonFor('monthlyOrders', '', true)).toBe('Nie wybrano liczby zamówień')
    expect(reasonFor('channels', ['Allegro'], true)).toBe('')
  })
})

describe('niewidoczne znaki ze schowka', () => {
  it.each([
    ['phone', '\u202d500 000 000\u202c', '500 000 000'], ['phone', '500\u00ad000\u00ad000', '500000000'],
    ['taxId', '1234563218\u0085', '1234563218'], ['taxId', '\u200b1234563218', '1234563218'],
    ['email', '\u202aanna@example.com\u202c', 'anna@example.com'], ['website', ' a.pl\u200b ', 'a.pl'],
  ])('%s: %j', (name, pasted, cleaned) => {
    expect(clean(name, pasted)).toBe(cleaned)
    expect(reasonFor(name, cleaned, true)).toBe('')
  })
  it('tabulator nadal rozdziela dwa adresy', () => {
    expect(clean('website', 'a.pl\tb.pl')).toBe('a.pl\tb.pl')
    expect(reasonFor('email', clean('email', 'a@b.pl\tc@d.pl'), true)).toBe('Adres e-mail jest nieprawidłowy')
  })
  it('w zwykłym tekście zostają, bo łączą emoji', () => expect(clean('message', ' 👩‍💻 ')).toBe('👩‍💻'))
})

describe('długość wiadomości', () => {
  it('przyjmuje 2 000 znaków bez odstępów na brzegach, odmawia przy 2 001', () => {
    expect(reasonFor('message', ` ${'a'.repeat(MESSAGE_LIMIT)}\n`, false)).toBe('')
    expect(reasonFor('message', 'a'.repeat(MESSAGE_LIMIT + 1), false)).toBe('Najwięcej 2\u00a0000 znaków, jest 2\u00a0001')
  })
  it('liczy tak jak serwer: znak spoza podstawowego zakresu to dwa', () => {
    expect(reasonFor('message', '😀'.repeat(MESSAGE_LIMIT / 2), false)).toBe('')
    expect(reasonFor('message', `${'😀'.repeat(MESSAGE_LIMIT / 2)}a`, false)).toContain('jest 2\u00a0001')
  })
})

it('pola tematów są takie jak w kontrakcie', () => {
  expect(TOPIC_FIELDS).toEqual({
    beta_test: ['company', 'taxId', 'street', 'postalCode', 'city', 'industry', 'website', 'channels', 'monthlyOrders', 'software', 'person', 'position', 'email', 'phone', 'message'],
    contact: ['person', 'email', 'company', 'message'],
  })
})
