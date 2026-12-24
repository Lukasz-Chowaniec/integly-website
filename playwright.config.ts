import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

// Port z bloku Integly (`_agents/PORTY.md`); drzewa robocze podają własny.
const port = Number(process.env.PLAYWRIGHT_PORT ?? 4167)
const baseURL = `http://127.0.0.1:${port}`

// Playwright nie ma Firefoksa i WebKita dla Ubuntu 26.04; działają wydania dla 24.04, ale trzeba o nich powiedzieć procesom testów.
if (process.platform === 'linux' && /^VERSION_ID="?26\.04"?$/m.test(readFileSync('/etc/os-release', 'utf8'))) {
  process.env.PLAYWRIGHT_HOST_PLATFORM_OVERRIDE ??= 'ubuntu24.04-x64'
  process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS ??= '1'
}

// Testy pracują na zbudowanej stronie z polityką CSP jak na serwerach, a nie na serwerze deweloperskim.
export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results',
  timeout: 30_000,
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: `npx vite build && npx vite preview --port ${port}`,
    url: baseURL,
    env: {
      SITE_DIST: process.env.SITE_DIST ?? join(import.meta.dirname, '.cache/e2e'),
      // wszystkie zmienne wprost, żeby ustawienia wydania z pliku .env nie zmieniały wyniku testów
      VITE_FORMS: 'all',
      VITE_APP_ENV: 'development',
      VITE_DOCUMENTS_DATE: '',
      // testy podstawiają odpowiedzi core w przeglądarce; gdyby któryś zapomniał, zapytanie i tak nie dojdzie do prawdziwego
      CORE_ORIGIN: 'http://127.0.0.1:9',
    },
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
