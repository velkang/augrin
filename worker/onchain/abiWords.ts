import type { Address, Hex } from 'viem'

/**
 * Minimal fixed-layout ABI helpers for the recorder's hot path. viem's generic codec cost most of the
 * cron's CPU on a cold isolate; these read 32-byte words directly. Tests check them against viem.
 */

const WORD_CHARS = 64
const TWO_256 = 1n << 256n
const INT_MIN_BIT = 1n << 255n

const body = (hex: Hex): string => hex.slice(2)

export const wordCount = (hex: Hex): number => Math.floor(body(hex).length / WORD_CHARS)

function wordAt(data: string, byteOffset: number): string {
  const start = byteOffset * 2
  if (start < 0 || start + WORD_CHARS > data.length) {
    throw new Error(`abi: word at byte ${byteOffset} out of range`)
  }
  return data.slice(start, start + WORD_CHARS)
}

const uintAtByte = (data: string, byteOffset: number): bigint => BigInt(`0x${wordAt(data, byteOffset)}`)

const offsetAt = (data: string, byteOffset: number): number => Number(uintAtByte(data, byteOffset))

export const readUint = (hex: Hex, index: number): bigint => uintAtByte(body(hex), index * 32)

/** Two's-complement signed word (int24, int256, …: ABI sign-extends to 256 bits). */
export function readInt(hex: Hex, index: number): bigint {
  const value = readUint(hex, index)
  return value >= INT_MIN_BIT ? value - TWO_256 : value
}

export function readBool(hex: Hex, index: number): boolean {
  const value = readUint(hex, index)
  if (value > 1n) throw new Error('abi: invalid bool word')
  return value === 1n
}

const pad = (hexNoPrefix: string): string => hexNoPrefix.padStart(WORD_CHARS, '0')
const uintWord = (n: number): string => pad(n.toString(16))

function padRight(hexNoPrefix: string): string {
  const rem = hexNoPrefix.length % WORD_CHARS
  return rem === 0 ? hexNoPrefix : hexNoPrefix + '0'.repeat(WORD_CHARS - rem)
}

export interface Aggregate3Call {
  readonly target: Address
  readonly allowFailure: boolean
  readonly callData: Hex
}

export interface Aggregate3Result {
  readonly success: boolean
  readonly returnData: Hex
}

function encodeCallTuple(call: Aggregate3Call): string {
  const data = body(call.callData).toLowerCase()
  return [
    pad(body(call.target).toLowerCase()),
    uintWord(call.allowFailure ? 1 : 0),
    uintWord(0x60),
    uintWord(data.length / 2),
    padRight(data),
  ].join('')
}

/** aggregate3((address,bool,bytes)[]) calldata. */
export function encodeAggregate3(calls: readonly Aggregate3Call[]): Hex {
  const tuples = calls.map(encodeCallTuple)
  const offsets = tuples.reduce<{ readonly list: readonly number[]; readonly next: number }>(
    (acc, t) => ({ list: [...acc.list, acc.next], next: acc.next + t.length / 2 }),
    { list: [], next: calls.length * 32 },
  ).list
  return `0x82ad56cb${uintWord(0x20)}${uintWord(calls.length)}${offsets.map(uintWord).join('')}${tuples.join('')}`
}

function decodeResultTuple(data: string, tupleStart: number): Aggregate3Result {
  const success = uintAtByte(data, tupleStart) === 1n
  const bytesStart = tupleStart + offsetAt(data, tupleStart + 32)
  const length = offsetAt(data, bytesStart)
  const from = (bytesStart + 32) * 2
  if (from + length * 2 > data.length) throw new Error('abi: bytes out of range')
  return { success, returnData: `0x${data.slice(from, from + length * 2)}` }
}

/** Return data of aggregate3: (bool success, bytes returnData)[]. */
export function decodeAggregate3(hex: Hex): readonly Aggregate3Result[] {
  const data = body(hex)
  const arrayStart = offsetAt(data, 0)
  const count = offsetAt(data, arrayStart)
  const base = arrayStart + 32
  return Array.from({ length: count }, (_, i) => decodeResultTuple(data, base + offsetAt(data, base + i * 32)))
}
