import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const REPOSITORY = join(import.meta.dirname, '../../..')
const COPIED = ['404.html', 'build', 'index.html', 'package.json', 'polityka-prywatnosci', 'public', 'src', 'vite.config.ts', 'zasady-zgloszen']

/** Numer wersji z obowiązujących dokumentów; testy nie wpisują go na stałe, bo rośnie z każdą zmianą tekstu. */
export const DOCUMENTS_VERSION = readFileSync(join(REPOSITORY, 'src/documents/polityka-prywatnosci.md'), 'utf8').match(/Wersja (\d+)\./)![1]

export interface BuiltSite {
  /** kod wyjścia polecenia; 0 znaczy udane budowanie */
  code: number
  output: string
  /** pliki wyniku: ścieżka od katalogu strony → treść */
  files: Map<string, Buffer>
  text(path: string): string
}

const listFiles = (directory: string) =>
  existsSync(directory) ? readdirSync(directory, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)) : []

/**
 * Uruchamia prawdziwe `vite build` w osobnym procesie, na kopii repozytorium, którą `edit` może wcześniej zepsuć.
 * Kopia stoi w .cache/, żeby Vite znalazł node_modules, i nie ma pliku .env, który ktoś mógł sobie założyć.
 */
export async function buildSite(variables: Record<string, string>, edit?: (change: (file: string, from: string | RegExp, to: string) => void) => void): Promise<BuiltSite> {
  mkdirSync(join(REPOSITORY, '.cache'), { recursive: true })
  const copy = mkdtempSync(join(REPOSITORY, '.cache/build-test-'))
  try {
    for (const name of COPIED) cpSync(join(REPOSITORY, name), join(copy, name), { recursive: true })
    edit?.((file, from, to) => {
      const before = readFileSync(join(copy, file), 'utf8')
      const after = before.replace(from, () => to)
      if (after === before) throw new Error(`Test nie znalazł w ${file} tekstu do zmiany: ${from}`)
      writeFileSync(join(copy, file), after)
    })
    const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith('VITE') && !['NODE_ENV', 'SITE_DIST'].includes(name))
    const result = await new Promise<{ code: number; output: string }>((resolve) => {
      execFile(process.execPath, [join(REPOSITORY, 'node_modules/vite/bin/vite.js'), 'build'], { cwd: copy, env: { ...Object.fromEntries(inherited), NO_COLOR: '1', ...variables } }, (error, stdout, stderr) =>
        resolve({ code: error ? Number(error.code) || 1 : 0, output: stdout + stderr }))
    })
    const directory = join(copy, 'dist')
    const files = new Map(listFiles(directory).map((file) => [relative(directory, file), readFileSync(file)]))
    return {
      ...result,
      files,
      text(path) {
        const file = files.get(path)
        if (!file) throw new Error(`W wyniku nie ma pliku ${path}. Budowanie wypisało:\n${result.output}`)
        return file.toString('utf8')
      },
    }
  } finally {
    rmSync(copy, { recursive: true, force: true })
  }
}
