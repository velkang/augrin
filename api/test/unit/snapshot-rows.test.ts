import { describe, expect, it } from 'vitest'
import { buildSnapshotRows, minuteOf } from '../../src/snapshot-rows'
import { decodeSnapshot } from '@augrin/chain'
import { TICKERS } from '@augrin/chain'
import { fullResults, BLOCK_NUMBER, BLOCK_TIMESTAMP, ROUND_ID, MULTIPLIER } from '@augrin/chain/testing'

describe('minuteOf', () => {
  it('floors a millisecond time to the start of its minute, in seconds', () => {
    expect(minuteOf(1_795_262_459_999)).toBe(1_795_262_400)
    expect(minuteOf(1_795_262_400_000)).toBe(1_795_262_400)
  })
})

describe('buildSnapshotRows', () => {
  const minute = 1_795_262_400

  it('builds one row per ticker with block info, pool price, Chainlink and registry values', () => {
    const rows = buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), minute)
    expect(rows).toHaveLength(TICKERS.length)
    expect(rows[0]).toEqual({
      minuteTs: minute,
      ticker: TICKERS[0].ticker,
      blockNumber: Number(BLOCK_NUMBER),
      blockTimestamp: Number(BLOCK_TIMESTAMP),
      sqrtPriceX96: (2n ** 96n).toString(),
      tick: 0,
      poolPrice: 100,
      clRoundId: ROUND_ID.toString(),
      clAnswer: '12850000000',
      clPrice: 128.5,
      clUpdatedAt: 1_795_200_000,
      multiplierWad: MULTIPLIER.toString(),
      multiplier: 1.00054,
      paused: 0,
      quoteBalance: 500_000,
      stockBalance: 1_000,
      depthUsd: 600_000,
      swapVolumeUsd: null,
      swapCount: null,
      swapBlocks: null,
    })
    expect(rows[1].poolPrice).toBe(25)
    expect(rows[3].paused).toBe(1)
    // 500,000 USDC + 1,000 shares at $25.
    expect(rows[1].depthUsd).toBeCloseTo(525_000, 3)
  })

  it('writes nulls for a ticker whose reads failed', () => {
    const rows = buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults({ failTicker: 0 })), minute)
    expect(rows[0]).toMatchObject({
      ticker: TICKERS[0].ticker, sqrtPriceX96: null, tick: null, poolPrice: null,
      clRoundId: null, clAnswer: null, clPrice: null, clUpdatedAt: null, multiplierWad: null, multiplier: null, paused: null,
      quoteBalance: null, stockBalance: null, depthUsd: null, swapVolumeUsd: null, swapCount: null, swapBlocks: null,
    })
  })

  it('writes a null price for an uninitialised pool instead of throwing', () => {
    const snap = decodeSnapshot(TICKERS, fullResults())
    const zeroed = { ...snap, reads: snap.reads.map((r, i) => (i === 0 && r.slot0 ? { ...r, slot0: { ...r.slot0, sqrtPriceX96: 0n } } : r)) }
    const rows = buildSnapshotRows(TICKERS, zeroed, minute)
    expect(rows[0].poolPrice).toBeNull()
    expect(rows[0].sqrtPriceX96).toBe('0')
  })

  it('does not mutate the decoded snapshot', () => {
    const snap = decodeSnapshot(TICKERS, fullResults())
    const before = JSON.stringify(snap, (_, v) => (typeof v === 'bigint' ? v.toString() : v))
    buildSnapshotRows(TICKERS, snap, minute)
    expect(JSON.stringify(snap, (_, v) => (typeof v === 'bigint' ? v.toString() : v))).toBe(before)
  })
})
