export type Route = { readonly page: 'board' } | { readonly page: 'ticker'; readonly ticker: string } | { readonly page: 'not-found' }

const TICKER_PATH = /^\/t\/([A-Za-z]{1,10})\/?$/

export function parseRoute(pathname: string): Route {
  if (pathname === '/' || pathname === '') return { page: 'board' }
  const match = TICKER_PATH.exec(pathname)
  return match ? { page: 'ticker', ticker: match[1].toUpperCase() } : { page: 'not-found' }
}

export const tickerHref = (ticker: string): string => `/t/${ticker}`
