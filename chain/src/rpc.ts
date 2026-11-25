import type { Address, Hex } from 'viem'
import { RPC_TIMEOUT_MS, RPC_USER_AGENT } from './constants'

export type Fetcher = (input: string, init: RequestInit) => Promise<Response>

export interface EthCallInput {
  readonly url: string
  readonly to: Address
  readonly data: Hex
  /** Caller for the simulated call (e.g. a trade's taker); omitted = the RPC's default. */
  readonly from?: Address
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

async function rpcRequest(url: string, method: string, params: readonly unknown[], fetcher: Fetcher): Promise<unknown> {
  const res = await fetcher(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': RPC_USER_AGENT },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  })
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status}`)
  }
  const reply = await parseReply(res)
  if (reply.error) {
    throw new Error(`RPC error ${reply.error.code ?? '?'}: ${reply.error.message ?? 'unknown'}`)
  }
  return reply.result
}

/** One eth_call at "latest". Error messages never include the URL (it may hold an API key). */
export async function ethCall({ url, to, data, from, fetcher = fetch }: EthCallInput): Promise<Hex> {
  const result = await rpcRequest(url, 'eth_call', [from ? { from, to, data } : { to, data }, 'latest'], fetcher)
  if (!isHex(result)) {
    throw new Error('RPC returned no hex result')
  }
  return result
}

export interface RawLog {
  readonly address: string
  readonly topics: readonly Hex[]
  readonly data: Hex
}

export interface GetLogsInput {
  readonly url: string
  readonly addresses: readonly Address[]
  readonly topic0: Hex
  readonly fromBlock: bigint
  readonly toBlock: bigint
  readonly fetcher?: Fetcher
}

const isRawLog = (v: unknown): v is RawLog => {
  const log = v as Partial<RawLog> | null
  return typeof log?.address === 'string' && isHex(log.data) && Array.isArray(log.topics) && log.topics.every(isHex)
}

const quantity = (n: bigint): string => `0x${n.toString(16)}`

/** eth_getLogs for one event over several contracts and an inclusive block range. */
export async function ethGetLogs({ url, addresses, topic0, fromBlock, toBlock, fetcher = fetch }: GetLogsInput): Promise<readonly RawLog[]> {
  const filter = { address: addresses, topics: [topic0], fromBlock: quantity(fromBlock), toBlock: quantity(toBlock) }
  const result = await rpcRequest(url, 'eth_getLogs', [filter], fetcher)
  if (!Array.isArray(result) || !result.every(isRawLog)) {
    throw new Error('RPC returned no log list')
  }
  return result.map((log) => ({ address: log.address, topics: log.topics, data: log.data }))
}
