import { AnimatePresence, motion, useIsPresent, useReducedMotion, type Variants } from 'motion/react'
import { useRef, type ReactNode } from 'react'
import { redrawGlass } from '@/lib/redrawGlass'
import { FADE_IN, FADE_OUT, GLIDE, GLIDE_AWAY, NONE } from './motion.ts'

/** Whether the browser has already shown this change, as some do while their back gesture is made. */
type Shown = boolean

// Written as `transform` rather than `x`, which lets the browser move the pages by itself while the settings are being built.
const SLIDE: Variants = {
  closed: (shown: Shown) => ({ transform: 'translateX(100%)', transition: shown ? NONE : GLIDE_AWAY }),
  open: { transform: 'translateX(0%)', transition: GLIDE, transitionEnd: { transform: 'none' } },
}
const RISE: Variants = {
  closed: (shown: Shown) => ({ opacity: 0, transform: 'translateY(16px)', transition: shown ? NONE : FADE_OUT }),
  open: { opacity: 1, transform: 'translateY(0px)', transition: { default: GLIDE, opacity: FADE_IN }, transitionEnd: { transform: 'none' } },
}
const FADE: Variants = {
  closed: (shown: Shown) => ({ opacity: 0, transition: shown ? NONE : FADE_OUT }),
  open: { opacity: 1, transition: FADE_IN },
}
const BEHIND: Variants = {
  open: (shown: Shown) => ({ transform: 'translateX(0%)', transition: shown ? NONE : GLIDE_AWAY, transitionEnd: { transform: 'none' } }),
  covered: { transform: 'translateX(-20%)', transition: GLIDE },
  still: { transform: 'none', transition: NONE },
}

interface Props {
  open: boolean
  shown: Shown
  isDesktop: boolean
  children: ReactNode
}

/** A page over the clips: slides in from the side on a phone, rises into place on a large screen. */
export function CoverPage({ open, shown, ...props }: Props) {
  return (
    <AnimatePresence initial={false} custom={shown}>
      {open && <Cover {...props} />}
    </AnimatePresence>
  )
}

function Cover({ isDesktop, children }: Pick<Props, 'isDesktop' | 'children'>) {
  const cover = useRef<HTMLDivElement>(null)
  const present = useIsPresent()
  const reducedMotion = useReducedMotion()
  const slides = !isDesktop && !reducedMotion
  return (
    <motion.div
      ref={cover}
      data-glass-skip=""
      // From the moment it leaves, taps reach the clips.
      inert={!present}
      initial="closed"
      animate="open"
      exit="closed"
      onAnimationComplete={() => redrawGlass(cover.current)}
      className="fixed inset-0 z-30 overflow-clip"
    >
      {slides && <motion.div aria-hidden variants={FADE} className="absolute inset-0 bg-black/40" />}
      <motion.div variants={slides ? SLIDE : reducedMotion ? FADE : RISE} className="absolute inset-0">
        {children}
      </motion.div>
    </motion.div>
  )
}

/** The clips, which step aside for a page that slides over them. */
export function PageBehind({ covered, shown, isDesktop, className, children }: { covered: boolean; shown: Shown; isDesktop: boolean; className: string; children: ReactNode }) {
  const page = useRef<HTMLElement>(null)
  const reducedMotion = useReducedMotion()
  return (
    <motion.main
      ref={page}
      inert={covered}
      custom={shown}
      variants={BEHIND}
      initial={false}
      animate={isDesktop || reducedMotion ? 'still' : covered ? 'covered' : 'open'}
      onAnimationComplete={() => redrawGlass(page.current)}
      className={className}
    >
      {children}
    </motion.main>
  )
}
