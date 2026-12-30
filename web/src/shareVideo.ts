import { toast } from '@/components/liquid-glass/glass-toast'

const TYPE = 'video/mp4'
const NOTICE = { id: 'share' }
/** Takes the way to cancel off the notice that the video is on its way. */
const ARRIVED = { ...NOTICE, cancel: undefined, onDismiss: undefined }

/** Whether this browser can hand a video to other apps. */
export const canShareVideos = navigator.canShare?.({ files: [new File([], 'clip.mp4', { type: TYPE })] }) ?? false

const failed = (error: unknown) => {
  console.warn('Could not share the clip', error)
  toast.error("The clip couldn't be shared", { ...ARRIVED, description: 'You can download it instead.' })
}

/** Opens the device's share sheet, once the whole video is here. */
export async function shareVideo(url: string, fileName: string) {
  const request = new AbortController()
  toast.loading('Getting the clip ready', { ...NOTICE, cancel: { label: 'Cancel', onCancel: () => request.abort() }, onDismiss: () => request.abort() })
  try {
    const response = await fetch(url, { signal: request.signal })
    if (!response.ok) throw new Error(`${url} answered ${response.status}`)
    const file = new File([await response.blob()], fileName, { type: TYPE })
    if (!request.signal.aborted) await open(file)
  } catch (error) {
    if (!request.signal.aborted) failed(error)
  }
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
