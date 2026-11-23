import { ethCall, type Fetcher } from '@augrin/chain'
import type { Address, Hex } from 'viem'

export interface FirstAvailableInput {
  /** Tried in order; the first that answers wins. */
  readonly rpcUrls: readonly string[]
  readonly to: Address
  readonly data: Hex
  readonly fetcher?: Fetcher
}

export const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** eth_call against the first RPC that answers. Errors are labelled rpc1, rpc2… so a keyed URL never reaches logs. */
export async function callFirstAvailable({ rpcUrls, to, data, fetcher }: FirstAvailableInput): Promise<Hex> {
  if (rpcUrls.length === 0) throw new Error('no RPC URL configured')
  const errors: string[] = []
  for (const [i, url] of rpcUrls.entries()) {
    try {
      return await ethCall({ url, to, data, fetcher })
    } catch (error) {
      errors.push(`rpc${i + 1} ${errorMessage(error)}`)
    }
  }
  throw new Error(errors.join('; '))
}
