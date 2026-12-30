import { DialogBackdrop, DialogContent } from '@ui-sdk/react/dialog'
import { AnimatePresence, motion, useIsPresent, useReducedMotion, type Variants } from 'motion/react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { GlassDialog, GlassDialogContent } from '@/components/liquid-glass/glass-dialog'
import { PANEL_GLASS } from '@/lib/glassLook'
import { redrawGlass } from '@/lib/redrawGlass'
import { useSolidGlass } from '@/lib/solidGlass'
import { cn } from '@/lib/utils'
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

interface PanelProps {
  open: boolean
  onClose: () => void
  /** Names itself with a `GlassDialogTitle`, and scrolls by itself. */
  children: ReactNode
}

// Against the kit's own width.
const WINDOW = 'w-[min(54rem,calc(100%-4rem))]! [app-region:no-drag]'
// The kit keeps a little of the sharp picture in its frost. Behind this much text it reads as smudges.
const WINDOW_GLASS = { ...PANEL_GLASS, blur: 28, optics: { ...PANEL_GLASS.optics, frostMix: 1 } }

/** A window over the clips on a large screen, which stay in view around it: the kit's dialog, wide enough for two columns. */
export function CoverPanel({ open, onClose, children }: PanelProps) {
  const chosen = useSolidGlass()
  // Changed only while closed: the look is chosen in this very window, which would otherwise be made anew under the pointer.
  const [solid, setSolid] = useState(chosen)
  if (!open && solid !== chosen) setSolid(chosen)
  const contents = <div data-glass-layer="" className="flex min-h-0 flex-col">{children}</div>
  return (
    <GlassDialog open={open} onOpenChange={(next) => !next && onClose()}>
      {solid ? (
        // The kit's pane draws glass even where it can't be seen through, which is what this look is there to avoid.
        <>
          <DialogBackdrop className="fixed inset-0 m-0 size-auto border-0 bg-black/30 p-0 transition-opacity duration-(--quick) data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <DialogContent className={cn(WINDOW, 'fixed inset-0 m-auto flex h-fit max-h-[calc(100dvh-2rem)] flex-col overflow-clip rounded-[38px] border border-line bg-white p-0 text-foreground shadow-2xl transition-[opacity,scale] duration-(--quick) ease-(--soft) outline-none data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.97] data-[starting-style]:opacity-0 dark:bg-[#1c1c1e]')}>
            {contents}
          </DialogContent>
        </>
      ) : (
        // Not left out of the picture that glass takes of the page, as the kit would have it: glass inside it would show the clips beneath instead.
        <GlassDialogContent {...WINDOW_GLASS} data-glass-skip={undefined} className={cn(WINDOW, 'gap-0! p-0!')}>{contents}</GlassDialogContent>
      )}
    </GlassDialog>
  )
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
