import { join } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: join(import.meta.dirname, '.cache/vitest'),
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.spec.ts'],
    env: { VITE_FORMS: 'all' },
  },
})
