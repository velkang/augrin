import { describe, expect, it } from 'vitest'
import { readEligibility, writeEligibility } from '../src/lib/eligibility'

function memory() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  }
}

describe('eligibility', () => {
  it('is null until chosen, then remembered, and can be cleared', () => {
    const store = memory()
    expect(readEligibility(store)).toBeNull()
    writeEligibility('outside-us', store)
    expect(readEligibility(store)).toBe('outside-us')
    writeEligibility('us-person', store)
    expect(readEligibility(store)).toBe('us-person')
    writeEligibility(null, store)
    expect(readEligibility(store)).toBeNull()
  })

  it('ignores unknown values and blocked storage', () => {
    expect(readEligibility({ getItem: () => 'maybe' })).toBeNull()
    expect(readEligibility({ getItem: () => { throw new Error('blocked') } })).toBeNull()
    expect(() => writeEligibility('outside-us', { setItem: () => { throw new Error('blocked') }, removeItem: () => undefined })).not.toThrow()
    expect(readEligibility(null)).toBeNull()
  })
})
