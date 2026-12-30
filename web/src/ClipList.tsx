import { PackageOpen } from 'lucide-react'
import { memo, useEffect, useMemo, useRef, type CSSProperties, type MouseEvent } from 'react'
import type { CameraWatch, Clip, Day, Overview } from './api.ts'
import { ClipRow } from './ClipRow.tsx'
import { ClipTile } from './ClipTile.tsx'
import { withEmptyDays } from './dayStats.ts'
import { DayStrip } from './DayStrip.tsx'
import { DayTimeline } from './DayTimeline.tsx'
import { clipCount } from './format.ts'
import { dayLabel, type Clock } from './time.ts'
import type { Timeline } from './timeline.ts'
import type { Visit } from './visits.ts'
import { watchLabel } from './watch.ts'

/** About as far as one flick of a finger goes. */
const LOAD_AHEAD = '5000px'

interface Props {
  timeline: Timeline
  /** Its clips, by visit. */
  visits: Visit[]
  overview: Overview
  clock: Clock
  selected: Clip | undefined
  /** Live view is open instead of a clip. */
  live?: boolean
  failed: boolean
  unseen: ReadonlySet<number>
  /** The clips with a bookmark. */
  bookmarked: ReadonlySet<number>
  /** The selected visits, while clips are being selected. */
  picked: ReadonlyMap<number, Visit> | undefined
  onPress: (visit: Visit, event: MouseEvent) => void
  onHold: (visit: Visit) => void
  onOlder: () => Promise<unknown>
  onNewer: () => Promise<unknown>
  onNewest: () => void
  /** On a large screen: pictures side by side, under a timeline of the day that plays what is clicked. */
  onPick?: (day: string, minute: number) => void
}

export function ClipList({ timeline, visits, overview, clock, selected: chosen, live = false, failed, unseen, bookmarked, picked, onPress, onHold, onOlder, onNewer, onNewest, onPick }: Props) {
  const selected = live ? undefined : chosen
  const { clips, hasOlder, hasNewer } = timeline
  const end = useRef<HTMLDivElement>(null)
  const today = clock.dayOf(Date.now())
  const now = clock.minuteOfDay(Date.now())
  const selectedDay = selected && clock.dayOf(selected.startedAt)
  const showCamera = useMemo(() => new Set(clips.map((clip) => clip.camera)).size > 1, [clips])
  const allDays = useMemo(() => withEmptyDays(overview.days, today), [overview.days, today])
  const days = useMemo(() => {
    const groups = new Map<string, Visit[]>()
    for (const visit of visits) {
      const day = clock.dayOf(visit.startedAt)
      const group = groups.get(day)
      if (group) group.push(visit)
      else groups.set(day, [visit])
    }
    return [...groups]
  }, [visits, clock])

  // Observed again after each page: an end that stays in view would not report itself twice.
  useEffect(() => {
    if (!hasOlder || failed || !end.current) return
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && void onOlder(), {
      root: end.current.closest('[data-scroller]'),
      rootMargin: LOAD_AHEAD,
    })
    observer.observe(end.current)
    return () => observer.disconnect()
  }, [clips, hasOlder, failed, onOlder])

  return (
    <>
      {hasNewer && (
        <div className="mx-4 my-2 flex gap-2 *:rounded-lg *:bg-surface *:px-4 *:py-2 *:text-sm *:font-medium">
          <button type="button" onClick={() => void onNewer()} className="press">Show newer clips</button>
          <button type="button" onClick={onNewest} className="press">Go to the newest</button>
        </div>
      )}
      {days.map(([date, dayVisits], index) => (
        <DaySection
          key={date}
          date={date}
          today={today}
          now={date === today ? now : undefined}
          visits={dayVisits}
          days={allDays}
          cameras={overview.cameras}
          clock={clock}
          showCamera={showCamera}
          selected={selectedDay === date ? selected : undefined}
          live={live && date === today}
          explained={index === 0}
          newlyArrived={timeline.arrived}
          unseen={unseen}
          bookmarked={bookmarked}
          picked={picked}
          onPress={onPress}
          onHold={onHold}
          onPick={onPick}
        />
      ))}
      <div ref={end} className="px-4 py-6 text-center text-sm text-muted">
        {!hasOlder ? (
          <p className="flex items-center justify-center gap-1.5 text-xs text-foreground/45">
            <PackageOpen aria-hidden className="size-3.5" />
            No older clips
          </p>
        ) : failed ? (
          <button type="button" onClick={() => void onOlder()} className="font-medium text-foreground underline underline-offset-4">
            Could not load older clips. Try again
          </button>
        ) : 'Loading older clips…'}
      </div>
    </>
  )
}

interface DayProps extends Pick<Props, 'visits' | 'clock' | 'selected' | 'unseen' | 'bookmarked' | 'picked' | 'onPress' | 'onHold' | 'onPick'> {
  date: string
  today: string
  /** The minute of the day it is, if this day is today. */
  now: number | undefined
  /** All days without gaps, newest first. */
  days: Day[]
  cameras: CameraWatch[]
  showCamera: boolean
  /** Live view is open, and this day is today. */
  live: boolean
  /** Says what the marks of its timeline mean. */
  explained: boolean
  /** The clips that the last refresh added. */
  newlyArrived: ReadonlySet<number> | undefined
}

/** The list of a day is made anew with each page and refresh, but mostly of the same visits. */
const isSameDay = (before: DayProps, after: DayProps) =>
  (Object.keys(after) as (keyof DayProps)[]).every((name) => name === 'visits' || Object.is(before[name], after[name])) &&
  before.visits.length === after.visits.length && before.visits.every((visit, index) => visit === after.visits[index])

const DaySection = memo(function DaySection({ date, today, now, visits, days, cameras, clock, showCamera, selected, live, explained, newlyArrived, unseen, bookmarked, picked, onPress, onHold, onPick }: DayProps) {
  const Item = onPick ? ClipTile : ClipRow
  const active = selected && clock.minuteOfDay(selected.startedAt)
  const { minutes, visits: starts } = days.find((day) => day.date === date) ?? { minutes: [], visits: [] }
  const watched = watchLabel(cameras, date, now ?? 24 * 60)
  return (
    <section aria-label={dayLabel(date, today)} className="day" style={{ '--clips': visits.length } as CSSProperties}>
      {onPick ? (
        // Above the clips while it shows a picture below itself.
        <header className="sticky top-0 z-10 bg-background px-4 pt-3 pb-2">
          <DayTimeline date={date} today={today} now={now} days={days} visits={visits} bookmarked={bookmarked} cameras={cameras} clock={clock} activeMinute={live ? now : active} live={live} explained={explained} onPick={onPick} />
        </header>
      ) : (
        <header className="sticky top-0 z-10 bg-background px-4 pt-3 pb-2">
          <div className="mb-1.5 flex items-baseline justify-between gap-4">
            <h2 className="font-semibold">{dayLabel(date, today)}</h2>
            <p className="text-sm text-muted tabular-nums">{clipCount(starts.length)}{watched && `, ${watched}`}</p>
          </div>
          <DayStrip date={date} minutes={minutes} cameras={cameras} activeMinute={active} />
        </header>
      )}
      <ul className={onPick ? 'clip-tiles px-2 pb-5' : undefined}>
        {visits.map((visit) => {
          const has = (ids: { has: (id: number) => boolean }) => visit.parts.some(({ clip }) => ids.has(clip.id))
          return (
            <Item
              key={visit.id}
              visit={visit}
              clock={clock}
              showCamera={showCamera}
              selected={visit.parts.some(({ clip }) => clip.id === selected?.id)}
              arrived={newlyArrived !== undefined && visit.parts.every(({ clip }) => newlyArrived.has(clip.id))}
              unseen={has(unseen)}
              bookmarked={has(bookmarked)}
              picked={picked?.has(visit.id)}
              onPress={onPress}
              onHold={onHold}
            />
          )
        })}
      </ul>
    </section>
  )
}, isSameDay)
