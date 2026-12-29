import { ServerOff, WifiOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { GlassActionPill } from '@/components/GlassActionPill'
import { TailscaleLogo } from '@/components/TailscaleLogo'
import { FullNotice } from './FullNotice.tsx'
import type { UnreachableReason } from '@/lib/serverReachability'
import { tailscaleAppUrl } from '@/lib/tailscaleApp'

// A refused connection fails within a frame, and a label that flashes reads as a glitch.
const MIN_CHECKING_MS = 700
const BUTTON_HEIGHT = 'h-11 sm:h-9'

interface Explanation {
  icon: ReactNode
  title: string
  description: string
}

function explain(reason: UnreachableReason, onTailnet: boolean): Explanation {
  if (reason === 'device-offline') {
    return { icon: <WifiOff />, title: "You're offline", description: 'This device has no network connection. Your clips come from your server, so they need one.' }
  }
  if (reason === 'server-down') {
    return { icon: <ServerOff />, title: "The app isn't running", description: 'The server can be reached, but the clips app on it is not answering. It may be restarting.' }
  }
  if (onTailnet) {
    return { icon: <TailscaleLogo />, title: 'Is Tailscale on?', description: "This device can't reach your server, most likely because Tailscale is turned off here." }
  }
  return { icon: <ServerOff />, title: "Can't reach the server", description: 'Check that this device is on the same network as your server, and that the server is on.' }
}

interface Props {
  reason: UnreachableReason
  /** The page was opened at its Tailscale address, so a missing route most likely means that Tailscale is off. */
  onTailnet: boolean
  onRetry: () => Promise<void>
}

/** Why the server can't be reached and what to do about it. The same page as in WhatsApp Curtain. */
export function ServerUnreachable({ reason, onTailnet, onRetry }: Props) {
  const [checking, setChecking] = useState(false)
  const { icon, title, description } = explain(reason, onTailnet)
  const tailscaleUrl = reason === 'no-route' && onTailnet ? tailscaleAppUrl(navigator.userAgent) : null
  const retryLabel = checking ? 'Checking…' : 'Try again'

  const retry = async () => {
    setChecking(true)
    await Promise.all([onRetry(), new Promise((resolve) => setTimeout(resolve, MIN_CHECKING_MS))])
    setChecking(false)
  }

  return (
    <FullNotice icon={icon} title={title} description={description}>
      {tailscaleUrl ? (
        // The order of an Apple alert: the suggested action comes last.
        <div className="grid w-full max-w-80 grid-cols-2 gap-3 sm:max-w-72">
          <button type="button" disabled={checking} onClick={() => void retry()} className={`press rounded-full bg-foreground/8 px-3 text-sm font-semibold hover:bg-foreground/12 disabled:opacity-50 ${BUTTON_HEIGHT}`}>
            {retryLabel}
          </button>
          <GlassActionPill className={`px-3 ${BUTTON_HEIGHT}`} onClick={() => window.location.assign(tailscaleUrl)}>
            Open Tailscale
          </GlassActionPill>
        </div>
      ) : (
        <GlassActionPill className={`min-w-36 ${BUTTON_HEIGHT}`} answering={checking} aria-busy={checking} onClick={() => void retry()}>
          {retryLabel}
        </GlassActionPill>
      )}
      <p className="text-xs text-muted">This page reconnects by itself once it can.</p>
    </FullNotice>
  )
}
