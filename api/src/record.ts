import { MULTICALL3, TICKERS } from '@augrin/chain'
import { decodeSnapshot, encodeSnapshotCall } from '@augrin/chain'
import { swapVolumes, SWAP_TOPIC, type Fetcher, type Snapshot } from '@augrin/chain'
import { callFirstAvailable, errorMessage } from './rpc-first'
import { hypersyncLogs } from './hypersync'
import { readPreviousBlock, swapWindow } from './swap-window'
import type { SwapReading } from './snapshot-rows'
import { buildSnapshotRows, minuteOf } from './snapshot-rows'
import { insertSnapshots } from './snapshots'
import { refreshBar } from './bars'

export interface RecordInput {
  readonly db: D1Database
  /** Tried in order; the first that answers wins. */
  readonly rpcUrls: readonly string[]
  /** Envio HyperSync token for the swap logs (24 h volume); null = volume is not recorded. */
  readonly hypersyncToken: string | null
  readonly scheduledTime: number
  readonly fetcher?: Fetcher
}

export interface RecordResult {
  readonly minuteTs: number
  readonly inserted: number
  readonly failedTickers: readonly string[]
  /** Why this minute's swap volume is missing (the snapshot is stored anyway); null when it was read. */
  readonly volumeError: string | null
}

const CALL_DATA = encodeSnapshotCall(TICKERS)
const POOLS = TICKERS.map((t) => t.pool)

interface SwapsInput {
  readonly db: D1Database
  readonly token: string | null
  readonly snapshot: Snapshot
  readonly minuteTs: number
  readonly fetcher: Fetcher | undefined
}

/** Swap volume since the previous minute's block, from HyperSync. A failure gives null (never fails the snapshot). */
async function readSwaps({ db, token, snapshot, minuteTs, fetcher }: SwapsInput): Promise<{ swaps: SwapReading | null; error: string | null }> {
  const window = swapWindow(await readPreviousBlock(db, minuteTs), snapshot.blockNumber)
  if (!window) return { swaps: { volumes: swapVolumes(TICKERS, []), blocks: 0 }, error: null }
  if (!token) return { swaps: null, error: 'swap logs: no HYPERSYNC_TOKEN set' }
  try {
    const logs = await hypersyncLogs({ token, addresses: POOLS, topic0: SWAP_TOPIC, fromBlock: window.fromBlock, toBlock: window.toBlock, fetcher })
    return { swaps: { volumes: swapVolumes(TICKERS, logs), blocks: window.blocks }, error: null }
  } catch (error) {
    return { swaps: null, error: `swap logs: ${errorMessage(error)}` }
  }
}
/** The every-minute job: one multicall (10 pools, 10 feeds, the registry) → one D1 batch. */
export async function recordSnapshot({ db, rpcUrls, hypersyncToken, scheduledTime, fetcher }: RecordInput): Promise<RecordResult> {
  const minuteTs = minuteOf(scheduledTime)
  const raw = await callFirstAvailable({ rpcUrls, to: MULTICALL3, data: CALL_DATA, fetcher }).catch((error: unknown) => {
    throw new Error(`snapshot read failed: ${errorMessage(error)}`)
  })
  const snapshot = decodeSnapshot(TICKERS, raw)
  const { swaps, error: volumeError } = await readSwaps({ db, token: hypersyncToken, snapshot, minuteTs, fetcher })
  const rows = buildSnapshotRows(TICKERS, snapshot, minuteTs, swaps)
  const inserted = await insertSnapshots(db, rows)
  await refreshBar(db, minuteTs)
  const failedTickers = snapshot.reads.filter((r) => !r.slot0 || !r.round || !r.oracle).map((r) => r.ticker)
  return { minuteTs, inserted, failedTickers, volumeError }
}
