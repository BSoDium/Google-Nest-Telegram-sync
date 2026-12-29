import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/components/liquid-glass/glass-toast'
import { fetchCamera, switchCamera, type Camera } from './api.ts'
import type { LiveState } from './useLiveView.ts'

/** A camera that was just turned on refuses a live view at first. */
const WARM_UP_MS = 30_000
const ASK_AGAIN_MS = 2_000

/** Whether the camera is on, and the switch for it. `start` and `halt` are those of the live view, which follows. */
export function useCameraSwitch(live: LiveState, start: () => void, halt: () => void) {
  // Taken as switchable until the server says otherwise, so that its button is there from the start.
  const [camera, setCamera] = useState<Camera>({ state: null, canSwitch: true })
  /** What it is being turned to. */
  const [turning, setTurning] = useState<boolean>()
  const [warming, setWarming] = useState(false)
  const problem = live.phase === 'playing' ? undefined : live.problem

  // Google Home can switch it too, which the live view is the first to notice.
  useEffect(() => {
    let outdated = false
    fetchCamera().then((next) => !outdated && setCamera(next), (error: unknown) => console.warn('Could not ask whether the camera is on', error))
    return () => {
      outdated = true
    }
  }, [live.phase, problem])

  useEffect(() => {
    if (!warming) return
    const timer = setTimeout(() => setWarming(false), WARM_UP_MS)
    return () => clearTimeout(timer)
  }, [warming])

  useEffect(() => {
    if (!warming || live.phase === 'connecting') return
    if (live.phase === 'playing' || live.problem !== 'camera-unavailable') return setWarming(false)
    const timer = setTimeout(start, ASK_AGAIN_MS)
    return () => clearTimeout(timer)
  }, [warming, live, start])

  const turn = useCallback(async (on: boolean) => {
    setTurning(on)
    try {
      setCamera(await switchCamera(on))
      setWarming(on)
      if (on) start()
      else halt()
    } catch (error) {
      console.warn('Could not switch the camera', error)
      toast(`The camera did not turn ${on ? 'on' : 'off'}`, { id: 'camera', description: 'Try again, or use Google Home.' })
      fetchCamera().then(setCamera, () => {})
    } finally {
      setTurning(undefined)
    }
  }, [start, halt])

  return { camera, turning, warming, turn }
}
