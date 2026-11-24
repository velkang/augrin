import { keccak256, toBytes, type Hex } from 'viem'
import { etClock, marketStatus } from '../calendar'
import {
  CALL_MIN_HELD_SECONDS, CALL_MIN_LEAD_SECONDS, CALL_RULE_TEXT, CALL_THRESHOLD, COMMIT_WINDOW_END_MINUTE, COMMIT_WINDOW_START_MINUTE,
} from '../config'
import type { OnchainGap } from '../onchain-gap'

export type Direction = 'up' | 'down'

export interface TickerGap {
  readonly ticker: string
  /** CallLog.gapInfo, or null when the read failed. */
  readonly gap: OnchainGap | null
}

export interface PlannedCall {
  readonly ticker: string
  readonly direction: Direction
  readonly gap: number
  /** Unix seconds: the next regular open. */
  readonly resolveAfter: number
  readonly lowConfidence: boolean
  /** JSON stored offchain; its keccak256 goes onchain as reasonHash. */
  readonly reason: string
  readonly reasonHash: Hex
}

const SUNDAY = 0

/** Sun 19:30–19:55 ET: after the weekend, before the 24/5 feeds restart at 20:00. */
export function inCommitWindow(nowMs: number): boolean {
  const { weekday, minute } = etClock(nowMs)
  return weekday === SUNDAY && minute >= COMMIT_WINDOW_START_MINUTE && minute <= COMMIT_WINDOW_END_MINUTE
}

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6

function reasonOf(ticker: string, direction: Direction, gap: number, lowConfidence: boolean, resolveAfter: number): string {
  return JSON.stringify({ v: 1, ticker, direction, gap: round6(gap), rule: CALL_RULE_TEXT, lowConfidence, resolveAfter })
}

/** True when CallLog would accept a commit now: not paused, feed held 12 h, gap over the threshold. */
const callable = (g: OnchainGap | null, nowS: number): g is OnchainGap =>
  g !== null && !g.paused && nowS >= g.feedUpdatedAt + CALL_MIN_HELD_SECONDS && Math.abs(g.gap) >= CALL_THRESHOLD

/** Augrin's calls for this weekend (spec §6): direction only, for every ticker with |onchain gap| ≥ 1%. */
export function planCalls(gaps: readonly TickerGap[], nowMs: number): readonly PlannedCall[] {
  if (!inCommitWindow(nowMs)) return []
  const market = marketStatus(nowMs)
  if (market.open) return []
  const nowS = Math.floor(nowMs / 1000)
  const resolveAfter = market.nextOpenMs / 1000
  if (resolveAfter < nowS + CALL_MIN_LEAD_SECONDS) return []
  return gaps.flatMap(({ ticker, gap }) => {
    if (!callable(gap, nowS)) return []
    const direction: Direction = gap.gap > 0 ? 'up' : 'down'
    const reason = reasonOf(ticker, direction, gap.gap, market.longWeekend, resolveAfter)
    return [{ ticker, direction, gap: gap.gap, resolveAfter, lowConfidence: market.longWeekend, reason, reasonHash: keccak256(toBytes(reason)) }]
  })
}
