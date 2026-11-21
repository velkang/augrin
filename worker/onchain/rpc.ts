import type { Address, Hex } from 'viem'
import { RPC_TIMEOUT_MS, RPC_USER_AGENT } from '../config/constants'

export type Fetcher = (input: string, init: RequestInit) => Promise<Response>

export interface EthCallInput {
  readonly url: string
  readonly to: Address
  readonly data: Hex
  readonly fetcher?: Fetcher
}

interface JsonRpcReply {
  readonly result?: unknown
  readonly error?: { readonly code?: number; readonly message?: string }
}

const isHex = (v: unknown): v is Hex => typeof v === 'string' && /^0x[0-9a-fA-F]*$/.test(v)

async function parseReply(res: Response): Promise<JsonRpcReply> {
  try {
    return (await res.json()) as JsonRpcReply
  } catch {
    throw new Error('RPC returned non-JSON')
  }
}

/** One eth_call at "latest". Error messages never include the URL (it may hold an API key). */
export async function ethCall({ url, to, data, fetcher = fetch }: EthCallInput): Promise<Hex> {
  const res = await fetcher(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': RPC_USER_AGENT },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }),
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  })
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status}`)
  }
  const reply = await parseReply(res)
  if (reply.error) {
    throw new Error(`RPC error ${reply.error.code ?? '?'}: ${reply.error.message ?? 'unknown'}`)
  }
  if (!isHex(reply.result)) {
    throw new Error('RPC returned no hex result')
  }
  return reply.result
}
