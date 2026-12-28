import { Dialog } from 'radix-ui'
import { useEffect, useState, type ReactNode } from 'react'
import { GlassMorph } from '@/components/GlassMorph'
import { TailscaleLogo } from '@/components/TailscaleLogo'
import { fetchMe, type Me, type User } from './api.ts'
import { agoLabel, initials, sizeLabel } from './format.ts'

const REFRESH_MS = 60_000
// The server asks the cameras every 2 minutes, so a few missed rounds mean that something is wrong.
const SYNC_LATE_MS = 10 * 60_000

export function useMe(): Me | undefined {
  const [me, setMe] = useState<Me>()
  useEffect(() => {
    const load = () => {
      if (document.visibilityState === 'visible') fetchMe().then(setMe, (error: unknown) => console.warn('Could not load who is signed in', error))
    }
    load()
    const timer = setInterval(load, REFRESH_MS)
    document.addEventListener('visibilitychange', load)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [])
  return me
}

function Avatar({ user }: { user: User }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-tally text-sm font-semibold text-white">
      {user.pictureUrl && !failed ? (
        <img src={user.pictureUrl} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-full object-cover" />
      ) : (
        initials(user.name)
      )}
    </span>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right tabular-nums">{children}</dd>
    </div>
  )
}

function Status({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className={`size-2 rounded-full ${ok ? 'bg-active' : 'bg-destructive'}`} />
      {children}
    </span>
  )
}

/** Who is signed in, as a glass pill that grows into the state of the server. */
export function ProfileMenu({ me, floating }: { me: Me; floating: boolean }) {
  const { user } = me
  const subtitle = user.tailnet ?? (user.name !== user.login ? user.login : null)
  const syncAge = me.lastSyncAt === null ? null : Math.max(0, Date.now() - me.lastSyncAt)
  return (
    <GlassMorph
      align="start"
      side={floating ? 'up' : 'down'}
      placement={floating ? 'floating' : 'resting'}
      triggerLabel={`${user.name}: account and status`}
      className={`flex max-w-[calc(100vw-2rem)] ${floating ? 'w-76' : 'w-80'} flex-col gap-4 p-4 text-[15px]`}
      pill={
        <span className={`flex h-12 min-w-0 items-center gap-2.5 px-1 ${floating ? '' : 'pr-5'}`}>
          <Avatar key={user.pictureUrl} user={user} />
          {!floating && (
            <span className="min-w-0 text-left leading-tight">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              {subtitle && <span className="block truncate text-xs text-muted">{subtitle}</span>}
            </span>
          )}
        </span>
      }
    >
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-xs text-muted">Signed in through Tailscale</p>
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line p-2">
            <TailscaleLogo className="size-full" />
          </span>
          <div className="min-w-0">
            <Dialog.Title className="truncate font-semibold">{user.name}</Dialog.Title>
            <p className="truncate text-sm text-muted">{user.login}</p>
          </div>
        </div>
      </div>
      <dl className="flex flex-col gap-2 border-t border-line pt-4 text-sm">
        {user.tailnet && <Row label="Tailnet">{user.tailnet}</Row>}
        <Row label="Telegram">
          <Status ok={me.archiveConnected}>{me.archiveConnected ? 'Connected' : 'Not connected'}</Status>
        </Row>
        <Row label="Camera last checked">
          {syncAge === null ? 'Not yet' : <Status ok={syncAge < SYNC_LATE_MS}>{agoLabel(syncAge)}</Status>}
        </Row>
        <Row label="Saved clips">{me.clips.toLocaleString()}</Row>
        <Row label="Size on Telegram">{sizeLabel(me.clipBytes)}</Row>
      </dl>
      <Dialog.Close className="h-10 rounded-full bg-foreground/8 text-sm font-semibold hover:bg-foreground/12">Done</Dialog.Close>
    </GlassMorph>
  )
}
