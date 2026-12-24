import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { loadEnv, type Plugin } from 'vite'
import { checkDocumentsAgree, renderDocument, type RenderedDocument } from './documents.ts'
import { firstOrders } from './first-orders.ts'
import { findProblems } from './output.ts'
import { DOCUMENTS, NOT_FOUND, pagesFor, POLICY_WITHOUT_FORMS, type Page } from './pages.ts'
import { assemble } from './partials.ts'
import { filesForSearchEngines, headConditions, headValues } from './seo.ts'
import { answerLikeProduction } from './server.ts'
import { conditionsFor, readSettings, type Settings } from './settings.ts'

/** Składa podstrony z części i dokumentów, w serwerze deweloperskim i przy budowaniu. */
export function site(): Plugin {
  let root: string
  let settings: Settings
  let pages: readonly Page[]

  const read = (...path: string[]) => readFileSync(join(root, ...path), 'utf8')

  /** Dokumenty według podstron. Sprawdza zawsze wszystkie, także te, których strona w tym stanie nie pokazuje. */
  function documents(): Record<string, RenderedDocument> {
    const renderAll = (names: readonly string[]) => Object.fromEntries(names.map((name) => {
      try {
        return [name, renderDocument(read('src/documents', `${name}.md`), settings.documentsDate)]
      } catch (error) {
        throw new Error(`src/documents/${name}.md: ${error instanceof Error ? error.message : error}`, { cause: error })
      }
    }))
    const withForms = renderAll(DOCUMENTS)
    const withoutForms = renderAll([POLICY_WITHOUT_FORMS])
    checkDocumentsAgree(withForms, withoutForms)
    return settings.forms === 'none' ? { [DOCUMENTS[0]]: withoutForms[POLICY_WITHOUT_FORMS] } : withForms
  }

  function render(skeleton: string, { path }: { path: string }): string {
    const page = pages.find(({ file }) => `/${file}` === path)
    if (!page) throw new Error(`Podstrony ${path} nie ma na liście w build/pages.ts.`)
    const rendered = documents()
    const head = headValues(page, settings)
    return assemble(skeleton, {
      partial: (name) => read('src/partials', `${name}.html`),
      conditions: { ...conditionsFor(settings), ...headConditions(page, settings) },
      value(name, argument) {
        if (name === 'orders') return firstOrders()
        // numer idzie z formularzem i wskazuje teksty, które gość miał przed sobą; w obu dokumentach jest ten sam
        if (name === 'documents-version') return rendered[DOCUMENTS[0]].versionNumber
        const document = argument === undefined ? undefined : rendered[argument]
        if (name === 'document') return document?.html
        if (name === 'toc') return document?.toc
        if (name === 'version') return document?.version
        return argument === undefined ? head[name] : undefined
      },
    })
  }

  return {
    name: 'integly-site',

    config(config, { command, mode }) {
      root = config.root ?? process.cwd()
      settings = readSettings(loadEnv(mode, root, 'VITE_'), command)
      pages = pagesFor(settings.forms)
      return {
        define: { 'import.meta.env.VITE_FORMS': JSON.stringify(settings.forms) },
        build: { rollupOptions: { input: Object.fromEntries(pages.map((page) => [page.name, join(root, page.file)])) } },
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
      return () => server.middlewares.use(answerLikeProduction(pages, notFoundPage, server.config.server.headers))
    },

    configurePreviewServer(server) {
      const notFoundPage = () => readFile(resolve(root, server.config.build.outDir, NOT_FOUND), 'utf8')
      return () => server.middlewares.use(answerLikeProduction(pages, notFoundPage, server.config.preview.headers))
    },

    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        for (const page of pages) {
          const output = bundle[page.file]
          if (output?.type !== 'asset') this.error(`Budowanie nie oddało podstrony ${page.file}.`)
          const problems = findProblems(String(output.source))
          if (problems.length > 0) this.error(`${page.file}: ${problems.join(' ')}`)
        }
        for (const [fileName, source] of Object.entries(filesForSearchEngines(settings))) this.emitFile({ type: 'asset', fileName, source })
      },
    },
  }
}
