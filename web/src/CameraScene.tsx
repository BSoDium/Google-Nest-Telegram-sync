import { useId } from 'react'
import { cn } from '@/lib/utils'

export type CameraMood = 'off' | 'waking' | 'offline'

/** A Nest Cam in the dark: a ball with its front cut off, on a metal rod in half a ball. Off, it hangs its head, which it lifts as it is turned on. */
export function CameraScene({ mood, className }: { mood: CameraMood; className?: string }) {
  const id = useId()
  const fill = (name: string) => `url(#${id}${name})`
  return (
    <svg aria-hidden viewBox="0 0 200 188" data-mood={mood} className={cn('camera-scene', className)}>
      <defs>
        {/* Lit from above on the left, like everything here. */}
        <radialGradient id={`${id}ball`} cx="0.5" cy="0.5" r="0.62" fx="0.27" fy="0.2">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.45" stopColor="#dcdce1" />
          <stop offset="0.8" stopColor="#a0a0a9" />
          <stop offset="1" stopColor="#6d6d76" />
        </radialGradient>
        <radialGradient id={`${id}foot`} cx="0.5" cy="0.75" r="0.75" fx="0.28" fy="0.25">
          <stop offset="0" stopColor="#f4f4f6" />
          <stop offset="0.5" stopColor="#c4c4cb" />
          <stop offset="1" stopColor="#6a6a73" />
        </radialGradient>
        <linearGradient id={`${id}cut`} x1="0.15" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#d5d5da" />
          <stop offset="0.5" stopColor="#f3f3f5" />
          <stop offset="1" stopColor="#c0c0c7" />
        </linearGradient>
        <linearGradient id={`${id}core`} x1="0.2" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="#34343a" />
          <stop offset="0.45" stopColor="#111113" />
          <stop offset="1" stopColor="#050506" />
        </linearGradient>
        <linearGradient id={`${id}rod`}>
          <stop offset="0" stopColor="#55555d" />
          <stop offset="0.25" stopColor="#f5f5f7" />
          <stop offset="0.45" stopColor="#8a8a93" />
          <stop offset="0.75" stopColor="#34343a" />
          <stop offset="1" stopColor="#9b9ba4" />
        </linearGradient>
        <radialGradient id={`${id}lens`} cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#3c4660" />
          <stop offset="0.5" stopColor="#151823" />
          <stop offset="1" stopColor="#08080b" />
        </radialGradient>
        <radialGradient id={`${id}floor`}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.13" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}dome`}>
          <path d="M60 168a40 35 0 0 1 80 0a40 7 0 0 1-80 0z" />
        </clipPath>
      </defs>
      <ellipse cx="100" cy="170" rx="98" ry="17" fill={fill('floor')} />
      <ellipse cx="103" cy="173" rx="44" ry="8" fill="#000" opacity="0.5" />
      <g clipPath={fill('dome')}>
        <path d="M60 168a40 35 0 0 1 80 0a40 7 0 0 1-80 0z" fill={fill('foot')} />
        {/* The shadow of the head. */}
        <ellipse cx="106" cy="134" rx="30" ry="12" fill="#000" opacity="0.28" />
      </g>
      <ellipse cx="100" cy="135.5" rx="7.5" ry="2.5" fill="#2b2b30" />
      <path d="M95.5 108h9v27a4.5 1.5 0 0 1-9 0z" fill={fill('rod')} />
      <circle cx="100" cy="66" r="52" fill={fill('ball')} />
      <g className="camera-face">
        <ellipse cx="111" cy="66" rx="41" ry="45" fill={fill('cut')} />
        <ellipse cx="112" cy="66" rx="35.5" ry="39" fill={fill('core')} />
        <ellipse cx="112" cy="62" rx="12.5" ry="13.5" fill={fill('lens')} stroke="#2c2c32" strokeWidth="2" />
        <ellipse className="camera-open" cx="112" cy="62" rx="12.5" ry="13.5" fill="none" stroke="#5b9bff" strokeWidth="3" />
        <ellipse cx="108" cy="57" rx="3" ry="2.4" fill="#fff" opacity="0.5" />
        <circle className="camera-light" cx="112" cy="91" r="2.5" />
        {/* What little light there is, along the glass. */}
        <path d="M82 54a31 34 0 0 1 21-22" fill="none" stroke="#fff" strokeOpacity="0.2" strokeWidth="3.5" strokeLinecap="round" />
      </g>
      {mood === 'offline' && (
        <g transform="translate(-4)" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="5" strokeLinecap="round">
          <path d="M164 34a17 17 0 0 1 24 0" />
          <path d="M154 23a32 32 0 0 1 44 0" />
          <circle cx="176" cy="44" r="3" fill="#fff" fillOpacity="0.45" stroke="none" />
          <path d="M160 48l32-36" stroke="#ff7a66" strokeOpacity="1" />
        </g>
      )}
    </svg>
  )
}
