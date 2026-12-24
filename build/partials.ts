export interface Sources {
  /** treść części src/partials/<name>.html */
  partial(name: string): string
  conditions: Record<string, boolean>
  /** wartość znacznika {{name}} albo {{name:argument}}; undefined, gdy takiego nie ma */
  value(name: string, argument?: string): string | undefined
}

const withoutComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '')

/**
 * Składa podstronę ze szkieletu:
 *   {{>name}}                    część z src/partials/
 *   {{#name}}…{{/name}}          fragment, który zostaje tylko przy spełnionym warunku
 *   {{name}}, {{name:argument}}  wartość
 * Nieznany znacznik przerywa pracę, żeby literówka nie trafiła na stronę.
 */
export function assemble(skeleton: string, sources: Sources): string {
  const insert = (html: string, path: string[]): string =>
    withoutComments(html).replace(/{{>([\w-]+)}}/g, (_, name: string) => {
      if (path.includes(name)) throw new Error(`Część „${name}” wczytuje samą siebie: ${[...path, name].join(' → ')}.`)
      return insert(sources.partial(name).trimEnd(), [...path, name])
    })
  const choose = (html: string): string =>
    html.replace(/{{#([\w-]+)}}([\s\S]*?){{\/\1}}/g, (_, name: string, inside: string) => {
      if (!(name in sources.conditions)) throw new Error(`Nieznany warunek „${name}”.`)
      return sources.conditions[name] ? choose(inside) : ''
    })
  const fill = (html: string): string =>
    html.replace(/{{([\w-]+)(?::([\w-]+))?}}/g, (mark, name: string, argument?: string) => {
      const value = sources.value(name, argument)
      if (value === undefined) throw new Error(`Nieznany znacznik ${mark}.`)
      return value
    })
  return fill(choose(insert(skeleton, [])))
}
