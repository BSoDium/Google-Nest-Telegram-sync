import { memo } from 'react'
import { ClipPicture, type ClipItemProps } from './ClipRow.tsx'
import { NewBadge } from './NewBadge.tsx'

export const ClipTile = memo(function ClipTile({ clip, clock, showCamera, selected, arrived, unseen, bookmarked, onSelect }: ClipItemProps) {
  return (
    <li className={`clip-tile ${arrived ? 'appear' : ''}`}>
      <button
        type="button"
        id={`clip-${clip.id}`}
        aria-current={selected || undefined}
        onClick={() => onSelect(clip)}
        className="group block w-full rounded-xl p-2 text-left transition-colors duration-(--quick) hover:bg-surface aria-[current]:bg-brand/12"
      >
        <ClipPicture clip={clip} bookmarked={bookmarked} className="w-full" />
        <span className="flex h-7 items-end gap-2 px-0.5">
          <span className="font-medium tabular-nums transition-colors duration-(--quick) group-aria-[current]:text-brand">{clock.time(clip.startedAt)}</span>
          {showCamera && <span className="truncate text-sm text-muted">{clip.camera}</span>}
          {unseen && <NewBadge />}
        </span>
      </button>
    </li>
  )
})
