import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Clip } from './api.ts'
import { ClipList } from './ClipList.tsx'
import { DayPicker } from './DayPicker.tsx'
import { Player } from './Player.tsx'
import { createClock } from './time.ts'
import { useTimeline } from './useTimeline.ts'

export function App() {
  const { timeline, overview, failed, refresh, loadOlder, loadNewer, goToDay } = useTimeline()
  const [chosen, setChosen] = useState<Clip>()
  const scroller = useRef<HTMLDivElement>(null)
  const timezone = overview?.timezone
  const clock = useMemo(() => (timezone ? createClock(timezone) : undefined), [timezone])

  const clips = timeline?.clips ?? []
  const position = chosen ? clips.findIndex((clip) => clip.id === chosen.id) : 0
  // The list has the longer version of a clip that grew, but swapping it in would interrupt playback.
  const shown = chosen ?? clips[0]

  const play = useCallback((clip: Clip) => setChosen(clip), [])

  // After rendering, since the chosen clip may be on a page that was only just added.
  useLayoutEffect(() => {
    if (chosen) document.getElementById(`clip-${chosen.id}`)?.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [chosen])

  const older = position >= 0 ? clips[position + 1] : undefined
  const newer = position > 0 ? clips[position - 1] : undefined
  const canLoadNewer = position === 0 && timeline?.hasNewer === true

  const playNewer = useCallback(async () => {
    if (newer) return play(newer)
    if (!canLoadNewer || !shown) return
    const loaded = await loadNewer()
    const index = loaded?.clips.findIndex((clip) => clip.id === shown.id) ?? -1
    if (loaded && index > 0) play(loaded.clips[index - 1])
  }, [newer, canLoadNewer, shown, loadNewer, play])

  useEffect(() => {
    if (older || !shown || position < 0) return
    void loadOlder()
  }, [older, shown, position, loadOlder])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return
      if (event.key === 'j' && older) play(older)
      if (event.key === 'k') void playNewer()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [older, play, playNewer])

  const pickDay = async (day: string) => {
    const loaded = await goToDay(day, day === overview?.days[0]?.date)
    if (!loaded) return
    setChosen(undefined)
    scroller.current?.scrollTo({ top: 0 })
  }

  if (!timeline || !overview || !clock) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        {failed ? (
          <>
            <p>The server can't be reached. Check that Tailscale is on.</p>
            <button type="button" onClick={() => void refresh()} className="rounded-lg bg-surface px-4 py-2 text-sm font-medium">Try again</button>
          </>
        ) : (
          <p className="text-muted">Loading clips…</p>
        )}
      </main>
    )
  }

  if (!shown) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-1 px-6 text-center">
        <h1 className="text-lg font-semibold">No clips yet</h1>
        <p className="text-muted">The next time a camera records something, it appears here within a few minutes.</p>
      </main>
    )
  }

  return (
    <main className="flex h-dvh flex-col pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] wide:flex-row lg:gap-8 lg:pl-8">
      <h1 className="sr-only">Clips</h1>
      <div className="shrink-0 wide:min-w-0 wide:flex-1">
        <Player
          clip={shown}
          clock={clock}
          autoPlay={chosen !== undefined}
          archiveConnected={overview.archiveConnected}
          onOlder={older && (() => play(older))}
          onNewer={newer || canLoadNewer ? () => void playNewer() : undefined}
          onEnded={() => void playNewer()}
        />
      </div>
      <div className="relative min-h-0 flex-1 border-t border-line wide:max-w-md wide:flex-none wide:basis-2/5 wide:border-t-0 wide:border-l">
        <div ref={scroller} data-scroller className="flex h-full flex-col overflow-y-auto pb-20">
          <ClipList timeline={timeline} overview={overview} clock={clock} selected={shown} failed={failed} onSelect={play} onOlder={loadOlder} onNewer={loadNewer} />
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center gap-2 bg-linear-to-t from-background to-transparent pt-8 pb-[max(1rem,env(safe-area-inset-bottom))] *:pointer-events-auto">
          <DayPicker overview={overview} today={clock.dayOf(Date.now())} onPick={(day) => void pickDay(day)} />
        </div>
      </div>
    </main>
  )
}
