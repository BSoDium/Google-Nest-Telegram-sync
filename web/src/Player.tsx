import { Bookmark } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { isDialogOpen } from '@/lib/dialogs'
import { hapticTick } from '@/lib/haptics'
import { reportConnectionTrouble } from '@/lib/serverReachability'
import { useStableCallback } from '@/lib/useStableCallback'
import { thumbnailUrl, videoUrl, type Clip } from './api.ts'
import { ClipActions, markLabel } from './ClipActions.tsx'
import { FADE_IN, FADE_OUT } from './motion.ts'
import { dayLabel, type Clock } from './time.ts'
import { useLandscapeFullScreen } from './useLandscapeFullScreen.ts'
import { useMarkAtPlayhead } from './useMarkAtPlayhead.ts'
import { ControlButton, skip, toggleFullScreen, togglePlaying, VideoControls } from './VideoControls.tsx'

export { SOLID_BAR, SOLID_ITEM } from './ClipActions.tsx'

const SKIP_S = 5
/** Where the arrow keys, or the space bar, already do something. */
const HAS_ARROW_KEYS = '[role=slider], [role=toolbar], [role=menu], [role=tablist], [role=listbox], input'
const HAS_SPACE_KEY = 'button:not([aria-current]), a, input, [role=menu], [role=slider]'

interface Props {
  clip: Clip
  clock: Clock
  /** False for a clip that nobody chose, which waits for a tap. */
  autoPlay: boolean
  /** Where to start, when a moment was asked for. A new object asks again. */
  moment: { position: number } | undefined
  /** Moments in the clip, in milliseconds. */
  bookmarks: number[]
  onBookmark: (position: number, on: boolean) => void
  labelOf: (position: number) => string
  onNameBookmark: (position: number) => void
  onShowBookmarks: () => void
  onDelete: () => void
  /** Something else has the attention: a page over the player, or a question. */
  covered: boolean
  archiveConnected: boolean
  onNewer: (() => void) | undefined
  onOlder: (() => void) | undefined
  onEnded: () => void
  /** On a large screen: what else is known about the clip. */
  facts?: ReactNode
}

export function Player({ clip, clock, autoPlay, moment, bookmarks, onBookmark, labelOf, onNameBookmark, onShowBookmarks, onDelete, covered, archiveConnected, onNewer, onOlder, onEnded, facts }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [failedUrl, setFailedUrl] = useState<string>()
  const url = videoUrl(clip)
  useLandscapeFullScreen(video)

  // One element for every clip: phones only let an element play by itself once it was started by a tap.
  useEffect(() => {
    if (!autoPlay) return
    video.current?.play().catch((error: unknown) => console.warn('Did not start by itself', error))
  }, [url, autoPlay])

  useEffect(() => {
    if (covered) video.current?.pause()
  }, [covered])

  useEffect(() => {
    const element = video.current
    if (!element || !moment) return
    const start = () => void (element.currentTime = moment.position / 1000)
    if (element.readyState >= HTMLMediaElement.HAVE_METADATA) return start()
    element.addEventListener('loadedmetadata', start, { once: true })
    return () => element.removeEventListener('loadedmetadata', start)
  }, [url, moment])

  const mark = useMarkAtPlayhead(video, bookmarks)
  const marks = useMemo(() => bookmarks.map((position) => position / 1000), [bookmarks])
  const toggleMark = () => {
    if (!video.current) return
    hapticTick()
    if (mark === undefined) onBookmark(Math.round(video.current.currentTime * 1000), true)
    else onBookmark(mark, false)
  }

  const onKeyDown = useStableCallback((event: KeyboardEvent) => {
    const { target } = event
    if (covered || event.ctrlKey || event.metaKey || event.altKey || isDialogOpen() || !(target instanceof Element)) return
    const act = {
      ' ': () => !target.closest(HAS_SPACE_KEY) && !event.repeat && togglePlaying(video.current),
      ArrowLeft: () => !target.closest(HAS_ARROW_KEYS) && skip(video.current, -SKIP_S),
      ArrowRight: () => !target.closest(HAS_ARROW_KEYS) && skip(video.current, SKIP_S),
      b: () => !event.repeat && toggleMark(),
      f: () => !event.repeat && toggleFullScreen(frame.current, video.current),
      m: () => video.current && (video.current.muted = !video.current.muted),
    }[event.key]
    // The space bar would also scroll, and press the chosen clip once more.
    if (act && act() !== false && event.key === ' ') event.preventDefault()
  })
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onKeyDown])

  return (
    <div className="player flex w-full flex-col wide:mx-auto wide:min-h-0 wide:flex-1 wide:justify-center">
      <div ref={frame} className="player-screen relative aspect-video w-full overflow-hidden rounded-2xl bg-black fullscreen:rounded-none">
        <video
          ref={video}
          src={url}
          poster={thumbnailUrl(clip)}
          playsInline
          preload={autoPlay ? 'auto' : 'metadata'}
          onEnded={onEnded}
          onError={() => {
            setFailedUrl(url)
            reportConnectionTrouble()
          }}
          className="size-full"
        />
        <VideoControls
          video={video}
          frame={frame}
          expectedDuration={clip.durationMs / 1000}
          marks={marks}
          fullScreenExtra={
            <ControlButton label={markLabel(mark !== undefined)} shortcut="B" onClick={toggleMark}>
              <Bookmark aria-hidden className={mark === undefined ? 'size-4.5' : 'size-4.5 fill-current'} />
            </ControlButton>
          }
        />
        <AnimatePresence>
          {failedUrl === url && (
            <motion.div role="alert" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: FADE_IN }} exit={{ opacity: 0, transition: FADE_OUT }} className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 px-6 text-center text-white">
              <p>{archiveConnected ? 'Telegram did not return this clip.' : 'This clip is only on Telegram, which is not connected right now.'}</p>
              <button
                type="button"
                className="press rounded-lg bg-white px-4 py-2 text-sm font-medium text-black"
                onClick={() => {
                  setFailedUrl(undefined)
                  video.current?.load()
                  void video.current?.play().catch((error: unknown) => console.warn('Still not playing', error))
                }}
              >
                Try again
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="player-caption flex items-center gap-1 px-1 py-2 lg:px-0">
        <div className="min-w-0 flex-1">
          <CrossFade phase={String(clip.id)}>
            <p className="text-lg font-semibold tabular-nums lg:text-xl">{clock.timeWithSeconds(clip.startedAt)}</p>
            <p className="truncate text-sm text-muted">
              {dayLabel(clock.dayOf(clip.startedAt), clock.dayOf(Date.now()))}, {clip.camera}
            </p>
          </CrossFade>
        </div>
        {facts}
        <ClipActions downloadUrl={url} fileName={`${clock.dayOf(clip.startedAt)} ${clock.timeWithSeconds(clip.startedAt).replaceAll(':', '.')}.mp4`} marked={mark !== undefined} onMark={toggleMark} onNameMark={mark === undefined ? undefined : () => onNameBookmark(mark)} named={mark !== undefined && labelOf(mark) !== ''} onShowBookmarks={onShowBookmarks} onDelete={archiveConnected ? onDelete : undefined} onOlder={onOlder} onNewer={onNewer} />
      </div>
    </div>
  )
}
