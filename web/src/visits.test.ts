import { expect, test } from 'vitest'
import type { Clip } from './api.ts'
import { groupVisits, partAt, visitsWithout } from './visits.ts'

const clip = (id: number, visit: number, seconds: number, length = 60): Clip => ({ id, visit, camera: 'Cam', startedAt: seconds * 1000, durationMs: length * 1000, size: 1, width: null, height: null, version: '1', cursor: '' })

test('clips of a visit become one entry, newest first', () => {
  const visits = groupVisits([clip(4, 4, 900), clip(3, 1, 130, 30), clip(2, 1, 60), clip(1, 1, 0)])
  expect(visits.map(({ id, parts, durationMs, startedAt, endedAt }) => [id, parts.length, durationMs, startedAt, endedAt])).toEqual([[4, 1, 60e3, 900e3, 960e3], [1, 3, 150e3, 0, 160e3]])
})

test('what two clips both show plays once', () => {
  const [visit] = groupVisits([clip(2, 1, 60), clip(1, 1, 0, 64)])
  expect(visit.parts.map(({ from, length }) => [from, length])).toEqual([[0, 60e3], [60e3, 60e3]])
})

test('finds the clip at a position', () => {
  const [visit] = groupVisits([clip(3, 1, 130, 30), clip(2, 1, 60), clip(1, 1, 0, 64)])
  const at = (position: number) => { const { part, position: inside } = partAt(visit, position); return [part.clip.id, inside] }
  expect([at(-5), at(59e3), at(60e3), at(125e3), at(1e9)]).toEqual([[1, 0], [1, 59e3], [2, 0], [3, 5e3], [3, 30e3]])
})

test('a visit whose start is not loaded keeps its id', () => {
  expect(groupVisits([clip(3, 1, 130)])[0].id).toBe(1)
})

test('a visit goes on without its first clip', () => {
  const visits = groupVisits([clip(3, 3, 500), clip(2, 1, 60), clip(1, 1, 0)])
  const left = (...ids: number[]) => visitsWithout(visits, new Set(ids)).map(({ id, parts }) => [id, parts.length])
  expect(left(1)).toEqual([[3, 1], [2, 1]])
  expect(left(2, 3)).toEqual([[1, 1]])
})
