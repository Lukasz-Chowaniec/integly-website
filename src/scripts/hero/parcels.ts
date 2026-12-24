import phoneMp4 from '../../assets/video/parcels-phone.mp4'
import phoneWebm from '../../assets/video/parcels-phone.webm'
import wideMp4 from '../../assets/video/parcels.mp4'
import wideWebm from '../../assets/video/parcels.webm'
import { channelLabel, formatAmount, formatTime, nextOrder, ordersWord, summarize, today, type Order } from '../demo-data'
import { createElement } from '../create-element'
import { formatNumber } from '../polish'
import type { Scene } from './scene'

const ROWS = 4
// film: 8 kroków, w każdym 77 klatek postoju i 24 klatki ruchu
const STEP = 101 / 24
const REST = 77 / 24
const STEPS = 8

/**
 * Scena 1: rozsypane paczki układają się w rzędy, a każdy rząd kończy się zamówieniem na liście.
 * Zegarem jest film: w każdym kroku paczki przesuwają się o jedno miejsce, a lista zmienia się w tym samym czasie i rytmie.
 */
export function createParcels(scene: HTMLElement): Scene {
  const list = scene.querySelector<HTMLElement>('.parcels__rows')!
  const video = scene.querySelector('video')!
  const orders = scene.querySelector('[data-orders]')!
  const word = scene.querySelector('[data-orders-word]')!
  const amount = scene.querySelector('[data-amount]')!
  const phone = window.matchMedia('(max-width: 639.98px)')
  let step = -1
  let playing = false
  let frame = 0
  let nextStep = 0

  // ten sam zapis tworzy budowanie (build/first-orders.ts)
  function orderElement(order: Order): HTMLElement {
    const created = createElement('div', 'order')
    const middle = createElement('div')
    created.append(createElement('time', '', formatTime(order)), middle, createElement('span', 'amount', formatAmount(order.amount)))
    middle.append(createElement('b', '', order.company), createElement('small', '', channelLabel(order.channel)))
    return created
  }
  function rowElement(order: Order, index = 0): HTMLElement {
    const row = createElement('li')
    row.style.setProperty('--row-index', String(index))
    row.append(orderElement(order))
    return row
  }
  function updateTotal(): void {
    const total = summarize(today)
    orders.textContent = formatNumber(total.orders)
    word.textContent = ordersWord(total.orders)
    amount.textContent = formatAmount(total.amount, true)
  }
  function fill(): void {
    list.classList.remove('is-shifting')
    list.replaceChildren(...today.slice(-ROWS).reverse().map(rowElement))
    updateTotal()
  }

  /** Komputer i tablet: z każdego rzędu jedna paczka wjeżdża pod listę i staje się zamówieniem; najnowsze jest na górze. */
  function addBeside(): void {
    for (const row of Array.from(list.children).reverse()) {
      const old = row.querySelector('.order:not(.is-leaving)')!
      const fresh = orderElement(nextOrder())
      old.classList.remove('is-entering')
      old.classList.add('is-leaving')
      fresh.classList.add('is-entering')
      row.append(fresh)
      window.setTimeout(() => old.remove(), 480)
    }
    window.setTimeout(updateTotal, 450)
  }
  /** Telefon: kolumna paczek i lista schodzą razem o jeden wiersz, a nowe zamówienie pojawia się na górze. */
  function addOnTop(): void {
    list.prepend(rowElement(nextOrder()))
    list.classList.remove('is-shifting')
    void list.offsetWidth // animacja rusza od nowa
    list.classList.add('is-shifting')
    window.setTimeout(() => {
      while (list.children.length > ROWS) list.lastElementChild!.remove()
      list.classList.remove('is-shifting')
    }, 1050)
    window.setTimeout(updateTotal, 450)
  }

  function tick(): void {
    frame = 0
    if (!playing) return
    const time = video.currentTime
    const now = Math.floor(time / STEP)
    if (time - now * STEP >= REST && now !== step) {
      step = now
      if (phone.matches) addOnTop()
      else addBeside()
    }
    frame = window.requestAnimationFrame(tick)
  }

  // AV1 ma czystszy obraz; przeglądarki bez niego, głównie Safari, dostają H.264
  const playsAv1 = video.canPlayType('video/webm; codecs="av01.0.08M.08"') !== ''
  function videoAddress(): string {
    if (phone.matches) return playsAv1 ? phoneWebm : phoneMp4
    return playsAv1 ? wideWebm : wideMp4
  }
  function loadVideo(): void {
    if (video.getAttribute('src') === videoAddress()) return
    video.classList.remove('is-playing')
    video.src = videoAddress()
  }
  function playVideo(): void {
    video.play().catch(() => {}) // przeglądarka może odmówić odtwarzania; zostaje nieruchomy obraz
  }
  video.addEventListener('playing', () => video.classList.add('is-playing'))

  return {
    duration: 9600,
    // pierwszy ruch paczek zaczyna się 1,7 s po wejściu sceny, żeby hasło zdążyło się pojawić
    enter() {
      fill()
      step = -1
      const start = nextStep * STEP + REST - 1.7
      nextStep = (nextStep + 2) % STEPS
      if (video.readyState > 0) video.currentTime = start
      else video.addEventListener('loadedmetadata', () => { video.currentTime = start }, { once: true })
    },
    entering: () => false, // suma i lista są pełne od pierwszej klatki
    // film gra do końca zejścia, lista już się nie zmienia
    leave() {
      playing = false
      return 420
    },
    play(value) {
      playing = value
      if (!value) {
        video.pause()
        return
      }
      loadVideo()
      playVideo()
      if (!frame) frame = window.requestAnimationFrame(tick)
    },
    still: fill,
    // obrót telefonu zmienia film; preload="none" nie wczyta go bez play(), a do jego startu widać nieruchomy obraz
    measure() {
      if (!video.hasAttribute('src') || video.getAttribute('src') === videoAddress()) return
      const time = video.currentTime
      loadVideo()
      video.addEventListener('loadedmetadata', () => { video.currentTime = time }, { once: true })
      if (playing) playVideo()
    },
  }
}
