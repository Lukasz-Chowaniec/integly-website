import { TOPIC_FIELDS, type Topic } from './rules'

/*
  Wysyłka wiadomości i rozpoznanie odpowiedzi. Zapisano wyłącznie wtedy, gdy serwer odpowiedział 201 z numerem.
  Brak odpowiedzi i 201 z uszkodzoną treścią to osobny wynik: zapis mógł się udać, a ponowienie z tym samym attemptId niczego nie powieli.
*/

const ADDRESS = '/website/v1/messages'
const ANSWER_TIMEOUT = 20_000

export type FieldValue = string | string[]

export interface Message {
  topic: Topic
  /** Ten sam przy każdym ponowieniu. */
  attemptId: string
  documentsVersion: string
  /** Pułapka na roboty; człowiek zostawia ją pustą. */
  fax: string
  fields: Record<string, FieldValue>
}

export interface Saved {
  kind: 'saved'
  number: string
  sentAt: Date
  /** Pola tak, jak zapisał je serwer. */
  fields: Record<string, FieldValue>
}

export interface Invalid {
  kind: 'invalid'
  /** Pole i gotowe zdanie pod nim. */
  reasons: Record<string, string>
}

export type Failure =
  | { kind: 'failed' }
  | { kind: 'stopped' }
  /** retryAt puste: serwer nie podał pory. */
  | { kind: 'limit'; retryAt: Date | null }
  | { kind: 'unconfirmed' }

export type Outcome = Saved | Invalid | Failure

export interface Answer {
  status: number
  retryAfter: string | null
  body: string
}

// serwer po drodze nie doczekał się odpowiedzi, więc nie wiadomo, czy wiadomość zapisano
const UNCONFIRMED = [502, 504, 520, 521, 522, 523, 524]

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isFieldValue = (value: unknown): value is FieldValue => typeof value === 'string' || (Array.isArray(value) && value.every((item) => typeof item === 'string'))

function parse(body: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(body)
    return isRecord(value) ? value : {}
  } catch {
    return {}
  }
}

/** Retry-After podaje liczbę sekund albo datę. Pora, która już minęła, nic gościowi nie mówi, więc liczy się jak brak. */
function readRetryAfter(value: string | null, now: Date): Date | null {
  const text = value?.trim() ?? ''
  const time = /^\d+$/.test(text) ? now.getTime() + Number(text) * 1000 : Date.parse(text)
  return time > now.getTime() && !Number.isNaN(new Date(time).getTime()) ? new Date(time) : null
}

/** correctable: pola, pod którymi karta ma miejsce na powód odmowy. */
export function readAnswer({ status, retryAfter, body }: Answer, correctable: readonly string[], now: Date): Outcome {
  const answer = parse(body)
  if (status === 201) {
    const { number, sentAt, fields } = answer
    const date = new Date(typeof sentAt === 'string' ? sentAt : NaN)
    const complete = typeof number === 'string' && number.trim() !== '' && !Number.isNaN(date.getTime())
      && isRecord(fields) && Object.keys(fields).length > 0 && Object.values(fields).every(isFieldValue)
    return complete ? { kind: 'saved', number, sentAt: date, fields: fields as Record<string, FieldValue> } : { kind: 'unconfirmed' }
  }
  if (status === 422 && answer.error === 'stopped') return { kind: 'stopped' }
  if (status === 422 && answer.error === 'invalid' && isRecord(answer.fields)) {
    const reasons = Object.entries(answer.fields)
    // powodu, którego nie ma gdzie pokazać, gość by nie zobaczył, a pominięty po cichu odesłałby go do karty bez wskazania, co poprawić
    const readable = reasons.length > 0 && reasons.every(([name, reason]) => correctable.includes(name) && typeof reason === 'string' && reason.trim() !== '')
    return readable ? { kind: 'invalid', reasons: Object.fromEntries(reasons) as Record<string, string> } : { kind: 'failed' }
  }
  if (status === 429) return { kind: 'limit', retryAt: readRetryAfter(retryAfter, now) }
  return { kind: UNCONFIRMED.includes(status) ? 'unconfirmed' : 'failed' }
}

/** Dokładnie pola tematu; puste zostają puste, a serwer sam je pomija. */
export function buildMessage(message: Omit<Message, 'fields'>, valueOf: (name: string) => FieldValue): Message {
  const { topic, attemptId, documentsVersion, fax } = message
  return { topic, attemptId, documentsVersion, fax, fields: Object.fromEntries(TOPIC_FIELDS[topic].map((name) => [name, valueOf(name)])) }
}

export async function sendMessage(message: Message, correctable: readonly string[]): Promise<Outcome> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ANSWER_TIMEOUT)
  try {
    const response = await fetch(ADDRESS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(message),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    })
    // czas liczy się do końca treści, bo dopiero w niej jest numer
    const body = await response.text()
    return readAnswer({ status: response.status, retryAfter: response.headers.get('Retry-After'), body }, correctable, new Date())
  } catch {
    return { kind: 'unconfirmed' }
  } finally {
    clearTimeout(timer)
  }
}
