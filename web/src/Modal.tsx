import { AnimatePresence, motion, useDragControls, useIsPresent, type PanInfo, type Variants } from 'motion/react'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { cn } from '@/lib/utils'
import { FADE_IN, FADE_OUT, GLIDE, GLIDE_AWAY, POP, SHEET_DISMISS, SHEET_RETURN } from './motion.ts'

const SCRIM: Variants = {
  closed: { opacity: 0, transition: FADE_OUT },
  open: { opacity: 1, transition: FADE_IN },
}
const DIALOG: Variants = {
  closed: { opacity: 0, scale: 0.94, transition: FADE_OUT },
  open: { opacity: 1, scale: 1, transition: { default: POP, opacity: FADE_IN } },
}
const SHEET: Variants = {
  closed: { y: '100%', transition: GLIDE_AWAY },
  open: { y: 0, transition: GLIDE },
}

interface Props {
  onClose: () => void
  label?: string
  labelledBy?: string
  className?: string
  /** With a header it is a sheet at the bottom of a phone, which the header can drag down to close. */
  header?: ReactNode
  children: ReactNode
}

export function Modal({ open, ...props }: Props & { open: boolean }) {
  return createPortal(<AnimatePresence>{open && <Surface {...props} />}</AnimatePresence>, document.body)
}

function Surface({ onClose, label, labelledBy, className, header, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const present = useIsPresent()
  const drag = useDragControls()
  const roomy = useMediaQuery('(min-width: 40rem)')
  const sheet = header !== undefined && !roomy

  // Closed as soon as it starts to leave, so that the page beneath has the focus and answers taps again. It only looks open until it is gone.
  useLayoutEffect(() => {
    const element = dialog.current
    if (!present || !element) return
    element.showModal()
    return () => element.close()
  }, [present])

  const letGo = (_event: PointerEvent, { offset, velocity }: PanInfo) => {
    const height = panel.current?.offsetHeight ?? Infinity
    if (offset.y > height * SHEET_DISMISS.share || (offset.y > 0 && velocity.y > SHEET_DISMISS.speed)) onClose()
  }

  return (
    <motion.dialog
      ref={dialog}
      aria-label={label}
      aria-labelledby={labelledBy}
      data-glass-skip=""
      inert={!present}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // Browsers may close it without asking. Not when it was closed here and has been opened again since.
      onClose={() => !dialog.current?.open && onClose()}
      initial="closed"
      animate="open"
      exit="closed"
      className={cn('fixed inset-0 z-50 m-0 flex h-dvh max-h-none w-full max-w-none flex-col items-center overflow-clip bg-transparent p-0 text-foreground backdrop:bg-transparent', sheet ? 'justify-end' : 'justify-center')}
    >
      <motion.div aria-hidden variants={SCRIM} onClick={onClose} className="absolute inset-0 bg-black/55" />
      <motion.div
        ref={panel}
        key={sheet ? 'sheet' : 'dialog'}
        variants={sheet ? SHEET : DIALOG}
        drag={sheet ? 'y' : false}
        dragControls={drag}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 1 }}
        dragMomentum={false}
        dragTransition={SHEET_RETURN}
        onDragEnd={letGo}
        className={cn('relative bg-background', className)}
      >
        {header && (
          <div onPointerDown={(event) => sheet && drag.start(event)} className="relative shrink-0 max-sm:touch-none max-sm:select-none">
            <span aria-hidden className="absolute top-1.5 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-foreground/20 sm:hidden" />
            {header}
          </div>
        )}
        {children}
      </motion.div>
    </motion.dialog>
  )
}
