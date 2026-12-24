import { escapeHtml } from './html.ts'

/** Dokumenty z Markdown na HTML: tylko tyle zapisu, ile używają zasady i polityka. */

export interface RenderedDocument {
  /** pierwsza linia: od kiedy obowiązuje i numer wersji */
  version: string
  /** sam numer wersji; idzie z formularzem */
  versionNumber: string
  /** dane firmy z ostatniego punktu, bez jego pierwszego zdania, bo ono w każdym dokumencie jest inne */
  company: string
  toc: string
  html: string
}

/** Twarde spacje: po jednoliterowych słowach oraz między skrótem albo liczbą a tym, do czego należą. */
const hardSpaces = (text: string) => text
  .replace(/(^|[\s(„])([aiouwzAIOUWZ]) (?=\S)/g, '$1$2&nbsp;').replace(/(&nbsp;)([aiouwz]) (?=\S)/g, '$1$2&nbsp;')
  .replace(/\b(art|ust|pkt|lit|poz|nr|ul|al|pl|tel|t\.j)\. (?=\S)/gi, '$1.&nbsp;').replace(/\b(pkt|nr|poz|wersja|punk[tc]\p{L}*) (?=\d)/giu, '$1&nbsp;')
  .replace(/(\d) (?=(?:ust|lit|pkt)\.)/g, '$1&nbsp;')
  .replace(/(\d) (?=(?:dni|dnia|miesi|lat|rok|godzin|minut|znak|r\.|zł|%|\d{3}\b))/g, '$1&nbsp;')
  .replace(/ (?=[VW])/g, '&nbsp;<wbr>') // zwykłą spację przed V i W krój zwęża, a twarda zachowuje szerokość; <wbr> pozwala na niej złamać wiersz

const inline = (text: string) => hardSpaces(escapeHtml(text))
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, name: string, address: string) => `<a href="${address}"${/^https?:/.test(address) ? ' rel="noopener"' : ''}>${name}</a>`)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>')
  .replace(/\be-mail\p{L}*|\d+–\d+/giu, '<span class="no-wrap">$&</span>') // nie łamie się po łączniku ani w środku zakresu, np. 15–22

/** Kotwica nagłówka: „9. Dane administratora” → dane-administratora. Prowadzą do niej odnośniki ze stopki i formularzy. */
const anchor = (heading: string) => heading.toLowerCase().replace(/^\d+\.\s*/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('ł', 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const cells = (line: string) => line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((cell) => cell.trim())

const isTable = (line: string) => /^\s*\|/.test(line)
const isItem = (line: string) => /^\s*([-*]|\d+[.)]) /.test(line)
const isContinued = (line: string) => /^\s{2,}\S/.test(line)
/** Zapisy Markdown i HTML, których strona nie obsługuje, więc gość zobaczyłby je jako zwykłe znaki: komentarz, cytat, linia i blok kodu. */
const isUnknown = (line: string) => /^\s*(<!--|>|-{3,}\s*$|\*{3,}\s*$|```)/.test(line)
const isBlockStart = (line: string) => line.startsWith('#') || isTable(line) || isItem(line) || isUnknown(line)

function table(lines: string[]): string {
  const [head, , ...rows] = lines.map(cells)
  // role zapisane wprost, bo układ blokowy odbiera tabeli jej znaczenie w czytnikach ekranu
  const headRow = head.map((cell) => `<th role="columnheader" scope="col">${inline(cell)}</th>`).join('')
  const bodyRows = rows.map((row) => '<tr role="row">' + row.map((cell, i) => i ? `<td role="cell" data-column="${escapeHtml(head[i])}">${inline(cell)}</td>` : `<th role="rowheader" scope="row">${inline(cell)}</th>`).join('') + '</tr>').join('')
  return `<div class="document__table${head.length > 3 ? ' document__table--stacked' : ''}"><table role="table"><thead role="rowgroup"><tr role="row">${headRow}</tr></thead><tbody role="rowgroup">${bodyRows}</tbody></table></div>`
}

function list(lines: string[]): string {
  const tag = /^\s*\d/.test(lines[0]) ? 'ol' : 'ul'
  const items: string[] = []
  for (const line of lines) {
    if (isItem(line)) items.push(line.replace(/^\s*([-*]|\d+[.)]) /, ''))
    else items[items.length - 1] += ' ' + line.trim()
  }
  return `<${tag}>${items.map((item) => `<li>${inline(item)}</li>`).join('')}</${tag}>`
}

/** Akapit; ukośnik albo dwie spacje na końcu linii łamią wiersz. */
function paragraph(lines: string[]): string {
  return '<p>' + lines.map((line) => inline(line.replace(/\s*(\\|\s{2})$/, '')) + (/(\\|\s{2})$/.test(line) ? '<br>' : ' ')).join('').trim() + '</p>'
}

/** „2027-01-05” → „5 stycznia 2027 r.” z twardymi spacjami; bez daty tak, jak dokument czyta się przed wydaniem. */
export function effectiveDate(date: string | null): string {
  if (!date) return 'dnia wydania strony'
  return new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)).concat(' r.').replaceAll(' ', '\u00a0')
}

export function renderDocument(source: string, date: string | null): RenderedDocument {
  const lines = source.replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/\[data wydania\](\.?)/g, (_, dot: string) => (date ? effectiveDate(date) : effectiveDate(date) + dot)) // kropka po „r.” kończy też zdanie
    .split('\n')
  const blank = lines.join('\n').match(/\[[^\]]*\](?!\()/)?.[0]
  if (blank) throw new Error(`W dokumencie zostało pole do uzupełnienia „${blank}”. Wpisz w jego miejsce tekst.`)
  const html: string[] = []
  const headings: { id: string; number: string; name: string }[] = []
  let version = ''
  let versionNumber = ''
  let companyStart = -1
  let i = 0
  /** Zbiera kolejne linie, dopóki należą do tego samego bloku. */
  const take = (belongs: (line: string) => boolean): string[] => {
    const start = i
    while (i < lines.length && belongs(lines[i])) i++
    return lines.slice(start, i)
  }

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim() || line.startsWith('# ')) { i++; continue } // tytuł stoi w szkielecie podstrony
    if (!version && /^Obowiązuj/.test(line)) {
      version = inline(line.trim())
      versionNumber = line.match(/Wersja (\d+(?:\.\d+)*)/)?.[1] ?? ''
      i++
    } else if (line.startsWith('## ')) {
      const heading = line.slice(3)
      const [, number = '', name = heading] = heading.match(/^(\d+)\.\s*(.+)/) ?? []
      const id = anchor(heading)
      if (companyStart >= 0) throw new Error(`Po danych firmy stoi jeszcze punkt „${heading}”. Dane firmy muszą być ostatnim punktem dokumentu.`)
      if (/^(\d+\.\s*)?Dane (usługodawcy|administratora)/.test(heading)) companyStart = html.push('<section class="document__company">')
      headings.push({ id, number, name })
      html.push(`<h2 id="${id}">${number ? `<span class="number">${number}</span>` : ''}${inline(name)}</h2>`)
      i++
    } else if (line.startsWith('### ')) {
      html.push(`<h3>${inline(line.slice(4))}</h3>`)
      i++
    } else if (isTable(line)) html.push(table(take(isTable)))
    else if (isItem(line)) html.push(list(take((l) => isItem(l) || isContinued(l))))
    else if (isBlockStart(line)) throw new Error(`Dokument używa zapisu, którego budowanie nie zna: „${line}”.`)
    else html.push(paragraph(take((l) => l.trim() !== '' && !isBlockStart(l))))
  }
  if (companyStart < 0) throw new Error('Dokument nie ma na końcu punktu „Dane administratora” ani „Dane usługodawcy”.')
  const company = html.slice(companyStart + 2).join('\n') // za nagłówkiem i pierwszym zdaniem
  html.push('</section>')
  if (!versionNumber) throw new Error('Dokument nie ma na początku linii „Obowiązuje od … Wersja 1.”, z której bierze się numer wersji.')

  const toc = '<ol>' + headings.map(({ id, number, name }) => `<li><a href="#${id}"><span>${number}</span>${hardSpaces(escapeHtml(name))}</a></li>`).join('') + '</ol>'
  return { version, versionNumber, company, toc, html: html.join('\n') }
}

/**
 * Dokumenty strony z formularzami wydaje się razem, więc mają ten sam numer wersji.
 * Polityka strony bez formularzy to inny tekst pod tym samym adresem, więc numer ma inny. Dane firmy są wszędzie takie same.
 */
export function checkDocumentsAgree(documents: Record<string, RenderedDocument>, withoutForms: Record<string, RenderedDocument> = {}): void {
  const names = Object.keys(documents)
  const all = { ...documents, ...withoutForms }
  if (new Set(names.map((name) => documents[name].versionNumber)).size > 1) throw new Error(`Dokumenty mają różne numery wersji: ${names.map((name) => `${name} ma ${documents[name].versionNumber}`).join(', ')}. Wpisz w obu ten sam numer, bo wydaje się je zawsze razem.`)
  for (const [name, { versionNumber }] of Object.entries(withoutForms)) {
    if (names.some((other) => documents[other].versionNumber === versionNumber)) throw new Error(`Dokument ${name} ma ten sam numer wersji co dokumenty strony z formularzami: ${versionNumber}. To różne teksty, więc wpisz różne numery.`)
  }
  if (new Set(Object.values(all).map(({ company }) => company)).size > 1) throw new Error(`Dokumenty mają różne dane firmy: ${Object.keys(all).map((name) => `src/documents/${name}.md`).join(' i ')}. Popraw ostatni punkt, żeby wszędzie były takie same co do znaku.`)
}
