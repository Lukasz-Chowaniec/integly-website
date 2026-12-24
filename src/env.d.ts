/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Które formularze ma strona; wartość ustala build/settings.ts. */
  readonly VITE_FORMS: 'all' | 'contact' | 'none'
}
