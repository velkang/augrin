import { beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import { recordSnapshot } from '../../src/record'
import { insertSnapshots } from '../../src/snapshots'
import { buildSnapshotRows } from '../../src/snapshot-rows'
import { decodeSnapshot } from '@augrin/chain'
import { TICKERS } from '@augrin/chain'
import { BLOCK_NUMBER, fullResults, rpcResponse } from '@augrin/chain/testing'
import { encodeAbiParameters, type Hex } from 'viem'
import { SWAP_TOPIC } from '@augrin/chain'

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

/** A Swap log as HyperSync returns it (address, data, topic0); `usdc` is amount0 in raw units. */
const swapLog = (pool: string, usdc: bigint) => ({
  address: pool.toLowerCase(),
  topic0: SWAP_TOPIC,
  data: encodeAbiParameters(
    [{ type: 'int256' }, { type: 'int256' }, { type: 'uint160' }, { type: 'uint128' }, { type: 'int24' }],
    [usdc, -1n, 1n, 1n, 0],
  ) as Hex,
})

interface HypersyncBody { from_block: number; to_block: number }

/** The RPC answers the multicall with `blockNumber`; HyperSync answers with `logs` (or an HTTP error). */
function chainFetcher(blockNumber: bigint, logs: unknown[] | number = []) {
  return vi.fn(async (url: string, init: RequestInit) => {
    if (!url.includes('hypersync')) return rpcResponse(fullResults({ blockNumber }))
    if (typeof logs === 'number') return new Response('busy', { status: logs })
    const body = JSON.parse(init.body as string) as HypersyncBody
    return new Response(JSON.stringify({ data: [{ logs }], next_block: body.to_block }))
  })
}

const hypersyncCalls = (fetcher: ReturnType<typeof chainFetcher>): HypersyncBody[] =>
  fetcher.mock.calls.filter((c) => String(c[0]).includes('hypersync')).map((c) => JSON.parse((c[1] as RequestInit).body as string) as HypersyncBody)

async function swapColumns(minute: number, ticker: string) {
  return env.DB.prepare('SELECT swap_volume_usd, swap_count, swap_blocks FROM snapshots WHERE minute_ts = ? AND ticker = ?').bind(minute, ticker).first()
}

const record = (scheduledTime: number, fetcher: ReturnType<typeof chainFetcher>, hypersyncToken: string | null = 'tok') =>
  recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], hypersyncToken, scheduledTime, fetcher })

describe('recordSnapshot', () => {
  beforeEach(async () => {
    await env.DB.exec('DELETE FROM snapshots')
  })

  it('does one multicall and writes 10 rows for the minute', async () => {
    const fetcher = chainFetcher(BLOCK_NUMBER)
    const result = await record(MINUTE_MS + 1234, fetcher)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(result).toEqual({ minuteTs: MINUTE_MS / 1000, inserted: TICKERS.length, failedTickers: [], volumeError: null })
    expect(await countRows(MINUTE_MS / 1000)).toBe(TICKERS.length)
  })

  it('reports tickers whose reads failed but still stores their rows', async () => {
    const fetcher = vi.fn(async () => rpcResponse(fullResults({ failTicker: 4 })))
    const result = await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], hypersyncToken: null, scheduledTime: MINUTE_MS + 60_000, fetcher })
    expect(result.failedTickers).toEqual([TICKERS[4].ticker])
    expect(result.inserted).toBe(TICKERS.length)
  })

  it('falls back to the next RPC and still records the minute', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(rpcResponse(fullResults()))
    const result = await recordSnapshot({ db: env.DB, rpcUrls: ['https://a.test', 'https://b.test'], hypersyncToken: null, scheduledTime: MINUTE_MS + 120_000, fetcher })
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual(['https://a.test', 'https://b.test'])
    expect(result.inserted).toBe(TICKERS.length)
  })

  it('throws with every RPC error, labelled by position not URL, when all RPCs fail', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
    await expect(recordSnapshot({ db: env.DB, rpcUrls: ['https://secret.test/key', 'https://b.test'], hypersyncToken: null, scheduledTime: MINUTE_MS, fetcher }))
      .rejects.toThrow(/^snapshot read failed: rpc1 RPC HTTP 429; rpc2 RPC HTTP 503$/)
  })

  it('records swap volume from the block after the previous minute up to this block', async () => {
    const first = MINUTE_MS + 300_000
    await record(first, chainFetcher(1_000n))
    const fetcher = chainFetcher(1_300n, [swapLog(TICKERS[0].pool, 1_500_000_000n), swapLog(TICKERS[0].pool, -500_000_000n)])
    const result = await record(first + 60_000, fetcher)
    expect(result.volumeError).toBeNull()
    expect(hypersyncCalls(fetcher)[0]).toMatchObject({ from_block: 1_001, to_block: 1_301 })
    expect(await swapColumns(first / 1000 + 60, TICKERS[0].ticker)).toEqual({ swap_volume_usd: 2_000, swap_count: 2, swap_blocks: 300 })
    expect(await swapColumns(first / 1000 + 60, TICKERS[1].ticker)).toEqual({ swap_volume_usd: 0, swap_count: 0, swap_blocks: 300 })
  })

  it('covers one minute of blocks when there is no previous row, and caps a long gap', async () => {
    const start = MINUTE_MS + 600_000
    const fetcher = chainFetcher(50_000n)
    await record(start, fetcher)
    expect(hypersyncCalls(fetcher)[0]).toMatchObject({ from_block: 50_000 - 299, to_block: 50_001 })
    const later = chainFetcher(80_000n)
    await record(start + 120 * 60_000, later)
    expect(hypersyncCalls(later)[0]).toMatchObject({ from_block: 80_000 - 8_999 })
    expect(await swapColumns(start / 1000 + 7200, TICKERS[0].ticker)).toMatchObject({ swap_blocks: 9_000 })
  })

  it('skips the log read when no new block was produced', async () => {
    const start = MINUTE_MS + 900_000
    await record(start, chainFetcher(70_000n))
    const same = chainFetcher(70_000n)
    await record(start + 60_000, same)
    expect(hypersyncCalls(same)).toEqual([])
    expect(await swapColumns(start / 1000 + 60, TICKERS[0].ticker)).toEqual({ swap_volume_usd: 0, swap_count: 0, swap_blocks: 0 })
  })

  it('still stores the snapshot when HyperSync fails or no token is set, with volume left empty', async () => {
    const start = MINUTE_MS + 1_200_000
    const failed = await record(start, chainFetcher(90_000n, 429))
    expect(failed.inserted).toBe(TICKERS.length)
    expect(failed.volumeError).toBe('swap logs: HyperSync HTTP 429')
    expect(await swapColumns(start / 1000, TICKERS[0].ticker)).toEqual({ swap_volume_usd: null, swap_count: null, swap_blocks: null })
    const noToken = await record(start + 60_000, chainFetcher(90_300n), null)
    expect(noToken.volumeError).toBe('swap logs: no HYPERSYNC_TOKEN set')
  })

  it('throws when no RPC is configured', async () => {
    await expect(recordSnapshot({ db: env.DB, rpcUrls: [], hypersyncToken: null, scheduledTime: MINUTE_MS }))
      .rejects.toThrow(/no RPC URL configured/)
  })
})
