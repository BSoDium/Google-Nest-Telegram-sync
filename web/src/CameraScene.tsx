import { useId } from 'react'
import { cn } from '@/lib/utils'

export type CameraMood = 'off' | 'waking' | 'offline'

/** The camera on its foot, in the dark. Off, it looks down with its lens shut, and it looks up as it is turned on. */
export function CameraScene({ mood, className }: { mood: CameraMood; className?: string }) {
  const id = useId()
  const fill = (name: string) => `url(#${id}${name})`
  return (
    <svg aria-hidden viewBox="0 0 200 180" data-mood={mood} className={cn('camera-scene', className)}>
      <defs>
        <linearGradient id={`${id}head`} x1="0.3" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#f2f2f4" />
          <stop offset="0.55" stopColor="#c3c3c9" />
          <stop offset="1" stopColor="#77777f" />
        </linearGradient>
        <linearGradient id={`${id}foot`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8d8d95" />
          <stop offset="0.4" stopColor="#d3d3d8" />
          <stop offset="1" stopColor="#66666d" />
        </linearGradient>
        <radialGradient id={`${id}face`} cx="0.5" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#2e2e33" />
          <stop offset="1" stopColor="#0d0d0f" />
        </radialGradient>
        <radialGradient id={`${id}floor`}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.13" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="158" rx="98" ry="20" fill={fill('floor')} />
      <ellipse cx="100" cy="161" rx="45" ry="8" fill="#000" opacity="0.45" />
      <path d="M58 153v4c0 5 19 9 42 9s42-4 42-9v-4z" fill="#5c5c63" />
      <ellipse cx="100" cy="153" rx="42" ry="9" fill={fill('foot')} />
      <path d="M93 112h14v39c0 2-3 3-7 3s-7-1-7-3z" fill={fill('foot')} />
      <g className="camera-head">
        <circle cx="100" cy="72" r="54" fill={fill('head')} />
        <circle cx="100" cy="74" r="43" fill={fill('face')} />
        <g className="camera-eye" fill="none" strokeLinecap="round">
          <circle className="camera-open" cx="100" cy="72" r="15" stroke="#5b9bff" strokeWidth="5" />
          <g className="camera-shut">
            <circle cx="100" cy="72" r="19" stroke="#3d3d44" strokeWidth="4" />
            <path d="M82 73q18 7 36 0" stroke="#a5a5ae" strokeWidth="4.5" />
          </g>
        </g>
        <circle className="camera-light" cx="100" cy="103" r="3" />
        {/* What little light there is, on its forehead. */}
        <path d="M64 48a43 43 0 0 1 40-17" fill="none" stroke="#fff" strokeOpacity="0.14" strokeWidth="5" strokeLinecap="round" />
      </g>
      {mood === 'offline' && (
        <g fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="5" strokeLinecap="round">
          <path d="M160 34a17 17 0 0 1 24 0" />
          <path d="M150 23a32 32 0 0 1 44 0" />
          <circle cx="172" cy="45" r="1" />
          <path d="M156 48l32-36" stroke="#ff7a66" strokeOpacity="1" />
        </g>
      )}
    </svg>
  )
}
