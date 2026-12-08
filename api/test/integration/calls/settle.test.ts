import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import { CALL_LOG } from '@augrin/chain'
import worker from '../../../src/index'
import { upsertCalls, type CallRow } from '../../../src/calls/calls-store'
import { feedOf, fetchFor, newChain, round, type ChainState } from './fake-chain'

const OPEN_S = Date.UTC(2026, 10, 30, 14, 30) / 1000

const call = (callId: number, o: Partial<CallRow> = {}): CallRow => ({
  callId, author: '0x00000000000000000000000000000000000000aa', ticker: 'NVDA', direction: 'up', committedAt: OPEN_S - 50_000, resolveAfter: OPEN_S,
  refRoundId: round(100).toString(), refPrice: 134, refUpdatedAt: OPEN_S - 60_000, gapAtCommit: 0.02, reasonHash: '0x', outcome: 'pending',
  resolvedRoundId: null, resolvedPrice: null, resolvedUpdatedAt: null, resolver: null, commitTx: '0x1', resolveTx: null, ...o,
})

let chain: ChainState

async function settle(id: string) {
  const res = await worker.fetch(new Request(`https://augrin.test/api/calls/${id}/settle`), env, {} as ExecutionContext)
  return { status: res.status, cache: res.headers.get('cache-control'), body: (await res.json()) as { success: boolean; data?: Record<string, unknown>; error?: string } }
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM calls')
  chain = newChain()
  vi.spyOn(globalThis, 'fetch').mockImplementation(fetchFor(chain))
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('GET /api/calls/:id/settle', () => {
  it('gives the first round at or after the open once it exists', async () => {
    await upsertCalls(env.DB, [call(4)])
    // rounds 100..130, one a minute; round 120 is the first at or after the open
    chain.feeds.set(feedOf('NVDA'), new Map(Array.from({ length: 31 }, (_, i) => [100 + i, { answer: 13_500_000_000n, updatedAt: OPEN_S + (i - 20) * 60 }])))
    vi.setSystemTime((OPEN_S + 3600) * 1000)
    const { status, cache, body } = await settle('4')
    expect(status).toBe(200)
    expect(cache).toBe('no-store')
    expect(body.data).toEqual({ callId: 4, contract: CALL_LOG, function: 'resolve(uint256,uint80)', outcome: 'pending', resolveAfter: OPEN_S, roundId: round(120).toString() })
  })

  it('has no round before the open, for a settled call, or when the feed has not updated', async () => {
    await upsertCalls(env.DB, [call(6), call(5, { outcome: 'hit' })])
    vi.setSystemTime((OPEN_S - 60) * 1000)
    expect((await settle('6')).body.data).toMatchObject({ roundId: null })
    vi.setSystemTime((OPEN_S + 3600) * 1000)
    expect((await settle('5')).body.data).toMatchObject({ outcome: 'hit', roundId: null })
    chain.feeds.set(feedOf('NVDA'), new Map([[100, { answer: 1n, updatedAt: OPEN_S - 600 }]]))
    expect((await settle('6')).body.data).toMatchObject({ roundId: null })
  })

  it('serves a repeat request from the cache, without another RPC search', async () => {
    await upsertCalls(env.DB, [call(7)])
    chain.feeds.set(feedOf('NVDA'), new Map(Array.from({ length: 31 }, (_, i) => [100 + i, { answer: 13_500_000_000n, updatedAt: OPEN_S + (i - 20) * 60 }])))
    vi.setSystemTime((OPEN_S + 7200) * 1000)
    expect((await settle('7')).body.data).toMatchObject({ roundId: round(120).toString() })
    const calls = chain.methods.length
    expect((await settle('7')).body.data).toMatchObject({ roundId: round(120).toString() })
    expect(chain.methods.length).toBe(calls)
  })

  it('refuses bad and unknown ids', async () => {
    expect(await settle('abc')).toMatchObject({ status: 400 })
    expect(await settle('99')).toMatchObject({ status: 404, body: { error: 'No such call' } })
  })
})
