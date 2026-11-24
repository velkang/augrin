import { CALL_LOG, CALL_LOG_DEPLOY_BLOCK, TICKERS, type Fetcher } from '@augrin/chain'
import { decodeEventLog, decodeFunctionResult, encodeEventTopics, encodeFunctionData, type Hex } from 'viem'
import { CALL_INDEX_REORG_BLOCKS, HYPERSYNC_TIMEOUT_MS, HYPERSYNC_URL } from '../config'
import { callLogAbi, DIRECTIONS, OUTCOMES, type Outcome } from './call-log-abi'
import { cursorStatement, readCursor, upsertCalls, type CallRow } from './calls-store'
import { readMany } from './read-many'

export const CALL_INDEX_CURSOR = 'calllog'
const [COMMITTED_TOPIC] = encodeEventTopics({ abi: callLogAbi, eventName: 'CallCommitted' })
const [RESOLVED_TOPIC] = encodeEventTopics({ abi: callLogAbi, eventName: 'CallResolved' })
const FEED_DECIMALS = 1e8
const E18 = 1e18

export interface IndexInput {
  readonly db: D1Database
  readonly rpcUrls: readonly string[]
  /** Envio HyperSync token (secret HYPERSYNC_TOKEN). Never put in errors or logs. */
  readonly hypersyncToken: string
  readonly fetcher?: Fetcher
}

interface HsLog {
  readonly data?: unknown
  readonly topic0?: unknown
  readonly topic1?: unknown
  readonly topic2?: unknown
  readonly topic3?: unknown
  readonly transaction_hash?: unknown
}

/** What CallResolved says: authoritative, unlike a getCall read that may lag the event's block. */
interface Resolution {
  readonly resolver: string
  readonly roundId: bigint
  readonly price: bigint
  readonly updatedAt: number
  readonly outcome: Outcome
}

interface CallEvent {
  readonly callId: bigint
  readonly txHash: string
  readonly resolution: Resolution | null
}

const isHex = (v: unknown): v is Hex => typeof v === 'string' && /^0x[0-9a-fA-F]*$/.test(v)
const isTxHash = (v: unknown): v is Hex => typeof v === 'string' && /^0x[0-9a-fA-F]{64}$/.test(v)

/** One HyperSync request from `fromBlock` to the chain head (it may stop early; next_block says where). */
async function queryLogs(input: IndexInput, fromBlock: number): Promise<{ logs: readonly HsLog[]; nextBlock: number }> {
  const fetcher = input.fetcher ?? ((url: string, init: RequestInit) => fetch(url, init))
  const res = await fetcher(HYPERSYNC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${input.hypersyncToken}` },
    body: JSON.stringify({
      from_block: fromBlock,
      logs: [{ address: [CALL_LOG], topics: [[COMMITTED_TOPIC, RESOLVED_TOPIC]] }],
      field_selection: { log: ['data', 'topic0', 'topic1', 'topic2', 'topic3', 'transaction_hash'] },
    }),
    signal: AbortSignal.timeout(HYPERSYNC_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`HyperSync HTTP ${res.status}`)
  const reply = (await res.json().catch(() => null)) as { data?: readonly { logs?: readonly HsLog[] }[]; next_block?: unknown; archive_height?: unknown } | null
  if (typeof reply?.next_block !== 'number') throw new Error('HyperSync returned no next_block')
  // Never past what HyperSync says it has indexed: a bad next_block must not skip events.
  const head = typeof reply.archive_height === 'number' ? reply.archive_height + 1 : reply.next_block
  return { logs: (reply.data ?? []).flatMap((chunk) => chunk.logs ?? []), nextBlock: Math.min(reply.next_block, head) }
}

function toEvent(log: HsLog): CallEvent {
  const topics = [log.topic0, log.topic1, log.topic2, log.topic3].filter(isHex)
  if (!isHex(log.data) || !isTxHash(log.transaction_hash) || topics.length !== 4) throw new Error('HyperSync returned a malformed CallLog log')
  const event = decodeEventLog({ abi: callLogAbi, data: log.data, topics: topics as [Hex, ...Hex[]] })
  if (event.eventName === 'CallCommitted') return { callId: event.args.callId, txHash: log.transaction_hash, resolution: null }
  if (event.eventName === 'CallResolved') {
    const { resolver, roundId, price, updatedAt, outcome } = event.args
    const resolution = { resolver: resolver.toLowerCase(), roundId, price, updatedAt, outcome: OUTCOMES[outcome] ?? 'void' }
    return { callId: event.args.callId, txHash: log.transaction_hash, resolution }
  }
  throw new Error('unexpected CallLog event')
}

type OnchainCall = ReturnType<typeof decodeCall>
const decodeCall = (hex: Hex) => decodeFunctionResult({ abi: callLogAbi, functionName: 'getCall', data: hex })

function toRow(callId: bigint, c: OnchainCall, events: readonly CallEvent[]): CallRow {
  const ticker = TICKERS[c.marketId]?.ticker
  if (!ticker) throw new Error(`call ${callId}: unknown market ${c.marketId}`)
  const commit = events.find((e) => e.resolution === null)
  const resolve = events.find((e) => e.resolution !== null)?.resolution ?? null
  const resolveTx = events.find((e) => e.resolution !== null)?.txHash ?? null
  // The event wins; getCall fills in when it is already newer than this batch of events.
  const outcome: Outcome = resolve?.outcome ?? OUTCOMES[c.outcome] ?? 'pending'
  const roundId = resolve?.roundId ?? c.resolvedRoundId
  const price = resolve?.price ?? c.resolvedPrice
  const updatedAt = resolve?.updatedAt ?? c.resolvedUpdatedAt
  const resolved = outcome !== 'pending' && roundId > 0n
  return {
    callId: Number(callId), author: c.author.toLowerCase(), ticker, direction: DIRECTIONS[c.direction] ?? 'up',
    committedAt: c.committedAt, resolveAfter: c.resolveAfter, refRoundId: c.refRoundId.toString(), refPrice: Number(c.refPrice) / FEED_DECIMALS,
    refUpdatedAt: c.refUpdatedAt, gapAtCommit: Number(c.gapAtCommit) / E18, reasonHash: c.reasonHash, outcome,
    resolvedRoundId: resolved ? roundId.toString() : null, resolvedPrice: resolved ? Number(price) / FEED_DECIMALS : null,
    resolvedUpdatedAt: resolved ? updatedAt : null, resolver: resolve?.resolver ?? null,
    commitTx: commit?.txHash ?? '', resolveTx,
  }
}

/** Reads each call's current state from CallLog (the source of truth), one multicall for all. */
async function readCalls(rpcUrls: readonly string[], ids: readonly bigint[]): Promise<readonly OnchainCall[]> {
  const results = await readMany(rpcUrls, ids.map((callId) => ({ target: CALL_LOG, callData: encodeFunctionData({ abi: callLogAbi, functionName: 'getCall', args: [callId] }) })))
  return results.map((r, i) => {
    if (!r.success) throw new Error(`getCall(${ids[i]}) failed`)
    return decodeCall(r.returnData)
  })
}

/**
 * Indexes new CallLog events into D1 and moves the cursor. The last CALL_INDEX_REORG_BLOCKS are read again next
 * tick, so a short reorg is corrected; repeats are harmless (rows are upserted).
 */
export async function indexCalls(input: IndexInput): Promise<{ readonly indexed: number; readonly nextBlock: number }> {
  const fromBlock = (await readCursor(input.db, CALL_INDEX_CURSOR)) ?? CALL_LOG_DEPLOY_BLOCK
  const { logs, nextBlock } = await queryLogs(input, fromBlock)
  const events = logs.map(toEvent)
  const ids = [...new Set(events.map((e) => e.callId))]
  const onchain = await readCalls(input.rpcUrls, ids)
  const rows = ids.map((id, i) => toRow(id, onchain[i], events.filter((e) => e.callId === id)))
  await upsertCalls(input.db, rows)
  await cursorStatement(input.db, CALL_INDEX_CURSOR, Math.max(nextBlock - CALL_INDEX_REORG_BLOCKS, fromBlock)).run()
  return { indexed: rows.length, nextBlock }
}
