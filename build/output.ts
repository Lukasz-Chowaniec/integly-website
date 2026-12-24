/** Wzór, którego nie może być w gotowym HTML, i zdanie o tym, co z nim zrobić. */
const FORBIDDEN: readonly [RegExp, (found: string) => string][] = [
  [/{{[^}]*}{0,2}/, (found) => `Został znacznik „${found}”. Popraw jego nazwę albo go usuń.`],
  [/\[SIP-[^\]]*\]?/i, (found) => `Zostało pytanie do właściciela „${found}”. Wpisz rozstrzygnięcie i usuń znacznik.`],
  [/\[data(?:\s|&nbsp;|<wbr>)+wydania\]/i, (found) => `Zostało „${found}”. W dokumencie ten znacznik musi stać w jednym wierszu, zapisany dokładnie „[data wydania]”; poza dokumentami nie działa.`],
  [/<style[\s>][^<]*/i, (found) => `Są style w treści: „${found}”. Zabrania ich polityka CSP, przenieś je do src/styles/.`],
  [/<script(?![^>]*\ssrc=)(?![^>]*\stype="application\/ld\+json")[^>]*>/i, (found) => `Jest skrypt w treści: „${found}”. Zabrania go polityka CSP, przenieś go do src/scripts/.`],
  [/<[a-z][^>]*\s(?:style|on\w+)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, (found) => `Jest styl albo skrypt w atrybucie: „${found}”. Zabrania go polityka CSP, przenieś go do osobnego pliku.`],
  [/\s(?:src|srcset|href)="data:[^"]{0,40}/i, (found) => `Jest plik wpisany w adres: „${found.trim()}”. Dołącz go jako osobny plik.`],
]

/** Czego nie wolno wydać. Zwraca zdania po polsku; pusta lista znaczy, że HTML jest w porządku. */
export function findProblems(html: string): string[] {
  return FORBIDDEN.flatMap(([pattern, sentence]) => {
    const found = html.match(pattern)?.[0]
    return found ? [sentence(found.slice(0, 120))] : []
  })
}
