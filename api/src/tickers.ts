import { TICKERS, type TickerConfig } from '@augrin/chain'

/** Upper-case ticker (e.g. "NVDA") → its config. */
export const TICKER_BY_NAME: ReadonlyMap<string, TickerConfig> = new Map(TICKERS.map((t) => [t.ticker, t]))
