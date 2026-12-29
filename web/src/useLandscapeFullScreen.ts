import { useEffect, type RefObject } from 'react'

/** TypeScript leaves out `lock`, which iPhones don't have. There, the system's player turns with the phone. */
type LockableOrientation = Partial<ScreenOrientation> & { lock?: (orientation: 'landscape') => Promise<void> }

/** Turns a phone to landscape while a wide video, or an element around it, fills its screen. */
export function useLandscapeFullScreen(video: RefObject<HTMLVideoElement | null>) {
  useEffect(() => {
    const element = video.current
    const orientation = screen.orientation as LockableOrientation | undefined
    if (!element || !orientation?.lock || !orientation.unlock) return
    let turned = false

    const isFullScreen = () => document.fullscreenElement?.contains(element) === true
    const turnBack = () => {
      turned = false
      orientation.unlock?.()
    }
    const update = () => {
      if (!isFullScreen()) return turned ? turnBack() : undefined
      if (turned || element.videoWidth <= element.videoHeight || !matchMedia('(pointer: coarse)').matches) return
      turned = true
      orientation.lock?.('landscape').then(
        // It may have been left before the phone had turned, which would then stay that way.
        () => !isFullScreen() && turnBack(),
        (error: unknown) => console.info('This device keeps its orientation', error),
      )
    }

    document.addEventListener('fullscreenchange', update)
    // Full screen can come before the size of the video is known.
    element.addEventListener('loadedmetadata', update)
    return () => {
      document.removeEventListener('fullscreenchange', update)
      element.removeEventListener('loadedmetadata', update)
      if (turned) turnBack()
    }
  }, [video])
}
