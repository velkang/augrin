export interface CronRun {
  readonly minuteTs: number
  readonly startedAt: number
  readonly durationMs: number
  readonly ok: boolean
  readonly inserted: number
  readonly failedTickers: readonly string[]
  readonly error: string | null
}

const RECENT_RUNS = 60

export async function insertRun(db: D1Database, run: CronRun): Promise<void> {
  await db
    .prepare('INSERT INTO cron_runs (minute_ts, started_at, duration_ms, ok, inserted, failed, error) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(run.minuteTs, run.startedAt, run.durationMs, run.ok ? 1 : 0, run.inserted, run.failedTickers.join(',') || null, run.error)
    .run()
}

export async function readRecentRuns(db: D1Database): Promise<readonly Record<string, unknown>[]> {
  const { results } = await db.prepare('SELECT * FROM cron_runs ORDER BY minute_ts DESC, started_at DESC LIMIT ?').bind(RECENT_RUNS).all()
  return results
}
