import type { ReactNode } from 'react'

export const PILL_BUTTON = 'press h-9 shrink-0 rounded-full bg-foreground/8 px-4 text-sm font-semibold hover:bg-foreground/12 disabled:opacity-50'

export function Row({ title, description, control, children }: { title: string; description?: ReactNode; control?: ReactNode; children?: ReactNode }) {
  return (
    <div className="py-3.5">
      <div className="flex min-h-8 items-center justify-between gap-4">
        <p className="font-medium">{title}</p>
        {control}
      </div>
      {description && <div className="mt-1 text-sm text-foreground/70">{description}</div>}
      {children}
    </div>
  )
}
