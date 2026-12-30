import { Bookmark } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { isDialogOpen } from '@/lib/dialogs'
import { reportConnectionTrouble } from '@/lib/serverReachability'
import { useStableCallback } from '@/lib/useStableCallback'
import { thumbnailUrl, videoUrl, visitVideoUrl, type Clip } from './api.ts'
import { ClipActions, markLabel } from './ClipActions.tsx'
import { FADE_IN, FADE_OUT } from './motion.ts'
import { PartsDialog } from './PartsDialog.tsx'
import { clipFileName, downloadVideo, shareVideo } from './shareVideo.ts'
import { dayLabel, type Clock } from './time.ts'
import { partAt, type Visit } from './visits.ts'
import { useLandscapeFullScreen } from './useLandscapeFullScreen.ts'
import { useMarkAtPlayhead } from './useMarkAtPlayhead.ts'
import { ControlButton, seekWithin, toggleFullScreen, togglePlaying, VideoControls } from './VideoControls.tsx'

export { SOLID_BAR, SOLID_ITEM } from './ClipActions.tsx'

const SKIP_S = 5
/** How long before its end the next part is fetched, so that it follows without a pause. */
const FETCH_AHEAD_S = 15
/** Where the arrow keys, or the space bar, already do something. */
const HAS_ARROW_KEYS = '[role=slider], [role=toolbar], [role=menu], [role=tablist], [role=listbox], input'
const HAS_SPACE_KEY = 'button:not([aria-current]), a, input, [role=menu], [role=slider]'

interface Props {
  /** The clip that plays. */
  clip: Clip
  /** What it is a part of, which the controls cover as a whole. */
  visit: Visit
  clock: Clock
  /** False for a clip that nobody chose, which waits for a tap. */
  autoPlay: boolean
  /** Where to start, when a moment was asked for. A new object asks again. */
  moment: { position: number } | undefined
  /** Moments in a clip, in milliseconds. */
  bookmarksOf: (id: number) => number[]
  onBookmark: (position: number, on: boolean) => void
  /** Another part of the visit was asked for. */
  onJump: (clip: Clip, position: number, paused: boolean) => void
  onShowBookmarks: () => void
  onSelect: () => void
  onAllSeen: (() => void) | undefined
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

export function Player({ clip, visit, clock, autoPlay, moment, bookmarksOf, onBookmark, onJump, onShowBookmarks, onSelect, onAllSeen, onDelete, covered, archiveConnected, onNewer, onOlder, onEnded, facts }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  /** The visit whose parts are listed. */
  const [listed, setListed] = useState<Visit>()
  const [failedUrl, setFailedUrl] = useState<string>()
  const url = videoUrl(clip)
  const bookmarks = bookmarksOf(clip.id)
  const index = Math.max(0, visit.parts.findIndex((part) => part.clip.id === clip.id))
  const { from, length } = visit.parts[index]
  const next = visit.parts[index + 1]?.clip
  // By the clip, so that it is taken back when another one plays.
  const [almostOver, setAlmostOver] = useState<string>()
  // The moment that was last reached: until then, the controls show where the video is about to be.
  const [reached, setReached] = useState<{ position: number }>()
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

  const file = {
    url: visit.parts.length > 1 ? visitVideoUrl(visit.id) : url,
    name: clipFileName(visit.startedAt, clock),
    size: visit.parts.reduce((sum, part) => sum + part.clip.size, 0),
    joined: visit.parts.length > 1,
  }
  const mark = useMarkAtPlayhead(video, bookmarks)
  const marks = visit.parts.flatMap((part) => bookmarksOf(part.clip.id).map((position) => (part.from + position) / 1000))

  /** To a moment of the whole visit, in seconds. */
  const seek = (seconds: number, playing: boolean) => {
    const { part, position } = partAt(visit, seconds * 1000)
    if (part.clip.id === clip.id) seekWithin(video.current, position / 1000)
    else onJump(part.clip, position, !playing)
  }
  const skip = (seconds: number) => video.current && seek(from / 1000 + video.current.currentTime + seconds, !video.current.paused)

  const onTimeUpdate = () => {
    const element = video.current
    if (!element || !next) return
    if (element.currentTime > length / 1000 - FETCH_AHEAD_S) setAlmostOver(url)
    // Its last seconds are also at the start of the next part.
    if (!element.paused && length < clip.durationMs && element.currentTime * 1000 >= length) onEnded()
  }
  const toggleMark = () => {
    if (!video.current) return
    if (mark === undefined) onBookmark(Math.round(video.current.currentTime * 1000), true)
    else onBookmark(mark, false)
  }

  const onKeyDown = useStableCallback((event: KeyboardEvent) => {
    const { target } = event
    if (covered || event.ctrlKey || event.metaKey || event.altKey || isDialogOpen() || !(target instanceof Element)) return
    const act = {
      ' ': () => !target.closest(HAS_SPACE_KEY) && !event.repeat && togglePlaying(video.current),
      ArrowLeft: () => !target.closest(HAS_ARROW_KEYS) && skip(-SKIP_S),
      ArrowRight: () => !target.closest(HAS_ARROW_KEYS) && skip(SKIP_S),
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
          onTimeUpdate={onTimeUpdate}
          onSeeked={() => setReached(moment)}
          onError={() => {
            setFailedUrl(url)
            reportConnectionTrouble()
          }}
          className="size-full"
        />
        {next && almostOver === url && <video key={next.id} hidden muted preload="auto" src={videoUrl(next)} />}
        <VideoControls
          video={video}
          frame={frame}
          from={from / 1000}
          length={next ? length / 1000 : undefined}
          total={visit.durationMs / 1000}
          expected={moment && moment !== reached && failedUrl !== url ? (from + moment.position) / 1000 : undefined}
          onSeek={seek}
          pictureAt={visit.parts.length > 1 ? (seconds) => thumbnailUrl(partAt(visit, seconds * 1000).part.clip) : undefined}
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
          <CrossFade phase={String(visit.id)}>
            <p className="text-lg font-semibold tabular-nums lg:text-xl">{clock.timeWithSeconds(visit.startedAt)}</p>
            <p className="truncate text-sm text-muted">
              {dayLabel(clock.dayOf(visit.startedAt), clock.dayOf(Date.now()))}{visit.parts.length > 1 && ` until ${clock.time(visit.endedAt)}`}, {clip.camera}
            </p>
          </CrossFade>
        </div>
        {facts}
        <ClipActions onShare={() => void shareVideo(file)} onDownload={() => void downloadVideo(file)} onShowParts={visit.parts.length > 1 ? () => setListed(visit) : undefined} marked={mark !== undefined} onMark={toggleMark} onShowBookmarks={onShowBookmarks} onSelect={onSelect} onAllSeen={onAllSeen} onDelete={archiveConnected ? onDelete : undefined} onOlder={onOlder} onNewer={onNewer} />
        <PartsDialog
          visit={listed}
          clock={clock}
          onClose={() => setListed(undefined)}
          onPlay={(part) => {
            setListed(undefined)
            onJump(part, 0, false)
          }}
        />
      </div>
    </div>
  )
}
