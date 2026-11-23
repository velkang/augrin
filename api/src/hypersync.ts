import type { Fetcher, RawLog } from '@augrin/chain'
import type { Address, Hex } from 'viem'
import { HYPERSYNC_MAX_PAGES, HYPERSYNC_TIMEOUT_MS, HYPERSYNC_URL } from './config'

export interface HypersyncLogsInput {
  /** Envio HyperSync API token (Worker secret HYPERSYNC_TOKEN). Never put in errors or logs. */
  readonly token: string
  readonly addresses: readonly Address[]
  readonly topic0: Hex
  /** Inclusive block range. */
  readonly fromBlock: bigint
  readonly toBlock: bigint
  readonly fetcher?: Fetcher
}

interface HypersyncLog {
  readonly address?: unknown
  readonly data?: unknown
  readonly topic0?: unknown
}

interface HypersyncReply {
  readonly data?: readonly { readonly logs?: readonly HypersyncLog[] }[]
  readonly next_block?: unknown
}

const isHex = (v: unknown): v is Hex => typeof v === 'string' && /^0x[0-9a-fA-F]*$/.test(v)

function toRawLog(log: HypersyncLog): RawLog {
  if (typeof log.address !== 'string' || !isHex(log.data) || !isHex(log.topic0)) {
    throw new Error('HyperSync returned a malformed log')
  }
  return { address: log.address, topics: [log.topic0], data: log.data }
}

async function queryPage(input: HypersyncLogsInput, fromBlock: bigint, toExclusive: bigint): Promise<{ logs: readonly RawLog[]; nextBlock: bigint }> {
  const fetcher = input.fetcher ?? ((url: string, init: RequestInit) => fetch(url, init))
  const res = await fetcher(HYPERSYNC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${input.token}` },
    body: JSON.stringify({
      from_block: Number(fromBlock),
      to_block: Number(toExclusive),
      logs: [{ address: input.addresses, topics: [[input.topic0]] }],
      field_selection: { log: ['address', 'data', 'topic0'] },
    }),
    signal: AbortSignal.timeout(HYPERSYNC_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`HyperSync HTTP ${res.status}`)
  const reply = (await res.json().catch(() => {
    throw new Error('HyperSync returned non-JSON')
  })) as HypersyncReply
  if (typeof reply.next_block !== 'number') throw new Error('HyperSync returned no next_block')
  const logs = (reply.data ?? []).flatMap((chunk) => chunk.logs ?? []).map(toRawLog)
  return { logs, nextBlock: BigInt(reply.next_block) }
}

async function collect(input: HypersyncLogsInput, from: bigint, toExclusive: bigint, page: number): Promise<readonly RawLog[]> {
  if (from >= toExclusive) return []
  if (page >= HYPERSYNC_MAX_PAGES) throw new Error(`HyperSync needed more than ${HYPERSYNC_MAX_PAGES} pages`)
  const { logs, nextBlock } = await queryPage(input, from, toExclusive)
  if (nextBlock <= from) throw new Error(`HyperSync did not advance past block ${from}`)
  return [...logs, ...(await collect(input, nextBlock, toExclusive, page + 1))]
}

/** Logs for one event over several contracts. HyperSync can stop early, so it follows next_block a few times. */
export const hypersyncLogs = (input: HypersyncLogsInput): Promise<readonly RawLog[]> =>
  collect(input, input.fromBlock, input.toBlock + 1n, 0)
