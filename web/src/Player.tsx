import { ChevronDown, ChevronUp, Download } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass/glass-button-group'
import { CrossFade } from '@/components/CrossFade'
import { useSolidGlass } from '@/lib/solidGlass'
import { reportConnectionTrouble } from '@/lib/serverReachability'
import { thumbnailUrl, videoUrl, type Clip } from './api.ts'
import { FADE_IN, FADE_OUT } from './motion.ts'
import { dayLabel, type Clock } from './time.ts'
import { useLandscapeFullScreen } from './useLandscapeFullScreen.ts'

interface Props {
  clip: Clip
  clock: Clock
  /** False for the clip shown when the app opens, which waits for a tap. */
  autoPlay: boolean
  /** Another page covers the player. */
  covered: boolean
  archiveConnected: boolean
  onNewer: (() => void) | undefined
  onOlder: (() => void) | undefined
  onEnded: () => void
  /** On a large screen: what else is known about the clip. */
  facts?: ReactNode
}

export function Player({ clip, clock, autoPlay, covered, archiveConnected, onNewer, onOlder, onEnded, facts }: Props) {
  const video = useRef<HTMLVideoElement>(null)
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

  return (
    <div className="player flex w-full flex-col wide:mx-auto wide:min-h-0 wide:flex-1 wide:justify-center">
      <div className="player-screen relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
        <video
          ref={video}
          src={url}
          poster={thumbnailUrl(clip)}
          controls
          playsInline
          preload={autoPlay ? 'auto' : 'metadata'}
          onEnded={onEnded}
          onError={() => {
            setFailedUrl(url)
            reportConnectionTrouble()
          }}
          className="size-full"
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
        <ClipActions downloadUrl={url} fileName={`${clock.dayOf(clip.startedAt)} ${clock.timeWithSeconds(clip.startedAt).replaceAll(':', '.')}.mp4`} onOlder={onOlder} onNewer={onNewer} />
      </div>
    </div>
  )
}

interface ClipActionsProps extends Pick<Props, 'onOlder' | 'onNewer'> {
  downloadUrl: string
  fileName: string
}

export const SOLID_BAR = 'flex shrink-0 items-center rounded-full border border-black/10 bg-white p-1 dark:border-white/15 dark:bg-[#1c1c1e]'
export const SOLID_ITEM = 'press flex size-10 items-center justify-center rounded-full hover:bg-foreground/8 disabled:opacity-40'

function ClipActions({ downloadUrl, fileName, onOlder, onNewer }: ClipActionsProps) {
  const solid = useSolidGlass()
  const link = { href: downloadUrl, download: fileName, 'aria-label': 'Download clip', title: 'Download clip' }
  const older = { 'aria-label': 'Older clip', title: 'Older clip (J)', disabled: !onOlder, onClick: onOlder }
  const newer = { 'aria-label': 'Newer clip', title: 'Newer clip (K)', disabled: !onNewer, onClick: onNewer }
  if (solid) {
    return (
      <div role="group" aria-label="Clip" className={SOLID_BAR}>
        <a {...link} className={SOLID_ITEM}><Download aria-hidden className="size-4.5" /></a>
        <button type="button" {...older} className={SOLID_ITEM}><ChevronDown aria-hidden className="size-5" /></button>
        <button type="button" {...newer} className={SOLID_ITEM}><ChevronUp aria-hidden className="size-5" /></button>
      </div>
    )
  }
  return (
    <GlassButtonGroup size="lg" aria-label="Clip">
      <GlassButtonGroupItem asChild className="w-11 px-0!"><a {...link}><Download aria-hidden /></a></GlassButtonGroupItem>
      <GlassButtonGroupSeparator />
      <GlassButtonGroupItem {...older} className="w-11 px-0! [&_svg]:size-5!"><ChevronDown aria-hidden /></GlassButtonGroupItem>
      <GlassButtonGroupItem {...newer} className="w-11 px-0! [&_svg]:size-5!"><ChevronUp aria-hidden /></GlassButtonGroupItem>
    </GlassButtonGroup>
  )
}
