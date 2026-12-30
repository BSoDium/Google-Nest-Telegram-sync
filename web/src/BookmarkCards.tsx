import { Bookmark } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { cn } from '@/lib/utils'
import type { BookmarkedClip, Clip } from './api.ts'
import { ClipPicture } from './ClipRow.tsx'
import { EditableTitle } from './EditableTitle.tsx'
import { FADE_IN, FADE_OUT, GLIDE } from './motion.ts'
import { dayLabel, type Clock } from './time.ts'

export type PlayMoment = (clip: Clip, position: number) => void
/** With an empty name, the bookmark goes by its time again. */
export type NameMoment = (clip: Clip, position: number, label: string) => void
export type RemoveMoment = (clip: Clip, position: number) => void

interface Props {
  clips: BookmarkedClip[]
  clock: Clock
  onPlay: PlayMoment
  onName: NameMoment
  onRemove: RemoveMoment
  className: string
}

/** The server refuses longer names. */
const MAX_NAME_LENGTH = 60

/** What stands there without any cards. */
export const NO_BOOKMARKS = 'Nothing here yet. The bookmark button under the video marks the moment that is showing.'

/** A card for each marked moment, which plays the clip from there. The mark on its picture takes it away again. */
export function BookmarkCards({ clips, clock, onPlay, onName, onRemove, className }: Props) {
  const today = clock.dayOf(Date.now())
  return (
    // The list can scroll sideways, which the cards that close a gap have to know.
    <motion.ul layoutScroll className={cn('relative', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        {clips.flatMap((clip) => clip.bookmarks.map((position) => {
          const label = clip.labels[position]
          const time = clock.timeWithSeconds(clip.startedAt + position)
          const day = dayLabel(clock.dayOf(clip.startedAt), today)
          return (
            <motion.li key={`${clip.id}-${position}`} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: FADE_IN }} exit={{ opacity: 0, transition: FADE_OUT }} transition={{ layout: GLIDE }} className="relative">
              <button type="button" aria-label={`Play from ${label || time}`} onClick={() => onPlay(clip, position)} className="press block w-full [--pressed:0.98]">
                <ClipPicture clip={clip} className="w-full" />
              </button>
              <button type="button" aria-label={`Remove the bookmark at ${time}`} title="Remove bookmark" onClick={() => onRemove(clip, position)} className="press group absolute top-1.5 right-1.5 flex size-8 items-center justify-center rounded-full bg-black/60 text-white after:absolute after:-inset-1.5 hover:bg-black/75">
                <Bookmark aria-hidden className="size-4 fill-current transition-[fill] duration-(--quick) group-hover:fill-transparent" />
              </button>
              <EditableTitle value={label ?? ''} fallback={time} label={`Name of the bookmark at ${time}`} maxLength={MAX_NAME_LENGTH} onChange={(name) => onName(clip, position, name)} className="mt-1.5 font-medium" />
              <p className="truncate text-sm text-muted tabular-nums">{label ? `${day}, ${time}` : day}</p>
            </motion.li>
          )
        }))}
      </AnimatePresence>
    </motion.ul>
  )
}
