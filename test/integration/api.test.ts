import { beforeEach, describe, expect, it } from 'vitest'
import { env, SELF } from 'cloudflare:test'
import { insertSnapshots } from '../../worker/snapshots/repo'
import { buildSnapshotRows } from '../../worker/snapshots/rows'
import { decodeSnapshot } from '../../worker/onchain/multicall'
import { TICKERS } from '../../worker/config/constants'
import { fullResults } from '../fixtures'

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots')
})

describe('GET /api/health', () => {
  it('reports the latest recorded minute and its row count', async () => {
    await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), 2_000_000_040))
    const res = await SELF.fetch('https://offhours.test/api/health')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=30')
    const body = await res.json<{ success: boolean; data: { latestMinuteTs: number; rowsAtLatest: number; rowsLastHour: number } }>()
    expect(body.success).toBe(true)
    expect(body.data.latestMinuteTs).toBe(2_000_000_040)
    expect(body.data.rowsAtLatest).toBe(TICKERS.length)
  })

  it('works on an empty table', async () => {
    const res = await SELF.fetch('https://offhours.test/api/health')
    const body = await res.json<{ data: { latestMinuteTs: number | null } }>()
    expect(body.data.latestMinuteTs).toBeNull()
  })
})

describe('GET /api/snapshots/latest', () => {
  it('returns the rows of the latest minute', async () => {
    await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), 2_000_000_100))
    const res = await SELF.fetch('https://offhours.test/api/snapshots/latest')
    const body = await res.json<{ success: boolean; data: { ticker: string; pool_price: number }[] }>()
    expect(body.data).toHaveLength(TICKERS.length)
    expect(body.data[0]).toMatchObject({ ticker: 'AAPL', pool_price: 100 })
  })

  it('returns 404 JSON for unknown API routes', async () => {
    const res = await SELF.fetch('https://offhours.test/api/nope')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ success: false, error: 'Not found' })
  })
})
