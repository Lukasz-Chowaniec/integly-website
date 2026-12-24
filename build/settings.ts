import { existsSync, readdirSync } from 'node:fs'

export type Forms = 'all' | 'contact' | 'none'

export interface Settings {
  /** all: zgłoszenie do testów i kontakt; contact: sam kontakt; none: bez formularzy */
  forms: Forms
  production: boolean
  /** początek tytułu karty, np. „[DEV] ”; na produkcji pusty */
  label: string
  /** od kiedy obowiązują dokumenty, RRRR-MM-DD */
  documentsDate: string | null
}

/** Wartości VITE_APP_ENV i oznaczenia w tytule. */
const LABELS: Record<string, string> = { development: '[DEV] ', staging: '[STAGING] ', production: '' }

const isForms = (value: string): value is Forms => ['all', 'contact', 'none'].includes(value)

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** Ustawienia ze zmiennych środowiska. Serwer deweloperski działa bez nich; budowanie woli się przerwać, niż zgadywać. */
export function readSettings(env: Record<string, string | undefined>, command: 'build' | 'serve'): Settings {
  const forms = env.VITE_FORMS || (command === 'serve' ? 'all' : '')
  const environment = env.VITE_APP_ENV || 'development'
  const production = environment === 'production'
  const documentsDate = env.VITE_DOCUMENTS_DATE || null
  if (!forms) throw new Error('Brak VITE_FORMS. Podaj all (oba formularze), contact (sam kontakt) albo none (bez formularzy).')
  if (!isForms(forms)) throw new Error(`VITE_FORMS ma wartość „${forms}”. Dozwolone są tylko: all, contact, none.`)
  if (!Object.hasOwn(LABELS, environment)) throw new Error(`VITE_APP_ENV ma wartość „${environment}”. Dozwolone są tylko: ${Object.keys(LABELS).join(', ')}.`)
  if (documentsDate && !isDate(documentsDate)) throw new Error(`VITE_DOCUMENTS_DATE ma wartość „${documentsDate}”. Potrzebna jest prawdziwa data w zapisie RRRR-MM-DD.`)
  if (production && command === 'build') {
    if (!documentsDate) throw new Error('Brak VITE_DOCUMENTS_DATE. Produkcja wymaga daty, od której obowiązują dokumenty, w zapisie RRRR-MM-DD.')
    if (forms === 'none') throw new Error('Strona bez formularzy (VITE_FORMS=none) wymaga osobnej wersji dokumentów, a jej nie ma. Produkcji w tym stanie nie można zbudować.')
  }
  return { forms, production, label: LABELS[environment], documentsDate }
}

/** Warunki {{#beta}}…{{/beta}} i {{#contact}}…{{/contact}} w szkieletach i częściach. */
export function conditionsFor({ forms }: Settings): Record<string, boolean> {
  return { beta: forms === 'all', contact: forms !== 'none' }
}

/**
 * Budowanie czyści katalog wyniku, więc pomyłka w SITE_DIST mogłaby skasować cudze pliki.
 * Po przerwanym budowaniu są w nim same pliki z public/, dlatego wystarczy też share.png.
 */
export function outputDirectory(directory: string): string {
  const isOurs = () => ['404.html', 'share.png'].some((file) => existsSync(`${directory}/${file}`))
  if (existsSync(directory) && readdirSync(directory).length > 0 && !isOurs()) {
    throw new Error(`Katalog ${directory} nie jest wynikiem budowania strony (nie ma w nim 404.html ani share.png), więc nie zostanie wyczyszczony. Sprawdź SITE_DIST.`)
  }
  return directory
}
