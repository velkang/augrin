import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BASE_CHAIN_ID, CALL_LOG } from '@augrin/chain'
import { decodeFunctionData, encodeFunctionResult, keccak256, parseTransaction, recoverTransactionAddress, type Hex, type TransactionSerialized } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { callLogAbi } from '../../../src/calls/call-log-abi'
import { keeperWallet, safeError } from '../../../src/calls/keeper-wallet'
import { fetchFor, newChain, round, type ChainState } from './fake-chain'

/** Anvil's first default account: a public test key, never funded on Base. */
const TEST_KEY: Hex = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'
const ADDRESS = privateKeyToAccount(TEST_KEY).address
const hex = (n: number) => `0x${n.toString(16)}`

let chain: ChainState
let sent: Hex[]
let receipts: Map<string, unknown>
const wallet = () => keeperWallet(TEST_KEY, ['https://rpc.test'])

beforeEach(() => {
  chain = newChain()
  sent = []
  receipts = new Map()
  chain.rpc = {
    eth_chainId: () => hex(BASE_CHAIN_ID),
    eth_getTransactionCount: () => '0x7',
    eth_estimateGas: () => '0x30000',
    eth_maxPriorityFeePerGas: () => '0x100',
    eth_getBlockByNumber: () => ({ number: '0x1', hash: `0x${'1'.repeat(64)}`, baseFeePerGas: '0x1000', timestamp: '0x1', transactions: [] }),
    eth_sendRawTransaction: ([raw]) => {
      sent.push(raw as Hex)
      return keccak256(raw as Hex)
    },
    eth_call: ([call]) => {
      const { to, data, input } = call as { to: string; data?: Hex; input?: Hex }
      expect(to.toLowerCase()).toBe(CALL_LOG.toLowerCase())
      const { functionName, args } = decodeFunctionData({ abi: callLogAbi, data: (data ?? input) as Hex })
      if (functionName === 'commitCall' && args[0] === 'META') throw Object.assign(new Error('execution reverted'), { data: '0x' })
      if (functionName === 'resolve' && args[0] === 9n) throw Object.assign(new Error('execution reverted'), { data: '0x' })
      return functionName === 'commitCall'
        ? encodeFunctionResult({ abi: callLogAbi, functionName, result: 5n })
        : encodeFunctionResult({ abi: callLogAbi, functionName: 'resolve', result: 1 })
    },
    eth_getTransactionReceipt: ([hash]) => receipts.get(hash as string) ?? null,
  }
  vi.spyOn(globalThis, 'fetch').mockImplementation(fetchFor(chain))
})
afterEach(() => vi.restoreAllMocks())

const receipt = (hash: string, status: '0x1' | '0x0') => ({
  transactionHash: hash, status, blockHash: `0x${'2'.repeat(64)}`, blockNumber: '0x1', transactionIndex: '0x0', from: ADDRESS, to: CALL_LOG,
  cumulativeGasUsed: '0x1', gasUsed: '0x1', effectiveGasPrice: '0x1', logs: [], logsBloom: `0x${'0'.repeat(512)}`, type: '0x2', contractAddress: null,
})
const sentTx = (i = 0) => parseTransaction(sent[i] as TransactionSerialized)
const OPTIONS = { nonce: 7, replace: false }

describe('keeperWallet', () => {
  it('signs commitCalls for Base, to CallLog, at the given nonce, with capped gas and fees', async () => {
    const w = wallet()
    expect(w.address()).toBe(ADDRESS)
    const hash = await w.commitCalls([['NVDA', 0, `0x${'ab'.repeat(32)}`, 1_796_051_400]], { nonce: 9, replace: false })
    expect(sent).toHaveLength(1)
    expect(hash).toBe(keccak256(sent[0]))
    const tx = sentTx()
    expect(tx).toMatchObject({ chainId: BASE_CHAIN_ID, nonce: 9, gas: (0x30000n * 12n) / 10n, maxPriorityFeePerGas: 0x100n })
    expect(tx.maxFeePerGas).toBeLessThanOrEqual(100_000_000n)
    expect(tx.to?.toLowerCase()).toBe(CALL_LOG.toLowerCase())
    const { functionName, args } = decodeFunctionData({ abi: callLogAbi, data: tx.data as Hex })
    expect(functionName).toBe('commitCalls')
    expect(args[0]).toEqual([{ ticker: 'NVDA', direction: 0, reasonHash: `0x${'ab'.repeat(32)}`, resolveAfter: 1_796_051_400 }])
    expect(await recoverTransactionAddress({ serializedTransaction: sent[0] as TransactionSerialized })).toBe(ADDRESS)
  })

  it('doubles the fees for a replacement at the same nonce', async () => {
    const w = wallet()
    await w.commitCalls([['NVDA', 0, `0x${'ab'.repeat(32)}`, 1]], OPTIONS)
    await w.commitCalls([['NVDA', 0, `0x${'ab'.repeat(32)}`, 1]], { nonce: 7, replace: true })
    expect(sentTx(1).nonce).toBe(7)
    expect(sentTx(1).maxFeePerGas).toBe(sentTx(0).maxFeePerGas! * 2n)
    expect(sentTx(1).maxPriorityFeePerGas).toBe(sentTx(0).maxPriorityFeePerGas! * 2n)
  })

  it('refuses to send when an RPC reports a fee or a gas estimate over the cap', async () => {
    chain.rpc.eth_getBlockByNumber = () => ({ number: '0x1', hash: `0x${'1'.repeat(64)}`, baseFeePerGas: '0x3b9aca00', timestamp: '0x1', transactions: [] })
    await expect(wallet().commitCalls([['NVDA', 0, `0x${'ab'.repeat(32)}`, 1]], OPTIONS)).rejects.toThrow(/above the keeper's cap/)
    chain.rpc.eth_getBlockByNumber = () => ({ number: '0x1', hash: `0x${'1'.repeat(64)}`, baseFeePerGas: '0x1000', timestamp: '0x1', transactions: [] })
    chain.rpc.eth_estimateGas = () => '0x5f5e100'
    await expect(wallet().resolveMany([[1n, round(120)]], OPTIONS)).rejects.toThrow("gas 100000000 is above the keeper's cap")
    expect(sent).toEqual([])
  })

  it('signs resolveMany with matching call and round lists', async () => {
    await wallet().resolveMany([[1n, round(120)], [2n, round(105)]], OPTIONS)
    const { functionName, args } = decodeFunctionData({ abi: callLogAbi, data: sentTx().data as Hex })
    expect(functionName).toBe('resolveMany')
    expect(args).toEqual([[1n, 2n], [round(120), round(105)]])
  })

  it('simulates single commits and resolves before sending', async () => {
    const w = wallet()
    expect(await w.canCommit(['NVDA', 0, `0x${'ab'.repeat(32)}`, 1])).toBe(true)
    expect(await w.canCommit(['META', 0, `0x${'ab'.repeat(32)}`, 1])).toBe(false)
    expect(await w.canResolve([1n, round(120)])).toBe(true)
    expect(await w.canResolve([9n, round(120)])).toBe(false)
    expect(sent).toEqual([])
  })

  it('reads nonces and receipts; an RPC failure throws instead of guessing', async () => {
    const w = wallet()
    expect(await w.nonces()).toEqual({ mined: 7, pending: 7 })
    receipts.set(`0x${'a'.repeat(64)}`, receipt(`0x${'a'.repeat(64)}`, '0x1'))
    receipts.set(`0x${'b'.repeat(64)}`, receipt(`0x${'b'.repeat(64)}`, '0x0'))
    expect(await w.receipt(`0x${'a'.repeat(64)}`)).toBe('success')
    expect(await w.receipt(`0x${'b'.repeat(64)}`)).toBe('reverted')
    expect(await w.receipt(`0x${'c'.repeat(64)}`)).toBe('unknown')
    chain.downUrls.add('https://rpc.test')
    await expect(w.receipt(`0x${'a'.repeat(64)}`)).rejects.toThrow()
  })

  it('never puts an RPC URL in its errors', async () => {
    chain.downUrls.add('https://rpc.test')
    const error = (await wallet().nonces().catch((e: unknown) => e)) as Error
    expect(error.message).not.toContain('rpc.test')
    expect(safeError(new Error('HTTP request failed.\nURL: https://base.example/v2/SECRETKEY\nRequest body: {...}')).message).toBe('HTTP request failed.')
    expect(safeError({ shortMessage: 'boom at https://x.example/key' }).message).toBe('boom at <rpc>')
  })

  it('does not touch the key until it is used', () => {
    const w = keeperWallet(`0x${'0'.repeat(64)}`, ['https://rpc.test']) // not a valid secp256k1 key
    expect(() => w.address()).toThrow()
  })
})
