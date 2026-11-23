import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import worker from '../../src/index'
import { insertSnapshots } from '../../src/snapshots'
import { refreshBar } from '../../src/bars'
import { buildSnapshotRows } from '../../src/snapshot-rows'
import type { SwapVolume } from '@augrin/chain'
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
  depthUsd: number | null
  volume24hUsd: number | null
  headline: boolean
  spark: number[]
}
interface Board {
  market: { phase: string; nextOpenMs: number }
  minuteTs: number
  volumeCoverage: number
  rows: BoardRow[]
}

async function record(offsetMinutes: number) {
  await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), MINUTE(offsetMinutes)))
  await refreshBar(env.DB, MINUTE(offsetMinutes))
}

async function getBoard(): Promise<{ status: number; body: { success: boolean; data: Board } }> {
  const res = await worker.fetch(new Request('https://augrin.test/api/board'), env, {} as ExecutionContext)
  return { status: res.status, body: await res.json() }
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots; DELETE FROM bars_15m')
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
    const rows = body.data.rows
    expect(rows).toHaveLength(TICKERS.length)
    // Paused (META) and no-data rows go last; the rest by |gap|, largest first.
    expect(rows.at(-1)?.ticker).toBe('META')
    const gaps = rows.filter((r) => r.status === 'ok').map((r) => Math.abs(r.gap ?? 0))
    expect(gaps).toEqual([...gaps].sort((a, b) => b - a))
    const tsla = rows.find((r) => r.ticker === 'TSLA')
    // Depth from the snapshot: 500,000 USDC + 1,000 shares at $1, well over $200K.
    expect(tsla).toMatchObject({ symbol: 'TSLAc', liquidity: 'ok', headline: true })
    expect(tsla?.depthUsd).toBeCloseTo(501_000, 0)
    const aapl = rows.find((r) => r.ticker === 'AAPL')
    expect(aapl).toMatchObject({ liquidity: 'ok', headline: true })
    // Three recorded minutes in three 15-minute buckets.
    expect(aapl?.spark).toEqual([100, 100, 100])
  })

  it('leaves liquidity unknown for rows recorded before depth was read', async () => {
    vi.setSystemTime(NOW_MS + 7 * 60_000)
    await record(7)
    await env.DB.exec('UPDATE snapshots SET depth_usd = NULL')
    const { body } = await getBoard()
    expect(body.data.rows.every((r) => r.liquidity === 'unknown' && !r.headline)).toBe(true)
  })

  it('serves a repeat request in the same minute from the edge cache', async () => {
    vi.setSystemTime(NOW_MS + 13 * 60_000)
    await record(13)
    await getBoard()
    await env.DB.exec('DELETE FROM snapshots; DELETE FROM bars_15m')
    const { body } = await getBoard()
    expect(body.data.rows).toHaveLength(TICKERS.length)
  })

  it('shows 24 h volume once the swap logs cover 90% of the day, without changing the liquidity rule', async () => {
    vi.setSystemTime(NOW_MS + 30 * 60_000)
    const fullDay = { blocks: 86_400 * 5, volumes: new Map<string, SwapVolume>(TICKERS.map((t, i) => [t.ticker, { volumeUsd: 1_000 * (i + 1), count: 1 }])) }
    await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), MINUTE(30), fullDay))
    await refreshBar(env.DB, MINUTE(30))
    const { body } = await getBoard()
    expect(body.data.volumeCoverage).toBe(1)
    expect(body.data.rows.find((r) => r.ticker === 'AMZN')?.volume24hUsd).toBe(2_000)
    expect(body.data.rows.find((r) => r.ticker === 'AAPL')).toMatchObject({ volume24hUsd: 1_000, liquidity: 'ok' })
  })

  it('hides volume while the logs cover less than 90% of the day', async () => {
    // A new 15-minute bar, so the volume cached by the test above doesn't apply.
    vi.setSystemTime(NOW_MS + 50 * 60_000)
    await record(50)
    const { body } = await getBoard()
    expect(body.data.volumeCoverage).toBe(0)
    expect(body.data.rows.every((r) => r.volume24hUsd === null)).toBe(true)
  })

  it('returns an empty board before anything is recorded', async () => {
    vi.setSystemTime(NOW_MS + 21 * 60_000)
    const { body } = await getBoard()
    expect(body.data.rows).toEqual([])
    expect(body.data.minuteTs).toBeNull()
  })
})
