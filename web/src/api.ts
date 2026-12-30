import { isGatewayStatus, reportConnectionTrouble } from '@/lib/serverReachability'

// With Tailscale off a request can hang for minutes instead of failing.
const ANSWER_TIMEOUT_MS = 12_000

export interface Clip {
  id: number
  /** The first clip of the visit it belongs to. */
  visit: number
  camera: string
  startedAt: number
  durationMs: number
  size: number
  /** Null where Telegram did not say. */
  width: number | null
  height: number | null
  version: string
  cursor: string
}

export interface ClipPage {
  clips: Clip[]
  more: boolean
}

export interface Day {
  date: string
  /** When its clips start. */
  minutes: number[]
  /** When its visits start, which are what is counted. */
  visits: number[]
}

/** Its first and last minute of the day, and what the camera was. */
export type WatchSpell = [first: number, last: number, state: 'on' | 'off' | 'offline']

export interface CameraWatch {
  name: string
  /** By date. What no spell covers is not known. */
  days: Record<string, WatchSpell[]>
}

export interface Overview {
  timezone: string
  archiveConnected: boolean
  days: Day[]
  cameras: CameraWatch[]
  /** When a clip was last deleted by hand. */
  lastDeletedAt: number | null
}

export interface BookmarkedClip extends Clip {
  /** Moments in the clip, in milliseconds from its start. */
  bookmarks: number[]
  /** The names of those that have one, by moment. */
  labels: Record<number, string>
}

export interface User {
  login: string
  name: string
  pictureUrl: string | null
  tailnet: string | null
}

export interface Me {
  user: User
  archiveConnected: boolean
  lastSyncAt: number | null
  clips: number
  clipBytes: number
}

export type Quality = 'original' | '1080p' | '720p'

export interface Settings {
  /** Null: this app never deletes clips. */
  keepDays: number | null
  quality: Quality
  cacheGb: number
  /** Telegram's own auto-delete timer on the channel, which only its owner can change. */
  telegramKeepDays: number | null
  canExpire: boolean
  cacheBytes: number
  diskFreeBytes: number
}

export type SettingChanges = Partial<Pick<Settings, 'keepDays' | 'quality' | 'cacheGb'>>

/** A fetch that says when the server can't be reached. */
async function ask(path: string, init?: RequestInit): Promise<Response> {
  try {
    const response = await fetch(path, init)
    if (isGatewayStatus(response.status)) reportConnectionTrouble()
    return response
  } catch (error) {
    reportConnectionTrouble()
    throw error
  }
}

async function getJson<T>(path: string, init: RequestInit = { signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS) }): Promise<T> {
  const response = await ask(path, init)
  if (!response.ok) throw new Error(`${path} answered ${response.status}`)
  return response.json() as Promise<T>
}

export const fetchOverview = () => getJson<Overview>('/api/overview')

export const fetchClips = (query: { after?: string; day?: string } = {}) =>
  getJson<ClipPage>(`/api/clips?${new URLSearchParams(query)}`)

/** Of older clips more are asked for at once than the list starts with, so that a quick scroll doesn't wait at the end of every page. */
export const fetchOlderClips = (before: string) => getJson<ClipPage>(`/api/clips?${new URLSearchParams({ before, limit: '120' })}`)

/** The clips from the end of `day` back to the first one that is `reached`. */
export async function fetchBackTo(day: string, reached: (clip: Clip) => boolean): Promise<ClipPage> {
  let page = await fetchClips({ day })
  const clips = [...page.clips]
  while (page.more && !page.clips.some(reached)) {
    page = await fetchOlderClips(clips[clips.length - 1].cursor)
    clips.push(...page.clips)
  }
  return { clips, more: page.more }
}

/** The server takes no more at once. */
const DELETE_AT_ONCE = 100

/** Deletes them from Telegram and the server. Resolves to the ones that are gone, which can be fewer. */
export async function deleteClips(ids: number[]): Promise<Set<number>> {
  const gone = new Set<number>()
  for (let from = 0; from < ids.length; from += DELETE_AT_ONCE) {
    const some = ids.slice(from, from + DELETE_AT_ONCE)
    try {
      const { kept } = await getJson<{ kept: number[] }>('/api/clips/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: some }),
      })
      for (const id of some) if (!kept.includes(id)) gone.add(id)
    } catch (error) {
      console.warn('Could not delete the clips', error)
      break
    }
  }
  return gone
}

/** The answer has this browser drop the footage it keeps. */
export async function forgetFootage(): Promise<void> {
  const response = await ask('/api/device-cache', { method: 'DELETE' })
  if (!response.ok) throw new Error(`/api/device-cache answered ${response.status}`)
}

const bookmarkedClips = ({ clips }: { clips: BookmarkedClip[] }) => clips
/** Newest clip first. */
export const fetchBookmarks = () => getJson<{ clips: BookmarkedClip[] }>('/api/bookmarks').then(bookmarkedClips)
/** Without a label, a bookmark that is there already keeps its own. */
export const changeBookmark = (id: number, position: number, on: boolean, label?: string) =>
  getJson<{ clips: BookmarkedClip[] }>(`/api/clips/${id}/bookmarks/${position}`, {
    method: on ? 'PUT' : 'DELETE',
    ...(on && label !== undefined && { body: JSON.stringify({ label }), headers: { 'Content-Type': 'application/json' } }),
  }).then(bookmarkedClips)

export const fetchMe = () => getJson<Me>('/api/me')
export const fetchSettings = () => getJson<Settings>('/api/settings')
export const clearCache = () => getJson<Settings>('/api/cache', { method: 'DELETE' })

/** The new settings, or how many clips the change would delete if that is more than `confirmedDeletes`. */
export async function changeSettings(changes: SettingChanges, confirmedDeletes = 0): Promise<Settings | { deletes: number }> {
  const response = await ask('/api/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...changes, confirmedDeletes }),
  })
  if (!response.ok && response.status !== 409) throw new Error(`/api/settings answered ${response.status}`)
  return response.json() as Promise<Settings | { deletes: number }>
}

export const videoUrl = (clip: Clip) => `/api/clips/${clip.id}/video?v=${clip.version}`
/** All clips of a visit as one video. */
export const visitVideoUrl = (visit: number) => `/api/visits/${visit}/video`
export const thumbnailUrl = (clip: Clip) => `/api/clips/${clip.id}/thumbnail?v=${clip.version}`

export interface Camera {
  /** Null while it isn't known. */
  state: 'on' | 'off' | 'offline' | null
  canSwitch: boolean
}

/** The server waits until the camera has followed. */
const SWITCH_TIMEOUT_MS = 60_000

export const fetchCamera = () => getJson<Camera>('/api/camera')
/** Rejects unless the camera has followed. */
export const switchCamera = (on: boolean) =>
  getJson<Camera>('/api/camera', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ on }),
    signal: AbortSignal.timeout(SWITCH_TIMEOUT_MS),
  })

export type LiveProblem = 'camera-unavailable' | 'access-expired' | 'not-set-up' | 'failed'

export class LiveError extends Error {
  readonly problem: LiveProblem

  constructor(problem: LiveProblem) {
    super(problem)
    this.problem = problem
  }
}

export interface LiveSession {
  /** Google's name for it, which can change when it is extended. */
  session: string
  expiresAt: string
}

/** Google can take its time, and the server gives up before this. */
const LIVE_ANSWER_TIMEOUT_MS = 30_000

async function postLive<T>(path: string, body: object, { signal, keepalive }: { signal?: AbortSignal; keepalive?: boolean } = {}): Promise<T> {
  const timeout = AbortSignal.timeout(LIVE_ANSWER_TIMEOUT_MS)
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    keepalive,
  }).catch((error: unknown) => {
    // Not when the viewer left, which says nothing about the server.
    if (!signal?.aborted) reportConnectionTrouble()
    throw error
  })
  if (isGatewayStatus(response.status)) reportConnectionTrouble()
  if (response.ok) return response.json() as Promise<T>
  const { reason } = (await response.json().catch(() => ({}))) as { reason?: LiveProblem }
  throw new LiveError(reason ?? 'failed')
}

export const startLive = (offer: string, signal: AbortSignal) => postLive<LiveSession & { camera: string; answer: string; canTalk: boolean }>('/api/live', { offer }, { signal })
export const extendLive = (session: string) => postLive<LiveSession>('/api/live/extend', { session })
/** The camera plays what the live view sends while this is on. */
export const talkLive = (session: string, on: boolean) => postLive<object>('/api/live/talk', { session, on })
/** Also sent when the app is closed, which `keepalive` lets it outlive. */
export const stopLive = (session: string) => postLive<object>('/api/live/stop', { session }, { keepalive: true })
