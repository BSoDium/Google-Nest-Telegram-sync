import { VideoOff } from 'lucide-react'
import { memo, useState } from 'react'
import { NewBadge } from './NewBadge.tsx'
import { thumbnailUrl, type Clip } from './api.ts'
import { durationLabel, type Clock } from './time.ts'

interface Props {
  clip: Clip
  clock: Clock
  showCamera: boolean
  selected: boolean
  /** It was recorded while the list was open. */
  arrived: boolean
  /** It arrived and hasn't been opened yet. */
  unseen: boolean
  onSelect: (clip: Clip) => void
}

// On the element itself: a list of hundreds would otherwise render each row again for its picture.
function showIfLoaded(image: HTMLImageElement | null) {
  if (image?.complete && image.naturalWidth > 0) image.dataset.loaded = ''
}

export const ClipRow = memo(function ClipRow({ clip, clock, showCamera, selected, arrived, unseen, onSelect }: Props) {
  const [noThumbnail, setNoThumbnail] = useState(false)
  const duration = durationLabel(clip.durationMs)
  return (
    <li className={`clip-row ${arrived ? 'clip-arrives' : ''}`}>
      <button
        type="button"
        id={`clip-${clip.id}`}
        aria-current={selected || undefined}
        onClick={() => onSelect(clip)}
        className="flex w-full items-center gap-4 px-4 py-1.5 text-left transition-colors duration-(--quick) hover:bg-surface aria-[current]:bg-surface"
      >
        <span className="relative flex aspect-video w-34 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface text-muted">
          {noThumbnail ? (
            <VideoOff aria-hidden className="size-5" />
          ) : (
            <img src={thumbnailUrl(clip)} alt="" loading="lazy" decoding="async" ref={showIfLoaded} onLoad={(event) => showIfLoaded(event.currentTarget)} onError={() => setNoThumbnail(true)} className="size-full object-cover opacity-0 transition-opacity duration-(--calm) data-loaded:opacity-100" />
          )}
          <span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 text-xs text-white tabular-nums">{duration}</span>
        </span>
        <span className="min-w-0">
          <span className={`block text-xl font-medium tabular-nums transition-colors duration-(--quick) ${selected ? 'text-tally' : ''}`}>{clock.time(clip.startedAt)}</span>
          {showCamera && <span className="block truncate text-sm text-muted">{clip.camera}</span>}
        </span>
        {unseen && <NewBadge />}
      </button>
    </li>
  )
})
