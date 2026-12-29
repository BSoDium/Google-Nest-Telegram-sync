import { cn } from '@/lib/utils'

interface Props {
  /** Live view is what is shown. */
  live: boolean
  /** Its picture is there. */
  onAir: boolean
  onLive: () => void
}

/** In the corner of the video, as on a live stream: says that it is live, or leads back to it from a clip. */
export function LiveButton({ live, onAir, onLive }: Props) {
  return (
    <button
      type="button"
      // Still a button while live, so that it keeps the focus.
      aria-disabled={live}
      aria-label={live ? 'Live' : 'Back to live'}
      onClick={live ? undefined : onLive}
      className={cn('inline-flex h-8 items-center rounded-full bg-black/55 px-3 text-sm font-medium text-white backdrop-blur-md', live ? 'cursor-default' : 'press hover:bg-black/75')}
    >
      <span className="relative mr-2 size-2">
        <span className={cn('absolute inset-0 rounded-full bg-white/55 transition-[background-color] duration-(--calm)', live && onAir && 'bg-tally')} />
        {live && onAir && <span className="live-pulse absolute inset-0 rounded-full bg-tally" />}
      </span>
      <Word shown={!live}>Back to live</Word>
      <Word shown={live}>Live</Word>
    </button>
  )
}

/** Takes no room while it is not shown. Both words change at once, so the button glides from the width of one to that of the other. */
function Word({ shown, children }: { shown: boolean; children: string }) {
  return (
    <span aria-hidden data-shown={shown || undefined} className="live-word">
      <span className="min-w-0 overflow-hidden whitespace-nowrap">{children}</span>
    </span>
  )
}
