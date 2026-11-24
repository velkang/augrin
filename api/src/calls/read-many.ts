import { decodeAggregate3, encodeAggregate3, MULTICALL3, type Aggregate3Result } from '@augrin/chain'
import type { Address, Hex } from 'viem'
import { callFirstAvailable } from '../rpc-first'

export interface Read {
  readonly target: Address
  readonly callData: Hex
}

/** Several view calls in one Multicall3 aggregate3 (each may fail on its own), at "latest". */
export async function readMany(rpcUrls: readonly string[], reads: readonly Read[]): Promise<readonly Aggregate3Result[]> {
  if (reads.length === 0) return []
  const data = encodeAggregate3(reads.map((r) => ({ ...r, allowFailure: true })))
  const results = decodeAggregate3(await callFirstAvailable({ rpcUrls, to: MULTICALL3, data }))
  if (results.length !== reads.length) throw new Error(`multicall: expected ${reads.length} results, got ${results.length}`)
  return results
}
