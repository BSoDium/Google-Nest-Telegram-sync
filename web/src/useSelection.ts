import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useStableCallback } from '@/lib/useStableCallback'
import { visitsWithout, type Visit } from './visits.ts'

/** Chrome's way to hear of Android's back gesture, which then closes this instead of the app. Escape counts too. */
type Watcher = EventTarget & { destroy: () => void }
const CloseWatcher = (globalThis as { CloseWatcher?: new () => Watcher }).CloseWatcher

/** The visits picked to do something with together. While there is a selection, pressing one adds it or takes it out. `paused` while a question about it is open. */
export function useSelection(visits: Visit[], paused: boolean) {
  const [picked, setPicked] = useState<ReadonlyMap<number, Visit>>()
  /** The last one pressed, from which a range goes on. */
  const anchor = useRef<number>(undefined)
  const active = picked !== undefined

  const start = useCallback((visit?: Visit) => {
    anchor.current = visit?.id
    setPicked(new Map(visit && [[visit.id, visit]]))
  }, [])
  const end = useCallback(() => setPicked(undefined), [])

  /** Whether the press was meant for the selection. */
  const press = useStableCallback((visit: Visit, event: MouseEvent): boolean => {
    const from = event.shiftKey && active ? visits.findIndex(({ id }) => id === anchor.current) : -1
    if (!active && !event.metaKey && !event.ctrlKey) return false
    const next = new Map(picked)
    if (from >= 0) {
      const to = visits.findIndex(({ id }) => id === visit.id)
      for (const between of visits.slice(Math.min(from, to), Math.max(from, to) + 1)) next.set(between.id, between)
    } else if (!next.delete(visit.id)) {
      next.set(visit.id, visit)
    }
    anchor.current = visit.id
    setPicked(next)
    return true
  })

  const leaveOut = useCallback((ids: ReadonlySet<number>) => {
    setPicked((current) => {
      const left = visitsWithout([...(current?.values() ?? [])], ids)
      return left.length ? new Map(left.map((visit) => [visit.id, visit])) : undefined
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
