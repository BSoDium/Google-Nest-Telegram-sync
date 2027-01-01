import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { useStableCallback } from '@/lib/useStableCallback'
import type { Overview } from './api.ts'
import { scrollRange } from './scrollRange.ts'
import { dayLabel, type Clock } from './time.ts'
import type { Timeline } from './timeline.ts'
import type { Visit } from './visits.ts'

const LEAST_THUMB_PX = 40
/** Any faster, and the names of the days rush past too quickly to read. */
const FAST_PX_PER_MS = 2.5
const LABEL_STAYS_MS = 900

interface Props {
  scroller: RefObject<HTMLElement | null>
  timeline: Timeline
  visits: Visit[]
  overview: Overview
  clock: Clock
  /** Let go at a day that is not in the list. Settles once it is, or could not be loaded. */
  onGoToDay: (day: string) => Promise<void>
  /** Held over a day that is not in the list, which has nothing to show for it yet. */
  onAway: (away: boolean) => void
}

/** The name of the day at a height of the list. Halves its way there, since a list can have many days. */
function labelAt(list: Element, y: number): string | undefined {
  const days = list.getElementsByClassName('day')
  let [low, high] = [0, days.length - 1]
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if ((days[middle] as HTMLElement).offsetTop <= y) low = middle
    else high = middle - 1
  }
  return days[low]?.getAttribute('aria-label') ?? undefined
}

/** Scrolls through all clips on a large screen, including those that are not loaded yet, and says which day is where. */
export function ClipScrollBar({ scroller, timeline, visits, overview, clock, onGoToDay, onAway }: Props) {
  const track = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  /** How far along the thumb is held, from 0 to 1. Stays until the day it was let go at is there. */
  const held = useRef<number>(undefined)
  /** Where on the thumb it was taken. */
  const grab = useRef(0)
  const away = useRef<string>(undefined)
  const [holding, setHolding] = useState(false)
  const [pointed, setPointed] = useState(false)
  const pointedAt = useRef<number>(undefined)
  const [fast, setFast] = useState(false)
  const [day, setDay] = useState<string>()
  const { hasNewer, hasOlder } = timeline
  const today = clock.dayOf(Date.now())

  const listed = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { startedAt } of visits) {
      const date = clock.dayOf(startedAt)
      counts.set(date, (counts.get(date) ?? 0) + 1)
    }
    return [...counts].map(([date, count]) => ({ date, count }))
  }, [visits, clock])

  const measured = useRef<{ height: number; view: number; room: number; range: ReturnType<typeof scrollRange> }>(undefined)
  const measure = useStableCallback(() => {
    if (!scroller.current || !track.current) return
    const { scrollHeight: height, clientHeight: view } = scroller.current
    measured.current = { height, view, room: track.current.clientHeight, range: scrollRange(overview.days, { days: listed, hasNewer, hasOlder, height }) }
  })

  const sizes = () => {
    const { view, room, range } = measured.current!
    const size = Math.min(room, Math.max(LEAST_THUMB_PX, (room * view) / range.total))
    return { size, travel: room - size, reach: range.total - view }
  }

  const draw = useStableCallback(() => {
    if (!measured.current || !scroller.current || !thumb.current || !label.current || !track.current) return
    const { range } = measured.current
    const { size, travel, reach } = sizes()
    track.current.toggleAttribute('data-idle', reach < 1)
    const share = held.current ?? Math.min(1, Math.max(0, (range.before + scroller.current.scrollTop) / Math.max(1, reach)))
    thumb.current.style.height = `${size}px`
    thumb.current.style.translate = `0 ${share * travel}px`
    // The label is for the place that is pointed at, which is where a press would go.
    const beside = pointedAt.current !== undefined && Math.abs(pointedAt.current - share) * travel > size / 2
    const told = held.current === undefined && beside ? pointedAt.current! : share
    label.current.style.translate = `0 calc(${told * travel + size / 2}px - 50%)`
    const at = told * reach
    const missing = range.dayAt(at)
    setDay(missing ? dayLabel(missing, today) : labelAt(scroller.current, at - range.before))
  })

  /** Takes the list to where the thumb is held, or remembers the day if the list doesn't go that far. */
  const follow = useStableCallback(() => {
    if (held.current === undefined || !measured.current || !scroller.current) return
    const { range } = measured.current
    const at = held.current * sizes().reach
    const day = range.dayAt(at)
    if ((day === undefined) !== (away.current === undefined)) onAway(day !== undefined)
    away.current = day
    if (day === undefined) scroller.current.scrollTop = at - range.before
  })

  const update = useCallback(() => {
    measure()
    follow()
    draw()
  }, [measure, follow, draw])

  useLayoutEffect(update, [update, visits, overview, hasNewer, hasOlder])

  useEffect(() => {
    const list = scroller.current
    if (!list) return
    let last = { top: list.scrollTop, time: performance.now() }
    let timer: ReturnType<typeof setTimeout>
    const onScroll = () => {
      const now = performance.now()
      const speed = Math.abs(list.scrollTop - last.top) / Math.max(1, now - last.time)
      last = { top: list.scrollTop, time: now }
      // Days that come into view turn out higher or lower than was guessed.
      if (list.scrollHeight !== measured.current?.height) measure()
      draw()
      if (speed > FAST_PX_PER_MS) setFast(true)
      clearTimeout(timer)
      timer = setTimeout(() => setFast(false), LABEL_STAYS_MS)
    }
    const observer = new ResizeObserver(update)
    observer.observe(list)
    list.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      list.removeEventListener('scroll', onScroll)
    }
  }, [scroller, update, measure, draw])

  const shareAt = (event: PointerEvent, from: number) => {
    const { travel } = sizes()
    return travel ? Math.min(1, Math.max(0, (event.clientY - track.current!.getBoundingClientRect().top - from) / travel)) : 0
  }
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || !measured.current || !thumb.current) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const { top, height, bottom } = thumb.current.getBoundingClientRect()
    // Pressed beside it, the thumb comes to the pointer.
    grab.current = event.clientY >= top && event.clientY <= bottom ? event.clientY - top : height / 2
    held.current = shareAt(event, grab.current)
    setHolding(true)
    follow()
    draw()
  }
  const onPointerMove = (event: PointerEvent) => {
    if (!measured.current) return
    pointedAt.current = shareAt(event, sizes().size / 2)
    setPointed(true)
    if (holding) {
      held.current = shareAt(event, grab.current)
      follow()
    }
    draw()
  }
  const letGo = async () => {
    if (!holding) return
    setHolding(false)
    const day = away.current
    away.current = undefined
    if (day) {
      const kept = held.current
      await onGoToDay(day)
      // Drawn by then. Unless it was taken hold of again in the meantime.
      await new Promise(requestAnimationFrame)
      if (held.current !== kept) return
    }
    held.current = undefined
    update()
  }

  return (
    // The list itself can be scrolled with the keyboard, and has the days for a screen reader.
    <div
      ref={track}
      aria-hidden
      data-glass-skip=""
      data-held={holding || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        pointedAt.current = undefined
        setPointed(false)
        draw()
      }}
      onLostPointerCapture={() => void letGo()}
      onWheel={(event) => scroller.current?.scrollBy(0, event.deltaY)}
      className="group absolute inset-y-3 right-0 z-20 w-4 touch-none select-none data-idle:hidden"
    >
      <span ref={thumb} className="absolute inset-x-0 top-0 flex justify-center">
        <span className="h-full w-1.5 rounded-full bg-foreground/20 transition-[width,background-color] duration-(--quick) group-hover:w-2 group-hover:bg-foreground/40 group-data-held:w-2 group-data-held:bg-foreground/60" />
      </span>
      <span
        ref={label}
        data-shown={((holding || pointed || fast) && day !== undefined) || undefined}
        className="pointer-events-none absolute top-0 right-full mr-1 rounded-full border border-line bg-background px-3 py-1 text-sm font-medium whitespace-nowrap tabular-nums opacity-0 shadow-lg transition-opacity duration-(--calm) data-shown:opacity-100 data-shown:duration-(--quick)"
      >
        {day}
      </span>
    </div>
  )
}
