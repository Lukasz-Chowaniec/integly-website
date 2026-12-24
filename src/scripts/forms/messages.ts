import type { Failure } from './client'
import { HAS_BETA, type Topic } from './rules'

// Zdania dla gościa, które powstają w skrypcie. Powody przy polach są w rules.ts, a reszta tekstów w HTML.

const inPoland = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', ...options })

const partsOf = (date: Date, options: Intl.DateTimeFormatOptions) => Object.fromEntries(inPoland(options).formatToParts(date).map((part) => [part.type, part.value]))

/** Data i godzina zapisu czasu polskiego, niezależnie od ustawień komputera: „24 grudnia 2026, 19:41”. */
export function formatSentAt(date: Date): string {
  const parts = partsOf(date, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return `${parts.day}\u00a0${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}`
}

const MINUTE = 60_000, DAY = 86_400_000

/** Pora następnej wysyłki po limicie, czasu polskiego: „po 19:40” albo „jutro po 7:40”. Pusty tekst, gdy to później niż jutro. */
export function formatRetryTime(date: Date, now: Date): string {
  const time = new Date(Math.ceil(date.getTime() / MINUTE) * MINUTE) // w górę, bo o 19:40:10 „po 19:40” byłoby jeszcze za wcześnie
  const day = inPoland({ dateStyle: 'short' })
  const isToday = day.format(time) === day.format(now)
  if (!isToday && time.getTime() - now.getTime() > DAY + MINUTE) return ''
  const { hour, minute } = partsOf(time, { hour: 'numeric', minute: '2-digit' })
  return `${isToday ? '' : 'jutro '}po\u00a0${Number(hour)}:${minute}` // Firefox pisze „07:40” także przy samym „numeric”
}

/** „Do poprawy: 3 pola”. */
export function correctionsText(count: number): string {
  if (!count) return 'Pola poprawione'
  const ones = count % 10, tens = count % 100
  return `Do poprawy: ${count} ${count === 1 ? 'pole' : ones > 1 && ones < 5 && (tens < 12 || tens > 14) ? 'pola' : 'pól'}`
}

/** title: nie zapisano; unconfirmed: nie wiadomo, czy zapisano. */
const FAILURES: Record<Topic, { title: string; unconfirmed: { title: string; reason: string } }> = {
  beta_test: HAS_BETA
    ? {
        title: 'Zgłoszenia nie\u00a0udało się wysłać.',
        unconfirmed: { title: 'Nie\u00a0ma potwierdzenia, że\u00a0zgłoszenie dotarło.', reason: 'Ponowne wysłanie nie\u00a0utworzy drugiego zgłoszenia.' },
      }
    : { title: '', unconfirmed: { title: '', reason: '' } },
  contact: {
    title: 'Wiadomości nie\u00a0udało się wysłać.',
    unconfirmed: { title: 'Nie\u00a0ma potwierdzenia, że\u00a0wiadomość dotarła.', reason: 'Ponowne wysłanie nie\u00a0utworzy drugiej wiadomości.' },
  },
}

function limitReason(retryAt: Date | null, now: Date): string {
  // limit bez podanej pory pochodzi z serwera przed Integly, a on liczy minuty
  const time = retryAt ? formatRetryTime(retryAt, now) : 'za\u00a0minutę'
  return `Osiągnięto limit wysyłek.${time && ` Następna będzie możliwa ${time}.`}`
}

/** Dlaczego nie wysłano: nagłówek i zdanie z powodem, puste przy zwykłej awarii. */
export function failureText(topic: Topic, failure: Failure, now: Date): { title: string; reason: string } {
  const { title, unconfirmed } = FAILURES[topic]
  switch (failure.kind) {
    case 'unconfirmed': return unconfirmed
    case 'limit': return { title, reason: limitReason(failure.retryAt, now) }
    case 'stopped': return { title, reason: 'Wysyłkę zatrzymała ochrona przed robotami.' }
    case 'failed': return { title, reason: '' }
  }
}
