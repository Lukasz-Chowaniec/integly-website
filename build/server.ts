import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http'
import type { Page } from './pages.ts'

/**
 * Serwer deweloperski i podgląd odpowiadają na adresy tak jak produkcja: nieznany dostaje 404.html z kodem 404,
 * a adres podstrony bez ukośnika na końcu przenosi pod właściwy.
 */
export function answerLikeProduction(pages: readonly Page[], notFoundPage: () => Promise<string>, headers: OutgoingHttpHeaders | undefined) {
  return async (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void): Promise<void> => {
    const [path] = (request.url ?? '/').split('?')
    if (!['GET', 'HEAD'].includes(request.method ?? '')) return next()
    if (pages.some((page) => page.address !== null && (page.address === path || `/${page.file}` === path))) return next()
    if (pages.some((page) => page.address === `${path}/`)) {
      response.writeHead(301, { Location: `${path}/` }).end()
      return
    }
    try {
      const html = await notFoundPage()
      response.writeHead(404, { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }).end(html)
    } catch (error) {
      next(error)
    }
  }
}
