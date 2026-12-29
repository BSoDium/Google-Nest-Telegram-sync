import { useState } from 'react'

const KEY = 'play-next'

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'no'
  } catch {
    return true
  }
}

/** Whether the next clip starts when one ends. Kept on this device. */
export function usePlayNext(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(read)
  const change = (next: boolean) => {
    setOn(next)
    try {
      localStorage.setItem(KEY, next ? 'yes' : 'no')
    } catch (error) {
      console.warn('Could not remember this setting', error)
    }
  }
  return [on, change]
}

const SHARE_KEY = 'feed-share'
const HALF = 0.5

/** How much of a large window the video takes. Kept on this device. */
export function readFeedShare(): number {
  try {
    const share = Number(localStorage.getItem(SHARE_KEY))
    return share > 0 && share < 1 ? share : HALF
  } catch {
    return HALF
  }
}

export function saveFeedShare(share: number) {
  try {
    localStorage.setItem(SHARE_KEY, String(share))
  } catch (error) {
    console.warn('Could not remember this width', error)
  }
}
