import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState, type PointerEvent } from 'react'
import { thumbnailUrl, type CameraWatch, type Clip, type Day } from './api.ts'
import { nearestMinute, usualCount } from './dayStats.ts'
import { clipCount } from './format.ts'
import { FADE_OUT, POP } from './motion.ts'
import { dayLabel, durationLabel, hourLabel, minuteLabel, type Clock } from './time.ts'
import { clipsOf, type Visit } from './visits.ts'
import { blindAround, watchLabel, type Blind } from './watch.ts'
import { WatchLanes } from './WatchLanes.tsx'

export const MINUTES_PER_DAY = 24 * 60
export const share = (minute: number) => `${(minute / MINUTES_PER_DAY) * 100}%`
export const minuteAt = (clientX: number, strip: Element) => {
  const { left, width } = strip.getBoundingClientRect()
  return Math.min(1, Math.max(0, (clientX - left) / width)) * MINUTES_PER_DAY
}

const HOURS = [0, 3, 6, 9, 12, 15, 18, 21]
/** Google ends a recording after this long. */
const LONGEST_CLIP_MS = 60_000
const SHORTEST_MARK = 0.3
const CARD_REM = 11
const BLIND_NOTE_REM = 17
/** While no camera was on, only a clip this close is meant. */
const NEAR_MINUTES = 25

const markHeight = (clip: Clip | undefined) =>
  clip ? SHORTEST_MARK + (1 - SHORTEST_MARK) * Math.min(1, clip.durationMs / LONGEST_CLIP_MS) : SHORTEST_MARK

interface Props {
  date: string
  today: string
  /** All days without gaps, newest first. */
  days: Day[]
  /** The visits of this day that are loaded. */
  visits: Visit[]
  bookmarked: ReadonlySet<number>
  cameras: CameraWatch[]
  clock: Clock
  activeMinute: number | undefined
  /** The minute of the day it is, if this day is today. */
  now: number | undefined
  /** The active minute is now, as seen by the camera. */
  live: boolean
  /** Says what the height of a mark means. */
  explained: boolean
  onPick: (day: string, minute: number) => void
}

/** A day from midnight to midnight. Pointing at it shows the closest clip, and a click plays it. The pictures below it do the same for a keyboard. */
export function DayTimeline({ date, today, days, visits, bookmarked, cameras, clock, activeMinute, now, live, explained, onPick }: Props) {
  const [pointed, setPointed] = useState<number>()
  const [pointedBlind, setPointedBlind] = useState<Blind>()
  const { minutes, visits: starts } = days.find((day) => day.date === date) ?? { minutes: [], visits: [] }
  const clips = useMemo(() => visits.flatMap(clipsOf), [visits])
  const byMinute = useMemo(() => {
    const longest = new Map<number, Clip>()
    for (const clip of clips) {
      const minute = clock.minuteOfDay(clip.startedAt)
      if (clip.durationMs > (longest.get(minute)?.durationMs ?? 0)) longest.set(minute, clip)
    }
    return longest
  }, [clips, clock])

  const until = now ?? MINUTES_PER_DAY
  const usual = usualCount(days, date, now)
  const pointedClip = pointed === undefined ? undefined : byMinute.get(pointed)
  const pointedVisit = pointedClip && visits.find(({ id }) => id === pointedClip.visit)

  const watched = watchLabel(cameras, date, until)

  const clipAt = (minute: number) => nearestMinute(minutes, minute, blindAround(cameras, date, minute) ? NEAR_MINUTES : undefined)
  const point = (event: PointerEvent) => {
    const minute = minuteAt(event.clientX, event.currentTarget)
    const near = clipAt(minute)
    setPointed(near)
    setPointedBlind(near === undefined ? blindAround(cameras, date, minute) : undefined)
  }
  const leave = () => {
    setPointed(undefined)
    setPointedBlind(undefined)
  }

  return (
    <>
      <header className="mb-2 flex items-baseline gap-3">
        <h2 className="font-semibold">{dayLabel(date, today)}</h2>
        <p className="text-sm text-muted tabular-nums">
          {clipCount(starts.length)}{usual !== undefined && `, usually ${usual || 'none'}${now === undefined ? '' : ' by now'}`}{watched && `, ${watched}`}
        </p>
        {explained && <p className="ml-auto text-sm text-muted">Taller marks are longer clips</p>}
      </header>
      <div className="relative">
        <div
          aria-hidden
          onPointerMove={point}
          onPointerLeave={leave}
          onClick={(event) => {
            const minute = clipAt(minuteAt(event.clientX, event.currentTarget))
            if (minute !== undefined) onPick(date, minute)
          }}
          className="relative h-12 cursor-pointer overflow-hidden rounded-lg bg-foreground/3"
        >
          <WatchLanes cameras={cameras} date={date} />
          {/* What is still to come today stays lighter. */}
          <span className="absolute inset-y-0 left-0 bg-foreground/4" style={{ width: share(until) }} />
          {HOURS.slice(1).map((hour) => <span key={hour} className="absolute inset-y-0 w-px bg-line" style={{ left: share(hour * 60) }} />)}
          {[...new Set(minutes)].map((minute) => (
            <span
              key={minute}
              data-pointed={minute === pointed || undefined}
              className="absolute bottom-1 h-[calc(100%-0.5rem)] w-[3px] origin-bottom rounded-full bg-foreground/45 transition-[scale,background-color] duration-(--quick) data-pointed:bg-foreground"
              style={{ left: share(minute), scale: `1 ${markHeight(byMinute.get(minute))}` }}
            />
          ))}
          {clips.map((clip) => bookmarked.has(clip.id) && (
            <span key={clip.id} className="absolute top-1 -ml-px size-[5px] rounded-full bg-brand" style={{ left: share(clock.minuteOfDay(clip.startedAt)) }} />
          ))}
          <AnimatePresence initial={false}>
            {activeMinute !== undefined && (
              // As wide as the day, so that moving it by a share of its own width puts the marker at that share of the day.
              <motion.span
                initial={{ x: share(activeMinute), opacity: 0 }}
                animate={{ x: share(activeMinute), opacity: 1, transition: POP }}
                exit={{ opacity: 0, transition: FADE_OUT }}
                className="pointer-events-none absolute inset-0"
              >
                <span className={`absolute inset-y-0 left-0 w-[3px] rounded-full transition-colors duration-(--calm) ${live ? 'bg-tally' : 'bg-brand'}`} />
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        {pointed !== undefined && (
          <div
            data-glass-skip=""
            aria-hidden
            className="pointer-events-none absolute top-full z-20 mt-2 overflow-hidden rounded-xl border border-line bg-background shadow-xl"
            style={{ width: `${CARD_REM}rem`, left: `clamp(0px, calc(${share(pointed)} - ${CARD_REM / 2}rem), calc(100% - ${CARD_REM}rem))` }}
          >
            <span className="block aspect-video bg-surface">
              {pointedClip && <img key={pointedClip.id} src={thumbnailUrl(pointedClip)} alt="" className="size-full object-cover" />}
            </span>
            <span className="flex justify-between px-2.5 py-1.5 text-sm tabular-nums">
              <span className="font-medium">{minuteLabel(pointed)}</span>
              {pointedVisit && <span className="text-muted">{durationLabel(pointedVisit.durationMs)}</span>}
            </span>
          </div>
        )}
        {pointedBlind && (
          <p
            data-glass-skip=""
            aria-hidden
            className="pointer-events-none absolute top-full z-20 mt-2 -translate-x-1/2 rounded-xl border border-line bg-background px-2.5 py-1.5 text-sm whitespace-nowrap tabular-nums shadow-xl"
            style={{ left: `clamp(${BLIND_NOTE_REM / 2}rem, ${share((pointedBlind.first + pointedBlind.last) / 2)}, calc(100% - ${BLIND_NOTE_REM / 2}rem))` }}
          >
            <span className="font-medium">Camera {pointedBlind.offline ? 'offline' : 'off'}</span> <span className="text-muted">{minuteLabel(pointedBlind.first)} to {minuteLabel(pointedBlind.last)}</span>
          </p>
        )}
      </div>
      <HourAxis />
    </>
  )
}

export function HourAxis({ every = 3 }: { every?: number }) {
  return (
    <div aria-hidden className="relative my-1 h-4 text-xs text-muted tabular-nums">
      {HOURS.filter((hour) => hour % every === 0).map((hour) => (
        <span key={hour} className={`absolute whitespace-nowrap ${hour ? '-translate-x-1/2' : ''}`} style={{ left: share(hour * 60) }}>{hourLabel(hour)}</span>
      ))}
    </div>
  )
}
