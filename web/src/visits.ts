import type { Clip } from './api.ts'

/** One of the clips of a visit, and which stretch of the whole it plays. */
export interface Part {
  clip: Clip
  /** Where it starts in the visit, in milliseconds. What lies between two clips is left out. */
  from: number
  /** How much of it plays: a clip can end with what the next one starts with. */
  length: number
}

/** Clips so close together that they are shown as one. */
export interface Visit {
  /** The id of its first clip, as the server sees it. */
  id: number
  camera: string
  startedAt: number
  endedAt: number
  /** Without the gaps. */
  durationMs: number
  /** Oldest first. */
  parts: Part[]
}

export const clipsOf = (visit: Visit) => visit.parts.map(({ clip }) => clip)

/** `clips` are newest first, and so are the visits. */
export function groupVisits(clips: Clip[]): Visit[] {
  const groups = new Map<number, Clip[]>()
  for (const clip of clips) {
    const group = groups.get(clip.visit)
    if (group) group.push(clip)
    else groups.set(clip.visit, [clip])
  }
  return [...groups.values()].map((group) => toVisit(group.reverse())).sort((a, b) => b.startedAt - a.startedAt || b.id - a.id)
}

/** `clips` are oldest first. */
export function toVisit(clips: Clip[]): Visit {
  let from = 0
  const parts = clips.map((clip, index) => {
    const next = clips[index + 1]
    const length = next ? Math.max(0, Math.min(clip.durationMs, next.startedAt - clip.startedAt)) : clip.durationMs
    const part = { clip, from, length }
    from += length
    return part
  })
  return {
    id: clips[0].visit,
    camera: clips[0].camera,
    startedAt: clips[0].startedAt,
    endedAt: Math.max(...clips.map((clip) => clip.startedAt + clip.durationMs)),
    durationMs: from,
    parts,
  }
}

/** The part that plays at `position` of the visit, and where in its clip that is. */
export function partAt({ parts, durationMs }: Visit, position: number): { part: Part; position: number } {
  const at = Math.min(Math.max(0, position), durationMs)
  const part = [...parts].reverse().find(({ from, length }) => at >= from && length > 0) ?? parts[0]
  return { part, position: at - part.from }
}

/** How many entries `clips` are: a visit counts once if all of it is there, and otherwise by its clips. */
export function countEntries(visits: Visit[], clips: Clip[]): number {
  const ids = new Set(clips.map(({ id }) => id))
  const whole = visits.filter(({ parts }) => parts.every(({ clip }) => ids.has(clip.id)))
  return clips.length - whole.reduce((sum, { parts }) => sum + parts.length - 1, 0)
}
