import { Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogIcon, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { GlassSlideToConfirm } from '@/components/liquid-glass/glass-slide-to-confirm'
import { hapticTick } from '@/lib/haptics'
import { OVERLAY_TINT, SOLID_PANEL_GLASS } from '@/lib/glassLook'
import { useSolidGlass } from '@/lib/solidGlass'
import { clipCount, keepLabel } from './format.ts'

/** Long enough to see that it worked. */
const CLOSE_AFTER_MS = 900

export interface Deletion {
  keepDays: number | null
  deletes: number
}

interface Props {
  /** Undefined while there is nothing to ask. */
  deletion: Deletion | undefined
  onClose: () => void
  /** Rejects when it didn't happen: the slider then returns to its start. */
  onConfirm: (deletion: Deletion) => Promise<void>
}

/** Asks before clips are deleted for good. The answer is a slide, which a stray tap can't give. */
export function DeleteDialog({ deletion, onClose, onConfirm }: Props) {
  const solid = useSolidGlass()
  // Still written on the dialog while it fades out.
  const last = useRef<Deletion>({ keepDays: null, deletes: 0 })
  if (deletion) last.current = deletion
  const { keepDays, deletes } = last.current
  const one = deletes === 1

  const confirm = async () => {
    hapticTick()
    await onConfirm(last.current)
    hapticTick()
    setTimeout(onClose, CLOSE_AFTER_MS)
  }

  return (
    <GlassDialog alert open={deletion !== undefined} onOpenChange={(open) => !open && onClose()}>
      <GlassDialogContent {...(solid ? SOLID_PANEL_GLASS : { tint: OVERLAY_TINT })}>
        <GlassDialogIcon className="text-destructive"><Trash2 /></GlassDialogIcon>
        <GlassDialogTitle>Delete {clipCount(deletes)}?</GlassDialogTitle>
        <GlassDialogDescription>
          {one ? 'It is' : 'They are'} older than {keepLabel(keepDays)}. {one ? 'It' : 'They'} will be deleted from Telegram too, and can't be brought back.
        </GlassDialogDescription>
        <div className="-mx-2 mt-2.5 flex flex-col gap-2.5">
          <GlassSlideToConfirm fillClassName="bg-destructive text-white" pendingLabel="Deleting" successLabel="Deleted" errorLabel="Slide to try again" onConfirm={confirm}>
            Slide to delete
          </GlassSlideToConfirm>
          <GlassDialogClose>Keep {one ? 'it' : 'them'}</GlassDialogClose>
        </div>
      </GlassDialogContent>
    </GlassDialog>
  )
}
