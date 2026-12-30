import { describe, expect, it } from 'vitest'
import type { Day } from './api.ts'
import { scrollRange } from './scrollRange.ts'

const day = (date: string, count: number): Day => ({ date, minutes: [], visits: Array.from({ length: count }, (_, i) => i) })
const DAYS = [day('2026-12-30', 10), day('2026-12-29', 0), day('2026-12-28', 10), day('2026-12-27', 10)]

describe('scrollRange', () => {
  it('is the list itself once everything is loaded', () => {
    const range = scrollRange(DAYS, { days: [{ date: '2026-12-30', count: 10 }, { date: '2026-12-28', count: 10 }, { date: '2026-12-27', count: 10 }], hasNewer: false, hasOlder: false, height: 3000 })
    expect(range.before).toBe(0)
    expect(range.total).toBe(3000)
  })

  it('takes the days that are missing to be like those that are there', () => {
    const range = scrollRange(DAYS, { days: [{ date: '2026-12-28', count: 10 }], hasNewer: true, hasOlder: true, height: 1144 })
    expect(range.before).toBe(1144)
    expect(range.total).toBe(3 * 1144)
    expect(range.dayAt(10)).toBe('2026-12-30')
    expect(range.dayAt(1500)).toBeUndefined()
    expect(range.dayAt(2500)).toBe('2026-12-27')
    expect(range.dayAt(1e6)).toBe('2026-12-27')
  })

  it('counts the rest of a day that is only partly there', () => {
    const range = scrollRange(DAYS, { days: [{ date: '2026-12-30', count: 5 }], hasNewer: false, hasOlder: true, height: 644 })
    expect(range.total).toBe(644 + 500 + 2 * 1144)
    expect(range.dayAt(700)).toBe('2026-12-30')
    expect(range.dayAt(1200)).toBe('2026-12-28')
  })

  it('has no estimate without clips', () => {
    expect(scrollRange(DAYS, { days: [], hasNewer: false, hasOlder: false, height: 500 }).total).toBe(500)
  })
})
