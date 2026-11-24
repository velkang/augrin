import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import { decodeSnapshot, TICKERS } from '@augrin/chain'
import { fullResults } from '@augrin/chain/testing'
import fixture from '../fixtures/openai-response.json'
import worker from '../../src/index'
import { insertSnapshots } from '../../src/snapshots'
import { buildSnapshotRows } from '../../src/snapshot-rows'
import { refreshBar } from '../../src/bars'

/** Sun 22 Nov 2026 18:00 UTC: weekend. Fixture gaps are about −22% (pool 100 vs oracle 128.5), so they trigger. */
const SUNDAY_MS = Date.UTC(2026, 10, 22, 18)
/** Mon 23 Nov 2026 16:00 UTC: market open, never triggers. */
const MONDAY_OPEN_MS = Date.UTC(2026, 10, 23, 16)

const news = [
  { id: 101, datetime: 1_795_380_000, headline: 'Nvidia wins large AI order', source: 'Reuters', url: 'https://example.com/101', summary: 'Order.' },
  { id: 102, datetime: 1_795_370_000, headline: 'Chip stocks slide in Asia', source: 'Bloomberg', url: 'https://example.com/102', summary: 'Sector.' },
]

const keyed = { ...env, OPENAI_API_KEY: 'sk-test', FINNHUB_API_KEY: 'fh-test' } as Env

interface View {
  status: string
  trigger: string | null
  note: string | null
  explanation: { bullets: string[]; sources: { id: number; url: string }[]; confidence: string; noClearNews: boolean; createdAt: number } | null
}

let calls: string[]

function stubFetch(openai: () => Response = () => new Response(JSON.stringify(fixture))) {
  calls = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    calls.push(url)
    if (url.includes('finnhub.io')) return new Response(JSON.stringify(news))
    if (url.includes('coinbase.com')) return new Response(JSON.stringify({ data: { amount: '97000.5' } }))
    if (url.includes('gateway.ai.cloudflare.com')) return openai()
    return new Response('unexpected', { status: 500 })
  })
}

async function record(ts: number) {
  await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), ts))
  await refreshBar(env.DB, ts)
}

async function explain(ticker: string, e: Env = keyed): Promise<{ status: number; body: { success: boolean; error?: string; data: View } }> {
  const res = await worker.fetch(new Request(`https://augrin.test/api/tickers/${ticker}/explanation`), e, {} as ExecutionContext)
  return { status: res.status, body: await res.json() }
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots; DELETE FROM bars_15m; DELETE FROM explanations')
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('GET /api/tickers/:ticker/explanation', () => {
  it('writes an explanation from the news when the gap triggers, and stores it', async () => {
    vi.setSystemTime(SUNDAY_MS)
    await record(SUNDAY_MS / 1000 - 60)
    stubFetch()
    const { status, body } = await explain('NVDA')
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ status: 'ready', trigger: 'gap' })
    expect(body.data.explanation?.sources.map((s) => s.id)).toEqual([101, 102])
    expect(body.data.explanation?.bullets).toHaveLength(3)
    expect(calls.some((u) => u.includes('symbol=NVDA'))).toBe(true)
    expect(calls.some((u) => u.includes('coinbase.com'))).toBe(false)
    const stored = await env.DB.prepare('SELECT ticker, trigger_kind, confidence, input_tokens FROM explanations').all()
    expect(stored.results).toEqual([{ ticker: 'NVDA', trigger_kind: 'gap', confidence: 'medium', input_tokens: 612 }])
  })

  it('reuses a fresh explanation instead of asking again', async () => {
    vi.setSystemTime(SUNDAY_MS + 60_000)
    await record(SUNDAY_MS / 1000)
    stubFetch()
    await explain('AAPL')
    vi.setSystemTime(SUNDAY_MS + 30 * 60_000)
    await record(SUNDAY_MS / 1000 + 29 * 60)
    stubFetch()
    const { body } = await explain('AAPL')
    expect(body.data.status).toBe('ready')
    expect(calls.filter((u) => u.includes('gateway.ai'))).toEqual([])
  })

  it('adds the BTC price for MSTR', async () => {
    vi.setSystemTime(SUNDAY_MS + 2 * 60_000)
    await record(SUNDAY_MS / 1000 + 60)
    stubFetch()
    await explain('MSTR')
    expect(calls.some((u) => u.includes('coinbase.com'))).toBe(true)
  })

  it('stays quiet while the market is open', async () => {
    vi.setSystemTime(MONDAY_OPEN_MS)
    await record(MONDAY_OPEN_MS / 1000 - 60)
    stubFetch()
    const { body } = await explain('NVDA')
    expect(body.data).toMatchObject({ status: 'quiet', trigger: null, explanation: null })
    expect(calls).toEqual([])
  })

  it('says it is not set up when the keys are missing', async () => {
    vi.setSystemTime(SUNDAY_MS + 3 * 60_000)
    await record(SUNDAY_MS / 1000 + 120)
    stubFetch()
    const { body } = await explain('NVDA', env)
    expect(body.data).toMatchObject({ status: 'unavailable', explanation: null })
    expect(calls).toEqual([])
  })

  it('reports an error and stores nothing when OpenAI fails', async () => {
    vi.setSystemTime(SUNDAY_MS + 4 * 60_000)
    await record(SUNDAY_MS / 1000 + 180)
    stubFetch(() => new Response('{}', { status: 500 }))
    const { status, body } = await explain('TSLA')
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ status: 'error', explanation: null })
    const { n } = (await env.DB.prepare('SELECT COUNT(*) AS n FROM explanations').first<{ n: number }>()) ?? { n: -1 }
    expect(n).toBe(0)
  })

  it('rejects an unknown ticker', async () => {
    vi.setSystemTime(SUNDAY_MS + 5 * 60_000)
    const { status, body } = await explain('XYZ')
    expect(status).toBe(404)
    expect(body).toMatchObject({ success: false, error: 'Unknown ticker' })
  })
})
