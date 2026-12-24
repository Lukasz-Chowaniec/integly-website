import { join, resolve } from 'node:path'
import { defineConfig } from 'vite'
import { contentSecurityPolicy } from './build/csp.ts'
import { outputDirectory } from './build/settings.ts'
import { site } from './build/site.ts'

const root = import.meta.dirname

// Do core idzie tylko ten jeden adres. Nagłówek Host zostaje z przeglądarki, bo core porównuje z nim Origin.
const proxy = { '^/website/v1/messages$': { target: process.env.CORE_ORIGIN ?? 'http://127.0.0.1:8100', changeOrigin: false } }

// Port z rejestru `_agents/PORTY.md` (blok Integly).
const address = { host: '127.0.0.1', port: 5167, strictPort: true }

export default defineConfig(({ command }) => ({
  root,
  appType: 'mpa',
  // poza node_modules, bo drzewa robocze mają je wspólne przez dowiązanie
  cacheDir: join(root, '.cache/vite'),
  plugins: [site()],

  // DEV w LAN: nginx na .27 → 127.0.0.1:5167. Tylko loopback, bo serwer Vite wystawiony do sieci pozwala wykonać kod (GHSA-p4f5-76q4-ffq7).
  server: {
    ...address,
    allowedHosts: ['dev.website.integly.lan'],
    // odświeżanie na żywo potrzebuje stylów w treści i połączenia ws; zbudowana strona nie
    headers: { 'Content-Security-Policy': contentSecurityPolicy({ 'style-src': ["'unsafe-inline'"], 'connect-src': ['ws:'] }) },
    proxy,
  },
  // bez cors Vite nie dodaje „Vary: Origin”, przez który Safari pobiera krój dwa razy; serwery też go nie wysyłają
  preview: { ...address, headers: { 'Content-Security-Policy': contentSecurityPolicy() }, cors: false, proxy },

  build: {
    // próby budują do własnego katalogu z SITE_DIST, żeby nie nadpisać dist/ przygotowanego do wydania
    outDir: command === 'build' ? outputDirectory(resolve(root, process.env.SITE_DIST ?? 'dist')) : resolve(root, process.env.SITE_DIST ?? 'dist'),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    // arkusze używają nowych funkcji CSS z własnymi wartościami zastępczymi, więc zostają zapisane tak, jak są
    cssTarget: 'esnext',
    modulePreload: { polyfill: false },
  },
}))
