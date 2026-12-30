import { useId } from 'react'

/** The camera of the app's icon, drawn like the other icons. Crossed out when it is off. */
export function CameraIcon({ off = false, className }: { off?: boolean; className?: string }) {
  const gap = useId()
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className}>
      {off && (
        <>
          <mask id={gap} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24" stroke="none">
            <path d="M0 0h24v24H0z" fill="white" />
            <path d="M1 1l22 22" stroke="black" strokeWidth="5.5" />
          </mask>
          <path d="M3 3l18 18" />
        </>
      )}
      <g mask={off ? `url(#${gap})` : undefined}>
        <circle cx="12" cy="9.5" r="7" />
        {/* The line would leave only crumbs of it. */}
        {!off && <circle cx="12" cy="9.5" r="2.25" fill="currentColor" stroke="none" />}
        <path d="M6.5 20a12.5 12.5 0 0 0 11 0" />
      </g>
    </svg>
  )
}
