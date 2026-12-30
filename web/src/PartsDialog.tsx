import { Download } from 'lucide-react'
import { useRef } from 'react'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { OVERLAY_TINT, SOLID_PANEL_GLASS } from '@/lib/glassLook'
import { useSolidGlass } from '@/lib/solidGlass'
import { thumbnailUrl, videoUrl, type Clip } from './api.ts'
import { sizeLabel } from './format.ts'
import { clipFileName, downloadVideo } from './shareVideo.ts'
import { durationLabel, type Clock } from './time.ts'
import type { Visit } from './visits.ts'

interface Props {
  /** Undefined while it is closed. */
  visit: Visit | undefined
  clock: Clock
  onClose: () => void
  onPlay: (clip: Clip) => void
}

/** The videos that a long clip was saved as, for whoever wants just one of them. */
export function PartsDialog({ visit, clock, onClose, onPlay }: Props) {
  const solid = useSolidGlass()
  // Still there while the dialog fades out.
  const last = useRef(visit)
  if (visit) last.current = visit
  return (
    <GlassDialog open={visit !== undefined} onOpenChange={(next) => !next && onClose()}>
      <GlassDialogContent {...(solid ? SOLID_PANEL_GLASS : { tint: OVERLAY_TINT })}>
        <GlassDialogTitle>Parts of this clip</GlassDialogTitle>
        <GlassDialogDescription>Long clips are saved on Telegram in parts of about a minute.</GlassDialogDescription>
        <ul className="-mx-2 my-1 max-h-[min(22rem,45dvh)] overflow-y-auto overscroll-contain">
          {last.current?.parts.map(({ clip }) => {
            const time = clock.timeWithSeconds(clip.startedAt)
            return (
              <li key={clip.id} className="flex items-center">
                <button type="button" aria-label={`Play from ${time}`} onClick={() => onPlay(clip)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left transition-colors duration-(--quick) hover:bg-foreground/8">
                  <img src={thumbnailUrl(clip)} alt="" loading="lazy" className="aspect-video w-18 shrink-0 rounded-md bg-surface object-cover" />
                  <span className="min-w-0 tabular-nums">
                    <span className="block font-medium">{time}</span>
                    <span className="block text-sm text-muted">{durationLabel(clip.durationMs)}, {sizeLabel(clip.size)}</span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Download ${time}`}
                  title="Download"
                  onClick={() => void downloadVideo({ url: videoUrl(clip), name: clipFileName(clip.startedAt, clock), size: clip.size, joined: false })}
                  className="press flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-foreground/8"
                >
                  <Download aria-hidden className="size-5" />
                </button>
              </li>
            )
          })}
        </ul>
        <GlassDialogClose>Close</GlassDialogClose>
      </GlassDialogContent>
    </GlassDialog>
  )
}
