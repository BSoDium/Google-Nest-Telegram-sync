import { isGatewayStatus, reportConnectionTrouble } from '@/lib/serverReachability'

// With Tailscale off a request can hang for minutes instead of failing.
const ANSWER_TIMEOUT_MS = 12_000

export interface Clip {
  id: number
  camera: string
  startedAt: number
  durationMs: number
  size: number
  version: string
  cursor: string
}

export interface ClipPage {
  clips: Clip[]
  more: boolean
}

export interface Day {
  date: string
  minutes: number[]
}

export interface Overview {
  timezone: string
  archiveConnected: boolean
  days: Day[]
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

export const fetchClips = (query: { before?: string; after?: string; day?: string } = {}) =>
  getJson<ClipPage>(`/api/clips?${new URLSearchParams(query)}`)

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
export const thumbnailUrl = (clip: Clip) => `/api/clips/${clip.id}/thumbnail?v=${clip.version}`
