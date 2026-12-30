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

// By their first clip.
const grouped = new WeakMap<Clip, Visit>()

/** The visit that was made of the same clips before, if there is one, so that its row isn't rendered again. */
function visitOf(clips: Clip[]): Visit {
  const known = grouped.get(clips[0])
  if (known?.parts.length === clips.length && known.parts.every(({ clip }, index) => clip === clips[index])) return known
  const visit = toVisit(clips)
  grouped.set(clips[0], visit)
  return visit
}

/** `clips` are newest first, and so are the visits. */
export function groupVisits(clips: Clip[]): Visit[] {
  const groups = new Map<number, Clip[]>()
  for (const clip of clips) {
    const group = groups.get(clip.visit)
    if (group) group.push(clip)
    else groups.set(clip.visit, [clip])
  }
  return [...groups.values()].map((group) => visitOf(group.reverse())).sort((a, b) => b.startedAt - a.startedAt || b.id - a.id)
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

/** Without the clips that were just deleted. A visit goes by the first clip that it still has. */
export function visitsWithout(visits: Visit[], ids: ReadonlySet<number>): Visit[] {
  return visits.flatMap((visit) => {
    const left = clipsOf(visit).filter(({ id }) => !ids.has(id))
    return left.length ? [toVisit(ids.has(visit.id) ? left.map((clip) => ({ ...clip, visit: left[0].id })) : left)] : []
  })
}
