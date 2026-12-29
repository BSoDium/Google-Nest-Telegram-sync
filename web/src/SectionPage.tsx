import { ChevronLeft, X } from 'lucide-react'
import { useIsPresent } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GlassPill } from '@/components/GlassPill'
import { cn } from '@/lib/utils'

interface Props {
  title: string
  /** Shown where there is no tab bar to leave the page with. */
  onBack?: () => void
  /** Fills the screen exactly instead of scrolling. What it shows takes the room there is, up to the tab bar. */
  fitted?: boolean
  /** In a panel over the clips instead of filling the screen. */
  panel?: boolean
  children: ReactNode
}

/** A page with a large title, which shrinks into a bar at the top once it has scrolled away. */
export function SectionPage({ title, onBack, fitted = false, panel = false, children }: Props) {
  const scroller = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const present = useIsPresent()
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    if (present) back.current?.focus({ preventScroll: true })
  }, [present])

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting), { root: scroller.current, rootMargin: '-44px 0px 0px' })
    observer.observe(heading.current!)
    return () => observer.disconnect()
  }, [])

  if (panel) {
    return (
      <main ref={scroller} aria-label={title} className="max-h-[inherit] overflow-y-auto overscroll-contain rounded-[inherit] p-6">
        <header className="flex items-center justify-between pb-5">
          <h1 ref={heading} className="px-4 text-2xl font-semibold">{title}</h1>
          <button ref={back} type="button" aria-label={`Close ${title.toLowerCase()}`} onClick={onBack} className="press flex size-10 items-center justify-center rounded-full bg-foreground/8 hover:bg-foreground/12">
            <X aria-hidden className="size-5" />
          </button>
        </header>
        {children}
      </main>
    )
  }

  return (
    <>
      <main ref={scroller} aria-label={title} className="absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-contain">
      <div className={cn(
        'mx-auto pt-[max(1.25rem,calc(env(safe-area-inset-top)+0.5rem))] pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))]',
        fitted
          // Held sideways, a phone has its tab bar in the corner, so the page keeps to the side of it.
          ? 'flex h-full max-w-6xl flex-col pb-[calc(var(--floating-bottom)+5rem)] wide:pb-(--floating-bottom) wide:max-lg:pr-[calc(min(28rem,40%)+1rem)]'
          : 'max-w-2xl pb-[calc(var(--floating-bottom)+6.5rem)]',
      )}>
        <header className="flex items-center gap-3 pb-5">
          {onBack && (
            <GlassPill>
              <button ref={back} type="button" data-glass-skip="" aria-label="Back to clips" onClick={onBack} className="press relative flex size-12 items-center justify-center rounded-full">
                <ChevronLeft aria-hidden className="size-6" />
              </button>
            </GlassPill>
          )}
          <h1 ref={heading} className={onBack ? 'text-2xl font-semibold' : 'px-1 text-[2.125rem] leading-10 font-bold tracking-tight'}>{title}</h1>
        </header>
        {children}
      </div>
      </main>
      <div aria-hidden data-shown={scrolled || undefined} className="title-bar pointer-events-none absolute inset-x-0 top-0 z-20 pt-[env(safe-area-inset-top)]">
        <p className="flex h-12 items-center justify-center font-semibold">{title}</p>
      </div>
    </>
  )
}
