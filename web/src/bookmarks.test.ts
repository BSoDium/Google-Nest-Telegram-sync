import { expect, test } from 'vitest'
import type { Clip } from './api.ts'
import { withBookmark } from './useBookmarks.ts'
import { markNear } from './useMarkAtPlayhead.ts'

const clip = (id: number) => ({ id, startedAt: id * 1000 }) as Clip

test('bookmarks stay in order, and a clip without any is left out', () => {
  let clips = withBookmark([], clip(1), 4000, true)
  clips = withBookmark(clips, clip(2), 0, true)
  clips = withBookmark(clips, clip(1), 1500, true)
  clips = withBookmark(clips, clip(1), 1500, true)
  expect(clips.map(({ id, bookmarks }) => [id, bookmarks])).toEqual([[2, [0]], [1, [1500, 4000]]])
  expect(withBookmark(clips, clip(2), 0, false).map(({ id }) => id)).toEqual([1])
})

test('a name stays with its bookmark until it is changed or the bookmark goes', () => {
  const named = withBookmark(withBookmark([], clip(1), 1500, true, 'Cat'), clip(1), 4000, true, 'Dog')
  expect(withBookmark(named, clip(1), 1500, true)[0].labels).toEqual({ 1500: 'Cat', 4000: 'Dog' })
  expect(withBookmark(named, clip(1), 1500, true, '')[0].labels).toEqual({ 4000: 'Dog' })
  expect(withBookmark(named, clip(1), 1500, false)[0].labels).toEqual({ 4000: 'Dog' })
})

test('the playhead is at the closest mark within a second', () => {
  expect(markNear([1000, 2500], 1900)).toBe(2500)
  expect(markNear([1000, 2500], 4000)).toBeUndefined()
})
