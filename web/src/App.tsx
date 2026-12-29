import { Clapperboard, Settings2, Video } from 'lucide-react'
import { animate, motion } from 'motion/react'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { GlassPill } from '@/components/GlassPill'
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast'
import { OVERLAY_TINT, SOLID_PANEL_GLASS } from '@/lib/glassLook'
import { followScrolling, pageChanged } from '@/lib/redrawGlass'
import { useSolidGlass } from '@/lib/solidGlass'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { useStableCallback } from '@/lib/useStableCallback'
import type { Clip } from './api.ts'
import { ClipFacts } from './ClipFacts.tsx'
import { ClipList } from './ClipList.tsx'
import { CoverPage, CoverPanel } from './CoverPage.tsx'
import { DesktopClips } from './DesktopClips.tsx'
import { DaysPage } from './DaysPage.tsx'
import { LivePage, LiveView } from './LivePage.tsx'
import { FADE_IN, FADE_OUT } from './motion.ts'
import { Player } from './Player.tsx'
import { usePlayNext } from './preferences.ts'
import { ProfileMenu, useMe } from './ProfileMenu.tsx'
import { SettingsPage } from './SettingsPage.tsx'
import { TabBar } from './TabBar.tsx'
import { createClock } from './time.ts'
import { UpdateNotice } from './UpdateNotice.tsx'
import { useSection, type Section } from './useSection.ts'
import { useServerSettings } from './useServerSettings.ts'
import { useTimeline } from './useTimeline.ts'

const DESKTOP_QUERY = '(min-width: 64rem)'
/** How much of the list stays visible while another day loads. */
const LEAVING_VEIL = 0.65
/** Scrolled further than this, a new clip arrives out of sight. */
const NEAR_TOP_PX = 80
const CORNER_BUTTON = 'press relative flex h-12 items-center gap-2 rounded-full px-4 text-sm font-medium'

/** Lifts off the clips when they are first there. */
const LIFTING_VEIL = <motion.div aria-hidden data-glass-skip="" initial={{ opacity: 1 }} animate={{ opacity: 0, transition: FADE_IN, transitionEnd: { display: 'none' } }} className="pointer-events-none fixed inset-0 z-20 bg-background" />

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
  const { section, shown: alreadyShown, go } = useSection()
  const isDesktop = useMediaQuery(DESKTOP_QUERY)
  // On a large screen, live view takes the place of the chosen clip, and settings are a panel over the clips.
  const panel = isDesktop && section === 'settings'
  const [beneath, setBeneath] = useState(section)
  if (!panel && beneath !== section) setBeneath(section)
  const live = isDesktop && (panel ? beneath : section) === 'live'
  const covered = section !== 'clips' && !(live && !panel)
  // Hidden glass would still melt into glass that lies over it, so the clips are moved out of sight once they are covered. That keeps their scroll position, which removing them would not.
  const [hidden, setHidden] = useState(covered && !panel)
  if (hidden && (!covered || panel)) setHidden(false)
  const server = useServerSettings(section === 'settings')
  const solid = useSolidGlass()
  const [playNext, setPlayNext] = usePlayNext()
  const [chosen, setChosen] = useState<Clip>()
  const scroller = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  // Fades the list by covering it: the glass above keeps a picture of the list, which would be a faded one.
  const veil = useRef<HTMLDivElement>(null)
  const jumps = useRef(0)
  const openers = useRef<Partial<Record<Section, HTMLButtonElement | null>>>({})
  const lastCover = useRef<Exclude<Section, 'clips'>>(undefined)
  const [unseen, setUnseen] = useState<ReadonlySet<number>>(new Set())
  const timezone = overview?.timezone
  const clock = useMemo(() => (timezone ? createClock(timezone) : undefined), [timezone])

  const clips = timeline?.clips ?? []
  const position = chosen ? clips.findIndex((clip) => clip.id === chosen.id) : 0
  // The list has the longer version of a clip that grew, but swapping it in would interrupt playback.
  const shown = chosen ?? clips[0]

  const play = useStableCallback((clip: Clip) => {
    if (live) go('clips')
    setChosen(clip)
    setUnseen((ids) => (ids.has(clip.id) ? new Set([...ids].filter((id) => id !== clip.id)) : ids))
  })

  // After rendering, since the chosen clip may be on a page that was only just added.
  useLayoutEffect(() => {
    const row = chosen && document.getElementById(`clip-${chosen.id}`)?.parentElement
    if (row && scroller.current) bringIntoView(row, scroller.current)
  }, [chosen])

  // The page could not hold the focus while it was covered.
  useEffect(() => {
    if (!covered && lastCover.current) openers.current[lastCover.current]?.focus({ preventScroll: true })
    lastCover.current = covered ? section : undefined
  }, [section, covered])

  // Before the page is shown, so that the tab bar never holds a picture of the one that was there.
  const pageUnderTabs = useCallback(() => pageChanged(tabs.current), [])
  useLayoutEffect(pageUnderTabs, [section, timeline, pageUnderTabs])

  useEffect(followScrolling, [])

  // In the list a new clip makes room for itself. Where that can't be seen, it is announced.
  const announce = useStableCallback((arrived: ReadonlySet<number>) => {
    const newest = clips.find((clip) => arrived.has(clip.id))
    if (!newest || !clock || (!covered && (scroller.current?.scrollTop ?? 0) < NEAR_TOP_PX)) return
    toast(arrived.size === 1 ? 'New clip' : `${arrived.size} new clips`, {
      id: 'new-clips',
      description: `${clock.time(newest.startedAt)}, ${newest.camera}`,
      action: {
        label: 'Watch',
        onAction: () => {
          go('clips')
          play(newest)
        },
      },
    })
  })
  const arrived = timeline?.arrived
  useEffect(() => {
    if (!arrived?.size) return
    setUnseen((ids) => new Set([...ids, ...arrived]))
    announce(arrived)
  }, [arrived, announce])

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
      if (event.ctrlKey || event.metaKey || event.altKey || covered || document.querySelector('dialog[open]')) return
      // From live view, the clip that was there before comes first.
      if (live && shown && (event.key === 'j' || event.key === 'k')) return play(shown)
      if (event.key === 'j' && older) play(older)
      if (event.key === 'k') void playNewer()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [older, shown, live, play, playNewer, covered])

  const pickDay = async (day: string) => {
    if (section !== 'clips') go('clips')
    const jump = ++jumps.current
    if (veil.current) animate(veil.current, { opacity: LEAVING_VEIL }, FADE_OUT)
    const loaded = await goToDay(day, day === overview?.days[0]?.date)
    if (jump !== jumps.current) return
    if (veil.current) animate(veil.current, { opacity: loaded ? [1, 0] : 0 }, FADE_IN)
    if (!loaded) return
    setChosen(undefined)
    scroller.current?.scrollTo({ top: 0 })
  }

  /** Plays the clip of that minute, or opens the whole day. */
  const pickMoment = async (day: string, minute?: number) => {
    if (minute === undefined || !clock) return pickDay(day)
    const starts = (clip: Clip) => clock.dayOf(clip.startedAt) === day && clock.minuteOfDay(clip.startedAt) === minute
    const listed = clips.find(starts)
    if (listed) return play(listed)
    const jump = ++jumps.current
    if (veil.current) animate(veil.current, { opacity: LEAVING_VEIL }, FADE_OUT)
    // Also done once it has gone past that minute, as the clip may have been deleted.
    const reached = (clip: Clip) => starts(clip) || clock.dayOf(clip.startedAt) < day
    const loaded = await goToDay(day, day === overview?.days[0]?.date, reached)
    if (jump !== jumps.current) return
    if (veil.current) animate(veil.current, { opacity: loaded ? [1, 0] : 0 }, FADE_IN)
    const found = loaded?.clips.find(starts)
    if (found) play(found)
  }

  const pickClip = useStableCallback((day: string, minute?: number) => void pickMoment(day, minute))

  const profile = me && <ProfileMenu me={me} floating={!isDesktop} />
  const cornerButton = (target: Exclude<Section, 'clips'>, label: string, icon: ReactNode) => (
    <GlassPill>
      <button ref={(button) => void (openers.current[target] = button)} type="button" data-glass-skip="" aria-pressed={target === 'live' ? live : undefined} onClick={() => go(target === section ? 'clips' : target)} className={CORNER_BUTTON}>
        {icon}
        {label}
      </button>
    </GlassPill>
  )
  const desktopBar = isDesktop && (
    // Above the player, which the menu grows over.
    <div className="relative z-10 flex h-20 shrink-0 items-center justify-between gap-4">
      <div className={profile && 'appear min-w-0'}>{profile}</div>
      <div className="flex gap-2">
        {cornerButton('live', live ? 'Back to clip' : 'Live', live ? <Clapperboard aria-hidden className="size-5" /> : <Video aria-hidden className="size-5" />)}
        {cornerButton('settings', 'Settings', <Settings2 aria-hidden className="size-5" />)}
      </div>
    </div>
  )
  const closePanel = useStableCallback(() => go(live ? 'live' : 'clips'))
  const settings = <SettingsPage server={server} playNext={playNext} onPlayNextChange={setPlayNext} onBack={isDesktop ? closePanel : undefined} panel={isDesktop} onClipsDeleted={() => void refresh()} />
  const back = isDesktop ? () => go('clips') : undefined
  // Keyed, so that it stays the same one when the clips have loaded: the tab bar would otherwise start over.
  const around = (
    <Fragment key="around">
      <CoverPage section={live || panel ? 'clips' : section} shown={alreadyShown} isDesktop={isDesktop} onCovered={() => setHidden(true)} onArrived={pageUnderTabs}>
        {section === 'live' ? (
          <LivePage onBack={back} />
        ) : section === 'days' ? (
          <DaysPage days={overview?.days ?? []} today={clock?.dayOf(Date.now()) ?? ''} onPick={(day) => void pickDay(day)} onBack={back} />
        ) : settings}
      </CoverPage>
      <CoverPanel open={panel} shown={alreadyShown} label="Settings" onClose={closePanel}>{settings}</CoverPanel>
      <UpdateNotice />
      {!isDesktop && (
        // Left out of each other's picture: the two lie side by side, and drawing one glass into another is the slowest part of it.
        <div ref={tabs} data-glass-skip="" className="tabs pointer-events-none fixed bottom-(--floating-bottom) z-40 flex items-end justify-center gap-2 *:pointer-events-auto">
          <TabBar section={section} onChange={go} />
          {/* Its place is kept, or the bar would move once it is known who is signed in. */}
          <div className="size-[62px] shrink-0">{profile && <div className="appear">{profile}</div>}</div>
        </div>
      )}
      <GlassToaster side="top" align={isDesktop ? 'end' : 'center'} gather={!solid} {...(solid ? SOLID_PANEL_GLASS : { tint: OVERLAY_TINT })} />
    </Fragment>
  )

  if (!timeline || !overview || !clock || !shown) {
    return (
      <>
        <main data-glass-layer="" inert={covered} data-hidden={hidden || undefined} className="flex h-dvh flex-col data-hidden:invisible data-hidden:translate-x-[200vw] px-8">
          {desktopBar}
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <CrossFade phase={timeline && overview ? 'empty' : failed ? 'failed' : 'loading'} className="flex flex-col items-center gap-4">
              {timeline && overview ? (
                <div>
                  <h1 className="mb-1 text-lg font-semibold">No clips yet</h1>
                  <p className="text-muted">The next time a camera records something, it appears here within a few minutes.</p>
                </div>
              ) : failed ? (
                <>
                  <p>The clips couldn't be loaded.</p>
                  <button type="button" onClick={() => void refresh()} className="press rounded-full bg-surface px-4 py-2 text-sm font-medium">Try again</button>
                </>
              ) : (
                <p className="appear-late text-muted">Loading clips…</p>
              )}
            </CrossFade>
          </div>
        </main>
        {around}
      </>
    )
  }

  const player = (
    <Player
      clip={shown}
      clock={clock}
      autoPlay={chosen !== undefined}
      covered={covered || live}
      archiveConnected={overview.archiveConnected}
      onOlder={older && (() => play(older))}
      onNewer={newer || canLoadNewer ? () => void playNewer() : undefined}
      onEnded={() => playNext && void playNewer()}
      facts={isDesktop && <ClipFacts clip={shown} previous={older} />}
    />
  )
  const list = <ClipList timeline={timeline} overview={overview} clock={clock} selected={shown} live={live} failed={failed} unseen={unseen} onSelect={play} onOlder={loadOlder} onNewer={loadNewer} onPick={isDesktop ? pickClip : undefined} />
  // Fades the list without fading what glass pictures.
  const listVeil = <div ref={veil} aria-hidden data-glass-skip="" className="pointer-events-none absolute inset-0 z-10 bg-background opacity-0" />

  if (isDesktop) {
    return (
      <>
        <main data-glass-layer="" inert={covered} data-hidden={hidden || undefined} data-under-panel={panel || undefined} className="flex h-dvh flex-col px-8 pb-6 data-hidden:invisible data-hidden:translate-x-[200vw]">
          <h1 className="sr-only">Clips</h1>
          <DesktopClips
            bar={desktopBar}
            player={player}
            live={live && <LiveView />}
            list={
              // Its own stack, below the bar and the menu that grows out of it.
              <div className="relative isolate -mx-4 -mt-3 min-h-0 flex-1">
                <div ref={scroller} data-scroller className="h-full overflow-y-auto">{list}</div>
                {listVeil}
                {/* A day that is pushed out fades away instead of being cut off. */}
                <div aria-hidden data-glass-skip="" className="pointer-events-none absolute inset-x-0 top-0 z-30 h-3 bg-linear-to-b from-background to-transparent" />
              </div>
            }
            overview={overview}
            clock={clock}
            selected={shown}
            onPick={pickClip}
          />
        </main>
        {LIFTING_VEIL}
        {around}
      </>
    )
  }

  return (
    <>
      <main data-glass-layer="" inert={covered} data-hidden={hidden || undefined} className="flex h-dvh flex-col data-hidden:invisible data-hidden:translate-x-[200vw] pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] wide:flex-row">
        <h1 className="sr-only">Clips</h1>
        <div className="flex shrink-0 flex-col px-3 pt-3 wide:min-w-0 wide:flex-1">
          {player}
        </div>
        <div className="relative min-h-0 flex-1 border-t border-line wide:max-w-md wide:flex-none wide:basis-2/5 wide:border-t-0 wide:border-l">
          {/* The tab bar pictures the list once more when a picture in it has faded in. */}
          <div ref={scroller} data-scroller onTransitionEnd={(event) => event.propertyName === 'opacity' && pageUnderTabs()} className="flex h-full flex-col overflow-y-auto pb-[calc(var(--floating-bottom)+5rem)]">
            {list}
          </div>
          {listVeil}
        </div>
      </main>
      {LIFTING_VEIL}
      {around}
    </>
  )
}
