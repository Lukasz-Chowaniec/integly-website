import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { PAGES, pagesFor } from '../../../build/pages.ts'
import { buildSite, DOCUMENTS_VERSION, type BuiltSite } from './build-site.ts'

const DOCUMENT_PAGES = ['polityka-prywatnosci/index.html', 'zasady-zgloszen/index.html']
const LISTED = PAGES.filter((page) => page.address !== null && !page.previousVersion)
const DATE_AND_VERSION = `5\u00a0stycznia\u00a02027\u00a0r.\u00a0Wersja\u00a0${DOCUMENTS_VERSION}.`

let production: BuiltSite
let contact: BuiltSite
let none: BuiltSite
let development: BuiltSite

const pagesOf = (site: BuiltSite) => pagesFor(site === none || site === development ? 'none' : 'all')

const parse = (site: BuiltSite, file: string) => new DOMParser().parseFromString(site.text(file), 'text/html')
const meta = (document: Document, name: string) => document.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute('content') ?? null

beforeAll(async () => {
  ;[production, contact, none, development] = await Promise.all([
    buildSite({ VITE_APP_ENV: 'production', VITE_FORMS: 'all', VITE_DOCUMENTS_DATE: '2027-01-05' }),
    buildSite({ VITE_APP_ENV: 'production', VITE_FORMS: 'contact', VITE_DOCUMENTS_DATE: '2027-01-05' }),
    buildSite({ VITE_APP_ENV: 'production', VITE_FORMS: 'none', VITE_DOCUMENTS_DATE: '2027-01-05' }),
    buildSite({ VITE_FORMS: 'none' }),
  ])
  for (const site of [production, contact, none, development]) expect(site.code, site.output).toBe(0)
}, 120_000)

/** Odnośniki wewnętrzne, które prowadzą donikąd: brak podstrony, pliku albo miejsca na podstronie. */
function deadLinks(site: BuiltSite): string[] {
  return pagesOf(site).flatMap(({ file, address }) =>
    [...parse(site, file).querySelectorAll('a[href]')].flatMap((link) => {
      const href = link.getAttribute('href')!
      const url = new URL(href, `https://integly.pl${address ?? '/obcy/adres/'}`)
      if (url.origin !== 'https://integly.pl') return []
      const target = href.startsWith('#') ? file : pagesOf(site).find((page) => page.address === url.pathname)?.file
      return target && (!url.hash || parse(site, target).getElementById(url.hash.slice(1))) ? [] : [`${file}: ${href}`]
    }))
}

describe('gotowy HTML', () => {
  it('nie ma komentarzy, znaczników ani stylów i skryptów w treści', () => {
    for (const site of [production, contact, none]) for (const { file } of pagesOf(site)) {
      const html = site.text(file)
      expect(html, file).not.toMatch(/<!--|{{|}}|\[SIP-|\[data wydania\]|<style|\sstyle=|\son\w+=|"data:/i)
      for (const script of parse(site, file).querySelectorAll('script')) expect(script.hasAttribute('src') || script.type === 'application/ld+json', file).toBe(true)
    }
  })

  it('każdy odnośnik wewnętrzny prowadzi do istniejącego miejsca', () => {
    expect(deadLinks(production)).toEqual([])
    expect(deadLinks(contact)).toEqual([])
    expect(deadLinks(none)).toEqual([])
  })

  it('arkusz dla przeglądarek bez skryptów stoi tylko w <noscript>', () => {
    const [sheet] = [...production.files.keys()].filter((file) => file.includes('no-script'))
    expect(production.text('index.html').replace(/<noscript>[\s\S]*?<\/noscript>/g, '')).not.toContain(sheet)
    expect(production.text('index.html')).toContain(`href="/${sheet}"`)
  })
})

describe('dane firmy', () => {
  const COMPANY = /Chowaniec|Wapienick|547-?016-?06-?89|070506720|[\w.+-]+@[\w-]+\.\w/

  it('stoją w ostatnim punkcie obu dokumentów, takie same', () => {
    const blocks = DOCUMENT_PAGES.map((file) => [...parse(production, file).querySelectorAll('.document__company > p')].slice(1).map((p) => p.innerHTML).join('\n'))
    expect(blocks[0]).toBe(blocks[1])
    expect(blocks[0]).toMatch(/Chowaniec[\s\S]*547-016-06-89[\s\S]*contact@integly\.pl/)
  })

  it('nie ma ich nigdzie indziej: na innych podstronach, w <head>, w skryptach ani w opisie paczki', () => {
    for (const site of [production, contact, none]) for (const file of site.files.keys()) {
      if (!/\.(html|js|css|txt|xml|svg)$/.test(file)) continue
      let text = site.text(file)
      if (/^(polityka-prywatnosci|zasady-zgloszen)\//.test(file)) text = text.replace(/<section class="document__company">[\s\S]*?<\/section>/, '')
      expect(text.match(COMPANY)?.[0], file).toBeUndefined()
    }
    expect(readFileSync(join(import.meta.dirname, '../../../package.json'), 'utf8')).not.toMatch(/Chowaniec|@integly\.pl/)
  })
})

describe('data i wersja dokumentów', () => {
  it('data jest zapisana słownie, z twardymi spacjami, i nie ma po niej drugiej kropki', () => {
    expect(parse(production, DOCUMENT_PAGES[0]).querySelector('.document__version')?.textContent).toBe(`Obowiązuje od ${DATE_AND_VERSION}`)
    expect(parse(production, DOCUMENT_PAGES[1]).querySelector('.document__version')?.textContent).toBe(`Obowiązują od ${DATE_AND_VERSION}`)
  })

  it('numer wersji z tekstu dostają oba formularze i oba potwierdzenia', () => {
    const document = parse(production, 'index.html')
    expect([...document.querySelectorAll('form')].map((form) => form.dataset.documentsVersion)).toEqual([DOCUMENTS_VERSION, DOCUMENTS_VERSION])
    const receipts = [...document.querySelectorAll('.receipt .print-only')].map((note) => note.textContent)
    expect(receipts).toHaveLength(2)
    for (const receipt of receipts) expect(receipt).toContain(`Obowiązują od ${DATE_AND_VERSION}Polityka prywatności. Obowiązuje od ${DATE_AND_VERSION}`)
  })

  it('wydana wcześniej polityka zostaje pod stałym adresem, poza wyszukiwarkami, z odnośnikami w obie strony', () => {
    const previous = parse(production, 'polityka-prywatnosci/1/index.html')
    expect(previous.querySelector('.document__version')?.textContent).toMatch(/^Obowiązuje od 24\sgrudnia\s2026\sr\.\sWersja\s1\.$/)
    expect(previous.querySelector('.document__body')?.textContent).toContain('Strona nie ma formularzy')
    expect(previous.querySelector('.document__top a')?.getAttribute('href')).toBe('/polityka-prywatnosci/')
    expect(meta(previous, 'robots')).toBe('noindex')
    expect(parse(production, DOCUMENT_PAGES[0]).querySelector('.document__body a[href="/polityka-prywatnosci/1/"]')).not.toBeNull()
  })

  it('nowy numer wpisany w obu dokumentach trafia do formularzy', async () => {
    const site = await buildSite({ VITE_FORMS: 'contact' }, (change) => {
      for (const name of ['polityka-prywatnosci', 'zasady-zgloszen']) change(`src/documents/${name}.md`, /Wersja \d+\./, 'Wersja 99.')
    })
    expect(parse(site, 'index.html').querySelector('form')?.dataset.documentsVersion).toBe('99')
  }, 60_000)
})

describe('stany formularzy', () => {
  const texts = (site: BuiltSite) => pagesOf(site).map(({ file }) => site.text(file)).join('\n')

  it('all: zgłoszenie do testów i kontakt', () => {
    const document = parse(production, 'index.html')
    expect([...document.querySelectorAll('form')].map((form) => form.dataset.topic)).toEqual(['beta_test', 'contact'])
    expect(texts(production)).toContain('Trwają zapisy')
    for (const { file } of PAGES) expect(parse(production, file).querySelectorAll('.header a')).toHaveLength(3)
  })

  it('contact: sam kontakt, bez śladu zapisów', () => {
    const document = parse(contact, 'index.html')
    expect([...document.querySelectorAll('form')].map((form) => form.dataset.topic)).toEqual(['contact'])
    expect(document.getElementById('zgloszenie')).toBeNull()
    expect(texts(contact)).not.toMatch(/Trwają zapisy|#zgloszenie|Zgłoś<|beta-/)
    for (const { file } of PAGES) expect(parse(contact, file).querySelectorAll('.header a')).toHaveLength(2)
  })

  it('contact: reguł i zdań zapisów nie ma też w skryptach', () => {
    const scripts = (site: BuiltSite) => [...site.files.keys()].filter((file) => file.endsWith('.js')).map((file) => site.text(file)).join('\n')
    const beta = /zgłoszeni|NIP|Brak nazwy firmy|postalCode/i
    expect(scripts(production)).toMatch(beta)
    expect(scripts(contact)).not.toMatch(beta)
  })

  it('none: bez formularzy i bez przycisków do nich', () => {
    const document = parse(none, 'index.html')
    expect(document.querySelectorAll('form, #zgloszenie, #kontakt')).toHaveLength(0)
    for (const { file } of pagesOf(none)) expect(parse(none, file).querySelectorAll('.header a')).toHaveLength(1)
    expect(texts(none)).not.toMatch(/Trwają zapisy|zgłosze|zgloszen|Zgłoś|beta-|#kontakt/i)
    const scripts = [...none.files.keys()].filter((file) => file.endsWith('.js')).map((file) => none.text(file)).join('\n')
    expect(scripts).not.toMatch(/website\/v1|attemptId|Brak adresu/)
  })

  it('none: krótka polityka z własnym numerem zamiast pełnej, bez zasad zgłoszeń', () => {
    expect([...none.files.keys()].filter((file) => file.endsWith('.html')).sort()).toEqual(['404.html', 'index.html', 'polityka-prywatnosci/index.html'])
    const policy = parse(none, 'polityka-prywatnosci/index.html')
    for (const file of ['index.html', 'polityka-prywatnosci/index.html']) expect(meta(parse(none, file), 'robots')).toBeNull()
    expect(policy.querySelector('.document__body')?.textContent).toContain('Strona nie ma formularzy')
    expect(policy.querySelector('.document__version')?.textContent).toMatch(/^Obowiązuje od 5\u00a0stycznia\u00a02027\u00a0r\.\u00a0Wersja\u00a0\d+\.$/)
    expect(policy.querySelector('.document__version')?.textContent).not.toContain(DATE_AND_VERSION)
    expect(policy.querySelector('.document__company')?.textContent).toMatch(/Chowaniec[\s\S]*547-016-06-89[\s\S]*contact@integly\.pl/)
    expect(none.text('sitemap.xml').match(/<loc>[^<]*/g)).toEqual(['<loc>https://integly.pl/', '<loc>https://integly.pl/polityka-prywatnosci/'])
  })

  it('none: odnośnik w stopce mówi też o kontakcie, bo innego do niego nie ma', () => {
    const labels = (site: BuiltSite) => [...parse(site, 'index.html').querySelectorAll('.footer a')].map((link) => link.textContent)
    expect(labels(none)).toEqual(['Polityka prywatności', 'Dane firmy i\u00a0kontakt'])
    for (const site of [production, contact]) expect(labels(site)).toEqual(['Polityka prywatności', 'Zasady zgłoszeń do\u00a0testów', 'Dane firmy'])
  })
})

describe('dane dla wyszukiwarek', () => {
  it('każda podstrona ma własny tytuł, opis, adres kanoniczny i kartę do udostępniania', () => {
    for (const { file, address, title } of LISTED) {
      const document = parse(production, file)
      const url = `https://integly.pl${address}`
      expect(document.documentElement.lang).toBe('pl')
      expect(document.title).toBe(title)
      expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(url)
      expect(meta(document, 'og:url')).toBe(url)
      expect(meta(document, 'og:title')).toBe(title)
      expect(meta(document, 'og:description')).toBe(meta(document, 'description'))
      expect(meta(document, 'og:image')).toBe('https://integly.pl/share.png')
      expect(meta(document, 'twitter:card')).toBe('summary_large_image')
      expect(meta(document, 'robots')).toBeNull()
    }
    for (const of of ['title', 'description'] as const) expect(new Set(PAGES.map((page) => page[of])).size).toBe(PAGES.length)
  })

  it('strona 404 ma zakaz indeksowania i nie ma adresu kanonicznego', () => {
    const document = parse(production, '404.html')
    expect(meta(document, 'robots')).toBe('noindex')
    expect(document.querySelector('link[rel="canonical"], meta[property^="og:"]')).toBeNull()
  })

  it('dane strukturalne mówią tylko: nazwa, adres, język i opis', () => {
    for (const [site, ending] of [[production, ' Trwają zapisy do testów zamkniętych.'], [contact, '']] as const) {
      expect(JSON.parse(parse(site, 'index.html').querySelector('script[type="application/ld+json"]')!.textContent)).toEqual({
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'Integly',
        url: 'https://integly.pl/',
        inLanguage: 'pl',
        description: `Integly to nowy system do zarządzania sprzedażą w sklepach internetowych i na platformach marketplace.${ending}`,
      })
    }
    for (const { file } of PAGES.slice(1)) expect(production.text(file)).not.toContain('ld+json')
  })

  it('produkcja ma robots.txt i mapę strony z adresem każdej podstrony, bez 404', () => {
    expect(production.text('robots.txt')).toBe('User-agent: *\nAllow: /\n\nSitemap: https://integly.pl/sitemap.xml\n')
    const sitemap = new DOMParser().parseFromString(production.text('sitemap.xml'), 'application/xml')
    expect([...sitemap.querySelectorAll('loc')].map((loc) => loc.textContent)).toEqual(LISTED.map(({ address }) => `https://integly.pl${address}`))
  })

  it('poza produkcją tytuł ma oznaczenie, wszystko ma noindex i nie ma mapy strony', async () => {
    for (const { file } of pagesOf(development)) {
      const document = parse(development, file)
      expect(document.title).toMatch(/^\[DEV\] /)
      expect(meta(document, 'robots')).toBe('noindex')
    }
    expect(development.files.has('sitemap.xml')).toBe(false)
    // robot musi móc wejść, żeby przeczytać noindex
    expect(development.text('robots.txt')).toBe('User-agent: *\nAllow: /\n')
  })

  it('każdy film ma mniej niż 2 MiB', () => {
    // WebKit na Linuksie przy większym pliku czeka z przewinięciem, aż film dojdzie w pobliże końca, i przez pół minuty stoi cała strona
    const films = [...production.files].filter(([file]) => /\.(mp4|webm)$/.test(file))
    expect(films).toHaveLength(4)
    for (const [file, film] of films) expect(film.length, file).toBeLessThan(2 * 1024 * 1024)
  })

  it('obraz do udostępniania ma 1200 × 630 i mieści się w 300 kB', () => {
    const image = production.files.get('share.png')!
    expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([1200, 630])
    expect(image.length).toBeLessThan(300_000)
  })
})
