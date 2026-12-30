import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from '@/components/liquid-glass/glass-toast'
import type { LiveState } from './useLiveView.ts'

/** Otherwise the camera would play its own sound back, as heard by the phone. */
const VOICE: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }

const release = (microphone: MediaStream | undefined) => microphone?.getTracks().forEach((track) => track.stop())

function explain(error: unknown): [title: string, description: string] {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError') return ['Clips can’t use the microphone', 'Allow it in your browser’s settings for this app.']
  if (name === 'NotFoundError') return ['No microphone found', 'Connect one to talk through the camera.']
  return ['The camera didn’t let you talk', 'Try again in a moment.']
}

/** Talking through the camera. The microphone is only on meanwhile. `send` is that of the live view. */
export function useTalk(live: LiveState, send: (microphone: MediaStreamTrack | null) => Promise<void>) {
  const [talk, setTalk] = useState<'off' | 'starting' | 'on'>('off')
  const microphone = useRef<MediaStream>(undefined)
  /** Goes up whenever talking ends, so that a start that was overtaken by it gives up. */
  const round = useRef(0)
  const playing = live.phase === 'playing'

  const drop = useCallback(() => {
    round.current++
    release(microphone.current)
    microphone.current = undefined
    setTalk('off')
  }, [])

  // Without a live view nobody hears it, and a new one starts silent.
  useEffect(() => {
    if (playing) return drop
  }, [playing, drop])

  const stop = useCallback(() => {
    drop()
    send(null).catch((error: unknown) => console.warn('The camera was not told that talking ended', error))
  }, [drop, send])

  const start = useCallback(async () => {
    const mine = round.current
    setTalk('starting')
    try {
      const opened = await navigator.mediaDevices.getUserMedia({ audio: VOICE })
      if (round.current !== mine) return release(opened)
      microphone.current = opened
      const [track] = opened.getAudioTracks()
      // Unplugged, or taken away in the browser.
      track.addEventListener('ended', stop)
      await send(track)
      if (round.current === mine) setTalk('on')
    } catch (error) {
      if (round.current !== mine) return
      console.warn('Could not talk through the camera', error)
      const wasOpen = microphone.current !== undefined
      drop()
      // Google may have taken it all the same.
      if (wasOpen) send(null).catch(() => {})
      const [title, description] = explain(error)
      toast(title, { id: 'talk', description })
    }
  }, [send, stop, drop])

  return { talk, start, stop }
}
