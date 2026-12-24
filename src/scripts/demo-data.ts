/*
  Dane przykładowe strony. Wszystko jest wymyślone: firmy, kwoty i numery.
  Każda liczba na stronie powstaje z jednej listy zamówień, więc sumy kanałów zawsze równają się całości.
  Sceny otwarcia dopisują zamówienia do tej samej listy; restart() przywraca stan początkowy na początku każdego obiegu.
  Kolejność losowań jest częścią danych: jej zmiana zmienia wszystkie liczby.
  Z modułu korzysta też budowanie (build/first-orders.ts), więc nie może on zależeć od przeglądarki.
*/

export type ChannelId = 'allegro' | 'shoper' | 'shopleo'

export interface Channel {
  id: ChannelId
  name: string
  /** udział w liczbie zamówień, od 0 do 1 */
  share: number
  /** średnia wartość zamówienia w złotych */
  averageAmount: number
  /** kanał nie jest jeszcze dostępny dla każdego */
  inTests?: boolean
}

export interface Order {
  hour: number
  minute: number
  channel: ChannelId
  /** kwota w groszach */
  amount: number
  company: string
  number: number
}

export interface Summary {
  orders: number
  /** suma w groszach */
  amount: number
}

const NBSP = '\u00a0'

// kanały, z których Integly odbiera zamówienia; InPost Von Halsky dojdzie tu, gdy odbiór zamówień będzie działał
export const CHANNELS: readonly Channel[] = [
  { id: 'allegro', name: 'Allegro', share: 0.46, averageAmount: 236 },
  { id: 'shoper', name: 'Shoper', share: 0.36, averageAmount: 342 },
  { id: 'shopleo', name: 'Shopleo', share: 0.18, averageAmount: 398, inTests: true },
]

// kupujący z listy zamówień: rodzaj działalności i rzadkie polskie słowo z tej branży; firm o tych nazwach nie znaleziono
export const COMPANIES: readonly string[] = [
  'Pracownia Kroksztyn', 'Hotel Kosaciec', 'Kancelaria Kodycyl', 'Drukarnia Justunek',
  'Cukiernia Grylaż', 'Przychodnia Rutewka', 'Szkoła Przydawka', `Stolarnia${NBSP}Wczep`,
  'Laboratorium Biureta', 'Kwiaciarnia Żardiniera', 'Spedycja Konosament', 'Dachy Namurnica',
  'Wydawnictwo Paginacja', 'Przedszkole Bodziszek', 'Agencja Sztankiet', 'Imiesłów Tłumaczenia',
]

/** Godzina na zegarze strony; nextOrder() przesuwa minuty, restart() je przywraca. */
export const NOW = { hour: 19, minute: 42 }

// rytm doby sklepu internetowego: cisza w nocy, szczyt przed południem i wieczorem
const RHYTHM = [0.9, 0.5, 0.3, 0.2, 0.2, 0.4, 1.1, 2.6, 4.6, 6.4, 7.2, 7.0, 6.2, 5.9, 5.2, 5.4, 5.3, 5.7, 6.2, 7.0, 7.6, 7.1, 5.0, 2.9]
const ORDERS_PER_DAY = 1380
const FIRST_NUMBER = 183264

/** Powtarzalny generator: ta sama strona przy każdym otwarciu. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), state | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Liczba o rozkładzie normalnym. */
function normal(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(6.283185307 * random())
}

function orderAmount(random: () => number, channel: Channel): number {
  const spread = 0.72
  const zloty = Math.min(6400, Math.max(19, channel.averageAmount * Math.exp(spread * normal(random) - (spread * spread) / 2)))
  const ending = random()
  const grosze = ending < 0.6 ? 90 : ending < 0.76 ? 0 : ending < 0.86 ? 50 : Math.floor(random() * 100)
  return Math.floor(zloty) * 100 + grosze
}

function randomChannel(random: () => number): Channel {
  let left = random()
  let i = 0
  while (i < CHANNELS.length - 1 && (left -= CHANNELS[i].share) > 0) i++
  return CHANNELS[i]
}

/* ---------- dzisiaj: każde zamówienie osobno ---------- */

// osiem ostatnich zamówień jest ułożonych ręcznie, bo widać je na liście; wchodzą do sum jak każde inne
const LATEST: readonly [minute: number, channel: ChannelId, amount: number, company: number][] = [
  [33, 'shopleo', 486000, 7], [34, 'allegro', 9690, 6], [36, 'allegro', 174900, 5], [37, 'shoper', 31840, 4],
  [38, 'shopleo', 210600, 3], [40, 'allegro', 64290, 2], [41, 'shoper', 341850, 1], [41, 'allegro', 128400, 0],
]

/** Średnia liczba zamówień z 7 dni w każdej godzinie doby. */
export const averages: number[] = []

function ordersOfToday(): Order[] {
  const random = createRandom(20261224)
  const total = RHYTHM.reduce((a, b) => a + b, 0)
  const drawn: (Omit<Order, 'company' | 'number'> & { company?: string })[] = []
  for (let hour = 0; hour < 24; hour++) {
    const typical = (ORDERS_PER_DAY * RHYTHM[hour]) / total
    averages.push(Math.round(typical * (0.9 + 0.12 * random())))
    if (hour > NOW.hour) continue
    const count = Math.round(typical * (0.95 + 0.12 * random()))
    const elapsed = hour === NOW.hour ? NOW.minute / 60 : 1
    const seconds: number[] = []
    for (let i = 0; i < Math.round(count * elapsed); i++) seconds.push(Math.floor(random() * 3600 * elapsed))
    seconds.sort((a, b) => a - b)
    for (const second of seconds) {
      const channel = randomChannel(random)
      drawn.push({ hour, minute: Math.floor(second / 60), channel: channel.id, amount: orderAmount(random, channel) })
    }
  }
  const latest = LATEST.map(([minute, channel, amount, company]) => ({ hour: NOW.hour, minute, channel, amount, company: COMPANIES[company] }))
  return [...drawn.filter((order) => order.hour < NOW.hour || order.minute < 33), ...latest]
    .map((order, i) => ({ ...order, company: order.company ?? COMPANIES[(i * 7) % COMPANIES.length], number: FIRST_NUMBER + i }))
}

/** Dzisiejsze zamówienia od najstarszego. Sceny dopisują na końcu przez nextOrder(). */
export const today: Order[] = ordersOfToday()

/* ---------- kolejne zamówienia do animacji: nieskończone i powtarzalne ---------- */

const INITIAL_COUNT = today.length
const INITIAL_MINUTE = NOW.minute
let random: () => number
let added: number
let seconds: number

/** Przywraca listę i zegar do stanu z otwarcia strony. */
export function restart(): void {
  today.length = INITIAL_COUNT
  NOW.minute = INITIAL_MINUTE
  random = createRandom(77)
  added = 0
  seconds = 20
}
restart()

/** Dopisuje kolejne zamówienie i przesuwa zegar, średnio o 34 s na zamówienie, jak w danych. */
export function nextOrder(): Order {
  seconds += 14 + Math.floor(random() * 41)
  NOW.minute = Math.min(59, INITIAL_MINUTE + Math.floor(seconds / 60))
  const channel = randomChannel(random)
  const order: Order = {
    hour: NOW.hour,
    minute: NOW.minute,
    channel: channel.id,
    amount: Math.max(6900, Math.round((orderAmount(random, channel) * 1.7) / 10) * 10),
    company: COMPANIES[(8 + added * 5) % COMPANIES.length],
    number: FIRST_NUMBER + today.length,
  }
  added++
  today.push(order)
  return order
}

/* ---------- odczyt i zapis liczb ---------- */

export function summarize(orders: readonly Order[]): Summary {
  return { orders: orders.length, amount: orders.reduce((sum, order) => sum + order.amount, 0) }
}

function channelById(id: ChannelId): Channel {
  return CHANNELS.find((channel) => channel.id === id)!
}

export function channelName(id: ChannelId): string {
  return channelById(id).name
}

export function isInTests(id: ChannelId): boolean {
  return Boolean(channelById(id).inTests)
}

/** Kanał, który nie jest jeszcze dostępny dla każdego, ma przy nazwie dopisek: „Shopleo, w testach”. */
export function channelLabel(id: ChannelId): string {
  return channelName(id) + (isInTests(id) ? `, w${NBSP}testach` : '')
}

/** Forma rzeczownika po liczbie: plural(1053, 'zamówienie', 'zamówienia', 'zamówień') → „zamówienia” */
export function plural(n: number, one: string, few: string, many: string): string {
  const unit = n % 10
  const tens = n % 100
  return n === 1 ? one : unit >= 2 && unit <= 4 && (tens < 12 || tens > 14) ? few : many
}

export function ordersWord(n: number): string {
  return plural(n, 'zamówienie', 'zamówienia', 'zamówień')
}

/** 1053 → „1 053” z twardą spacją */
export function formatNumber(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)
}

/** 128400 → „1 284,00 zł”; bez groszy: „1 284 zł” */
export function formatAmount(amount: number, withoutGrosze = false): string {
  if (withoutGrosze) return `${formatNumber(Math.round(amount / 100))}${NBSP}zł`
  return `${formatNumber(Math.floor(amount / 100))},${String(amount % 100).padStart(2, '0')}${NBSP}zł`
}

/** Godzina zamówienia: „09:05” */
export function formatTime(order: Pick<Order, 'hour' | 'minute'>): string {
  return `${String(order.hour).padStart(2, '0')}:${String(order.minute).padStart(2, '0')}`
}
