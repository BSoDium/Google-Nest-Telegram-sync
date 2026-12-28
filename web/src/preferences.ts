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
