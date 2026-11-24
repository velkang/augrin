import { describe, expect, it } from 'vitest'
import { explainTrigger } from '../../src/explain-trigger'

const closed = { open: false } as const
const open = { open: true } as const

describe('explainTrigger', () => {
  it('fires on a gap of 1.5% or more while the market is closed', () => {
    expect(explainTrigger({ market: closed, status: 'ok', gap: 0.015, move1h: 0 })).toBe('gap')
    expect(explainTrigger({ market: closed, status: 'ok', gap: -0.02, move1h: null })).toBe('gap')
    expect(explainTrigger({ market: closed, status: 'ok', gap: 0.0149, move1h: 0 })).toBeNull()
  })

  it('fires on a 1% move within an hour while closed', () => {
    expect(explainTrigger({ market: closed, status: 'ok', gap: 0.002, move1h: -0.01 })).toBe('move')
    expect(explainTrigger({ market: closed, status: 'ok', gap: 0.002, move1h: 0.0099 })).toBeNull()
  })

  it('never fires while the market is open, paused or without data', () => {
    expect(explainTrigger({ market: open, status: 'ok', gap: 0.05, move1h: 0.05 })).toBeNull()
    expect(explainTrigger({ market: closed, status: 'paused', gap: null, move1h: 0.05 })).toBeNull()
    expect(explainTrigger({ market: closed, status: 'no-data', gap: null, move1h: null })).toBeNull()
  })
})
