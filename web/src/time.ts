const DAY_MS = 24 * 60 * 60 * 1000

const formatters = new Map<string, Intl.DateTimeFormat>()

/** Formats dates that are not at any place. Each formatter is made once: that takes far longer than using it. */
function utc(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify(options)
  const known = formatters.get(key) ?? new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options })
  formatters.set(key, known)
  return known
}

/** Formats times where the cameras are, which may not be where the viewer is. */
export function createClock(timezone: string) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const time = new Intl.DateTimeFormat(undefined, { timeZone: timezone, hour: '2-digit', minute: '2-digit' })
  const timeWithSeconds = new Intl.DateTimeFormat(undefined, { timeZone: timezone, hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const time24 = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit' })
  return {
    dayOf: (ms: number) => day.format(ms),
    time: (ms: number) => time.format(ms),
    minuteOfDay: (ms: number) => {
      const [hours, minutes] = time24.format(ms).split(':').map(Number)
      return hours * 60 + minutes
    },
    timeWithSeconds: (ms: number) => timeWithSeconds.format(ms),
  }
}

export type Clock = ReturnType<typeof createClock>

export function dayLabel(date: string, today: string): string {
  const day = Date.parse(date)
  const daysAgo = Math.round((Date.parse(today) - day) / DAY_MS)
  if (daysAgo === 0) return 'Today'
  if (daysAgo === 1) return 'Yesterday'
  const sameYear = date.slice(0, 4) === today.slice(0, 4)
  return utc({ weekday: 'short', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) }).format(day)
}

/** `month` as in the first part of a date: 2026-12. */
export const monthLabel = (month: string) => utc({ month: 'long', year: 'numeric' }).format(Date.parse(month))

/** Short enough for the side of a chart. */
export function shortDayLabel(date: string, today: string): string {
  return date === today ? 'Today' : utc({ weekday: 'short', day: 'numeric' }).format(Date.parse(date))
}

/** A minute of the day as a time. */
export const minuteLabel = (minute: number) => utc({ hour: 'numeric', minute: '2-digit' }).format(minute * 60_000)

/** An hour for the axis of a chart: 3 PM or 15:00. */
export function hourLabel(hour: number): string {
  const hours = utc({ hour: 'numeric' })
  return hours.resolvedOptions().hour12 ? hours.format(hour * 3_600_000) : minuteLabel(hour * 60)
}

export function durationLabel(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
