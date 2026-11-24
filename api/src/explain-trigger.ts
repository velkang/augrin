import { EXPLAIN_GAP_THRESHOLD, EXPLAIN_MOVE_THRESHOLD } from './config'

export interface TriggerInput {
  readonly market: { readonly open: boolean }
  readonly status: 'ok' | 'paused' | 'no-data'
  readonly gap: number | null
  /** Base price change over the last hour (fraction); null if unknown. */
  readonly move1h: number | null
}

/** Spec §5: explain when the market is closed and the gap is ≥ 1.5% or the price moved ≥ 1% within an hour. */
export function explainTrigger({ market, status, gap, move1h }: TriggerInput): 'gap' | 'move' | null {
  if (market.open || status !== 'ok') return null
  if (gap !== null && Math.abs(gap) >= EXPLAIN_GAP_THRESHOLD) return 'gap'
  if (move1h !== null && Math.abs(move1h) >= EXPLAIN_MOVE_THRESHOLD) return 'move'
  return null
}
