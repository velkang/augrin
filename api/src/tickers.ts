import { TICKERS, type TickerConfig } from '@augrin/chain'

/** Upper-case ticker (e.g. "NVDA") → its config. */
export const TICKER_BY_NAME: ReadonlyMap<string, TickerConfig> = new Map(TICKERS.map((t) => [t.ticker, t]))

/**
 * SQL list of all tickers, e.g. 'AAPL','AMZN'. Bar queries filter on it so SQLite walks the (ticker, bucket_ts)
 * primary key and reads only the time window (D1 bills rows read). Tickers are fixed constants, never user input.
 */
export const TICKER_SQL_LIST = TICKERS.map((t) => `'${t.ticker}'`).join(',')

export const poolOfTicker = (ticker: string): string => TICKER_BY_NAME.get(ticker)?.pool.toLowerCase() ?? ''
