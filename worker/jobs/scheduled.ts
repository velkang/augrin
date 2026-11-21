import { TICKERS } from '../config/constants'
import { minuteOf } from '../snapshots/rows'
import { recordSnapshot } from './record'
import { insertRun } from './runLog'
import { rpcUrlsOf, type RpcEnv } from '../onchain/rpcUrls'

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Runs the recorder and logs the outcome to D1 (`cron_runs`), so failures are visible without `wrangler tail`. */
export async function runScheduled(env: Env, scheduledTime: number): Promise<void> {
  const startedAt = Date.now()
  const minuteTs = minuteOf(scheduledTime)
  try {
    const result = await recordSnapshot({ db: env.DB, rpcUrls: rpcUrlsOf(env as Env & RpcEnv), scheduledTime })
    await insertRun(env.DB, { minuteTs, startedAt, durationMs: Date.now() - startedAt, ok: true, inserted: result.inserted, failedTickers: result.failedTickers, error: null })
    if (result.inserted !== TICKERS.length) console.warn('snapshot: fewer rows written than tickers', result)
    if (result.failedTickers.length > 0) console.warn('snapshot: some reads failed', result)
  } catch (error) {
    const run = { minuteTs, startedAt, durationMs: Date.now() - startedAt, ok: false, inserted: 0, failedTickers: [], error: message(error) }
    await insertRun(env.DB, run).catch((logError: unknown) => console.error('cron run log failed:', message(logError)))
    console.error('snapshot failed:', run)
    throw error
  }
}
