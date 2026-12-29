import { GlassBadge } from '@/components/liquid-glass/glass-badge'
import { useSolidGlass } from '@/lib/solidGlass'

export function NewBadge() {
  const solid = useSolidGlass()
  if (solid) return <span className="ml-auto rounded-full bg-brand-strong px-2 text-xs leading-5 font-semibold text-white">New</span>
  // The kit hangs its canvas on the badge's positioned parent.
  return <span className="relative ml-auto flex shrink-0"><GlassBadge className="relative w-14! bg-brand-strong!">New</GlassBadge></span>
}
