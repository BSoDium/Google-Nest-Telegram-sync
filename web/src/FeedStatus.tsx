import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useElementSize } from '@/lib/useElementSize'
import { cn } from '@/lib/utils'
import { FADE_IN, FADE_OUT } from './motion.ts'

interface Props {
  /** Day and time of the clip that is shown. */
  when: string
  /** Live view is shown instead. */
  live: boolean
  /** Its picture is there. */
  onAir: boolean
  onLive: () => void
}

const CAPSULE = 'h-8 overflow-clip rounded-full border border-white/15 bg-black/45 text-sm font-medium text-white backdrop-blur-xl backdrop-saturate-150'

/** In the corner of the video: when the clip is from, with the way back to live view beside it. Both shrink into one capsule that says so while it is live. */
export function FeedStatus({ when, live, onAir, onLive }: Props) {
  const status = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  // The button is gone while live, and with it the focus.
  useEffect(() => {
    if (live && document.activeElement === button.current) status.current?.focus({ preventScroll: true })
  }, [live])

  return (
    <div className="flex max-w-full">
      <div ref={status} role="status" tabIndex={-1} className={cn(CAPSULE, 'min-w-0 outline-none')}>
        <Glide>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={live ? 'live' : when}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: FADE_IN }}
              exit={{ opacity: 0, transition: FADE_OUT }}
              className="flex h-7.5 items-center gap-2 px-3 whitespace-nowrap tabular-nums"
            >
              {live && (
                <span aria-hidden className="relative size-2">
                  <span className={cn('absolute inset-0 rounded-full bg-white/55 transition-[background-color] duration-(--calm)', onAir && 'bg-tally')} />
                  {onAir && <span className="live-pulse absolute inset-0 rounded-full bg-tally" />}
                </span>
              )}
              {live ? 'Live' : when}
            </motion.span>
          </AnimatePresence>
        </Glide>
      </div>
      <button
        ref={button}
        type="button"
        aria-hidden={live}
        tabIndex={live ? -1 : undefined}
        onClick={onLive}
        data-away={live || undefined}
        className={cn(CAPSULE, 'to-live shrink-0 hover:bg-black/65')}
      >
        <Glide away={live}>
          <span className="flex h-7.5 items-center gap-2 px-3 whitespace-nowrap">
            <span aria-hidden className="size-2 rounded-full bg-white/55" />
            Back to live
          </span>
        </Glide>
      </button>
    </div>
  )
}

/** As wide as what is in it, and glides to that width when it changes. */
function Glide({ away = false, children }: { away?: boolean; children: ReactNode }) {
  const [contents, size] = useElementSize()
  return (
    <span className="relative block max-w-full transition-[width] duration-(--calm) ease-(--soft)" style={{ width: away ? 0 : size?.width }}>
      <span ref={contents} className="relative block w-max">{children}</span>
    </span>
  )
}
