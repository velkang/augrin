import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import { encodeFunctionResult, parseAbi } from 'viem'
import worker from '../../src/index'
import { insertSnapshots } from '../../src/snapshots'
import { refreshBar } from '../../src/bars'
import { buildSnapshotRows } from '../../src/snapshot-rows'
import { CALL_LOG, decodeSnapshot, TICKERS } from '@augrin/chain'
import { fullResults, rpcResponse } from '@augrin/chain/testing'

/** Sun 22 Nov 2026 18:00 UTC: weekend; the last session was Fri 20 Nov 14:30–21:00 UTC. */
const NOW_MS = Date.UTC(2026, 10, 22, 18)
const FRIDAY_OPEN_S = Date.UTC(2026, 10, 20, 14, 30) / 1000

const abi = parseAbi([
  'struct GapInfo { uint256 twapPrice; uint256 feedPrice; uint80 feedRoundId; int256 feedAnswer; uint256 feedUpdatedAt; uint256 multiplier; bool paused; int256 gap; }',
  'function gapInfo(string ticker) view returns (GapInfo)',
])
const gapInfoHex = encodeFunctionResult({
  abi,
  functionName: 'gapInfo',
  result: {
    twapPrice: 101n * 10n ** 18n,
    feedPrice: 100n * 10n ** 18n,
    feedRoundId: 1n,
    feedAnswer: 10_000_000_000n,
    feedUpdatedAt: 1_795_218_160n,
    multiplier: 10n ** 18n,
    paused: false,
    gap: 10n ** 16n,
  },
})

interface TickerBody {
  success: boolean
  error?: string
  data: {
    ticker: string
    symbol: string
    callLog: string
    sinceTs: number
    market: { open: boolean; phase: string }
    row: { status: string; gap: number | null } | null
    history: { t: number; pool: number | null; feed: number | null }[]
    onchain: { gap: number; twapPrice: number } | null
  }
}

async function record(ts: number) {
  await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), ts))
  await refreshBar(env.DB, ts)
}

async function get(path: string): Promise<{ status: number; body: TickerBody }> {
  const res = await worker.fetch(new Request(`https://augrin.test${path}`), env, {} as ExecutionContext)
  return { status: res.status, body: await res.json() }
}

let fetchSpy: ReturnType<typeof vi.spyOn>

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots; DELETE FROM bars_15m')
  vi.useFakeTimers({ toFake: ['Date'] })
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { params: [{ to: string }] }
    expect(body.params[0].to.toLowerCase()).toBe(CALL_LOG.toLowerCase())
    return rpcResponse(gapInfoHex)
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('GET /api/tickers/:ticker', () => {
  it('returns history since the last session, the latest gap and the onchain gap', async () => {
    vi.setSystemTime(NOW_MS)
    await record(FRIDAY_OPEN_S - 3600) // before the session: not in the chart
    await record(FRIDAY_OPEN_S + 60)
    await record(NOW_MS / 1000 - 60)
    const { status, body } = await get('/api/tickers/nvda')
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ ticker: 'NVDA', symbol: 'NVDAc', callLog: CALL_LOG, sinceTs: FRIDAY_OPEN_S })
    expect(body.data.history).toHaveLength(2)
    expect(body.data.history[0].t).toBe(FRIDAY_OPEN_S)
    expect(body.data.history[0].pool).toBeCloseTo(100 / 49, 6)
    expect(body.data.row?.status).toBe('ok')
    expect(body.data.market).toMatchObject({ open: false, phase: 'weekend' })
    expect(body.data.onchain).toMatchObject({ gap: 0.01, twapPrice: 101 })
  })

  it('takes an explicit window in hours', async () => {
    vi.setSystemTime(NOW_MS + 60_000)
    await record(NOW_MS / 1000 - 3 * 3600)
    await record(NOW_MS / 1000)
    const { body } = await get('/api/tickers/AAPL?hours=2')
    expect(body.data.history).toHaveLength(1)
  })

  it('still answers when the onchain read fails', async () => {
    vi.setSystemTime(NOW_MS + 2 * 60_000)
    await record(NOW_MS / 1000 + 60)
    fetchSpy.mockImplementation(async () => new Response('down', { status: 503 }))
    const { status, body } = await get('/api/tickers/TSLA')
    expect(status).toBe(200)
    expect(body.data.onchain).toBeNull()
  })

  it('serves a repeat request in the same minute from the edge cache', async () => {
    vi.setSystemTime(NOW_MS + 4 * 60_000)
    await record(NOW_MS / 1000 + 180)
    const first = await get('/api/tickers/MSFT')
    await env.DB.exec('DELETE FROM snapshots; DELETE FROM bars_15m')
    const again = await get('/api/tickers/MSFT')
    expect(again.body.data.row?.status).toBe('ok')
    expect(again.body.data.history).toEqual(first.body.data.history)
  })

  it('reuses the cached board for the ticker row', async () => {
    vi.setSystemTime(NOW_MS + 5 * 60_000)
    await record(NOW_MS / 1000 + 240)
    await worker.fetch(new Request('https://augrin.test/api/board'), env, {} as ExecutionContext)
    await env.DB.exec('DELETE FROM snapshots; DELETE FROM bars_15m')
    const { body } = await get('/api/tickers/GOOGL')
    expect(body.data.row?.status).toBe('ok')
    expect(body.data.history).toEqual([])
  })

  it('rejects an unknown ticker and a bad window', async () => {
    vi.setSystemTime(NOW_MS + 3 * 60_000)
    const unknown = await get('/api/tickers/XYZ')
    expect(unknown.status).toBe(404)
    expect(unknown.body).toMatchObject({ success: false, error: 'Unknown ticker' })
    for (const hours of ['0', '200', 'abc', '1.5e9']) {
      const bad = await get(`/api/tickers/NVDA?hours=${hours}`)
      expect(bad.status).toBe(400)
      expect(bad.body.error).toBe('hours must be a whole number from 1 to 168')
    }
  })
})
