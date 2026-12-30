import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useMemo, useRef, type ReactNode } from 'react'
import { redrawGlass } from '@/lib/redrawGlass'
import type { BookmarkedClip, Overview } from './api.ts'
import type { NameMoment, PlayMoment, RemoveMoment } from './BookmarkCards.tsx'
import { DaysChart } from './DaysChart.tsx'
import { FeedDivider } from './FeedDivider.tsx'
import { FeedStatus } from './FeedStatus.tsx'
import { FADE_IN, FADE_OUT } from './motion.ts'
import { withEmptyDays } from './dayStats.ts'
import { dayLabel, type Clock } from './time.ts'
import type { Visit } from './visits.ts'

interface Props {
  bar: ReactNode
  player: ReactNode
  /** Takes the place of the chosen clip. */
  live: ReactNode
  /** The live picture is there. */
  onAir: boolean
  onLive: () => void
  /** Fills what it is given, and scrolls. */
  list: ReactNode
  overview: Overview
  clock: Clock
  selected: Visit
  bookmarks: BookmarkedClip[]
  onPlayMoment: PlayMoment
  onNameMoment: NameMoment
  onRemoveMoment: RemoveMoment
  showsBookmarks: boolean
  onShowBookmarks: (show: boolean) => void
  onPick: (day: string, minute?: number) => void
}

/** The clips on a large screen: the days with their clips, and beside them the chosen clip or live view. */
export function DesktopClips({ bar, player, live, onAir, onLive, list, overview, clock, selected, bookmarks, onPlayMoment, onNameMoment, onRemoveMoment, showsBookmarks, onShowBookmarks, onPick }: Props) {
  const today = clock.dayOf(Date.now())
  const selectedDay = clock.dayOf(selected.startedAt)
  const days = useMemo(() => withEmptyDays(overview.days, today), [overview, today])
  return (
    <>
      {bar}
      <div className="desktop-clips min-h-0 flex-1">
        {list}
        <FeedDivider />
        {/* As wide as the page, so that the buttons under the video have room to swell. */}
        <div className="-mr-4 flex min-h-0 min-w-0 flex-col gap-4 overflow-x-hidden overflow-y-auto pr-4 [scrollbar-width:none]">
          <div className="grid shrink-0">
            {/* Only hidden, so that the clip is still where it was. */}
            <div data-away={live ? '' : undefined} onTransitionEnd={(event) => event.target === event.currentTarget && redrawGlass(event.currentTarget)} className="feed">{player}</div>
            <AnimatePresence initial={false}>{live && <LiveFeed>{live}</LiveFeed>}</AnimatePresence>
            <div className="z-10 m-3 min-w-0 self-start justify-self-start [grid-area:1/1]">
              <FeedStatus when={`${dayLabel(selectedDay, today)}, ${clock.time(selected.startedAt)}`} live={Boolean(live)} onAir={onAir} onLive={onLive} />
            </div>
          </div>
          <DaysChart days={days} cameras={overview.cameras} today={today} selectedDay={live ? today : selectedDay} clock={clock} bookmarks={bookmarks} onPlayMoment={onPlayMoment} onNameMoment={onNameMoment} onRemoveMoment={onRemoveMoment} showsBookmarks={showsBookmarks} onShowBookmarks={onShowBookmarks} onPick={onPick} />
        </div>
      </div>
    </>
  )
}

function LiveFeed({ children }: { children: ReactNode }) {
  const present = useIsPresent()
  const feed = useRef<HTMLDivElement>(null)
  return (
    <motion.div ref={feed} onAnimationComplete={() => redrawGlass(feed.current?.parentElement ?? null)} data-leaving={present ? undefined : ''} inert={!present} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: FADE_IN }} exit={{ opacity: 0, transition: FADE_OUT }} className="live-feed min-w-0 [grid-area:1/1]">
      {children}
    </motion.div>
  )
}
