import { describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import { recordSnapshot } from '../../worker/jobs/record'
import { insertSnapshots } from '../../worker/snapshots/repo'
import { buildSnapshotRows } from '../../worker/snapshots/rows'
import { decodeSnapshot } from '../../worker/onchain/multicall'
import { TICKERS } from '../../worker/config/constants'
import { fullResults, rpcResponse } from '../fixtures'

const MINUTE_MS = 1_795_262_400_000

async function countRows(minute: number) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM snapshots WHERE minute_ts = ?').bind(minute).first<{ n: number }>()
  return r?.n ?? 0
}

describe('insertSnapshots', () => {
  it('inserts one row per ticker and ignores a repeat of the same minute (insert-only)', async () => {
    const rows = buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), 1_000_020)
    expect(await insertSnapshots(env.DB, rows)).toBe(TICKERS.length)
    const changed = rows.map((r) => ({ ...r, poolPrice: 999 }))
    expect(await insertSnapshots(env.DB, changed)).toBe(0)
    const row = await env.DB.prepare('SELECT * FROM snapshots WHERE minute_ts = ? AND ticker = ?').bind(1_000_020, TICKERS[0].ticker).first()
    expect(row).toMatchObject({ pool_price: 100, cl_price: 128.5, paused: 0, sqrt_price_x96: (2n ** 96n).toString() })
  })

  it('does nothing for an empty batch', async () => {
    expect(await insertSnapshots(env.DB, [])).toBe(0)
  })
})

describe('recordSnapshot', () => {
  it('does one multicall and writes 10 rows for the minute', async () => {
    const fetcher = vi.fn(async () => rpcResponse(fullResults()))
    const result = await recordSnapshot({ db: env.DB, rpcUrl: 'https://rpc.test', scheduledTime: MINUTE_MS + 1234, fetcher })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ minuteTs: MINUTE_MS / 1000, inserted: TICKERS.length, failedTickers: [] })
    expect(await countRows(MINUTE_MS / 1000)).toBe(TICKERS.length)
  })

  it('reports tickers whose reads failed but still stores their rows', async () => {
    const fetcher = vi.fn(async () => rpcResponse(fullResults({ failTicker: 4 })))
    const result = await recordSnapshot({ db: env.DB, rpcUrl: 'https://rpc.test', scheduledTime: MINUTE_MS + 60_000, fetcher })
    expect(result.failedTickers).toEqual([TICKERS[4].ticker])
    expect(result.inserted).toBe(TICKERS.length)
  })

  it('retries the RPC once and still records the minute', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(rpcResponse(fullResults()))
    const result = await recordSnapshot({ db: env.DB, rpcUrl: 'https://rpc.test', scheduledTime: MINUTE_MS + 120_000, fetcher, retryDelayMs: 0 })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(result.inserted).toBe(TICKERS.length)
  })

  it('throws with context when the RPC fails twice', async () => {
    const fetcher = vi.fn(async () => new Response('', { status: 429 }))
    await expect(recordSnapshot({ db: env.DB, rpcUrl: 'https://rpc.test', scheduledTime: MINUTE_MS, fetcher, retryDelayMs: 0 }))
      .rejects.toThrow(/snapshot read failed: RPC HTTP 429/)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
