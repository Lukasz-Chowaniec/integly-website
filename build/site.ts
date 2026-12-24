import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { loadEnv, type Plugin } from 'vite'
import { renderDocument, type RenderedDocument } from './documents.ts'
import { firstOrders } from './first-orders.ts'
import { findProblems } from './output.ts'
import { DOCUMENTS, NOT_FOUND, PAGES } from './pages.ts'
import { assemble } from './partials.ts'
import { answerLikeProduction } from './server.ts'
import { conditionsFor, readSettings, type Settings } from './settings.ts'

/** Składa podstrony z części i dokumentów, w serwerze deweloperskim i przy budowaniu. */
export function site(): Plugin {
  let root: string
  let settings: Settings

  const read = (...path: string[]) => readFileSync(join(root, ...path), 'utf8')

  function documents(): Record<string, RenderedDocument> {
    return Object.fromEntries(DOCUMENTS.map((name) => [name, renderDocument(read('src/documents', `${name}.md`), settings.documentsDate)]))
  }

  /** Jeden numer dla obu dokumentów: idzie z formularzem i musi wskazywać teksty, które gość miał przed sobą. */
  function documentsVersion(rendered: Record<string, RenderedDocument>): string {
    const numbers = DOCUMENTS.map((name) => rendered[name].versionNumber)
    if (new Set(numbers).size > 1) throw new Error(`Dokumenty mają różne numery wersji: ${DOCUMENTS.map((name, i) => `${name} ${numbers[i]}`).join(', ')}. Wydaje się je zawsze razem.`)
    return numbers[0]
  }

  function render(skeleton: string): string {
    const rendered = documents()
    return assemble(skeleton, {
      partial: (name) => read('src/partials', `${name}.html`),
      conditions: conditionsFor(settings),
      value(name, argument) {
        if (name === 'orders') return firstOrders()
        if (name === 'documents-version') return documentsVersion(rendered)
        const document = argument === undefined ? undefined : rendered[argument]
        if (name === 'document') return document?.html
        if (name === 'toc') return document?.toc
        if (name === 'version') return document?.version
        return undefined
      },
    })
  }

  return {
    name: 'integly-site',

    config(config, { command, mode }) {
      root = config.root ?? process.cwd()
      settings = readSettings(loadEnv(mode, root, 'VITE_'), command)
      return {
        define: { 'import.meta.env.VITE_FORMS': JSON.stringify(settings.forms) },
        build: { rollupOptions: { input: Object.fromEntries(PAGES.map((page) => [page.name, join(root, page.file)])) } },
      }
    },

    transformIndexHtml: { order: 'pre', handler: render },

    configureServer(server) {
      // części i dokumenty nie są modułami, więc po ich zmianie Vite samo niczego by nie odświeżyło
      const watched = ['src/partials', 'src/documents'].map((directory) => join(root, directory) + sep)
      server.watcher.on('all', (_, file) => {
        if (watched.some((directory) => file.startsWith(directory))) server.ws.send({ type: 'full-reload', path: '*' })
      })
      const notFoundPage = async () => server.transformIndexHtml(`/${NOT_FOUND}`, await readFile(join(root, NOT_FOUND), 'utf8'))
      return () => server.middlewares.use(answerLikeProduction(notFoundPage, server.config.server.headers))
    },

    configurePreviewServer(server) {
      const notFoundPage = () => readFile(resolve(root, server.config.build.outDir, NOT_FOUND), 'utf8')
      return () => server.middlewares.use(answerLikeProduction(notFoundPage, server.config.preview.headers))
    },

    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        for (const page of PAGES) {
          const output = bundle[page.file]
          if (output?.type !== 'asset') this.error(`Budowanie nie oddało podstrony ${page.file}.`)
          const problems = findProblems(String(output.source))
          if (problems.length > 0) this.error(`${page.file}: ${problems.join('; ')}.`)
        }
      },
    },
  }
}
