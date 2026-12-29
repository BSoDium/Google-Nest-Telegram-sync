import type { ReactNode } from 'react'

interface Props {
  icon: ReactNode
  title: string
  description: string
  /** What to do about it, and a small line below. */
  children?: ReactNode
}

/** Says why there is nothing to show, in the middle of whatever it fills. */
export function FullNotice({ icon, title, description, children }: Props) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-6 p-6 short:gap-4 text-center text-balance">
      <div role="alert" className="flex max-w-sm flex-col items-center gap-2">
        <div aria-hidden className="mb-4 flex short:hidden size-20 items-center justify-center rounded-[1.375rem] bg-surface text-muted [&_svg]:size-9">{icon}</div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="leading-relaxed text-muted">{description}</p>
      </div>
      <div className="flex w-full max-w-sm flex-col items-center gap-4">{children}</div>
    </div>
  )
}
