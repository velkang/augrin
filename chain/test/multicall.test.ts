import { describe, expect, it } from 'vitest'
import { decodeFunctionData, type Hex } from 'viem'
import { buildSnapshotCalls, encodeSnapshotCall, decodeSnapshot } from '../src/multicall'
import { multicall3Abi } from '../src/abis'
import { TICKERS, MULTICALL3, ONCHAIN_REGISTRY, USDC } from '../src/constants'
import { fullResults, encodeAggregateResult, blockResults, BLOCK_NUMBER, BLOCK_TIMESTAMP, Q96, ROUND_ID, MULTIPLIER, QUOTE_BALANCE, STOCK_BALANCE } from '../src/testing'

describe('buildSnapshotCalls', () => {
  const calls = buildSnapshotCalls(TICKERS)

  it('has 2 block calls plus 5 calls per ticker', () => {
    expect(calls).toHaveLength(2 + 5 * TICKERS.length)
  })

  it('starts with getBlockNumber and getCurrentBlockTimestamp on Multicall3, which must not fail', () => {
    expect(calls[0]).toMatchObject({ target: MULTICALL3, allowFailure: false, callData: '0x42cbb15c' })
    expect(calls[1]).toMatchObject({ target: MULTICALL3, allowFailure: false, callData: '0x0f28c97d' })
  })

  it('reads pool slot0, feed latestRoundData and registry getOracleParams(token) per ticker', () => {
    const [t] = TICKERS
    expect(calls[2]).toEqual({ target: t.pool, allowFailure: true, callData: '0x3850c7bd' })
    expect(calls[3]).toEqual({ target: t.feed, allowFailure: true, callData: '0xfeaf968c' })
    expect(calls[4].target).toBe(ONCHAIN_REGISTRY)
    expect(calls[4].allowFailure).toBe(true)
    expect(calls[4].callData).toBe(`0xd4197e82${t.token.slice(2).toLowerCase().padStart(64, '0')}`)
  })

  it('reads both pool balances (pool depth): quote token, then stock token', () => {
    const [t] = TICKERS
    const poolArg = t.pool.slice(2).toLowerCase().padStart(64, '0')
    expect(calls[5]).toEqual({ target: USDC, allowFailure: true, callData: `0x70a08231${poolArg}` })
    expect(calls[6]).toEqual({ target: t.token, allowFailure: true, callData: `0x70a08231${poolArg}` })
    expect(calls[7].target).toBe(TICKERS[1].pool)
  })
})

describe('encodeSnapshotCall', () => {
  it('encodes one aggregate3 call over all snapshot calls', () => {
    const data = encodeSnapshotCall(TICKERS)
    expect(data.startsWith('0x82ad56cb')).toBe(true)
    const decoded = decodeFunctionData({ abi: multicall3Abi, data })
    expect(decoded.functionName).toBe('aggregate3')
    expect((decoded.args?.[0] as readonly unknown[]).length).toBe(2 + 5 * TICKERS.length)
  })
})

describe('decodeSnapshot', () => {
  it('decodes block info and every ticker read', () => {
    const snap = decodeSnapshot(TICKERS, fullResults())
    expect(snap.blockNumber).toBe(BLOCK_NUMBER)
    expect(snap.blockTimestamp).toBe(BLOCK_TIMESTAMP)
    expect(snap.reads).toHaveLength(TICKERS.length)
    const second = snap.reads[1]
    expect(second.ticker).toBe(TICKERS[1].ticker)
    expect(second.slot0).toEqual({ sqrtPriceX96: 2n * Q96, tick: -100 })
    expect(second.round).toEqual({ roundId: ROUND_ID + 1n, answer: 12_850_000_001n, updatedAt: 1_795_200_001n })
    expect(second.oracle).toEqual({ multiplier: MULTIPLIER, paused: false })
    expect(second.quoteBalance).toBe(QUOTE_BALANCE + 1n)
    expect(second.stockBalance).toBe(STOCK_BALANCE + 1n)
    expect(snap.reads[3].oracle?.paused).toBe(true)
  })

  it('keeps going when one ticker fails, with nulls for its reads', () => {
    const snap = decodeSnapshot(TICKERS, fullResults({ failTicker: 2 }))
    expect(snap.reads[2]).toEqual({ ticker: TICKERS[2].ticker, slot0: null, round: null, oracle: null, quoteBalance: null, stockBalance: null })
    expect(snap.reads[1].slot0).not.toBeNull()
  })

  it('throws when the result count does not match the calls', () => {
    expect(() => decodeSnapshot(TICKERS, encodeAggregateResult(blockResults()))).toThrow(/expected 52 results, got 2/)
  })

  it('treats undecodable return data as a failed read', () => {
    const bad: Hex = encodeAggregateResult([
      ...blockResults(),
      ...TICKERS.flatMap(() => Array.from({ length: 5 }, () => ({ success: true, returnData: '0x01' as Hex }))),
    ])
    const snap = decodeSnapshot(TICKERS, bad)
    expect(snap.reads.every((r) => r.slot0 === null && r.round === null && r.oracle === null && r.quoteBalance === null && r.stockBalance === null)).toBe(true)
  })
})

describe('selectors', () => {
  it('match the full signatures in abis.ts', async () => {
    const { toFunctionSelector } = await import('viem')
    const { slipstreamPoolAbi, aggregatorV3Abi, onchainRegistryAbi } = await import('../src/abis')
    const calls = buildSnapshotCalls(TICKERS)
    expect(calls[0].callData).toBe(toFunctionSelector(multicall3Abi.find((f) => f.type === 'function' && f.name === 'getBlockNumber')!))
    expect(calls[1].callData).toBe(toFunctionSelector(multicall3Abi.find((f) => f.type === 'function' && f.name === 'getCurrentBlockTimestamp')!))
    expect(calls[2].callData).toBe(toFunctionSelector(slipstreamPoolAbi[0]))
    expect(calls[3].callData).toBe(toFunctionSelector(aggregatorV3Abi[0]))
    expect(calls[4].callData.slice(0, 10)).toBe(toFunctionSelector(onchainRegistryAbi[0]))
    expect(calls[5].callData.slice(0, 10)).toBe(toFunctionSelector('function balanceOf(address) view returns (uint256)'))
  })

  it('decodes a paused flag that is not 0/1 as a failed read', () => {
    const bad = encodeAggregateResult([
      ...blockResults(),
      ...TICKERS.flatMap(() => [
        { success: false, returnData: '0x' as Hex }, { success: false, returnData: '0x' as Hex },
        { success: true, returnData: `0x${'0'.repeat(63)}1${'0'.repeat(63)}2` as Hex },
        { success: false, returnData: '0x' as Hex }, { success: false, returnData: '0x' as Hex },
      ]),
    ])
    expect(decodeSnapshot(TICKERS, bad).reads[0].oracle).toBeNull()
  })
})
