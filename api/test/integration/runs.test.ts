import { afterEach, describe, expect, it, vi } from 'vitest'
import { createScheduledController, env } from 'cloudflare:test'
import worker from '../../src/index'
import { fullResults, rpcByMethod } from '@augrin/chain/testing'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const lastRun = () =>
  env.DB.prepare('SELECT * FROM cron_runs ORDER BY rowid DESC LIMIT 1').first<{ minute_ts: number; ok: number; inserted: number; failed: string | null; error: string | null; duration_ms: number }>()

describe('cron run log', () => {
  it('logs a successful run', async () => {
    vi.stubGlobal('fetch', vi.fn(rpcByMethod(fullResults({ failTicker: 1 }))))
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await worker.scheduled(createScheduledController({ scheduledTime: 1_910_000_040_000, cron: '* * * * *' }), env)
    expect(await lastRun()).toMatchObject({ minute_ts: 1_910_000_040, ok: 1, inserted: 10, failed: 'AMZN', error: 'swap logs: no HYPERSYNC_TOKEN set' })
  })

  it('logs a failed run with its error and rethrows so the failure shows in Cloudflare', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 403 })))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const controller = createScheduledController({ scheduledTime: 1_910_000_100_000, cron: '* * * * *' })
    await expect(worker.scheduled(controller, env)).rejects.toThrow(/RPC HTTP 403/)
    expect(await lastRun()).toMatchObject({ minute_ts: 1_910_000_100, ok: 0, inserted: 0, error: expect.stringMatching(/^snapshot read failed: rpc1 RPC HTTP 403; rpc2 RPC HTTP 403/) })
  })
})

describe('GET /api/runs', () => {
  it('lists the latest cron runs, newest first', async () => {
    await env.DB.prepare('INSERT INTO cron_runs (minute_ts, started_at, duration_ms, ok, inserted, failed, error) VALUES (?1, ?2, 5, 0, 0, NULL, ?3)')
      .bind(1_920_000_000, 1_920_000_000_000, 'boom').run()
    const res = await worker.fetch(new Request('https://offhours.test/api/runs'), env, {} as ExecutionContext)
    const body = await res.json<{ success: boolean; data: { minute_ts: number; error: string }[] }>()
    expect(body.success).toBe(true)
    expect(body.data[0]).toMatchObject({ minute_ts: 1_920_000_000, error: 'boom' })
  })
})
