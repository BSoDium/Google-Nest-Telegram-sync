import { Maximize, Volume2, VolumeX } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass/glass-button-group'
import { useSolidGlass } from '@/lib/solidGlass'
import { FADE_IN, FADE_OUT } from './motion.ts'
import { SOLID_BAR, SOLID_ITEM } from './Player.tsx'
import { SectionPage } from './SectionPage.tsx'
import { useLandscapeFullScreen } from './useLandscapeFullScreen.ts'
import { useLiveView, type LiveState } from './useLiveView.ts'

type Problem = Extract<LiveState, { phase: 'stopped' }>['problem']

const PROBLEMS: Record<Problem, { title: string; advice: string }> = {
  'camera-unavailable': { title: 'The camera is off or offline', advice: 'Turn it on in Google Home to watch live.' },
  'access-expired': { title: 'Google wants you to sign in again', advice: 'Give Clips access to the camera again, then put the new token on the server.' },
  'not-set-up': { title: 'Live view is not set up', advice: 'The README says which Google credentials the server needs.' },
  unreachable: { title: "The server can't be reached", advice: 'Check that Tailscale is on.' },
  failed: { title: 'The live view did not start', advice: 'The reason is in the log of the server or of this browser.' },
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
  const problem = state.phase === 'stopped' ? PROBLEMS[state.problem] : undefined

  return (
    <SectionPage title="Live" onBack={onBack} roomy>
      <div className="player w-full wide:mx-auto">
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black text-white">
          <video ref={video} muted={muted} playsInline aria-label="Live view" data-playing={playing || undefined} className="size-full opacity-0 transition-opacity duration-(--calm) data-playing:opacity-100" />
          <AnimatePresence initial={false}>
            {!playing && (
              <motion.div key={problem?.title ?? 'connecting'} role="status" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: FADE_IN }} exit={{ opacity: 0, transition: FADE_OUT }} className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
                {problem ? (
                  <>
                    <div>
                      <p className="font-semibold">{problem.title}</p>
                      <p className="mt-1 text-sm text-white/70">{problem.advice}</p>
                    </div>
                    <button type="button" onClick={start} className="press rounded-full bg-white px-4 py-2 text-sm font-medium text-black">Try again</button>
                  </>
                ) : (
                  <p className="appear-late text-sm text-white/70">Connecting to the camera…</p>
                )}
              </motion.div>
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
