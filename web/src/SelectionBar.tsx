import { Trash2, X } from 'lucide-react'
import { GlassPill } from '@/components/GlassPill'

interface Props {
  count: number
  /** Undefined while Telegram, which has the clips, is not connected. */
  onDelete: (() => void) | undefined
  onCancel: () => void
}

/** What can be done with the selected clips. Takes the place of a phone's tab bar, and floats over the clips on a large screen. */
export function SelectionBar({ count, onDelete, onCancel }: Props) {
  return (
    <GlassPill role="toolbar" aria-label="Selected clips" placement="floating" className="appear h-[62px] w-full max-w-88 justify-between gap-2 px-2.5">
      <button type="button" data-glass-skip="" aria-label="Stop selecting" onClick={onCancel} className="press relative flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-foreground/8">
        <X aria-hidden className="size-5" />
      </button>
      <p role="status" className="relative min-w-0 truncate text-[15px] font-medium tabular-nums">{count ? `${count} selected` : 'Select clips'}</p>
      <button type="button" data-glass-skip="" disabled={!count || !onDelete} onClick={onDelete} className="press relative flex h-11 shrink-0 items-center gap-2 rounded-full px-3.5 text-[15px] font-medium text-destructive hover:bg-destructive/10 disabled:opacity-40">
        <Trash2 aria-hidden className="size-4.5" />
        Delete
      </button>
    </GlassPill>
  )
}
