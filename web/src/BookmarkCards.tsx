import type { BookmarkedClip, Clip } from './api.ts'
import { ClipPicture } from './ClipRow.tsx'
import { dayLabel, type Clock } from './time.ts'

export type PlayMoment = (clip: Clip, position: number) => void

interface Props {
  clips: BookmarkedClip[]
  clock: Clock
  onPlay: PlayMoment
  className: string
}

/** A card for each marked moment, which plays the clip from there. */
export function BookmarkCards({ clips, clock, onPlay, className }: Props) {
  const today = clock.dayOf(Date.now())
  return (
    <ul className={className}>
      {clips.flatMap((clip) => clip.bookmarks.map((position) => (
        <li key={`${clip.id}-${position}`}>
          <button type="button" onClick={() => onPlay(clip, position)} className="press block w-full text-left [--pressed:0.98]">
            <ClipPicture clip={clip} className="w-full" />
            <span className="mt-1.5 block font-medium tabular-nums">{clock.timeWithSeconds(clip.startedAt + position)}</span>
            <span className="block truncate text-sm text-muted">{dayLabel(clock.dayOf(clip.startedAt), today)}</span>
          </button>
        </li>
      )))}
    </ul>
  )
}
