import { KeyRound, Maximize, TriangleAlert, Unplug, VideoOff, Volume2, VolumeX } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState, type ReactNode } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { GlassActionPill } from '@/components/GlassActionPill'
import { GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass/glass-button-group'
import { useSolidGlass } from '@/lib/solidGlass'
import type { LiveProblem } from './api.ts'
import { FullNotice } from './FullNotice.tsx'
import { FADE_IN, FADE_OUT } from './motion.ts'
import { SOLID_BAR, SOLID_ITEM } from './Player.tsx'
import { SectionPage } from './SectionPage.tsx'
import { useLandscapeFullScreen } from './useLandscapeFullScreen.ts'
import { useLiveView } from './useLiveView.ts'

const PROBLEMS: Record<LiveProblem, { icon: ReactNode; title: string; description: string }> = {
  'camera-unavailable': { icon: <VideoOff />, title: 'The camera is off or offline', description: 'Turn it on in Google Home to watch live.' },
  'access-expired': { icon: <KeyRound />, title: 'Google needs you to sign in again', description: 'Give Clips access to the camera again, then put the new token on the server.' },
  'not-set-up': { icon: <Unplug />, title: 'Live view is not set up', description: 'The README says which Google credentials the server needs.' },
  failed: { icon: <TriangleAlert />, title: 'The live view did not start', description: 'Something went wrong on the way to the camera.' },
}

/** iPhones only let the video itself fill the screen, and by another name. */
type PhoneVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void }

function fillScreen(video: PhoneVideo | null) {
  if (!video) return
  if (video.requestFullscreen) video.requestFullscreen().catch((error: unknown) => console.warn('Could not fill the screen', error))
  else video.webkitEnterFullscreen?.()
}

interface Props {
  onBack?: () => void
}

export function LivePage({ onBack }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const { state, start } = useLiveView(video)
  // Browsers only play by themselves without sound.
  const [muted, setMuted] = useState(true)
  useLandscapeFullScreen(video)
  const playing = state.phase === 'playing'
  const problem = !playing && state.problem ? PROBLEMS[state.problem] : undefined

  return (
    <SectionPage title="Live" onBack={onBack} fitted>
      {problem && (
        <div className="appear grid flex-1">
          <FullNotice {...problem}>
            <GlassActionPill answering={state.phase === 'connecting'} onClick={start} className="h-11 min-w-36 sm:h-9">
              {state.phase === 'connecting' ? 'Checking…' : 'Try again'}
            </GlassActionPill>
            <p className="text-xs text-muted">This page tries again when you come back to it.</p>
          </FullNotice>
        </div>
      )}
      {/* Only hidden, since the live view needs the video before it can play. */}
      <div hidden={problem !== undefined} className="live-room min-h-0 flex-1">
        <div className="live-player mx-auto">
          <div data-playing={playing || undefined} className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black text-white dark:not-data-playing:bg-surface">
            <video ref={video} muted={muted} playsInline aria-label="Live view" data-playing={playing || undefined} className="size-full opacity-0 transition-opacity duration-(--calm) data-playing:opacity-100" />
            <AnimatePresence initial={false}>
              {!playing && (
                <motion.p role="status" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: FADE_IN }} exit={{ opacity: 0, transition: FADE_OUT }} className="absolute inset-0 flex items-center justify-center text-sm text-white/70">
                  <span className="appear-late">Connecting to the camera…</span>
                </motion.p>
              )}
            </AnimatePresence>
          </div>
          <div className="flex min-h-15 items-center gap-1 px-1 py-2 lg:py-4">
            <div className="min-w-0 flex-1">
              <CrossFade phase={playing ? state.camera : 'none'}>
                {playing && (
                  <>
                    <p className="truncate text-lg font-semibold">{state.camera}</p>
                    <p className="flex items-center gap-1.5 text-sm text-muted"><span aria-hidden className="size-2 rounded-full bg-tally" />Live</p>
                  </>
                )}
              </CrossFade>
            </div>
            <LiveActions muted={muted} disabled={!playing} onMutedChange={setMuted} onFillScreen={() => fillScreen(video.current)} />
          </div>
        </div>
      </div>
    </SectionPage>
  )
}

interface LiveActionsProps {
  muted: boolean
  disabled: boolean
  onMutedChange: (muted: boolean) => void
  onFillScreen: () => void
}

function LiveActions({ muted, disabled, onMutedChange, onFillScreen }: LiveActionsProps) {
  const solid = useSolidGlass()
  const soundLabel = muted ? 'Turn sound on' : 'Turn sound off'
  const sound = { 'aria-label': soundLabel, title: soundLabel, disabled, onClick: () => onMutedChange(!muted) }
  const screen = { 'aria-label': 'Full screen', title: 'Full screen', disabled, onClick: onFillScreen }
  const soundIcon = muted ? <VolumeX aria-hidden className="size-5" /> : <Volume2 aria-hidden className="size-5" />
  const screenIcon = <Maximize aria-hidden className="size-4.5" />
  if (solid) {
    return (
      <div role="group" aria-label="Live view" className={SOLID_BAR}>
        <button type="button" {...sound} className={SOLID_ITEM}>{soundIcon}</button>
        <button type="button" {...screen} className={SOLID_ITEM}>{screenIcon}</button>
      </div>
    )
  }
  return (
    <GlassButtonGroup size="lg" aria-label="Live view">
      <GlassButtonGroupItem {...sound} className="w-11 px-0! [&_svg]:size-5!">{soundIcon}</GlassButtonGroupItem>
      <GlassButtonGroupItem {...screen} className="w-11 px-0!">{screenIcon}</GlassButtonGroupItem>
    </GlassButtonGroup>
  )
}
