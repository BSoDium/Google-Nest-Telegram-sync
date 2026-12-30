import { Trash2 } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogIcon, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { GlassSlideToConfirm } from '@/components/liquid-glass/glass-slide-to-confirm'
import { OVERLAY_TINT, SOLID_PANEL_GLASS, STACKED_TINT } from '@/lib/glassLook'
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
  /** It lies over the window of the settings. */
  stacked?: boolean
  onClose: () => void
  /** Rejects when it didn't happen: the slider then returns to its start. */
  onConfirm: () => Promise<void>
}

/** Asks before anything is deleted for good. The answer is a slide, which a stray tap can't give. */
function DeleteQuestion({ open, title, description, keep, stacked = false, onClose, onConfirm }: QuestionProps) {
  const solid = useSolidGlass()
  const confirm = async () => {
    await onConfirm()
    setTimeout(onClose, CLOSE_AFTER_MS)
  }
  return (
    <GlassDialog alert open={open} onOpenChange={(next) => !next && onClose()}>
      <GlassDialogContent {...(solid ? SOLID_PANEL_GLASS : { tint: stacked ? STACKED_TINT : OVERLAY_TINT })}>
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
  /** Which clip, in words, or how many. Undefined while there is nothing to ask. */
  what: string | number | undefined
  /** How many of them have a bookmark, which should have kept them. */
  bookmarked: number
  onClose: () => void
  onConfirm: () => Promise<void>
}

export function DeleteClipDialog({ what, bookmarked, onClose, onConfirm }: ClipProps) {
  // Still written on the dialog while it fades out.
  const last = useRef<{ what: string | number; bookmarked: number }>({ what: '', bookmarked: 0 })
  if (what !== undefined) last.current = { what, bookmarked }
  const shown = last.current
  const several = typeof shown.what === 'number'
  return (
    <DeleteQuestion
      open={what !== undefined}
      title={typeof shown.what === 'number' ? `Delete ${clipCount(shown.what)}?` : 'Delete this clip?'}
      description={
        <>
          {!several && <span className="block font-medium text-foreground">{shown.what}</span>}
          {shown.bookmarked > 0 && <span className="block font-medium text-foreground">{!several ? 'It has a bookmark.' : shown.bookmarked === 1 ? 'One of them has a bookmark.' : `${shown.bookmarked} of them have a bookmark.`}</span>}
          {several ? 'They' : 'It'} will be deleted from Telegram, the server and the devices that played {several ? 'them' : 'it'}, and can't be brought back.
          <span className="mt-2 block">Google Home keeps its own copy until it expires. To remove it sooner, delete the camera's video history there.</span>
        </>
      }
      keep={several ? 'Keep them' : 'Keep it'}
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
      stacked
      onClose={onClose}
      onConfirm={() => onConfirm(last.current)}
    />
  )
}
