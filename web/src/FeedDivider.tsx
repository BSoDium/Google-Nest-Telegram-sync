import { GripVertical } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { redrawGlass } from '@/lib/redrawGlass'
import { readFeedShare, saveFeedShare } from './preferences.ts'

const HALF = 0.5
const KEY_STEP = 0.02

/** Neither side gets narrower than this. The styles hold to the same limit when the window shrinks. */
const leastShare = (grid: HTMLElement) => {
  const least = parseFloat(getComputedStyle(grid).getPropertyValue('--least')) * parseFloat(getComputedStyle(document.documentElement).fontSize)
  return Math.min(HALF, (least + gapOf(grid) / 2) / grid.clientWidth)
}
const gapOf = (grid: HTMLElement) => parseFloat(getComputedStyle(grid).gridTemplateColumns.split(' ')[1])

/** Between the clips and the video: dragged to give one of them more room, pressed twice for half each. */
export function FeedDivider() {
  const handle = useRef<HTMLDivElement>(null)
  const grab = useRef(0)
  const [share, setShare] = useState(readFeedShare)
  const [held, setHeld] = useState(false)

  useLayoutEffect(() => {
    handle.current!.parentElement!.style.setProperty('--share', String(share))
  }, [share])

  const change = (next: number) => {
    const least = leastShare(handle.current!.parentElement!)
    const kept = Math.min(1 - least, Math.max(least, next))
    setShare(kept)
    return kept
  }
  const settle = (final: number) => {
    saveFeedShare(final)
    requestAnimationFrame(() => redrawGlass(handle.current?.parentElement ?? null))
  }

  const shareAt = (x: number) => {
    const { right, width } = handle.current!.parentElement!.getBoundingClientRect()
    return (right - x) / width
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const next = { ArrowLeft: share + KEY_STEP, ArrowRight: share - KEY_STEP, Home: 1, End: 0, Enter: HALF }[event.key]
    if (next === undefined) return
    event.preventDefault()
    settle(change(next))
  }
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    // What is held stays under the pointer, wherever it was taken.
    grab.current = share - shareAt(event.clientX)
    setHeld(true)
  }

  return (
    <div
      ref={handle}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Width of the video"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      title="Drag to resize, double-click for half"
      data-held={held || undefined}
      onKeyDown={onKeyDown}
      onDoubleClick={() => settle(change(HALF))}
      onPointerDown={onPointerDown}
      onPointerMove={(event) => held && change(shareAt(event.clientX) + grab.current)}
      onLostPointerCapture={() => {
        setHeld(false)
        settle(share)
      }}
      // Beside the scroll bar of the clips, not over it, and as far from the clips as from the video.
      className="group relative z-10 mx-4 flex cursor-col-resize touch-none items-center justify-center rounded-full select-none"
    >
      {/* A line all the way down parts the two sides. The grip alone looked like it belonged to the title beside it. */}
      <span aria-hidden className="absolute inset-y-0 w-px bg-linear-to-b from-transparent via-line via-10% to-transparent transition-colors duration-(--quick) group-hover:via-foreground/30 group-data-held:via-brand" />
      <span aria-hidden className="relative flex h-9 w-3.5 items-center justify-center rounded-full border border-line bg-background text-muted transition-[scale,color,background-color,border-color] duration-(--quick) ease-(--soft) group-hover:scale-115 group-hover:text-foreground group-data-held:scale-115 group-data-held:border-brand-strong group-data-held:bg-brand-strong group-data-held:text-white">
        <GripVertical className="size-3" />
      </span>
    </div>
  )
}
