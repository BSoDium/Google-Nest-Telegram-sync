import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { onServerBack } from '@/lib/serverReachability'
import { changeBookmark, fetchBookmarks, type BookmarkedClip, type Clip } from './api.ts'

const NONE: number[] = []

/** The moments marked in clips. A change shows at once, and is taken back if the server refuses it. */
export function useBookmarks() {
  const [clips, setClips] = useState<BookmarkedClip[]>([])
  // Answers can overtake each other, and only the last one is right.
  const asked = useRef(0)

  const settle = useCallback(async (request: Promise<BookmarkedClip[]>) => {
    const turn = ++asked.current
    const answer = await request
    if (turn === asked.current) setClips(answer)
  }, [])

  const reload = useCallback(() => {
    if (document.visibilityState !== 'visible') return
    settle(fetchBookmarks()).catch((error: unknown) => console.warn('Could not load the bookmarks', error))
  }, [settle])

  useEffect(() => {
    reload()
    document.addEventListener('visibilitychange', reload)
    const stopListening = onServerBack(reload)
    return () => {
      stopListening()
      document.removeEventListener('visibilitychange', reload)
    }
  }, [reload])

  /** Rejects if it could not be saved. */
  const change = useCallback(async (clip: Clip, position: number, on: boolean) => {
    setClips((current) => withBookmark(current, clip, position, on))
    try {
      await settle(changeBookmark(clip.id, position, on))
    } catch (error) {
      reload()
      throw error
    }
  }, [settle, reload])

  const bookmarked = useMemo(() => new Set(clips.map((clip) => clip.id)), [clips])
  const of = (id: number) => clips.find((clip) => clip.id === id)?.bookmarks ?? NONE

  return { clips, bookmarked, of, change, reload }
}

export function withBookmark(clips: BookmarkedClip[], clip: Clip, position: number, on: boolean): BookmarkedClip[] {
  const others = clips.filter(({ id }) => id !== clip.id)
  const kept = (clips.find(({ id }) => id === clip.id)?.bookmarks ?? []).filter((mark) => mark !== position)
  const bookmarks = on ? [...kept, position].sort((a, b) => a - b) : kept
  if (!bookmarks.length) return others
  return [...others, { ...clip, bookmarks }].sort((a, b) => b.startedAt - a.startedAt || b.id - a.id)
}
