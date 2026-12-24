/** 1053 → „1 053” z twardą spacją */
export function formatNumber(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')
}

/** Forma rzeczownika po liczbie: plural(1053, 'zamówienie', 'zamówienia', 'zamówień') → „zamówienia” */
export function plural(n: number, one: string, few: string, many: string): string {
  const unit = n % 10
  const tens = n % 100
  return n === 1 ? one : unit >= 2 && unit <= 4 && (tens < 12 || tens > 14) ? few : many
}
