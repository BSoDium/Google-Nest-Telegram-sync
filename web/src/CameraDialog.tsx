import { Video, VideoOff } from 'lucide-react'
import { useRef } from 'react'
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogIcon, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog'
import { OVERLAY_TINT, SOLID_PANEL_GLASS } from '@/lib/glassLook'
import { hapticTick } from '@/lib/haptics'
import { useSolidGlass } from '@/lib/solidGlass'

interface Props {
  /** Whether to turn it on or off. Undefined while there is nothing to ask. */
  asking: boolean | undefined
  onClose: () => void
  onConfirm: (on: boolean) => void
}

/** Asks before the camera is switched: turned on it watches whoever is there, and turned off it misses what happens. */
export function CameraDialog({ asking, onClose, onConfirm }: Props) {
  const solid = useSolidGlass()
  // Still written on the dialog while it fades out.
  const last = useRef(true)
  if (asking !== undefined) last.current = asking
  const on = last.current
  const confirm = () => {
    hapticTick()
    onConfirm(on)
  }
  return (
    <GlassDialog alert open={asking !== undefined} onOpenChange={(next) => !next && onClose()}>
      <GlassDialogContent {...(solid ? SOLID_PANEL_GLASS : { tint: OVERLAY_TINT })}>
        <GlassDialogIcon>{on ? <Video /> : <VideoOff />}</GlassDialogIcon>
        <GlassDialogTitle>{on ? 'Turn the camera on?' : 'Turn the camera off?'}</GlassDialogTitle>
        <GlassDialogDescription>
          {on ? 'It will see, hear and record whoever is there.' : 'Nothing is recorded until it is turned on again.'}
          <span className="mt-2 block">With presence sensing, Google Home may turn it back {on ? 'off when someone comes home' : 'on when everyone leaves'}.</span>
        </GlassDialogDescription>
        <GlassDialogFooter>
          <GlassDialogClose>Cancel</GlassDialogClose>
          <GlassDialogClose variant="solid" onClick={confirm}>{on ? 'Turn on' : 'Turn off'}</GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  )
}
