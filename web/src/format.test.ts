import { expect, test } from 'vitest'
import { agoLabel, clipCount, initials, keepLabel, sizeLabel } from './format.ts'

test('sizes', () => {
  expect([0, 900, 27 * 1024 ** 2, 5 * 1024 ** 3, 26 * 1024 ** 3].map(sizeLabel)).toEqual(['0 B', '900 B', '27 MB', '5.0 GB', '26 GB'])
})

test('ages', () => {
  expect([0, 60_000, 3 * 3_600_000, 86_400_000].map(agoLabel)).toEqual(['Just now', '1 minute ago', '3 hours ago', '1 day ago'])
})

test('how long clips are kept, also for a value that is not offered', () => {
  expect([null, 7, 1, 93].map(keepLabel)).toEqual(['Forever', '1 week', '1 day', '93 days'])
})

test('counts and initials', () => {
  expect([1, 2].map(clipCount)).toEqual(['1 clip', '2 clips'])
  expect(['Ada Lovelace', 'ada@github'].map(initials)).toEqual(['AL', 'AD'])
})
