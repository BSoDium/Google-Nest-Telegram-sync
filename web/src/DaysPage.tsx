import { ChevronRight } from 'lucide-react'
import type { Day } from './api.ts'
import { DayStrip } from './DayStrip.tsx'
import { SectionPage } from './SectionPage.tsx'
import { dayLabel, monthLabel } from './time.ts'

interface Props {
  days: Day[]
  today: string
  onPick: (day: string) => void
  onBack?: () => void
}

export function DaysPage({ days, today, onPick, onBack }: Props) {
  const months = new Map<string, Day[]>()
  for (const day of days) {
    const month = day.date.slice(0, 7)
    months.set(month, [...(months.get(month) ?? []), day])
  }
  return (
    <SectionPage title="Days" onBack={onBack}>
      <div className="flex flex-col gap-6">
        {[...months].map(([month, monthDays]) => (
          <section key={month} aria-label={monthLabel(month)}>
            <h2 className="px-4 pb-2 font-semibold">{monthLabel(month)}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">
              {monthDays.map(({ date, minutes }) => (
                <li key={date} className="[contain-intrinsic-size:auto_74px] [content-visibility:auto]">
                  <button type="button" onClick={() => onPick(date)} className="w-full px-4 py-3 text-left transition-colors duration-(--quick) hover:bg-foreground/4 active:bg-foreground/8">
                    <span className="mb-2 flex items-center gap-1">
                      <span className="flex-1 font-medium">{dayLabel(date, today)}</span>
                      <span className="text-sm text-muted tabular-nums">{minutes.length === 1 ? '1 clip' : `${minutes.length} clips`}</span>
                      <ChevronRight aria-hidden className="-mr-1 size-4 text-muted" />
                    </span>
                    <DayStrip minutes={minutes} />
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
