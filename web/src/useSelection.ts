import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useStableCallback } from '@/lib/useStableCallback'
import type { Clip } from './api.ts'
import { clipsOf, type Visit } from './visits.ts'

/** Chrome's way to hear of Android's back gesture, which then closes this instead of the app. Escape counts too. */
type Watcher = EventTarget & { destroy: () => void }
const CloseWatcher = (globalThis as { CloseWatcher?: new () => Watcher }).CloseWatcher

/** The clips picked out of `visits` to do something with together. While there is a selection, pressing a visit, or one clip of it, adds it or takes it out. `paused` while a question about it is open. */
export function useSelection(visits: Visit[], paused: boolean) {
  const [picked, setPicked] = useState<ReadonlyMap<number, Clip>>()
  /** The last one pressed, from which a range goes on. */
  const anchor = useRef<number>(undefined)
  const active = picked !== undefined

  const start = useCallback((clips: Clip[] = []) => {
    anchor.current = clips[0]?.id
    setPicked(new Map(clips.map((clip) => [clip.id, clip])))
  }, [])
  const end = useCallback(() => setPicked(undefined), [])

  /** Whether the press was meant for the selection. */
  const press = useStableCallback((clips: Clip[], event: MouseEvent): boolean => {
    const visitOf = (wanted: number | undefined) => visits.findIndex(({ parts }) => parts.some(({ clip }) => clip.id === wanted))
    const from = event.shiftKey && active ? visitOf(anchor.current) : -1
    if (!active && !event.metaKey && !event.ctrlKey) return false
    const next = new Map(picked)
    if (from >= 0) {
      const to = visitOf(clips[0].id)
      for (const clip of visits.slice(Math.min(from, to), Math.max(from, to) + 1).flatMap(clipsOf)) next.set(clip.id, clip)
    } else if (clips.every(({ id }) => next.has(id))) {
      for (const { id } of clips) next.delete(id)
    } else {
      for (const clip of clips) next.set(clip.id, clip)
    }
    anchor.current = clips[0].id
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
