import { memo } from 'react'
import { ClipPicture, holds, type ClipItemProps } from './ClipRow.tsx'
import { NewBadge } from './NewBadge.tsx'

export const ClipTile = memo(function ClipTile({ visit, clock, showCamera, selected, arrived, unseen, bookmarked, picked, onPress, onHold }: ClipItemProps) {
  const [{ clip }] = visit.parts
  return (
    <li className={`clip-tile ${arrived ? 'appear' : ''}`}>
      <button
        type="button"
        id={`clip-${visit.id}`}
        aria-current={selected || undefined}
        aria-pressed={picked}
        onClick={(event) => onPress(visit, event)}
        onContextMenu={(event) => holds(event, () => onHold(visit))}
        className="group block w-full rounded-xl p-2 text-left transition-colors duration-(--quick) hover:bg-surface aria-[current]:bg-brand/12"
      >
        <ClipPicture key={clip.version} clip={clip} durationMs={visit.durationMs} bookmarked={bookmarked} picked={picked} className="w-full" />
        <span className="flex h-7 items-end gap-2 px-0.5">
          <span className="font-medium tabular-nums transition-colors duration-(--quick) group-aria-[current]:text-brand">{clock.time(visit.startedAt)}</span>
          {showCamera && <span className="truncate text-sm text-muted">{visit.camera}</span>}
          {unseen && <NewBadge />}
        </span>
      </button>
    </li>
  )
})
