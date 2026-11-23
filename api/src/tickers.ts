import { TICKERS, type TickerConfig } from '@augrin/chain'

/** Upper-case ticker (e.g. "NVDA") → its config. */
export const TICKER_BY_NAME: ReadonlyMap<string, TickerConfig> = new Map(TICKERS.map((t) => [t.ticker, t]))

export const poolOfTicker = (ticker: string): string => TICKER_BY_NAME.get(ticker)?.pool.toLowerCase() ?? ''
