import { CALL_LOG, rpcUrlsOf } from '@augrin/chain'
import type { Address } from 'viem'
import { BAR_CACHE_SECONDS, ONCHAIN_GAP_CACHE_SECONDS, TICKER_CACHE_SECONDS } from './config'
import { BAR_SECONDS } from './bars'
import { getBoard, type BoardRow } from './board'
import type { MarketStatus } from './calendar'
import { bucketOf, cached } from './edge-cache'
import { readTickerHistory, type HistoryPoint } from './history'
import { decodeGapInfo, encodeGapInfoCall, type OnchainGap } from './onchain-gap'
import { callFirstAvailable } from './rpc-first'
import { TICKER_BY_NAME } from './tickers'
import { readPreOpen, type PreOpenRead } from './calls/pre-open'
import { readTickerCall, type CallView } from './calls/track-record'

export interface TickerPage {
  readonly ticker: string
  readonly symbol: string
  readonly callLog: Address
  readonly sinceTs: number
  readonly market: MarketStatus
  /** When Augrin's next calls go in (Sunday 19:30 ET). */
  readonly nextCallMs: number
  readonly volumeCoverage: number
  readonly row: BoardRow | null
  readonly history: readonly HistoryPoint[]
  /** CallLog.gapInfo(ticker) from Base (30-min TWAP vs feed); null when the read fails. */
  readonly onchain: OnchainGap | null
  /** Augrin's latest call on this ticker (any weekend), or null. */
  readonly call: CallView | null
  /** The 9:00 ET gap on a trading day, labelled; never a call. */
  readonly preOpen: PreOpenRead | null
}

async function readOnchainGap(env: Env, ticker: string, nowMs: number): Promise<OnchainGap | null> {
  try {
    return await cached(`onchain-gap:${ticker}:${bucketOf(nowMs, ONCHAIN_GAP_CACHE_SECONDS)}`, ONCHAIN_GAP_CACHE_SECONDS, async () =>
      decodeGapInfo(await callFirstAvailable({ rpcUrls: rpcUrlsOf(env), to: CALL_LOG, data: encodeGapInfoCall(ticker) })),
    )
  } catch {
    return null
  }
}

/** The chart starts at the open of the current or most recent session, unless `hours` is given. */
function sinceOf(sessionOpenMs: number, nowMs: number, hours: number | null): number {
  const fromMs = hours === null ? sessionOpenMs : nowMs - hours * 3_600_000
  return bucketOf(fromMs, BAR_SECONDS)
}

/** null for an unknown ticker. `ticker` is matched case-insensitively. Cached per ticker, window and minute. */
export async function buildTickerPage(env: Env, rawTicker: string, nowMs: number, hours: number | null): Promise<TickerPage | null> {
  const config = TICKER_BY_NAME.get(rawTicker.toUpperCase())
  if (!config) return null
  const key = `ticker:${config.ticker}:${hours ?? 'session'}:${bucketOf(nowMs, 60)}`
  return cached(key, TICKER_CACHE_SECONDS, () => loadTickerPage(env, config.ticker, config.symbol, nowMs, hours))
}

async function loadTickerPage(env: Env, ticker: string, symbol: string, nowMs: number, hours: number | null): Promise<TickerPage> {
  const config = { ticker, symbol }
  const board = await getBoard(env.DB, nowMs)
  const sinceTs = sinceOf(board.market.sessionOpenMs, nowMs, hours)
  const [history, onchain, call, preOpen] = await Promise.all([
    cached(`history:${config.ticker}:${sinceTs}:${bucketOf(nowMs, BAR_CACHE_SECONDS)}`, BAR_CACHE_SECONDS, () =>
      readTickerHistory(env.DB, config.ticker, sinceTs),
    ),
    readOnchainGap(env, config.ticker, nowMs),
    readTickerCall(env.DB, config.ticker),
    readPreOpen(env.DB, config.ticker, board.market, nowMs),
  ])
  return {
    ticker: config.ticker,
    symbol: config.symbol,
    callLog: CALL_LOG,
    sinceTs,
    market: board.market,
    nextCallMs: board.nextCallMs,
    volumeCoverage: board.volumeCoverage,
    row: board.rows.find((r) => r.ticker === config.ticker) ?? null,
    history,
    onchain,
    call,
    preOpen,
  }
}

