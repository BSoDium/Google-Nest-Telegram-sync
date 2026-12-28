import { CalendarDays, X } from 'lucide-react'
import { useRef } from 'react'
import { GlassPill } from '@/components/GlassPill'
import type { Overview } from './api.ts'
import { DayStrip } from './DayStrip.tsx'
import { dayLabel } from './time.ts'

export function DayPicker({ overview, today, onPick }: { overview: Overview; today: string; onPick: (day: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <GlassPill placement="floating">
        <button type="button" data-glass-skip="" onClick={() => dialog.current?.showModal()} className="relative flex h-12 items-center gap-2 rounded-full px-5 text-sm font-semibold">
          <CalendarDays aria-hidden className="size-4" />
          Go to day
        </button>
      </GlassPill>
      <dialog
        ref={dialog}
        aria-label="Go to day"
        data-glass-skip=""
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
        className="mx-auto mt-auto mb-0 max-h-[80dvh] w-full max-w-lg overflow-hidden rounded-t-3xl bg-background text-foreground sm:mb-auto sm:rounded-3xl"
      >
        <div className="flex max-h-[80dvh] flex-col">
          <div className="flex items-center justify-between py-3 pr-3 pl-5">
            <h2 className="text-lg font-semibold">Go to day</h2>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="flex size-11 items-center justify-center rounded-full hover:bg-surface">
              <X aria-hidden className="size-5" />
            </button>
          </div>
          <ul className="overflow-y-auto px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {overview.days.map(({ date, minutes }) => (
              <li key={date} className="[contain-intrinsic-size:auto_68px] [content-visibility:auto]">
                <button
                  type="button"
                  onClick={() => {
                    dialog.current?.close()
                    onPick(date)
                  }}
                  className="w-full rounded-xl px-3 py-2 text-left hover:bg-surface"
                >
                  <span className="mb-1.5 flex justify-between gap-4">
                    <span className="font-medium">{dayLabel(date, today)}</span>
                    <span className="text-sm text-muted tabular-nums">{minutes.length}</span>
                  </span>
                  <DayStrip minutes={minutes} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  )
}
