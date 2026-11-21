import { MULTICALL3, TICKERS } from '../config/constants'
import { decodeSnapshot, encodeSnapshotCall } from '../onchain/multicall'
import { ethCall, type Fetcher } from '../onchain/rpc'
import { buildSnapshotRows, minuteOf } from '../snapshots/rows'
import { insertSnapshots } from '../snapshots/repo'
import type { Hex } from 'viem'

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

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Errors are labelled rpc1, rpc2… so a keyed URL never reaches logs. */
async function readFirstAvailable(rpcUrls: readonly string[], fetcher: Fetcher | undefined): Promise<Hex> {
  if (rpcUrls.length === 0) throw new Error('no RPC URL configured')
  const errors: string[] = []
  for (const [i, url] of rpcUrls.entries()) {
    try {
      return await ethCall({ url, to: MULTICALL3, data: CALL_DATA, fetcher })
    } catch (error) {
      errors.push(`rpc${i + 1} ${message(error)}`)
    }
  }
  throw new Error(errors.join('; '))
}

/** The every-minute job: one multicall (10 pools, 10 feeds, the registry) → one D1 batch. */
export async function recordSnapshot({ db, rpcUrls, scheduledTime, fetcher }: RecordInput): Promise<RecordResult> {
  const minuteTs = minuteOf(scheduledTime)
  const raw = await readFirstAvailable(rpcUrls, fetcher).catch((error: unknown) => {
    throw new Error(`snapshot read failed: ${message(error)}`)
  })
  const snapshot = decodeSnapshot(TICKERS, raw)
  const rows = buildSnapshotRows(TICKERS, snapshot, minuteTs)
  const inserted = await insertSnapshots(db, rows)
  const failedTickers = snapshot.reads.filter((r) => !r.slot0 || !r.round || !r.oracle).map((r) => r.ticker)
  return { minuteTs, inserted, failedTickers }
}
