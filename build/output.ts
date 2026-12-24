const FORBIDDEN: readonly [RegExp, string][] = [
  [/{{[^}]*}}?/, 'został znacznik'],
  [/\[SIP-[^\]]*\]?/, 'zostało pytanie do właściciela'],
  [/\[data wydania\]/, 'nie ma daty obowiązywania dokumentów'],
  [/<style[\s>][^<]*/i, 'są style w treści, których zabrania polityka CSP'],
  [/<script(?![^>]*\ssrc=)(?![^>]*\stype="application\/ld\+json")[^>]*>/i, 'jest skrypt w treści, którego zabrania polityka CSP'],
  [/<[a-z][^>]*\s(?:style|on\w+)="[^"]*"/i, 'jest styl albo skrypt w atrybucie, którego zabrania polityka CSP'],
  [/\s(?:src|srcset|href)="data:[^"]{0,40}/i, 'jest plik wpisany w adres zamiast osobnego pliku'],
]

/** Czego nie wolno wydać. Zwraca zdania po polsku; pusta lista znaczy, że HTML jest w porządku. */
export function findProblems(html: string): string[] {
  return FORBIDDEN.flatMap(([pattern, sentence]) => {
    const found = html.match(pattern)?.[0]
    return found ? [`${sentence}: ${found.slice(0, 120)}`] : []
  })
}
