import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { extendLive, LiveError, startLive, stopLive, talkLive, type LiveProblem } from './api.ts'

/** Google ends a live view after five minutes, unless it is extended before that. */
const EXTEND_BEFORE_END_MS = 60_000
/** Longer than this without a picture, and the view is started again. */
const FIRST_PICTURE_MS = 20_000
const NEXT_PICTURE_MS = 8_000
const WATCH_EVERY_MS = 1_000

export type LiveState =
  /** With what stopped it, while that is being tried again. */
  | { phase: 'connecting'; problem?: LiveProblem }
  | { phase: 'playing'; camera: string; canTalk: boolean }
  | { phase: 'stopped'; problem: LiveProblem }

interface Connection {
  close: () => void
  /** Has the camera play `microphone`, or nothing any more. */
  send: (microphone: MediaStreamTrack | null) => Promise<void>
}

/** Opens a live view in `video`. Calls `onEnd` at most once, and never after `close`. */
function connect(video: HTMLVideoElement, onPlaying: (camera: string, canTalk: boolean) => void, onEnd: (problem: LiveProblem, wasPlaying: boolean) => void): Connection {
  const peer = new RTCPeerConnection()
  // Offered from the start, as sending later would need a new live view. Until then nothing is sent, and the microphone isn't touched.
  const sound = peer.addTransceiver('audio', { direction: 'sendrecv' })
  const abort = new AbortController()
  const media = new MediaStream()
  let session: string | undefined
  let extending: number | undefined
  let watching: number | undefined
  let playing = false
  let closed = false

  const close = () => {
    if (closed) return
    closed = true
    abort.abort()
    clearTimeout(extending)
    clearInterval(watching)
    peer.close()
    if (session) stopLive(session).catch((error: unknown) => console.info('The live view ends by itself in a few minutes', error))
  }

  /** One after the other, so that the last one asked for is the one that stays. */
  let sending: Promise<unknown> = Promise.resolve()
  const send = (microphone: MediaStreamTrack | null) => {
    const sent = sending.catch(() => {}).then(async () => {
      if (closed || !session) throw new Error('There is no live view to talk through')
      await sound.sender.replaceTrack(microphone)
      await talkLive(session, microphone !== null)
    })
    sending = sent
    return sent
  }

  const end = (error: unknown) => {
    if (closed) return
    console.warn('The live view ended', error)
    close()
    onEnd(error instanceof LiveError ? error.problem : 'failed', playing)
  }

  const extendBefore = (expiresAt: string) => {
    extending = window.setTimeout(async () => {
      try {
        const extended = await extendLive(session!)
        session = extended.session
        if (closed) return
        extendBefore(extended.expiresAt)
      } catch (error) {
        end(error)
      }
    }, Math.max(0, Date.parse(expiresAt) - Date.now() - EXTEND_BEFORE_END_MS))
  }

  /** A camera that is switched off just stops sending, so the pictures are counted. */
  const watch = (camera: string, canTalk: boolean) => {
    let pictures = 0
    let lastPicture = Date.now()
    watching = window.setInterval(() => {
      const { totalVideoFrames } = video.getVideoPlaybackQuality()
      if (totalVideoFrames !== pictures) {
        pictures = totalVideoFrames
        lastPicture = Date.now()
      } else if (Date.now() - lastPicture > (playing ? NEXT_PICTURE_MS : FIRST_PICTURE_MS)) {
        end(new Error('No picture arrived for too long'))
      }
    }, WATCH_EVERY_MS)
    const onFirstPicture = () => {
      if (closed) return
      playing = true
      onPlaying(camera, canTalk)
    }
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) onFirstPicture()
    else video.addEventListener('loadeddata', onFirstPicture, { once: true, signal: abort.signal })
  }

  const open = async () => {
    // Google wants exactly the sound, the picture and this channel, in this order.
    peer.addTransceiver('video', { direction: 'recvonly' })
    peer.createDataChannel('data')
    peer.addEventListener('track', ({ track }) => media.addTrack(track))
    peer.addEventListener('connectionstatechange', () => peer.connectionState === 'failed' && end(new Error('The connection was lost')))
    const offer = await peer.createOffer()
    await peer.setLocalDescription(offer)
    const started = await startLive(offer.sdp!, abort.signal)
    session = started.session
    extendBefore(started.expiresAt)
    // Without talking, Google answers that it would also receive the picture, which Firefox refuses since that was not offered.
    await peer.setRemoteDescription({ type: 'answer', sdp: started.canTalk ? started.answer : started.answer.replaceAll('a=sendrecv', 'a=sendonly') })
    video.srcObject = media
    video.play().catch((error: unknown) => !closed && console.warn('Did not start by itself', error))
    watch(started.camera, started.canTalk)
  }

  open().catch(end)
  return { close, send }
}

/** Keeps a live view running in `video` for as long as the app is on screen. */
export function useLiveView(video: RefObject<HTMLVideoElement | null>) {
  const [state, setState] = useState<LiveState>({ phase: 'connecting' })
  const connection = useRef<Connection>(undefined)

  const stop = useCallback(() => {
    connection.current?.close()
    connection.current = undefined
  }, [])

  const start = useCallback(() => {
    // Once the app is back on screen, it starts by itself.
    if (!video.current || document.visibilityState !== 'visible') return
    stop()
    setState((last) => ({ phase: 'connecting', problem: last.phase === 'playing' ? undefined : last.problem }))
    connection.current = connect(
      video.current,
      (camera, canTalk) => setState({ phase: 'playing', camera, canTalk }),
      // One that worked is tried again: only then does Google say whether the camera was switched off.
      (problem, wasPlaying) => (wasPlaying ? start() : setState({ phase: 'stopped', problem })),
    )
  }, [video, stop])

  /** For a camera that was just switched off: its last picture would otherwise stay for a while. */
  const halt = useCallback(() => {
    stop()
    setState({ phase: 'stopped', problem: 'camera-unavailable' })
  }, [stop])

  const send = useCallback(async (microphone: MediaStreamTrack | null) => {
    if (!connection.current) throw new Error('There is no live view to talk through')
    await connection.current.send(microphone)
  }, [])

  useEffect(() => {
    // The camera may have been switched on in Google Home meanwhile.
    const follow = () => (document.visibilityState === 'visible' ? start() : stop())
    follow()
    document.addEventListener('visibilitychange', follow)
    window.addEventListener('pagehide', stop)
    return () => {
      document.removeEventListener('visibilitychange', follow)
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [start, stop])

  return { state, start, halt, send }
}
