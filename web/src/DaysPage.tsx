import { ChevronRight } from 'lucide-react'
import type { BookmarkedClip, CameraWatch, Day } from './api.ts'
import { BookmarkCards, NO_BOOKMARKS, type NameMoment, type PlayMoment, type RemoveMoment } from './BookmarkCards.tsx'
import { DayStrip } from './DayStrip.tsx'
import { clipCount } from './format.ts'
import { SectionPage } from './SectionPage.tsx'
import { dayLabel, monthLabel, type Clock } from './time.ts'

interface Props {
  days: Day[]
  cameras: CameraWatch[]
  today: string
  clock: Clock | undefined
  bookmarks: BookmarkedClip[]
  onPlayMoment: PlayMoment
  onNameMoment: NameMoment
  onRemoveMoment: RemoveMoment
  onPick: (day: string) => void
  onBack?: () => void
}

export function DaysPage({ days, cameras, today, clock, bookmarks, onPlayMoment, onNameMoment, onRemoveMoment, onPick, onBack }: Props) {
  const months = new Map<string, Day[]>()
  for (const day of days) {
    const month = day.date.slice(0, 7)
    months.set(month, [...(months.get(month) ?? []), day])
  }
  return (
    <SectionPage title="Days" onBack={onBack}>
      <div className="flex flex-col gap-6">
        {clock && (
          <section aria-label="Bookmarks">
            <h2 className="px-4 pb-2 font-semibold">Bookmarks</h2>
            {bookmarks.length > 0 ? (
              <BookmarkCards clips={bookmarks} clock={clock} onPlay={onPlayMoment} onName={onNameMoment} onRemove={onRemoveMoment} className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] *:w-38 *:shrink-0 *:snap-start" />
            ) : (
              <p className="px-4 text-sm text-pretty text-muted">{NO_BOOKMARKS}</p>
            )}
          </section>
        )}
        {[...months].map(([month, monthDays]) => (
          <section key={month} aria-label={monthLabel(month)}>
            <h2 className="px-4 pb-2 font-semibold">{monthLabel(month)}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">
              {monthDays.map(({ date, minutes, visits }) => (
                <li key={date} className="[contain-intrinsic-size:auto_74px] [content-visibility:auto]">
                  <button type="button" onClick={() => onPick(date)} className="w-full px-4 py-3 text-left transition-colors duration-(--quick) hover:bg-foreground/4 active:bg-foreground/8">
                    <span className="mb-2 flex items-center gap-1">
                      <span className="flex-1 font-medium">{dayLabel(date, today)}</span>
                      <span className="text-sm text-muted tabular-nums">{clipCount(visits.length)}</span>
                      <ChevronRight aria-hidden className="-mr-1 size-4 text-muted" />
                    </span>
                    <DayStrip date={date} minutes={minutes} cameras={cameras} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </SectionPage>
  )
}
