import { Bookmark, Check, VideoOff } from 'lucide-react'
import { memo, useState, type MouseEvent } from 'react'
import { NewBadge } from './NewBadge.tsx'
import { thumbnailUrl, type Clip } from './api.ts'
import { durationLabel, type Clock } from './time.ts'
import type { Visit } from './visits.ts'

export interface ClipItemProps {
  visit: Visit
  clock: Clock
  showCamera: boolean
  selected: boolean
  /** It was recorded while the list was open. */
  arrived: boolean
  /** It arrived and hasn't been opened yet. */
  unseen: boolean
  bookmarked: boolean
  /** Whether it is one of those selected. Undefined while clips aren't being selected. */
  picked: boolean | undefined
  onPress: (visit: Visit, event: MouseEvent) => void
  onHold: (visit: Visit) => void
}

/** What a finger that stays on a clip does. Phones announce it as asking for a menu, which would be the picture's own. */
export const holds = (event: MouseEvent, act: () => void) => {
  if ((event.nativeEvent as PointerEvent).pointerType !== 'touch') return
  event.preventDefault()
  act()
}

export function ClipPicture({ clip, durationMs = clip.durationMs, bookmarked = false, picked, className }: { clip: Clip; durationMs?: number; bookmarked?: boolean; picked?: boolean; className: string }) {
  const [noThumbnail, setNoThumbnail] = useState(false)
  return (
    <span className={`relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-surface text-muted ${className}`}>
      {noThumbnail ? (
        <VideoOff aria-hidden className="size-5" />
      ) : (
        <img src={thumbnailUrl(clip)} alt="" loading="lazy" decoding="async" ref={showIfLoaded} onLoad={(event) => showIfLoaded(event.currentTarget)} onError={() => setNoThumbnail(true)} className="size-full object-cover opacity-0 transition-opacity duration-(--calm) data-loaded:opacity-100" />
      )}
      {bookmarked && (
        <span className="absolute top-1 left-1 rounded bg-black/70 p-1 text-white">
          <Bookmark aria-label="Bookmarked" className="size-3 fill-current" />
        </span>
      )}
      {picked !== undefined && (
        <span data-picked={picked || undefined} className="appear absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full border-2 border-white bg-black/35 text-transparent shadow transition-colors duration-(--quick) data-picked:bg-brand-strong data-picked:text-white">
          <Check aria-hidden className="size-3.5" strokeWidth={3.5} />
        </span>
      )}
      <span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 text-xs text-white tabular-nums">{durationLabel(durationMs)}</span>
    </span>
  )
}

// On the element itself: a list of hundreds would otherwise render each row again for its picture.
function showIfLoaded(image: HTMLImageElement | null) {
  if (image?.complete && image.naturalWidth > 0) image.dataset.loaded = ''
}

export const ClipRow = memo(function ClipRow({ visit, clock, showCamera, selected, arrived, unseen, bookmarked, picked, onPress, onHold }: ClipItemProps) {
  const [{ clip }] = visit.parts
  return (
    <li className={`clip-row ${arrived ? 'clip-arrives' : ''}`}>
      <button
        type="button"
        id={`clip-${visit.id}`}
        aria-current={selected || undefined}
        aria-pressed={picked}
        onClick={(event) => onPress(visit, event)}
        onContextMenu={(event) => holds(event, () => onHold(visit))}
        className="flex w-full items-center gap-4 px-4 py-1.5 text-left transition-colors duration-(--quick) hover:bg-surface aria-[current]:bg-surface"
      >
        <ClipPicture key={clip.version} clip={clip} durationMs={visit.durationMs} bookmarked={bookmarked} picked={picked} className="w-34 shrink-0" />
        <span className="min-w-0">
          <span className={`block text-xl font-medium tabular-nums transition-colors duration-(--quick) ${selected ? 'text-brand' : ''}`}>{clock.time(visit.startedAt)}</span>
          {visit.parts.length > 1 && <span className="block text-sm text-muted tabular-nums">until {clock.time(visit.endedAt)}</span>}
          {showCamera && <span className="block truncate text-sm text-muted">{visit.camera}</span>}
        </span>
        {unseen && <NewBadge />}
      </button>
    </li>
  )
})
