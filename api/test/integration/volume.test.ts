import { beforeEach, describe, expect, it } from 'vitest'
import { env } from 'cloudflare:test'
import { decodeSnapshot, TICKERS, type SwapVolume } from '@augrin/chain'
import { fullResults } from '@augrin/chain/testing'
import { insertSnapshots } from '../../src/snapshots'
import { refreshBar } from '../../src/bars'
import { buildSnapshotRows, type SwapReading } from '../../src/snapshot-rows'
import { readVolumes24h } from '../../src/volume'

const NOW_S = Date.UTC(2026, 10, 24, 12) / 1000
const DAY_BLOCKS = 86_400 * 5

function swaps(volumeUsd: number, blocks: number): SwapReading {
  return { volumes: new Map<string, SwapVolume>(TICKERS.map((t, i) => [t.ticker, { volumeUsd: volumeUsd * (i + 1), count: 1 }])), blocks }
}

async function record(minuteTs: number, reading: SwapReading | null) {
  await insertSnapshots(env.DB, buildSnapshotRows(TICKERS, decodeSnapshot(TICKERS, fullResults()), minuteTs, reading))
  await refreshBar(env.DB, minuteTs)
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM snapshots; DELETE FROM bars_15m')
})

describe('readVolumes24h', () => {
  it('sums each pool over the last 24 h and reports block coverage', async () => {
    await record(NOW_S - 86_400 - 60, swaps(1_000_000, DAY_BLOCKS)) // older than 24 h: ignored
    await record(NOW_S - 3_600, swaps(100, DAY_BLOCKS / 2))
    await record(NOW_S - 60, swaps(50, DAY_BLOCKS / 2))
    const { volumes, coverage } = await readVolumes24h(env.DB, NOW_S)
    expect(coverage).toBe(1)
    expect(volumes.get(TICKERS[0].pool.toLowerCase())).toBe(150)
    expect(volumes.get(TICKERS[9].pool.toLowerCase())).toBe(1_500)
  })

  it('counts minutes whose log read failed as uncovered', async () => {
    await record(NOW_S - 120, swaps(10, DAY_BLOCKS / 4))
    await record(NOW_S - 60, null)
    const { coverage, volumes } = await readVolumes24h(env.DB, NOW_S)
    expect(coverage).toBe(0.25)
    expect(volumes.get(TICKERS[0].pool.toLowerCase())).toBe(10)
  })

  it('is empty with zero coverage before anything is recorded', async () => {
    expect(await readVolumes24h(env.DB, NOW_S)).toEqual({ volumes: new Map(), coverage: 0 })
  })
})
