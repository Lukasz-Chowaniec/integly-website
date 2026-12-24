import { createElement } from './create-element'
import { EASING } from './motion'

const TIMING: KeyframeAnimationOptions = { duration: 700, easing: EASING, fill: 'both' }

/** Zmiana liczby: cyfry, które się różnią, przewijają się w dół, pozostałe stoją. W spoczynku liczba jest zwykłym tekstem. */
export function setAnimatedNumber(target: HTMLElement, text: string, motion: boolean): void {
  const previous = target.dataset.shown
  if (previous === text) return
  target.dataset.shown = text
  if (!motion || previous === undefined) {
    target.textContent = text
    target.classList.remove('is-rolling')
    return
  }
  const shift = text.length - previous.length
  const pieces = document.createDocumentFragment()
  const incoming: HTMLElement[] = []
  const outgoing: HTMLElement[] = []
  Array.from(text).forEach((character, i) => {
    const before = previous[i - shift] ?? ''
    if (before === character) {
      pieces.append(character)
      return
    }
    const digit = createElement('span', 'digit')
    const next = createElement('span', '', character)
    const old = createElement('s', '', before)
    old.setAttribute('aria-hidden', 'true')
    digit.append(next, old)
    incoming.push(next)
    outgoing.push(old)
    pieces.append(digit)
  })
  target.replaceChildren(pieces)
  target.classList.add('is-rolling')
  // cyfry mają różne szerokości, więc miejsce na cyfrę zmienia się razem z nią
  const widths = incoming.map((next, i) => [`${outgoing[i].getBoundingClientRect().width}px`, `${next.getBoundingClientRect().width}px`])
  incoming.forEach((next, i) => next.parentElement!.animate([{ width: widths[i][0] }, { width: widths[i][1] }], TIMING))
  let last: Animation | undefined
  for (const next of incoming) last = next.animate([{ transform: 'translateY(-105%)' }, { transform: 'none' }], TIMING)
  for (const old of outgoing) old.animate([{ transform: 'none' }, { transform: 'translateY(105%)' }], TIMING)
  last?.finished.then(() => {
    if (target.dataset.shown !== text) return
    target.textContent = text
    target.classList.remove('is-rolling')
  }, () => {})
}
