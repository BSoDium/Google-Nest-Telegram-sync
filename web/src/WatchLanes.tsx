import type { CameraWatch } from './api.ts'

const MINUTES_PER_DAY = 24 * 60
const share = (minutes: number) => `${(minutes / MINUTES_PER_DAY) * 100}%`

/** The background of a day: filled while a camera was on, hatched while it was off or offline, and left alone when that isn't known. A lane for each camera. */
export function WatchLanes({ cameras, date }: { cameras: CameraWatch[]; date: string }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 flex flex-col gap-px overflow-hidden rounded-[inherit]">
      {cameras.map(({ name, days }) => (
        <span key={name} className="relative flex-1">
          {days[date]?.map(([first, last, state]) => (
            <span key={first} className={`absolute inset-y-0 ${state === 'on' ? 'bg-foreground/9' : 'watch-off'}`} style={{ left: share(first), width: share(last - first) }} />
          ))}
        </span>
      ))}
    </span>
  )
}
