import { MULTICALL3, TICKERS } from '../config/constants'
import { decodeSnapshot, encodeSnapshotCall } from '../onchain/multicall'
import { ethCall, type Fetcher } from '../onchain/rpc'
import { buildSnapshotRows, minuteOf } from '../snapshots/rows'
import { insertSnapshots } from '../snapshots/repo'

export interface RecordInput {
  readonly db: D1Database
  readonly rpcUrl: string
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
export async function recordSnapshot({ db, rpcUrl, scheduledTime, fetcher }: RecordInput): Promise<RecordResult> {
  const minuteTs = minuteOf(scheduledTime)
  const raw = await ethCall({ url: rpcUrl, to: MULTICALL3, data: CALL_DATA, fetcher }).catch((error: unknown) => {
    throw new Error(`snapshot read failed: ${error instanceof Error ? error.message : String(error)}`)
  })
  const snapshot = decodeSnapshot(TICKERS, raw)
  const rows = buildSnapshotRows(TICKERS, snapshot, minuteTs)
  const inserted = await insertSnapshots(db, rows)
  const failedTickers = snapshot.reads.filter((r) => !r.slot0 || !r.round || !r.oracle).map((r) => r.ticker)
  return { minuteTs, inserted, failedTickers }
}
