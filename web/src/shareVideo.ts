import { toast } from '@/components/liquid-glass/glass-toast'
import { sizeLabel } from './format.ts'
import type { Clock } from './time.ts'

const TYPE = 'video/mp4'
/** What browsers take at most for their share sheet. */
const SHARE_LIMIT_BYTES = 50 * 1024 * 1024
const NOTICE = { id: 'share' }
/** Takes the way to cancel off the notice that the video is on its way. */
const ARRIVED = { ...NOTICE, cancel: undefined, onDismiss: undefined }

export interface VideoFile {
  url: string
  name: string
  /** In bytes, roughly. */
  size: number
  /** The server makes it out of several clips, which takes a while. */
  joined: boolean
}

export const clipFileName = (startedAt: number, clock: Clock) => `${clock.dayOf(startedAt)} ${clock.timeWithSeconds(startedAt).replaceAll(':', '.')}.mp4`

/** Whether this browser can hand a video to other apps. */
export const canShareVideos = navigator.canShare?.({ files: [new File([], 'clip.mp4', { type: TYPE })] }) ?? false

const failed = (error: unknown) => {
  console.warn('Could not share the clip', error)
  toast.error("The clip couldn't be shared", { ...ARRIVED, description: 'You can download it instead.' })
}

/** Opens the device's share sheet, once the whole video is here. */
export async function shareVideo(video: VideoFile) {
  if (video.size > SHARE_LIMIT_BYTES) {
    toast('Too big to share', { ...ARRIVED, type: 'default', description: `It is ${sizeLabel(video.size)}, and browsers share 50 MB at most.`, action: { label: 'Download', onAction: () => void downloadVideo(video) } })
    return
  }
  const { url, name } = video
  const request = getReady()
  try {
    const response = await fetch(url, { signal: request.signal })
    if (!response.ok) throw new Error(`${url} answered ${response.status}`)
    const file = new File([await response.blob()], name, { type: TYPE })
    if (!request.signal.aborted) await open(file)
  } catch (error) {
    if (!request.signal.aborted) failed(error)
  }
}

function getReady() {
  const request = new AbortController()
  toast.loading('Getting the clip ready', { ...NOTICE, cancel: { label: 'Cancel', onCancel: () => request.abort() }, onDismiss: () => request.abort() })
  return request
}

export async function downloadVideo({ url, name, joined }: VideoFile) {
  if (joined) {
    const request = getReady()
    try {
      const response = await fetch(url, { method: 'HEAD', signal: request.signal })
      if (!response.ok) throw new Error(`${url} answered ${response.status}`)
      if (request.signal.aborted) return
      toast.dismiss(NOTICE.id)
    } catch (error) {
      if (request.signal.aborted) return
      console.warn('Could not get the clip ready', error)
      toast.error("The clip couldn't be downloaded", { ...ARRIVED, description: 'Try again in a moment.' })
      return
    }
  }
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
}

async function open(file: File) {
  try {
    await navigator.share({ files: [file] })
    toast.dismiss(NOTICE.id)
  } catch (error) {
    const reason = error instanceof DOMException ? error.name : undefined
    // Closed without choosing an app.
    if (reason === 'AbortError') return toast.dismiss(NOTICE.id)
    if (reason !== 'NotAllowedError') return failed(error)
    // A browser only opens it right after a press, and getting the video took longer than that.
    toast('The clip is ready', { ...ARRIVED, type: 'default', duration: Infinity, action: { label: 'Share', onAction: () => void open(file) } })
  }
}
