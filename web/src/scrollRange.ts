import type { Day } from './api.ts'

/** What a day takes up besides its clips: its name and timeline. */
const HEADER_PX = 144

/** The part of all clips that is in the list. */
export interface Loaded {
  /** Newest first, with how many visits of each are there. */
  days: { date: string; count: number }[]
  hasNewer: boolean
  hasOlder: boolean
  /** Of the list. */
  height: number
}

/** A place for each day, whether its clips have been loaded or not. */
export interface ScrollRange {
  /** Height of everything newer than the list, by estimate. */
  before: number
  /** The same for the list and all that is around it. */
  total: number
  /** Which day is there, if it is not in the list. */
  dayAt: (at: number) => string | undefined
}

/** How far the clips would go if all of them were loaded. Clips that are not are taken to be as high as those in the list, so the ends are always exact. */
export function scrollRange(days: Day[], { days: listed, hasNewer, hasOlder, height }: Loaded): ScrollRange {
  const first = listed[0]
  const last = listed.at(-1)
  if (!first || !last) return { before: 0, total: height, dayAt: () => undefined }
  const count = listed.reduce((sum, day) => sum + day.count, 0)
  const each = Math.max(0, height - listed.length * HEADER_PX) / count
  const known = days.filter(({ visits }) => visits.length)
  /** A day that is only partly in the list already has its header there. */
  const estimate = (part: Day[], cut: { date: string; count: number }) =>
    part.map(({ date, visits }) => ({ date, height: date === cut.date ? Math.max(0, visits.length - cut.count) * each : HEADER_PX + visits.length * each }))
  const newer = hasNewer ? estimate(known.filter(({ date }) => date >= first.date), first) : []
  const older = hasOlder ? estimate(known.filter(({ date }) => date <= last.date), last) : []
  const heightOf = (part: { height: number }[]) => part.reduce((sum, day) => sum + day.height, 0)
  const before = heightOf(newer)

  const within = (part: { date: string; height: number }[], at: number) => {
    let end = 0
    return part.find((day) => (end += day.height) > at)?.date ?? part.at(-1)?.date
  }
  return {
    before,
    total: before + height + heightOf(older),
    dayAt: (at) => (at < before ? within(newer, at) : at > before + height ? within(older, at - before - height) : undefined),
  }
}
