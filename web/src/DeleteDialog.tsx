import { Trash2 } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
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

interface QuestionProps {
  open: boolean
  title: string
  description: ReactNode
  /** What the button says that changes nothing. */
  keep: string
  onClose: () => void
  /** Rejects when it didn't happen: the slider then returns to its start. */
  onConfirm: () => Promise<void>
}

/** Asks before anything is deleted for good. The answer is a slide, which a stray tap can't give. */
function DeleteQuestion({ open, title, description, keep, onClose, onConfirm }: QuestionProps) {
  const solid = useSolidGlass()
  const confirm = async () => {
    hapticTick()
    await onConfirm()
    hapticTick()
    setTimeout(onClose, CLOSE_AFTER_MS)
  }
  return (
    <GlassDialog alert open={open} onOpenChange={(next) => !next && onClose()}>
      <GlassDialogContent {...(solid ? SOLID_PANEL_GLASS : { tint: OVERLAY_TINT })}>
        <GlassDialogIcon className="text-destructive"><Trash2 /></GlassDialogIcon>
        <GlassDialogTitle>{title}</GlassDialogTitle>
        <GlassDialogDescription>{description}</GlassDialogDescription>
        <div className="-mx-2 mt-2.5 flex flex-col gap-2.5">
          <GlassSlideToConfirm fillClassName="bg-destructive text-white" pendingLabel="Deleting" successLabel="Deleted" errorLabel="Slide to try again" onConfirm={confirm}>
            Slide to delete
          </GlassSlideToConfirm>
          <GlassDialogClose>{keep}</GlassDialogClose>
        </div>
      </GlassDialogContent>
    </GlassDialog>
  )
}

interface ClipProps {
  /** Which clip, in words. Undefined while there is nothing to ask. */
  clip: string | undefined
  onClose: () => void
  onConfirm: () => Promise<void>
}

export function DeleteClipDialog({ clip, onClose, onConfirm }: ClipProps) {
  // Still written on the dialog while it fades out.
  const last = useRef('')
  if (clip) last.current = clip
  return (
    <DeleteQuestion
      open={clip !== undefined}
      title="Delete this clip?"
      description={
        <>
          <span className="block font-medium text-foreground">{last.current}</span>
          It will be deleted from Telegram, the server and the devices that played it, and can't be brought back.
          <span className="mt-2 block">Google Home keeps its own copy until it expires. To remove it sooner, delete the camera's video history there.</span>
        </>
      }
      keep="Keep it"
      onClose={onClose}
      onConfirm={onConfirm}
    />
  )
}

interface Props {
  /** Undefined while there is nothing to ask. */
  deletion: Deletion | undefined
  onClose: () => void
  /** Rejects when it didn't happen: the slider then returns to its start. */
  onConfirm: (deletion: Deletion) => Promise<void>
}

/** For clips that are past the age limit. */
export function DeleteDialog({ deletion, onClose, onConfirm }: Props) {
  // Still written on the dialog while it fades out.
  const last = useRef<Deletion>({ keepDays: null, deletes: 0 })
  if (deletion) last.current = deletion
  const { keepDays, deletes } = last.current
  const one = deletes === 1

  return (
    <DeleteQuestion
      open={deletion !== undefined}
      title={`Delete ${clipCount(deletes)}?`}
      description={<>{one ? 'It is' : 'They are'} older than {keepLabel(keepDays)}. {one ? 'It' : 'They'} will be deleted from Telegram too, and can't be brought back.</>}
      keep={`Keep ${one ? 'it' : 'them'}`}
      onClose={onClose}
      onConfirm={() => onConfirm(last.current)}
    />
  )
}
