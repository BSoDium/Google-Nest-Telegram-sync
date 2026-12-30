import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useStableCallback } from '@/lib/useStableCallback'
import type { Clip } from './api.ts'

/** Chrome's way to hear of Android's back gesture, which then closes this instead of the app. Escape counts too. */
type Watcher = EventTarget & { destroy: () => void }
const CloseWatcher = (globalThis as { CloseWatcher?: new () => Watcher }).CloseWatcher

/** The clips picked out of `clips` to do something with together. While there is a selection, pressing a clip adds it or takes it out. `paused` while a question about it is open. */
export function useSelection(clips: Clip[], paused: boolean) {
  const [picked, setPicked] = useState<ReadonlyMap<number, Clip>>()
  /** The last one pressed, from which a range goes on. */
  const anchor = useRef<number>(undefined)
  const active = picked !== undefined

  const start = useCallback((clip?: Clip) => {
    anchor.current = clip?.id
    setPicked(new Map(clip && [[clip.id, clip]]))
  }, [])
  const end = useCallback(() => setPicked(undefined), [])

  /** Whether the press was meant for the selection. */
  const press = useStableCallback((clip: Clip, event: MouseEvent): boolean => {
    const from = event.shiftKey && active ? clips.findIndex(({ id }) => id === anchor.current) : -1
    if (!active && !event.metaKey && !event.ctrlKey) return false
    const next = new Map(picked)
    if (from >= 0) {
      const to = clips.findIndex(({ id }) => id === clip.id)
      for (const between of clips.slice(Math.min(from, to), Math.max(from, to) + 1)) next.set(between.id, between)
    } else if (!next.delete(clip.id)) {
      next.set(clip.id, clip)
    }
    anchor.current = clip.id
    setPicked(next)
    return true
  })

  const leaveOut = useCallback((ids: ReadonlySet<number>) => {
    setPicked((current) => {
      const left = [...(current ?? [])].filter(([id]) => !ids.has(id))
      return left.length ? new Map(left) : undefined
    })
  }, [])

  useEffect(() => {
    if (!active || paused) return
    if (!CloseWatcher) {
      const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && end()
      window.addEventListener('keydown', onKeyDown)
      return () => window.removeEventListener('keydown', onKeyDown)
    }
    let watcher: Watcher | undefined
    // Not at once: the key that closed the question would close this as well.
    const timer = setTimeout(() => {
      watcher = new CloseWatcher()
      watcher.addEventListener('close', end)
    })
    return () => {
      clearTimeout(timer)
      watcher?.destroy()
    }
  }, [active, paused, end])

  return useMemo(() => ({ picked, start, end, press, leaveOut }), [picked, start, end, press, leaveOut])
}
