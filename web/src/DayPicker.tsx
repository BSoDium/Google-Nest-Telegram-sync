import { CalendarDays, X } from 'lucide-react'
import { useState } from 'react'
import { GlassPill } from '@/components/GlassPill'
import type { Overview } from './api.ts'
import { DayStrip } from './DayStrip.tsx'
import { Modal } from './Modal.tsx'
import { dayLabel } from './time.ts'

export function DayPicker({ overview, today, onPick }: { overview: Overview; today: string; onPick: (day: string) => void }) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return (
    <>
      <GlassPill placement="floating">
        <button type="button" data-glass-skip="" onClick={() => setOpen(true)} className="press relative flex h-12 items-center gap-2 rounded-full px-5 text-sm font-semibold">
          <CalendarDays aria-hidden className="size-4" />
          Go to day
        </button>
      </GlassPill>
      <Modal
        open={open}
        onClose={close}
        label="Go to day"
        className="flex max-h-[80dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
        header={
          <div className="flex items-center justify-between py-3 pr-3 pl-5">
            <h2 className="text-lg font-semibold">Go to day</h2>
            <button type="button" aria-label="Close" onClick={close} className="press flex size-11 items-center justify-center rounded-full hover:bg-surface">
              <X aria-hidden className="size-5" />
            </button>
          </div>
        }
      >
      <ul className="overflow-y-auto overscroll-contain px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {overview.days.map(({ date, minutes }) => (
          <li key={date} className="[contain-intrinsic-size:auto_68px] [content-visibility:auto]">
            <button
              type="button"
              onClick={() => {
                close()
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
      </Modal>
    </>
  )
}
