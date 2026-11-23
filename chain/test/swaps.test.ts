import { describe, expect, it, vi } from 'vitest'
import { encodeAbiParameters, encodeEventTopics, parseAbi, toEventSelector, type Hex } from 'viem'
import { ethGetLogs, type RawLog } from '../src/rpc'
import { SWAP_TOPIC, swapVolumes } from '../src/swaps'
import { TICKERS } from '../src/constants'

const swapEvent = parseAbi(['event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)'])

function swapLog(pool: string, amount0: bigint, amount1: bigint): RawLog {
  return {
    address: pool.toLowerCase(),
    topics: encodeEventTopics({ abi: swapEvent, eventName: 'Swap', args: { sender: '0x0000000000000000000000000000000000000001', recipient: '0x0000000000000000000000000000000000000002' } }) as Hex[],
    data: encodeAbiParameters(
      [{ type: 'int256' }, { type: 'int256' }, { type: 'uint160' }, { type: 'uint128' }, { type: 'int24' }],
      [amount0, amount1, 2n ** 96n, 10n ** 18n, -3088],
    ),
  }
}

const rpcResult = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }))

describe('SWAP_TOPIC', () => {
  it('is the Slipstream / Uniswap v3 Swap event', () => {
    expect(SWAP_TOPIC).toBe(toEventSelector(swapEvent[0]))
  })
})

describe('swapVolumes', () => {
  const [aapl, amzn] = TICKERS
  it('sums the USDC side of each swap (either sign) per ticker, with a count', () => {
    const logs = [
      swapLog(aapl.pool, 1_500_000_000n, -1_000_000_000n), // bought: 1,500 USDC in
      swapLog(aapl.pool, -250_500_000n, 100_000_000n), // sold: 250.5 USDC out
      swapLog(amzn.pool, 10_000_000n, -1n),
    ]
    const volumes = swapVolumes(TICKERS, logs)
    expect(volumes.get('AAPL')).toEqual({ volumeUsd: 1_750.5, count: 2 })
    expect(volumes.get('AMZN')).toEqual({ volumeUsd: 10, count: 1 })
    expect(volumes.get('NVDA')).toEqual({ volumeUsd: 0, count: 0 })
  })

  it('ignores logs from other contracts, other events and short data', () => {
    const other = { ...swapLog(aapl.pool, 5n, 5n), address: '0x00000000000000000000000000000000000000ff' }
    const wrongTopic = { ...swapLog(aapl.pool, 5n, 5n), topics: [`0x${'11'.repeat(32)}` as Hex] }
    const short = { ...swapLog(aapl.pool, 5n, 5n), data: '0x1234' as const }
    expect(swapVolumes(TICKERS, [other, wrongTopic, short]).get('AAPL')).toEqual({ volumeUsd: 0, count: 0 })
  })
})

describe('ethGetLogs', () => {
  it('asks for one topic over many addresses and a block range', async () => {
    const log = swapLog(TICKERS[0].pool, 1n, 2n)
    const fetcher = vi.fn(async () => rpcResult([{ ...log, blockNumber: '0x10', logIndex: '0x0' }]))
    const logs = await ethGetLogs({ url: 'https://rpc.test', addresses: [TICKERS[0].pool], topic0: SWAP_TOPIC, fromBlock: 16n, toBlock: 315n, fetcher })
    expect(logs).toEqual([{ address: log.address, topics: log.topics, data: log.data }])
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toMatchObject({
      method: 'eth_getLogs',
      params: [{ address: [TICKERS[0].pool], topics: [SWAP_TOPIC], fromBlock: '0x10', toBlock: '0x13b' }],
    })
  })

  it('rejects a reply that is not a list of logs', async () => {
    await expect(ethGetLogs({ url: 'https://rpc.test', addresses: [], topic0: SWAP_TOPIC, fromBlock: 1n, toBlock: 2n, fetcher: async () => rpcResult('0x') }))
      .rejects.toThrow('RPC returned no log list')
    await expect(ethGetLogs({ url: 'https://rpc.test', addresses: [], topic0: SWAP_TOPIC, fromBlock: 1n, toBlock: 2n, fetcher: async () => rpcResult([{ address: 1 }]) }))
      .rejects.toThrow('RPC returned no log list')
  })

  it('passes on JSON-RPC errors (e.g. a block range limit)', async () => {
    const fetcher = async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: 35, message: 'ranges over 100 blocks are not supported' } }))
    await expect(ethGetLogs({ url: 'https://rpc.test', addresses: [], topic0: SWAP_TOPIC, fromBlock: 1n, toBlock: 2n, fetcher }))
      .rejects.toThrow('RPC error 35: ranges over 100 blocks are not supported')
  })
})
