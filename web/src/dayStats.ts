import type { Day } from './api.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const COMPARED_DAYS = 28
/** With fewer days than this there is no "usual" yet. */
const ENOUGH_DAYS = 7

const shift = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10)

/** Every day from `until` back to the first one with clips, including those without any, newest first. */
export function withEmptyDays(days: Day[], until: string): Day[] {
  const first = days.at(-1)?.date
  if (!first) return []
  const known = new Map(days.map((day) => [day.date, day]))
  const all: Day[] = []
  for (let date = until > days[0].date ? until : days[0].date; date >= first; date = shift(date, -1)) {
    all.push(known.get(date) ?? { date, minutes: [], visits: [] })
  }
  return all
}

/** How many clips the four weeks before `date` usually had by that minute of the day. `days` has no gaps. */
export function usualCount(days: Day[], date: string, byMinute = Infinity): number | undefined {
  const first = shift(date, -COMPARED_DAYS)
  const counts = days
    .filter((day) => day.date < date && day.date >= first)
    .map((day) => day.visits.filter((minute) => minute <= byMinute).length)
    .sort((a, b) => a - b)
  if (counts.length < ENOUGH_DAYS) return undefined
  const middle = counts.length >> 1
  return Math.round(counts.length % 2 ? counts[middle] : (counts[middle - 1] + counts[middle]) / 2)
}

/** The one of `minutes` that is closest to `target`, unless it is further away than `within`. */
export function nearestMinute(minutes: number[], target: number, within = Infinity): number | undefined {
  let nearest: number | undefined
  for (const minute of minutes) {
    const distance = Math.abs(minute - target)
    if (distance <= within && (nearest === undefined || distance < Math.abs(nearest - target))) nearest = minute
  }
  return nearest
}

export function gapLabel(ms: number): string {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 1) return 'Under a minute'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours >= 48) return `${Math.floor(hours / 24)} days`
  return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`
}
