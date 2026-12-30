import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import type { BookmarkedClip, CameraWatch, Day } from './api.ts'
import { BookmarkCards, NO_BOOKMARKS, type NameMoment, type PlayMoment, type RemoveMoment } from './BookmarkCards.tsx'
import { nearestMinute } from './dayStats.ts'
import { HourAxis, minuteAt, MINUTES_PER_DAY, share } from './DayTimeline.tsx'
import { clipCount } from './format.ts'
import { dayLabel, minuteLabel, monthLabel, shortDayLabel, type Clock } from './time.ts'
import { WatchLanes } from './WatchLanes.tsx'

/** Pointing this close to a clip means that clip. Anywhere else, it means the day. */
const NEAR_MINUTES = 25
const COLUMNS = 'grid grid-cols-[3.75rem_minmax(0,1fr)_1.75rem] gap-2'

interface Props {
  /** Without gaps, newest first. */
  days: Day[]
  cameras: CameraWatch[]
  today: string
  selectedDay: string
  /** Without a minute: the whole day. */
  onPick: (day: string, minute?: number) => void
}

interface PanelProps extends Props {
  clock: Clock
  bookmarks: BookmarkedClip[]
  onPlayMoment: PlayMoment
  onNameMoment: NameMoment
  onRemoveMoment: RemoveMoment
  showsBookmarks: boolean
  onShowBookmarks: (show: boolean) => void
}

/** Ways to an older clip: by its day, or by a moment that was marked in it. */
export function DaysChart({ clock, bookmarks, onPlayMoment, onNameMoment, onRemoveMoment, showsBookmarks, onShowBookmarks, ...chart }: PanelProps) {
  const moments = bookmarks.reduce((count, clip) => count + clip.bookmarks.length, 0)
  const tab = (label: ReactNode, bookmarksTab: boolean) => (
    <button type="button" aria-pressed={showsBookmarks === bookmarksTab} onClick={() => onShowBookmarks(bookmarksTab)} className="font-semibold text-muted transition-colors duration-(--quick) hover:text-foreground aria-pressed:text-foreground">
      {label}
    </button>
  )
  return (
    <section aria-label={showsBookmarks ? 'Bookmarks' : 'All days'} className="flex min-h-40 flex-1 flex-col">
      <div role="group" aria-label="Find a clip by" className="mb-2 flex gap-4">
        {tab('All days', false)}
        {tab(<>Bookmarks{moments > 0 && <span className="ml-1.5 font-normal text-muted tabular-nums">{moments}</span>}</>, true)}
      </div>
      {!showsBookmarks ? <Chart {...chart} /> : moments ? (
        <div className="-m-1 min-h-0 flex-1 overflow-y-auto p-1 [scrollbar-width:none]">
          <BookmarkCards clips={bookmarks} clock={clock} onPlay={onPlayMoment} onName={onNameMoment} onRemove={onRemoveMoment} className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3" />
        </div>
      ) : (
        <p className="py-2 text-sm text-pretty text-muted">{NO_BOOKMARKS} So does the B key.</p>
      )}
    </section>
  )
}

/** Every day as a row from midnight to midnight, so that what repeats lines up. */
function Chart({ days, cameras, today, selectedDay, onPick }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    scroller.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [selectedDay])
  return (
    <>
      <div className={COLUMNS}><span /><HourAxis every={6} /></div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]">
        <ul>
          {days.map((day, index) => (
            <DayRow
              key={day.date}
              day={day}
              cameras={cameras}
              today={today}
              month={index > 0 && days[index - 1].date.slice(0, 7) !== day.date.slice(0, 7) ? monthLabel(day.date.slice(0, 7)) : undefined}
              selected={day.date === selectedDay}
              onPick={onPick}
            />
          ))}
        </ul>
      </div>
    </>
  )
}

interface RowProps {
  day: Day
  cameras: CameraWatch[]
  today: string
  month: string | undefined
  selected: boolean
  onPick: Props['onPick']
}

const DayRow = memo(function DayRow({ day: { date, minutes, visits }, cameras, today, month, selected, onPick }: RowProps) {
  const [pointed, setPointed] = useState<number>()
  const strip = useRef<HTMLSpanElement>(null)
  const near = (event: { clientX: number }) => nearestMinute(minutes, minuteAt(event.clientX, strip.current!), NEAR_MINUTES)
  return (
    <li>
      {month && <h3 className="pt-3 pb-1 text-sm text-muted">{month}</h3>}
      <button
        type="button"
        disabled={!minutes.length}
        aria-current={selected || undefined}
        aria-label={`${dayLabel(date, today)}, ${clipCount(visits.length)}`}
        onPointerMove={(event) => setPointed(near(event))}
        onPointerLeave={() => setPointed(undefined)}
        // A key press has no position, and opens the day.
        onClick={(event) => onPick(date, event.detail ? near(event) : undefined)}
        className={`group ${COLUMNS} h-6 w-full items-center text-left text-xs text-muted tabular-nums enabled:hover:text-foreground aria-[current]:font-semibold aria-[current]:text-foreground`}
      >
        <span className="truncate">{shortDayLabel(date, today)}</span>
        <span ref={strip} className="relative h-5 rounded-sm bg-foreground/4 transition-colors duration-(--quick) group-enabled:group-hover:bg-foreground/8">
          <WatchLanes cameras={cameras} date={date} />
          {[6, 12, 18].map((hour) => <span key={hour} className="absolute inset-y-0 w-px bg-line" style={{ left: share(hour * 60) }} />)}
          <svg aria-hidden viewBox={`0 0 ${MINUTES_PER_DAY} 1`} preserveAspectRatio="none" className="absolute inset-x-0 inset-y-1 h-3 w-full text-foreground/45 group-aria-[current]:text-brand">
            <path d={minutes.map((minute) => `M${minute} 0V1`).join('')} stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
          {pointed !== undefined && (
            <span className="pointer-events-none absolute inset-y-0 z-10 flex items-center" style={{ left: share(pointed) }}>
              <span className="absolute inset-y-0 -left-px w-[3px] rounded-full bg-foreground" />
              <span className={`absolute rounded bg-foreground px-1.5 py-0.5 font-medium whitespace-nowrap text-background ${pointed > MINUTES_PER_DAY * 0.8 ? 'right-2' : 'left-2'}`}>{minuteLabel(pointed)}</span>
            </span>
          )}
        </span>
        <span className="text-right">{visits.length}</span>
      </button>
    </li>
  )
})
