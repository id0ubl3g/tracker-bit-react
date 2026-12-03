import { formatMs, SHOWN_METRICS } from '../lib/format'
import type { Measures, ResponseMetric } from '../types'

const SHORT_LABELS: Record<(typeof SHOWN_METRICS)[number], string> = { server: 'Servidor', latency: 'Rede' }

// Servidor and Rede one per line, the monitor's main number first. Ping and
// port checks have no server time, so only Rede shows.
export default function MeasureLines({ measures, metric = 'server' }: { measures: Measures; metric?: ResponseMetric }) {
  const keys = [...SHOWN_METRICS].sort((a, b) => (a === metric ? -1 : b === metric ? 1 : 0)).filter((k) => k === metric || measures[k] > 0)
  return (
    <span className="measure-lines">
      {keys.map((k) => (
        <span key={k} className={k === metric ? 'main' : undefined}>
          <span className="label">{SHORT_LABELS[k]}</span>
          <span className="value">{formatMs(measures[k])}</span>
        </span>
      ))}
    </span>
  )
}
