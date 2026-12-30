import { Settings2, Video } from 'lucide-react'
import { animate, motion } from 'motion/react'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { CrossFade } from '@/components/CrossFade'
import { GlassPill } from '@/components/GlassPill'
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast'
import { isDialogOpen } from '@/lib/dialogs'
import { OVERLAY_TINT, SOLID_PANEL_GLASS } from '@/lib/glassLook'
import { followScrolling, pageChanged, redrawGlass } from '@/lib/redrawGlass'
import { useSolidGlass } from '@/lib/solidGlass'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { useStableCallback } from '@/lib/useStableCallback'
import { deleteClips, type Clip } from './api.ts'
import { ClipFacts } from './ClipFacts.tsx'
import { ClipList } from './ClipList.tsx'
import { ClipScrollBar } from './ClipScrollBar.tsx'
import { CoverPage, CoverPanel } from './CoverPage.tsx'
import { DesktopClips } from './DesktopClips.tsx'
import { DeleteClipDialog } from './DeleteDialog.tsx'
import { DaysPage } from './DaysPage.tsx'
import { LivePage, LiveView } from './LivePage.tsx'
import { keepLabel } from './format.ts'
import { FADE_IN, FADE_OUT } from './motion.ts'
import { Player } from './Player.tsx'
import { usePlayNext } from './preferences.ts'
import { ProfileMenu, useMe } from './ProfileMenu.tsx'
import { SelectionBar } from './SelectionBar.tsx'
import { SettingsPage } from './SettingsPage.tsx'
import { TabBar } from './TabBar.tsx'
import { createClock, dayLabel, type Clock } from './time.ts'
import { UpdateNotice } from './UpdateNotice.tsx'
import { useBookmarks } from './useBookmarks.ts'
import { useSection } from './useSection.ts'
import { useSelection } from './useSelection.ts'
import { useServerSettings } from './useServerSettings.ts'
import { without } from './timeline.ts'
import { useTimeline } from './useTimeline.ts'
import { clipsOf, groupVisits, toVisit, visitsWithout, type Visit } from './visits.ts'

const DESKTOP_QUERY = '(min-width: 64rem)'
/** How much of the list stays visible while another day loads. */
const LEAVING_VEIL = 0.65
/** Scrolled further than this, a new clip arrives out of sight. */
const NEAR_TOP_PX = 80
const MS_PER_DAY = 86_400_000
const BAR_BUTTON = 'press relative flex h-(--bar-control) items-center gap-2 rounded-full px-4 text-sm font-medium'

/** Lifts off the clips when they are first there. */
const LIFTING_VEIL = <motion.div aria-hidden data-glass-skip="" initial={{ opacity: 1 }} animate={{ opacity: 0, transition: FADE_IN, transitionEnd: { display: 'none' } }} className="pointer-events-none fixed inset-0 z-20 bg-background" />

function whatToDelete(visits: Visit[], clock: Clock): string | number {
  if (visits.length > 1) return visits.length
  const [{ startedAt, endedAt, parts }] = visits
  const day = dayLabel(clock.dayOf(startedAt), clock.dayOf(Date.now()))
  return parts.length > 1 ? `${day}, ${clock.time(startedAt)} to ${clock.time(endedAt)}` : `${day}, ${clock.timeWithSeconds(startedAt)}`
}

/** Follows the playing clip. Not smoothly from far away, where everything in between would rush past. */
function bringIntoView(row: Element, list: Element) {
  const { top, bottom } = row.getBoundingClientRect()
  const view = list.getBoundingClientRect()
  const near = bottom > view.top - view.height && top < view.bottom + view.height
  const smooth = near && !matchMedia('(prefers-reduced-motion: reduce)').matches
  row.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'instant' })
}

export function App() {
  const { timeline, overview, failed, refresh, loadOlder, loadNewer, goToDay, remove } = useTimeline()
  const me = useMe()
  const bookmarks = useBookmarks()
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
  const [moment, setMoment] = useState<{ position: number }>()
  // It took the place of a deleted one, and nobody asked to see it.
  const [waits, setWaits] = useState<number>()
  /** On a large screen, where they take the place of the chart of all days. */
  const [showsBookmarks, setShowsBookmarks] = useState(false)
  const [deleting, setDeleting] = useState<Visit[]>()
  const scroller = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  // Fades the list by covering it: the glass above keeps a picture of the list, which would be a faded one.
  const veil = useRef<HTMLDivElement>(null)
  const jumps = useRef(0)
  /** The clip is only chosen to keep it, so the list doesn't go to it. */
  const stays = useRef(false)
  const settingsButton = useRef<HTMLButtonElement>(null)
  const wasPanel = useRef(false)
  const [onAir, setOnAir] = useState(false)
  const [unseen, setUnseen] = useState<ReadonlySet<number>>(new Set())
  const timezone = overview?.timezone
  const clock = useMemo(() => (timezone ? createClock(timezone) : undefined), [timezone])

  const clips = timeline?.clips ?? []
  const visits = useMemo(() => groupVisits(timeline?.clips ?? []), [timeline])
  const selection = useSelection(visits, deleting !== undefined)
  /** The last one that was in the list, which may since have gone to another day. */
  const known = useRef<Visit>(undefined)
  const position = chosen ? visits.findIndex(({ parts }) => parts.some(({ clip }) => clip.id === chosen.id)) : 0
  // The list has the longer version of a clip that grew, but swapping it in would interrupt playback.
  const shown = chosen ?? visits[0]?.parts[0].clip
  const listed: Visit | undefined = visits[position]
  const shownVisit = useMemo(() => {
    const visit = listed ?? (known.current?.id === shown?.visit ? known.current : undefined)
    known.current = visit
    return shown && toVisit(visit ? clipsOf(visit).map((clip) => (clip.id === shown.id ? shown : clip)) : [shown])
  }, [listed, shown])

  const play = useStableCallback((clip: Clip, position?: number, paused = false) => {
    if (live) go('clips')
    setChosen(clip)
    setMoment(position === undefined ? undefined : { position })
    setWaits(paused ? clip.id : undefined)
    const seen = new Set(clips.filter(({ visit }) => visit === clip.visit).map(({ id }) => id))
    setUnseen((ids) => ([...ids].some((id) => seen.has(id)) ? new Set([...ids].filter((id) => !seen.has(id))) : ids))
  })

  const playVisit = (visit: Visit) => play(visit.parts[0].clip)

  const press = useStableCallback((visit: Visit, event: MouseEvent) => {
    if (!selection.press(visit, event)) playVisit(visit)
  })

  // After rendering, since the chosen clip may be on a page that was only just added.
  useLayoutEffect(() => {
    if (stays.current) return void (stays.current = false)
    const row = chosen && document.getElementById(`clip-${chosen.visit}`)?.closest('li')
    if (row && scroller.current) bringIntoView(row, scroller.current)
  }, [chosen])

  // The page could not hold the focus while it was covered.
  useEffect(() => {
    if (!covered && wasPanel.current) settingsButton.current?.focus({ preventScroll: true })
    wasPanel.current = panel
  }, [panel, covered])

  // Before the page is shown, so that the tab bar never holds a picture of the one that was there.
  const pageUnderTabs = useCallback(() => pageChanged(tabs.current), [])
  useLayoutEffect(pageUnderTabs, [section, timeline, pageUnderTabs])

  useEffect(followScrolling, [])

  // In the list a new clip makes room for itself. Where that can't be seen, it is announced.
  const announce = useStableCallback((arrived: ReadonlySet<number>) => {
    // A visit that goes on is not announced again with each of its clips.
    const begun = visits.filter(({ id }) => arrived.has(id))
    const newest = begun[0]
    if (!newest || !clock || (!covered && (scroller.current?.scrollTop ?? 0) < NEAR_TOP_PX)) return
    toast(begun.length === 1 ? 'New clip' : `${begun.length} new clips`, {
      id: 'new-clips',
      description: `${clock.time(newest.startedAt)}, ${newest.camera}`,
      action: {
        label: 'Watch',
        onAction: () => {
          go('clips')
          playVisit(newest)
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

  const older = position >= 0 ? visits[position + 1] : undefined
  const newer = position > 0 ? visits[position - 1] : undefined
  const canLoadNewer = position === 0 && timeline?.hasNewer === true

  const playNewer = useCallback(async () => {
    if (newer) return play(newer.parts[0].clip)
    if (!canLoadNewer || !shown) return
    const loaded = groupVisits((await loadNewer())?.clips ?? [])
    const index = loaded.findIndex(({ id }) => id === shown.visit)
    if (index > 0) play(loaded[index - 1].parts[0].clip)
  }, [newer, canLoadNewer, shown, loadNewer, play])

  /** Goes on with the visit, and after its end with the next one, if that is wanted. */
  const playOn = async () => {
    if (!shown || !shownVisit) return
    // It was recorded further while it played.
    const latest = clips.find(({ id }) => id === shown.id)
    if (latest && latest.durationMs > shown.durationMs) return play(latest, shown.durationMs)
    const after = (visit: Visit | undefined) => visit?.parts[visit.parts.findIndex(({ clip }) => clip.id === shown.id) + 1]?.clip
    // The list can end in the middle of a visit, when it was opened at a day.
    const next = after(shownVisit) ?? (canLoadNewer ? after(groupVisits((await loadNewer())?.clips ?? []).find(({ id }) => id === shown.visit)) : undefined)
    if (next) return play(next)
    if (playNext) void playNewer()
  }

  useEffect(() => {
    if (older || !shown || position < 0) return
    void loadOlder()
  }, [older, shown, position, loadOlder])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || covered || isDialogOpen()) return
      // From live view, the clip that was there before comes first.
      if (live && shown && (event.key === 'j' || event.key === 'k')) return play(shown)
      if (event.key === 'j' && older) play(older.parts[0].clip)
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

  /** Only the list goes there. What is watched beside it stays. */
  const scrollToDay = async (day: string) => {
    const jump = ++jumps.current
    if (!chosen && shown) {
      stays.current = true
      setChosen(shown)
      setWaits(shown.id)
    }
    const loaded = await goToDay(day, day === overview?.days[0]?.date)
    if (jump !== jumps.current) return
    if (loaded) scroller.current?.scrollTo({ top: 0 })
    if (veil.current) animate(veil.current, { opacity: loaded ? [1, 0] : 0 }, FADE_IN)
  }
  const veilList = (away: boolean) => {
    if (veil.current) animate(veil.current, { opacity: away ? LEAVING_VEIL : 0 }, FADE_OUT)
  }

  const goToNewest = () => {
    if (overview?.days.length) void pickDay(overview.days[0].date)
  }

  /** Like in other apps, the open tab leads back to its top. */
  const backToTop = () => {
    if (section !== 'clips') return
    if (timeline?.hasNewer) return goToNewest()
    scroller.current?.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }

  /** Plays the clip that `matches`, once the list has gone back as far as `day` for it. */
  const playFrom = async (day: string, matches: (clip: Clip) => boolean, isPast: (clip: Clip) => boolean, position?: number) => {
    const listed = clips.find(matches)
    if (listed) return play(listed, position)
    const jump = ++jumps.current
    if (veil.current) animate(veil.current, { opacity: LEAVING_VEIL }, FADE_OUT)
    // Also done once it has gone past it, as the clip may have been deleted.
    const loaded = await goToDay(day, day === overview?.days[0]?.date, (clip) => matches(clip) || isPast(clip))
    if (jump !== jumps.current) return
    if (veil.current) animate(veil.current, { opacity: loaded ? [1, 0] : 0 }, FADE_IN)
    const found = loaded?.clips.find(matches)
    if (found) play(found, position)
  }

  /** Plays the clip of that minute, or opens the whole day. */
  const pickMoment = async (day: string, minute?: number) => {
    if (minute === undefined || !clock) return pickDay(day)
    const starts = (clip: Clip) => clock.dayOf(clip.startedAt) === day && clock.minuteOfDay(clip.startedAt) === minute
    return playFrom(day, starts, (clip) => clock.dayOf(clip.startedAt) < day)
  }

  const playMoment = useStableCallback((clip: Clip, position: number) => {
    if (!clock) return
    go('clips')
    void playFrom(clock.dayOf(clip.startedAt), ({ id }) => id === clip.id, ({ startedAt }) => startedAt < clip.startedAt, position)
  })

  // A phone has them at the top of its page of days.
  const findBookmarks = () => (isDesktop ? setShowsBookmarks(true) : go('days'))

  const nameBookmark = useStableCallback((clip: Clip, position: number, label: string) => changeBookmark(clip, position, true, label))

  const bookmark = (clip: Clip, position: number, on: boolean) => {
    if (!on) return removeBookmark(clip, position)
    if (clock && !(isDesktop && showsBookmarks)) {
      toast(`Bookmarked ${clock.timeWithSeconds(clip.startedAt + position)}`, { id: 'bookmark', action: { label: 'Show all', onAction: findBookmarks } })
    }
    changeBookmark(clip, position, true)
  }

  const removeBookmark = useStableCallback((clip: Clip, position: number) => {
    const label = bookmarks.labelOf(clip.id, position)
    // Only its bookmark still keeps a visit that is past the age limit.
    const keepDays = server.settings?.keepDays
    const expires = keepDays && bookmarks.clips.filter(({ visit }) => visit === clip.visit).flatMap((marked) => marked.bookmarks).length === 1 && clip.startedAt < Date.now() - keepDays * MS_PER_DAY
    toast(label ? `Removed “${label}”` : 'Removed the bookmark', {
      id: 'bookmark',
      description: expires ? `The clip is older than ${keepLabel(keepDays)}, so it will be deleted soon.` : undefined,
      action: { label: 'Undo', onAction: () => changeBookmark(clip, position, true, label) },
    })
    changeBookmark(clip, position, false)
  })

  const changeBookmark = (clip: Clip, position: number, on: boolean, label?: string) => {
    bookmarks.change(clip, position, on, label).catch((error: unknown) => {
      console.warn('Could not change the bookmark', error)
      toast(on ? 'The bookmark was not saved' : 'The bookmark was not removed', { id: 'bookmark' })
    })
  }

  /** Rejects if some are still there, which stay selected. */
  const confirmDelete = async (unwanted: Visit[]) => {
    const gone = await deleteClips(unwanted.flatMap(clipsOf).map(({ id }) => id))
    if (gone.size) {
      if (shown && gone.has(shown.id)) {
        const left = (from: Visit[]) => from.flatMap(clipsOf).find(({ id }) => !gone.has(id))
        const at = Math.max(0, position)
        const beside = left(visits.slice(at)) ?? left(visits.slice(0, at).reverse())
        const next = beside && timeline && without(timeline, gone).clips.find(({ id }) => id === beside.id)
        setChosen(next)
        setMoment(undefined)
        setWaits(next?.id)
      }
      remove(gone)
      selection.leaveOut(gone)
      bookmarks.reload()
    }
    const left = visitsWithout(unwanted, gone)
    if (!left.length) return
    setDeleting(left)
    throw new Error('Some clips were not deleted')
  }

  const pickClip = useStableCallback((day: string, minute?: number) => void pickMoment(day, minute))

  const profile = me && <ProfileMenu me={me} floating={!isDesktop} />
  const desktopBar = isDesktop && (
    // Above the player, which the menu grows over.
    <div onTransitionEnd={(event) => event.target === event.currentTarget && redrawGlass(event.currentTarget)} className="desktop-bar relative z-10 flex shrink-0 items-center justify-between gap-4">
      <div className={profile && 'appear min-w-0'}>{profile}</div>
      <div className="flex gap-3">
        <GlassPill>
          <button type="button" data-glass-skip="" aria-pressed={live} onClick={() => go(live ? 'clips' : 'live')} className={`${BAR_BUTTON} group transition-colors duration-(--calm) aria-pressed:text-background`}>
            {/* All of the pill, so that the button itself is on. */}
            <span aria-hidden className="absolute inset-0 rounded-full bg-foreground opacity-0 transition-opacity duration-(--calm) ease-(--soft) group-aria-pressed:opacity-100" />
            <Video aria-hidden className="relative size-5" />
            <span className="relative">Live camera</span>
          </button>
        </GlassPill>
        <GlassPill>
          <button ref={settingsButton} type="button" data-glass-skip="" onClick={() => go('settings')} className={BAR_BUTTON}>
            <Settings2 aria-hidden className="size-5" />
            Settings
          </button>
        </GlassPill>
      </div>
    </div>
  )
  const closePanel = useStableCallback(() => go(live ? 'live' : 'clips'))
  const settings = <SettingsPage server={server} playNext={playNext} onPlayNextChange={setPlayNext} onBack={isDesktop ? closePanel : undefined} panel={isDesktop} onClipsDeleted={() => void refresh()} />
  const back = isDesktop ? () => go('clips') : undefined
  // One that went on in the meantime is meant as a whole.
  const selected = selection.picked && [...selection.picked.values()].map((picked) => visits.find(({ id }) => id === picked.id) ?? picked)
  const selectionBar = selected && <SelectionBar count={selected.length} onDelete={overview?.archiveConnected ? () => setDeleting(selected) : undefined} onCancel={selection.end} />
  // Keyed, so that it stays the same one when the clips have loaded: the tab bar would otherwise start over.
  const around = (
    <Fragment key="around">
      <CoverPage section={live || panel ? 'clips' : section} shown={alreadyShown} isDesktop={isDesktop} onCovered={() => setHidden(true)} onArrived={pageUnderTabs}>
        {section === 'live' ? (
          <LivePage onBack={back} />
        ) : section === 'days' ? (
          <DaysPage days={overview?.days ?? []} cameras={overview?.cameras ?? []} today={clock?.dayOf(Date.now()) ?? ''} clock={clock} bookmarks={bookmarks.clips} onPlayMoment={playMoment} onNameMoment={nameBookmark} onRemoveMoment={removeBookmark} onPick={(day) => void pickDay(day)} onBack={back} />
        ) : settings}
      </CoverPage>
      <CoverPanel open={panel} onClose={closePanel}>{settings}</CoverPanel>
      <UpdateNotice />
      <DeleteClipDialog
        what={deleting && clock && whatToDelete(deleting, clock)}
        bookmarked={deleting?.filter(({ parts }) => parts.some(({ clip }) => bookmarks.bookmarked.has(clip.id))).length ?? 0}
        onClose={() => setDeleting(undefined)}
        onConfirm={() => confirmDelete(deleting!)}
      />
      {!isDesktop && (
        // Left out of each other's picture: the two lie side by side, and drawing one glass into another is the slowest part of it.
        <div ref={tabs} data-glass-skip="" className="tabs pointer-events-none fixed bottom-(--floating-bottom) z-40 flex items-end justify-center gap-2 *:pointer-events-auto">
          {selectionBar && section === 'clips' ? selectionBar : (
            <>
              <TabBar section={section} onChange={go} onAgain={backToTop} />
              {/* Its place is kept, or the bar would move once it is known who is signed in. */}
              <div className="size-[62px] shrink-0">{profile && <div className="appear">{profile}</div>}</div>
            </>
          )}
        </div>
      )}
      <GlassToaster className="toasts overlay:max-lg:mt-(--page-top)" side="top" align="center" gather={!solid} {...(solid ? SOLID_PANEL_GLASS : { tint: OVERLAY_TINT })} />
    </Fragment>
  )

  if (!timeline || !overview || !clock || !shown || !shownVisit) {
    return (
      <>
        <main data-glass-layer="" inert={covered} data-hidden={hidden || undefined} className="flex h-dvh flex-col data-hidden:invisible data-hidden:translate-x-[200vw] px-8">
          {desktopBar}
          {live && timeline && overview && <div className="mx-auto w-full max-w-3xl"><LiveView /></div>}
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <CrossFade phase={timeline && overview ? 'empty' : failed ? 'failed' : 'loading'} className="flex flex-col items-center gap-4">
              {timeline && overview ? (
                <div>
                  <h1 className="mb-1 text-lg font-semibold">No clips yet</h1>
                  <p className="text-muted">The next time a camera records something, it appears here within a few minutes.</p>
                  {isDesktop && !live && <button type="button" onClick={() => go('live')} className="press mt-4 rounded-full bg-surface px-4 py-2 text-sm font-medium">Watch live</button>}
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
      visit={shownVisit}
      clock={clock}
      autoPlay={chosen !== undefined && chosen.id !== waits}
      moment={moment}
      bookmarksOf={bookmarks.of}
      onBookmark={(position, on) => bookmark(shown, position, on)}
      onJump={play}
      onShowBookmarks={findBookmarks}
      onSelect={() => selection.start()}
      onAllSeen={unseen.size ? () => setUnseen(new Set()) : undefined}
      onDelete={() => setDeleting([shownVisit])}
      covered={covered || live || deleting !== undefined}
      archiveConnected={overview.archiveConnected}
      onOlder={older && (() => playVisit(older))}
      onNewer={newer || canLoadNewer ? () => void playNewer() : undefined}
      onEnded={() => void playOn()}
      facts={isDesktop && <ClipFacts visit={shownVisit} previous={older} />}
    />
  )
  const list = <ClipList timeline={timeline} visits={visits} overview={overview} clock={clock} selected={shown} live={live} failed={failed} unseen={unseen} bookmarked={bookmarks.bookmarked} picked={selection.picked} onPress={press} onHold={selection.start} onOlder={loadOlder} onNewer={loadNewer} onNewest={goToNewest} onPick={isDesktop ? pickClip : undefined} />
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
            live={live && <LiveView facts={[['Last clip', clock.time(visits[0].startedAt)], ['Clips today', String(overview.days.find(({ date }) => date === clock.dayOf(Date.now()))?.visits.length ?? 0)]]} onAirChange={setOnAir} />}
            onAir={onAir}
            onLive={() => go('live')}
            list={
              // Its own stack, below the bar and the menu that grows out of it.
              <div className="relative isolate -mx-4 -mt-3 min-h-0 flex-1">
                <div ref={scroller} data-scroller className="h-full overflow-y-auto [scrollbar-width:none]">{list}</div>
                {listVeil}
                <ClipScrollBar scroller={scroller} timeline={timeline} visits={visits} overview={overview} clock={clock} onGoToDay={scrollToDay} onAway={veilList} />
                {selectionBar && <div data-glass-skip="" className="pointer-events-none absolute inset-x-4 bottom-1 z-30 flex justify-center *:pointer-events-auto">{selectionBar}</div>}
                {/* A day that is pushed out fades away instead of being cut off. */}
                <div aria-hidden data-glass-skip="" className="pointer-events-none absolute inset-x-0 top-0 z-30 h-3 bg-linear-to-b from-background to-transparent" />
              </div>
            }
            overview={overview}
            clock={clock}
            selected={shownVisit}
            bookmarks={bookmarks.clips}
            onPlayMoment={playMoment}
            onNameMoment={nameBookmark}
            onRemoveMoment={removeBookmark}
            showsBookmarks={showsBookmarks}
            onShowBookmarks={setShowsBookmarks}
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
      <main data-glass-layer="" inert={covered} data-hidden={hidden || undefined} className="flex h-dvh flex-col data-hidden:invisible data-hidden:translate-x-[200vw] pt-(--page-top) pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] wide:flex-row">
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
