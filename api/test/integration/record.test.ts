import { beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import { recordSnapshot } from '../../src/record'
import { insertSnapshots } from '../../src/snapshots'
import { buildSnapshotRows } from '../../src/snapshot-rows'
import { decodeSnapshot } from '@augrin/chain'
import { TICKERS } from '@augrin/chain'
import { BLOCK_NUMBER, fullResults, rpcResponse } from '@augrin/chain/testing'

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

/** Answers the multicall with `blockNumber`. */
function chainFetcher(blockNumber: bigint) {
  return vi.fn(async () => rpcResponse(fullResults({ blockNumber })))
}

describe('recordSnapshot', () => {
  beforeEach(async () => {
    await env.DB.exec('DELETE FROM snapshots')
  })

  it('does one multicall and writes 10 rows for the minute', async () => {
    const fetcher = chainFetcher(BLOCK_NUMBER)
    const result = await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: MINUTE_MS + 1234, fetcher })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ minuteTs: MINUTE_MS / 1000, inserted: TICKERS.length, failedTickers: [] })
    expect(await countRows(MINUTE_MS / 1000)).toBe(TICKERS.length)
  })

  it('reports tickers whose reads failed but still stores their rows', async () => {
    const fetcher = vi.fn(async () => rpcResponse(fullResults({ failTicker: 4 })))
    const result = await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: MINUTE_MS + 60_000, fetcher })
    expect(result.failedTickers).toEqual([TICKERS[4].ticker])
    expect(result.inserted).toBe(TICKERS.length)
  })

  it('falls back to the next RPC and still records the minute', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(rpcResponse(fullResults()))
    const result = await recordSnapshot({ db: env.DB, rpcUrls: ['https://a.test', 'https://b.test'], scheduledTime: MINUTE_MS + 120_000, fetcher })
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual(['https://a.test', 'https://b.test'])
    expect(result.inserted).toBe(TICKERS.length)
  })

  it('throws with every RPC error, labelled by position not URL, when all RPCs fail', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
    await expect(recordSnapshot({ db: env.DB, rpcUrls: ['https://secret.test/key', 'https://b.test'], scheduledTime: MINUTE_MS, fetcher }))
      .rejects.toThrow(/^snapshot read failed: rpc1 RPC HTTP 429; rpc2 RPC HTTP 503$/)
  })

  it('throws when no RPC is configured', async () => {
    await expect(recordSnapshot({ db: env.DB, rpcUrls: [], scheduledTime: MINUTE_MS }))
      .rejects.toThrow(/no RPC URL configured/)
  })
})
