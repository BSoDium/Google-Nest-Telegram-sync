import { useLayoutEffect, useRef, type MouseEvent } from 'react'
import type { Clip } from './api.ts'
import { ClipPicture, holds } from './ClipRow.tsx'
import type { Clock } from './time.ts'
import type { Visit } from './visits.ts'

interface Props {
  visit: Visit
  clock: Clock
  /** The clip that is in the player. */
  playing: number | undefined
  bookmarked: ReadonlySet<number>
  picked: ReadonlyMap<number, Clip> | undefined
  onPress: (clips: Clip[], event: MouseEvent) => void
  onHold: (clips: Clip[]) => void
}

/** The single clips of a visit, side by side. */
export function PartStrip({ visit, clock, playing, bookmarked, picked, onPress, onHold }: Props) {
  const list = useRef<HTMLUListElement>(null)

  // Only sideways: the page follows the visit as a whole.
  useLayoutEffect(() => {
    const part = document.getElementById(`part-${playing}`)?.parentElement
    if (!list.current || !part || !list.current.contains(part)) return
    list.current.scrollLeft = part.offsetLeft - list.current.offsetLeft - (list.current.clientWidth - part.offsetWidth) / 2
  }, [playing])

  return (
    <ul ref={list} aria-label="Parts" className="flex snap-x scroll-smooth motion-reduce:scroll-auto scroll-px-4 gap-2 overflow-x-auto px-4 pt-1 pb-3 [scrollbar-width:none]">
      {visit.parts.map(({ clip }) => (
        <li key={`${clip.id}-${clip.version}`} className="w-26 shrink-0 snap-start">
          <button
            type="button"
            id={`part-${clip.id}`}
            aria-current={clip.id === playing || undefined}
            aria-pressed={picked && picked.has(clip.id)}
            onClick={(event) => onPress([clip], event)}
            onContextMenu={(event) => holds(event, () => onHold([clip]))}
            className="press group block w-full text-left [--pressed:0.98]"
          >
            <ClipPicture clip={clip} bookmarked={bookmarked.has(clip.id)} picked={picked && picked.has(clip.id)} className="w-full" />
            <span className="mt-0.5 block text-sm text-muted tabular-nums transition-colors duration-(--quick) group-aria-[current]:font-medium group-aria-[current]:text-brand">{clock.timeWithSeconds(clip.startedAt)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
