import type { Clip } from './api.ts'
import { gapLabel } from './dayStats.ts'
import { sizeLabel } from './format.ts'
import { durationLabel } from './time.ts'

export function ClipFacts({ clip, previous }: { clip: Clip; previous: Clip | undefined }) {
  const facts: [string, string | undefined][] = [
    ['Length', durationLabel(clip.durationMs)],
    ['Since the last clip', previous && gapLabel(clip.startedAt - previous.startedAt - previous.durationMs)],
    ['Resolution', clip.width && clip.height ? `${clip.width} × ${clip.height}` : undefined],
    ['Size', sizeLabel(clip.size)],
  ]
  return <FactList facts={facts} />
}

export function FactList({ facts }: { facts: [string, string | undefined][] }) {
  return (
    <dl className="clip-facts text-sm">
      {facts.map(([label, value]) => value && (
        <div key={label}>
          <dt className="text-muted">{label}</dt>
          <dd className="tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
