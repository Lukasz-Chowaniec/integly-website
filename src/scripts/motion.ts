/** Wspólne przyspieszenie ruchu; to samo ma --easing w arkuszach. */
export const EASING = 'cubic-bezier(.7, 0, .15, 1)'

/** Ustawienie „ogranicz ruch” w systemie gościa; może się zmienić także przy otwartej stronie. */
export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
