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

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`${path} answered ${response.status}`)
  return response.json() as Promise<T>
}

export const fetchOverview = () => getJson<Overview>('/api/overview')

export const fetchClips = (query: { before?: string; after?: string; day?: string } = {}) =>
  getJson<ClipPage>(`/api/clips?${new URLSearchParams(query)}`)

export const videoUrl = (clip: Clip) => `/api/clips/${clip.id}/video?v=${clip.version}`
export const thumbnailUrl = (clip: Clip) => `/api/clips/${clip.id}/thumbnail?v=${clip.version}`
