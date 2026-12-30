import { memo } from 'react'
import { ClipPicture, holds, PartsButton, type ClipItemProps } from './ClipRow.tsx'
import { NewBadge } from './NewBadge.tsx'
import { clipsOf } from './visits.ts'

export const ClipTile = memo(function ClipTile({ visit, clock, showCamera, selected, arrived, unseen, bookmarked, picked, onPress, onHold, onOpen, strip }: ClipItemProps) {
  const [{ clip }] = visit.parts
  const several = visit.parts.length > 1
  return (
    <>
      <li className={`clip-tile relative ${arrived ? 'appear' : ''}`}>
        <button
          type="button"
          id={`clip-${visit.id}`}
          aria-current={selected || undefined}
          aria-pressed={picked}
          onClick={(event) => onPress(clipsOf(visit), event)}
          onContextMenu={(event) => holds(event, () => onHold(clipsOf(visit)))}
          className="group block w-full rounded-xl p-2 text-left transition-colors duration-(--quick) hover:bg-surface aria-[current]:bg-brand/12"
        >
          <ClipPicture key={clip.version} clip={clip} durationMs={visit.durationMs} bookmarked={bookmarked} picked={picked} className="w-full" />
          <span className={`flex h-7 items-end gap-2 px-0.5 ${several ? 'pr-20' : ''}`}>
            <span className="font-medium whitespace-nowrap tabular-nums transition-colors duration-(--quick) group-aria-[current]:text-brand">
              {clock.time(visit.startedAt)}
            </span>
            {showCamera && <span className="truncate text-sm text-muted">{visit.camera}</span>}
            {unseen && <NewBadge />}
          </span>
        </button>
        {several && <PartsButton visit={visit} open={Boolean(strip)} onOpen={onOpen} className="absolute right-1.5 bottom-1.5 h-7 gap-0.5 px-1 text-xs" />}
      </li>
      {strip && <li className="appear col-span-full -mx-2">{strip}</li>}
    </>
  )
})
