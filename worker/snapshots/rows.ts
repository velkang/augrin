import { FEED_DECIMALS, MULTIPLIER_DECIMALS, type TickerConfig } from '../config/constants'
import { e18ToNumber, fixedToNumber, poolPriceE18 } from '../onchain/price'
import type { Snapshot, Slot0Read, TickerRead } from '../onchain/multicall'

export interface SnapshotRow {
  readonly minuteTs: number
  readonly ticker: string
  readonly blockNumber: number
  readonly blockTimestamp: number
  readonly sqrtPriceX96: string | null
  readonly tick: number | null
  readonly poolPrice: number | null
  readonly clRoundId: string | null
  readonly clAnswer: string | null
  readonly clPrice: number | null
  readonly clUpdatedAt: number | null
  readonly multiplierWad: string | null
  readonly multiplier: number | null
  readonly paused: 0 | 1 | null
}

export const minuteOf = (timeMs: number): number => Math.floor(timeMs / 60_000) * 60

function priceOf(slot0: Slot0Read, cfg: TickerConfig): number | null {
  if (slot0.sqrtPriceX96 <= 0n) return null
  return e18ToNumber(
    poolPriceE18({
      sqrtPriceX96: slot0.sqrtPriceX96,
      decimals0: cfg.token0Decimals,
      decimals1: cfg.token1Decimals,
      baseIsToken0: cfg.stockIsToken0,
    }),
  )
}

function rowFor(read: TickerRead, cfg: TickerConfig, base: Pick<SnapshotRow, 'minuteTs' | 'blockNumber' | 'blockTimestamp'>): SnapshotRow {
  const { slot0, round, oracle } = read
  return {
    ...base,
    ticker: read.ticker,
    sqrtPriceX96: slot0 ? slot0.sqrtPriceX96.toString() : null,
    tick: slot0 ? slot0.tick : null,
    poolPrice: slot0 ? priceOf(slot0, cfg) : null,
    clRoundId: round ? round.roundId.toString() : null,
    clAnswer: round ? round.answer.toString() : null,
    clPrice: round ? fixedToNumber(round.answer, FEED_DECIMALS) : null,
    clUpdatedAt: round ? Number(round.updatedAt) : null,
    multiplierWad: oracle ? oracle.multiplier.toString() : null,
    multiplier: oracle ? fixedToNumber(oracle.multiplier, MULTIPLIER_DECIMALS) : null,
    paused: oracle ? (oracle.paused ? 1 : 0) : null,
  }
}

/** One row per ticker. `tickers` and `snapshot.reads` share the same order. */
export function buildSnapshotRows(tickers: readonly TickerConfig[], snapshot: Snapshot, minuteTs: number): readonly SnapshotRow[] {
  const base = { minuteTs, blockNumber: Number(snapshot.blockNumber), blockTimestamp: Number(snapshot.blockTimestamp) }
  return snapshot.reads.map((read, i) => rowFor(read, tickers[i], base))
}
