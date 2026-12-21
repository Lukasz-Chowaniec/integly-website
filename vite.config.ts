import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

// Port z rejestru `_agents/PORTY.md` (blok Integly). Każda strona ma własny plik HTML, więc `dist/` nie wymaga przepisywania adresów na serwerze.
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  if (command === 'build' && !env.VITE_PANEL_URL) {
    throw new Error('VITE_PANEL_URL is required to build the website (see .env.example).')
  }

  return {
    plugins: [vue()],
    appType: 'mpa',
    // DEV w LAN (standard nazw 2026-11-15): nginx na .27 → 127.0.0.1:5167. Tylko loopback — serwer Vite wystawiony do sieci = GHSA-p4f5-76q4-ffq7 (audyt 2026-12-21).
    server: { host: '127.0.0.1', port: 5167, strictPort: true, allowedHosts: ['dev.website.integly.lan'] },
    preview: { host: '127.0.0.1', port: 5167, strictPort: true },
    build: {
      rollupOptions: {
        input: {
          home: resolve(__dirname, 'index.html'),
          features: resolve(__dirname, 'features/index.html'),
          pricing: resolve(__dirname, 'pricing/index.html'),
        },
      },
    },
  }
})
