/*
  Pola obu formularzy i ich sprawdzanie. Te same reguły i te same powody ma serwer, który przyjmuje wiadomości;
  zgodności pilnuje wspólna lista przykładów tests/fixtures/field-examples.json.
*/

import { formatNumber } from '../polish'

export type Topic = 'beta_test' | 'contact'

/** Bez zapisów do testów ich pola, reguły i zdania nie trafiają do skryptów strony. */
export const HAS_BETA = import.meta.env.VITE_FORMS === 'all'

/** Pola wysyłane na serwer, w kolejności karty. Nazwę wpisaną przy branży „Inna” serwer dostaje w polu industry. */
export const TOPIC_FIELDS: Record<Topic, readonly string[]> = {
  beta_test: HAS_BETA
    ? ['company', 'taxId', 'street', 'postalCode', 'city', 'industry', 'website', 'channels', 'monthlyOrders', 'software', 'person', 'position', 'email', 'phone', 'message']
    : [],
  contact: ['person', 'email', 'company', 'message'],
}

export const MESSAGE_LIMIT = 2000

interface Rule {
  missing: string
  /** Powód odmowy wpisanej wartości albo pusty tekst; dostaje wartość bez odstępów na brzegach. */
  reason?: (value: string) => string
}

const TAX_ID_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7]

const BETA_RULES: Record<string, Rule> = {
  company: { missing: 'Brak nazwy firmy' },
  taxId: {
    missing: 'Brak NIP',
    reason(value) {
      const digits = value.replace(/^PL/i, '').replace(/[\s-]/g, '')
      if (!/^\d{10}$/.test(digits)) return 'NIP ma 10 cyfr'
      const sum = TAX_ID_WEIGHTS.reduce((s, weight, i) => s + weight * Number(digits[i]), 0)
      if (sum % 11 !== Number(digits[9])) return 'NIP zawiera pomyłkę'
      return /^(\d)\1+$/.test(digits) ? 'NIP zawiera pomyłkę' : '' // dziesięć takich samych cyfr ma poprawną sumę kontrolną
    },
  },
  street: { missing: 'Brak ulicy i numeru' },
  postalCode: { missing: 'Brak kodu', reason: (value) => (/^\d{2}-\d{3}$/.test(value) ? '' : 'Kod ma 5 cyfr') },
  city: { missing: 'Brak miejscowości' },
  industry: { missing: 'Nie wybrano branży' },
  otherIndustry: { missing: 'Brak nazwy branży' },
  website: {
    missing: '',
    reason(value) {
      const valid = value.split(/[\s,;]+/).filter(Boolean).every((address) => /^(https?:\/\/)?[^\s/.:]+(\.[^\s/.:]+)+(:\d{1,5})?(\/\S*)?$/i.test(address))
      return valid ? '' : 'Adres strony jest nieprawidłowy'
    },
  },
  channels: { missing: 'Nie wybrano kanału sprzedaży' },
  monthlyOrders: { missing: 'Nie wybrano liczby zamówień' },
  phone: {
    missing: 'Brak numeru telefonu',
    reason(value) {
      const digits = value.replace(/[\s()-]/g, '').replace(/^(\+|00)?48(?=\d{9}$)/, '')
      if (/^(\d{9}|(\+|00)\d{8,15})$/.test(digits)) return ''
      return /^(\+|00)/.test(digits) ? 'Numer telefonu jest nieprawidłowy' : 'Numer telefonu ma 9 cyfr'
    },
  },
}

export const RULES: Record<string, Rule> = {
  ...(HAS_BETA ? BETA_RULES : {}),
  person: { missing: 'Brak imienia i nazwiska' },
  email: { missing: 'Brak adresu e-mail', reason: (value) => (/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value) ? '' : 'Adres e-mail jest nieprawidłowy') },
  message: {
    missing: 'Brak treści wiadomości',
    reason: (value) => (value.length > MESSAGE_LIMIT ? `Najwięcej ${formatNumber(MESSAGE_LIMIT)} znaków, jest ${formatNumber(value.length)}` : ''),
  },
}

const ONE_LINE = ['taxId', 'phone', 'email', 'website']

/**
 * Wartość bez odstępów na brzegach, a w numerach i adresach także bez niewidocznych znaków, które przychodzą ze schowka, np. znaków kierunku pisma:
 * gość ich nie widzi, więc nie zrozumiałby odmowy. Tabulator i podział wiersza zostają, bo rozdzielają dwa adresy.
 */
export function clean(name: string, value: string): string {
  return (ONE_LINE.includes(name) ? value.replace(/(?![\t\n\r])[\p{Cc}\p{Cf}]/gu, '') : value).trim()
}

/** Zdanie pod polem albo pusty tekst, gdy wartość jest dobra. */
export function reasonFor(name: string, value: string | readonly string[], required: boolean): string {
  const rule = RULES[name]
  const given = typeof value === 'string' ? value.trim() : value
  if (!given.length) return required ? rule.missing : ''
  return typeof given === 'string' ? (rule.reason?.(given) ?? '') : ''
}
