import { CALL_THRESHOLD, FLAT_THRESHOLD, MIN_DEPTH_USD, MIN_VOLUME_24H_USD, STALE_BEFORE_CLOSE_HOURS } from '../config/constants'
import { formatEt, type MarketStatus } from '../market/calendar'

export interface Liquidity { readonly volume24hUsd: number; readonly depthUsd: number }

export interface GapInput {
  readonly poolPrice: number | null
  /** Chainlink answer: already underlying price × multiplier (per token), so compared directly. */
  readonly feedPrice: number | null
  readonly feedUpdatedAt: number | null
  readonly paused: boolean | null
  readonly liquidity: Liquidity | null
  readonly nowMs: number
  readonly market: MarketStatus
}

export interface GapResult {
  readonly status: 'ok' | 'paused' | 'no-data'
  readonly gap: number | null
  readonly gapBps: number | null
  readonly direction: 'up' | 'down' | 'flat' | null
  readonly headline: boolean
  readonly liquidity: 'ok' | 'thin' | 'unknown'
  readonly oracleLabel: string
  readonly oracleAgeHours: number | null
  readonly staleBeforeClose: boolean
  readonly note: string | null
}

const HOUR_MS = 3_600_000

const liquidityOf = (l: Liquidity | null): GapResult['liquidity'] =>
  !l ? 'unknown' : l.volume24hUsd >= MIN_VOLUME_24H_USD && l.depthUsd >= MIN_DEPTH_USD ? 'ok' : 'thin'

const directionOf = (gap: number): 'up' | 'down' | 'flat' => (Math.abs(gap) < FLAT_THRESHOLD ? 'flat' : gap > 0 ? 'up' : 'down')

function oracleInfo(input: GapInput) {
  if (input.feedUpdatedAt === null || input.feedUpdatedAt <= 0) return { oracleLabel: 'last oracle price · unknown', oracleAgeHours: null, staleBeforeClose: false }
  const updatedMs = input.feedUpdatedAt * 1000
  const lastClose = input.market.open ? null : input.market.lastCloseMs
  return {
    oracleLabel: `last oracle price · ${formatEt(updatedMs)}`,
    oracleAgeHours: (input.nowMs - updatedMs) / HOUR_MS,
    staleBeforeClose: lastClose !== null && lastClose - updatedMs > STALE_BEFORE_CLOSE_HOURS * HOUR_MS,
  }
}

const positive = (n: number | null): n is number => n !== null && Number.isFinite(n) && n > 0

/** Gap = pool ÷ feed − 1 (spec §4). Hidden when paused; a headline only when the market is closed and the pool is liquid. */
export function computeGap(input: GapInput): GapResult {
  const oracle = oracleInfo(input)
  const liquidity = liquidityOf(input.liquidity)
  const empty = { gap: null, gapBps: null, direction: null, headline: false, liquidity, ...oracle }
  if (input.paused === true) {
    return { ...empty, status: 'paused', note: 'Corporate action in progress: the oracle is paused, so there is no gap to show.' }
  }
  if (!positive(input.poolPrice) || !positive(input.feedPrice)) {
    return { ...empty, status: 'no-data', note: 'price unavailable' }
  }
  const gap = input.poolPrice / input.feedPrice - 1
  return {
    ...oracle,
    status: 'ok',
    gap,
    gapBps: Math.round(gap * 10_000),
    direction: directionOf(gap),
    liquidity,
    headline: !input.market.open && liquidity === 'ok' && Math.abs(gap) >= CALL_THRESHOLD,
    note: input.paused === null ? 'pause flag unavailable' : null,
  }
}
