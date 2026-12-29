import { Settings2 } from 'lucide-react'
import { animate, motion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { GlassPill } from '@/components/GlassPill'
import { redrawGlass } from '@/lib/redrawGlass'
import { useMediaQuery } from '@/lib/useMediaQuery'
import type { Clip } from './api.ts'
import { ClipList } from './ClipList.tsx'
import { CoverPage, PageBehind } from './CoverPage.tsx'
import { DayPicker } from './DayPicker.tsx'
import { FADE_IN, FADE_OUT } from './motion.ts'
import { Player } from './Player.tsx'
import { usePlayNext } from './preferences.ts'
import { ProfileMenu, useMe } from './ProfileMenu.tsx'
import { SettingsPage } from './SettingsPage.tsx'
import { createClock } from './time.ts'
import { useServerSettings } from './useServerSettings.ts'
import { useSettingsPage } from './useSettingsPage.ts'
import { useTimeline } from './useTimeline.ts'

const DESKTOP_QUERY = '(min-width: 64rem)'
/** How much of the list stays visible while another day loads. */
const LEAVING_VEIL = 0.65

/** Follows the playing clip. Not smoothly from far away, where everything in between would rush past. */
function bringIntoView(row: Element, list: Element) {
  const { top, bottom } = row.getBoundingClientRect()
  const view = list.getBoundingClientRect()
  const near = bottom > view.top - view.height && top < view.bottom + view.height
  const smooth = near && !matchMedia('(prefers-reduced-motion: reduce)').matches
  row.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'instant' })
}

export function App() {
  const { timeline, overview, failed, refresh, loadOlder, loadNewer, goToDay } = useTimeline()
  const me = useMe()
  const settings = useSettingsPage()
  const server = useServerSettings(settings.open)
  const [playNext, setPlayNext] = usePlayNext()
  const isDesktop = useMediaQuery(DESKTOP_QUERY)
  const [chosen, setChosen] = useState<Clip>()
  const scroller = useRef<HTMLDivElement>(null)
  const floating = useRef<HTMLDivElement>(null)
  // Fades the list by covering it: the glass above keeps a picture of the list, which would be a faded one.
  const veil = useRef<HTMLDivElement>(null)
  const jumps = useRef(0)
  const settingsOpener = useRef<HTMLButtonElement>(null)
  const wasCovered = useRef(settings.open)
  const timezone = overview?.timezone
  const clock = useMemo(() => (timezone ? createClock(timezone) : undefined), [timezone])

  const clips = timeline?.clips ?? []
  const position = chosen ? clips.findIndex((clip) => clip.id === chosen.id) : 0
  // The list has the longer version of a clip that grew, but swapping it in would interrupt playback.
  const shown = chosen ?? clips[0]

  const play = useCallback((clip: Clip) => setChosen(clip), [])

  // After rendering, since the chosen clip may be on a page that was only just added.
  useLayoutEffect(() => {
    const row = chosen && document.getElementById(`clip-${chosen.id}`)?.parentElement
    if (row && scroller.current) bringIntoView(row, scroller.current)
  }, [chosen])

  // The page could not hold the focus while it was covered.
  useEffect(() => {
    if (wasCovered.current && !settings.open) settingsOpener.current?.focus({ preventScroll: true })
    wasCovered.current = settings.open
  }, [settings.open])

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
    const jump = ++jumps.current
    if (veil.current) animate(veil.current, { opacity: LEAVING_VEIL }, FADE_OUT)
    const loaded = await goToDay(day, day === overview?.days[0]?.date)
    if (jump !== jumps.current) return
    if (veil.current) animate(veil.current, { opacity: loaded ? [1, 0] : 0 }, FADE_IN)
    if (!loaded) return
    setChosen(undefined)
    scroller.current?.scrollTo({ top: 0 })
  }

  const profile = me && <ProfileMenu me={me} floating={!isDesktop} />
  const settingsButton = (
    <GlassPill placement={isDesktop ? 'resting' : 'floating'}>
      <button ref={settingsOpener} type="button" data-glass-skip="" aria-label="Settings" title="Settings" onClick={settings.show} className="press relative flex size-12 items-center justify-center rounded-full">
        <Settings2 aria-hidden className="size-5" />
      </button>
    </GlassPill>
  )
  const behind = { covered: settings.open, shown: settings.shown, isDesktop }
  const settingsPage = (
    <CoverPage open={settings.open} shown={settings.shown} isDesktop={isDesktop}>
      <SettingsPage server={server} playNext={playNext} onPlayNextChange={setPlayNext} onClose={settings.close} onClipsDeleted={() => void refresh()} />
    </CoverPage>
  )

  if (!timeline || !overview || !clock || !shown) {
    return (
      <>
        <PageBehind {...behind} className="flex h-dvh flex-col items-center justify-center px-6 text-center">
          <CrossFade phase={timeline && overview ? 'empty' : failed ? 'failed' : 'loading'} className="flex flex-col items-center gap-4">
            {timeline && overview ? (
              <div>
                <h1 className="mb-1 text-lg font-semibold">No clips yet</h1>
                <p className="text-muted">The next time a camera records something, it appears here within a few minutes.</p>
              </div>
            ) : failed ? (
              <>
                <p>The server can't be reached. Check that Tailscale is on.</p>
                <button type="button" onClick={() => void refresh()} className="press rounded-full bg-surface px-4 py-2 text-sm font-medium">Try again</button>
              </>
            ) : (
              <p className="appear-late text-muted">Loading clips…</p>
            )}
          </CrossFade>
          {me && <div className="appear fixed inset-x-4 bottom-(--floating-bottom) flex justify-between">{profile}{settingsButton}</div>}
        </PageBehind>
        {settingsPage}
      </>
    )
  }

  return (
    <>
      <PageBehind {...behind} className="flex h-dvh flex-col pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] wide:flex-row lg:gap-8 lg:pl-8">
        <h1 className="sr-only">Clips</h1>
        <div className="flex shrink-0 flex-col px-3 pt-3 wide:min-w-0 wide:flex-1 lg:px-0 lg:pt-0">
          {isDesktop && (
            // Above the player, which the menu grows over.
            <div className="relative z-10 flex h-18 shrink-0 items-end justify-between gap-4">
              <div className={profile && 'appear min-w-0'}>{profile}</div>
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
          {/* The glass over the list pictures it once more when a picture in it has faded in. */}
          <div ref={scroller} data-scroller onTransitionEnd={(event) => event.propertyName === 'opacity' && redrawGlass(floating.current)} className="flex h-full flex-col overflow-y-auto pb-20">
            <ClipList timeline={timeline} overview={overview} clock={clock} selected={shown} failed={failed} onSelect={play} onOlder={loadOlder} onNewer={loadNewer} />
          </div>
          <div ref={veil} aria-hidden data-glass-skip="" className="pointer-events-none absolute inset-0 z-10 bg-background opacity-0" />
          <div aria-hidden data-glass-skip="" className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[calc(var(--floating-bottom)+5rem)] bar-fade" />
          <div ref={floating} className="pointer-events-none absolute inset-x-4 bottom-(--floating-bottom) z-20 grid grid-cols-[1fr_auto_1fr] items-end *:pointer-events-auto">
            <div className="justify-self-start">
              {!isDesktop && profile && (
                <div className="appear relative">
                  <div aria-hidden data-glass-skip="" className="pointer-events-none absolute -inset-9 picture-glow" />
                  {profile}
                </div>
              )}
            </div>
            <DayPicker overview={overview} today={clock.dayOf(Date.now())} onPick={(day) => void pickDay(day)} />
            <div className="justify-self-end">{!isDesktop && settingsButton}</div>
          </div>
        </div>
      </PageBehind>
      {/* Lifts off the clips when they are first there. */}
      <motion.div aria-hidden data-glass-skip="" initial={{ opacity: 1 }} animate={{ opacity: 0, transition: FADE_IN, transitionEnd: { display: 'none' } }} className="pointer-events-none fixed inset-0 z-20 bg-background" />
      {settingsPage}
    </>
  )
}
