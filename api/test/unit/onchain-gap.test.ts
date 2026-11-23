import { describe, expect, it } from 'vitest'
import { encodeFunctionData, encodeFunctionResult, parseAbi } from 'viem'
import { decodeGapInfo, encodeGapInfoCall } from '../../src/onchain-gap'

const abi = parseAbi([
  'struct GapInfo { uint256 twapPrice; uint256 feedPrice; uint80 feedRoundId; int256 feedAnswer; uint256 feedUpdatedAt; uint256 multiplier; bool paused; int256 gap; }',
  'function gapInfo(string ticker) view returns (GapInfo)',
])

describe('onchain gapInfo codec', () => {
  it('encodes gapInfo(string) like viem', () => {
    for (const ticker of ['NVDA', 'GOOGL', 'A_VERY_LONG_TICKER_NAME_OVER_32_BYTES_LONG']) {
      expect(encodeGapInfoCall(ticker)).toBe(encodeFunctionData({ abi, functionName: 'gapInfo', args: [ticker] }))
    }
  })

  it('decodes the GapInfo struct', () => {
    const hex = encodeFunctionResult({
      abi,
      functionName: 'gapInfo',
      result: {
        twapPrice: 136_164_190_085_173_902_646n,
        feedPrice: 134_000_000_000_000_000_000n,
        feedRoundId: (2n << 64n) | 77n,
        feedAnswer: 13_400_000_000n,
        feedUpdatedAt: 1_795_218_160n,
        multiplier: 8_000_000_000_000_000_000n,
        paused: false,
        gap: -12_345_000_000_000_000n,
      },
    })
    expect(decodeGapInfo(hex)).toEqual({
      twapPrice: 136.16419008517391,
      feedPrice: 134,
      feedUpdatedAt: 1_795_218_160,
      multiplier: 8,
      paused: false,
      gap: -0.012345,
    })
  })

  it('rejects a short answer', () => {
    expect(() => decodeGapInfo('0x1234')).toThrow(/gapInfo: expected 8 words/)
  })
})
