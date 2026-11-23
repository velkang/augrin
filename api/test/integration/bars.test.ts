import { beforeEach, describe, expect, it } from 'vitest'
import { env } from 'cloudflare:test'
import { decodeSnapshot, TICKERS, type SwapVolume } from '@augrin/chain'
import { fullResults } from '@augrin/chain/testing'
import { insertSnapshots } from '../../src/snapshots'
import { buildSnapshotRows, type SwapReading } from '../../src/snapshot-rows'
import { refreshBar } from '../../src/bars'

const BUCKET = 1_795_401_000 // a multiple of 900

const swaps = (volumeUsd: number, blocks: number): SwapReading => ({
  blocks,
  volumes: new Map<string, SwapVolume>(TICKERS.map((t) => [t.ticker, { volumeUsd, count: 1 }])),
})

async function insert(minuteTs: number, reading: SwapReading | null = null) {
  await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), minuteTs, reading))
}

async function bar(ticker: string, bucketTs: number) {
  return env.DB.prepare('SELECT * FROM bars_15m WHERE ticker = ? AND bucket_ts = ?').bind(ticker, bucketTs).first()
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots; DELETE FROM bars_15m')
})

describe('refreshBar', () => {
  it('rolls the minutes of a 15-minute bucket into one row per ticker', async () => {
    await insert(BUCKET, swaps(100, 300))
    await insert(BUCKET + 60, swaps(50, 300))
    await insert(BUCKET + 900, swaps(9_999, 300)) // next bucket: not included
    await refreshBar(env.DB, BUCKET + 60)
    expect(await bar('AAPL', BUCKET)).toEqual({
      ticker: 'AAPL', bucket_ts: BUCKET, pool_sum: 200, pool_n: 2, feed_last: 128.5, minute_last: BUCKET + 60, volume_usd: 150, volume_blocks: 600,
    })
    expect(await bar('AAPL', BUCKET + 900)).toBeNull()
  })

  it('is idempotent: refreshing again rebuilds the same row', async () => {
    await insert(BUCKET + 120)
    await refreshBar(env.DB, BUCKET + 120)
    await refreshBar(env.DB, BUCKET + 120)
    expect(await bar('NVDA', BUCKET)).toMatchObject({ pool_n: 1, volume_usd: null, volume_blocks: null })
    const { n } = (await env.DB.prepare('SELECT COUNT(*) AS n FROM bars_15m').first<{ n: number }>()) ?? { n: 0 }
    expect(n).toBe(TICKERS.length)
  })

  it('picks up a minute added later to the same bucket', async () => {
    await insert(BUCKET + 180)
    await refreshBar(env.DB, BUCKET + 180)
    await insert(BUCKET + 240)
    await refreshBar(env.DB, BUCKET + 240)
    expect(await bar('MSFT', BUCKET)).toMatchObject({ pool_n: 2, minute_last: BUCKET + 240 })
  })
})
