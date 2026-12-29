import { useEffect, useState, type RefObject } from 'react'

const WITHIN_MS = 1000

/** The one of `marks`, in milliseconds, that the video is at. */
export function useMarkAtPlayhead(video: RefObject<HTMLVideoElement | null>, marks: number[]): number | undefined {
  const [at, setAt] = useState<number>()
  useEffect(() => {
    const element = video.current
    if (!element) return
    const update = () => setAt(markNear(marks, element.currentTime * 1000))
    update()
    const events = ['timeupdate', 'seeked', 'emptied']
    for (const type of events) element.addEventListener(type, update)
    return () => {
      for (const type of events) element.removeEventListener(type, update)
    }
  }, [video, marks])
  return at
}

export function markNear(marks: number[], position: number): number | undefined {
  const near = marks.filter((mark) => Math.abs(mark - position) <= WITHIN_MS)
  return near.sort((a, b) => Math.abs(a - position) - Math.abs(b - position))[0]
}
