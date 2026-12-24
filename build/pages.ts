import type { Forms } from './settings.ts'

export interface Page {
  /** nazwa wejścia budowania; od niej zaczynają się nazwy plików podstrony w assets/ */
  name: string
  /** szkielet, od katalogu repozytorium */
  file: string
  /** adres od początku domeny; strona błędu pokazuje się pod cudzym adresem, więc własnego nie ma */
  address: string | null
  title: string
  description: string
  /** dalszy ciąg opisu, prawdziwy tylko w czasie zapisów */
  descriptionDuringBeta?: string
  /** podstrona istnieje tylko wtedy, gdy strona ma choć jeden formularz */
  onlyWithForms?: boolean
  /** poprzednia wersja dokumentu: dostępna pod stałym adresem, ale nie dla wyszukiwarek */
  previousVersion?: boolean
}

/** Wszystkie podstrony. Nowa podstrona to szkielet HTML i wpis tutaj. */
export const PAGES: readonly Page[] = [
  {
    name: 'home',
    file: 'index.html',
    address: '/',
    title: 'Integly – zarządzanie sprzedażą wielokanałową',
    description: 'Integly to nowy system do zarządzania sprzedażą w sklepach internetowych i na platformach marketplace.',
    descriptionDuringBeta: 'Trwają zapisy do testów zamkniętych.',
  },
  {
    name: 'polityka-prywatnosci',
    file: 'polityka-prywatnosci/index.html',
    address: '/polityka-prywatnosci/',
    title: 'Polityka prywatności – Integly',
    description: 'Jakie dane zbiera strona integly.pl, po co i jak długo.',
  },
  {
    name: 'polityka-prywatnosci-1',
    file: 'polityka-prywatnosci/1/index.html',
    address: '/polityka-prywatnosci/1/',
    title: 'Polityka prywatności, wersja 1 – Integly',
    description: 'Poprzednia wersja polityki prywatności strony integly.pl.',
    onlyWithForms: true, // bez formularzy to ona obowiązuje, pod adresem polityki
    previousVersion: true,
  },
  {
    name: 'zasady-zgloszen',
    file: 'zasady-zgloszen/index.html',
    address: '/zasady-zgloszen/',
    title: 'Zasady zgłoszeń do testów – Integly',
    description: 'Kto może zgłosić firmę do testów zamkniętych Integly i co dzieje się ze zgłoszeniem.',
    onlyWithForms: true,
  },
  {
    name: 'not-found',
    file: '404.html',
    address: null,
    title: 'Nie ma takiej strony – Integly',
    description: 'Nie ma takiej strony.',
  },
]

export const NOT_FOUND = '404.html'

/** Podstrony, które ma strona w danym stanie formularzy. */
export const pagesFor = (forms: Forms): readonly Page[] => PAGES.filter((page) => forms !== 'none' || !page.onlyWithForms)

/** Dokumenty z src/documents/ dla strony z formularzami. Wydaje się je zawsze razem, z tym samym numerem i datą. */
export const DOCUMENTS = ['polityka-prywatnosci', 'zasady-zgloszen'] as const

/** Polityka strony bez formularzy; zasad zgłoszeń wtedy nie ma. Stoi pod tym samym adresem co polityka z DOCUMENTS. */
export const POLICY_WITHOUT_FORMS = 'polityka-prywatnosci-bez-formularzy'
