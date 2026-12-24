import { existsSync, readdirSync } from 'node:fs'

export type Forms = 'all' | 'contact' | 'none'

export interface Settings {
  /** all: zgłoszenie do testów i kontakt; contact: sam kontakt; none: bez formularzy */
  forms: Forms
  production: boolean
  /** od kiedy obowiązują dokumenty, RRRR-MM-DD */
  documentsDate: string | null
}

const isForms = (value: string): value is Forms => ['all', 'contact', 'none'].includes(value)

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** Ustawienia ze zmiennych środowiska. Serwer deweloperski działa bez nich; budowanie woli się przerwać, niż zgadywać. */
export function readSettings(env: Record<string, string | undefined>, command: 'build' | 'serve'): Settings {
  const forms = env.VITE_FORMS || (command === 'serve' ? 'all' : '')
  const production = env.VITE_APP_ENV === 'production'
  const documentsDate = env.VITE_DOCUMENTS_DATE || null
  if (!forms) throw new Error('Brak VITE_FORMS. Podaj all (oba formularze), contact (sam kontakt) albo none (bez formularzy).')
  if (!isForms(forms)) throw new Error(`VITE_FORMS ma wartość „${forms}”. Dozwolone są tylko: all, contact, none.`)
  if (documentsDate && !isDate(documentsDate)) throw new Error(`VITE_DOCUMENTS_DATE ma wartość „${documentsDate}”. Potrzebna jest prawdziwa data w zapisie RRRR-MM-DD.`)
  if (production && command === 'build') {
    if (!documentsDate) throw new Error('Brak VITE_DOCUMENTS_DATE. Produkcja wymaga daty, od której obowiązują dokumenty, w zapisie RRRR-MM-DD.')
    if (forms === 'none') throw new Error('Strona bez formularzy (VITE_FORMS=none) wymaga osobnej wersji dokumentów, a jej nie ma. Produkcji w tym stanie nie można zbudować.')
  }
  return { forms, production, documentsDate }
}

/** Warunki {{#beta}}…{{/beta}} i {{#contact}}…{{/contact}} w szkieletach i częściach. */
export function conditionsFor({ forms }: Settings): Record<string, boolean> {
  return { beta: forms === 'all', contact: forms !== 'none' }
}

/** Budowanie czyści katalog wyniku, więc pomyłka w SITE_DIST mogłaby skasować cudze pliki. */
export function outputDirectory(directory: string): string {
  if (existsSync(directory) && readdirSync(directory).length > 0 && !existsSync(`${directory}/404.html`)) {
    throw new Error(`Katalog ${directory} nie jest wynikiem budowania strony (nie ma w nim 404.html), więc nie zostanie wyczyszczony. Sprawdź SITE_DIST.`)
  }
  return directory
}
