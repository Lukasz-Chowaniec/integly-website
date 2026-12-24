import { averages, channelLabel, CHANNELS, formatAmount, formatTime, isInTests, nextOrder, NOW, ordersWord, today, type Order, type Summary } from '../demo-data'
import { createElement } from '../create-element'
import { formatNumber } from '../polish'
import type { Box, Scene, Stage } from './scene'

const NOW_HOUR = NOW.hour
const FLIGHT_TIME = 0.9 // sekundy
const SERIES_GAP = 0.14 // sekundy
const SERIES = 6 // zamówień w pierwszej serii
const NBSP = '\u00a0'

type Rgb = [red: number, green: number, blue: number]

/** Godzina doby: zamówienia, które już siedzą na swoich miejscach. */
interface Hour {
  average: number
  orders: Order[]
  /** suma w groszach */
  amount: number
}

/** Kropka w pikselach urządzenia: lewy górny róg jej pola i promień. */
interface Dot { x: number, y: number, r: number }

/** Układ wykresu w pikselach urządzenia, żeby każda kropka miała tę samą, ostrą krawędź. */
interface Layout {
  dpr: number
  /** jeden piksel projektu w pikselach CSS */
  unit: number
  phone: boolean
  /** pierwsza i ostatnia pokazana godzina */
  from: number
  to: number
  /** odległość między środkami sąsiednich kropek */
  pitch: number
  diameter: number
  /** szerokość słupka jednej godziny */
  group: number
  /** odległość między godzinami */
  step: number
  left: number
  right: number
  bottom: number
  /** grubość pustego kółka */
  ring: number
  /** grubość kreski */
  line: number
  /** lewa krawędź każdej godziny */
  x: number[]
}

/** Pas nad bieżącą godziną, którym spadają nowe zamówienia. */
interface Lane {
  /** etykieta stoi po lewej stronie toru */
  onLeft: boolean
  start: number
  /** wysokość pierwszego wiersza etykiety */
  level: number
  edge: number
  x: number
  y: number
  capacity: number
}

/** Droga kropki przy wejściu sceny; sekundy i piksele urządzenia. */
interface Drop { order: Order, start: number, end: number, height: number }

interface Flight { order: Order, place: number, start: number }

/**
 * Scena 2: każda kropka to jedno zamówienie, w swojej godzinie. Puste kółka to średnia z 7 dni o tej godzinie.
 * Licznik i kwota liczą się wyłącznie z kropek, które już siedzą na miejscu, więc zgadzają się w każdej klatce.
 *   wejście: dzień wypełnia się falą od lewej,
 *   potem:   nowe zamówienia spadają spod nagłówka strony na bieżącą godzinę,
 *   zejście: kropki przesypują się przez linię godzin.
 */
export function createDots(scene: HTMLElement, stage: Stage): Scene {
  let perRow = 4 // telefon: 3, dzięki temu kropki są większe, a wykres wyższy

  const find = (name: string) => scene.querySelector<HTMLElement>(`[data-${name}]`)!
  const setPixels = (target: HTMLElement, name: string, px: number) => target.style.setProperty(name, `${px}px`)

  const summary = find('summary')
  const chart = find('chart')
  const hours = find('hours')
  const axis = find('axis')
  const callout = find('callout')
  const value = find('value')
  const countElement = find('count')
  const amountElement = find('amount')
  const dayCanvas = find('day') as HTMLCanvasElement
  const flightCanvas = find('flight') as HTMLCanvasElement
  const day = dayCanvas.getContext('2d')!
  const flight = flightCanvas.getContext('2d')!
  const phone = window.matchMedia('(max-width: 639.98px)')
  const forcedColors = window.matchMedia('(forced-colors: active)')

  /* ---------- co siedzi na swoim miejscu ---------- */
  let hourly: Hour[] = []
  let total: Summary = { orders: 0, amount: 0 }
  let pointed: number | null = null
  function refill(): void {
    hourly = averages.map((average) => ({ average, orders: [], amount: 0 }))
    total = { orders: 0, amount: 0 }
    today.forEach(accept)
  }
  function accept(order: Order): void {
    const hour = hourly[order.hour]
    hour.orders.push(order)
    hour.amount += order.amount
    total.orders++
    total.amount += order.amount
  }
  function placeCount(hour: number): number {
    const taken = hourly[hour].orders.length
    return hour < NOW_HOUR ? taken : Math.max(taken, hourly[hour].average)
  }
  const rowCount = (hour: number) => Math.ceil(placeCount(hour) / perRow)
  function showTotal(shown: Summary = total): void {
    countElement.textContent = formatNumber(shown.orders)
    amountElement.textContent = formatAmount(shown.amount)
  }

  /* ---------- kolory ---------- */
  const colors: Record<'ink' | 'green' | 'ring' | 'faded', Rgb> = { ink: [0, 0, 0], green: [0, 0, 0], ring: [0, 0, 0], faded: [0, 0, 0] }
  function readColors(): void {
    const style = window.getComputedStyle(scene)
    const read = (name: string): Rgb => {
      const hex = style.getPropertyValue(name).trim().slice(1)
      return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]
    }
    colors.ink = read('--black')
    colors.green = read('--green-mark')
    colors.ring = read('--ring')
    colors.faded = read('--faded')
    if (forcedColors.matches) {
      const [red = 0, green = 0, blue = 0] = (window.getComputedStyle(summary).color.match(/\d+/g) ?? []).map(Number)
      colors.ink = colors.ring = colors.faded = [red, green, blue]
    }
  }
  function mix(from: Rgb, to: Rgb = from, part = 0): string {
    return `rgb(${from.map((channel, i) => Math.round(channel + (to[i] - channel) * part)).join()})`
  }

  /* ---------- układ ---------- */
  let layout!: Layout // pusty, dopóki scena nie wejdzie pierwszy raz
  function layOut(): void {
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
    const isPhone = phone.matches
    const from = isPhone ? 10 : 0
    const shown = isPhone ? 12 : 24
    let highest = 0
    perRow = isPhone ? 3 : 4
    for (let hour = from; hour < from + shown; hour++) highest = Math.max(highest, Math.ceil((hour < NOW_HOUR ? hourly[hour].orders.length : hourly[hour].average) / perRow))
    showTotal() // napisy mierzy się z pełną kwotą, żeby starczyło na nią miejsca
    setPixels(scene, '--chart-height', 0)
    const unit = stage.unit()
    const sceneBox = scene.getBoundingClientRect()
    let chartBox = chart.getBoundingClientRect()
    const obstacles = stage.textBoxes()
    let free = isPhone ? chartBox.bottom - summary.getBoundingClientRect().bottom - 58 * unit : chartBox.bottom - Math.max(...obstacles.map((box) => box.bottom)) - 26 * unit
    if (free < 5 * highest) free = Infinity // niski ekran: wykres zostaje czytelny i schodzi pod krawędź

    // odstęp między godzinami jest o jedną trzecią podziałki większy niż między kropkami
    const pitch = Math.floor(Math.min((chartBox.width * dpr) / ((shown - 1) * (perRow + 0.33) + perRow - 0.23), (free * dpr) / highest) + 0.02)
    const diameter = Math.round(pitch * 0.765)
    const group = (perRow - 1) * pitch + diameter
    setPixels(scene, '--chart-height', (highest * pitch) / dpr)
    chartBox = chart.getBoundingClientRect()
    const left = Math.round((chartBox.left - sceneBox.left) * dpr)
    const right = Math.round((chartBox.right - sceneBox.left) * dpr)
    const step = (right - left - group) / (shown - 1)
    layout = {
      dpr, unit, phone: isPhone, from, to: from + shown - 1, pitch, diameter, group, step, left, right,
      bottom: Math.round((chartBox.bottom - sceneBox.top) * dpr),
      ring: Math.max(1.3, diameter * 0.11),
      line: Math.max(1, Math.round(dpr)),
      x: [],
    }
    for (let hour = from; hour <= layout.to; hour++) layout.x[hour] = left + Math.round((hour - from) * step)
    if (!isPhone) {
      const night = (Math.max(...[0, 1, 2, 3, 4, 5, 6].map(rowCount)) * pitch) / dpr
      setPixels(scene, '--four-hours-width', (layout.x[4] - left) / dpr)
      setPixels(scene, '--night-height', night)
      setPixels(scene, '--night-height', night + missingAboveBars())
    }
    sizeCanvas(dayCanvas, 0, 0, Math.round(sceneBox.width * dpr), layout.bottom + 2)
    layOutAxis()
    layOutHours()
    layOutLane()
  }
  function sizeCanvas(canvas: HTMLCanvasElement, x: number, y: number, width: number, height: number): void {
    canvas.width = width
    canvas.height = height
    setPixels(canvas, 'width', width / layout.dpr)
    setPixels(canvas, 'height', height / layout.dpr)
    setPixels(canvas, 'left', x / layout.dpr)
    setPixels(canvas, 'top', y / layout.dpr)
  }
  const rowTop = (row: number) => layout.bottom - row * layout.pitch - layout.diameter
  const peak = (hour: number) => rowTop(rowCount(hour) - 1)
  const placeOf = (hour: number, place: number): Dot => ({ x: layout.x[hour] + (place % perRow) * layout.pitch, y: rowTop(Math.floor(place / perRow)), r: layout.diameter / 2 })
  /** Prostokąt w pikselach CSS względem sceny. */
  function toScene(box: Box): Box {
    const origin = scene.getBoundingClientRect()
    return { left: box.left - origin.left, right: box.right - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top }
  }
  const summaryBoxes = () => Array.from(scene.querySelectorAll('[data-summary] > *'), (part) => toScene(part.getBoundingClientRect()))
  const textBoxes = () => [...stage.textBoxes().map(toScene), ...summaryBoxes()]
  /** O ile podnieść blok danych, żeby jego napisy nie stykały się z sąsiednim, wyższym słupkiem. */
  function missingAboveBars(): number {
    let missing = 0
    for (const box of summaryBoxes()) {
      for (let hour = 0; hour < NOW_HOUR; hour++) {
        if (box.right + 16 > layout.x[hour] / layout.dpr && box.left < (layout.x[hour] + layout.group) / layout.dpr) missing = Math.max(missing, box.bottom + 14 - peak(hour) / layout.dpr)
      }
    }
    return missing
  }

  /* ---------- oś godzin ---------- */
  const nowOnAxis = createElement('span', 'is-now')
  const pointedOnAxis = createElement('span', 'is-pointed')
  const fullHour = (hour: number) => formatTime({ hour, minute: 0 })
  const putOnAxis = (label: HTMLElement, hour: number) => setPixels(label, '--x', (layout.x[hour] - layout.left) / layout.dpr)
  function layOutAxis(): void {
    axis.textContent = ''
    for (let hour = layout.from; hour <= layout.to; hour += 3) {
      if (Math.abs(hour - NOW_HOUR) < 2) continue // bieżąca chwila stoi obok i jest ważniejsza
      const label = createElement('span', '', (layout.from && hour === layout.from ? `od${NBSP}` : '') + fullHour(hour))
      putOnAxis(label, hour)
      axis.append(label)
    }
    nowOnAxis.textContent = formatTime(NOW)
    putOnAxis(nowOnAxis, NOW_HOUR)
    axis.append(nowOnAxis, pointedOnAxis)
  }

  /* ---------- rysowanie dnia ---------- */
  function circle(context: CanvasRenderingContext2D, dot: Dot, radius: number): void {
    const x = dot.x + layout.diameter / 2
    const y = dot.y + layout.diameter / 2
    context.moveTo(x + radius, y)
    context.arc(x, y, radius, 0, 2 * Math.PI)
  }
  /** entering: sekunda wejścia albo null, gdy wszystko siedzi; falling: sekunda zejścia albo undefined. */
  function drawDay(entering: number | null, falling?: number): void {
    day.clearRect(0, 0, dayCanvas.width, dayCanvas.height)
    day.lineWidth = layout.ring
    for (let hour = layout.from; hour <= layout.to; hour++) {
      const { orders } = hourly[hour]
      const plan = entering === null ? undefined : entrance[hour]
      let drop = 0
      if (falling !== undefined) {
        const time = Math.max(0, falling - 0.012 * (hour - layout.from))
        drop = 0.5 * 5200 * layout.dpr * layout.unit * time * time
        if (peak(hour) + drop > dayCanvas.height) continue
      }
      day.beginPath()
      for (let place = 0; place < placeCount(hour); place++) {
        if (place >= orders.length || (plan && entering! < plan[place].end)) {
          const dot = placeOf(hour, place)
          dot.y += drop
          circle(day, dot, (layout.diameter - layout.ring) / 2)
        }
      }
      day.strokeStyle = mix(hour === NOW_HOUR ? colors.green : colors.ring, colors.faded, dimming[hour])
      day.stroke()
      day.beginPath()
      for (let place = 0; place < orders.length; place++) {
        const dot = placeOf(hour, place)
        dot.y += drop
        if (plan && entering! < plan[place].end) {
          const { start, end, height } = plan[place]
          const part = (entering! - start) / (end - start)
          if (part <= 0) continue
          dot.y -= height * (1 - part * part)
          dot.r *= Math.min(1, part * 5)
        }
        circle(day, dot, dot.r)
      }
      day.fillStyle = mix(hour === NOW_HOUR ? colors.green : colors.ink, colors.faded, dimming[hour])
      day.fill()
    }
    if (valueBox && falling === undefined) drawValueLine(valueBox)
  }
  function settle(place: number): void {
    const dot = placeOf(NOW_HOUR, place)
    day.clearRect(dot.x - 1, dot.y - 1, layout.diameter + 2, layout.diameter + 2)
    day.beginPath()
    circle(day, dot, dot.r)
    day.fillStyle = mix(colors.green, colors.faded, dimming[NOW_HOUR])
    day.fill()
  }

  /* ---------- przygaszanie: wskazana godzina zostaje w kolorze ---------- */
  let dimming = new Array<number>(24).fill(0)
  let dimmingGoal = dimming
  let dimFrame = 0
  let dimTime = 0
  function dim(): void {
    dimmingGoal = dimming.map((_, hour) => (pointed === null || pointed === hour ? 0 : 1))
    if (dimFrame) return
    if (!stage.hasMotion()) {
      dimming = dimmingGoal
      drawDay(null)
      return
    }
    dimTime = window.performance.now()
    dimFrame = window.requestAnimationFrame(dimStep)
  }
  function dimStep(now: number): void {
    const part = 1 - Math.exp(-Math.max(0, now - dimTime) / 55)
    let more = false
    dimTime = now
    dimming = dimming.map((level, hour) => {
      if (Math.abs(dimmingGoal[hour] - level) < 0.02) return dimmingGoal[hour]
      more = true
      return level + (dimmingGoal[hour] - level) * part
    })
    drawDay(phase === 'entering' ? clock : null)
    dimFrame = more ? window.requestAnimationFrame(dimStep) : 0
  }

  /* ---------- wejście ---------- */
  let entrance: Drop[][] = []
  let queue: Drop[] = []
  let entranceTime = 0
  function planEntrance(): void {
    let seed = 7
    const obstacles = textBoxes()
    queue = []
    entranceTime = 0
    entrance = hourly.slice(0, NOW_HOUR + 1).map(({ orders }, hour) => {
      const top = hour >= layout.from && hour < NOW_HOUR ? ceiling(hour, obstacles) : 0
      return orders.map((order, place) => {
        const drop: Drop = { order, start: 0, end: 0, height: 0 } // godziny spoza wykresu na telefonie liczą się od razu
        if (hour >= layout.from) {
          const { y } = placeOf(hour, place)
          seed = (seed * 16807) % 2147483647
          drop.height = hour === NOW_HOUR ? y - lane.start : Math.min((layout.phone ? 40 : 200) * layout.dpr, y - top)
          drop.start = 0.3 + 0.6 * ((hour - layout.from) / (NOW_HOUR - layout.from)) + 0.2 * (place / orders.length) + 0.05 * (seed / 2147483647)
          drop.end = drop.start + Math.sqrt((2 * drop.height) / (3300 * layout.dpr)) // spadek ze stałym przyspieszeniem, bez odbicia
        }
        entranceTime = Math.max(entranceTime, drop.end)
        queue.push(drop)
        return drop
      })
    })
    queue.sort((a, b) => a.end - b.end)
  }
  /** Skąd najwyżej może spadać kropka tej godziny, żeby nie przelecieć przez napis. */
  function ceiling(hour: number, obstacles: Box[]): number {
    const left = layout.x[hour] / layout.dpr - 4
    const right = (layout.x[hour] + layout.group) / layout.dpr + 4
    let bottom = 0
    for (const box of obstacles) if (box.right > left && box.left < right) bottom = Math.max(bottom, box.bottom)
    return (bottom + 6) * layout.dpr
  }
  function entranceStep(): void {
    if (clock >= entranceTime) {
      phase = 'living'
      clock = 0
      nextAt = 0.3
      drawDay(null)
      showTotal()
      return
    }
    const settled: Summary = { orders: 0, amount: 0 }
    for (let i = 0; i < queue.length && queue[i].end <= clock; i++) {
      settled.orders++
      settled.amount += queue[i].order.amount
    }
    showTotal(settled)
    drawDay(clock)
  }

  /* ---------- tor: pas nad bieżącą godziną, którym spadają nowe zamówienia ---------- */
  let lane!: Lane
  function layOutLane(): void {
    const { dpr, phone: isPhone, unit } = layout
    let beside = Infinity
    const arm = Math.round((isPhone ? 10 : 18 * unit) * dpr)
    const spare = Math.round(2 * dpr)
    const rightEdge = layout.x[NOW_HOUR] + layout.group
    // etykieta stoi po prawej; po lewej tylko wtedy, gdy najdłuższa nie zmieści się przed marginesem
    const width = Math.max(...CHANNELS.map(({ id }) => {
      describe({ channel: id, amount: 888888 })
      return callout.offsetWidth
    }))
    const onLeft = isPhone || rightEdge + arm + (6 + width) * dpr > layout.right
    for (let hour = layout.from; hour <= layout.to; hour++) if (isPhone ? hour < NOW_HOUR : hour !== NOW_HOUR) beside = Math.min(beside, peak(hour))
    const level = Math.round(beside - (isPhone ? Math.max(26 * dpr, 3.4 * layout.pitch) : 56 * unit * dpr))
    lane = {
      onLeft,
      start: -layout.diameter - dpr, // kropki wychodzą spod linii nagłówka strony (telefon: spod górnej krawędzi sceny)
      level,
      edge: onLeft ? layout.x[NOW_HOUR] - arm : rightEdge + arm,
      x: layout.x[NOW_HOUR] - spare - (onLeft ? arm : 0),
      y: 0,
      // słupek rośnie dalej po wyczerpaniu miejsc, ale nie wyżej niż do etykiety
      capacity: Math.floor((layout.bottom - level - 30 * dpr) / layout.pitch) * perRow,
    }
    sizeCanvas(flightCanvas, lane.x, lane.y, layout.group + 2 * spare + arm, layout.bottom - lane.y)
    const firstLine = callout.firstElementChild as HTMLElement | null
    setPixels(callout, '--y', lane.level / dpr - (firstLine ?? callout).offsetHeight / 2)
    callout.textContent = '' // treść na próbę była tylko do zmierzenia
  }
  function describe(order: Pick<Order, 'channel' | 'amount'>): void {
    const details = channelLabel(order.channel) + (isInTests(order.channel) ? '' : ` · ${formatAmount(order.amount)}`)
    callout.replaceChildren(createElement('b', '', 'Nowe zamówienie'), createElement('span', '', details))
  }
  function placeCallout(order: Order): void {
    describe(order)
    const x = lane.edge / layout.dpr
    callout.classList.toggle('is-on-left', lane.onLeft)
    setPixels(callout, '--x', Math.round(lane.onLeft ? x - 6 - callout.offsetWidth : x + 6))
  }
  /** Kropki w locie i kreska od etykiety do jej zamówienia: w poziomie do toru, potem w dół za kropką. */
  function drawLane(dots: Dot[], target: Dot | null, opacity: number): void {
    if (pointed !== null) opacity = 0
    callout.style.setProperty('--opacity', String(opacity))
    flight.setTransform(1, 0, 0, 1, 0, 0)
    flight.clearRect(0, 0, flightCanvas.width, flightCanvas.height)
    flight.setTransform(1, 0, 0, 1, -lane.x, -lane.y)
    if (target && opacity > 0) {
      const { line, diameter } = layout
      const gap = 3 * layout.dpr
      const y = Math.round(lane.level - line / 2)
      const x = Math.round(target.x + (diameter - line) / 2)
      const column = Math.round((target.x - layout.x[NOW_HOUR]) / layout.pitch)
      const top = rowTop(Math.floor((placeCount(NOW_HOUR) - 1 - column) / perRow))
      const bottom = Math.round(Math.min(target.y, top) - gap)
      const passes = Math.abs(target.y + diameter / 2 - lane.level) < diameter / 2 + gap // kropka akurat na wysokości etykiety
      const left = lane.onLeft ? lane.edge : passes ? target.x + diameter + gap : x
      const right = lane.onLeft ? (passes ? target.x - gap : x + line) : lane.edge
      flight.globalAlpha = opacity
      flight.fillStyle = mix(colors.ink)
      flight.fillRect(left, y, right - left, line)
      if (bottom > y) flight.fillRect(x, y, line, bottom - y)
      flight.globalAlpha = 1
    }
    flight.beginPath()
    for (const dot of dots) circle(flight, dot, dot.r)
    flight.fillStyle = mix(colors.green)
    flight.fill()
  }

  /* ---------- życie: nowe zamówienie co 1,6–2,4 s ---------- */
  let phase: 'entering' | 'living' = 'entering'
  let clock = 0
  let nextAt = 0
  let flying: Flight[] = []
  let described: { flight: Flight, from: number, to: number } | null = null
  let wave = 0
  let preview: Order | null = null
  let liveSeed = 11
  function random(): number {
    liveSeed = (liveSeed * 16807) % 2147483647
    return liveSeed / 2147483647
  }
  function liveStep(): void {
    const taken = hourly[NOW_HOUR].orders.length + flying.length
    if (clock >= nextAt && taken < lane.capacity) {
      const amount = wave === 0 ? SERIES : 1 // pierwsza jest krótka seria, potem pojedyncze zamówienia
      for (let i = 0; i < amount; i++) flying.push({ order: nextOrder(), place: taken + i, start: clock + i * SERIES_GAP })
      wave++
      nextAt = clock + (amount - 1) * SERIES_GAP + 1.6 + 0.8 * random()
      described = { flight: flying[flying.length - amount], from: clock, to: Math.min(nextAt - 0.05, clock + FLIGHT_TIME + 1.4) }
      placeCallout(described.flight.order)
      nowOnAxis.textContent = formatTime(NOW)
    }
    while (flying.length && clock >= flying[0].start + FLIGHT_TIME) {
      const landed = flying.shift()!
      accept(landed.order)
      settle(landed.place)
      showTotal()
      labelHour(NOW_HOUR)
      if (pointed === NOW_HOUR) point(NOW_HOUR)
    }
    if (described && clock >= described.to) described = null
    drawFlight()
  }
  function drawFlight(): void {
    const dots: Dot[] = []
    let target: Dot | null = null
    for (const item of flying) {
      const part = (clock - item.start) / FLIGHT_TIME
      const dot = placeOf(NOW_HOUR, item.place)
      if (part <= 0) continue
      dot.y = lane.start + (dot.y - lane.start) * part * part
      dots.push(dot)
      if (described?.flight === item) target = dot
    }
    if (described && !target) {
      target = placeOf(NOW_HOUR, described.flight.place)
      if (clock < described.flight.start + FLIGHT_TIME) target.y = lane.start
    }
    drawLane(dots, target, described ? Math.max(0, Math.min(1, (clock - described.from) / 0.18, (described.to - clock) / 0.22)) : 0)
  }
  /** Nieruchoma klatka: chwila z pierwszej serii, ta sama co do piksela przy każdym otwarciu. */
  function drawStill(): void {
    const taken = hourly[NOW_HOUR].orders.length
    const way = placeOf(NOW_HOUR, taken).y - lane.start
    const dots: Dot[] = []
    const first = Math.sqrt((peak(NOW_HOUR) - 1.7 * layout.pitch - lane.start) / way)
    for (let i = 0; i < SERIES; i++) {
      const part = first - (i * SERIES_GAP) / FLIGHT_TIME
      if (part > 0) dots.push({ x: placeOf(NOW_HOUR, taken + i).x, y: Math.round(lane.start + way * part * part), r: layout.diameter / 2 })
    }
    drawLane(dots, dots[0], 1)
  }

  /* ---------- pętla: rysuje tylko wtedy, gdy coś się rusza ---------- */
  let playing = false
  let frame = 0
  let wakeUp = 0
  let frameTime = 0
  let leaving = -1
  function loop(now: number): void {
    frame = 0
    if (!layout) return
    const passed = Math.min(0.05, Math.max(0, (now - frameTime) / 1000))
    frameTime = now
    if (leaving >= 0) {
      leaving += passed
      drawDay(null, leaving)
      if (leaving < 0.75) frame = window.requestAnimationFrame(loop)
      return
    }
    if (!playing) return
    clock += passed
    if (phase === 'entering') entranceStep()
    else liveStep()
    if (phase === 'entering' || flying.length || described) frame = window.requestAnimationFrame(loop)
    else if (hourly[NOW_HOUR].orders.length < lane.capacity) {
      wakeUp = window.setTimeout(() => {
        wakeUp = 0
        clock = Math.max(clock, nextAt)
        run()
      }, Math.max(0, nextAt - clock) * 1000)
    }
  }
  function run(): void {
    if (frame || wakeUp) return
    frameTime = window.performance.now()
    frame = window.requestAnimationFrame(loop)
  }
  function halt(): void {
    window.cancelAnimationFrame(frame)
    window.clearTimeout(wakeUp)
    frame = wakeUp = 0
  }

  /* ---------- godziny: najechanie, dotyk, klawiatura ---------- */
  /** Miejsce podpisu wskazanej godziny, w pikselach CSS względem sceny. */
  interface ValueBox { hour: number, x: number, y: number, width: number, height: number }
  let valueBox: ValueBox | null = null
  function hourText(hour: number): string {
    const { average, orders, amount } = hourly[hour]
    return hour > NOW_HOUR ? `średnio ${average}${NBSP}${ordersWord(average)}` : `${formatNumber(orders.length)}${NBSP}${ordersWord(orders.length)} · ${formatAmount(amount)}`
  }
  function labelHour(hour: number): void {
    hours.children[hour - layout.from]?.setAttribute('aria-label', `${fullHour(hour)}, ${hourText(hour)}`)
  }
  function layOutHours(): void {
    setPixels(hours, '--hour-width', layout.step / layout.dpr)
    setPixels(hours, '--hours-left', -(layout.step - layout.group) / 2 / layout.dpr)
    if (hours.children.length !== layout.to - layout.from + 1) {
      hours.textContent = ''
      for (let hour = layout.from; hour <= layout.to; hour++) {
        const button = createElement('button')
        button.type = 'button'
        button.setAttribute('data-hour', String(hour))
        button.tabIndex = hour === NOW_HOUR ? 0 : -1 // jeden przystanek klawisza Tab, dalej strzałki
        hours.append(button)
      }
    }
    for (let hour = layout.from; hour <= layout.to; hour++) labelHour(hour)
  }
  function point(hour: number | null): void {
    if (hour === pointed && hour !== NOW_HOUR) return
    if (!layout || leaving >= 0) return
    pointed = hour
    valueBox = null
    if (hour !== null) {
      pointedOnAxis.textContent = fullHour(hour)
      setPixels(pointedOnAxis, '--x', Math.min(layout.x[hour] - layout.left, layout.right - layout.left - pointedOnAxis.offsetWidth * layout.dpr) / layout.dpr)
      value.textContent = hourText(hour)
      valueBox = placeValue(hour)
      setPixels(value, '--x', valueBox.x)
      setPixels(value, '--y', valueBox.y)
    }
    scene.classList.toggle('is-browsing', hour !== null)
    scene.classList.toggle('is-browsing-now', hour === NOW_HOUR)
    stage.hold(hour !== null)
    if (!stage.hasMotion()) drawStill()
    else if (phase === 'living') drawFlight()
    dim()
  }
  /** Najniższe wolne miejsce nad słupkiem: nie na sąsiednich kropkach, nie na napisach i nie na torze. */
  function placeValue(hour: number): ValueBox {
    const { dpr, group } = layout
    const width = value.offsetWidth
    const height = value.offsetHeight
    const obstacles = textBoxes()
    let best: ValueBox | null = null
    const left = layout.x[hour] / dpr
    const right = (layout.x[hour] + group) / dpr
    const min = hour > NOW_HOUR ? (layout.x[NOW_HOUR] + group) / dpr + 8 : layout.left / dpr
    const max = hour < NOW_HOUR ? layout.x[NOW_HOUR] / dpr - 8 : layout.right / dpr
    for (const wanted of [(left + right - width) / 2, left, right - width]) {
      const x = Math.round(Math.min(max - width, Math.max(min, wanted)))
      let y = Infinity
      for (let i = layout.from; i <= layout.to; i++) if ((layout.x[i] + group) / dpr > x - 4 && layout.x[i] / dpr < x + width + 4) y = Math.min(y, peak(i) / dpr - height - 12)
      for (const box of obstacles) if (box.right > x - 8 && box.left < x + width + 8 && box.bottom > y - 6 && box.top < y + height + 4) y = box.top - height - 8
      if (!best || y > best.y + 0.5) best = { hour, x, y: Math.round(y), width, height }
    }
    return best!
  }
  function drawValueLine(box: ValueBox): void {
    const { dpr } = layout
    const middle = layout.x[box.hour] + layout.group / 2
    const x = Math.round(Math.max((box.x + 1) * dpr, Math.min((box.x + box.width - 1) * dpr, middle)))
    const y = Math.round((box.y + box.height + 1) * dpr)
    const bottom = peak(box.hour) - 4 * dpr
    day.fillStyle = mix(colors.ink)
    if (bottom > y) day.fillRect(x, y, layout.line, bottom - y)
  }
  function hourFrom(event: Event): number | null {
    const button = (event.target as Element).closest('[data-hour]')
    return button ? Number(button.getAttribute('data-hour')) : null
  }
  const READING_TIME = 6000
  let byMouse = false
  let restTimer = 0
  // dopiero ruch myszy: gdy scena wjeżdża pod nieruchomy kursor, nikt nie czyta wykresu, a wstrzymane przejście stałoby bez końca
  hours.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return
    const hour = hourFrom(event)
    if (hour !== pointed) point(hour)
    if (pointed === null) return
    stage.hold(true)
    window.clearTimeout(restTimer)
    restTimer = window.setTimeout(() => stage.hold(false), READING_TIME) // mysz leży: godzina zostaje na ekranie, a sceny idą dalej
  })
  hours.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return
    window.clearTimeout(restTimer)
    point(null)
  })
  hours.addEventListener('pointerdown', (event) => { byMouse = event.pointerType === 'mouse' })
  hours.addEventListener('click', (event) => { if (!byMouse && event.detail) point(hourFrom(event) === pointed ? null : hourFrom(event)) })
  hours.addEventListener('focusin', (event) => {
    if (!(event.target as Element).matches(':focus-visible')) return
    window.clearTimeout(restTimer)
    point(hourFrom(event))
  })
  hours.addEventListener('focusout', () => point(null))
  document.addEventListener('pointerdown', (event) => { if (pointed !== null && !hours.contains(event.target as Node)) point(null) })
  hours.addEventListener('keydown', (event) => {
    const hour = hourFrom(event)!
    if (event.key === 'Escape') point(null)
    const next = { ArrowLeft: hour - 1, ArrowRight: hour + 1, Home: layout.from, End: layout.to }[event.key]
    if (next === undefined || next < layout.from || next > layout.to) return
    event.preventDefault()
    ;(event.target as HTMLElement).tabIndex = -1
    const button = hours.children[next - layout.from] as HTMLElement
    button.tabIndex = 0
    button.focus()
  })

  function clear(): void {
    halt()
    if (dimFrame) {
      window.cancelAnimationFrame(dimFrame)
      dimFrame = 0
    }
    pointed = null
    stage.hold(false) // wskazana godzina znika bez zjechania kursorem, więc nikt inny nie puściłby przejścia
    valueBox = null
    leaving = -1
    flying = []
    described = null
    wave = 0
    clock = 0
    dimming = new Array<number>(24).fill(0)
    dimmingGoal = dimming
    scene.classList.remove('is-browsing', 'is-browsing-now')
    callout.style.setProperty('--opacity', '0')
    refill()
    readColors()
    layOut()
  }

  return {
    duration: 9400,
    enter() {
      clear()
      phase = 'entering'
      planEntrance()
      showTotal({ orders: 0, amount: 0 })
      drawDay(0)
      drawLane([], null, 0)
    },
    entering: () => phase === 'entering',
    leave() {
      halt()
      if (pointed !== null) point(null)
      flying = []
      described = null
      drawLane([], null, 0)
      leaving = 0
      playing = false
      run()
      return 620
    },
    play(on) {
      playing = on
      if (on) run()
      else if (leaving < 0) halt()
    },
    still() {
      clear()
      phase = 'living'
      nextAt = 0.3
      preview ??= nextOrder()
      if (today[today.length - 1] === preview) today.pop()
      refill()
      placeCallout(preview)
      drawDay(null)
      showTotal()
      drawStill()
    },
    measure() {
      if (!layout) return
      if (pointed !== null) point(null)
      layOut()
      if (!stage.hasMotion()) {
        if (preview) placeCallout(preview)
        drawDay(null)
        drawStill()
        return
      }
      if (phase === 'entering') {
        planEntrance()
        entranceStep()
        return
      }
      if (described) placeCallout(described.flight.order)
      drawDay(null)
      drawFlight()
    },
  }
}
