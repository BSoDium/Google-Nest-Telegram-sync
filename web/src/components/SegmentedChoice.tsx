import { ToggleGroup } from 'radix-ui';
import { GlassPill } from '@/components/GlassPill';
import { GlassTabBar } from '@/components/liquid-glass/glass-tab-bar';
import { CONTROL_GLASS } from '@/lib/glassLook';
import { NO_PRESS_LIGHT } from '@/lib/pressLight';
import { useSolidGlass } from '@/lib/solidGlass';
import { cn } from '@/lib/utils';

interface SegmentedChoiceProps {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  disabled?: boolean;
  className?: string;
  onValueChange: (value: string) => void;
}

const BAR = [
  // The kit colours the current tab like a link. Here only the pill marks it.
  '[--tab-bar-accent:var(--foreground)] [&_[role=tablist]]:text-foreground/70!',
  // The kit's tabs are an icon over a small word. These are the word alone.
  '[&_[role=tab]>[aria-hidden]]:hidden [&_[role=tab]]:pt-0 [&_[role=tab]]:text-sm [&_[role=tab]]:leading-5 [&_[role=tab]]:tracking-normal',
  '[&_[role=tablist]]:h-12 sm:[&_[role=tablist]]:h-11',
];

/**
 * A few choices side by side, for one important enough to see them all. It is the kit's tab bar, because the
 * pill of its segmented control is swapped for a softer picture of itself while it moves, and jumps back in one frame.
 */
export function SegmentedChoice({ label, value, options, disabled, className, onValueChange }: SegmentedChoiceProps) {
  const solid = useSolidGlass();
  if (solid) return <SolidChoice {...{ label, value, options, disabled, className, onValueChange }} />;

  return (
    <div className={cn(BAR, className)} inert={disabled} {...NO_PRESS_LIGHT}>
      <GlassTabBar
        {...CONTROL_GLASS}
        surface="liquid"
        lens="frosted"
        aria-label={label}
        items={options.map((option) => ({ ...option, icon: null }))}
        value={value}
        onValueChange={onValueChange}
        // The kit sets a phone bar's width here, which would win over a class.
        style={{ width: undefined }}
      />
    </div>
  );
}

/** The same choices for devices that draw glass slowly or are set to reduce transparency. */
function SolidChoice({ label, value, options, disabled, className, onValueChange }: SegmentedChoiceProps) {
  return (
    <ToggleGroup.Root
      asChild
      type="single"
      value={value}
      disabled={disabled}
      aria-label={label}
      // Pressing the current choice again would clear it.
      onValueChange={(next) => next !== '' && onValueChange(next)}
    >
      <GlassPill className={cn('grid h-12 w-full auto-cols-fr grid-flow-col items-stretch p-1 sm:h-11', className)}>
        {options.map((option) => (
          <ToggleGroup.Item
            key={option.value}
            value={option.value}
            className={cn(
              'cursor-pointer rounded-full px-3 text-sm font-semibold whitespace-nowrap transition-colors duration-200 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring',
              option.value === value ? 'bg-[#ededef] text-foreground dark:bg-neutral-700' : 'text-foreground/70 hover:bg-foreground/3 hover:text-foreground dark:hover:bg-foreground/6',
            )}
          >
            {option.label}
          </ToggleGroup.Item>
        ))}
      </GlassPill>
    </ToggleGroup.Root>
  );
}
