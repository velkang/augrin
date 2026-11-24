import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import { decodeSnapshot, TICKERS } from '@augrin/chain'
import { fullResults } from '@augrin/chain/testing'
import fixture from '../fixtures/openai-response.json'
import worker from '../../src/index'
import { insertSnapshots } from '../../src/snapshots'
import { buildSnapshotRows } from '../../src/snapshot-rows'
import { refreshBar } from '../../src/bars'

// Temporary: the one-off live check of the explanation path (removed after it runs once).
const NOW_MS = Date.UTC(2026, 10, 24, 10)
const keyed = { ...env, OPENAI_API_KEY: 'sk', FINNHUB_API_KEY: 'fh', AI_GATEWAY_TOKEN: 'gw', CHECK_TOKEN: 'c'.repeat(32) } as Env
const news = [{ id: 1, datetime: 1_795_500_000, headline: 'Order', source: 'Reuters', url: 'https://example.com/1', summary: '' }]

async function check(e: Env, token: string | null) {
  const headers = token ? { 'x-check-token': token } : undefined
  const res = await worker.fetch(new Request('https://augrin.test/api/admin/explain-check?ticker=NVDA', { method: 'POST', headers }), e, {} as ExecutionContext)
  return { status: res.status, body: await res.json<{ success: boolean; data?: Record<string, unknown> }>() }
}

function stub(openaiStatus = 200) {
  const urls: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    urls.push(url)
    if (url.includes('finnhub.io')) return new Response(JSON.stringify(news))
    if (url.includes('gateway.ai')) {
      expect((init?.headers as Record<string, string>)['cf-aig-authorization']).toBe('Bearer gw')
      return openaiStatus === 200 ? new Response(JSON.stringify(fixture)) : new Response('{}', { status: openaiStatus })
    }
    return new Response('x', { status: 500 })
  })
  return urls
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots; DELETE FROM bars_15m; DELETE FROM explanations')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW_MS)
  await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), NOW_MS / 1000 - 60))
  await refreshBar(env.DB, NOW_MS / 1000 - 60)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('POST /api/admin/explain-check', () => {
  it('is hidden without a configured token and refuses a wrong one', async () => {
    expect((await check(env, 'c'.repeat(32))).status).toBe(404)
    expect((await check(keyed, null)).status).toBe(404)
    expect((await check(keyed, 'd'.repeat(32))).status).toBe(404)
  })

  it('runs news → gateway → OpenAI → source check once, and stores nothing', async () => {
    stub()
    const { status, body } = await check(keyed, 'c'.repeat(32))
    expect(status).toBe(200)
    expect(body.data).toMatchObject({ ok: true, stage: 'done', newsCount: 1, confidence: 'medium', noClearNews: false })
    const { n } = (await env.DB.prepare('SELECT COUNT(*) AS n FROM explanations').first<{ n: number }>()) ?? { n: -1 }
    expect(n).toBe(0)
  })

  it('names the stage that failed', async () => {
    stub(401)
    const { body } = await check(keyed, 'c'.repeat(32))
    expect(body.data).toMatchObject({ ok: false, stage: 'openai', error: 'OpenAI HTTP 401' })
  })
})
