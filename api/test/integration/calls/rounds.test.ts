import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TICKERS } from '@augrin/chain'
import { firstRoundsAtOrAfter } from '../../../src/calls/rounds'
import { feedOf, fetchFor, newChain, round, PHASE, type ChainState, type FeedRound } from './fake-chain'

let chain: ChainState
const NVDA = TICKERS.find((t) => t.ticker === 'NVDA')!.feed
const TSLA = TICKERS.find((t) => t.ticker === 'TSLA')!.feed
const OPEN = 1_796_051_400

/** Rounds 100..last, one a minute, with `updatedAt` crossing `OPEN` at round `cross`. */
function rounds(last: number, cross: number): Map<number, FeedRound> {
  return new Map(Array.from({ length: last - 99 }, (_, i) => {
    const n = 100 + i
    return [n, { answer: 13_400_000_000n + BigInt(n), updatedAt: OPEN + (n - cross) * 60 }]
  }))
}

beforeEach(() => {
  chain = newChain()
  vi.spyOn(globalThis, 'fetch').mockImplementation(fetchFor(chain))
})
afterEach(() => vi.restoreAllMocks())

const find = (queries: Parameters<typeof firstRoundsAtOrAfter>[1]) => firstRoundsAtOrAfter(['https://rpc.test'], queries)

describe('firstRoundsAtOrAfter', () => {
  it('finds the first round at or after resolveAfter for several calls at once', async () => {
    chain.feeds.set(feedOf('NVDA'), rounds(900, 640))
    chain.feeds.set(feedOf('TSLA'), rounds(130, 101))
    const out = await find([
      { key: 1, feed: NVDA, after: OPEN, refRoundId: round(100) },
      { key: 2, feed: TSLA, after: OPEN, refRoundId: round(100) },
      { key: 3, feed: NVDA, after: OPEN + 30, refRoundId: round(100) },
    ])
    expect(out.get(1)).toBe(round(640))
    expect(out.get(2)).toBe(round(101))
    expect(out.get(3)).toBe(round(641))
    // Binary search: a handful of multicalls, not one per round.
    expect(chain.methods.length).toBeLessThan(15)
  })

  it('gives null while the feed has not updated since resolveAfter, or after a phase change', async () => {
    chain.feeds.set(feedOf('NVDA'), rounds(120, 500))
    const notYet = await find([{ key: 1, feed: NVDA, after: OPEN, refRoundId: round(100) }])
    expect(notYet.get(1)).toBeNull()
    expect(PHASE).toBe(2n << 64n)
  })

  it('after a phase change, searches the new phase from round 2 when round 1 is before the open', async () => {
    const feed = new Map([[1, { answer: 1n, updatedAt: OPEN - 3600 }], ...rounds(900, 640)])
    chain.feeds.set(feedOf('NVDA'), feed)
    const moved = await find([{ key: 1, feed: NVDA, after: OPEN, refRoundId: (1n << 64n) + 100n }])
    expect(moved.get(1)).toBe(round(640))
    chain.feeds.set(feedOf('NVDA'), new Map([[1, { answer: 1n, updatedAt: OPEN + 5 }], ...rounds(900, 50)]))
    const tooLate = await find([{ key: 1, feed: NVDA, after: OPEN, refRoundId: (1n << 64n) + 100n }])
    expect(tooLate.get(1)).toBeNull()
  })

  it('returns nothing for no queries and fails when a feed read fails', async () => {
    expect((await find([])).size).toBe(0)
    await expect(find([{ key: 1, feed: NVDA, after: OPEN, refRoundId: round(100) }])).rejects.toThrow('latestRoundData failed')
  })
})
