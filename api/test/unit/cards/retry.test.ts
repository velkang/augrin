import { describe, expect, it } from 'vitest'
import { withRetry } from '../../../src/cards/retry'

const noSleep = async () => undefined

describe('withRetry', () => {
  it('returns the first success', async () => {
    let n = 0
    const waits: number[] = []
    const result = await withRetry(async () => {
      n += 1
      if (n < 3) throw new Error('busy')
      return 'ok'
    }, [10, 20, 30], async (ms) => void waits.push(ms))
    expect(result).toBe('ok')
    expect(waits).toEqual([10, 20])
  })

  it('throws the last error once the waits run out', async () => {
    let n = 0
    await expect(withRetry(async () => { n += 1; throw new Error(`fail ${n}`) }, [1, 1], noSleep)).rejects.toThrow('fail 3')
    expect(n).toBe(3)
  })

  it('does not retry when told an error is final', async () => {
    let n = 0
    const final = (e: unknown) => e instanceof Error && e.message === 'bad card'
    await expect(withRetry(async () => { n += 1; throw new Error('bad card') }, [1, 1], noSleep, final)).rejects.toThrow('bad card')
    expect(n).toBe(1)
  })
})
