import { FEED_DECIMALS, MULTIPLIER_DECIMALS, STOCK_DECIMALS, USDC_DECIMALS, type TickerConfig } from '@augrin/chain'
import { e18ToNumber, fixedToNumber, poolPriceE18 } from '@augrin/chain'
import type { Snapshot, Slot0Read, SwapVolume, TickerRead } from '@augrin/chain'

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
  /** Pool balances in whole tokens, and their USD value (USDC + stock × pool price): the pool's depth. */
  readonly quoteBalance: number | null
  readonly stockBalance: number | null
  readonly depthUsd: number | null
  /** USDC swapped in this minute's blocks, the number of swaps, and how many blocks that covers (null: read failed). */
  readonly swapVolumeUsd: number | null
  readonly swapCount: number | null
  readonly swapBlocks: number | null
}

/** This minute's swap volumes, for every ticker, and the blocks they cover. */
export interface SwapReading {
  readonly volumes: ReadonlyMap<string, SwapVolume>
  readonly blocks: number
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

function depthOf(quote: number | null, stock: number | null, poolPrice: number | null): number | null {
  return quote === null || stock === null || poolPrice === null ? null : quote + stock * poolPrice
}

function rowFor(read: TickerRead, cfg: TickerConfig, base: Pick<SnapshotRow, 'minuteTs' | 'blockNumber' | 'blockTimestamp'>, swaps: SwapReading | null): SnapshotRow {
  const swap = swaps?.volumes.get(read.ticker) ?? null
  const { slot0, round, oracle } = read
  const poolPrice = slot0 ? priceOf(slot0, cfg) : null
  const quoteBalance = read.quoteBalance === null ? null : fixedToNumber(read.quoteBalance, USDC_DECIMALS)
  const stockBalance = read.stockBalance === null ? null : fixedToNumber(read.stockBalance, STOCK_DECIMALS)
  return {
    ...base,
    ticker: read.ticker,
    sqrtPriceX96: slot0 ? slot0.sqrtPriceX96.toString() : null,
    tick: slot0 ? slot0.tick : null,
    poolPrice,
    clRoundId: round ? round.roundId.toString() : null,
    clAnswer: round ? round.answer.toString() : null,
    clPrice: round ? fixedToNumber(round.answer, FEED_DECIMALS) : null,
    clUpdatedAt: round ? Number(round.updatedAt) : null,
    multiplierWad: oracle ? oracle.multiplier.toString() : null,
    multiplier: oracle ? fixedToNumber(oracle.multiplier, MULTIPLIER_DECIMALS) : null,
    paused: oracle ? (oracle.paused ? 1 : 0) : null,
    quoteBalance,
    stockBalance,
    depthUsd: depthOf(quoteBalance, stockBalance, poolPrice),
    swapVolumeUsd: swap ? swap.volumeUsd : null,
    swapCount: swap ? swap.count : null,
    swapBlocks: swap ? (swaps?.blocks ?? null) : null,
  }
}

/** One row per ticker. `tickers` and `snapshot.reads` share the same order. */
export function buildSnapshotRows(tickers: readonly TickerConfig[], snapshot: Snapshot, minuteTs: number, swaps: SwapReading | null = null): readonly SnapshotRow[] {
  const base = { minuteTs, blockNumber: Number(snapshot.blockNumber), blockTimestamp: Number(snapshot.blockTimestamp) }
  return snapshot.reads.map((read, i) => rowFor(read, tickers[i], base, swaps))
}
