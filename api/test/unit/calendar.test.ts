import { describe, expect, it } from 'vitest'
import { marketStatus, formatEt, nextCallMs, nextSettleMs } from '../../src/calendar'

const utc = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi)

describe('marketStatus', () => {
  it('a normal weekend: closed since Friday 16:00 ET, opens Monday 9:30 ET (EST)', () => {
    const s = marketStatus(utc(2026, 11, 21, 12))
    expect(s).toEqual({
      open: false,
      phase: 'weekend',
      sessionOpenMs: utc(2026, 11, 20, 14, 30),
      lastCloseMs: utc(2026, 11, 20, 21),
      nextOpenMs: utc(2026, 11, 23, 14, 30),
      nextCloseMs: utc(2026, 11, 23, 21),
      closedHours: 65.5,
      longWeekend: false,
    })
  })

  it('Monday before the open is pre-open', () => {
    const s = marketStatus(utc(2026, 11, 23, 13))
    expect(s).toMatchObject({ open: false, phase: 'pre-open', sessionOpenMs: utc(2026, 11, 20, 14, 30), lastCloseMs: utc(2026, 11, 20, 21), nextOpenMs: utc(2026, 11, 23, 14, 30) })
  })

  it('during the session it is open, with the close time', () => {
    expect(marketStatus(utc(2026, 11, 23, 15))).toEqual({ open: true, phase: 'open', sessionOpenMs: utc(2026, 11, 23, 14, 30), closesAtMs: utc(2026, 11, 23, 21) })
  })

  it('after the close on a weekday is after-close', () => {
    expect(marketStatus(utc(2026, 11, 24, 22))).toMatchObject({ open: false, phase: 'after-close', lastCloseMs: utc(2026, 11, 24, 21), nextOpenMs: utc(2026, 11, 25, 14, 30), closedHours: 17.5 })
  })

  it('Thanksgiving is a holiday; Friday opens normally', () => {
    expect(marketStatus(utc(2026, 11, 26, 15))).toMatchObject({ phase: 'holiday', lastCloseMs: utc(2026, 11, 25, 21), nextOpenMs: utc(2026, 11, 27, 14, 30), longWeekend: false })
  })

  it('the Friday after Thanksgiving closes early at 13:00 ET', () => {
    expect(marketStatus(utc(2026, 11, 27, 17))).toEqual({ open: true, phase: 'open', sessionOpenMs: utc(2026, 11, 27, 14, 30), closesAtMs: utc(2026, 11, 27, 18) })
    expect(marketStatus(utc(2026, 11, 27, 18, 30))).toMatchObject({ open: false, phase: 'after-close', lastCloseMs: utc(2026, 11, 27, 18), nextOpenMs: utc(2026, 11, 30, 14, 30) })
  })

  it('handles the DST change (EDT close on Oct 30, EST open on Nov 2)', () => {
    expect(marketStatus(utc(2026, 10, 31, 12))).toMatchObject({ lastCloseMs: utc(2026, 10, 30, 20), nextOpenMs: utc(2026, 11, 2, 14, 30), closedHours: 66.5 })
  })

  it('flags three-day weekends as long (MLK Day)', () => {
    expect(marketStatus(utc(2027, 1, 16, 12))).toMatchObject({ phase: 'weekend', lastCloseMs: utc(2027, 1, 15, 21), nextOpenMs: utc(2027, 1, 19, 14, 30), longWeekend: true })
  })

  it('Christmas: early close on Dec 24, closed Dec 25, long weekend', () => {
    expect(marketStatus(utc(2026, 12, 26, 12))).toMatchObject({ lastCloseMs: utc(2026, 12, 24, 18), nextOpenMs: utc(2026, 12, 28, 14, 30), longWeekend: true })
  })
})

describe('2027 calendar and its end', () => {
  it('knows the 2027 NYSE holidays (Good Friday, Memorial Day, Juneteenth observed, July 4 observed)', () => {
    for (const [m, d] of [[3, 26], [5, 31], [6, 18], [7, 5], [9, 6], [11, 25], [12, 24]]) {
      expect(marketStatus(utc(2027, m, d, 15)).phase).toBe('holiday')
    }
  })

  it('throws past the last date the calendar covers instead of guessing', () => {
    expect(() => marketStatus(utc(2028, 1, 3, 15))).toThrow(/calendar only covers/)
  })
})

describe('formatEt', () => {
  it('formats a time as weekday + 12-hour clock in ET', () => {
    expect(formatEt(utc(2026, 11, 20, 20, 59))).toBe('Fri 3:59 PM ET')
    expect(formatEt(utc(2026, 10, 30, 19, 5))).toBe('Fri 3:05 PM ET')
  })
})

describe('nextCallMs', () => {
  it('is the coming Sunday 19:30 ET, and stays on it while the commit window is open', () => {
    // Thu Nov 26 2026 14:00 UTC (Thanksgiving) -> Sun Nov 29 19:30 EST = Mon 00:30 UTC
    expect(nextCallMs(utc(2026, 11, 26, 14))).toBe(utc(2026, 11, 30, 0, 30))
    expect(nextCallMs(utc(2026, 11, 30, 0, 40))).toBe(utc(2026, 11, 30, 0, 30))
    expect(nextCallMs(utc(2026, 11, 30, 0, 55))).toBe(utc(2026, 12, 7, 0, 30))
  })
})

describe('nextSettleMs', () => {
  it('is the first open after the next call: Monday 9:30 ET on a normal week', () => {
    // Tue Dec 8 2026 -> call Sun Dec 13 19:30 EST -> settles Mon Dec 14 9:30 EST = 14:30 UTC
    expect(nextSettleMs(utc(2026, 12, 8, 18))).toBe(utc(2026, 12, 14, 14, 30))
  })

  it('moves to Tuesday when the Monday is a holiday', () => {
    // Call Sun Jan 17 2027 19:30 EST; Mon Jan 18 is MLK Day -> Tue Jan 19 9:30 EST = 14:30 UTC
    expect(nextSettleMs(utc(2027, 1, 14, 18))).toBe(utc(2027, 1, 19, 14, 30))
  })
})

describe('next session close', () => {
  it('reports the early close of the next session', () => {
    // Thanksgiving: next session is Fri Nov 27, closing 13:00 ET = 18:00 UTC
    expect(marketStatus(utc(2026, 11, 26, 14))).toMatchObject({ phase: 'holiday', nextOpenMs: utc(2026, 11, 27, 14, 30), nextCloseMs: utc(2026, 11, 27, 18) })
  })
})
