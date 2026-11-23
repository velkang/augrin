import { MULTICALL3, TICKERS } from '@augrin/chain'
import { decodeSnapshot, encodeSnapshotCall } from '@augrin/chain'
import type { Fetcher } from '@augrin/chain'
import { callFirstAvailable, errorMessage } from './rpc-first'
import { buildSnapshotRows, minuteOf } from './snapshot-rows'
import { insertSnapshots } from './snapshots'

export interface RecordInput {
  readonly db: D1Database
  /** Tried in order; the first that answers wins. */
  readonly rpcUrls: readonly string[]
  readonly scheduledTime: number
  readonly fetcher?: Fetcher
}

export interface RecordResult {
  readonly minuteTs: number
  readonly inserted: number
  readonly failedTickers: readonly string[]
}

const CALL_DATA = encodeSnapshotCall(TICKERS)

/** The every-minute job: one multicall (10 pools, 10 feeds, the registry) → one D1 batch. */
export async function recordSnapshot({ db, rpcUrls, scheduledTime, fetcher }: RecordInput): Promise<RecordResult> {
  const minuteTs = minuteOf(scheduledTime)
  const raw = await callFirstAvailable({ rpcUrls, to: MULTICALL3, data: CALL_DATA, fetcher }).catch((error: unknown) => {
    throw new Error(`snapshot read failed: ${errorMessage(error)}`)
  })
  const snapshot = decodeSnapshot(TICKERS, raw)
  const rows = buildSnapshotRows(TICKERS, snapshot, minuteTs)
  const inserted = await insertSnapshots(db, rows)
  const failedTickers = snapshot.reads.filter((r) => !r.slot0 || !r.round || !r.oracle).map((r) => r.ticker)
  return { minuteTs, inserted, failedTickers }
}
