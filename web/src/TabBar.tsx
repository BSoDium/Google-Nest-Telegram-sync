import { CalendarDays, Clapperboard, Settings2, Video } from 'lucide-react'
import { GlassTabBar } from '@/components/liquid-glass/glass-tab-bar'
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

interface Props {
  section: Section
  onChange: (section: Section) => void
}

export function TabBar({ section, onChange }: Props) {
  const solid = useSolidGlass()
  const choose = (next: Section) => {
    hapticTick()
    onChange(next)
  }
  if (solid) return <SolidTabBar section={section} onChange={choose} />
  return <GlassTabBar aria-label="Sections" items={TABS} value={section} onValueChange={choose} className="min-w-0 flex-1" />
}

/** The same bar for devices that draw glass slowly or are set to reduce transparency. */
function SolidTabBar({ section, onChange }: Props) {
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
