import { describe, expect, it, vi } from 'vitest'
import { SWAP_TOPIC } from '@augrin/chain'
import { hypersyncLogs } from '../../src/hypersync'

const POOL = '0xf668e21993f0acd7ab00bb1cfbaed0df28a3c8ec'
const log = (n: number) => ({ address: POOL, data: `0x${n.toString(16).padStart(64, '0')}`, topic0: SWAP_TOPIC, block_number: n })
const page = (logs: unknown[], nextBlock: number) => new Response(JSON.stringify({ data: [{ logs }], archive_height: 2_000, next_block: nextBlock }))

describe('hypersyncLogs', () => {
  it('posts one log query with the token and maps the logs', async () => {
    const fetcher = vi.fn(async () => page([log(101), log(150)], 301))
    const logs = await hypersyncLogs({ token: 'tok', addresses: [POOL], topic0: SWAP_TOPIC, fromBlock: 101n, toBlock: 300n, fetcher })
    expect(logs).toEqual([
      { address: POOL, topics: [SWAP_TOPIC], data: log(101).data },
      { address: POOL, topics: [SWAP_TOPIC], data: log(150).data },
    ])
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://base.hypersync.xyz/query')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
    expect(JSON.parse(init.body as string)).toEqual({
      from_block: 101,
      to_block: 301,
      logs: [{ address: [POOL], topics: [[SWAP_TOPIC]] }],
      field_selection: { log: ['address', 'data', 'topic0'] },
    })
  })

  it('follows next_block until the range is done, and tolerates chunks without logs', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ logs: [log(101)] }, {}], next_block: 200 })))
      .mockResolvedValueOnce(page([log(250)], 301))
    const logs = await hypersyncLogs({ token: 'tok', addresses: [POOL], topic0: SWAP_TOPIC, fromBlock: 101n, toBlock: 300n, fetcher })
    expect(logs).toHaveLength(2)
    expect(JSON.parse((fetcher.mock.calls[1][1] as RequestInit).body as string).from_block).toBe(200)
  })

  it('gives up when it stops advancing or needs too many pages', async () => {
    const stuck = vi.fn(async () => page([], 101))
    await expect(hypersyncLogs({ token: 't', addresses: [POOL], topic0: SWAP_TOPIC, fromBlock: 101n, toBlock: 300n, fetcher: stuck }))
      .rejects.toThrow('HyperSync did not advance past block 101')
    let next = 101
    const slow = vi.fn(async () => page([], ++next))
    await expect(hypersyncLogs({ token: 't', addresses: [POOL], topic0: SWAP_TOPIC, fromBlock: 101n, toBlock: 300n, fetcher: slow }))
      .rejects.toThrow('HyperSync needed more than 5 pages')
  })

  it('reports HTTP errors and malformed answers without the token', async () => {
    const call = (res: Response) => hypersyncLogs({ token: 'secret-token', addresses: [POOL], topic0: SWAP_TOPIC, fromBlock: 1n, toBlock: 2n, fetcher: async () => res })
    await expect(call(new Response('no', { status: 401 }))).rejects.toThrow(/^HyperSync HTTP 401$/)
    await expect(call(new Response('<html>'))).rejects.toThrow('HyperSync returned non-JSON')
    await expect(call(new Response(JSON.stringify({ data: [{ logs: [{ address: 1 }] }], next_block: 3 })))).rejects.toThrow('HyperSync returned a malformed log')
    await expect(call(new Response(JSON.stringify({ data: [] })))).rejects.toThrow('HyperSync returned no next_block')
  })
})
