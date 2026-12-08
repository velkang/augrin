import { keccak256, parseAbi, toBytes, type Address } from 'viem'
import { CALL_LOG } from '@augrin/chain'

/** The parts of CallLog a wallet calls from the site: make a call, settle a call, and its errors (decoded for people). */
export const callLogWriteAbi = parseAbi([
  'function commitCall(string ticker, uint8 direction, bytes32 reasonHash, uint40 resolveAfter) returns (uint256)',
  'function resolve(uint256 callId, uint80 roundId) returns (uint8)',
  'error UnknownTicker(string ticker)',
  'error UnknownCall(uint256 callId)',
  'error OraclePaused(address token)',
  'error FeedNotHeld(uint256 updatedAt, uint256 minHeldSeconds)',
  'error BadResolveAfter(uint40 resolveAfter)',
  'error BadAnswer(int256 answer)',
  'error AlreadyResolved(uint256 callId)',
  'error NotFirstRoundAfter(uint80 roundId)',
  'error WrongPhase(uint80 roundId)',
])

export const CALL_LOG_ADDRESS: Address = CALL_LOG

/** Direction enum order in CallLog: Up = 0, Down = 1. */
export const DIRECTION_CODE = { up: 0, down: 1 } as const

/** Calls made on the site carry this reason hash, so they can be told apart from calls made elsewhere. */
export const SITE_REASON_HASH = keccak256(toBytes('augrin-web user call v1'))

const PLAIN: Readonly<Record<string, string>> = {
  FeedNotHeld: "Wall Street's price hasn't been still for 12 hours yet.",
  BadResolveAfter: 'The open is too close (or too far) for a call now.',
  OraclePaused: 'The oracle is paused for a corporate action.',
  AlreadyResolved: 'Someone already settled this call.',
  NotFirstRoundAfter: "Chainlink's price moved on; try again to use the right round.",
  WrongPhase: "Chainlink's feed changed phase; try again.",
  UnknownTicker: 'CallLog has no market for this stock.',
  UnknownCall: 'There is no such call.',
}

/** True when the wallet says the person declined (viem's UserRejectedRequestError, EIP-1193 code 4001), anywhere in the cause chain. */
export function isUserRejection(error: unknown): boolean {
  const seen = new Set<unknown>()
  let e: unknown = error
  while (e && typeof e === 'object' && !seen.has(e)) {
    seen.add(e)
    const { name, code, cause } = e as { name?: unknown; code?: unknown; cause?: unknown }
    if (name === 'UserRejectedRequestError' || code === 4001) return true
    e = cause
  }
  return false
}

/** A wallet or contract error in plain words (the first line of anything unknown). */
export function plainError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  if (isUserRejection(error)) return 'Cancelled in your wallet. Nothing was sent.'
  const known = Object.keys(PLAIN).find((name) => text.includes(name))
  return known ? PLAIN[known] : text.split('\n')[0].slice(0, 200)
}
