// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { buildSite, DOCUMENTS_VERSION, type BuiltSite } from './build-site.ts'

const POLICY = 'src/documents/polityka-prywatnosci.md'
const SHORT_POLICY = 'src/documents/polityka-prywatnosci-bez-formularzy.md'
const RULES = 'src/documents/zasady-zgloszen.md'
const production = { VITE_APP_ENV: 'production', VITE_FORMS: 'all', VITE_DOCUMENTS_DATE: '2027-01-05' }

/** Po przerwaniu w katalogu mogą zostać pliki skopiowane z public/, ale żadna podstrona. */
const pages = (site: BuiltSite) => [...site.files.keys()].filter((file) => /\.(html|xml|txt)$/.test(file))

describe('budowanie przerywa się i mówi, co poprawić', { timeout: 60_000 }, () => {
  it.each([
    ['brak VITE_FORMS', {}, 'Brak VITE_FORMS. Podaj all (oba formularze), contact (sam kontakt) albo none (bez formularzy).'],
    ['nieznany stan formularzy', { VITE_FORMS: 'beta' }, 'VITE_FORMS ma wartość „beta”. Dozwolone są tylko: all, contact, none.'],
    ['nieznane środowisko', { VITE_FORMS: 'all', VITE_APP_ENV: 'prod' }, 'VITE_APP_ENV ma wartość „prod”. Dozwolone są tylko: development, staging, production.'],
    ['produkcja bez daty dokumentów', { VITE_FORMS: 'all', VITE_APP_ENV: 'production' }, 'Brak VITE_DOCUMENTS_DATE. Produkcja wymaga daty, od której obowiązują dokumenty, w zapisie RRRR-MM-DD.'],
    ['data w innym zapisie', { ...production, VITE_DOCUMENTS_DATE: '5.01.2027' }, 'VITE_DOCUMENTS_DATE ma wartość „5.01.2027”. Potrzebna jest prawdziwa data w zapisie RRRR-MM-DD.'],
    ['dzień, którego nie ma', { ...production, VITE_DOCUMENTS_DATE: '2027-02-30' }, 'VITE_DOCUMENTS_DATE ma wartość „2027-02-30”.'],
    ['produkcja bez formularzy i bez daty', { VITE_FORMS: 'none', VITE_APP_ENV: 'production' }, 'Brak VITE_DOCUMENTS_DATE.'],
  ])('%s', async (_, variables, sentence) => {
    const site = await buildSite(variables)
    expect(site.output).toContain(sentence)
    expect(site.code).not.toBe(0)
    expect(pages(site)).toEqual([])
  })

  it.each([
    ['znacznik w dokumencie', POLICY, 'Strona nie używa plików cookie', '{{cookie}} Strona nie używa plików cookie', 'polityka-prywatnosci/index.html: Został znacznik „{{cookie}}”.'],
    ['literówka w znaczniku części', 'src/partials/footer.html', 'Dane firmy', '{{dane-firmy}}', 'Nieznany znacznik {{dane-firmy}}.'],
    ['pytanie do właściciela', RULES, 'Udział w testach jest bezpłatny.', 'Udział w testach jest bezpłatny. [SIP-P9]', 'src/documents/zasady-zgloszen.md: W dokumencie zostało pole do uzupełnienia „[SIP-P9]”.'],
    ['pytanie do właściciela poza dokumentem', 'src/partials/footer.html', 'Dane firmy', 'Dane firmy [SIP-P9]', 'Zostało pytanie do właściciela „[SIP-P9]”.'],
    ['data wydania poza dokumentem', 'src/partials/footer.html', 'Dane firmy', 'Dane firmy [data wydania]', 'Zostało „[data wydania]”.'],
    ['data wydania zapisana inaczej', RULES, 'Udział w testach jest bezpłatny.', 'Udział jest bezpłatny od [Data Wydania].', 'pole do uzupełnienia „[Data Wydania]”.'],
    ['data wydania poza dokumentem, z twardą spacją', 'src/partials/footer.html', 'Dane firmy', 'Dane firmy [Data&nbsp;<wbr>Wydania]', 'Zostało „[Data&nbsp;<wbr>Wydania]”.'],
    ['pole do uzupełnienia', POLICY, 'Strona nie używa plików cookie', 'Serwery prowadzi [pełna nazwa firmy]. Strona nie używa plików cookie', 'src/documents/polityka-prywatnosci.md: W dokumencie zostało pole do uzupełnienia „[pełna nazwa firmy]”.'],
    ['różne numery wersji', RULES, /Wersja \d+\./, 'Wersja 99.', `Dokumenty mają różne numery wersji: polityka-prywatnosci ma ${DOCUMENTS_VERSION}, zasady-zgloszen ma 99.`],
    ['brak numeru wersji', POLICY, / Wersja \d+\./, '', 'src/documents/polityka-prywatnosci.md: Dokument nie ma na początku linii „Obowiązuje od … Wersja 1.”'],
    ['różne dane firmy', POLICY, 'NIP 547-016-06-89', 'NIP 547-016-06-98', 'Dokumenty mają różne dane firmy: src/documents/polityka-prywatnosci.md i src/documents/zasady-zgloszen.md i src/documents/polityka-prywatnosci-bez-formularzy.md.'],
    ['inne dane firmy w polityce bez formularzy', SHORT_POLICY, 'NIP 547-016-06-89', 'NIP 547-016-06-98', 'Dokumenty mają różne dane firmy'],
    ['ten sam numer w polityce bez formularzy', SHORT_POLICY, /Wersja \d+\./, `Wersja ${DOCUMENTS_VERSION}.`, `Dokument polityka-prywatnosci-bez-formularzy ma ten sam numer wersji co dokumenty strony z formularzami: ${DOCUMENTS_VERSION}.`],
    ['brak danych firmy', RULES, '## 11. Dane usługodawcy', '## 11. Kontakt', 'src/documents/zasady-zgloszen.md: Dokument nie ma na końcu punktu „Dane administratora” ani „Dane usługodawcy”.'],
    ['styl w treści', 'src/partials/footer.html', '<ul class="footer__links">', '<ul class="footer__links" style="gap:0">', 'Jest styl albo skrypt w atrybucie'],
    ['styl w apostrofach', 'src/partials/footer.html', '<ul class="footer__links">', `<ul class="footer__links" style='gap:0'>`, 'Jest styl albo skrypt w atrybucie'],
    ['skrypt w atrybucie bez cudzysłowu', 'src/partials/footer.html', '<ul class="footer__links">', '<ul class="footer__links" onclick=alert(1)>', 'Jest styl albo skrypt w atrybucie'],
    ['skrypt w treści', '404.html', '{{>footer}}', '<script>alert(1)</script>{{>footer}}', '404.html: Jest skrypt w treści: „<script>”.'],
  ])('%s', async (_, file, from, to, sentence) => {
    const site = await buildSite(production, (change) => change(file, from, to))
    expect(site.output).toContain(sentence)
    expect(site.code).not.toBe(0)
    expect(pages(site)).toEqual([])
  })
})
