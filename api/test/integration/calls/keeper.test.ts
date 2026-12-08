import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from 'cloudflare:test'
import type { Address, Hex } from 'viem'
import { runKeeper } from '../../../src/calls/keeper'
import { upsertCalls, type CallRow } from '../../../src/calls/calls-store'
import { readEntry, type Receipt } from '../../../src/calls/keeper-ledger'
import type { CommitArgs, KeeperWallet, ResolveArgs, SendOptions } from '../../../src/calls/keeper-wallet'
import { committedLog, fakeCall, feedOf, fetchFor, newChain, round, type ChainState } from './fake-chain'

const utc = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi)
const SUNDAY_1930 = utc(2026, 11, 30, 0, 30)
const OPEN_S = utc(2026, 11, 30, 14, 30) / 1000
const FRIDAY_8PM_S = utc(2026, 11, 28, 1) / 1000
const KEEPER: Address = '0x00000000000000000000000000000000000000cc'
const RPCS = ['https://rpc.test', 'https://rpc2.test']

interface Sent<T> { readonly items: readonly T[]; readonly options: SendOptions }

interface StubWallet extends KeeperWallet {
  commits: Sent<CommitArgs>[]
  resolves: Sent<ResolveArgs>[]
  receipts: Map<string, Receipt>
  reject: Set<string>
  chainNonce: { mined: number; pending: number }
  failSend: boolean
  failNonces: boolean
}

const hashOf = (prefix: string, n: number): Hex => `0x${prefix.repeat(63)}${n}` as Hex

function stubWallet(): StubWallet {
  const w: StubWallet = {
    commits: [], resolves: [], receipts: new Map(), reject: new Set(), chainNonce: { mined: 7, pending: 7 }, failSend: false, failNonces: false,
    address: () => KEEPER,
    nonces: async () => {
      if (w.failNonces) throw new Error('rpc down')
      return w.chainNonce
    },
    canCommit: async ([ticker]) => !w.reject.has(ticker),
    canResolve: async ([id]) => !w.reject.has(`call${id}`),
    commitCalls: async (items, options) => {
      if (w.failSend) throw new Error('send failed')
      w.commits.push({ items, options })
      return hashOf('c', w.commits.length)
    },
    resolveMany: async (items, options) => {
      w.resolves.push({ items, options })
      return hashOf('d', w.resolves.length)
    },
    receipt: async (hash) => w.receipts.get(hash) ?? 'unknown',
  }
  return w
}

let chain: ChainState
let wallet: StubWallet
const tick = (nowMs: number, opts: { wallet?: KeeperWallet | null; hypersync?: string | null; rpcUrls?: string[] } = {}) =>
  runKeeper({ db: env.DB, rpcUrls: opts.rpcUrls ?? RPCS, hypersyncToken: opts.hypersync === undefined ? 'hs' : opts.hypersync, wallet: opts.wallet === undefined ? wallet : opts.wallet, nowMs })

beforeEach(async () => {
  await env.DB.exec('DELETE FROM calls; DELETE FROM index_cursors; DELETE FROM keeper_txs; DELETE FROM call_reasons')
  chain = newChain()
  wallet = stubWallet()
  for (const [ticker, gap] of [['NVDA', 0.0187], ['TSLA', -0.012], ['AAPL', 0.004], ['MSFT', 0.03]] as const) {
    chain.gaps.set(ticker, { gap, feedUpdatedAt: FRIDAY_8PM_S })
  }
  vi.spyOn(globalThis, 'fetch').mockImplementation(fetchFor(chain))
})
afterEach(() => vi.restoreAllMocks())

describe('runKeeper: commit job', () => {
  it('commits every ticker over 1% that CallLog accepts, in one tx at the pending nonce, and stores the reasons', async () => {
    wallet.reject.add('MSFT')
    const report = await tick(SUNDAY_1930)
    expect(report).toMatchObject({ indexed: 0, commitTx: hashOf('c', 1), resolveTx: null, errors: [] })
    expect(wallet.commits).toHaveLength(1)
    expect(wallet.commits[0].options).toEqual({ nonce: 7, replace: false })
    expect(wallet.commits[0].items.map(([t, d, , after]) => [t, d, after])).toEqual([['NVDA', 0, OPEN_S], ['TSLA', 1, OPEN_S]])
    const { results } = await env.DB.prepare('SELECT reason_hash, body FROM call_reasons ORDER BY body').all<{ reason_hash: string; body: string }>()
    expect(results.map((r) => JSON.parse(r.body).ticker)).toEqual(['NVDA', 'TSLA'])
    expect(results.map((r) => r.reason_hash).sort()).toEqual(wallet.commits[0].items.map(([, , h]) => h).sort())
    expect(await readEntry(env.DB, 'commit', String(OPEN_S))).toMatchObject({ nonce: 7, txHash: report.commitTx, sends: 1 })
  })

  it('waits on an unmined tx, then replaces it at the same nonce; never sends once mined', async () => {
    await tick(SUNDAY_1930)
    await tick(SUNDAY_1930 + 2 * 60_000)
    expect(wallet.commits).toHaveLength(1)
    await tick(SUNDAY_1930 + 6 * 60_000)
    expect(wallet.commits.map((c) => c.options)).toEqual([{ nonce: 7, replace: false }, { nonce: 7, replace: true }])
    wallet.chainNonce = { mined: 8, pending: 8 }
    await tick(SUNDAY_1930 + 12 * 60_000)
    expect(wallet.commits).toHaveLength(2)
  })

  it('retries with a new nonce after a revert, at most three sends a window', async () => {
    await tick(SUNDAY_1930)
    for (const [i, nonce] of [[1, 8], [2, 9], [3, 10]] as const) {
      wallet.receipts.set(hashOf('c', i), 'reverted')
      wallet.chainNonce = { mined: nonce, pending: nonce }
      await tick(SUNDAY_1930 + i * 2 * 60_000)
    }
    expect(wallet.commits.map((c) => c.options.nonce)).toEqual([7, 8, 9])
  })

  it('records the nonce before signing, so a send that dies is only ever replaced at that nonce', async () => {
    wallet.failSend = true
    const report = await tick(SUNDAY_1930)
    expect(report.errors).toEqual(['commit: send failed'])
    expect(await readEntry(env.DB, 'commit', String(OPEN_S))).toMatchObject({ nonce: 7, txHash: null, sends: 1 })
    wallet.failSend = false
    wallet.chainNonce = { mined: 7, pending: 8 } // the signed tx did reach the mempool
    await tick(SUNDAY_1930 + 2 * 60_000)
    expect(wallet.commits).toEqual([])
    await tick(SUNDAY_1930 + 6 * 60_000)
    expect(wallet.commits.map((c) => c.options)).toEqual([{ nonce: 7, replace: true }])
  })

  it('sends nothing when the RPC cannot say what the account nonce is', async () => {
    wallet.failNonces = true
    const report = await tick(SUNDAY_1930)
    expect(report.errors).toEqual(['commit: rpc down'])
    expect(wallet.commits).toEqual([])
  })

  it('needs two RPCs to agree: a ticker whose gap they disagree on gets no call', async () => {
    chain.gapsByUrl.set('https://rpc2.test', new Map([['NVDA', { gap: -0.0187, feedUpdatedAt: FRIDAY_8PM_S }]]))
    await tick(SUNDAY_1930)
    expect(wallet.commits[0].items.map(([t]) => t)).toEqual(['MSFT', 'TSLA'])
  })

  it('makes no call when fewer than two RPCs answer', async () => {
    chain.downUrls.add('https://rpc2.test')
    const report = await tick(SUNDAY_1930)
    expect(report.errors).toEqual(['commit: only 1 RPC(s) answered gapInfo; 2 must agree before a call'])
    expect(wallet.commits).toEqual([])
  })

  it("skips the window once the keeper's calls for that open are indexed", async () => {
    const c = fakeCall({ author: KEEPER, resolveAfter: OPEN_S })
    chain.calls.set(0, c)
    chain.hypersync = { logs: [committedLog(0, c, 1)], nextBlock: 61_300_000 }
    await tick(SUNDAY_1930)
    expect(wallet.commits).toEqual([])
  })

  it('does nothing outside the window, when nothing is over 1%, or when CallLog would reject every call', async () => {
    await tick(SUNDAY_1930 - 3_600_000)
    chain.gaps.clear()
    await tick(SUNDAY_1930)
    chain.gaps.set('NVDA', { gap: 0.02, feedUpdatedAt: FRIDAY_8PM_S })
    wallet.reject.add('NVDA')
    await tick(SUNDAY_1930)
    expect(wallet.commits).toEqual([])
  })
})

const due = (callId: number, ticker: string, o: Partial<CallRow> = {}): CallRow => ({
  callId, author: KEEPER, ticker, direction: 'up', committedAt: OPEN_S - 50_000, resolveAfter: OPEN_S, refRoundId: round(100).toString(),
  refPrice: 134, refUpdatedAt: FRIDAY_8PM_S, gapAtCommit: 0.0187, reasonHash: '0x', outcome: 'pending', resolvedRoundId: null,
  resolvedPrice: null, resolvedUpdatedAt: null, resolver: null, commitTx: '0x1', resolveTx: null, ...o,
})

const feedRounds = (cross: number, last: number) =>
  new Map(Array.from({ length: last - 99 }, (_, i) => [100 + i, { answer: 13_500_000_000n, updatedAt: OPEN_S + (100 + i - cross) * 60 }]))

describe('runKeeper: resolve job', () => {
  it("resolves the keeper's own due calls whose first round after the open exists, in one tx", async () => {
    await upsertCalls(env.DB, [due(1, 'NVDA'), due(2, 'TSLA'), due(3, 'AAPL'), due(5, 'META', { author: '0x0000000000000000000000000000000000000001' })])
    for (const [t, cross] of [['NVDA', 120], ['TSLA', 105], ['AAPL', 200], ['META', 101]] as const) chain.feeds.set(feedOf(t), feedRounds(cross, 130))
    const report = await tick(OPEN_S * 1000 + 30 * 60_000)
    expect(report.errors).toEqual([])
    // AAPL has no round since the open yet; META is someone else's call (theirs to settle).
    expect(wallet.resolves.map((r) => r.items)).toEqual([[[1n, round(120)], [2n, round(105)]]])
    expect(await readEntry(env.DB, 'resolve', String(OPEN_S))).toMatchObject({ txHash: report.resolveTx, nonce: 7 })
  })

  it('waits 30 minutes after the open, so anyone else can settle first', async () => {
    await upsertCalls(env.DB, [due(1, 'NVDA')])
    chain.feeds.set(feedOf('NVDA'), feedRounds(101, 130))
    await tick(OPEN_S * 1000 + 20 * 60_000)
    expect(wallet.resolves).toEqual([])
    await tick(OPEN_S * 1000 + 31 * 60_000)
    expect(wallet.resolves.map((r) => r.items)).toEqual([[[1n, round(101)]]])
  })

  it('after a mined resolve, sends the next batch for the same open at a fresh nonce', async () => {
    await upsertCalls(env.DB, [due(1, 'NVDA')])
    chain.feeds.set(feedOf('NVDA'), feedRounds(120, 130))
    await tick(OPEN_S * 1000 + 30 * 60_000)
    wallet.chainNonce = { mined: 8, pending: 8 }
    wallet.receipts.set(hashOf('d', 1), 'success')
    await upsertCalls(env.DB, [due(2, 'TSLA')])
    chain.feeds.set(feedOf('TSLA'), feedRounds(110, 130))
    wallet.reject.add('call1') // already resolved onchain; the index hasn't caught up
    await tick(OPEN_S * 1000 + 32 * 60_000)
    expect(wallet.resolves.map((r) => [r.items, r.options.nonce])).toEqual([[[[1n, round(120)]], 7], [[[2n, round(110)]], 8]])
  })

  it('resolves one open at a time, at most 20 calls, and skips calls past VOID_AFTER', async () => {
    const many = Array.from({ length: 25 }, (_, i) => due(10 + i, 'NVDA'))
    await upsertCalls(env.DB, [due(1, 'TSLA', { resolveAfter: OPEN_S - 15 * 86_400 }), ...many, due(99, 'NVDA', { resolveAfter: OPEN_S + 60 })])
    chain.feeds.set(feedOf('NVDA'), feedRounds(120, 130))
    await tick(OPEN_S * 1000 + 30 * 60_000)
    expect(wallet.resolves[0].items.map(([id]) => Number(id))).toEqual(many.slice(0, 20).map((c) => c.callId))
  })

  it('leaves out calls CallLog would reject', async () => {
    await upsertCalls(env.DB, [due(1, 'NVDA')])
    chain.feeds.set(feedOf('NVDA'), feedRounds(120, 130))
    wallet.reject.add('call1')
    await tick(OPEN_S * 1000 + 30 * 60_000)
    expect(wallet.resolves).toEqual([])
  })
})

describe('runKeeper: without a key or token', () => {
  it('only indexes without a wallet, and skips indexing without a HyperSync token', async () => {
    expect(await tick(SUNDAY_1930, { wallet: null })).toEqual({ indexed: 0, commitTx: null, resolveTx: null, errors: [] })
    expect(await tick(SUNDAY_1930, { wallet: null, hypersync: null })).toEqual({ indexed: null, commitTx: null, resolveTx: null, errors: [] })
    expect(wallet.commits).toEqual([])
  })

  it('reports a failing step and still runs the others', async () => {
    chain.hypersync = { logs: [{ topic0: '0x1' }], nextBlock: 1 }
    await upsertCalls(env.DB, [due(1, 'NVDA')])
    chain.feeds.set(feedOf('NVDA'), feedRounds(120, 130))
    const report = await tick(OPEN_S * 1000 + 30 * 60_000)
    expect(report.errors).toEqual(['index: HyperSync returned a malformed CallLog log'])
    expect(report.resolveTx).not.toBeNull()
  })
})
