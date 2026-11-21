import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest'
import { env } from 'cloudflare:test'
import worker from '../../worker/index'
import { insertSnapshots } from '../../worker/snapshots/repo'
import { buildSnapshotRows } from '../../worker/snapshots/rows'
import { decodeSnapshot } from '../../worker/onchain/multicall'
import { TICKERS } from '../../worker/config/constants'
import { fullResults } from '../fixtures'

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.UTC(2026, 10, 21, 12))
})
afterEach(() => vi.useRealTimers())

describe('GET /api/gaps', () => {
  it('computes the gap per ticker from the latest snapshot', async () => {
    const fresh = Date.UTC(2026, 10, 21, 11, 59) / 1000
    await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), fresh))
    const res = await worker.fetch(new Request('https://offhours.test/api/gaps'), env, {} as ExecutionContext)
    const body = await res.json<{ success: boolean; data: { market: { phase: string }; minuteTs: number; gaps: { ticker: string; status: string; gap: number | null; multiplier: number }[] } }>()
    expect(body.success).toBe(true)
    expect(body.data.market.phase).toBe('weekend')
    expect(body.data.minuteTs).toBe(Date.UTC(2026, 10, 21, 11, 59) / 1000)
    expect(body.data.gaps).toHaveLength(TICKERS.length)
    // fixture: pool 100, feed 128.5 → 100/128.5 − 1
    expect(body.data.gaps[0]).toMatchObject({ ticker: 'AAPL', status: 'ok', multiplier: 1.00054 })
    expect(body.data.gaps[0].gap).toBeCloseTo(100 / 128.5 - 1, 10)
    expect(body.data.gaps[3].status).toBe('paused')
  })

  it('reports no-data when the latest snapshot is older than 5 minutes', async () => {
    const minute = Date.UTC(2026, 10, 21, 11, 50) / 1000
    await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), minute))
    const res = await worker.fetch(new Request('https://offhours.test/api/gaps'), env, {} as ExecutionContext)
    const body = await res.json<{ data: { snapshotAgeMinutes: number; gaps: { status: string; gap: number | null; note: string }[] } }>()
    expect(body.data.snapshotAgeMinutes).toBe(10)
    expect(body.data.gaps.every((g) => g.status === 'no-data' && g.gap === null)).toBe(true)
    expect(body.data.gaps[0].note).toMatch(/10 min old/)
  })

  it('returns an empty list before anything is recorded', async () => {
    const res = await worker.fetch(new Request('https://offhours.test/api/gaps'), env, {} as ExecutionContext)
    const body = await res.json<{ data: { minuteTs: number | null; gaps: unknown[] } }>()
    expect(body.data).toMatchObject({ minuteTs: null, gaps: [] })
  })
})
