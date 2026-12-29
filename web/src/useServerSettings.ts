import { useCallback, useEffect, useRef, useState } from 'react'
import { onServerBack } from '@/lib/serverReachability'
import { whenIdle } from '@/lib/whenIdle'
import { fetchSettings, type Settings } from './api.ts'

const SAVED_KEY = 'server-settings'

function readSaved(): Settings | undefined {
  try {
    return (JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null') as Settings | null) ?? undefined
  } catch {
    return undefined
  }
}

function save(settings: Settings) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(settings))
  } catch (error: unknown) {
    console.warn('Could not remember the settings', error)
  }
}

export interface ServerSettings {
  /** What the server last said, which can be from an earlier visit until `fresh`. Undefined on a device's first visit. */
  settings: Settings | undefined
  /** The server has answered since the app was opened, so its settings can be changed. */
  fresh: boolean
  failed: boolean
  load: () => void
  replace: (settings: Settings) => void
}

/** Asked for before the settings are opened, and remembered, so that the page has its final layout from its first frame. */
export function useServerSettings(open: boolean): ServerSettings {
  const [settings, setSettings] = useState(readSaved)
  const [fresh, setFresh] = useState(false)
  const [failed, setFailed] = useState(false)

  // Raised by every answer, so that one asked for before a change can't undo it on screen.
  const answers = useRef(0)

  const replace = useCallback((next: Settings) => {
    answers.current += 1
    setSettings(next)
    setFresh(true)
    setFailed(false)
    save(next)
  }, [])

  const load = useCallback(() => {
    const asked = answers.current
    fetchSettings().then(
      (next) => asked === answers.current && replace(next),
      (error: unknown) => {
        console.warn('Could not load the settings', error)
        if (asked === answers.current) setFailed(true)
      },
    )
  }, [replace])

  useEffect(() => whenIdle(load), [load])
  useEffect(() => onServerBack(load), [load])
  useEffect(() => {
    if (open) load()
  }, [open, load])

  return { settings, fresh, failed, load, replace }
}
