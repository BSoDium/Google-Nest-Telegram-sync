import { CalendarDays, Clapperboard, Settings2, Video } from 'lucide-react'
import { GlassTabBar } from '@/components/liquid-glass/glass-tab-bar'
import { useRef, type PointerEvent } from 'react'
import { hapticTick } from '@/lib/haptics'
import { useSolidGlass } from '@/lib/solidGlass'
import type { Section } from './useSection.ts'

// 28 px is the room the kit gives an icon. These are drawn to its edge, so they get some air.
const ICON = 'p-[3px]'
const TABS = [
  { value: 'clips', label: 'Clips', icon: <Clapperboard className={ICON} /> },
  { value: 'live', label: 'Live', icon: <Video className={ICON} /> },
  { value: 'days', label: 'Days', icon: <CalendarDays className={ICON} /> },
  { value: 'settings', label: 'Settings', icon: <Settings2 className={ICON} /> },
] as const

/** A finger that moves further than this is sliding. */
const TAP_REACH_PX = 10

interface Props {
  section: Section
  onChange: (section: Section) => void
  /** The tab of the open section was pressed once more. */
  onAgain: () => void
}

export function TabBar({ section, onChange, onAgain }: Props) {
  const solid = useSolidGlass()
  const choose = (next: Section) => {
    hapticTick()
    onChange(next)
  }
  // Where the open tab was pressed. The kit's bar makes no click of that, as nothing changes, and lets a finger slide on to another tab.
  const pressed = useRef<{ x: number; y: number }>(undefined)
  const isOpenTab = ({ target }: { target: EventTarget }) =>
    target instanceof Element && target.closest('button, [role=tab]')?.textContent === TABS.find(({ value }) => value === section)?.label
  const press = (event: PointerEvent) => {
    pressed.current = isOpenTab(event) ? { x: event.clientX, y: event.clientY } : undefined
  }
  const release = (event: PointerEvent) => {
    const { current: from } = pressed
    pressed.current = undefined
    if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) < TAP_REACH_PX) onAgain()
  }
  return (
    <div className="contents" onPointerDown={press} onPointerUp={release}>
      {solid ? <SolidTabBar section={section} onChange={choose} /> : <GlassTabBar aria-label="Sections" items={TABS} value={section} onValueChange={choose} className="min-w-0 flex-1" />}
    </div>
  )
}

/** The same bar for devices that draw glass slowly or are set to reduce transparency. */
function SolidTabBar({ section, onChange }: Omit<Props, 'onAgain'>) {
  return (
    <nav aria-label="Sections" className="flex h-[62px] w-[274px] min-w-0 flex-1 rounded-full border border-black/10 bg-white p-1 shadow-lg dark:border-white/15 dark:bg-[#1c1c1e]">
      {TABS.map(({ value, label, icon }) => (
        <button
          key={value}
          type="button"
          aria-current={value === section ? 'page' : undefined}
          onClick={() => value !== section && onChange(value)}
          className="flex min-w-0 flex-1 flex-col items-center justify-center gap-px rounded-full text-[10px] leading-3 font-semibold aria-[current]:bg-foreground/8 aria-[current]:text-(--tab-bar-accent)"
        >
          <span aria-hidden className="size-7 *:size-full">{icon}</span>
          {label}
        </button>
      ))}
    </nav>
  )
}
