import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createScheduledController, env } from 'cloudflare:test'
import worker from '../../../src/index'
import { KEEPER_CRON } from '../../../src/config'
import { addressWarning, keeperKeyOf } from '../../../src/calls/keeper-run'
import { privateKeyToAccount } from 'viem/accounts'
import { fetchFor, newChain, type ChainState } from './fake-chain'
import { KEEPER_ADDRESS } from '@augrin/chain'

let chain: ChainState

beforeEach(async () => {
  await env.DB.exec('DELETE FROM calls; DELETE FROM index_cursors; DELETE FROM keeper_txs')
  chain = newChain()
  vi.spyOn(globalThis, 'fetch').mockImplementation(fetchFor(chain))
})
afterEach(() => vi.restoreAllMocks())

describe('keeper cron', () => {
  it('runs the keeper, not the recorder, on its own trigger', async () => {
    const withToken = { ...env, HYPERSYNC_TOKEN: 'hs' } as Env
    await worker.scheduled(createScheduledController({ scheduledTime: 1_900_000_000_000, cron: KEEPER_CRON }), withToken)
    expect(chain.hypersyncBodies).toHaveLength(1)
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM snapshots WHERE minute_ts = 1900000000').first<{ n: number }>()
    expect(n?.n).toBe(0)
  })

  it('warns about failed steps without throwing', async () => {
    chain.hypersync = { logs: [{ topic0: '0x1' }], nextBlock: 1 }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await worker.scheduled(createScheduledController({ scheduledTime: 1_900_000_000_000, cron: KEEPER_CRON }), { ...env, HYPERSYNC_TOKEN: 'hs' } as Env)
    expect(warn).toHaveBeenCalledWith('keeper:', ['index: HyperSync returned a malformed CallLog log'])
  })
})

describe('keeperKeyOf', () => {
  it('accepts a 32-byte hex key and rejects anything else without echoing it', () => {
    const key = `0x${'1'.repeat(64)}`
    expect(keeperKeyOf({ KEEPER_PRIVATE_KEY: key })).toEqual({ key, error: null })
    expect(keeperKeyOf({ KEEPER_PRIVATE_KEY: ` ${'1'.repeat(64)} ` })).toEqual({ key, error: null })
    expect(keeperKeyOf({})).toEqual({ key: null, error: null })
    const bad = keeperKeyOf({ KEEPER_PRIVATE_KEY: 'not-a-key-secret' })
    expect(bad).toEqual({ key: null, error: 'KEEPER_PRIVATE_KEY is not a 32-byte hex key' })
    expect(JSON.stringify(bad)).not.toContain('not-a-key-secret')
  })
})

describe('addressWarning', () => {
  const key = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' as const // Anvil's public test key
  it("asks for KEEPER_ADDRESS once the key has sent something, and stays quiet on idle ticks", () => {
    expect(addressWarning(key, { commitTx: null, resolveTx: null })).toEqual([])
    expect(addressWarning(null, { commitTx: '0x1', resolveTx: null })).toEqual([])
    expect(addressWarning(key, { commitTx: '0x1', resolveTx: null }, null)).toEqual([
      `KEEPER_ADDRESS is not set; set it to ${privateKeyToAccount(key).address} so these calls count as Augrin's`,
    ])
  })

  it('warns when the key is for another address, and is quiet when it matches', () => {
    const own = privateKeyToAccount(key).address
    expect(addressWarning(key, { commitTx: null, resolveTx: '0x1' }, own.toLowerCase())).toEqual([])
    expect(addressWarning(key, { commitTx: '0x1', resolveTx: null })).toEqual([`keeper key is for ${own}, not KEEPER_ADDRESS ${KEEPER_ADDRESS}`])
  })
})
