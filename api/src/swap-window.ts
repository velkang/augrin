import { BLOCKS_PER_MINUTE, MAX_LOG_BLOCKS } from './config'

export interface BlockWindow {
  readonly fromBlock: bigint
  readonly toBlock: bigint
  readonly blocks: number
}

/**
 * Blocks whose swaps belong to this minute: after the previous minute's block, up to this one.
 * Without a previous row, one minute's worth; after a long gap, at most MAX_LOG_BLOCKS. null = no new blocks.
 */
export function swapWindow(previousBlock: bigint | null, currentBlock: bigint): BlockWindow | null {
  const earliest = currentBlock - BigInt(MAX_LOG_BLOCKS) + 1n
  const start = previousBlock === null ? currentBlock - BigInt(BLOCKS_PER_MINUTE) + 1n : previousBlock + 1n
  const fromBlock = start < earliest ? earliest : start
  if (fromBlock > currentBlock) return null
  return { fromBlock, toBlock: currentBlock, blocks: Number(currentBlock - fromBlock + 1n) }
}

/** Block number of the latest snapshot before `minuteTs`, if any. */
export async function readPreviousBlock(db: D1Database, minuteTs: number): Promise<bigint | null> {
  const row = await db
    .prepare('SELECT block_number AS b FROM snapshots WHERE minute_ts < ? ORDER BY minute_ts DESC LIMIT 1')
    .bind(minuteTs)
    .first<{ b: number }>()
  return row ? BigInt(row.b) : null
}
