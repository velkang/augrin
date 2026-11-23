import { readBool, readInt, readUint, wordCount } from '@augrin/chain'
import type { Hex } from 'viem'

/** CallLog.gapInfo(string), as plain numbers. */
export interface OnchainGap {
  readonly twapPrice: number
  readonly feedPrice: number
  readonly feedUpdatedAt: number
  readonly multiplier: number
  readonly paused: boolean
  readonly gap: number
}

/** keccak256("gapInfo(string)")[0:4] (checked against viem in the tests). */
const GAP_INFO_SELECTOR = '0x9f1dd763'
const GAP_INFO_WORDS = 8
const E18 = 1e18

const pad = (hex: string): string => hex.padEnd(Math.ceil(hex.length / 64) * 64, '0')
const word = (n: number): string => n.toString(16).padStart(64, '0')

export function encodeGapInfoCall(ticker: string): Hex {
  const bytes = new TextEncoder().encode(ticker)
  const data = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${GAP_INFO_SELECTOR}${word(32)}${word(bytes.length)}${pad(data)}` as Hex
}

const e18 = (v: bigint): number => Number(v) / E18

/** GapInfo is a static struct: 8 words in order twapPrice, feedPrice, feedRoundId, feedAnswer, feedUpdatedAt, multiplier, paused, gap. */
export function decodeGapInfo(hex: Hex): OnchainGap {
  if (wordCount(hex) < GAP_INFO_WORDS) throw new Error(`gapInfo: expected ${GAP_INFO_WORDS} words, got ${wordCount(hex)}`)
  return {
    twapPrice: e18(readUint(hex, 0)),
    feedPrice: e18(readUint(hex, 1)),
    feedUpdatedAt: Number(readUint(hex, 4)),
    multiplier: e18(readUint(hex, 5)),
    paused: readBool(hex, 6),
    gap: e18(readInt(hex, 7)),
  }
}
