import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { expect, type BrowserContext, type Page } from '@playwright/test'

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const AXE_RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']

interface AxeResult { violations: { id: string; nodes: { target: string[]; failureSummary?: string }[] }[] }

/** axe bez niezgodności na całej stronie albo w jednym jej fragmencie. */
export async function expectAccessible(page: Page, selector = 'html'): Promise<void> {
  await page.evaluate(AXE)
  const violations = await page.evaluate(async ({ selector, rules }) => {
    document.querySelector(selector)!.scrollIntoView({ behavior: 'instant' }) // przyklejony nagłówek nie może zasłaniać badanych pól
    const { axe } = window as unknown as { axe: { run(context: string, options: object): Promise<AxeResult> } }
    const result = await axe.run(selector, { runOnly: rules })
    return result.violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target, failureSummary }) => `${target.join(' ')} ${failureSummary}`).join(' | ')}`)
  }, { selector, rules: AXE_RULES })
  expect(violations).toEqual([])
}

/**
 * Zbiera to, czego na stronie nie może być: błędy skryptów, cokolwiek w konsoli, naruszenia CSP, zapytania na zewnątrz i nieudane.
 * Trzeba zawołać przed otwarciem strony. expectedFailure: adres, którego odmowę wywołuje sam test.
 */
export async function watchPage(page: Page, expectedFailure = /^$/): Promise<string[]> {
  const problems: string[] = []
  const isExpected = (url: string) => expectedFailure.test(new URL(url, 'http://127.0.0.1').pathname)
  page.on('pageerror', (error) => problems.push(`błąd skryptu: ${error.message}`))
  page.on('console', (message) => {
    // odmowę serwera i połączenie zerwane przez test wypisuje sama przeglądarka; skrypt strony nie pisze w konsoli niczego
    if (/^Failed to load resource/.test(message.text()) && isExpected(message.location().url)) return
    const [, blocked] = message.text().match(/^Web Inspector blocked (\S+) from loading$/) ?? []
    if (blocked && isExpected(blocked)) return
    problems.push(`konsola (${message.type()}): ${message.text()}`)
  })
  page.on('request', (request) => {
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(new URL(request.url()).origin)) problems.push(`zapytanie na zewnątrz: ${request.url()}`)
  })
  page.on('response', (response) => {
    if (response.status() >= 400 && !isExpected(response.url())) problems.push(`${response.status()}: ${response.url()}`)
  })
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (event) => console.log(`CSP ${event.violatedDirective}: ${event.blockedURI}`)))
  return problems
}

/** Bez plików cookie, pamięci przeglądarki i service workera. */
export async function expectNothingStored(page: Page, context: BrowserContext): Promise<void> {
  expect(await context.cookies()).toEqual([])
  expect(await page.evaluate(async () => ({
    cookie: document.cookie,
    stored: localStorage.length + sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    workers: (await navigator.serviceWorker?.getRegistrations() ?? []).length,
  }))).toEqual({ cookie: '', stored: 0, databases: 0, workers: 0 })
}
