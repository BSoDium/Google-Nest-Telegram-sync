import type { CameraWatch, WatchSpell } from './api.ts'
import { gapLabel } from './dayStats.ts'

/** With less of the day known than this, how long the camera was on can't be said. */
const ENOUGH_KNOWN = 0.9

export interface Blind {
  first: number
  last: number
  offline: boolean
}

/** The part of the day around `minute` in which no camera was on. */
export function blindAround(cameras: CameraWatch[], date: string, minute: number): Blind | undefined {
  const spells = cameras.map(({ days }) => days[date]?.find(([first, last, state]) => state !== 'on' && first <= minute && minute <= last))
  if (!spells.length || !spells.every((spell) => spell !== undefined)) return undefined
  return {
    first: Math.max(...spells.map(([first]) => first)),
    last: Math.min(...spells.map(([, last]) => last)),
    offline: spells.every(([, , state]) => state === 'offline'),
  }
}

/** How long the camera was on, of the day's minutes up to `until`. Only for one camera: with several, their lanes say it. */
export function watchLabel(cameras: CameraWatch[], date: string, until: number): string | undefined {
  const spells = cameras.length === 1 ? cameras[0].days[date] : undefined
  if (!spells) return undefined
  const total = (counted: WatchSpell[]) => counted.reduce((sum, [first, last]) => sum + last - first, 0)
  if (!until || total(spells) < until * ENOUGH_KNOWN) return undefined
  const on = total(spells.filter(([, , state]) => state === 'on'))
  if (!on) return 'camera off'
  return on >= total(spells) ? 'camera always on' : `camera on for ${gapLabel(on * 60_000).toLowerCase()}`
}
