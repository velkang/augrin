import { beforeEach, describe, expect, it } from 'vitest'
import { env } from 'cloudflare:test'
import worker from '../../../src/index'
import { saveReasons, upsertCalls, type CallRow } from '../../../src/calls/calls-store'
import { readTrackRecord, tally } from '../../../src/calls/track-record'
import { preOpenMinuteOf, readPreOpen } from '../../../src/calls/pre-open'
import { marketStatus } from '../../../src/calendar'

const KEEPER = '0x00000000000000000000000000000000000000cc'
const call = (callId: number, o: Partial<CallRow> = {}): CallRow => ({
  callId, author: KEEPER, ticker: 'NVDA', direction: 'up', committedAt: 1, resolveAfter: 2, refRoundId: '1', refPrice: 134, refUpdatedAt: 1,
  gapAtCommit: 0.02, reasonHash: `0x${callId}`, outcome: 'hit', resolvedRoundId: '2', resolvedPrice: 136, resolvedUpdatedAt: 3, resolver: KEEPER,
  commitTx: '0xc', resolveTx: '0xr', ...o,
})

beforeEach(async () => {
  await env.DB.exec('DELETE FROM calls; DELETE FROM call_reasons; DELETE FROM snapshots')
})

describe('readTrackRecord', () => {
  it("counts only Augrin's calls that meet the 1% rule, and joins the reason text", async () => {
    await upsertCalls(env.DB, [
      call(1), call(2, { outcome: 'miss' }), call(3, { outcome: 'flat', ticker: 'TSLA' }), call(4, { outcome: 'void' }), call(5, { outcome: 'pending' }),
      call(6, { gapAtCommit: 0.004 }), // Augrin's, under the threshold: listed, not counted
      call(7, { author: '0x0000000000000000000000000000000000000001' }), // someone else's
    ])
    await saveReasons(env.DB, [{ reasonHash: '0x1', reason: JSON.stringify({ lowConfidence: true }) }, { reasonHash: '0x2', reason: 'not json' }])
    const record = await readTrackRecord(env.DB, KEEPER)
    expect(record.calls.map((c) => c.callId)).toEqual([7, 6, 5, 4, 3, 2, 1])
    expect(record.augrin).toEqual({ hit: 1, miss: 1, flat: 1, void: 1, pending: 1, hitRate: 1 / 3 })
    const byId = new Map(record.calls.map((c) => [c.callId, c]))
    expect(byId.get(1)).toMatchObject({ isAugrin: true, counted: true, lowConfidence: true, reason: JSON.stringify({ lowConfidence: true }) })
    expect(byId.get(2)).toMatchObject({ lowConfidence: null })
    expect(byId.get(6)).toMatchObject({ isAugrin: true, counted: false })
    expect(byId.get(7)).toMatchObject({ isAugrin: false, counted: false, reason: null })
  })

  it('has no hit rate before anything settles, and no Augrin calls without a keeper address', async () => {
    expect(tally([])).toEqual({ hit: 0, miss: 0, flat: 0, void: 0, pending: 0, hitRate: null })
    await upsertCalls(env.DB, [call(1)])
    const record = await readTrackRecord(env.DB, null)
    expect(record.calls[0].isAugrin).toBe(false)
    expect(record.augrin.hitRate).toBeNull()
  })
})

describe('GET /api/calls', () => {
  it('returns the track record', async () => {
    await upsertCalls(env.DB, [call(1)])
    const res = await worker.fetch(new Request('https://augrin.test/api/calls'), env, {} as ExecutionContext)
    const body = await res.json<{ success: boolean; data: { calls: unknown[]; callLog: string } }>()
    expect(res.status).toBe(200)
    expect(body.data.calls).toHaveLength(1)
    expect(body.data.callLog).toMatch(/^0x/)
  })
})

describe('pre-open read', () => {
  const utc = (h: number, mi = 0) => Date.UTC(2026, 10, 30, h, mi) // Mon 30 Nov 2026, EST
  const NINE_ET_S = utc(14) / 1000

  it('is the 9:00 ET gap, available from 9:00 ET through the session', async () => {
    expect(preOpenMinuteOf(marketStatus(utc(13, 59)), utc(13, 59))).toBeNull()
    expect(preOpenMinuteOf(marketStatus(utc(14, 5)), utc(14, 5))).toBe(NINE_ET_S)
    expect(preOpenMinuteOf(marketStatus(utc(18)), utc(18))).toBe(NINE_ET_S)
    expect(preOpenMinuteOf(marketStatus(Date.UTC(2026, 10, 29, 18)), Date.UTC(2026, 10, 29, 18))).toBeNull() // Sunday
  })

  it('reads that minute\'s snapshot and labels it as not a call', async () => {
    await env.DB.prepare('INSERT INTO snapshots (minute_ts, ticker, block_number, block_timestamp, pool_price, cl_price) VALUES (?, ?, 1, 1, 102, 100)').bind(NINE_ET_S, 'NVDA').run()
    const now = utc(14, 10)
    const read = await readPreOpen(env.DB, 'NVDA', marketStatus(now), now)
    expect(read).toMatchObject({ minuteTs: NINE_ET_S, poolPrice: 102, feedPrice: 100, label: 'Pre-open read · includes pre-market trading · not a call' })
    expect(read?.gap).toBeCloseTo(0.02, 10)
    expect(await readPreOpen(env.DB, 'TSLA', marketStatus(now), now)).toBeNull()
  })
})
