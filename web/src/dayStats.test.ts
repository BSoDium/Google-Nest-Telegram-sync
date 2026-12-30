import { expect, test } from 'vitest'
import { gapLabel, nearestMinute, usualCount, withEmptyDays } from './dayStats.ts'

const week = Array.from({ length: 9 }, (_, i) => ({ date: `2026-03-0${9 - i}`, minutes: [600, 601, 1200], visits: [600, 1200].slice(0, i % 2 ? 2 : 1) }))

test('days without clips are filled in, up to today', () => {
  const days = withEmptyDays([{ date: '2026-03-02', minutes: [5], visits: [5] }, { date: '2026-02-27', minutes: [9], visits: [9] }], '2026-03-03')
  expect(days.map((day) => day.date)).toEqual(['2026-03-03', '2026-03-02', '2026-03-01', '2026-02-28', '2026-02-27'])
  expect(days[2].minutes).toEqual([])
  expect(withEmptyDays([], '2026-03-03')).toEqual([])
})

test('the usual count leaves out the day itself, and later hours when asked', () => {
  expect(usualCount(week, '2026-03-09')).toBe(2)
  expect(usualCount(week, '2026-03-09', 700)).toBe(1)
  expect(usualCount(week, '2026-03-05')).toBeUndefined()
})

test('finds the closest clip', () => {
  expect(nearestMinute([10, 50, 90], 60)).toBe(50)
  expect(nearestMinute([10, 90], 50, 20)).toBeUndefined()
  expect(nearestMinute([], 50)).toBeUndefined()
})

test('gaps between clips', () => {
  expect([20e3, 14 * 60e3, 120 * 60e3, 135 * 60e3, 72 * 3600e3].map(gapLabel)).toEqual(['Under a minute', '14 min', '2 h', '2 h 15 min', '3 days'])
})
