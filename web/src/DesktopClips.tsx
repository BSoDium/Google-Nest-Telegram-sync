import { useMemo, type ReactNode } from 'react'
import type { Clip, Overview } from './api.ts'
import { DaysChart } from './DaysChart.tsx'
import { withEmptyDays } from './dayStats.ts'
import type { Clock } from './time.ts'

interface Props {
  bar: ReactNode
  player: ReactNode
  /** Takes the place of the chosen clip. */
  live: ReactNode
  /** Fills what it is given, and scrolls. */
  list: ReactNode
  overview: Overview
  clock: Clock
  selected: Clip
  onPick: (day: string, minute?: number) => void
}

/** The clips on a large screen: the day and its clips take most of it, and the chosen clip plays beside them at a modest size. */
export function DesktopClips({ bar, player, live, list, overview, clock, selected, onPick }: Props) {
  const today = clock.dayOf(Date.now())
  const days = useMemo(() => withEmptyDays(overview.days, today), [overview, today])
  return (
    <>
      {bar}
      <div data-live={live ? '' : undefined} className="desktop-clips min-h-0 flex-1">
        {list}
        {/* As wide as the page, so that the buttons under the video have room to swell. */}
        <div className="-mr-4 flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto pr-4 [scrollbar-width:none]">
          {/* Only hidden, so that the clip is still where it was. */}
          <div hidden={Boolean(live)}>{player}</div>
          {live && <div className="appear">{live}</div>}
          <DaysChart days={days} today={today} selectedDay={live ? today : clock.dayOf(selected.startedAt)} onPick={onPick } />
        </div>
      </div>
    </>
  )
}
