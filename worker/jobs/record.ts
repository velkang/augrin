import { MULTICALL3, RPC_RETRY_DELAY_MS, TICKERS } from '../config/constants'
import { decodeSnapshot, encodeSnapshotCall } from '../onchain/multicall'
import { ethCall, type Fetcher } from '../onchain/rpc'
import { buildSnapshotRows, minuteOf } from '../snapshots/rows'
import { insertSnapshots } from '../snapshots/repo'

export interface RecordInput {
  readonly db: D1Database
  readonly rpcUrl: string
  readonly scheduledTime: number
  readonly fetcher?: Fetcher
  readonly retryDelayMs?: number
}

export interface RecordResult {
  readonly minuteTs: number
  readonly inserted: number
  readonly failedTickers: readonly string[]
}

const CALL_DATA = encodeSnapshotCall(TICKERS)

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function readOnce(rpcUrl: string, fetcher: Fetcher | undefined) {
  return ethCall({ url: rpcUrl, to: MULTICALL3, data: CALL_DATA, fetcher })
}

/** Read with one retry, so a single 429 or timeout doesn't lose the minute. */
async function readWithRetry(rpcUrl: string, fetcher: Fetcher | undefined, retryDelayMs: number) {
  try {
    return await readOnce(rpcUrl, fetcher)
  } catch {
    await wait(retryDelayMs)
    return readOnce(rpcUrl, fetcher)
  }
}

/** The every-minute job: one multicall (10 pools, 10 feeds, the registry) → one D1 batch. */
export async function recordSnapshot(input: RecordInput): Promise<RecordResult> {
  const { db, rpcUrl, scheduledTime, fetcher, retryDelayMs = RPC_RETRY_DELAY_MS } = input
  const minuteTs = minuteOf(scheduledTime)
  const raw = await readWithRetry(rpcUrl, fetcher, retryDelayMs).catch((error: unknown) => {
    throw new Error(`snapshot read failed: ${error instanceof Error ? error.message : String(error)}`)
  })
  const snapshot = decodeSnapshot(TICKERS, raw)
  const rows = buildSnapshotRows(TICKERS, snapshot, minuteTs)
  const inserted = await insertSnapshots(db, rows)
  const failedTickers = snapshot.reads.filter((r) => !r.slot0 || !r.round || !r.oracle).map((r) => r.ticker)
  return { minuteTs, inserted, failedTickers }
}
