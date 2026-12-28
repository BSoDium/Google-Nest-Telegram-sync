const UNITS = ['B', 'KB', 'MB', 'GB', 'TB']
const AGES: [number, string][] = [[86_400_000, 'day'], [3_600_000, 'hour'], [60_000, 'minute']]

/** Counted in 1024s, like the server's cache limit. */
export function sizeLabel(bytes: number): string {
  const unit = bytes < 1 ? 0 : Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1)
  const value = bytes / 1024 ** unit
  return `${value < 10 && unit > 2 ? value.toFixed(1) : Math.round(value)} ${UNITS[unit]}`
}

export function agoLabel(ms: number): string {
  const [size, unit] = AGES.find(([size]) => ms >= size) ?? []
  if (!size) return 'Just now'
  const count = Math.floor(ms / size)
  return `${count} ${unit}${count === 1 ? '' : 's'} ago`
}

const PERIODS: Record<number, string> = { 7: '1 week', 14: '2 weeks', 30: '1 month', 90: '3 months', 180: '6 months', 365: '1 year' }

export const KEEP_CHOICES: (number | null)[] = [7, 14, 30, 90, 180, 365, null]

export function keepLabel(days: number | null): string {
  if (days === null) return 'Forever'
  return PERIODS[days] ?? (days === 1 ? '1 day' : `${days} days`)
}

export const clipCount = (count: number) => (count === 1 ? '1 clip' : `${count.toLocaleString()} clips`)

export function initials(name: string): string {
  const words = name.trim().split(/\s+/)
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase()
}
