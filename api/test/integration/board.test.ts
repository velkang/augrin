import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SwapVolume } from '@augrin/chain'
import { env } from 'cloudflare:test'
import worker from '../../src/index'
import { insertSnapshots } from '../../src/snapshots'
import { buildSnapshotRows, type SwapReading } from '../../src/snapshot-rows'
import { decodeSnapshot, TICKERS } from '@augrin/chain'
import { fullResults } from '@augrin/chain/testing'

/** Sat 21 Nov 2026 12:00 UTC: weekend. */
const NOW_MS = Date.UTC(2026, 10, 21, 12)
const MINUTE = (offsetMinutes: number) => NOW_MS / 1000 - 60 + offsetMinutes * 60

interface BoardRow {
  ticker: string
  symbol: string
  status: string
  gap: number | null
  liquidity: string
  volume24hUsd: number | null
  depthUsd: number | null
  headline: boolean
  spark: number[]
}
interface Board {
  market: { phase: string; nextOpenMs: number }
  minuteTs: number
  volumeCoverage: number
  rows: BoardRow[]
}

/** A third of a day of blocks per call; TSLA (index 9) trades only $100K a day: thin. */
const THIRD_OF_A_DAY: SwapReading = {
  blocks: (86_400 * 5) / 3,
  volumes: new Map<string, SwapVolume>(TICKERS.map((t, i) => [t.ticker, { volumeUsd: (i === 9 ? 100_000 : 5_000_000) / 3, count: 1 }])),
}

async function record(offsetMinutes: number, swaps: SwapReading | null = THIRD_OF_A_DAY) {
  await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), MINUTE(offsetMinutes), swaps))
}

async function getBoard(): Promise<{ status: number; body: { success: boolean; data: Board } }> {
  const res = await worker.fetch(new Request('https://augrin.test/api/board'), env, {} as ExecutionContext)
  return { status: res.status, body: await res.json() }
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots')
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('GET /api/board', () => {
  it('ranks tickers by the size of the gap, with liquidity and a 48 h sparkline', async () => {
    vi.setSystemTime(NOW_MS)
    await record(-120)
    await record(-60)
    await record(0)
    const { status, body } = await getBoard()
    expect(status).toBe(200)
    expect(body.data.market.phase).toBe('weekend')
    expect(body.data.volumeCoverage).toBeCloseTo(1, 6)
    const rows = body.data.rows
    expect(rows).toHaveLength(TICKERS.length)
    // Paused (META) and no-data rows go last; the rest by |gap|, largest first.
    expect(rows.at(-1)?.ticker).toBe('META')
    const gaps = rows.filter((r) => r.status === 'ok').map((r) => Math.abs(r.gap ?? 0))
    expect(gaps).toEqual([...gaps].sort((a, b) => b - a))
    const tsla = rows.find((r) => r.ticker === 'TSLA')
    // Depth from the snapshot: 500,000 USDC + 1,000 shares at $1.
    expect(tsla).toMatchObject({ symbol: 'TSLAc', liquidity: 'thin', headline: false })
    expect(tsla?.volume24hUsd).toBeCloseTo(100_000, 3)
    expect(tsla?.depthUsd).toBeCloseTo(501_000, 0)
    const aapl = rows.find((r) => r.ticker === 'AAPL')
    expect(aapl).toMatchObject({ liquidity: 'ok', headline: true })
    // Three recorded minutes in three 15-minute buckets.
    expect(aapl?.spark).toEqual([100, 100, 100])
  })

  it('leaves liquidity unknown until the swap logs cover 90% of the last day', async () => {
    vi.setSystemTime(NOW_MS + 7 * 60_000)
    await record(6)
    await record(7, null)
    const { body } = await getBoard()
    expect(body.data.volumeCoverage).toBeCloseTo(1 / 3, 6)
    expect(body.data.rows.every((r) => r.liquidity === 'unknown' && !r.headline)).toBe(true)
    expect(body.data.rows[0].depthUsd).toBeGreaterThan(0)
  })

  it('serves a repeat request in the same minute from the edge cache', async () => {
    vi.setSystemTime(NOW_MS + 13 * 60_000)
    await record(13)
    await getBoard()
    await env.DB.exec('DELETE FROM snapshots')
    const { body } = await getBoard()
    expect(body.data.rows).toHaveLength(TICKERS.length)
  })

  it('returns an empty board before anything is recorded', async () => {
    vi.setSystemTime(NOW_MS + 21 * 60_000)
    const { body } = await getBoard()
    expect(body.data.rows).toEqual([])
    expect(body.data.minuteTs).toBeNull()
  })
})
