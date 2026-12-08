/** Shapes returned by augrin-api (/api/board, /api/tickers/:ticker). */

export type Market =
  | { readonly open: true; readonly phase: 'open'; readonly sessionOpenMs: number; readonly closesAtMs: number }
  | {
      readonly open: false
      readonly phase: 'pre-open' | 'after-close' | 'weekend' | 'holiday'
      readonly sessionOpenMs: number
      readonly lastCloseMs: number
      readonly nextOpenMs: number
      /** Close of the next session (13:00 ET on early-close days). */
      readonly nextCloseMs: number
      readonly closedHours: number
      readonly longWeekend: boolean
    }

export interface BoardRow {
  readonly ticker: string
  readonly symbol: string
  readonly status: 'ok' | 'paused' | 'no-data'
  readonly gap: number | null
  readonly gapBps: number | null
  readonly direction: 'up' | 'down' | 'flat' | null
  readonly headline: boolean
  readonly liquidity: 'ok' | 'thin' | 'unknown'
  readonly oracleLabel: string
  readonly staleBeforeClose: boolean
  readonly note: string | null
  readonly poolPrice: number | null
  readonly feedPrice: number | null
  readonly multiplier: number | null
  readonly depthUsd: number | null
  /** 24 h swap volume (onchain logs via HyperSync); null until 90% of the day is recorded. */
  readonly volume24hUsd: number | null
  readonly spark: readonly number[]
}

export interface Board {
  readonly market: Market
  /** Share of the last 24 h covered by recorded swap logs (0–1). */
  readonly volumeCoverage: number
  /** When Augrin's next calls go in (Sunday 19:30 ET). */
  readonly nextCallMs: number
  /** When those calls settle: the first open after them (absent from older cached answers). */
  readonly nextSettleMs?: number
  readonly minuteTs: number | null
  readonly snapshotAgeMinutes: number | null
  readonly rows: readonly BoardRow[]
}

export interface HistoryPoint {
  readonly t: number
  readonly pool: number | null
  readonly feed: number | null
}

export interface OnchainGap {
  readonly twapPrice: number
  readonly feedPrice: number
  readonly feedUpdatedAt: number
  readonly multiplier: number
  readonly paused: boolean
  readonly gap: number
}

export interface TickerPage {
  readonly ticker: string
  readonly symbol: string
  readonly callLog: string
  readonly sinceTs: number
  readonly market: Market
  readonly nextCallMs: number
  readonly volumeCoverage: number
  readonly row: BoardRow | null
  readonly history: readonly HistoryPoint[]
  readonly onchain: OnchainGap | null
  readonly call: CallView | null
  readonly preOpen: PreOpenRead | null
}

export interface ExplanationSource {
  readonly ref: number
  readonly id: number
  readonly headline: string
  readonly source: string
  readonly url: string
  readonly publishedAt: number
}

export interface Explanation {
  readonly ticker: string
  readonly createdAt: number
  readonly trigger: 'gap' | 'move'
  readonly gap: number | null
  readonly bullets: readonly string[]
  readonly sources: readonly ExplanationSource[]
  readonly confidence: 'low' | 'medium' | 'high'
  readonly noClearNews: boolean
}

export interface ExplanationView {
  readonly status: 'ready' | 'pending' | 'quiet' | 'unavailable' | 'error'
  readonly trigger: 'gap' | 'move' | null
  readonly explanation: Explanation | null
  readonly note: string | null
}

export type CallOutcome = 'pending' | 'hit' | 'miss' | 'flat' | 'void'

/** One call in CallLog, as /api/calls returns it. Times are unix seconds. */
export interface CallView {
  readonly callId: number
  readonly ticker: string
  readonly direction: 'up' | 'down'
  readonly outcome: CallOutcome
  readonly author: string
  readonly isAugrin: boolean
  readonly counted: boolean
  readonly lowConfidence: boolean | null
  readonly committedAt: number
  readonly resolveAfter: number
  readonly gapAtCommit: number
  readonly refPrice: number
  readonly refUpdatedAt: number
  readonly resolvedPrice: number | null
  readonly resolvedUpdatedAt: number | null
  readonly resolver: string | null
  readonly commitTx: string
  readonly resolveTx: string | null
  readonly reasonHash: string
  readonly reason: string | null
}

export interface Tally {
  readonly hit: number
  readonly miss: number
  readonly flat: number
  readonly void: number
  readonly pending: number
  readonly hitRate: number | null
}

export interface TrackRecord {
  readonly callLog: string
  readonly keeper: string | null
  readonly augrin: Tally
  readonly calls: readonly CallView[]
}

export interface PreOpenRead {
  readonly minuteTs: number
  readonly poolPrice: number
  readonly feedPrice: number
  readonly gap: number
  readonly label: string
}

export type TradeSide = 'buy' | 'sell'

/** GET /api/trade/quote: token amounts are raw-unit decimal strings. */
export interface TradeQuote {
  readonly ticker: string
  readonly symbol: string
  readonly side: TradeSide
  readonly sellToken: `0x${string}`
  readonly buyToken: `0x${string}`
  readonly sellAmount: string
  readonly buyAmount: string
  readonly minBuyAmount: string
  readonly fees: { readonly augrin: string; readonly zeroEx: { readonly amount: string; readonly token: string } | null }
  readonly poolPrice: number
  readonly executionPrice: number
  readonly priceImpact: number
  readonly maxImpact: number
  readonly approval: { readonly token: `0x${string}`; readonly spender: `0x${string}`; readonly amount: string } | null
  readonly balanceShort: boolean
  readonly simulation: 'ok' | 'reverted' | 'unknown' | 'skipped'
  readonly sources: readonly string[]
  readonly builderCode: string
  readonly tx: { readonly to: `0x${string}`; readonly data: `0x${string}`; readonly value: '0'; readonly gas: string | null }
}

/** A share card's frozen data (GET /api/cards/:id). */
export type CardData =
  | { readonly kind: 'brief'; readonly id: string; readonly createdAt: number; readonly market: Market; readonly nextCallMs: number; readonly rows: readonly BoardRow[] }
  | { readonly kind: 'stock'; readonly id: string; readonly createdAt: number; readonly market: Market; readonly nextCallMs: number; readonly row: BoardRow }
  | { readonly kind: 'call'; readonly id: string; readonly createdAt: number; readonly call: CallView }

/** POST /api/cards. */
export interface CardLinks {
  readonly id: string
  readonly shareUrl: string
  readonly imageUrl: string
}
