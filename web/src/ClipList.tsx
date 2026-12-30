import { useEffect, useMemo, useRef, type MouseEvent } from 'react'
import type { Clip, Overview } from './api.ts'
import { ClipRow } from './ClipRow.tsx'
import { ClipTile } from './ClipTile.tsx'
import { withEmptyDays } from './dayStats.ts'
import { DayStrip } from './DayStrip.tsx'
import { DayTimeline } from './DayTimeline.tsx'
import { dayLabel, type Clock } from './time.ts'
import type { Timeline } from './timeline.ts'
import { watchLabel } from './watch.ts'

const LOAD_AHEAD = '1200px'

interface Props {
  timeline: Timeline
  overview: Overview
  clock: Clock
  selected: Clip | undefined
  /** Live view is open instead of a clip. */
  live?: boolean
  failed: boolean
  unseen: ReadonlySet<number>
  /** The clips with a bookmark. */
  bookmarked: ReadonlySet<number>
  /** The selected clips, while clips are being selected. */
  picked: ReadonlyMap<number, Clip> | undefined
  onPress: (clip: Clip, event: MouseEvent) => void
  onHold: (clip: Clip) => void
  onOlder: () => Promise<unknown>
  onNewer: () => Promise<unknown>
  onNewest: () => void
  /** On a large screen: pictures side by side, under a timeline of the day that plays what is clicked. */
  onPick?: (day: string, minute: number) => void
}

export function ClipList({ timeline, overview, clock, selected: chosen, live = false, failed, unseen, bookmarked, picked, onPress, onHold, onOlder, onNewer, onNewest, onPick }: Props) {
  const selected = live ? undefined : chosen
  const { clips, hasOlder, hasNewer } = timeline
  const Item = onPick ? ClipTile : ClipRow
  const end = useRef<HTMLDivElement>(null)
  const today = clock.dayOf(Date.now())
  const showCamera = useMemo(() => new Set(clips.map((clip) => clip.camera)).size > 1, [clips])
  const allDays = useMemo(() => withEmptyDays(overview.days, today), [overview, today])
  const days = useMemo(() => {
    const groups = new Map<string, Clip[]>()
    for (const clip of clips) {
      const day = clock.dayOf(clip.startedAt)
      groups.set(day, [...(groups.get(day) ?? []), clip])
    }
    return [...groups]
  }, [clips, clock])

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
      {days.map(([date, dayClips], index) => {
        const minutes = overview.days.find((day) => day.date === date)?.minutes ?? []
        const watched = watchLabel(overview.cameras, date, date === today ? clock.minuteOfDay(Date.now()) : 24 * 60)
        const active = selected && clock.dayOf(selected.startedAt) === date ? clock.minuteOfDay(selected.startedAt) : undefined
        return (
          <section key={date} aria-label={dayLabel(date, today)}>
            {onPick ? (
              // Above the next one while it shows a picture below itself.
              <header className="sticky top-0 z-10 bg-background px-4 pt-3 pb-2 hover:z-20">
                <DayTimeline date={date} days={allDays} clips={dayClips} bookmarked={bookmarked} cameras={overview.cameras} clock={clock} activeMinute={live && date === today ? clock.minuteOfDay(Date.now()) : active} live={live} explained={index === 0} onPick={onPick} />
              </header>
            ) : (
              <header className="sticky top-0 z-10 bg-background px-4 pt-3 pb-2">
                <div className="mb-1.5 flex items-baseline justify-between gap-4">
                  <h2 className="font-semibold">{dayLabel(date, today)}</h2>
                  <p className="text-sm text-muted tabular-nums">{minutes.length === 1 ? '1 clip' : `${minutes.length} clips`}{watched && `, ${watched}`}</p>
                </div>
                <DayStrip date={date} minutes={minutes} cameras={overview.cameras} activeMinute={active} />
              </header>
            )}
            <ul className={onPick ? 'clip-tiles px-2 pb-5' : undefined}>
              {dayClips.map((clip) => (
                <Item key={`${clip.id}-${clip.version}`} clip={clip} clock={clock} showCamera={showCamera} selected={clip.id === selected?.id} arrived={timeline.arrived?.has(clip.id) ?? false} unseen={unseen.has(clip.id)} bookmarked={bookmarked.has(clip.id)} picked={picked && picked.has(clip.id)} onPress={onPress} onHold={onHold} />
              ))}
            </ul>
          </section>
        )
      })}
      <div ref={end} className="px-4 py-6 text-center text-sm text-muted">
        {!hasOlder ? 'That is everything on Telegram.' : failed ? (
          <button type="button" onClick={() => void onOlder()} className="font-medium text-foreground underline underline-offset-4">
            Could not load older clips. Try again
          </button>
        ) : 'Loading older clips…'}
      </div>
    </>
  )
}
