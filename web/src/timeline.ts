import { keepEqual } from '@/lib/keepEqual'
import type { Clip, ClipPage } from './api.ts'

/** A run of consecutive clips, newest first, and whether there are more on either side. */
export interface Timeline {
  clips: Clip[]
  hasOlder: boolean
  hasNewer: boolean
  /** The clips that the last refresh added at the top. */
  arrived?: ReadonlySet<number>
}

export const fromPage = (page: ClipPage, hasNewer = false): Timeline => ({
  clips: page.clips,
  hasOlder: page.more,
  hasNewer,
})

/** Without the clips that were just deleted. With none left, the list goes back to the latest ones. */
export function without(timeline: Timeline, ids: ReadonlySet<number>): Timeline {
  const left = timeline.clips.filter((clip) => !ids.has(clip.id))
  // A visit goes by its first clip, which may have been one of them. The list is newest first, so the last one to be set is the first clip.
  const first = new Map(left.map((clip) => [clip.visit, clip.id]))
  const clips = left.map((clip) => (ids.has(clip.visit) ? { ...clip, visit: first.get(clip.visit)! } : clip))
  return { ...timeline, clips, hasNewer: clips.length > 0 && timeline.hasNewer }
}

export function addOlder(timeline: Timeline, page: ClipPage): Timeline {
  return { ...timeline, clips: [...timeline.clips, ...page.clips], hasOlder: page.more }
}

export function addNewer(timeline: Timeline, page: ClipPage): Timeline {
  return { ...timeline, clips: [...page.clips, ...timeline.clips], hasNewer: page.more }
}

/**
 * Brings in the latest page: new clips, longer versions of known ones, and
 * deletions. Starts over when so much is new that clips in between are missing.
 */
export function refreshLatest(timeline: Timeline, page: ClipPage): Timeline {
  const oldest = page.clips.at(-1)
  if (!oldest || !page.more) return fromPage(page)
  const known = new Map(timeline.clips.map((clip) => [clip.id, clip]))
  if (!page.clips.some((clip) => known.has(clip.id))) return fromPage(page)
  const older = timeline.clips.filter(
    (clip) => clip.startedAt < oldest.startedAt || (clip.startedAt === oldest.startedAt && clip.id < oldest.id),
  )
  const newest = timeline.clips[0]
  const arrived = new Set(page.clips.filter((clip) => !known.has(clip.id) && clip.startedAt >= newest.startedAt).map((clip) => clip.id))
  return { ...timeline, clips: [...page.clips.map((clip) => keepEqual(known.get(clip.id), clip)), ...older], arrived: arrived.size ? arrived : undefined, hasOlder: older.length > 0 ? timeline.hasOlder : page.more }
}
