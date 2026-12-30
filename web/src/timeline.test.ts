import { expect, test } from 'vitest'
import type { Clip, ClipPage } from './api.ts'
import { addNewer, addOlder, fromPage, refreshLatest, without } from './timeline.ts'

const clip = (id: number, durationMs = 1000): Clip => ({ id, visit: id, camera: 'Cam', startedAt: id * 1000, durationMs, size: 1, width: 1920, height: 1080, version: `${durationMs}`, cursor: `${id}` })
const page = (ids: number[], more: boolean): ClipPage => ({ clips: ids.map((id) => clip(id)), more })
const ids = (timeline: { clips: Clip[] }) => timeline.clips.map(({ id }) => id)

test('a visit goes on without its first clip', () => {
  const whole = fromPage({ clips: [4, 3, 2].map((id) => ({ ...clip(id), visit: 2 })), more: false })
  expect(without(whole, new Set([2])).clips.map(({ id, visit }) => [id, visit])).toEqual([[4, 3], [3, 3]])
  expect(without(whole, new Set([3])).clips.map(({ id, visit }) => [id, visit])).toEqual([[4, 2], [2, 2]])
})

test('pages join on both sides', () => {
  const middle = fromPage(page([6, 5], true), true)
  const wider = addNewer(addOlder(middle, page([4, 3], false)), page([8, 7], false))
  expect(ids(wider)).toEqual([8, 7, 6, 5, 4, 3])
  expect(wider).toMatchObject({ hasOlder: false, hasNewer: false })
})

test('a refresh adds new clips, updates grown ones, drops deleted ones and keeps older ones', () => {
  const current = fromPage(page([6, 5, 4, 3, 2], true))
  const next = refreshLatest(current, { clips: [clip(7), clip(6, 9000), clip(4)], more: true })
  expect(ids(next)).toEqual([7, 6, 4, 3, 2])
  expect(next.clips[1].durationMs).toBe(9000)
  expect(next.hasOlder).toBe(true)
  expect([...next.arrived!]).toEqual([7])
})

test('a refresh starts over rather than leaving a hole', () => {
  expect(refreshLatest(fromPage(page([3, 2, 1], false)), page([9, 8, 7], true))).toEqual({ clips: page([9, 8, 7], true).clips, hasOlder: true, hasNewer: false })
})

test('a refresh that holds every clip replaces the list', () => {
  expect(ids(refreshLatest(fromPage(page([3, 2, 1], false)), page([3], false)))).toEqual([3])
  expect(ids(refreshLatest(fromPage(page([3], false)), page([], false)))).toEqual([])
})

test('deleted clips leave the list, which goes back to the latest ones once it is empty', () => {
  const jumped = fromPage(page([3, 2, 1], true), true)
  expect(ids(without(jumped, new Set([3, 1])))).toEqual([2])
  expect(without(jumped, new Set([3, 1])).hasNewer).toBe(true)
  expect(without(jumped, new Set([1, 2, 3]))).toMatchObject({ clips: [], hasNewer: false })
})
