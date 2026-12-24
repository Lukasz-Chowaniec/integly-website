import { restart } from '../demo-data'
import { createElement } from '../create-element'
import { reducedMotion } from '../motion'
import { createDashboard } from './dashboard'
import { createDots } from './dots'
import { createParcels } from './parcels'
import type { Box, Scene, Stage } from './scene'

const CREATE_SCENE: Record<string, (element: HTMLElement, stage: Stage) => Scene> = { parcels: createParcels, dots: createDots, dashboard: createDashboard }

/**
 * Prowadzi trzy sceny otwarcia po kolei: przełącza je sam, obsługuje odcinki, pauzę i przesunięcie palcem.
 * Nagłówek strony, zdanie o Integly i przełącznik stoją; zmienia się hasło i obraz.
 */
export function startHero(): void {
  const found = document.getElementById('hero')
  if (!found) return
  const section = found
  const slogans = Array.from(section.querySelectorAll<HTMLElement>('.slogan'))
  const sceneElements = Array.from(section.querySelectorAll<HTMLElement>('.scene'))
  const segments = Array.from(section.querySelectorAll<HTMLElement>('.scene-segment'))
  const pauseButton = section.querySelector<HTMLElement>('.scene-pause')!
  const intro = section.querySelector('h1')!
  const controls = section.querySelector('.scene-controls')!
  let current = 0
  let previous = -1
  let paused = false
  let visible = false
  let held = false
  let progress: Animation | null = null
  let cleanUpTimer = 0
  let entranceTimer = 0

  // telefon oszczędza dane: bez filmu, stoi obraz
  const savesData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData)
  const hasMotion = () => !reducedMotion.matches && !savesData

  const probe = createElement('i')
  probe.style.cssText = 'position:absolute;visibility:hidden;height:0;width:calc(100 * var(--unit))'
  section.append(probe)

  const stage: Stage = {
    hasMotion,
    unit: () => probe.getBoundingClientRect().width / 100,
    textBoxes() {
      const lines = Array.from(slogans[current].querySelectorAll('.slogan__line'), (line): Box => {
        const box = line.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(line.firstElementChild!)
        return { left: box.left, right: box.left + range.getBoundingClientRect().width, top: box.top, bottom: box.bottom }
      })
      return [...lines, intro.getBoundingClientRect(), controls.getBoundingClientRect()]
    },
    hold(value) {
      held = value
      updateProgress()
    },
  }
  const scenes = sceneElements.map((element) => CREATE_SCENE[element.dataset.scene!](element, stage))

  const isPlaying = () => hasMotion() && !paused && visible && !document.hidden
  function updateProgress(): void {
    if (!progress) return
    if (isPlaying() && !held) progress.play()
    else progress.pause()
  }
  function updateMotion(): void {
    if (!entranceTimer) scenes[current].play(isPlaying())
    updateProgress()
  }

  function markCurrent(): void {
    slogans.forEach((slogan, i) => {
      slogan.classList.toggle('is-current', i === current)
      slogan.classList.toggle('was-current', i === previous)
      if (i === current) slogan.removeAttribute('aria-hidden')
      else slogan.setAttribute('aria-hidden', 'true')
    })
    segments.forEach((segment, i) => {
      segment.classList.toggle('is-past', i < current)
      if (i === current) segment.setAttribute('aria-current', 'true')
      else segment.removeAttribute('aria-current')
    })
    sceneElements.forEach((element, i) => { element.inert = i !== current })
  }
  function cleanUp(): void {
    window.clearTimeout(cleanUpTimer)
    window.clearTimeout(entranceTimer)
    cleanUpTimer = entranceTimer = 0
    sceneElements.forEach((element, i) => {
      element.classList.remove('is-leaving')
      if (i === current) return
      element.classList.remove('is-current', 'is-entering')
      scenes[i].play(false)
    })
  }
  function startProgress(): void {
    progress?.cancel()
    progress = null
    if (!hasMotion()) return
    progress = segments[current].firstElementChild!.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: scenes[current].duration, fill: 'forwards', pseudoElement: '::after' })
    progress.onfinish = () => showScene((current + 1) % scenes.length)
    updateProgress()
  }

  /** Przechodzi do wskazanej sceny: stara schodzi, hasło się wymienia, nowa wchodzi. */
  function showScene(next: number): void {
    if (next === current && previous !== -1) return
    const hadEntered = sceneElements[current].classList.contains('is-current') // przy szybkim przełączaniu poprzednia scena mogła jeszcze nie wejść
    cleanUp()
    const old = current
    previous = old
    current = next
    if (!hasMotion() || paused) { // także przy pauzie: nowa scena od razu stoi pełna
      previous = -1
      sceneElements.forEach((element, i) => element.classList.toggle('is-current', i === current))
      markCurrent()
      startProgress()
      scenes[current].still()
      return
    }
    if (current === 0) restart() // nowy obieg zaczyna się zawsze od tego samego stanu
    const leaving = hadEntered ? scenes[old].leave() : 0
    sceneElements[old].classList.remove('is-current', 'is-entering')
    if (hadEntered) sceneElements[old].classList.add('is-leaving')
    markCurrent()
    startProgress()
    // nowa scena wchodzi, gdy stara jest w połowie zejścia; paczki leżą na całej szerokości, więc po nich czeka prawie do końca
    entranceTimer = window.setTimeout(() => {
      entranceTimer = 0
      enterScene()
    }, leaving * (old === 0 ? 0.88 : 0.55))
    cleanUpTimer = window.setTimeout(() => {
      cleanUpTimer = 0
      sceneElements[old].classList.remove('is-leaving')
      scenes[old].play(false)
    }, leaving)
  }
  function enterScene(): void {
    const element = sceneElements[current]
    element.classList.add('is-current', 'is-entering')
    scenes[current].enter()
    scenes[current].play(isPlaying())
    window.setTimeout(() => element.classList.remove('is-entering'), 1100)
  }

  /** Pauza w trakcie wejścia: scena od razu stoi pełna, zamiast zostać na zerach albo w połowie liczenia. */
  function finishEntrance(): void {
    if (!entranceTimer && !scenes[current].entering()) return
    cleanUp()
    sceneElements[current].classList.remove('is-entering')
    sceneElements[current].classList.add('is-current')
    scenes[current].still()
  }

  /* ---------- sterowanie ---------- */
  segments.forEach((segment, i) => segment.addEventListener('click', () => { if (i !== current) showScene(i) }))
  pauseButton.addEventListener('click', () => {
    paused = !paused
    pauseButton.toggleAttribute('data-paused', paused)
    section.toggleAttribute('data-paused', paused)
    pauseButton.setAttribute('aria-label', paused ? 'Wznów animację' : 'Zatrzymaj animację')
    if (paused) finishEntrance()
    updateMotion()
  })
  document.addEventListener('visibilitychange', updateMotion)
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting
    updateMotion()
  }, { threshold: 0.12 }).observe(section)

  // telefon: przesunięcie palcem w bok zmienia scenę
  let touch: { x: number, y: number } | null = null
  section.addEventListener('touchstart', (event) => {
    touch = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null
  }, { passive: true })
  section.addEventListener('touchend', (event) => {
    if (!touch) return
    const dx = event.changedTouches[0].clientX - touch.x
    const dy = event.changedTouches[0].clientY - touch.y
    touch = null
    if (Math.abs(dx) > 56 && Math.abs(dx) > 2 * Math.abs(dy)) showScene((current + (dx < 0 ? 1 : scenes.length - 1)) % scenes.length)
  }, { passive: true })

  let resizeFrame = 0
  window.addEventListener('resize', () => {
    resizeFrame ||= window.requestAnimationFrame(() => {
      resizeFrame = 0
      scenes[current].measure()
    })
  })

  /* ---------- start ---------- */
  function start(): void {
    section.dataset.motion = hasMotion() ? 'on' : 'off'
    cleanUp()
    previous = -1
    markCurrent()
    sceneElements.forEach((element, i) => element.classList.toggle('is-current', i === current))
    if (!hasMotion()) {
      progress?.cancel()
      progress = null
      scenes[current].play(false) // ograniczenie ruchu można włączyć także w trakcie sceny
      restart()
      scenes[current].still()
      return
    }
    if (paused) scenes[current].still()
    else scenes[current].enter()
    scenes[current].play(isPlaying())
    startProgress()
  }
  reducedMotion.addEventListener('change', start)
  // miary biorą się z gotowego kroju; bez niego strona i tak rusza, krojem systemowym
  document.fonts.load('580 100px Onest').then(() => document.fonts.ready).then(start, start)
}
