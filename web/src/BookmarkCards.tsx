import type { BookmarkedClip, Clip } from './api.ts'
import { ClipPicture } from './ClipRow.tsx'
import { EditableTitle } from './EditableTitle.tsx'
import { dayLabel, type Clock } from './time.ts'

export type PlayMoment = (clip: Clip, position: number) => void
/** With an empty name, the bookmark goes by its time again. */
export type NameMoment = (clip: Clip, position: number, label: string) => void

interface Props {
  clips: BookmarkedClip[]
  clock: Clock
  onPlay: PlayMoment
  onName: NameMoment
  className: string
}

/** The server refuses longer names. */
const MAX_NAME_LENGTH = 60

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
          <li key={`${clip.id}-${position}`}>
            <button type="button" aria-label={`Play from ${label || time}`} onClick={() => onPlay(clip, position)} className="press block w-full [--pressed:0.98]">
              <ClipPicture clip={clip} className="w-full" />
            </button>
            <EditableTitle value={label ?? ''} fallback={time} label={`Name of the bookmark at ${time}`} maxLength={MAX_NAME_LENGTH} onChange={(name) => onName(clip, position, name)} className="mt-1.5 font-medium" />
            <p className="truncate text-sm text-muted tabular-nums">{label ? `${day}, ${time}` : day}</p>
          </li>
        )
      }))}
    </ul>
  )
}
