import { escapeHtml } from './html.ts'
import { pagesFor, type Page } from './pages.ts'
import type { Settings } from './settings.ts'

/** Adres kanoniczny jest zawsze adresem produkcji, także w kopii próbnej. */
export const ORIGIN = 'https://integly.pl'

const descriptionOf = (page: Page, { forms }: Settings) => [page.description, forms === 'all' && page.descriptionDuringBeta].filter(Boolean).join(' ')

/** Dane strony dla wyszukiwarek: tylko nazwa, adres, język i opis. Danych firmy tu nie ma, stoją wyłącznie w dokumentach. */
function structuredData(page: Page, settings: Settings): string {
  const data = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Integly', url: `${ORIGIN}/`, inLanguage: 'pl', description: descriptionOf(page, settings) }
  return JSON.stringify(data).replaceAll('<', '\\u003c')
}

/** Wartości znaczników z src/partials/head.html. */
export function headValues(page: Page, settings: Settings): Record<string, string> {
  return {
    title: escapeHtml(settings.label + page.title),
    description: escapeHtml(descriptionOf(page, settings)),
    origin: ORIGIN,
    url: `${ORIGIN}${page.address ?? '/'}`,
    'structured-data': structuredData(page, settings),
  }
}

/** listed: podstrona ma własny adres, więc można ją podać dalej; noindex: wyszukiwarka ma ją pominąć. */
export function headConditions(page: Page, { production }: Settings): Record<string, boolean> {
  return { listed: page.address !== null, noindex: !production || page.address === null || page.previousVersion === true }
}

/**
 * Pliki dla wyszukiwarek. Poza produkcją nie ma mapy strony, a robots.txt niczego nie zabrania:
 * robot, któremu zabroniono wejść, nie przeczytałby zakazu indeksowania z podstrony.
 */
export function filesForSearchEngines({ production, forms }: Settings): Record<string, string> {
  if (!production) return { 'robots.txt': 'User-agent: *\nAllow: /\n' }
  const addresses = pagesFor(forms).flatMap((page) => (page.address === null || page.previousVersion ? [] : [`  <url><loc>${ORIGIN}${page.address}</loc></url>\n`]))
  return {
    'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`,
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${addresses.join('')}</urlset>\n`,
  }
}
