import { ArrowUp } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { GlassPill } from '@/components/GlassPill'
import { useAppUpdate } from '@/lib/useAppUpdate'
import { FADE_OUT, NONE } from './motion.ts'

// The kit's toasts come in as a drop does: small, then a little past their size.
const ENTER = { type: 'spring', visualDuration: 0.34, bounce: 0.34 } as const
const START_SCALE = 0.86
const RISE_PX = 8

/** Offers a new version of the app instead of loading it, which would interrupt a clip that is playing. The same pill as in WhatsApp Curtain. */
export function UpdateNotice() {
  const available = useAppUpdate()
  const still = useReducedMotion()
  return (
    <div role="status" data-glass-skip="" className="update-notice pointer-events-none fixed z-40 flex justify-center">
      <AnimatePresence>
        {available && (
          <motion.div
            data-update-available=""
            initial={{ opacity: 0, y: still ? 0 : RISE_PX, scale: still ? 1 : START_SCALE }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: still ? NONE : ENTER }}
            exit={{ opacity: 0, transition: FADE_OUT }}
            className="pointer-events-auto flex max-w-full"
          >
            <GlassPill placement="floating" className="min-h-10 min-w-0 py-1.5 text-sm font-medium">
              <div className="flex min-w-0 items-center gap-2 pr-1.5 pl-2">
                <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-500 text-white">
                  <ArrowUp className="size-4" strokeWidth={2.5} />
                </span>
                <p className="truncate">Update available</p>
                <button type="button" onClick={() => location.reload()} className="press relative ml-1 h-7 shrink-0 rounded-full bg-foreground/8 px-3 text-[0.8rem] font-semibold after:absolute after:-inset-2 hover:bg-foreground/12">
                  Update
                </button>
              </div>
            </GlassPill>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
