import { Pencil } from 'lucide-react'
import type { BookmarkedClip, Clip } from './api.ts'
import { ClipPicture } from './ClipRow.tsx'
import { dayLabel, type Clock } from './time.ts'

/** Does something with a moment in a clip: plays it, or names it. */
export type OnMoment = (clip: Clip, position: number) => void

interface Props {
  clips: BookmarkedClip[]
  clock: Clock
  onPlay: OnMoment
  onName: OnMoment
  className: string
}

/** A card for each marked moment, which plays the clip from there. */
export function BookmarkCards({ clips, clock, onPlay, onName, className }: Props) {
  const today = clock.dayOf(Date.now())
  return (
    <ul className={className}>
      {clips.flatMap((clip) => clip.bookmarks.map((position) => {
        const label = clip.labels[position]
        const time = clock.timeWithSeconds(clip.startedAt + position)
        const day = dayLabel(clock.dayOf(clip.startedAt), today)
        return (
          <li key={`${clip.id}-${position}`} className="group relative">
            <button type="button" onClick={() => onPlay(clip, position)} className="press block w-full text-left [--pressed:0.98]">
              <ClipPicture clip={clip} className="w-full" />
              <span title={label} className="mt-1.5 line-clamp-2 font-medium break-words tabular-nums">{label || time}</span>
              <span className="block truncate text-sm text-muted tabular-nums">{label ? `${day}, ${time}` : day}</span>
            </button>
            <button
              type="button"
              aria-label={`${label ? 'Rename' : 'Name'} bookmark ${label || time}`}
              title={label ? 'Rename' : 'Name'}
              onClick={() => onName(clip, position)}
              className="press absolute top-1 right-1 flex size-8 items-center justify-center rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <Pencil aria-hidden className="size-3.5" />
            </button>
          </li>
        )
      }))}
    </ul>
  )
}
