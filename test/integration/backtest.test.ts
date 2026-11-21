import { beforeEach, describe, expect, it } from 'vitest'
import { env } from 'cloudflare:test'
import { readBacktestSummary } from '../../worker/backtest/repo'

const insert = (dataset: string, ticker: string, weekend: string, gap: number, actual: number, extra: { long?: number; idx?: number } = {}) =>
  env.DB.prepare('INSERT INTO backtest_rows (dataset, ticker, weekend, gap, actual, long_weekend, is_index) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(dataset, ticker, weekend, gap, actual, extra.long ?? 0, extra.idx ?? 0)

beforeEach(async () => {
  await env.DB.exec('DELETE FROM backtest_rows')
  await env.DB.batch([
    insert('base', 'NVDA', 'W1', 0.02, 0.01),
    insert('base', 'AAPL', 'W1', -0.015, 0.003),
    insert('base', 'TSLA', 'W2', 0.004, 0.02),
    insert('base', 'META', 'W2', -0.03, -0.01, { long: 1 }),
    insert('xstocks', 'SPY', 'W1', 0.012, 0.01, { idx: 1 }),
    insert('xstocks', 'NVDA', 'W1', 0.011, 0.02),
  ])
})

describe('readBacktestSummary', () => {
  it('counts direction hits for single stocks at |gap| ≥ threshold, per dataset', async () => {
    const s = await readBacktestSummary(env.DB, 0.01)
    expect(s).toEqual([
      { dataset: 'base', calls: 3, hits: 2, weekends: 2, longWeekendCalls: 1, longWeekendHits: 1 },
      { dataset: 'xstocks', calls: 1, hits: 1, weekends: 1, longWeekendCalls: 0, longWeekendHits: 0 },
    ])
  })

  it('applies the threshold', async () => {
    const s = await readBacktestSummary(env.DB, 0.02)
    expect(s.find((r) => r.dataset === 'base')).toMatchObject({ calls: 2, hits: 2 })
  })

  it('rejects a threshold outside 0–1', async () => {
    await expect(readBacktestSummary(env.DB, -1)).rejects.toThrow(/threshold/)
  })
})
