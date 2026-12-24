import { setAnimatedNumber } from '../animated-number'
import { averages, channelLabel, channelName, CHANNELS, formatAmount, formatTime, isInTests, nextOrder, NOW, ordersWord, summarize, today, type ChannelId, type Order } from '../demo-data'
import { createElement } from '../create-element'
import { EASING } from '../motion'
import { formatNumber } from '../polish'
import type { Scene, Stage } from './scene'

const DURATION = 700
const ROWS = 8
const NOW_HOUR = NOW.hour

interface ChannelState {
  id: ChannelId
  orders: number
  /** suma w groszach */
  amount: number
  /** 1, gdy kwota kanału zaokrągla się w górę */
  roundedUp: 0 | 1
}

interface State {
  orders: number
  amount: number
  hours: number[]
  channels: ChannelState[]
  /** kanał ostatniego zamówienia */
  last: ChannelId | null
}

/** Odtwarzanie dnia przy wejściu sceny. */
interface Entrance {
  index: number
  elapsed: number
  time: number
  orders: Order[]
}

/**
 * Scena 3: ekran sprzedaży ze stykających się pól.
 * Wszystkie pola liczą się z jednej listy zamówień, więc kwota, liczba, słupek godziny i kanały zgadzają się także w trakcie ruchu.
 *   wejście: dzień odtwarza się od północy do teraz, zamówienie po zamówieniu,
 *   potem:   co ok. 2,6 s przychodzi nowe zamówienie i jednym ruchem zmienia cały ekran.
 */
export function createDashboard(scene: HTMLElement, stage: Stage): Scene {
  const find = (name: string) => scene.querySelector<HTMLElement>(`[data-${name}]`)!

  /* ---------- stan ---------- */
  let state = emptyState()
  let entrance: Entrance | null = null
  let playing = false
  let timer = 0
  let frame = 0
  let seed = 7

  function emptyState(): State {
    return { orders: 0, amount: 0, hours: new Array<number>(24).fill(0), channels: CHANNELS.map(({ id }) => ({ id, orders: 0, amount: 0, roundedUp: 0 })), last: null }
  }
  function add(order: Order): void {
    const channel = state.channels.find(({ id }) => id === order.channel)!
    state.orders++
    state.amount += order.amount
    state.hours[order.hour]++
    channel.orders++
    channel.amount += order.amount
    state.last = order.channel
  }
  /**
   * Kwoty kanałów w pełnych złotych muszą dać dokładnie dużą kwotę. W górę zaokrąglają się kanały o największej reszcie,
   * a przy nowym zamówieniu różnicę bierze tylko jego kanał, żeby pozostałe liczby nie drgały.
   */
  function roundShares(steady: boolean): void {
    let missing = Math.round(state.amount / 100) - state.channels.reduce((sum, channel) => sum + Math.floor(channel.amount / 100), 0)
    const rank = (channel: ChannelState) => (!steady ? 0 : channel.id === state.last ? 1 : channel.roundedUp ? 0 : 2)
    state.channels.slice().sort((a, b) => rank(a) - rank(b) || (b.amount % 100) - (a.amount % 100)).forEach((channel) => {
      channel.roundedUp = missing > 0 ? 1 : 0
      missing--
    })
  }

  /* ---------- pola ---------- */
  const total = find('total')
  const placeholder = find('placeholder')
  const count = find('count')
  const bars = find('bars')
  const shares = find('shares')
  const list = find('rows')
  const latest = find('latest')
  let fullTotal = ''
  let scale = 1
  const hours = averages.map((average, hour) => {
    const item = createElement('i', hour === NOW_HOUR ? 'is-now' : '')
    const bar = createElement('b')
    item.append(createElement('u'), bar)
    bars.append(item)
    return { item, bar, average }
  })
  const now = hours[NOW_HOUR]
  const falling = createElement('s')
  now.item.append(falling)
  const channels = CHANNELS.map((channel) => {
    const item = createElement('li', 'dashboard__share')
    const name = createElement('span', 'name', channel.name)
    const orders = createElement('span', 'count')
    const value = createElement('span', 'value')
    const number = createElement('span')
    const word = createElement('span', 'reader-only')
    if (channel.inTests) name.append(' ', createElement('small', '', 'w testach'))
    orders.append(number, word)
    item.append(name, ' ', orders, ' ', value)
    shares.append(item)
    return { item, number, value, word, id: channel.id }
  })

  function render(motion: boolean): void {
    roundShares(motion)
    setAnimatedNumber(total, formatNumber(Math.round(state.amount / 100)), motion)
    placeholder.textContent = fullTotal.slice(0, Math.max(0, fullTotal.length - total.dataset.shown!.length))
    setAnimatedNumber(count, formatNumber(state.orders), motion)
    scale = Math.max(scale, state.hours[NOW_HOUR])
    hours.forEach(({ item, average }, hour) => {
      item.style.setProperty('--bar', String((state.hours[hour] / scale) * 100))
      item.style.setProperty('--average', String((average / scale) * 100))
    })
    channels.forEach(({ item, number, value, word, id }, i) => {
      const channel = state.channels[i]
      setAnimatedNumber(number, formatNumber(channel.orders), motion)
      word.textContent = ` ${ordersWord(channel.orders)},`
      setAnimatedNumber(value, `${formatNumber(Math.floor(channel.amount / 100) + channel.roundedUp)}\u00a0zł`, motion)
      item.style.setProperty('--share', String(state.amount ? (channel.amount / state.amount) * 100 : 0))
      item.classList.toggle('is-now', !entrance && id === state.last)
    })
  }
  function describeChart(): void {
    const busiest = state.hours.indexOf(Math.max(...state.hours.slice(0, NOW_HOUR)))
    bars.setAttribute('aria-label', `Zamówienia dzisiaj według godzin: najwięcej o ${formatTime({ hour: busiest, minute: 0 })} (${state.hours[busiest]}), od ${formatTime({ hour: NOW_HOUR, minute: 0 })} do teraz ${state.hours[NOW_HOUR]}, średnio o tej godzinie ${averages[NOW_HOUR]}.`)
  }

  function rowElement(order: Order, tag: 'li' | 'div'): HTMLElement {
    const row = createElement(tag, 'dashboard__row')
    const name = channelName(order.channel)
    const channel = createElement('span', 'channel', name)
    if (isInTests(order.channel)) channel.append(createElement('small', '', channelLabel(order.channel).slice(name.length))) // na komputerze dopisek stoi obok, w polu kanałów
    row.append(createElement('span', 'time', formatTime(order)), ' ', createElement('span', 'company', order.company), ' ', channel, ' ', createElement('span', 'value', formatAmount(order.amount)))
    return row
  }
  /** Po zsunięciu zostaje osiem wierszy na liście i jeden na pasku. */
  function trim(): void {
    while (list.children.length > ROWS) list.lastElementChild!.remove()
    while (latest.children.length > 1) latest.lastElementChild!.remove()
  }

  /* ---------- ruch ---------- */
  function addNew(): void {
    trim()
    const order = nextOrder()
    const way = now.item.offsetHeight - now.bar.offsetHeight
    const timing: KeyframeAnimationOptions = { duration: DURATION, easing: EASING }
    add(order)
    render(true)
    if (way > 0) falling.animate([{ transform: `translateY(${-way}px) scaleX(0)`, opacity: 1 }, { transform: `translateY(${-way * 0.9}px)`, opacity: 1, offset: 0.1 }, { transform: 'none', opacity: 1 }], timing)
    list.prepend(rowElement(order, 'li'))
    latest.prepend(rowElement(order, 'div'))
    const slide = [{ transform: `translateY(${-latest.offsetHeight}px)` }, { transform: 'none' }]
    for (const row of latest.children) row.animate(slide, timing)
    list.animate(slide, timing).finished.then(trim, () => {})
  }
  function schedule(delay?: number): void {
    window.clearTimeout(timer)
    if (!playing || entrance) return
    seed = (seed * 16807) % 2147483647
    timer = window.setTimeout(() => {
      addNew()
      schedule()
    }, delay || 2300 + (seed / 2147483647) * 600)
  }
  function finishEntrance(): void {
    window.cancelAnimationFrame(frame)
    frame = 0
    if (entrance) while (entrance.index < entrance.orders.length) add(entrance.orders[entrance.index++])
    entrance = null
    render(false)
    describeChart()
    if (stage.hasMotion()) window.requestAnimationFrame(() => scene.classList.add('is-live'))
  }
  function replay(time: number): void {
    frame = 0
    if (!entrance || !playing) return
    if (entrance.time) entrance.elapsed += Math.min(50, time - entrance.time)
    entrance.time = time
    const part = Math.min(1, Math.max(0, (entrance.elapsed - 260) / 1500))
    const goal = Math.round((1 - Math.pow(1 - part, 2.6)) * entrance.orders.length)
    while (entrance.index < goal) add(entrance.orders[entrance.index++])
    render(false)
    if (part < 1) {
      frame = window.requestAnimationFrame(replay)
      return
    }
    finishEntrance()
    schedule(1300)
  }
  function prepare(): void {
    window.clearTimeout(timer)
    window.cancelAnimationFrame(frame)
    frame = 0
    entrance = null // przerwane wejście nie może doliczyć swoich zamówień drugi raz
    scene.classList.remove('is-live')
    state = emptyState()
    fullTotal = formatNumber(Math.round(summarize(today).amount / 100))
    const perHour = new Array<number>(24).fill(0)
    for (const order of today) perHour[order.hour]++
    scale = Math.max(...averages, ...perHour)
    list.replaceChildren(...today.slice(-ROWS).reverse().map((order) => rowElement(order, 'li')))
    latest.replaceChildren(rowElement(today[today.length - 1], 'div'))
  }

  return {
    duration: 9800,
    enter() {
      prepare()
      entrance = { index: 0, elapsed: 0, time: 0, orders: today.slice() }
      render(false)
    },
    entering: () => entrance !== null,
    leave() {
      playing = false
      window.clearTimeout(timer)
      return 500
    },
    play(value) {
      playing = value
      if (!value) {
        window.clearTimeout(timer)
        return
      }
      if (!entrance) {
        schedule(900)
        return
      }
      entrance.time = 0
      if (!frame) frame = window.requestAnimationFrame(replay)
    },
    still() {
      prepare()
      today.forEach(add)
      finishEntrance()
    },
    measure() {},
  }
}
