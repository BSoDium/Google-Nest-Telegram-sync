import { animate, useReducedMotion, type AnimationPlaybackControls } from 'motion/react'
import { useEffect, useRef } from 'react'
import { useStableCallback } from '@/lib/useStableCallback'
import { cn } from '@/lib/utils'

const SCROLL = { duration: 0.3, ease: [0.22, 1, 0.36, 1] } as const
/** How close to an edge the cursor gets before the text moves on. Wider than the fade at the edges, so that it never fades. */
const MARGIN_PX = 28

interface Props {
  value: string
  /** What stands there without a value. */
  fallback: string
  label: string
  maxLength: number
  onChange: (value: string) => void
  className?: string
}

/** Text that can be typed in where it stands, and looks no different then, except that the fallback turns grey. Text that is too long fades at the edges and glides along with the cursor. */
export function EditableTitle({ value, fallback, label, maxLength, onChange, className }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const scroll = useRef({ at: 0, to: 0, selecting: false, run: undefined as AnimationPlaybackControls | undefined })
  const still = useReducedMotion()

  const place = (left: number) => {
    const element = input.current!
    scroll.current.at = left
    element.scrollLeft = left
    element.toggleAttribute('data-more-before', left > 1)
    element.toggleAttribute('data-more-after', left < element.scrollWidth - element.clientWidth - 1)
  }

  /** Brings the cursor into view, or the start of the text once nobody is typing. */
  const follow = useStableCallback(() => {
    const element = input.current
    if (!element) return
    const { current } = scroll
    const most = element.scrollWidth - element.clientWidth
    let to = 0
    if (element === document.activeElement) {
      const cursor = cursorLeft(element)
      to = Math.min(Math.max(current.to, cursor + MARGIN_PX - element.clientWidth), cursor - MARGIN_PX)
    }
    to = Math.max(0, Math.min(to, most))
    if (to === current.to && current.run) return
    current.to = to
    current.run?.stop()
    current.run = undefined
    if (still || Math.abs(to - current.at) < 1) return place(to)
    current.run = animate(current.at, to, { ...SCROLL, onUpdate: place, onComplete: () => void (current.run = undefined) })
  })

  useEffect(() => {
    const element = input.current!
    if (element !== document.activeElement) element.value = value
    follow()
  }, [value, follow])

  useEffect(() => {
    const { current } = scroll
    const resized = new ResizeObserver(follow)
    resized.observe(input.current!)
    void document.fonts.ready.then(follow)
    const release = () => {
      if (!current.selecting) return
      current.selecting = false
      follow()
    }
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, release)
    return () => {
      resized.disconnect()
      current.run?.stop()
      for (const type of ['pointerup', 'pointercancel']) window.removeEventListener(type, release)
    }
  }, [follow])

  return (
    <input
      ref={input}
      type="text"
      aria-label={label}
      title={value || undefined}
      defaultValue={value}
      placeholder={fallback}
      maxLength={maxLength}
      autoComplete="off"
      autoCapitalize="sentences"
      enterKeyHint="done"
      onPointerDown={() => void (scroll.current.selecting = true)}
      onInput={follow}
      onSelect={() => !scroll.current.selecting && follow()}
      // The browser jumps to where the cursor is. This happens before that is drawn, so the text can glide there instead.
      onScroll={(event) => {
        const { current } = scroll
        const left = event.currentTarget.scrollLeft
        if (Math.abs(left - current.at) <= 1) return
        // While the mouse selects text, the browser knows best.
        if (current.selecting) {
          current.run?.stop()
          current.run = undefined
          current.to = left
          return place(left)
        }
        place(current.at)
        follow()
      }}
      onKeyDown={(event) => {
        // Letters are shortcuts everywhere else on the page.
        event.stopPropagation()
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Escape') event.currentTarget.value = value
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
      }}
      onBlur={(event) => {
        const typed = event.currentTarget.value.trim().replace(/\s+/g, ' ')
        event.currentTarget.value = typed
        follow()
        if (typed !== value) onChange(typed)
      }}
      className={cn('editable-title block w-full cursor-text bg-transparent p-0 outline-none placeholder:text-inherit placeholder:opacity-100 placeholder:transition-colors placeholder:duration-(--quick) focus:placeholder:text-muted', className)}
    />
  )
}

let canvas: CanvasRenderingContext2D | null | undefined

/** Where the cursor is, from the start of the text. An input doesn't tell. */
function cursorLeft(element: HTMLInputElement): number {
  canvas ??= document.createElement('canvas').getContext('2d')
  if (!canvas) return 0
  const { font, letterSpacing } = getComputedStyle(element)
  canvas.font = font
  if ('letterSpacing' in canvas) canvas.letterSpacing = letterSpacing === 'normal' ? '0px' : letterSpacing
  const cursor = element.selectionDirection === 'backward' ? element.selectionStart : element.selectionEnd
  return canvas.measureText(element.value.slice(0, cursor ?? 0)).width
}
