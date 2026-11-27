export type Route =
  | { readonly page: 'board' }
  | { readonly page: 'terminal' }
  | { readonly page: 'ticker'; readonly ticker: string }
  | { readonly page: 'calls' }
  | { readonly page: 'accuracy' }
  | { readonly page: 'card'; readonly id: string }
  | { readonly page: 'not-found' }

const TICKER_PATH = /^\/t\/([A-Za-z]{1,10})\/?$/
const CARD_PATH = /^\/card\/([a-z]+-[A-Za-z0-9-]{1,40})\/?$/
const STATIC: Readonly<Record<string, Route>> = { '/terminal': { page: 'terminal' }, '/calls': { page: 'calls' }, '/accuracy': { page: 'accuracy' } }

export function parseRoute(pathname: string): Route {
  if (pathname === '/' || pathname === '') return { page: 'board' }
  const fixed = STATIC[pathname.replace(/\/$/, '')]
  if (fixed) return fixed
  const card = CARD_PATH.exec(pathname)
  if (card) return { page: 'card', id: card[1] }
  const match = TICKER_PATH.exec(pathname)
  return match ? { page: 'ticker', ticker: match[1].toUpperCase() } : { page: 'not-found' }
}

export const tickerHref = (ticker: string): string => `/t/${ticker}`
