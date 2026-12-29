import { useId, useRef } from 'react'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { OVERLAY_TINT, SOLID_PANEL_GLASS } from '@/lib/glassLook'
import { useSolidGlass } from '@/lib/solidGlass'
import type { Clip } from './api.ts'

/** The server refuses longer ones. */
const MAX_LENGTH = 60

export interface NamedBookmark {
  clip: Clip
  position: number
  /** In words. */
  when: string
  label: string
}

interface Props {
  /** Undefined while no bookmark is being named. */
  bookmark: NamedBookmark | undefined
  onClose: () => void
  /** With an empty name, the bookmark goes by its time again. */
  onSave: (bookmark: NamedBookmark, label: string) => void
}

export function NameBookmarkDialog({ bookmark, onClose, onSave }: Props) {
  const solid = useSolidGlass()
  const title = useId()
  // Still written on the dialog while it fades out, and it closes before its form tells what was entered.
  const last = useRef<NamedBookmark>(undefined)
  if (bookmark) last.current = bookmark
  const { when = '', label = '' } = last.current ?? {}
  return (
    <GlassDialog open={bookmark !== undefined} onOpenChange={(next) => !next && onClose()}>
      <GlassDialogContent {...(solid ? SOLID_PANEL_GLASS : { tint: OVERLAY_TINT })}>
        <GlassDialogTitle id={title}>{label ? 'Rename bookmark' : 'Name bookmark'}</GlassDialogTitle>
        <GlassDialogDescription>{when}</GlassDialogDescription>
        <form
          method="dialog"
          onSubmit={(event) => {
            const name = String(new FormData(event.currentTarget).get('label')).trim().replace(/\s+/g, ' ')
            if (last.current && name !== label) onSave(last.current, name)
          }}
        >
          <input
            key={`${when} ${label}`}
            name="label"
            aria-labelledby={title}
            autoFocus
            defaultValue={label}
            onFocus={(event) => event.currentTarget.select()}
            maxLength={MAX_LENGTH}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="done"
            placeholder="What happens here?"
            // 16 px, or iPhones zoom in on it.
            className="mt-3 h-11 w-full rounded-xl bg-foreground/8 px-3.5 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-brand"
          />
          <GlassDialogFooter className="mt-4">
            <GlassDialogClose>Cancel</GlassDialogClose>
            <GlassDialogClose type="submit" variant="solid">Save</GlassDialogClose>
          </GlassDialogFooter>
        </form>
      </GlassDialogContent>
    </GlassDialog>
  )
}
