import { expect, test } from 'vitest'
import { offAround, watchLabel } from './watch.ts'

const hall = { name: 'Hall', days: { '2026-03-01': [[0, 480, false], [480, 1050, true], [1050, 1440, false]] as [number, number, boolean][] } }
const garden = { name: 'Garden', days: { '2026-03-01': [[0, 300, true], [300, 1440, false]] as [number, number, boolean][] } }

test('a time is off when no camera was on', () => {
  expect(offAround([hall], '2026-03-01', 100)).toEqual([0, 480])
  expect(offAround([hall], '2026-03-01', 600)).toBeUndefined()
  expect(offAround([hall, garden], '2026-03-01', 100)).toBeUndefined()
  expect(offAround([hall, garden], '2026-03-01', 400)).toEqual([300, 480])
})

test('a time that nobody checked is not called off', () => {
  expect(offAround([hall], '2026-02-28', 100)).toBeUndefined()
  expect(offAround([], '2026-03-01', 100)).toBeUndefined()
})

test('says how long the camera was on, once enough of the day is known', () => {
  expect(watchLabel([hall], '2026-03-01', 1440)).toBe('camera on for 9 h 30 min')
  expect(watchLabel([{ name: 'Hall', days: { '2026-03-01': [[1200, 1440, true]] } }], '2026-03-01', 1440)).toBeUndefined()
  expect(watchLabel([{ name: 'Hall', days: { '2026-03-01': [[0, 1440, false]] } }], '2026-03-01', 1440)).toBe('camera off')
  expect(watchLabel([hall, garden], '2026-03-01', 1440)).toBeUndefined()
})
