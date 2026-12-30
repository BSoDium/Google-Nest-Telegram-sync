import { KeyRound, Maximize, Mic, TriangleAlert, Unplug, Volume2, VolumeX } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass/glass-button-group'
import { useSolidGlass } from '@/lib/solidGlass'
import { cn } from '@/lib/utils'
import type { Camera, LiveProblem } from './api.ts'
import { CameraDialog } from './CameraDialog.tsx'
import { CameraIcon } from './CameraIcon.tsx'
import { CameraScene, type CameraMood } from './CameraScene.tsx'
import { FactList } from './ClipFacts.tsx'
import { FADE_IN, FADE_OUT } from './motion.ts'
import { SOLID_BAR, SOLID_ITEM } from './Player.tsx'
import { SectionPage } from './SectionPage.tsx'
import { useCameraSwitch } from './useCameraSwitch.ts'
import { useLandscapeFullScreen } from './useLandscapeFullScreen.ts'
import { useLiveView } from './useLiveView.ts'
import { useTalk } from './useTalk.ts'

interface Notice {
  /** A drawing of the camera, where it is about the camera itself. */
  icon: ReactNode | { mood: CameraMood }
  title: string
  description: string
}

const PROBLEMS: Record<LiveProblem, Notice> = {
  'camera-unavailable': { icon: { mood: 'off' }, title: 'The camera is off or offline', description: 'Turn it on in Google Home to watch live.' },
  'access-expired': { icon: <KeyRound />, title: 'Google needs you to sign in again', description: 'Give Clips access to the camera again, then put the new token on the server.' },
  'not-set-up': { icon: <Unplug />, title: 'Live view is not set up', description: 'The README says which Google credentials the server needs.' },
  failed: { icon: <TriangleAlert />, title: 'The live view did not start', description: 'Something went wrong on the way to the camera.' },
}

const CAMERA_OFF: Notice = { icon: { mood: 'off' }, title: 'The camera is off', description: 'Nothing is recorded until it is turned on.' }
const CAMERA_WAKING: Notice = { icon: { mood: 'waking' }, title: 'The camera is not ready yet', description: 'Google says that it is on. Try again in a moment.' }
const CAMERA_OFFLINE: Notice = { icon: { mood: 'offline' }, title: 'The camera is offline', description: 'Check that it has power and Wi-Fi.' }

/** Google's live view doesn't tell off from offline, but the camera's state does. */
function noticeFor(problem: LiveProblem, camera: Camera): Notice {
  if (problem !== 'camera-unavailable') return PROBLEMS[problem]
  if (camera.state === 'offline') return CAMERA_OFFLINE
  if (camera.state === 'on') return CAMERA_WAKING
  return camera.state === 'off' && camera.canSwitch ? CAMERA_OFF : PROBLEMS[problem]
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
  const { state, start, halt, send } = useLiveView(video)
  const { talk, start: startTalking, stop: stopTalking } = useTalk(state, send)
  const { camera, turning, warming, turn } = useCameraSwitch(state, start, halt)
  /** What is being asked about: on or off. */
  const [asking, setAsking] = useState<boolean>()
  // Browsers only play by themselves without sound.
  const [muted, setMuted] = useState(true)
  useLandscapeFullScreen(video)
  const playing = state.phase === 'playing'
  const problem = state.phase !== 'playing' && !warming ? state.problem : undefined
  const notice = problem && noticeFor(problem, camera)
  const [resolution, setResolution] = useState<string>()

  const onTalk = () => {
    if (talk !== 'off') return stopTalking()
    // To hear the answer.
    setMuted(false)
    void startTalking()
  }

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
            <motion.div key={notice?.title ?? 'connecting'} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: FADE_IN }} exit={{ opacity: 0, transition: FADE_OUT }} className="notice-room absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-balance">
              {notice ? (
                <LiveNotice {...notice} retrying={state.phase === 'connecting'} onRetry={start} turningOn={turning === true} onTurnOn={notice === CAMERA_OFF ? () => setAsking(true) : undefined} />
              ) : (
                <Connecting />
              )}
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
              {turning === false ? 'Turning off…' : talk === 'on' ? 'Talking' : playing ? (onAirChange ? 'Happening now' : 'Live') : problem ? 'Not connected' : 'Connecting'}
            </p>
          </CrossFade>
        </div>
        {facts && <FactList facts={[...facts, ['Resolution', (playing && resolution) || '–']]} />}
        <LiveActions muted={muted} disabled={!playing} onMutedChange={setMuted} onFillScreen={() => fillScreen(video.current)} camera={camera} turning={turning !== undefined} onTurn={setAsking} canTalk={!playing || state.canTalk} talk={talk} onTalk={onTalk} />
      </div>
      <CameraDialog asking={asking} onClose={() => setAsking(undefined)} onConfirm={(on) => void turn(on)} />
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

const isScene = (icon: Notice['icon']): icon is { mood: CameraMood } => typeof icon === 'object' && icon !== null && 'mood' in icon

const NOTICE_BUTTON = 'press h-9 min-w-28 rounded-full px-4 text-sm font-semibold disabled:opacity-70'

interface LiveNoticeProps extends Notice {
  retrying: boolean
  onRetry: () => void
  turningOn: boolean
  /** Undefined where the camera can't be turned on from here. */
  onTurnOn: (() => void) | undefined
}

function LiveNotice({ icon, title, description, retrying, onRetry, turningOn, onTurnOn }: LiveNoticeProps) {
  return (
    <>
      <div role="alert" className="flex max-w-sm flex-col items-center">
        {isScene(icon) ? <CameraScene mood={turningOn ? 'waking' : icon.mood} className="mb-2" /> : <span aria-hidden className="mb-2 text-white/60 [&_svg]:size-7">{icon}</span>}
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-sm text-white/70">{description}</p>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={retrying || turningOn} onClick={onRetry} className={cn(NOTICE_BUTTON, 'bg-white/15 hover:bg-white/22')}>
          {retrying ? 'Checking…' : 'Try again'}
        </button>
        {onTurnOn && (
          <button type="button" disabled={turningOn} onClick={onTurnOn} className={cn(NOTICE_BUTTON, 'bg-white text-black hover:bg-white/85')}>
            {turningOn ? 'Turning on…' : 'Turn on'}
          </button>
        )}
      </div>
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
  camera: Camera
  turning: boolean
  /** Asks before it does anything. */
  onTurn: (on: boolean) => void
  canTalk: boolean
  talk: 'off' | 'starting' | 'on'
  onTalk: () => void
}

function LiveActions({ muted, disabled, onMutedChange, onFillScreen, camera, turning, onTurn, canTalk, talk, onTalk }: LiveActionsProps) {
  const solid = useSolidGlass()
  const soundLabel = muted ? 'Turn sound on' : 'Turn sound off'
  const sound = { 'aria-label': soundLabel, title: soundLabel, disabled, onClick: () => onMutedChange(!muted) }
  const screen = { 'aria-label': 'Full screen', title: 'Full screen', disabled, onClick: onFillScreen }
  const talkLabel = talk === 'off' ? 'Talk' : 'Stop talking'
  const talking = canTalk && { 'aria-label': talkLabel, title: talkLabel, 'aria-busy': talk === 'starting', disabled, onClick: onTalk }
  const talkIcon = <span className={cn('flex size-8 items-center justify-center rounded-full transition-colors duration-(--quick)', talk !== 'off' && 'bg-brand-strong text-white', talk === 'starting' && 'animate-pulse')}><Mic aria-hidden className="size-4.5" /></span>
  const on = camera.state === 'on'
  const powerLabel = on ? 'Turn the camera off' : 'Turn the camera on'
  const power = camera.canSwitch && { 'aria-label': powerLabel, title: powerLabel, disabled: turning || (!on && camera.state !== 'off'), onClick: () => onTurn(!on) }
  // What it is, like the sound beside it: not what a press would make of it.
  const powerIcon = <CameraIcon off={!on} className="size-5" />
  const soundIcon = muted ? <VolumeX aria-hidden className="size-5" /> : <Volume2 aria-hidden className="size-5" />
  const screenIcon = <Maximize aria-hidden className="size-4.5" />
  if (solid) {
    return (
      <div role="group" aria-label="Live view" className={SOLID_BAR}>
        {power && <button type="button" {...power} className={SOLID_ITEM}>{powerIcon}</button>}
        {talking && <button type="button" {...talking} className={SOLID_ITEM}>{talkIcon}</button>}
        <button type="button" {...sound} className={SOLID_ITEM}>{soundIcon}</button>
        <button type="button" {...screen} className={SOLID_ITEM}>{screenIcon}</button>
      </div>
    )
  }
  return (
    <GlassButtonGroup size="lg" aria-label="Live view">
      {power && <GlassButtonGroupItem {...power} className="w-11 px-0! [&_svg]:size-5!">{powerIcon}</GlassButtonGroupItem>}
      {talking && <GlassButtonGroupItem {...talking} className="w-11 px-0!">{talkIcon}</GlassButtonGroupItem>}
      <GlassButtonGroupItem {...sound} className="w-11 px-0! [&_svg]:size-5!">{soundIcon}</GlassButtonGroupItem>
      <GlassButtonGroupItem {...screen} className="w-11 px-0!">{screenIcon}</GlassButtonGroupItem>
    </GlassButtonGroup>
  )
}
