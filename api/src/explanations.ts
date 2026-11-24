import type { Explanation, ExplanationSource } from './explain-prompt'

export interface StoredExplanation extends Explanation {
  readonly ticker: string
  /** unix ms */
  readonly createdAt: number
  readonly trigger: 'gap' | 'move'
  readonly gap: number | null
}

export interface NewExplanation extends StoredExplanation {
  readonly move1h: number | null
  readonly model: string
  readonly inputTokens: number
  readonly outputTokens: number
}

interface Row {
  readonly ticker: string
  readonly created_at: number
  readonly trigger_kind: 'gap' | 'move'
  readonly gap: number | null
  readonly confidence: Explanation['confidence']
  readonly no_clear_news: number
  readonly bullets: string
  readonly sources: string
}

const fromRow = (r: Row): StoredExplanation => ({
  ticker: r.ticker,
  createdAt: r.created_at,
  trigger: r.trigger_kind,
  gap: r.gap,
  confidence: r.confidence,
  noClearNews: r.no_clear_news === 1,
  bullets: JSON.parse(r.bullets) as string[],
  sources: JSON.parse(r.sources) as ExplanationSource[],
})

/** Latest explanation for a ticker (one indexed row). */
export async function readLatestExplanation(db: D1Database, ticker: string): Promise<StoredExplanation | null> {
  const row = await db
    .prepare('SELECT * FROM explanations WHERE ticker = ? ORDER BY created_at DESC LIMIT 1')
    .bind(ticker)
    .first<Row>()
  return row ? fromRow(row) : null
}

export async function insertExplanation(db: D1Database, e: NewExplanation): Promise<void> {
  await db
    .prepare(
      `INSERT INTO explanations (ticker, created_at, trigger_kind, gap, move_1h, model, confidence, no_clear_news, bullets, sources, input_tokens, output_tokens)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(e.ticker, e.createdAt, e.trigger, e.gap, e.move1h, e.model, e.confidence, e.noClearNews ? 1 : 0,
      JSON.stringify(e.bullets), JSON.stringify(e.sources), e.inputTokens, e.outputTokens)
    .run()
}

/** Base price change over the last hour: the latest snapshot at most 2 minutes before the hour mark (a few PK rows). */
export async function readMove1h(db: D1Database, ticker: string, minuteTs: number | null, poolNow: number | null): Promise<number | null> {
  if (minuteTs === null || poolNow === null) return null
  const then = await db
    .prepare('SELECT pool_price AS p FROM snapshots WHERE ticker = ? AND minute_ts BETWEEN ? AND ? ORDER BY minute_ts DESC LIMIT 1')
    .bind(ticker, minuteTs - 3600 - 120, minuteTs - 3600)
    .first<{ p: number | null }>()
  return then?.p ? poolNow / then.p - 1 : null
}
