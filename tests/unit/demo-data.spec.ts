import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as demo from '../../src/scripts/demo-data'
import { formatNumber } from '../../src/scripts/polish'

beforeEach(() => demo.restart())

/** Suma po godzinach i po kanałach musi dać dokładnie całość. */
function expectConsistentSums(): void {
  const total = demo.summarize(demo.today)
  const add = (parts: demo.Summary[]) => ({ orders: parts.reduce((sum, part) => sum + part.orders, 0), amount: parts.reduce((sum, part) => sum + part.amount, 0) })
  expect(add(Array.from({ length: 24 }, (_, hour) => demo.summarize(demo.today.filter((order) => order.hour === hour))))).toEqual(total)
  expect(add(demo.CHANNELS.map(({ id }) => demo.summarize(demo.today.filter((order) => order.channel === id))))).toEqual(total)
}

describe('dane przykładowe', () => {
  it('suma godzin i kanałów równa się całości, także po dopisaniu zamówień', () => {
    expectConsistentSums()
    for (let i = 0; i < 200; i++) demo.nextOrder()
    expectConsistentSums()
  })

  it('zaczynają się zawsze od tych samych liczb', () => {
    expect(demo.summarize(demo.today)).toEqual({ orders: 1045, amount: 32407692 })
    expect(demo.averages).toHaveLength(24)
  })

  it('zgadzają się z liczbami wpisanymi w HTML', () => {
    const partial = (name: string) => readFileSync(join(import.meta.dirname, `../../src/partials/${name}.html`), 'utf8').replaceAll('&nbsp;', '\u00a0')
    const { orders, amount } = demo.summarize(demo.today)
    expect(partial('hero')).toContain(`<b data-orders>${formatNumber(orders)}</b> <span data-orders-word>${demo.ordersWord(orders)}</span>`)
    expect(partial('hero')).toContain(`<b data-amount>${demo.formatAmount(amount, true)}</b>`)
    // opłacalność: sprzedaż na Allegro bez VAT 23%, z niej 61% kosztu towaru i 14% opłat; te same udziały mają kropki obok
    const sales = Math.round(demo.summarize(demo.today.filter((order) => order.channel === 'allegro')).amount / 1.23 / 100)
    const cost = Math.round(sales * 0.61), fees = Math.round(sales * 0.14)
    const shown = [...partial('features').matchAll(/<dd>([\d\u00a0]+)\u00a0zł<\/dd>/g)].map(([, value]) => value)
    expect(shown).toEqual([sales, cost, fees, sales - cost - fees].map(formatNumber))
  })

  it('są takie same przy każdym otwarciu strony', async () => {
    vi.resetModules()
    const again = await import('../../src/scripts/demo-data')
    expect(again.today).not.toBe(demo.today)
    expect(again.today).toEqual(demo.today)
    expect(again.averages).toEqual(demo.averages)
    for (let i = 0; i < 50; i++) expect(again.nextOrder()).toEqual(demo.nextOrder())
  })

  it('nowy obieg scen zaczyna się od tego samego stanu i tych samych kolejnych zamówień', () => {
    const start = structuredClone(demo.today)
    const first = Array.from({ length: 30 }, () => demo.nextOrder())
    const clock = { ...demo.NOW }
    demo.restart()
    expect(demo.today).toEqual(start)
    expect(demo.NOW).toEqual({ hour: 19, minute: 42 })
    expect(Array.from({ length: 30 }, () => demo.nextOrder())).toEqual(first)
    expect(demo.NOW).toEqual(clock)
  })

  it('zamówienia są ułożone w czasie i kolejno ponumerowane', () => {
    for (let i = 0; i < 100; i++) demo.nextOrder()
    demo.today.slice(1).forEach((order, i) => {
      const before = demo.today[i]
      expect(order.hour * 60 + order.minute).toBeGreaterThanOrEqual(before.hour * 60 + before.minute)
      expect(order.number).toBe(before.number + 1)
    })
    expect(demo.today.at(-1)!.hour).toBe(demo.NOW.hour)
  })

  it('liczby, kwoty i słowa mają polski zapis', () => {
    expect(formatNumber(1053)).toBe('1\u00a0053')
    expect(formatNumber(999)).toBe('999')
    expect(demo.formatAmount(128400)).toBe('1\u00a0284,00\u00a0zł')
    expect(demo.formatAmount(32407692, true)).toBe('324\u00a0077\u00a0zł')
    expect(demo.formatTime({ hour: 9, minute: 5 })).toBe('09:05')
    expect([1, 2, 5, 12, 22, 1053, 1045].map(demo.ordersWord)).toEqual(['zamówienie', 'zamówienia', 'zamówień', 'zamówień', 'zamówienia', 'zamówienia', 'zamówień'])
    expect(demo.channelLabel('shopleo')).toBe('Shopleo, w\u00a0testach')
    expect(demo.channelLabel('allegro')).toBe('Allegro')
  })
})
