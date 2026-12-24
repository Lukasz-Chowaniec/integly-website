/** Dokumenty z Markdown na HTML: tylko tyle zapisu, ile używają zasady i polityka. */

export interface RenderedDocument {
  /** pierwsza linia: od kiedy obowiązuje i numer wersji */
  version: string
  /** sam numer wersji; idzie z formularzem */
  versionNumber: string
  toc: string
  html: string
}

const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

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
const isBlockStart = (line: string) => line.startsWith('#') || isTable(line) || isItem(line)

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

/** „2026-12-24” → „24 grudnia 2026”; bez daty tak, jak dokument czyta się przed wydaniem. */
export function effectiveDate(date: string | null): string {
  if (!date) return 'dnia wydania strony'
  return new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)).replace(' ', '\u00a0')
}

export function renderDocument(source: string, date: string | null): RenderedDocument {
  const lines = source.replace(/^---\n[\s\S]*?\n---\n/, '').replaceAll('[data wydania]', effectiveDate(date)).split('\n')
  const html: string[] = []
  const headings: { id: string; number: string; name: string }[] = []
  let version = ''
  let versionNumber = ''
  let inCompanySection = false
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
      if (inCompanySection) html.push('</section>')
      inCompanySection = /^(\d+\.\s*)?Dane (firmy|usługodawcy|administratora)/.test(heading)
      if (inCompanySection) html.push('<section class="document__company">')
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
  if (inCompanySection) html.push('</section>')
  if (!versionNumber) throw new Error('Dokument nie ma na początku linii „Obowiązuje od … Wersja 1.”, z której bierze się numer wersji.')

  const toc = '<ol>' + headings.map(({ id, number, name }) => `<li><a href="#${id}"><span>${number}</span>${hardSpaces(escapeHtml(name))}</a></li>`).join('') + '</ol>'
  return { version, versionNumber, toc, html: html.join('\n') }
}
