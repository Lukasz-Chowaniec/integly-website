export interface Page {
  /** nazwa wejścia budowania; od niej zaczynają się nazwy plików podstrony w assets/ */
  name: string
  /** szkielet, od katalogu repozytorium */
  file: string
  /** adres od początku domeny; strona błędu pokazuje się pod cudzym adresem, więc własnego nie ma */
  address: string | null
}

/** Wszystkie podstrony. Nowa podstrona to szkielet HTML i wpis tutaj. */
export const PAGES: readonly Page[] = [
  { name: 'home', file: 'index.html', address: '/' },
  { name: 'polityka-prywatnosci', file: 'polityka-prywatnosci/index.html', address: '/polityka-prywatnosci/' },
  { name: 'zasady-zgloszen', file: 'zasady-zgloszen/index.html', address: '/zasady-zgloszen/' },
  { name: 'not-found', file: '404.html', address: null },
]

export const NOT_FOUND = '404.html'

/** Dokumenty z src/documents/. Wydaje się je zawsze razem, z tym samym numerem i datą. */
export const DOCUMENTS = ['polityka-prywatnosci', 'zasady-zgloszen'] as const
