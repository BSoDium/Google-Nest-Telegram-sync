import { gapLabel } from './dayStats.ts'
import { sizeLabel } from './format.ts'
import { durationLabel } from './time.ts'
import { clipsOf, type Visit } from './visits.ts'

export function ClipFacts({ visit, previous }: { visit: Visit; previous: Visit | undefined }) {
  const [{ clip }] = visit.parts
  const facts: [string, string | undefined][] = [
    ['Length', durationLabel(visit.durationMs)],
    ['Since the last clip', previous && gapLabel(visit.startedAt - previous.endedAt)],
    ['Resolution', clip.width && clip.height ? `${clip.width} × ${clip.height}` : undefined],
    ['Size', sizeLabel(clipsOf(visit).reduce((sum, { size }) => sum + size, 0))],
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
