import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test'
import { decodeSnapshot, TICKERS } from '@augrin/chain'
import { fullResults } from '@augrin/chain/testing'
import worker from '../../../src/index'
import { insertSnapshots } from '../../../src/snapshots'
import { buildSnapshotRows } from '../../../src/snapshot-rows'
import * as render from '../../../src/cards/card-render'

/** Sat 21 Nov 2026 12:00 UTC: weekend. */
const NOW_MS = Date.UTC(2026, 10, 21, 12)
const BUCKET = Math.floor(NOW_MS / 900_000)
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
const bucket = (env as unknown as { CARDS: R2Bucket }).CARDS

/** No real limiter or browser in tests; the test env has the real CARDS bucket (in-memory R2). */
const testEnv = { ...env, CARD_LIMITER: undefined, BROWSER: {} as Fetcher } as Env

async function call(path: string, init?: RequestInit, e: Env = testEnv) {
  const ctx = createExecutionContext()
  const res = await worker.fetch(new Request(`https://augrin.test${path}`, init), e, ctx)
  await waitOnExecutionContext(ctx)
  const type = res.headers.get('content-type') ?? ''
  return { status: res.status, type, cache: res.headers.get('cache-control'), body: type.includes('json') ? await res.json() : new Uint8Array(await res.arrayBuffer()) }
}

const post = (body: unknown, e?: Env) => call('/api/cards', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }, e)

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots')
  const stored = await bucket.list({ prefix: 'cards/' })
  await Promise.all(stored.objects.map((o) => bucket.delete(o.key)))
  // Creating a card starts a background render; by default it "fails" quietly so tests decide when images exist.
  vi.spyOn(render, 'screenshotCard').mockRejectedValue(new Error('no browser in tests'))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW_MS)
  await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), NOW_MS / 1000 - 60))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('share cards', () => {
  it('makes one brief card per 15 minutes and serves its frozen data', async () => {
    const made = await post({ kind: 'brief' })
    expect(made.status).toBe(200)
    expect(made.body).toEqual({
      success: true,
      data: { id: `brief-${BUCKET}`, shareUrl: `https://augrin.velkan.xyz/s/brief-${BUCKET}`, imageUrl: `https://augrin.velkan.xyz/api/cards/brief-${BUCKET}.png` },
    })
    const data = await call(`/api/cards/brief-${BUCKET}`)
    expect(data.cache).toContain('immutable')
    expect(data.body).toMatchObject({ success: true, data: { kind: 'brief', id: `brief-${BUCKET}`, createdAt: NOW_MS, market: { phase: 'weekend' } } })
    expect((data.body as { data: { rows: unknown[] } }).data.rows).toHaveLength(TICKERS.length)

    vi.setSystemTime(NOW_MS + 5 * 60_000)
    expect((await post({ kind: 'brief' })).body).toMatchObject({ data: { id: `brief-${BUCKET}` } })
    expect((await call(`/api/cards/brief-${BUCKET}`)).body).toMatchObject({ data: { createdAt: NOW_MS } })
  })

  it('makes a stock card', async () => {
    const made = await post({ kind: 'stock', ticker: 'nvda' })
    expect(made.body).toMatchObject({ data: { id: `stock-NVDA-${BUCKET}` } })
    expect((await call(`/api/cards/stock-NVDA-${BUCKET}`)).body).toMatchObject({ data: { kind: 'stock', row: { ticker: 'NVDA' } } })
  })

  it('starts rendering when the card is made, and stores the image once', async () => {
    const shot = vi.spyOn(render, 'screenshotCard').mockResolvedValue(PNG)
    await post({ kind: 'brief' })
    expect(await bucket.head(`cards/brief-${BUCKET}.png`)).not.toBeNull()
    await post({ kind: 'brief' })
    expect(shot).toHaveBeenCalledTimes(1)
  })

  it('renders the image on first request when it is not stored yet, then serves it from storage', async () => {
    await post({ kind: 'brief' }) // its background render fails (the default mock), so no image is stored
    const shot = vi.spyOn(render, 'screenshotCard').mockResolvedValue(PNG)
    shot.mockClear()
    const first = await call(`/api/cards/brief-${BUCKET}.png`)
    expect(first).toMatchObject({ status: 200, type: 'image/png' })
    expect(first.body).toEqual(PNG)
    const second = await call(`/api/cards/brief-${BUCKET}.png`)
    expect(second.body).toEqual(PNG)
    expect(shot).toHaveBeenCalledTimes(1)
    expect(shot.mock.calls[0][1]).toBe(`brief-${BUCKET}`)
  })

  it('reports a failed render without storing it', async () => {
    await post({ kind: 'stock', ticker: 'AAPL' })
    expect(await call(`/api/cards/stock-AAPL-${BUCKET}.png`)).toMatchObject({ status: 503, body: { error: 'Could not draw this card right now' } })
    expect(await bucket.head(`cards/stock-AAPL-${BUCKET}.png`)).toBeNull()
  })

  it('refuses unknown ids, cards never made, bad requests and too many cards', async () => {
    expect((await call('/api/cards/..%2Fsecrets')).status).toBe(404)
    expect((await call(`/api/cards/brief-${BUCKET + 99}.png`)).status).toBe(404)
    expect(await post({ kind: 'meme' })).toMatchObject({ status: 400, body: { error: 'kind must be brief, stock or call' } })
    expect(await post({ kind: 'call', callId: 999 })).toMatchObject({ status: 404, body: { error: 'No such call' } })
    const limited = { ...testEnv, CARD_LIMITER: { limit: async () => ({ success: false }) } } as unknown as Env
    expect(await post({ kind: 'brief' }, limited)).toMatchObject({ status: 429 })
  })
})
