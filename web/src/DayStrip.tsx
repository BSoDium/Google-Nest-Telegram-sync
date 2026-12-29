import { AnimatePresence, motion } from 'motion/react'
import { FADE_OUT, POP } from './motion.ts'

const MINUTES_PER_DAY = 24 * 60

const share = (minute: number) => `${(minute / MINUTES_PER_DAY) * 100}%`

/** A day from midnight to midnight, with a mark for each clip. */
export function DayStrip({ minutes, activeMinute }: { minutes: number[]; activeMinute?: number }) {
  return (
    <span aria-hidden className="relative block h-5 w-full overflow-hidden rounded-sm bg-foreground/6">
      {[6, 12, 18].map((hour) => (
        <span key={hour} className="absolute inset-y-0 w-px bg-line" style={{ left: `${(hour / 24) * 100}%` }} />
      ))}
      {[...new Set(minutes)].map((minute) => (
        <span key={minute} className="absolute inset-y-1 w-0.5 rounded-full bg-muted" style={{ left: share(minute) }} />
      ))}
      <AnimatePresence initial={false}>
        {activeMinute !== undefined && (
          // As wide as the strip, so that moving it by a share of its own width puts the marker at that share of the day.
          <motion.span
            initial={{ x: share(activeMinute), scaleY: 0, opacity: 0 }}
            animate={{ x: share(activeMinute), scaleY: 1, opacity: 1, transition: POP }}
            exit={{ scaleY: 0, opacity: 0, transition: FADE_OUT }}
            className="absolute inset-0"
          >
            <span className="absolute inset-y-0 left-0 w-[3px] rounded-full bg-tally" />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  )
}
