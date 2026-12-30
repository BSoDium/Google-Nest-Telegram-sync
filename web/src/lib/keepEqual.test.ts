import { expect, test } from 'vitest'
import { keepEqual } from './keepEqual'

const answer = () => ({ days: [{ date: 'b', minutes: [1, 2] }, { date: 'a', minutes: [3] }], deletedAt: null as number | null })

test('the same answer again is the one that was there', () => {
  const known = answer()
  expect(keepEqual(known, answer())).toBe(known)
})

test('only what changed is new', () => {
  const known = answer()
  const next = answer()
  next.days[0].minutes.push(4)
  const kept = keepEqual(known, next)
  expect(kept).toEqual({ ...answer(), days: [{ date: 'b', minutes: [1, 2, 4] }, { date: 'a', minutes: [3] }] })
  expect(kept).not.toBe(known)
  expect(kept.days[0]).not.toBe(known.days[0])
  expect(kept.days[1]).toBe(known.days[1])
})

test('what is gone is not kept', () => {
  expect(keepEqual([1, 2], [1])).toEqual([1])
  expect(keepEqual({ a: 1, b: 2 }, { a: 1 })).toEqual({ a: 1 })
  expect(keepEqual({ a: undefined }, { b: undefined })).toEqual({ b: undefined })
  expect(keepEqual(answer(), { ...answer(), deletedAt: 5 }).deletedAt).toBe(5)
  expect(keepEqual({}, [])).toEqual([])
  expect(keepEqual(undefined, answer())).toEqual(answer())
})
