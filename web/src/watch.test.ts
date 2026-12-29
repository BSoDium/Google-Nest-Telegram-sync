import { expect, test } from 'vitest'
import type { WatchSpell } from './api.ts'
import { blindAround, watchLabel } from './watch.ts'

const hall = { name: 'Hall', days: { '2026-03-01': [[0, 480, 'off'], [480, 1050, 'on'], [1050, 1440, 'off']] as WatchSpell[] } }
const garden = { name: 'Garden', days: { '2026-03-01': [[0, 300, 'on'], [300, 1440, 'off']] as WatchSpell[] } }

test('a time is off when no camera was on', () => {
  expect(blindAround([hall], '2026-03-01', 100)).toEqual({ first: 0, last: 480, offline: false })
  expect(blindAround([hall], '2026-03-01', 600)).toBeUndefined()
  expect(blindAround([hall, garden], '2026-03-01', 100)).toBeUndefined()
  expect(blindAround([hall, garden], '2026-03-01', 400)).toEqual({ first: 300, last: 480, offline: false })
})

test('a time that nobody checked is not called off', () => {
  expect(blindAround([hall], '2026-02-28', 100)).toBeUndefined()
  expect(blindAround([], '2026-03-01', 100)).toBeUndefined()
})

test('says how long the camera was on, once enough of the day is known', () => {
  expect(watchLabel([hall], '2026-03-01', 1440)).toBe('camera on for 9 h 30 min')
  expect(watchLabel([{ name: 'Hall', days: { '2026-03-01': [[1200, 1440, 'on']] } }], '2026-03-01', 1440)).toBeUndefined()
  expect(watchLabel([{ name: 'Hall', days: { '2026-03-01': [[0, 1440, 'off']] } }], '2026-03-01', 1440)).toBe('camera off')
  expect(watchLabel([hall, garden], '2026-03-01', 1440)).toBeUndefined()
})
