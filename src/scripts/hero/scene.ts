/** Jedna z trzech scen otwarcia. Każda oddaje ten sam zestaw czynności, a prowadzi je hero.ts. */
export interface Scene {
  /** ile trwa scena (ms) */
  duration: number
  /** ustawia początek i rozpoczyna wejście */
  enter(): void
  /** rozpoczyna zejście i zwraca, ile ono trwa (ms) */
  leave(): number
  /** trwa wejście: liczby na ekranie jeszcze rosną */
  entering(): boolean
  /** uruchamia albo zatrzymuje ruch w dowolnej chwili */
  play(playing: boolean): void
  /** rysuje nieruchomy, pełny obraz: przy pauzie i przy ograniczonym ruchu */
  still(): void
  /** liczy układ od nowa po zmianie rozmiaru okna */
  measure(): void
}

/** Prostokąt w pikselach CSS względem okna. */
export type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

/** To, co scena wie o ramie, w której stoi. */
export interface Stage {
  hasMotion(): boolean
  /** jeden piksel projektu na tym ekranie */
  unit(): number
  /** prostokąty napisów ramy, na które scena nie może wejść */
  textBoxes(): Box[]
  /** czytanie wykresu wstrzymuje przejście do następnej sceny */
  hold(held: boolean): void
}
