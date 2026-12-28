import { Settings2 } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { GlassPill } from '@/components/GlassPill'
import { useMediaQuery } from '@/lib/useMediaQuery'
import type { Clip } from './api.ts'
import { ClipList } from './ClipList.tsx'
import { DayPicker } from './DayPicker.tsx'
import { Player } from './Player.tsx'
import { usePlayNext } from './preferences.ts'
import { ProfileMenu, useMe } from './ProfileMenu.tsx'
import { SettingsPage } from './SettingsPage.tsx'
import { createClock } from './time.ts'
import { useSettingsPage } from './useSettingsPage.ts'
import { useTimeline } from './useTimeline.ts'

const DESKTOP_QUERY = '(min-width: 64rem)'

export function App() {
  const { timeline, overview, failed, refresh, loadOlder, loadNewer, goToDay } = useTimeline()
  const me = useMe()
  const settings = useSettingsPage()
  const [playNext, setPlayNext] = usePlayNext()
  const isDesktop = useMediaQuery(DESKTOP_QUERY)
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
      if (event.ctrlKey || event.metaKey || event.altKey || settings.open || document.querySelector('dialog[open]')) return
      if (event.key === 'j' && older) play(older)
      if (event.key === 'k') void playNewer()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [older, play, playNewer, settings.open])

  const pickDay = async (day: string) => {
    const loaded = await goToDay(day, day === overview?.days[0]?.date)
    if (!loaded) return
    setChosen(undefined)
    scroller.current?.scrollTo({ top: 0 })
  }

  const profile = me && <ProfileMenu me={me} floating={!isDesktop} />
  const settingsButton = (
    <GlassPill placement={isDesktop ? 'resting' : 'floating'}>
      <button type="button" data-glass-skip="" aria-label="Settings" title="Settings" onClick={settings.show} className="relative flex size-12 items-center justify-center rounded-full">
        <Settings2 aria-hidden className="size-5" />
      </button>
    </GlassPill>
  )
  const settingsPage = settings.open && (
    <SettingsPage playNext={playNext} onPlayNextChange={setPlayNext} onClose={settings.close} onClipsDeleted={() => void refresh()} />
  )

  if (!timeline || !overview || !clock || !shown) {
    return (
      <>
        <main inert={settings.open} className="flex h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
          {timeline && overview ? (
            <div>
              <h1 className="mb-1 text-lg font-semibold">No clips yet</h1>
              <p className="text-muted">The next time a camera records something, it appears here within a few minutes.</p>
            </div>
          ) : failed ? (
            <>
              <p>The server can't be reached. Check that Tailscale is on.</p>
              <button type="button" onClick={() => void refresh()} className="rounded-full bg-surface px-4 py-2 text-sm font-medium">Try again</button>
            </>
          ) : (
            <p className="text-muted">Loading clips…</p>
          )}
          {me && <div className="fixed inset-x-4 bottom-(--floating-bottom) flex justify-between">{profile}{settingsButton}</div>}
        </main>
        {settingsPage}
      </>
    )
  }

  return (
    <>
      <main inert={settings.open} className="flex h-dvh flex-col pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] wide:flex-row lg:gap-8 lg:pl-8">
        <h1 className="sr-only">Clips</h1>
        <div className="flex shrink-0 flex-col wide:min-w-0 wide:flex-1">
          {isDesktop && (
            // Above the player, which the menu grows over.
            <div className="relative z-10 flex h-18 shrink-0 items-end justify-between gap-4">
              <div className="min-w-0">{profile}</div>
              {settingsButton}
            </div>
          )}
          <Player
            clip={shown}
            clock={clock}
            autoPlay={chosen !== undefined}
            covered={settings.open}
            archiveConnected={overview.archiveConnected}
            onOlder={older && (() => play(older))}
            onNewer={newer || canLoadNewer ? () => void playNewer() : undefined}
            onEnded={() => playNext && void playNewer()}
          />
        </div>
        <div className="relative min-h-0 flex-1 border-t border-line wide:max-w-md wide:flex-none wide:basis-2/5 wide:border-t-0 wide:border-l">
          <div ref={scroller} data-scroller className="flex h-full flex-col overflow-y-auto pb-20">
            <ClipList timeline={timeline} overview={overview} clock={clock} selected={shown} failed={failed} onSelect={play} onOlder={loadOlder} onNewer={loadNewer} />
          </div>
          <div aria-hidden data-glass-skip="" className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[calc(var(--floating-bottom)+5rem)] bar-fade" />
          <div className="pointer-events-none absolute inset-x-4 bottom-(--floating-bottom) z-20 grid grid-cols-[1fr_auto_1fr] items-end *:pointer-events-auto">
            <div className="relative justify-self-start">
              {!isDesktop && profile && <div aria-hidden data-glass-skip="" className="pointer-events-none absolute -inset-9 picture-glow" />}
              {!isDesktop && profile}
            </div>
            <DayPicker overview={overview} today={clock.dayOf(Date.now())} onPick={(day) => void pickDay(day)} />
            <div className="justify-self-end">{!isDesktop && settingsButton}</div>
          </div>
        </div>
      </main>
      {settingsPage}
    </>
  )
}
