import { KeyRound, Maximize, TriangleAlert, Unplug, VideoOff, Volume2, VolumeX } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass/glass-button-group'
import { useSolidGlass } from '@/lib/solidGlass'
import type { LiveProblem } from './api.ts'
import { FactList } from './ClipFacts.tsx'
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

interface LiveViewProps {
  /** On a large screen: what else is known, besides the resolution. */
  facts?: [string, string | undefined][]
  /** The picture came or went. Whoever listens says that it is live. */
  onAirChange?: (onAir: boolean) => void
}

/** The live picture with what is known about it below. Whatever happens, it keeps its place: waiting and problems are shown where the picture would be. */
export function LiveView({ facts, onAirChange }: LiveViewProps) {
  const video = useRef<HTMLVideoElement>(null)
  const { state, start } = useLiveView(video)
  // Browsers only play by themselves without sound.
  const [muted, setMuted] = useState(true)
  useLandscapeFullScreen(video)
  const playing = state.phase === 'playing'
  const problem = state.phase !== 'playing' ? state.problem : undefined
  const [resolution, setResolution] = useState<string>()

  useEffect(() => {
    onAirChange?.(playing)
    return () => onAirChange?.(false)
  }, [playing, onAirChange])

  return (
    <div className="live-player mx-auto">
      <div className="live-screen player-screen relative aspect-video w-full overflow-hidden rounded-2xl bg-neutral-950 text-white dark:bg-surface">
        <video ref={video} muted={muted} playsInline onResize={({ currentTarget: { videoWidth, videoHeight } }) => setResolution(videoWidth ? `${videoWidth} × ${videoHeight}` : undefined)} aria-label="Live view" data-playing={playing || undefined} className="size-full bg-black opacity-0 transition-opacity duration-(--calm) data-playing:opacity-100" />
        <AnimatePresence initial={false}>
          {!playing && (
            <motion.div key={problem ?? 'connecting'} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: FADE_IN }} exit={{ opacity: 0, transition: FADE_OUT }} className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-balance">
              {problem ? <LiveNotice {...PROBLEMS[problem]} retrying={state.phase === 'connecting'} onRetry={start} /> : <Connecting />}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="player-caption flex min-h-15 items-center gap-1 px-1 py-2 lg:px-0">
        <div className="min-w-0 flex-1">
          <CrossFade phase={playing ? state.camera : problem ? 'problem' : 'connecting'}>
            <p className="truncate text-lg font-semibold lg:text-xl">{playing ? state.camera : 'Live view'}</p>
            <p className="flex items-center gap-1.5 text-sm text-muted">
              {playing && !onAirChange && <span aria-hidden className="size-2 rounded-full bg-tally" />}
              {playing ? (onAirChange ? 'Happening now' : 'Live') : problem ? 'Tries again when you come back' : 'Connecting'}
            </p>
          </CrossFade>
        </div>
        {facts && <FactList facts={[...facts, ['Resolution', (playing && resolution) || '–']]} />}
        <LiveActions muted={muted} disabled={!playing} onMutedChange={setMuted} onFillScreen={() => fillScreen(video.current)} />
      </div>
    </div>
  )
}

/** The camera of the icon, with its ring closing in on a connection. */
function Connecting() {
  return (
    <div role="status" className="appear-late flex flex-col items-center gap-3 text-sm">
      <svg aria-hidden viewBox="0 0 48 48" className="size-12" fill="none" strokeWidth="4" strokeLinecap="round">
        <circle cx="24" cy="24" r="20" className="stroke-white/15" />
        <circle cx="24" cy="24" r="20" pathLength="100" strokeDasharray="28 72" className="live-ring stroke-[#5b9bff]" />
        <circle cx="24" cy="24" r="6" className="live-lens fill-white" />
      </svg>
      <p>Connecting to the camera</p>
      <p className="live-slow -mt-2 text-white/60">It is taking a little longer than usual</p>
    </div>
  )
}

function LiveNotice({ icon, title, description, retrying, onRetry }: (typeof PROBLEMS)[LiveProblem] & { retrying: boolean; onRetry: () => void }) {
  return (
    <>
      <div role="alert" className="flex max-w-sm flex-col items-center">
        <span aria-hidden className="mb-2 text-white/60 [&_svg]:size-7">{icon}</span>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-sm text-white/70">{description}</p>
      </div>
      <button type="button" disabled={retrying} onClick={onRetry} className="press mt-3 h-9 min-w-28 rounded-full bg-white/15 px-4 text-sm font-semibold hover:bg-white/22 disabled:opacity-70">
        {retrying ? 'Checking…' : 'Try again'}
      </button>
    </>
  )
}

/** Live view on a phone. */
export function LivePage({ onBack }: { onBack?: () => void }) {
  return (
    <SectionPage title="Live" onBack={onBack} fitted>
      <div className="live-room min-h-0 flex-1">
        <LiveView />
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
