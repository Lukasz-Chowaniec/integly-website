import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { outputDirectory, readSettings } from '../../../build/settings.ts'

describe('ustawienia', () => {
  it('serwer deweloperski działa bez żadnej zmiennej', () => {
    expect(readSettings({}, 'serve')).toEqual({ forms: 'all', production: false, label: '[DEV] ', documentsDate: null })
  })

  it('tylko produkcja nie ma oznaczenia w tytule', () => {
    const labelOf = (environment: string) => readSettings({ VITE_FORMS: 'all', VITE_APP_ENV: environment, VITE_DOCUMENTS_DATE: '2027-01-05' }, 'build').label
    expect(['', 'development', 'staging', 'production'].map(labelOf)).toEqual(['[DEV] ', '[DEV] ', '[STAGING] ', ''])
  })
})

describe('katalog wyniku', () => {
  let directory: string
  beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'strona-')) })
  afterEach(() => rmSync(directory, { recursive: true, force: true }))

  it('może być pusty, z poprzednim wynikiem albo z tym, co zostało po przerwanym budowaniu', () => {
    expect(outputDirectory(directory)).toBe(directory)
    expect(outputDirectory(join(directory, 'nowy'))).toBe(join(directory, 'nowy'))
    writeFileSync(join(directory, 'share.png'), '')
    expect(outputDirectory(directory)).toBe(directory)
  })

  it('z cudzymi plikami nie zostanie wyczyszczony', () => {
    writeFileSync(join(directory, 'notatki.txt'), 'ważne')
    expect(() => outputDirectory(directory)).toThrow('nie jest wynikiem budowania strony')
  })
})
