import { Maximize, Minimize, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { cn } from '@/lib/utils'
import { durationLabel } from './time.ts'

const HIDE_AFTER_MS = 2500
/** Letting go of the bar at its very end would count as having watched the clip, and start the next one. */
const END_MARGIN_S = 0.05
const KEY_STEP_S = 1
/** Pressing this close to a mark means the mark. */
const MARK_REACH_PX = 8
const CHANGES = ['play', 'playing', 'pause', 'ended', 'waiting', 'canplay', 'canplaythrough', 'emptied', 'loadedmetadata', 'durationchange', 'timeupdate', 'seeking', 'seeked', 'progress', 'volumechange']

/** iPhones only let the video itself fill the screen, and by another name. */
type PhoneVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void }

export function toggleFullScreen(frame: HTMLElement | null, video: HTMLVideoElement | null) {
  const warn = (error: unknown) => console.warn('Could not fill the screen', error)
  if (document.fullscreenElement) document.exitFullscreen().catch(warn)
  else if (frame?.requestFullscreen) frame.requestFullscreen().catch(warn)
  else (video as PhoneVideo | null)?.webkitEnterFullscreen?.()
}

export function togglePlaying(video: HTMLVideoElement | null) {
  if (!video) return
  if (video.paused) video.play().catch((error: unknown) => console.warn('Did not start', error))
  else video.pause()
}

export function seekWithin(video: HTMLVideoElement | null, seconds: number) {
  if (video && Number.isFinite(video.duration)) video.currentTime = Math.min(Math.max(0, seconds), Math.max(0, video.duration - END_MARGIN_S))
}

function stateOf(video: HTMLVideoElement) {
  let buffered = 0
  for (let i = 0; i < video.buffered.length; i++) {
    if (video.buffered.start(i) <= video.currentTime) buffered = video.buffered.end(i)
  }
  return {
    playing: !video.paused,
    started: !video.paused || video.currentTime > 0,
    waiting: !video.paused && video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA,
    time: video.currentTime,
    duration: Number.isFinite(video.duration) ? video.duration : undefined,
    muted: video.muted,
    buffered,
  }
}

type VideoState = ReturnType<typeof stateOf>
const UNKNOWN: VideoState = { playing: false, started: false, waiting: false, time: 0, duration: undefined, muted: false, buffered: 0 }

/** Read again before anything is drawn when `from` changes, as the video is then another one. */
function useVideoState(video: RefObject<HTMLVideoElement | null>, from: number): VideoState {
  const [state, setState] = useState(UNKNOWN)
  useLayoutEffect(() => {
    const element = video.current
    if (!element) return
    const update = () => setState(stateOf(element))
    update()
    for (const type of CHANGES) element.addEventListener(type, update)
    return () => {
      for (const type of CHANGES) element.removeEventListener(type, update)
    }
  }, [video, from])
  return state
}

function useIsFullScreen(frame: RefObject<HTMLElement | null>): boolean {
  const [full, setFull] = useState(false)
  useEffect(() => {
    const update = () => setFull(document.fullscreenElement !== null && document.fullscreenElement === frame.current)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [frame])
  return full
}

interface Props {
  video: RefObject<HTMLVideoElement | null>
  /** What fills the screen: the video and these controls. */
  frame: RefObject<HTMLElement | null>
  /** Where the video starts in the whole that these controls are for, in seconds. */
  from: number
  /** How much of the video plays, if something follows it. */
  length: number | undefined
  /** How long the whole is. */
  total: number
  /** The moment of the whole that the video is about to be at. */
  expected: number | undefined
  /** To a moment of the whole. */
  onSeek: (seconds: number, playing: boolean) => void
  /** Shows what is at a moment of the whole, while pointing at it. */
  pictureAt?: (seconds: number) => string
  /** Moments to point out, in seconds. */
  marks?: number[]
  /** More buttons for when the video fills the screen, and covers those around it. */
  fullScreenExtra?: ReactNode
}

/** Lies over a video, and controls it. While it plays they go away by themselves, as a camera's picture has something to see up to its edges. */
export function VideoControls({ video, frame, from, length, total, expected, onSeek, pictureAt, marks = [], fullScreenExtra }: Props) {
  const state = useVideoState(video, from)
  const full = useIsFullScreen(frame)
  const [awake, setAwake] = useState(false)
  const [resumes, setResumes] = useState<boolean>()
  const sleep = useRef<ReturnType<typeof setTimeout>>(undefined)
  const touched = useRef(false)
  const scrubbing = resumes !== undefined
  const playing = resumes ?? state.playing
  const shown = state.started && (!playing || awake || scrubbing)
  const duration = length === undefined && state.duration ? from + state.duration : total
  // A moment in another video, which is only opened once the bar is let go.
  const [awaited, setAwaited] = useState<number>()
  const [shownFrom, setShownFrom] = useState(from)
  if (shownFrom !== from) {
    setShownFrom(from)
    setAwaited(undefined)
  }
  const moving = awaited ?? expected
  const time = moving ?? from + state.time

  const go = (seconds: number, held: boolean) => {
    const at = Math.min(Math.max(0, seconds), duration - END_MARGIN_S)
    const here = at >= from && (length === undefined || at < from + length)
    setAwaited(here ? undefined : at)
    if (here || !held) onSeek(at, state.playing)
  }

  const wake = useCallback(() => {
    setAwake(true)
    clearTimeout(sleep.current)
    sleep.current = setTimeout(() => setAwake(false), HIDE_AFTER_MS)
  }, [])
  useEffect(() => () => clearTimeout(sleep.current), [])

  // A mark that was just made shows where it is.
  const markCount = useRef(marks.length)
  useEffect(() => {
    if (marks.length > markCount.current) wake()
    markCount.current = marks.length
  }, [marks.length, wake])

  const press = () => {
    if (!touched.current || !state.playing) return togglePlaying(video.current)
    if (awake) setAwake(false)
    else wake()
  }

  return (
    <div
      data-glass-skip=""
      className={cn('@container absolute inset-0 text-white select-none', !shown && state.started && 'cursor-none')}
      onPointerDown={(event) => void (touched.current = event.pointerType === 'touch')}
      onPointerMove={(event) => event.pointerType !== 'touch' && wake()}
      onPointerLeave={(event) => event.pointerType !== 'touch' && setAwake(false)}
      onKeyDown={wake}
      onFocus={(event) => event.target.matches(':focus-visible') && wake()}
    >
      {/* Only for a pointer: the buttons do the same for a keyboard. */}
      <div aria-hidden className="absolute inset-0" onClick={press} onDoubleClick={() => !touched.current && toggleFullScreen(frame.current, video.current)} />

      {!state.started && (
        <button type="button" aria-label="Play" title="Play (Space)" onClick={() => togglePlaying(video.current)} className={cn(GLASS, 'press absolute inset-0 m-auto flex size-16 items-center justify-center rounded-full')}>
          <Play aria-hidden className="size-7 translate-x-0.5 fill-current" />
        </button>
      )}
      {state.waiting && !scrubbing && (
        <span role="status" aria-label="Loading" className="appear-late pointer-events-none absolute inset-0 m-auto size-10 animate-none">
          <span className="block size-full animate-spin rounded-full border-3 border-white/25 border-t-white" />
        </span>
      )}

      <ControlPill shown={shown} full={full}>
        <ControlButton label={playing ? 'Pause' : 'Play'} shortcut="Space" onClick={() => togglePlaying(video.current)}>
          {playing ? <Pause aria-hidden className="size-5 fill-current" strokeWidth={0} /> : <Play aria-hidden className="size-5 fill-current" />}
        </ControlButton>
        <Time seconds={time} />
        <SeekBar
          video={video}
          playing={state.playing && moving === undefined}
          from={from}
          time={time}
          duration={duration}
          buffered={from + state.buffered}
          marks={marks}
          pictureAt={pictureAt}
          onGo={go}
          onScrub={(scrubs) => {
            if (scrubs) {
              setResumes(state.playing)
              return video.current?.pause()
            }
            setResumes(undefined)
            wake()
            if (awaited !== undefined) onSeek(awaited, resumes ?? false)
            else if (resumes) togglePlaying(video.current)
          }}
        />
        <Time seconds={duration} className="text-white/70 @max-sm:hidden" />
        {full && fullScreenExtra}
        <ControlButton label={state.muted ? 'Turn sound on' : 'Turn sound off'} shortcut="M" onClick={() => video.current && (video.current.muted = !video.current.muted)}>
          {state.muted ? <VolumeX aria-hidden className="size-5" /> : <Volume2 aria-hidden className="size-5" />}
        </ControlButton>
        <ControlButton label={full ? 'Leave full screen' : 'Full screen'} shortcut="F" onClick={() => toggleFullScreen(frame.current, video.current)}>
          {full ? <Minimize aria-hidden className="size-4.5" /> : <Maximize aria-hidden className="size-4.5" />}
        </ControlButton>
      </ControlPill>
    </div>
  )
}

/** Plain CSS rather than the kit's glass, which bends a still picture of the page and can't do so with a video. */
const GLASS = 'border border-white/15 bg-black/45 shadow-lg shadow-black/20 backdrop-blur-xl backdrop-saturate-150'

/** The bar of controls at the bottom of a video. */
export function ControlPill({ shown, full, children }: { shown: boolean; full: boolean; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label="Video"
      data-shown={shown || undefined}
      className={cn(
        GLASS,
        'absolute inset-x-2 bottom-2 mx-auto flex h-11 max-w-3xl items-center gap-1 rounded-full px-1 transition-[opacity,translate] duration-(--quick)',
        // Still there for a keyboard, which shows it by getting there.
        'not-data-shown:pointer-events-none not-data-shown:translate-y-1 not-data-shown:opacity-0 focus-within:has-focus-visible:pointer-events-auto focus-within:has-focus-visible:translate-y-0 focus-within:has-focus-visible:opacity-100',
        full && 'right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))]',
      )}
    >
      {children}
    </div>
  )
}

interface ControlButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title' | 'type'> {
  label: string
  shortcut?: string
}

export function ControlButton({ label, shortcut, className, ...props }: ControlButtonProps) {
  return <button type="button" aria-label={label} title={shortcut ? `${label} (${shortcut})` : label} className={cn('press flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-white/15 focus-visible:outline-white', className)} {...props} />
}

function Time({ seconds, className }: { seconds: number; className?: string }) {
  return <span className={cn('shrink-0 px-1 text-sm font-medium tabular-nums', className)}>{timeLabel(seconds)}</span>
}

const timeLabel = (seconds: number) => (seconds < 1 ? '0:00' : durationLabel(Math.floor(seconds) * 1000))

interface SeekBarProps {
  video: RefObject<HTMLVideoElement | null>
  playing: boolean
  from: number
  time: number
  duration: number
  buffered: number
  marks: number[]
  pictureAt?: (seconds: number) => string
  /** `held`: while the bar is held, more is to come. */
  onGo: (seconds: number, held: boolean) => void
  /** The bar was taken hold of, or let go. */
  onScrub: (scrubs: boolean) => void
}

function SeekBar({ video, playing, from, time, duration, buffered, marks, pictureAt, onGo, onScrub }: SeekBarProps) {
  const bar = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState(false)
  const [pointed, setPointed] = useState<number>()
  const share = (seconds: number) => `${Math.min(1, seconds / duration) * 100}%`

  // The video reports its time four times a second, which would make a short clip's bar jump.
  useEffect(() => {
    let frame = 0
    const draw = () => {
      const now = playing && video.current ? from + video.current.currentTime : time
      bar.current?.style.setProperty('--at', share(now))
      if (playing) frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [playing, from, time, duration])

  const secondsAt = (event: PointerEvent) => {
    const { left, width } = bar.current!.getBoundingClientRect()
    return { seconds: Math.min(1, Math.max(0, (event.clientX - left) / width)) * duration, reach: (MARK_REACH_PX / width) * duration }
  }
  const go = (seconds: number, isHeld: boolean) => {
    onGo(seconds, isHeld)
    bar.current?.style.setProperty('--at', share(seconds))
  }
  const release = () => {
    if (!held) return
    setHeld(false)
    setPointed(undefined)
    onScrub(false)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowLeft: -KEY_STEP_S, ArrowDown: -KEY_STEP_S, ArrowRight: KEY_STEP_S, ArrowUp: KEY_STEP_S, Home: -Infinity, End: Infinity }
    const step = steps[event.key]
    if (step === undefined) return
    event.preventDefault()
    go(Math.min(duration, Math.max(0, time + step)), false)
  }

  return (
    <div
      ref={bar}
      role="slider"
      tabIndex={0}
      aria-label="Position"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${timeLabel(time)} of ${timeLabel(duration)}`}
      data-held={held || undefined}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        const { seconds, reach } = secondsAt(event)
        setHeld(true)
        setPointed(seconds)
        onScrub(true)
        go(marks.find((mark) => Math.abs(mark - seconds) <= reach) ?? seconds, true)
      }}
      onPointerMove={(event) => {
        const { seconds } = secondsAt(event)
        if (held || event.pointerType !== 'touch') setPointed(seconds)
        // A press on a mark stays on it until the pointer really moves.
        if (held && event.movementX) go(seconds, true)
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onPointerLeave={() => !held && setPointed(undefined)}
      className="group relative mx-2 flex h-9 min-w-0 flex-1 cursor-pointer touch-none items-center rounded-full outline-offset-0 focus-visible:outline-white"
    >
      <span className="relative h-1 w-full overflow-hidden rounded-full bg-white/25 transition-[height] duration-(--quick) group-hover:h-1.5 group-data-held:h-1.5">
        <span className="absolute inset-y-0 left-0 bg-white/30" style={{ width: share(buffered) }} />
        <span className="absolute inset-y-0 left-0 w-(--at) bg-white" />
      </span>
      {marks.map((mark) => <span key={mark} className="absolute top-1/2 h-3 w-1 -translate-1/2 rounded-full bg-[#7db2ff] ring-2 ring-black/40" style={{ left: share(mark) }} />)}
      <span className="absolute top-1/2 left-(--at) size-3 -translate-1/2 rounded-full bg-white shadow transition-[scale] duration-(--quick) group-hover:scale-125 group-data-held:scale-140" />
      {pointed !== undefined && (
        <span aria-hidden className={cn(GLASS, 'pointer-events-none absolute bottom-full mb-1 -translate-x-1/2 overflow-hidden px-2 py-0.5 text-center text-xs font-medium tabular-nums', pictureAt ? 'w-28 rounded-xl px-0 pt-0' : 'rounded-full')} style={{ left: share(pointed) }}>
          {pictureAt && <img src={pictureAt(pointed)} alt="" className="mb-0.5 aspect-video w-full object-cover" />}
          {timeLabel(pointed)}
        </span>
      )}
    </div>
  )
}
