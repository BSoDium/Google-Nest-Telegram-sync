import { useMemo, type ReactNode } from 'react'
import type { BookmarkedClip, Clip, Overview } from './api.ts'
import type { PlayMoment } from './BookmarkCards.tsx'
import { DaysChart } from './DaysChart.tsx'
import { withEmptyDays } from './dayStats.ts'
import type { Clock } from './time.ts'

interface Props {
  bar: ReactNode
  player: ReactNode
  /** Fills what it is given, and scrolls. */
  list: ReactNode
  overview: Overview
  clock: Clock
  selected: Clip
  bookmarks: BookmarkedClip[]
  onPlayMoment: PlayMoment
  showsBookmarks: boolean
  onShowBookmarks: (show: boolean) => void
  onPick: (day: string, minute?: number) => void
}

/** The clips on a large screen: the day and its clips take most of it, and the chosen clip plays beside them at a modest size. */
export function DesktopClips({ bar, player, list, overview, clock, selected, bookmarks, onPlayMoment, showsBookmarks, onShowBookmarks, onPick }: Props) {
  const today = clock.dayOf(Date.now())
  const days = useMemo(() => withEmptyDays(overview.days, today), [overview, today])
  return (
    <>
      {bar}
      <div className="desktop-clips min-h-0 flex-1">
        {list}
        <div className="flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto [scrollbar-width:none]">
          {player}
          <DaysChart days={days} today={today} selectedDay={clock.dayOf(selected.startedAt)} clock={clock} bookmarks={bookmarks} onPlayMoment={onPlayMoment} showsBookmarks={showsBookmarks} onShowBookmarks={onShowBookmarks} onPick={onPick} />
        </div>
      </div>
    </>
  )
}
