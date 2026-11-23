import { beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import { recordSnapshot } from '../../src/record'
import { insertSnapshots } from '../../src/snapshots'
import { buildSnapshotRows } from '../../src/snapshot-rows'
import { decodeSnapshot } from '@augrin/chain'
import { TICKERS } from '@augrin/chain'
import { BLOCK_NUMBER, fullResults, rpcResponse } from '@augrin/chain/testing'
import { encodeAbiParameters, encodeEventTopics, parseAbi, type Hex } from 'viem'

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

const swapEvent = parseAbi(['event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)'])
const swapLog = (pool: string, usdc: bigint) => ({
  address: pool.toLowerCase(),
  topics: encodeEventTopics({ abi: swapEvent, eventName: 'Swap', args: {} }) as Hex[],
  data: encodeAbiParameters(
    [{ type: 'int256' }, { type: 'int256' }, { type: 'uint160' }, { type: 'uint128' }, { type: 'int24' }],
    [usdc, -1n, 1n, 1n, 0],
  ),
})

interface RpcCall { method: string; params: [{ fromBlock?: string; toBlock?: string }] }
const callsOf = (fetcher: ReturnType<typeof vi.fn>): RpcCall[] =>
  fetcher.mock.calls.map((c) => JSON.parse((c[1] as RequestInit).body as string) as RpcCall)

/** Answers the multicall with `blockNumber`, and eth_getLogs with `logs` (or an RPC error). */
function chainFetcher(blockNumber: bigint, logs: unknown[] | 'error') {
  return vi.fn(async (_url: string, init: RequestInit) => {
    const { method } = JSON.parse(init.body as string) as RpcCall
    if (method === 'eth_call') return rpcResponse(fullResults({ blockNumber }))
    if (logs === 'error') return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: 35, message: 'range too large' } }))
    return rpcResponse(logs)
  })
}

async function swapColumns(minute: number, ticker: string) {
  return env.DB.prepare('SELECT swap_volume_usd, swap_count, swap_blocks FROM snapshots WHERE minute_ts = ? AND ticker = ?').bind(minute, ticker).first()
}

describe('recordSnapshot', () => {
  beforeEach(async () => {
    await env.DB.exec('DELETE FROM snapshots')
  })

  it('does one multicall and writes 10 rows for the minute', async () => {
    const fetcher = chainFetcher(BLOCK_NUMBER, [])
    const result = await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: MINUTE_MS + 1234, fetcher })
    expect(callsOf(fetcher).map((c) => c.method)).toEqual(['eth_call', 'eth_getLogs'])
    expect(result).toEqual({ minuteTs: MINUTE_MS / 1000, inserted: TICKERS.length, failedTickers: [], volumeError: null })
    expect(await countRows(MINUTE_MS / 1000)).toBe(TICKERS.length)
  })

  it('reports tickers whose reads failed but still stores their rows', async () => {
    const fetcher = vi.fn(async (_url: string, init: RequestInit) =>
      rpcResponse(JSON.parse(init.body as string).method === 'eth_call' ? fullResults({ failTicker: 4 }) : []))
    const result = await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: MINUTE_MS + 60_000, fetcher })
    expect(result.failedTickers).toEqual([TICKERS[4].ticker])
    expect(result.inserted).toBe(TICKERS.length)
  })

  it('falls back to the next RPC and still records the minute', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(rpcResponse(fullResults()))
      .mockResolvedValueOnce(rpcResponse([]))
    const result = await recordSnapshot({ db: env.DB, rpcUrls: ['https://a.test', 'https://b.test'], scheduledTime: MINUTE_MS + 120_000, fetcher })
    expect(fetcher.mock.calls.map((c) => c[0]).slice(0, 2)).toEqual(['https://a.test', 'https://b.test'])
    expect(result.inserted).toBe(TICKERS.length)
  })

  it('throws with every RPC error, labelled by position not URL, when all RPCs fail', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
    await expect(recordSnapshot({ db: env.DB, rpcUrls: ['https://secret.test/key', 'https://b.test'], scheduledTime: MINUTE_MS, fetcher }))
      .rejects.toThrow(/^snapshot read failed: rpc1 RPC HTTP 429; rpc2 RPC HTTP 503$/)
  })

  it('records swap volume from the block after the previous minute up to this block', async () => {
    const first = MINUTE_MS + 300_000
    await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: first, fetcher: chainFetcher(1_000n, []) })
    const fetcher = chainFetcher(1_300n, [swapLog(TICKERS[0].pool, 1_500_000_000n), swapLog(TICKERS[0].pool, -500_000_000n)])
    const result = await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: first + 60_000, fetcher })
    expect(result.volumeError).toBeNull()
    expect(callsOf(fetcher)[1].params[0]).toMatchObject({ fromBlock: '0x3e9', toBlock: '0x514' })
    expect(await swapColumns(first / 1000 + 60, TICKERS[0].ticker)).toEqual({ swap_volume_usd: 2_000, swap_count: 2, swap_blocks: 300 })
    expect(await swapColumns(first / 1000 + 60, TICKERS[1].ticker)).toEqual({ swap_volume_usd: 0, swap_count: 0, swap_blocks: 300 })
  })

  it('covers one minute of blocks when there is no previous row, and caps a long gap', async () => {
    const start = MINUTE_MS + 600_000
    const fetcher = chainFetcher(50_000n, [])
    await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: start, fetcher })
    expect(callsOf(fetcher)[1].params[0]).toMatchObject({ fromBlock: `0x${(50_000 - 299).toString(16)}`, toBlock: `0x${(50_000).toString(16)}` })
    const later = chainFetcher(60_000n, [])
    await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: start + 60 * 60_000, fetcher: later })
    expect(callsOf(later)[1].params[0]).toMatchObject({ fromBlock: `0x${(60_000 - 2_999).toString(16)}` })
    expect(await swapColumns(start / 1000 + 3600, TICKERS[0].ticker)).toMatchObject({ swap_blocks: 3_000 })
  })

  it('skips the log read when no new block was produced', async () => {
    const start = MINUTE_MS + 900_000
    await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: start, fetcher: chainFetcher(70_000n, []) })
    const same = chainFetcher(70_000n, [])
    await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: start + 60_000, fetcher: same })
    expect(callsOf(same).map((c) => c.method)).toEqual(['eth_call'])
    expect(await swapColumns(start / 1000 + 60, TICKERS[0].ticker)).toEqual({ swap_volume_usd: 0, swap_count: 0, swap_blocks: 0 })
  })

  it('still stores the snapshot when the log read fails, with volume left empty', async () => {
    const start = MINUTE_MS + 1_200_000
    const result = await recordSnapshot({ db: env.DB, rpcUrls: ['https://rpc.test'], scheduledTime: start, fetcher: chainFetcher(80_000n, 'error') })
    expect(result.inserted).toBe(TICKERS.length)
    expect(result.volumeError).toBe('swap logs: rpc1 RPC error 35: range too large')
    expect(await swapColumns(start / 1000, TICKERS[0].ticker)).toEqual({ swap_volume_usd: null, swap_count: null, swap_blocks: null })
  })

  it('throws when no RPC is configured', async () => {
    await expect(recordSnapshot({ db: env.DB, rpcUrls: [], scheduledTime: MINUTE_MS }))
      .rejects.toThrow(/no RPC URL configured/)
  })
})
