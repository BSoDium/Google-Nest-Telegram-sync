const MINUTES_PER_DAY = 24 * 60

/** A day from midnight to midnight, with a mark for each clip. */
export function DayStrip({ minutes, activeMinute }: { minutes: number[]; activeMinute?: number }) {
  return (
    <span aria-hidden className="relative block h-5 w-full overflow-hidden rounded-sm bg-surface">
      {[6, 12, 18].map((hour) => (
        <span key={hour} className="absolute inset-y-0 w-px bg-line" style={{ left: `${(hour / 24) * 100}%` }} />
      ))}
      {[...new Set(minutes)].map((minute) => (
        <span key={minute} className="absolute inset-y-1 w-0.5 rounded-full bg-muted" style={{ left: `${(minute / MINUTES_PER_DAY) * 100}%` }} />
      ))}
      {activeMinute !== undefined && (
        <span className="absolute inset-y-0 w-[3px] rounded-full bg-tally" style={{ left: `${(activeMinute / MINUTES_PER_DAY) * 100}%` }} />
      )}
    </span>
  )
}
