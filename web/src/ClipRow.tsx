import { VideoOff } from 'lucide-react'
import { memo, useState } from 'react'
import { thumbnailUrl, type Clip } from './api.ts'
import { durationLabel, type Clock } from './time.ts'

interface Props {
  clip: Clip
  clock: Clock
  showCamera: boolean
  selected: boolean
  onSelect: (clip: Clip) => void
}

export const ClipRow = memo(function ClipRow({ clip, clock, showCamera, selected, onSelect }: Props) {
  const [noThumbnail, setNoThumbnail] = useState(false)
  const duration = durationLabel(clip.durationMs)
  return (
    <li className="clip-row">
      <button
        type="button"
        id={`clip-${clip.id}`}
        aria-current={selected || undefined}
        onClick={() => onSelect(clip)}
        className="flex w-full items-center gap-4 px-4 py-1.5 text-left hover:bg-surface aria-[current]:bg-surface"
      >
        <span className="relative flex aspect-video w-34 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface text-muted">
          {noThumbnail ? (
            <VideoOff aria-hidden className="size-5" />
          ) : (
            <img src={thumbnailUrl(clip)} alt="" loading="lazy" decoding="async" onError={() => setNoThumbnail(true)} className="size-full object-cover" />
          )}
          <span className="absolute right-1 bottom-1 rounded bg-black/70 px-1 text-xs text-white tabular-nums">{duration}</span>
        </span>
        <span className="min-w-0">
          <span className={`block text-xl font-medium tabular-nums ${selected ? 'text-tally' : ''}`}>{clock.time(clip.startedAt)}</span>
          {showCamera && <span className="block truncate text-sm text-muted">{clip.camera}</span>}
        </span>
      </button>
    </li>
  )
})
