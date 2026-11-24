import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import { CALL_LOG, CALL_LOG_DEPLOY_BLOCK } from '@augrin/chain'
import { indexCalls } from '../../../src/calls/call-index'
import { readAllCalls, readCursor } from '../../../src/calls/calls-store'
import { AUTHOR, RESOLVER, committedLog, fakeCall, fetchFor, newChain, resolvedLog, round, type ChainState } from './fake-chain'

let chain: ChainState
const run = () => indexCalls({ db: env.DB, rpcUrls: ['https://rpc.test'], hypersyncToken: 'hs' })

beforeEach(async () => {
  await env.DB.exec('DELETE FROM calls; DELETE FROM index_cursors')
  chain = newChain()
  vi.spyOn(globalThis, 'fetch').mockImplementation(fetchFor(chain))
})
afterEach(() => vi.restoreAllMocks())

describe('indexCalls', () => {
  it('starts at the deploy block, asks only for CallLog events, and stores each call from getCall', async () => {
    const c = fakeCall()
    chain.calls.set(0, c)
    chain.hypersync = { logs: [committedLog(0, c, 1)], nextBlock: 61_300_000 }
    expect(await run()).toEqual({ indexed: 1, nextBlock: 61_300_000 })
    const body = chain.hypersyncBodies[0] as { from_block: number; logs: { address: string[]; topics: string[][] }[] }
    expect(body.from_block).toBe(CALL_LOG_DEPLOY_BLOCK)
    expect(body.logs[0].address).toEqual([CALL_LOG])
    expect(body.logs[0].topics[0]).toHaveLength(2)
    const [row] = await readAllCalls(env.DB)
    expect(row).toMatchObject({
      callId: 0, author: AUTHOR, ticker: 'NVDA', direction: 'up', committedAt: c.committedAt, resolveAfter: c.resolveAfter,
      refRoundId: round(100).toString(), refPrice: 134, gapAtCommit: 0.0187, outcome: 'pending', resolvedPrice: null,
      commitTx: `0x${'1'.padStart(64, '0')}`, resolveTx: null, resolver: null,
    })
    expect(await readCursor(env.DB, 'calllog')).toBe(61_299_850) // 150 blocks are read again next tick (reorgs)
  })

  it('resumes from the cursor and records the resolution, keeping the commit tx', async () => {
    const c = fakeCall({ direction: 1 })
    chain.calls.set(3, c)
    chain.hypersync = { logs: [committedLog(3, c, 7)], nextBlock: 61_300_000 }
    await run()
    const done = { ...c, outcome: 2, resolvedRoundId: round(140), resolvedPrice: 13_500_000_000n, resolvedUpdatedAt: c.resolveAfter + 30 }
    chain.calls.set(3, done)
    chain.hypersync = { logs: [resolvedLog(3, done, 8)], nextBlock: 61_400_000 }
    await run()
    expect((chain.hypersyncBodies[1] as { from_block: number }).from_block).toBe(61_299_850)
    const [row] = await readAllCalls(env.DB)
    expect(row).toMatchObject({
      callId: 3, direction: 'down', outcome: 'miss', resolvedRoundId: round(140).toString(), resolvedPrice: 135, resolver: RESOLVER,
      commitTx: `0x${'7'.padStart(64, '0')}`, resolveTx: `0x${'8'.padStart(64, '0')}`,
    })
  })

  it('takes the resolution from the CallResolved event even when getCall still says pending (a lagging RPC)', async () => {
    const c = fakeCall()
    chain.calls.set(4, c) // getCall: still pending
    const resolved = { ...c, outcome: 1, resolvedRoundId: round(141), resolvedPrice: 13_600_000_000n, resolvedUpdatedAt: c.resolveAfter + 60 }
    chain.hypersync = { logs: [committedLog(4, c, 1), resolvedLog(4, resolved, 2)], nextBlock: 61_300_000 }
    await run()
    const [row] = await readAllCalls(env.DB)
    expect(row).toMatchObject({ outcome: 'hit', resolvedRoundId: round(141).toString(), resolvedPrice: 136, resolvedUpdatedAt: c.resolveAfter + 60, resolver: RESOLVER })
  })

  it('refreshes every field on a repeat (a reorg can give a call id to another tx), and keeps known tx hashes', async () => {
    chain.calls.set(5, fakeCall())
    chain.hypersync = { logs: [committedLog(5, fakeCall(), 1)], nextBlock: 61_300_000 }
    await run()
    const other = fakeCall({ marketId: 9, direction: 1 })
    chain.calls.set(5, other)
    chain.hypersync = { logs: [committedLog(5, other, 3)], nextBlock: 61_300_010 }
    await run()
    const [row] = await readAllCalls(env.DB)
    expect(row).toMatchObject({ ticker: 'TSLA', direction: 'down', commitTx: `0x${'3'.padStart(64, '0')}` })
  })

  it('never moves the cursor past the archive height HyperSync reports', async () => {
    vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify({ data: [], next_block: 99_000_000, archive_height: 61_300_000 })))
    expect(await run()).toEqual({ indexed: 0, nextBlock: 61_300_001 })
  })

  it('moves the cursor even when there are no new events', async () => {
    chain.hypersync = { logs: [], nextBlock: 61_250_000 }
    expect(await run()).toEqual({ indexed: 0, nextBlock: 61_250_000 })
    expect(await readCursor(env.DB, 'calllog')).toBe(61_249_850)
  })

  it('fails without moving the cursor when a log is malformed or getCall fails', async () => {
    chain.hypersync = { logs: [{ topic0: '0x1', data: '0x' }], nextBlock: 61_300_000 }
    await expect(run()).rejects.toThrow('malformed CallLog log')
    chain.hypersync = { logs: [{ ...committedLog(1, fakeCall(), 1), transaction_hash: '0xabc' }], nextBlock: 61_300_000 }
    await expect(run()).rejects.toThrow('malformed CallLog log')
    chain.hypersync = { logs: [committedLog(9, fakeCall(), 1)], nextBlock: 61_300_000 }
    await expect(run()).rejects.toThrow('getCall(9) failed')
    expect(await readCursor(env.DB, 'calllog')).toBeNull()
  })
})
