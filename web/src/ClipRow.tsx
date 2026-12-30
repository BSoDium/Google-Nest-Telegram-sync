import { Bookmark, Check, ChevronDown, Minus, VideoOff } from 'lucide-react'
import { memo, useState, type MouseEvent, type ReactNode } from 'react'
import { Reveal } from '@/components/Reveal'
import { cn } from '@/lib/utils'
import { NewBadge } from './NewBadge.tsx'
import { thumbnailUrl, type Clip } from './api.ts'
import { durationLabel, type Clock } from './time.ts'
import { clipsOf, type Visit } from './visits.ts'

/** Only some of its clips are selected. */
export type Picked = boolean | 'mixed'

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
  picked: Picked | undefined
  onPress: (clips: Clip[], event: MouseEvent) => void
  onHold: (clips: Clip[]) => void
  /** Shows or hides its single clips. */
  onOpen: (visit: Visit) => void
  /** Its single clips, while they are shown. */
  strip: ReactNode
}

/** What a finger that stays on a clip does. Phones announce it as asking for a menu, which would be the picture's own. */
export const holds = (event: MouseEvent, act: () => void) => {
  if ((event.nativeEvent as PointerEvent).pointerType !== 'touch') return
  event.preventDefault()
  act()
}

export function ClipPicture({ clip, durationMs = clip.durationMs, bookmarked = false, picked, className }: { clip: Clip; durationMs?: number; bookmarked?: boolean; picked?: Picked; className: string }) {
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
          {picked === 'mixed' ? <Minus aria-hidden className="size-3.5" strokeWidth={3.5} /> : <Check aria-hidden className="size-3.5" strokeWidth={3.5} />}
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

/** Says how many clips an entry is made of, and shows them. */
export function PartsButton({ visit, open, onOpen, className }: { visit: Visit; open: boolean; onOpen: (visit: Visit) => void; className?: string }) {
  return (
    <button type="button" aria-expanded={open} title={open ? 'Hide the parts' : 'Show the parts'} onClick={() => onOpen(visit)} className={cn('press flex h-9 shrink-0 items-center gap-1 rounded-full px-2.5 text-sm text-muted tabular-nums hover:bg-foreground/8 hover:text-foreground', className)}>
      {visit.parts.length} parts
      <ChevronDown aria-hidden className={cn('size-4 transition-[rotate] duration-(--calm) ease-(--soft)', open && 'rotate-180')} />
    </button>
  )
}

export const ClipRow = memo(function ClipRow({ visit, clock, showCamera, selected, arrived, unseen, bookmarked, picked, onPress, onHold, onOpen, strip }: ClipItemProps) {
  const [{ clip }] = visit.parts
  const several = visit.parts.length > 1
  return (
    <li className={`clip-row ${arrived ? 'clip-arrives' : ''}`}>
      <div data-current={selected || undefined} className="flex items-center transition-colors duration-(--quick) hover:bg-surface data-current:bg-surface">
        <button
          type="button"
          id={`clip-${visit.id}`}
          aria-current={selected || undefined}
          aria-pressed={picked}
          onClick={(event) => onPress(clipsOf(visit), event)}
          onContextMenu={(event) => holds(event, () => onHold(clipsOf(visit)))}
          className="flex min-w-0 flex-1 items-center gap-4 py-1.5 pl-4 text-left last:pr-4"
        >
          <ClipPicture key={clip.version} clip={clip} durationMs={visit.durationMs} bookmarked={bookmarked} picked={picked} className="w-34 shrink-0" />
          <span className="min-w-0">
            <span className={`block text-xl font-medium tabular-nums transition-colors duration-(--quick) ${selected ? 'text-brand' : ''}`}>{clock.time(visit.startedAt)}</span>
            {several && <span className="block text-sm text-muted tabular-nums">until {clock.time(visit.endedAt)}</span>}
            {showCamera && <span className="block truncate text-sm text-muted">{visit.camera}</span>}
          </span>
          {unseen && <NewBadge />}
        </button>
        {several && <PartsButton visit={visit} open={Boolean(strip)} onOpen={onOpen} className="mr-2" />}
      </div>
      <Reveal show={Boolean(strip)}>{strip}</Reveal>
    </li>
  )
})
