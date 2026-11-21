import { describe, expect, it } from 'vitest'
import { encodeAbiParameters, encodeFunctionData, encodeFunctionResult, type Hex } from 'viem'
import { decodeAggregate3, encodeAggregate3, readInt, readUint, readBool, wordCount } from '../../worker/onchain/abiWords'
import { multicall3Abi } from '../../worker/onchain/abis'

const calls = [
  { target: '0xcA11bde05977b3631167028862bE2a173976CA11', allowFailure: false, callData: '0x42cbb15c' },
  { target: '0x3f3E8cf41cdd3b1D118c16471aB0113DfDDd5CaD', allowFailure: true, callData: `0xd4197e82${'00'.repeat(12)}b20000000000000000000078ee7ce2fe4908108c` },
  { target: '0xf668e21993f0acd7ab00bb1cfbaed0df28a3c8ec', allowFailure: true, callData: '0x' },
] as const

describe('encodeAggregate3', () => {
  it('matches viem byte for byte', () => {
    expect(encodeAggregate3(calls)).toBe(encodeFunctionData({ abi: multicall3Abi, functionName: 'aggregate3', args: [calls] }))
  })
})

describe('decodeAggregate3', () => {
  it('decodes results encoded by viem, including empty and odd-length return data', () => {
    const results = [
      { success: true, returnData: encodeAbiParameters([{ type: 'uint256' }], [123n]) },
      { success: false, returnData: '0x' as Hex },
      { success: true, returnData: '0xdeadbeef' as Hex },
    ]
    const data = encodeFunctionResult({ abi: multicall3Abi, functionName: 'aggregate3', result: results })
    expect(decodeAggregate3(data)).toEqual(results)
  })

  it('throws on truncated data', () => {
    expect(() => decodeAggregate3('0x0000')).toThrow(/out of range/)
  })
})

describe('word readers', () => {
  const data = encodeAbiParameters(
    [{ type: 'uint160' }, { type: 'int24' }, { type: 'int256' }, { type: 'bool' }, { type: 'bool' }],
    [2n ** 96n, -887272, -5n, true, false],
  )

  it('reads unsigned, signed and bool words', () => {
    expect(wordCount(data)).toBe(5)
    expect(readUint(data, 0)).toBe(2n ** 96n)
    expect(readInt(data, 1)).toBe(-887272n)
    expect(readInt(data, 2)).toBe(-5n)
    expect(readBool(data, 3)).toBe(true)
    expect(readBool(data, 4)).toBe(false)
    expect(readInt(encodeAbiParameters([{ type: 'int24' }], [887272]), 0)).toBe(887272n)
  })

  it('throws when reading past the end', () => {
    expect(() => readUint(data, 5)).toThrow(/out of range/)
  })

  it('rejects a bool word that is not 0 or 1', () => {
    expect(() => readBool(encodeAbiParameters([{ type: 'uint256' }], [2n]), 0)).toThrow(/bool/)
  })
})
