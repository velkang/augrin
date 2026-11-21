import { afterEach, describe, expect, it, vi } from 'vitest'
import { createExecutionContext, createScheduledController, env } from 'cloudflare:test'
import worker from '../../worker/index'
import { fullResults, rpcResponse } from '../fixtures'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('scheduled handler', () => {
  it('records one minute of snapshots using the configured RPC URL', async () => {
    const fetchMock = vi.fn(async () => rpcResponse(fullResults()))
    vi.stubGlobal('fetch', fetchMock)
    await worker.scheduled(createScheduledController({ scheduledTime: 1_900_000_020_000, cron: '* * * * *' }), env)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://rpc.test')
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM snapshots WHERE minute_ts = 1900000020').first<{ n: number }>()
    expect(n?.n).toBe(10)
  })

  it('warns when some tickers failed to read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => rpcResponse(fullResults({ failTicker: 0 }))))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await worker.scheduled(createScheduledController({ scheduledTime: 1_900_000_080_000, cron: '* * * * *' }), env)
    expect(warn).toHaveBeenCalledOnce()
  })
})

describe('API errors', () => {
  it('returns a generic 500 without leaking details', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const res = await worker.fetch(new Request('https://offhours.test/api/health'), { ...env, DB: undefined as unknown as D1Database }, createExecutionContext())
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ success: false, error: 'Internal error' })
    expect(err).toHaveBeenCalledOnce()
  })
})
