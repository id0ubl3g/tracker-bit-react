import { useMemo, useState } from 'react'
import SeriesMark from '../SeriesMark'
import { useElementSize } from '../../hooks/useElementSize'
import { formatMs, formatPausePeriod, formatShort, pauseLabel } from '../../lib/format'
import MeasureLines from '../MeasureLines'
import { describeIncident, incidentDetail, incidents, responseRange, type Incident } from '../../lib/incidents'
import { buckets, medianResponse, peakIds, SLOW_RESPONSE_MS, uptime, windowAt, type Bucket, type MaintenanceWindow } from '../../lib/metrics'
import type { Check, ResponseMetric } from '../../types'

export interface TimelineRow {
  id: string
  name: string
  checks: Check[]
  slowMs?: number
  metric?: ResponseMetric
  maintenance?: MaintenanceWindow[]
}

interface Props {
  rows: TimelineRow[]
  from: number
  to: number
  showNames?: boolean
  compact?: boolean
  showUptime?: boolean
  emptyLabel?: string
  // Periods TrackerBit itself did not check, the same for every row.
  pauses?: MaintenanceWindow[]
}

interface Hover {
  rowId: string
  index: number
  left: number
}

const BUCKET_TARGET_WIDTH = 10
const NAME_AND_UPTIME_WIDTH = 240
const UPTIME_WIDTH = 90
const MAX_TIP_INCIDENTS = 3
const CHECK_INTERVAL_MS = 60_000
const STATUS_WORDS = {
  online: ['online', 'online'],
  degraded: ['instável', 'instáveis'],
  offline: ['offline', 'offline'],
  maintenance: ['em manutenção', 'em manutenção'],
} as const

type CountedStatus = keyof typeof STATUS_WORDS

const checksLabel = (n: number) => `${n} ${n === 1 ? 'verificação' : 'verificações'}`

// "2 verificações, todas online" when every check agrees, otherwise the total
// and how many of each.
function BucketCounts({ bucket, counts }: { bucket: Bucket; counts: readonly CountedStatus[] }) {
  if (counts.length === 1) {
    const s = counts[0]
    const n = bucket.counts[s]
    const all = n === 1 ? '' : n === 2 ? 'ambas ' : 'todas '
    return (
      <span className={`tip-count status-${s}`}>
        <SeriesMark color={STATUS_COLORS[s]} size={12} /> {checksLabel(n)}, {all}
        {STATUS_WORDS[s][n === 1 ? 0 : 1]}
      </span>
    )
  }
  return (
    <>
      <span>{checksLabel(bucket.count)}:</span>
      <span className="tip-counts">
        {counts.map((s) => (
          <span key={s} className={`tip-count status-${s}`}>
            <SeriesMark color={STATUS_COLORS[s]} size={12} /> {bucket.counts[s]} {STATUS_WORDS[s][bucket.counts[s] === 1 ? 0 : 1]}
          </span>
        ))}
      </span>
    </>
  )
}

const STATUS_COLORS = { online: 'var(--online)', degraded: 'var(--warning)', offline: 'var(--offline)', maintenance: 'var(--maintenance)', paused: 'var(--paused)' } as const

export default function AvailabilityTimeline({ rows, from, to, showNames = true, compact = false, showUptime = true, emptyLabel = 'Sem verificações neste intervalo', pauses }: Props) {
  const { ref, width } = useElementSize<HTMLDivElement>()
  const [hover, setHover] = useState<Hover | null>(null)
  const trackWidth = width - (showNames ? NAME_AND_UPTIME_WIDTH : UPTIME_WIDTH) - (compact ? 40 : 0)
  // A slice is never shorter than the time between two checks, so none falls
  // empty between them.
  const size = Math.max(12, Math.min(90, Math.floor(trackWidth / BUCKET_TARGET_WIDTH), Math.floor((to - from) / CHECK_INTERVAL_MS)))

  const prepared = useMemo(
    () =>
      rows.map((row) => ({
        ...row,
        parts: buckets(row.checks, from, to, size, row.maintenance, pauses, peakIds(row.checks, row.slowMs)),
        incidents: incidents(row.checks),
        uptime: uptime(row.checks),
        median: medianResponse(row.checks),
      })),
    [rows, from, to, size, pauses],
  )

  return (
    <div className={`timeline${compact ? ' compact' : ''}`} ref={ref}>
      <div className="timeline-rows">
        {prepared.map((row) => (
          <div className={`timeline-row${showNames ? '' : ' no-name'}${compact ? ' no-uptime' : ''}`} key={row.id}>
            {showNames && (
              <span className="timeline-name" title={row.name}>
                {row.name}
              </span>
            )}
            <div className="timeline-track" onPointerLeave={() => setHover(null)}>
              {row.parts.map((b, i) => (
                <span
                  key={i}
                  className={`timeline-cell ${b.status ? `status-${b.status}` : 'nodata'}${b.peak && b.status !== 'maintenance' ? ' has-peak' : ''}${hover?.rowId === row.id && hover.index === i ? ' hovered' : ''}`}
                  onPointerEnter={(e) => {
                    const track = e.currentTarget.parentElement as HTMLElement
                    const cell = e.currentTarget.getBoundingClientRect()
                    setHover({ rowId: row.id, index: i, left: cell.left - track.getBoundingClientRect().left + cell.width / 2 })
                  }}
                />
              ))}
              {hover?.rowId === row.id && (
                <BucketTip bucket={row.parts[hover.index]} checks={row.checks} incidents={row.incidents} slowMs={row.slowMs} metric={row.metric} maintenance={windowAt(row.maintenance, row.parts[hover.index].start, row.parts[hover.index].end)} pause={windowAt(pauses, row.parts[hover.index].start, row.parts[hover.index].end)} median={row.median} left={hover.left} trackWidth={trackWidth} emptyLabel={emptyLabel} />
              )}
            </div>
            {!compact && (
              <span className="timeline-uptime">
                {showUptime && (row.uptime === null ? <span className="muted">—</span> : `${row.uptime.toFixed(2)}%`)}
                <small className="muted">
                  {row.checks.length} {row.checks.length === 1 ? 'verif.' : 'verifs.'}
                </small>
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function BucketTip({ bucket, checks, incidents: all, left, trackWidth, emptyLabel, slowMs, metric = 'server', maintenance, pause, median }: { bucket: Bucket; checks: Check[]; incidents: Incident[]; left: number; trackWidth: number; emptyLabel: string; slowMs?: number; metric?: ResponseMetric; maintenance?: MaintenanceWindow | null; pause?: MaintenanceWindow | null; median?: number | null }) {
  const overlapping = all.filter((inc) => inc.start < bucket.end && (inc.end ?? inc.recoveringSince ?? Infinity) > bucket.start)
  const counts = (['online', 'degraded', 'offline', 'maintenance'] as const).filter((s) => bucket.counts[s] > 0)
  const responded = checks
    .filter((c) => c.status !== 'offline' && c.status !== 'maintenance')
    .filter((c) => {
      const t = new Date(c.checked_at).getTime()
      return t >= bucket.start && t < bucket.end
    })
  // The last check of the slice, shown as on the Monitores page.
  const last = responded.length ? responded[responded.length - 1] : null
  const range = last?.measures ? null : responseRange(responded.map((c) => c.response_time))
  const side = left > trackWidth * 0.6 ? 'right' : left < trackWidth * 0.4 ? 'left' : 'center'

  return (
    <div className={`timeline-tip ${side}`} style={{ left }} role="tooltip">
      <span className="tip-period">
        {formatShort(bucket.start)} → {formatShort(bucket.end)}
      </span>
      {maintenance && (
        <span className="tip-count status-maintenance">
          <SeriesMark color={STATUS_COLORS.maintenance} size={12} /> Em manutenção{maintenance.reason ? `: ${maintenance.reason}` : ''}
        </span>
      )}
      {pause && (
        <span className="tip-count status-paused">
          <SeriesMark color={STATUS_COLORS.paused} size={12} /> {pauseLabel(pause)} · {formatPausePeriod(pause)}
        </span>
      )}
      {bucket.count === 0 ? (
        !maintenance && (pause ? <span className="muted">Verificações pausadas: não conta como queda nem instabilidade.</span> : <span className="muted">{emptyLabel}</span>)
      ) : (
        <BucketCounts bucket={bucket} counts={counts} />
      )}
      {bucket.peak && !maintenance && (
        <span className="tip-incident status-degraded">
          Pico de {formatMs(bucket.peak.response_time)} às {formatShort(bucket.peak.checked_at)}
          <small>{peakDetail(bucket.peak.response_time, median ?? null, slowMs)}</small>
        </span>
      )}
      {range && <span className="tip-range">{range}</span>}
      {last?.measures && (
        <MeasureLines measures={last.measures} metric={metric} />
      )}
      {overlapping.slice(0, MAX_TIP_INCIDENTS).map((inc) => {
        const detail = incidentDetail(inc, slowMs)
        return (
          <span key={inc.id} className={`tip-incident status-${inc.status}`}>
            {describeIncident(inc)}
            {detail && <small>{detail}</small>}
          </span>
        )
      })}
      {overlapping.length > MAX_TIP_INCIDENTS && <span className="muted">+ {overlapping.length - MAX_TIP_INCIDENTS} incidentes</span>}
    </div>
  )
}

function peakDetail(value: number, median: number | null, slowMs = SLOW_RESPONSE_MS): string {
  if (value >= slowMs) return `Acima do limite de ${formatMs(slowMs)}`
  if (!median) return 'Bem acima do normal'
  const ratio = value / median
  return `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1).replace('.', ',')}× o normal deste monitor (normal: ${formatMs(median)})`
}
