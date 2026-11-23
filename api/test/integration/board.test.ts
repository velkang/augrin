import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import worker from '../../src/index'
import { insertSnapshots } from '../../src/snapshots'
import { buildSnapshotRows } from '../../src/snapshot-rows'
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
  volumeSource: string
  volumeError: string | null
  rows: BoardRow[]
}

/** TSLA (index 9) trades only $100K a day: thin. */
const dexBody = { pairs: TICKERS.map((t, i) => ({ pairAddress: t.pool, volume: { h24: i === 9 ? 100_000 : 5_000_000 } })) }

async function record(offsetMinutes: number) {
  await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), MINUTE(offsetMinutes)))
}

async function getBoard(): Promise<{ status: number; body: { success: boolean; data: Board } }> {
  const res = await worker.fetch(new Request('https://augrin.test/api/board'), env, {} as ExecutionContext)
  return { status: res.status, body: await res.json() }
}

let fetchSpy: ReturnType<typeof vi.spyOn>

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots')
  vi.useFakeTimers({ toFake: ['Date'] })
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(dexBody)))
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
    expect(body.data.volumeSource).toBe('dexscreener')
    const rows = body.data.rows
    expect(rows).toHaveLength(TICKERS.length)
    // Paused (META) and no-data rows go last; the rest by |gap|, largest first.
    expect(rows.at(-1)?.ticker).toBe('META')
    const gaps = rows.filter((r) => r.status === 'ok').map((r) => Math.abs(r.gap ?? 0))
    expect(gaps).toEqual([...gaps].sort((a, b) => b - a))
    const tsla = rows.find((r) => r.ticker === 'TSLA')
    // Depth from the snapshot: 500,000 USDC + 1,000 shares at $1.
    expect(tsla).toMatchObject({ symbol: 'TSLAc', liquidity: 'thin', volume24hUsd: 100_000, headline: false })
    expect(tsla?.depthUsd).toBeCloseTo(501_000, 0)
    const aapl = rows.find((r) => r.ticker === 'AAPL')
    expect(aapl).toMatchObject({ liquidity: 'ok', headline: true })
    // Three recorded minutes in three 15-minute buckets.
    expect(aapl?.spark).toEqual([100, 100, 100])
  })

  it('still answers when both volume sources are down, with liquidity unknown', async () => {
    vi.setSystemTime(NOW_MS + 7 * 60_000)
    await record(7)
    fetchSpy.mockImplementation(async () => new Response('busy', { status: 429 }))
    const { body } = await getBoard()
    expect(body.data.volumeSource).toBe('unavailable')
    expect(body.data.volumeError).toBe('DexScreener HTTP 429; GeckoTerminal HTTP 429')
    expect(body.data.rows[0].depthUsd).toBeGreaterThan(0)
    expect(body.data.rows.every((r) => r.liquidity === 'unknown' && !r.headline)).toBe(true)
  })

  it('serves a repeat request in the same minute from the edge cache', async () => {
    vi.setSystemTime(NOW_MS + 13 * 60_000)
    await record(13)
    await getBoard()
    const calls = fetchSpy.mock.calls.length
    await env.DB.exec('DELETE FROM snapshots')
    const { body } = await getBoard()
    expect(body.data.rows).toHaveLength(TICKERS.length)
    expect(fetchSpy.mock.calls.length).toBe(calls)
  })

  it('returns an empty board before anything is recorded', async () => {
    vi.setSystemTime(NOW_MS + 21 * 60_000)
    const { body } = await getBoard()
    expect(body.data.rows).toEqual([])
    expect(body.data.minuteTs).toBeNull()
  })
})
