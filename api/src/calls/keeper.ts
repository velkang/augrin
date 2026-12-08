import { TICKERS } from '@augrin/chain'
import type { Hex } from 'viem'
import { CALL_VOID_AFTER_SECONDS, KEEPER_RESOLVE_BATCH, KEEPER_RESOLVE_DELAY_SECONDS } from '../config'
import { errorMessage } from '../rpc-first'
import { indexCalls } from './call-index'
import { inCommitWindow, planCalls } from './call-rule'
import { hasCallsFor, readDueCalls, saveReasons, type CallRow } from './calls-store'
import { readAgreedGaps } from './keeper-gaps'
import { sendOnce } from './keeper-send'
import type { CommitArgs, KeeperWallet, ResolveArgs } from './keeper-wallet'
import { firstRoundsAtOrAfter } from './rounds'

export interface KeeperInput {
  readonly db: D1Database
  readonly rpcUrls: readonly string[]
  readonly hypersyncToken: string | null
  /** null when KEEPER_PRIVATE_KEY isn't set: the keeper then only indexes. The wallet builds its key on first use. */
  readonly wallet: KeeperWallet | null
  readonly nowMs: number
}

export interface KeeperReport {
  readonly indexed: number | null
  readonly commitTx: Hex | null
  readonly resolveTx: Hex | null
  readonly errors: readonly string[]
}

const DIRECTION_CODE = { up: 0, down: 1 } as const
const FEED_OF: ReadonlyMap<string, `0x${string}`> = new Map(TICKERS.map((t) => [t.ticker, t.feed]))

const keepPassing = async <T>(items: readonly T[], check: (item: T) => Promise<boolean>): Promise<readonly T[]> => {
  const ok = await Promise.all(items.map(check))
  return items.filter((_, i) => ok[i])
}

/** Sun 19:30–19:55 ET: one commitCalls tx with every ticker over the threshold that two RPCs agree on. */
async function commitJob({ db, rpcUrls, nowMs }: KeeperInput, wallet: KeeperWallet): Promise<Hex | null> {
  if (!inCommitWindow(nowMs)) return null
  const plans = planCalls(await readAgreedGaps(rpcUrls), nowMs)
  if (plans.length === 0) return null
  const { resolveAfter } = plans[0]
  if (await hasCallsFor(db, wallet.address(), resolveAfter)) return null
  const args = plans.map((p): CommitArgs => [p.ticker, DIRECTION_CODE[p.direction], p.reasonHash, p.resolveAfter])
  const accepted = await keepPassing(args, wallet.canCommit)
  if (accepted.length === 0) return null
  await saveReasons(db, plans.filter((p) => accepted.some(([t]) => t === p.ticker)))
  return sendOnce({ db, wallet, job: 'commit', windowKey: String(resolveAfter), nowMs, afterMined: 'done', send: (o) => wallet.commitCalls(accepted, o) })
}

/** The keeper's own due calls for the earliest open (one weekend per tx, at most KEEPER_RESOLVE_BATCH). */
function batchOf(due: readonly CallRow[], nowS: number): readonly CallRow[] {
  const live = due.filter((c) => nowS < c.resolveAfter + CALL_VOID_AFTER_SECONDS)
  const first = live[0]?.resolveAfter
  return live.filter((c) => c.resolveAfter === first).slice(0, KEEPER_RESOLVE_BATCH)
}

/**
 * After the open: resolveMany for the keeper's own due calls whose first round after the open exists. Others'
 * calls are theirs to settle (anyone can): the keeper never pays gas for calls it didn't make.
 */
async function resolveJob({ db, rpcUrls, nowMs }: KeeperInput, wallet: KeeperWallet): Promise<Hex | null> {
  const nowS = Math.floor(nowMs / 1000)
  // The keeper waits a while after the open, so anyone (not only Augrin) gets a chance to settle first.
  const due = await readDueCalls(db, nowS - KEEPER_RESOLVE_DELAY_SECONDS)
  if (due.length === 0) return null
  const batch = batchOf(due.filter((c) => c.author === wallet.address().toLowerCase()), nowS)
  if (batch.length === 0) return null
  const rounds = await firstRoundsAtOrAfter(rpcUrls, batch.flatMap((c) => {
    const feed = FEED_OF.get(c.ticker)
    return feed ? [{ key: c.callId, feed, after: c.resolveAfter, refRoundId: BigInt(c.refRoundId) }] : []
  }))
  const items = batch.flatMap((c): ResolveArgs[] => {
    const round = rounds.get(c.callId)
    return round ? [[BigInt(c.callId), round]] : []
  })
  const accepted = await keepPassing(items, wallet.canResolve)
  if (accepted.length === 0) return null
  return sendOnce({ db, wallet, job: 'resolve', windowKey: String(batch[0].resolveAfter), nowMs, afterMined: 'next', send: (o) => wallet.resolveMany(accepted, o) })
}

interface Step<T> {
  readonly value: T | null
  readonly error: string | null
}

const attempt = async <T>(label: string, run: () => Promise<T>): Promise<Step<T>> => {
  try {
    return { value: await run(), error: null }
  } catch (error) {
    return { value: null, error: `${label}: ${errorMessage(error)}` }
  }
}

const skipped: Step<never> = { value: null, error: null }

/** One keeper tick: index CallLog events, then the commit and resolve jobs. Each step fails on its own. */
export async function runKeeper(input: KeeperInput): Promise<KeeperReport> {
  const { hypersyncToken, wallet } = input
  const index = hypersyncToken ? await attempt('index', () => indexCalls({ db: input.db, rpcUrls: input.rpcUrls, hypersyncToken })) : skipped
  const commit = wallet ? await attempt('commit', () => commitJob(input, wallet)) : skipped
  const resolve = wallet ? await attempt('resolve', () => resolveJob(input, wallet)) : skipped
  const errors = [index, commit, resolve].flatMap((step) => (step.error ? [step.error] : []))
  return { indexed: index.value?.indexed ?? null, commitTx: commit.value, resolveTx: resolve.value, errors }
}
