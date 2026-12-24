import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkDocumentsAgree, effectiveDate, renderDocument } from '../../../build/documents.ts'
import { DOCUMENTS, POLICY_WITHOUT_FORMS } from '../../../build/pages.ts'

const source = (name: string) => readFileSync(join(import.meta.dirname, `../../../src/documents/${name}.md`), 'utf8')
const dom = (html: string) => new DOMParser().parseFromString(html, 'text/html').body

/** Najmniejszy poprawny dokument z podaną treścią. */
const sample = (body: string) => `# Tytuł\n\nObowiązuje od [data wydania]. Wersja 1.\n\n${body}\n\n## 2. Dane administratora\n\nWstęp.\n\nFirma`
const rendered = (body: string) => renderDocument(sample(body), null).html.split('\n<section')[0]

describe('zapis Markdown', () => {
  it('nagłówki z numerem, akapity, listy, odnośniki i wyróżnienia', () => {
    expect(rendered('## 1. Zakres\n\nPierwszy **ważny** akapit,\ndalej [tu](/a/) i [tam](https://b.pl/).\\\nNowy wiersz.')).toBe(
      '<h2 id="zakres"><span class="number">1</span>Zakres</h2>\n<p>Pierwszy <strong>ważny</strong> akapit, dalej <a href="/a/">tu</a> i&nbsp;<a href="https://b.pl/" rel="noopener">tam</a>.<br>Nowy wiersz.</p>')
    expect(rendered('- raz\n- dwa,\n  dalej dwa\n\n1. trzy\n2. cztery')).toBe('<ul><li>raz</li><li>dwa, dalej dwa</li></ul>\n<ol><li>trzy</li><li>cztery</li></ol>')
  })

  it('tabela zachowuje znaczenie i nazwę kolumny przy każdej wartości', () => {
    const table = dom(rendered('| Cel | Dane |\n|---|---|\n| Kontakt | adres |')).querySelector('table')!
    expect([...table.querySelectorAll('[role="columnheader"]')].map((cell) => cell.textContent)).toEqual(['Cel', 'Dane'])
    expect(table.querySelector('tbody th[scope="row"]')?.textContent).toBe('Kontakt')
    expect(table.querySelector('td')?.dataset.column).toBe('Dane')
  })

  it('znaki HTML w tekście zostają tekstem', () => {
    expect(rendered('Znak <b> & „cudzysłów”')).toBe('<p>Znak &lt;b&gt; &amp; „cudzysłów”</p>')
  })

  it.each(['#### Za głęboko', '<!-- do sprawdzenia -->', '> cytat', '---', '***', '```'])('nieznany zapis przerywa pracę: %s', (line) => {
    for (const body of [line, `Akapit,\n${line}`]) expect(() => rendered(body)).toThrow(`Dokument używa zapisu, którego budowanie nie zna: „${line}”.`)
  })

  it('pole w nawiasach, które nie jest odnośnikiem, przerywa pracę', () => {
    for (const blank of ['[pełna nazwa firmy]', '[ SIP-P9 ]', '[data wydania strony]']) expect(() => rendered(`Tu ${blank}, a tu [odnośnik](/a/).`)).toThrow(`pole do uzupełnienia „${blank}”`)
  })
})

describe('twarde spacje', () => {
  it.each([
    ['w testach i w sklepie', 'w&nbsp;testach i&nbsp;w&nbsp;sklepie'],
    ['art. 6 ust. 1 lit. f', 'art.&nbsp;6&nbsp;ust.&nbsp;1&nbsp;lit.&nbsp;f'],
    ['w ciągu 14 dni', 'w&nbsp;ciągu 14&nbsp;dni'],
    ['adres z punktu 9', 'adres z&nbsp;punktu&nbsp;9'],
    ['ul. Prosta 1', 'ul.&nbsp;Prosta 1'],
    ['adres e-mail', 'adres <span class="no-wrap">e-mail</span>'],
  ])('%s', (text, html) => expect(rendered(text)).toBe(`<p>${html}</p>`))
})

describe('data obowiązywania', () => {
  it('stoi słownie, w dopełniaczu, z twardymi spacjami', () => {
    expect(effectiveDate('2027-01-05')).toBe('5\u00a0stycznia\u00a02027\u00a0r.')
    expect(effectiveDate('2026-12-31')).toBe('31\u00a0grudnia\u00a02026\u00a0r.')
    expect(effectiveDate(null)).toBe('dnia wydania strony')
  })

  it('kropka skrótu „r.” zastępuje kropkę zdania, a przecinka nie rusza', () => {
    expect(renderDocument(sample('Od [data wydania], potem.'), '2027-01-05')).toMatchObject({
      version: 'Obowiązuje od 5\u00a0stycznia\u00a02027\u00a0r.&nbsp;<wbr>Wersja&nbsp;1.',
      html: expect.stringContaining('<p>Od 5\u00a0stycznia\u00a02027\u00a0r., potem.</p>'),
    })
    expect(renderDocument(sample('x'), null).version).toBe('Obowiązuje od dnia wydania strony.&nbsp;<wbr>Wersja&nbsp;1.')
  })
})

describe('polityka i zasady', () => {
  const ALL = [...DOCUMENTS, POLICY_WITHOUT_FORMS]
  const documents = Object.fromEntries(ALL.map((name) => [name, renderDocument(source(name), '2027-01-05')]))

  it('kotwice, do których prowadzą odnośniki ze strony i z dokumentów, się nie zmieniły', () => {
    expect(dom(documents['polityka-prywatnosci'].html).querySelector('.document__company > h2')?.id).toBe('dane-administratora')
    expect(dom(documents[POLICY_WITHOUT_FORMS].html).querySelector('.document__company > h2')?.id).toBe('dane-administratora')
    expect(dom(documents['zasady-zgloszen'].html).querySelector('.document__company > h2')?.id).toBe('dane-uslugodawcy')
    expect(dom(documents['polityka-prywatnosci'].html).querySelector('#prawo-sprzeciwu')?.textContent).toBe('6Prawo sprzeciwu')
  })

  it.each(ALL)('%s: spis prowadzi kolejno do każdego punktu', (name) => {
    const entries = [...dom(documents[name].toc).querySelectorAll('a')].map((link) => [link.getAttribute('href'), link.textContent])
    const headings = [...dom(documents[name].html).querySelectorAll('h2')].map((heading) => [`#${heading.id}`, heading.textContent])
    expect(entries).toEqual(headings)
    expect(headings.map(([, text]) => parseInt(text!))).toEqual(headings.map((_, i) => i + 1))
    expect(new Set(headings.map(([id]) => id)).size).toBe(headings.length)
  })

  it.each(ALL)('%s: tekst na stronie jest taki sam jak w pliku', (name) => {
    const letters = (text: string) => text.replace(/\s+/g, '')
    const plain = source(name)
      .replace(/^# .*\n+.*\n/, '') // tytuł i linia z wersją stoją w nagłówku podstrony
      .replace(/^\|[-|]+\|$/gm, '').replace(/^\||\|$/gm, '').replace(/ \| /g, ' ')
      .replace(/^## (\d+)\. /gm, '$1').replace(/^(- |\d+\. )/gm, '').replace(/\\$/gm, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replaceAll('**', '')
    expect(letters(dom(documents[name].html).textContent)).toBe(letters(plain))
  })

  it.each(ALL)('%s: jednoliterowe słowo nie zostaje na końcu wiersza', (name) => {
    expect(dom(documents[name].html).textContent.match(/(?:^|[\s(„])[aiouwz] \S+/i)?.[0]).toBeUndefined()
  })

  it('mają ten sam numer wersji i te same dane firmy', () => {
    const [policy, rules] = DOCUMENTS.map((name) => documents[name])
    expect(() => checkDocumentsAgree({ policy, rules }, { short: documents[POLICY_WITHOUT_FORMS] })).not.toThrow()
    expect(documents[POLICY_WITHOUT_FORMS].company).toBe(policy.company)
    expect(policy.company).toBe(rules.company)
    expect(policy.company).toContain('Chowaniec')
    expect(() => checkDocumentsAgree({ policy, rules: { ...rules, versionNumber: '99' } })).toThrow('różne numery wersji')
    expect(() => checkDocumentsAgree({ policy, rules: { ...rules, company: `${rules.company} ` } })).toThrow('różne dane firmy')
  })
})
