// Polityka ze standardu wszystkich aplikacji; na serwerach ustawia ją nginx. Zmiana zaczyna się od standardu, nie od tego pliku.
const POLICY: Record<string, string[]> = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'img-src': ["'self'", 'data:', 'blob:'],
  'font-src': ["'self'"],
  'connect-src': ["'self'"],
  'frame-ancestors': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'object-src': ["'none'"],
}

export function contentSecurityPolicy(extra: Record<string, string[]> = {}): string {
  return Object.entries(POLICY).map(([directive, sources]) => [directive, ...sources, ...(extra[directive] ?? [])].join(' ')).join('; ')
}
