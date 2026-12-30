import { useCallback, useEffect, useRef, useState } from 'react'
import { keepEqual } from '@/lib/keepEqual'
import { onServerBack } from '@/lib/serverReachability'
import { fetchBackTo, fetchClips, fetchOlderClips, fetchOverview, type Clip, type ClipPage, type Overview } from './api.ts'
import { dropDeletedFootage } from './deletedFootage.ts'
import { addNewer, addOlder, fromPage, refreshLatest, without, type Timeline } from './timeline.ts'

const REFRESH_MS = 30_000

export function useTimeline() {
  const [timeline, setTimeline] = useState<Timeline>()
  const [overview, setOverview] = useState<Overview>()
  const [failed, setFailed] = useState(false)
  const latest = useRef<Timeline>(undefined)
  // Raised whenever the list is replaced, so that answers meant for the previous one are ignored.
  const generation = useRef(0)
  const loading = useRef(new Set<string>())

  const update = useCallback((next: Timeline) => {
    latest.current = next
    setTimeline(next)
  }, [])

  const load = useCallback(
    async (name: string, request: () => Promise<ClipPage>, merge: (current: Timeline | undefined, page: ClipPage) => Timeline) => {
      const startedIn = generation.current
      const key = `${name}:${startedIn}`
      if (loading.current.has(key)) return undefined
      loading.current.add(key)
      try {
        const page = await request()
        if (startedIn !== generation.current) return undefined
        const next = merge(latest.current, page)
        update(next)
        setFailed(false)
        return next
      } catch (error) {
        console.warn('Could not load clips', error)
        if (startedIn === generation.current) setFailed(true)
        return undefined
      } finally {
        loading.current.delete(key)
      }
    },
    [update],
  )

  const refresh = useCallback(async () => {
    fetchOverview().then((next) => {
      setOverview((known) => keepEqual(known, next))
      void dropDeletedFootage(next.lastDeletedAt)
    }, (error: unknown) => console.warn('Could not load the overview', error))
    if (latest.current?.hasNewer) return
    await load('refresh', () => fetchClips(), (current, page) => (current ? refreshLatest(current, page) : fromPage(page)))
  }, [load])

  const loadOlder = useCallback(async () => {
    const last = latest.current?.clips.at(-1)
    if (!last || !latest.current?.hasOlder) return
    await load('older', () => fetchOlderClips(last.cursor), (current, page) =>
      // A refresh may have replaced the end of the list in the meantime.
      current?.clips.at(-1)?.id === last.id ? addOlder(current, page) : current!)
  }, [load])

  const loadNewer = useCallback(async () => {
    const first = latest.current?.clips[0]
    if (!first || !latest.current?.hasNewer) return undefined
    return load('newer', () => fetchClips({ after: first.cursor }), (current, page) =>
      current?.clips[0]?.id === first.id ? addNewer(current, page) : current!)
  }, [load])

  /** Loads as far back as the clip that is `reached`, if one is asked for. */
  const goToDay = useCallback((day: string, isLatestDay: boolean, reached?: (clip: Clip) => boolean) => {
    generation.current += 1
    const request = () => (reached ? fetchBackTo(day, reached) : isLatestDay ? fetchClips() : fetchClips({ day }))
    return load('jump', request, (_, page) => fromPage(page, !isLatestDay))
  }, [load])

  /** Takes out clips that were deleted on the server. */
  const remove = useCallback((ids: ReadonlySet<number>) => {
    // An answer from before they were deleted would bring them back.
    generation.current += 1
    if (latest.current) update(without(latest.current, ids))
    void refresh()
  }, [update, refresh])

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    refreshIfVisible()
    const timer = setInterval(refreshIfVisible, REFRESH_MS)
    document.addEventListener('visibilitychange', refreshIfVisible)
    const stopListening = onServerBack(refreshIfVisible)
    return () => {
      stopListening()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [refresh])

  return { timeline, overview, failed, refresh, loadOlder, loadNewer, goToDay, remove }
}
