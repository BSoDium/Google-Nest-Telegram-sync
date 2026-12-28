import { expect, test } from 'vitest'
import { createClock, dayLabel, durationLabel } from './time.ts'

test('days and minutes follow the camera, not the viewer', () => {
  const clock = createClock('Europe/Paris')
  const lateEveningUtc = Date.UTC(2026, 11, 24, 23, 30)
  expect(clock.dayOf(lateEveningUtc)).toBe('2026-12-25')
  expect(clock.minuteOfDay(lateEveningUtc)).toBe(30)
})

test('day labels', () => {
  expect(dayLabel('2026-12-28', '2026-12-28')).toBe('Today')
  expect(dayLabel('2026-12-31', '2027-01-01')).toBe('Yesterday')
  expect(dayLabel('2025-12-01', '2026-12-28')).toContain('2025')
  expect(dayLabel('2026-12-01', '2026-12-28')).not.toContain('2026')
})

test('durations', () => {
  expect([0, 8055, 59_600, 60_000].map(durationLabel)).toEqual(['0:01', '0:08', '1:00', '1:00'])
})
