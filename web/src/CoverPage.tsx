import { AnimatePresence, motion, useIsPresent, useReducedMotion, type Variants } from 'motion/react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { redrawGlass } from '@/lib/redrawGlass'
import { FADE_IN, FADE_OUT, GLIDE, NONE } from './motion.ts'
import type { Section } from './useSection.ts'

/** Whether the browser has already shown this change, as some do while their back gesture is made. */
type Shown = boolean

const RISE: Variants = {
  closed: (shown: Shown) => ({ opacity: 0, transform: 'translateY(16px)', transition: shown ? NONE : FADE_OUT }),
  open: { opacity: 1, transform: 'translateY(0px)', transition: { default: GLIDE, opacity: FADE_IN }, transitionEnd: { transform: 'none' } },
}
// Tabs of a native app change at once: the new page covers the old one from its first frame, and only its contents soften the cut.
const SWITCH: Variants = {
  closed: { opacity: 0, transition: NONE },
  open: { opacity: 1, transition: NONE },
}
const CONTENTS: Variants = {
  closed: { opacity: 0, transition: NONE },
  open: { opacity: 1, transition: FADE_OUT },
}

interface Props {
  section: Section
  shown: Shown
  isDesktop: boolean
  /** The page has arrived, and hides the clips completely. */
  onCovered: () => void
  /** It has stopped changing. */
  onArrived: () => void
  /** The page of the open section, or nothing for the clips. */
  children: ReactNode
}

/** A page over the clips: changes in place under a phone's tab bar, rises into place on a large screen. */
export function CoverPage({ section, shown, isDesktop, onCovered, onArrived, children }: Props) {
  return (
    <AnimatePresence initial={false} custom={shown}>
      {section !== 'clips' && (
        <Cover key={section} isDesktop={isDesktop} onCovered={onCovered} onArrived={onArrived}>
          {children}
        </Cover>
      )}
    </AnimatePresence>
  )
}

function Cover({ isDesktop, onCovered, onArrived, children }: Pick<Props, 'isDesktop' | 'onCovered' | 'onArrived' | 'children'>) {
  const present = useIsPresent()
  const reducedMotion = useReducedMotion()
  const cover = useRef<HTMLDivElement>(null)
  const rises = isDesktop && !reducedMotion

  // Without an animation to wait for, the clips are covered from the first frame.
  useLayoutEffect(() => {
    if (!rises) onCovered()
  }, [])

  return (
    <motion.div
      ref={cover}
      data-glass-layer=""
      // From the moment it leaves, taps reach what is behind it.
      inert={!present}
      variants={rises ? RISE : SWITCH}
      initial={rises ? 'closed' : 'open'}
      animate="open"
      exit="closed"
      onAnimationComplete={(state) => {
        if (state === 'open' && rises) onCovered()
        redrawGlass(cover.current)
        onArrived()
      }}
      className="fixed inset-0 z-30 overflow-clip bg-background"
    >
      {rises ? children : (
        <motion.div variants={CONTENTS} initial="closed" animate="open" onAnimationComplete={onArrived} className="absolute inset-0">
          {children}
        </motion.div>
      )}
    </motion.div>
  )
}
