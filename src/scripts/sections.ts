import { setAnimatedNumber } from './animated-number'

/** 100 kropek: 61% koszt towaru, 14% opłaty, 25% zostaje; te same udziały co w kwotach obok. */
function fillDots(field: HTMLElement): void {
  for (let i = 0; i < 100; i++) {
    const dot = document.createElement('i')
    dot.className = i < 61 ? 'cost' : i < 75 ? 'fees' : 'remainder'
    dot.style.setProperty('--dot-index', String(i))
    field.append(dot)
  }
}

/** Zamówienie z jednego kanału: stan spada w obu, najpierw tam, skąd przyszło zamówienie. */
function animateStock(field: Element): void {
  const channels = Array.from(field.querySelectorAll<HTMLElement>('[data-channel]'))
  let stock = 48
  function placeOrder(from: number): void {
    stock--
    channels[from].classList.add('has-new-order')
    const left = stock
    channels.forEach((channel, i) => {
      window.setTimeout(() => setAnimatedNumber(channel.querySelector('b')!, String(left), true), i === from ? 220 : 420)
    })
    window.setTimeout(() => { if (stock !== left) channels[from].classList.remove('has-new-order') }, 1950) // ostatnie zostaje na ekranie
  }
  window.setTimeout(placeOrder, 700, 0)
  window.setTimeout(placeOrder, 2500, 1)
}

/** Sekcje pod otwarciem: ruch rusza raz, gdy pole wejdzie w okno, i trwa krócej niż 5 sekund. */
export function startSections(): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const fields = document.querySelectorAll('[data-in-view]')

  document.querySelectorAll<HTMLElement>('[data-dots]').forEach(fillDots)

  // bez ruchu: od razu stan po zamówieniu, ten sam w obu kanałach
  if (reducedMotion) {
    fields.forEach((field) => field.classList.add('is-in-view'))
    document.querySelectorAll('.stock [data-channel]').forEach((channel, i) => {
      channel.querySelector('b')!.textContent = '47'
      channel.classList.toggle('has-new-order', i === 0)
    })
    return
  }

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      observer.unobserve(entry.target)
      entry.target.classList.add('is-in-view')
      if (entry.target.classList.contains('stock')) animateStock(entry.target)
    }
  }, { threshold: 0.55 })
  fields.forEach((field) => observer.observe(field))
}
