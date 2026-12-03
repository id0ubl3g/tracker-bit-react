import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import SeriesMark from '../SeriesMark'
import { useElementSize } from '../../hooks/useElementSize'
import { formatDateTime, formatMs, formatPausePeriod, pauseLabel, STATUS_LABELS } from '../../lib/format'
import MeasureLines from '../MeasureLines'
import { describeIncident, incidentAt, incidentDetail, incidents, type Incident } from '../../lib/incidents'
import { formatTick, maintenanceRanges, type MaintenanceWindow, medianResponse, peakIds, RANGE_TICK_STEP, SLOW_RESPONSE_MS, tickRangeFor } from '../../lib/metrics'
import type { Check, CheckRange, Measures, ResponseMetric } from '../../types'

export interface LatencySeries {
  id: string
  name: string
  checks: Check[]
  color?: string
  slowMs?: number
  metric?: ResponseMetric
  maintenance?: MaintenanceWindow[]
}

interface Props {
  series: LatencySeries[]
  from: number
  to: number
  range: CheckRange
  height: number
  compact?: boolean
  highlightId?: string | null
  onHighlight?: (id: string | null) => void
  emptyLabel?: string
  emphasis?: 'offline' | 'degraded'
  // Periods TrackerBit itself did not check, the same for every series.
  pauses?: MaintenanceWindow[]
  // A dashed reference line, such as the limit a monitor will use once it
  // has learned its normal behavior.
  guide?: { ms: number; label: string }
}

const MIN_BAND_PX = 3
// More than this without a check (two and a half rounds) cuts the line.
const GAP_BREAK_MS = 150_000
// Checks in maintenance closer than this belong to the same window on the chart.
const MAINTENANCE_GAP_MS = 5 * 60_000

interface Point {
  time: number
  value: number
  count: number
  peak: boolean
  degraded: boolean
  measures?: Measures
}

interface Bucket {
  sum: number
  count: number
  peak: Check | null
  offline: number
  maintenance: number
  measured: number
  server: number
  firstVisit: number
  latency: number
  degraded: boolean
  first: number
  last: number
}

interface PreparedSeries extends LatencySeries {
  color: string
  segments: Point[][]
  failures: number[]
  points: Point[]
  incidents: Incident[]
  maintenance: MaintenanceWindow[]
  median: number | null
}

interface HoverRow {
  series: PreparedSeries
  point: Point | null
  failed: boolean
  incident: Incident | null
}

const FULL_MARGIN = { top: 30, right: 12, bottom: 22, left: 66 }
const FOCUS_PERCENTILE = 0.95
const FOCUS_HEADROOM = 1.8
const MIN_FOCUS_MS = 100
const CLIP_TRIGGER = 1.3
const MIN_POINTS_TO_CLIP = 10
const CLIP_LABEL_CHAR_PX = 6.5
const CLIP_LABEL_GAP = 6
const CLIP_MARK_HALF = 4
const COMPACT_MARGIN = { top: 6, right: 3, bottom: 4, left: 3 }
const FULL_BUCKET_PX = 4
const COMPACT_BUCKET_PX = 3
const DEFAULT_COLOR = '#d4d4d4'

export function drawableSeries(series: LatencySeries[]): LatencySeries[] {
  return series.filter((s) => s.checks.length > 0)
}

function niceScale(raw: number): { max: number; ticks: number[] } {
  if (raw <= 0) return { max: 100, ticks: [0, 25, 50, 75, 100] }
  const rough = raw / 4
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const normalized = rough / magnitude
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10) * magnitude
  const max = step * Math.ceil(raw / step)
  const ticks: number[] = []
  for (let v = 0; v <= max + step / 2; v += step) ticks.push(v)
  return { max, ticks }
}

function prepare(s: LatencySeries, from: number, to: number, bucketCount: number): PreparedSeries {
  const span = Math.max(1, to - from)
  const size = span / bucketCount
  const peaks = peakIds(s.checks, s.slowMs)
  const buckets = new Map<number, Bucket>()

  for (const c of s.checks) {
    const t = new Date(c.checked_at).getTime()
    const index = Math.min(bucketCount - 1, Math.max(0, Math.floor((t - from) / size)))
    let b = buckets.get(index)
    if (!b) {
      b = { sum: 0, count: 0, peak: null, offline: 0, maintenance: 0, measured: 0, server: 0, firstVisit: 0, latency: 0, degraded: false, first: t, last: t }
      buckets.set(index, b)
    }
    // A check in maintenance draws no point and breaks the line, so the
    // line does not cross the window.
    if (c.status === 'maintenance') {
      b.maintenance++
      continue
    }
    b.first = Math.min(b.first, t)
    b.last = Math.max(b.last, t)
    if (c.status === 'offline') {
      b.offline++
      continue
    }
    b.sum += c.response_time
    b.count++
    if (c.measures) {
      b.measured++
      b.server += c.measures.server
      b.firstVisit += c.measures.first_visit
      b.latency += c.measures.latency
    }
    if (c.status === 'degraded') b.degraded = true
    if (peaks.has(c.id) && (!b.peak || c.response_time > b.peak.response_time)) b.peak = c
  }

  const segments: Point[][] = []
  const failures: number[] = []
  const points: Point[] = []
  let current: Point[] = []
  let previousLast: number | null = null
  for (const index of [...buckets.keys()].sort((a, b) => a - b)) {
    const b = buckets.get(index) as Bucket
    // Missing checks cut the line instead of joining the points around them.
    if (previousLast !== null && b.first - previousLast > GAP_BREAK_MS && current.length) {
      segments.push(current)
      current = []
    }
    previousLast = b.last
    if (b.offline > 0) failures.push(b.count > 0 ? (b.first + b.last) / 2 : b.first)
    if (b.count === 0) {
      if (current.length) segments.push(current)
      current = []
      continue
    }
    const point: Point = b.peak
      ? { time: new Date(b.peak.checked_at).getTime(), value: b.peak.response_time, count: b.count, peak: true, degraded: b.degraded, measures: b.peak.measures }
      : {
          time: b.count === 1 ? b.first : (b.first + b.last) / 2,
          value: Math.round(b.sum / b.count),
          count: b.count,
          peak: false,
          degraded: b.degraded,
          measures: b.measured
            ? { server: Math.round(b.server / b.measured), first_visit: Math.round(b.firstVisit / b.measured), latency: Math.round(b.latency / b.measured) }
            : undefined,
        }
    current.push(point)
    points.push(point)
    // A short window inside one bucket still cuts the line after it.
    if (b.maintenance > 0) {
      segments.push(current)
      current = []
    }
  }
  if (current.length) segments.push(current)

  return {
    ...s,
    color: s.color ?? DEFAULT_COLOR,
    segments,
    failures,
    points,
    incidents: incidents(s.checks),
    maintenance: [...(s.maintenance ?? []), ...maintenanceRanges(s.checks, MAINTENANCE_GAP_MS).map(([start, end]) => ({ start, end }))],
    median: medianResponse(s.checks.filter((c) => c.status !== 'maintenance')),
  }
}

function smoothPath(xy: [number, number][]): string {
  const n = xy.length
  if (n === 0) return ''
  if (n === 1) return `M${xy[0][0].toFixed(1)},${xy[0][1].toFixed(1)}`
  const slopes: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const dx = xy[i + 1][0] - xy[i][0]
    slopes.push(dx === 0 ? 0 : (xy[i + 1][1] - xy[i][1]) / dx)
  }
  const tangents: number[] = [slopes[0]]
  for (let i = 1; i < n - 1; i++) tangents.push(slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2)
  tangents.push(slopes[n - 2])
  for (let i = 0; i < n - 1; i++) {
    if (slopes[i] === 0) {
      tangents[i] = 0
      tangents[i + 1] = 0
      continue
    }
    const a = tangents[i] / slopes[i]
    const b = tangents[i + 1] / slopes[i]
    const h = a * a + b * b
    if (h > 9) {
      const scale = 3 / Math.sqrt(h)
      tangents[i] = scale * a * slopes[i]
      tangents[i + 1] = scale * b * slopes[i]
    }
  }
  let path = `M${xy[0][0].toFixed(1)},${xy[0][1].toFixed(1)}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = xy[i]
    const [x1, y1] = xy[i + 1]
    const third = (x1 - x0) / 3
    path += ` C${(x0 + third).toFixed(1)},${(y0 + tangents[i] * third).toFixed(1)} ${(x1 - third).toFixed(1)},${(y1 - tangents[i + 1] * third).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`
  }
  return path
}

function peakReason(value: number, median: number | null, slowMs = SLOW_RESPONSE_MS): string {
  if (value >= slowMs) return `Resposta lenta: ${formatMs(value)}, acima do limite de ${formatMs(slowMs)}`
  if (!median) return `Resposta de ${formatMs(value)}, bem acima do normal`
  const ratio = value / median
  const times = ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1).replace('.', ',')
  return `${formatMs(value)} é ${times}× o normal deste monitor (normal: ${formatMs(median)})`
}

export default function LatencyChart({ series, from, to, range, height, compact = false, highlightId, onHighlight, emptyLabel, emphasis, pauses = [], guide }: Props) {
  const { ref, width } = useElementSize<HTMLDivElement>()
  const tipRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<HTMLDivElement | null>(null)
  const setChartRef = useCallback(
    (el: HTMLDivElement | null) => {
      chartRef.current = el
      ref(el)
    },
    [ref],
  )

  // The tooltip ignores the pointer, so the mouse wheel over the chart scrolls
  // it when it holds more than fits. At its top or bottom the page scrolls.
  useEffect(() => {
    const el = chartRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const tip = tipRef.current
      if (!tip || tip.scrollHeight <= tip.clientHeight) return
      const atTop = tip.scrollTop <= 0
      const atBottom = tip.scrollTop + tip.clientHeight >= tip.scrollHeight - 1
      if ((e.deltaY < 0 && atTop) || (e.deltaY > 0 && atBottom)) return
      e.preventDefault()
      tip.scrollTop += e.deltaY
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])
  const [hoverTime, setHoverTime] = useState<number | null>(null)
  const [svgBox, setSvgBox] = useState<DOMRect | null>(null)
  const margin = compact ? COMPACT_MARGIN : FULL_MARGIN
  const innerWidth = Math.max(0, width - margin.left - margin.right)
  const innerHeight = Math.max(0, height - margin.top - margin.bottom)
  const bucketCount = Math.max(12, Math.floor(innerWidth / (compact ? COMPACT_BUCKET_PX : FULL_BUCKET_PX)))

  const prepared = useMemo(() => series.map((s) => prepare(s, from, to, bucketCount)), [series, from, to, bucketCount])

  const values = prepared.flatMap((s) => s.points.map((p) => p.value)).sort((a, b) => a - b)
  const rawMax = values.length ? values[values.length - 1] : 0
  const typical = values.length ? values[Math.min(values.length - 1, Math.floor(values.length * FOCUS_PERCENTILE))] : 0
  const focus = Math.max(typical * FOCUS_HEADROOM, MIN_FOCUS_MS)
  const clipped = values.length >= MIN_POINTS_TO_CLIP && rawMax > focus * CLIP_TRIGGER
  const scale = niceScale((clipped ? focus : rawMax) * 1.08)
  const x = (t: number) => margin.left + ((t - from) / Math.max(1, to - from)) * innerWidth
  const y = (v: number) => Math.max(margin.top, margin.top + innerHeight - (v / scale.max) * innerHeight)
  const clippedPeaks: { x: number; value: number; id: string; color: string }[] = []
  if (clipped) {
    for (const s of prepared) {
      for (const p of s.points) {
        if (p.value > scale.max && p.peak) clippedPeaks.push({ x: x(p.time), value: p.value, id: `${s.id}${p.time}`, color: s.color })
      }
    }
    clippedPeaks.sort((a, b) => a.x - b.x)
  }
  // A label sits to the right of its ▲, or to the left near the right edge, and
  // only where it covers no other ▲ and no earlier label.
  const plotRight = margin.left + innerWidth
  let lastLabelEnd = -Infinity
  const labeledPeaks = clippedPeaks.map((c, i) => {
    if (compact) return { ...c, labeled: false, anchor: 'start' as const }
    const span = formatMs(c.value).length * CLIP_LABEL_CHAR_PX + CLIP_LABEL_GAP
    const left = c.x + span > plotRight
    const from = left ? c.x - span : c.x - CLIP_MARK_HALF
    const until = left ? c.x + CLIP_MARK_HALF : c.x + span
    const covers = clippedPeaks.some((o, j) => j !== i && o.x + CLIP_MARK_HALF >= from && o.x - CLIP_MARK_HALF <= until)
    const labeled = !covers && from > lastLabelEnd + CLIP_LABEL_GAP
    if (labeled) lastLabelEnd = until
    return { ...c, labeled, anchor: left ? ('end' as const) : ('start' as const) }
  })
  const baseline = margin.top + innerHeight

  const tickRange = tickRangeFor(to - from, range)
  const step = RANGE_TICK_STEP[tickRange]
  const xTicks: number[] = []
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) xTicks.push(t)

  const hoverRows: HoverRow[] = []
  let snappedTime: number | null = null
  const hoverPause = hoverTime !== null ? (pauses.find((w) => w.start <= hoverTime && w.end >= hoverTime) ?? null) : null
  // Inside a pause there was no check: the tooltip only says why.
  if (hoverTime !== null && !hoverPause) {
    const tolerance = Math.max((to - from) / 60, ((to - from) / bucketCount) * 2)
    let best = Infinity
    for (const s of prepared) {
      for (const p of s.points) {
        const d = Math.abs(p.time - hoverTime)
        if (d < best) {
          best = d
          snappedTime = p.time
        }
      }
      for (const f of s.failures) {
        const d = Math.abs(f - hoverTime)
        if (d < best) {
          best = d
          snappedTime = f
        }
      }
    }
    if (snappedTime !== null && best <= tolerance) {
      const anchor = snappedTime
      for (const s of prepared) {
        let point: Point | null = null
        let nearest = Infinity
        for (const p of s.points) {
          const d = Math.abs(p.time - anchor)
          if (d < nearest) {
            nearest = d
            point = p
          }
        }
        const failed = s.failures.some((f) => Math.abs(f - anchor) <= tolerance / 2)
        const near = point !== null && nearest <= tolerance
        const showsFailure = failed && (!near || nearest > tolerance / 2)
        const incident = failed || (near && point?.degraded) ? incidentAt(s.incidents, anchor, tolerance) : null
        if (near) hoverRows.push({ series: s, point, failed: showsFailure, incident })
        else if (failed) hoverRows.push({ series: s, point: null, failed: true, incident })
      }
      hoverRows.sort((a, b) => (b.point?.value ?? Infinity) - (a.point?.value ?? Infinity))
    } else {
      snappedTime = null
    }
  }

  function handleMove(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    if (compact) setSvgBox(rect)
    const px = e.clientX - rect.left
    if (px < margin.left || px > margin.left + innerWidth) {
      setHoverTime(null)
      return
    }
    setHoverTime(from + ((px - margin.left) / innerWidth) * (to - from))
  }

  const tooltipLeft = snappedTime !== null ? x(snappedTime) : hoverPause && hoverTime !== null ? x(hoverTime) : 0
  const showTip = (snappedTime !== null && hoverRows.length > 0) || hoverPause !== null
  const tipBody = showTip && (
    <>
      {snappedTime !== null && <span className="chart-tip-time">{formatDateTime(new Date(snappedTime).toISOString())}</span>}
      {hoverPause && (
        <span className="tip-incident status-paused">
          {pauseLabel(hoverPause)} · {formatPausePeriod(hoverPause)}
          <small>Verificações pausadas: não conta como queda nem instabilidade.</small>
        </span>
      )}
      {hoverRows.map((r) => (
        <span key={r.series.id} className="chart-tip-entry">
          <span className="chart-tip-row">
            <SeriesMark color={r.series.color} size={12} />
            {r.point?.measures && !r.failed ? (
              <strong className="tip-name">{r.series.name}</strong>
            ) : (
              <>
                <strong>{r.point && !r.failed ? formatMs(r.point.value) : STATUS_LABELS.offline}</strong>
                <span>{r.series.name}</span>
              </>
            )}
            {r.point?.peak && !r.failed && <span className="tip-peak">Pico</span>}
            {r.point?.degraded && !r.point.peak && !r.failed && <span className="tip-warn">Instável</span>}
          </span>
          {r.point?.measures && !r.failed && <MeasureLines measures={r.point.measures} metric={r.series.metric} />}
          {r.point?.peak && !r.failed && <span className="tip-incident status-degraded">{peakReason(r.point.value, r.series.median, r.series.slowMs)}</span>}
          {r.incident && (
            <span className={`tip-incident status-${r.incident.status}`}>
              {describeIncident(r.incident)}
              {incidentDetail(r.incident, r.series.slowMs) && <small>{incidentDetail(r.incident, r.series.slowMs)}</small>}
            </span>
          )}
        </span>
      ))}
    </>
  )


  return (
    <div
      className="chart"
      ref={setChartRef}
      style={{ height }}
    >
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`Tempo de resposta em milissegundos de ${series.map((s) => s.name).join(', ')}`}
          onPointerMove={handleMove}
          onPointerLeave={() => {
            setHoverTime(null)
            onHighlight?.(null)
          }}
        >
          {!compact &&
            scale.ticks.map((v) => (
              <g key={v}>
                <line x1={margin.left} x2={margin.left + innerWidth} y1={y(v)} y2={y(v)} className={v === 0 ? 'axis-zero' : 'grid-line'} />
                <text x={margin.left - 10} y={y(v)} className="axis-label" textAnchor="end" dominantBaseline="middle">
                  {formatMs(Math.round(v))}
                </text>
              </g>
            ))}
          {!compact &&
            xTicks.map((t) => (
              <g key={t}>
                <line x1={x(t)} x2={x(t)} y1={margin.top} y2={baseline} className="grid-line" />
                <text x={x(t)} y={height - 6} className="axis-label" textAnchor="middle">
                  {formatTick(t, tickRange)}
                </text>
              </g>
            ))}
          {compact && <line x1={margin.left} x2={margin.left + innerWidth} y1={baseline} y2={baseline} className="grid-line" />}
          {!compact && guide && guide.ms <= scale.max && (
            <g className="guide">
              <line x1={margin.left} x2={margin.left + innerWidth} y1={y(guide.ms)} y2={y(guide.ms)} className="guide-line" />
              <text x={margin.left + innerWidth - 4} y={y(guide.ms) - 6} className="guide-label" textAnchor="end">
                {guide.label}
              </text>
            </g>
          )}

          {!compact && (
            <defs>
              <pattern id="maintenance-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="6" className="maintenance-hatch-line" />
              </pattern>
            </defs>
          )}
          {prepared
            .filter((s) => !highlightId || s.id === highlightId)
            .flatMap((s) =>
              s.maintenance
                .filter((w) => w.end >= from && w.start <= to)
                .map(({ start: a, end: b, reason }) => {
                  const x1 = x(Math.max(a, from))
                  const x2 = x(Math.min(b, to))
                  const w = Math.max(MIN_BAND_PX, x2 - x1)
                  return (
                    <rect
                      key={`maint-${s.id}-${a}`}
                      x={x1 - (w - (x2 - x1)) / 2}
                      y={margin.top}
                      width={w}
                      height={innerHeight}
                      className={`maintenance-band${compact ? ' compact' : ''}`}
                      style={{ fill: compact ? undefined : 'url(#maintenance-hatch)' }}
                    >
                      <title>{`${s.name}: em manutenção de ${formatDateTime(new Date(a).toISOString())} a ${formatDateTime(new Date(b).toISOString())}${reason ? `\n${reason}` : ''}`}</title>
                    </rect>
                  )
                }),
            )}

          {!compact && pauses.length > 0 && (
            <defs>
              <pattern id="pause-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
                <line x1="0" y1="0" x2="0" y2="6" className="pause-hatch-line" />
              </pattern>
            </defs>
          )}
          {pauses
            .filter((w) => w.end >= from && w.start <= to)
            .map((w) => {
              const x1 = x(Math.max(w.start, from))
              const x2 = x(Math.min(w.end, to))
              const bandWidth = Math.max(MIN_BAND_PX, x2 - x1)
              return (
                <rect
                  key={`pause-${w.start}`}
                  x={x1 - (bandWidth - (x2 - x1)) / 2}
                  y={margin.top}
                  width={bandWidth}
                  height={innerHeight}
                  className={`pause-band${compact ? ' compact' : ''}`}
                  style={{ fill: compact ? undefined : 'url(#pause-hatch)' }}
                />
              )
            })}

          {emphasis &&
            prepared.flatMap((s) =>
              s.incidents
                .filter((inc) => inc.status === emphasis && (inc.end ?? inc.recoveringSince ?? to) >= from && inc.start <= to)
                .map((inc) => {
                  const x1 = x(Math.max(inc.start, from))
                  const x2 = x(Math.min(inc.end ?? inc.recoveringSince ?? to, to))
                  const w = Math.max(MIN_BAND_PX, x2 - x1)
                  return <rect key={`band-${s.id}-${inc.id}`} x={x1 - (w - (x2 - x1)) / 2} y={margin.top} width={w} height={innerHeight} className={`incident-band tone-${emphasis}`} />
                }),
            )}

          {prepared.map((s) => {
            const highlighted = highlightId === s.id
            const dimmed = Boolean(highlightId) && !highlighted
            return (
              <g key={s.id} className={`series${highlighted ? ' highlighted' : ''}${dimmed ? ' dimmed' : ''}${compact ? ' compact' : ''}${emphasis ? ' faded' : ''}`} style={{ color: s.color }}>
                {s.segments.map((segment, i) =>
                  segment.length > 1 ? (
                    <path key={i} d={smoothPath(segment.map((p) => [x(p.time), y(p.value)]))} className="series-line" />
                  ) : (
                    <circle key={i} cx={x(segment[0].time)} cy={y(segment[0].value)} r={compact ? 2.5 : 3.5} className="mark-point" />
                  ),
                )}
                {s.failures.map((t) => (
                  <line key={`f${t}`} x1={x(t)} x2={x(t)} y1={baseline - (compact ? 5 : 7)} y2={baseline} className="mark-offline" />
                ))}
                {s.points
                  .filter((p) => p.peak && p.value <= scale.max)
                  .map((p) => (
                    <circle key={`p${p.time}`} cx={x(p.time)} cy={y(p.value)} r={compact ? 2.5 : 3.5} className="mark-peak" />
                  ))}
              </g>
            )
          })}

          {labeledPeaks.map((c) => (
            <g key={c.id} className="clipped-peak">
              <path d={`M${c.x - 4},${margin.top + 7} L${c.x},${margin.top + 1} L${c.x + 4},${margin.top + 7} Z`} className="mark-clipped" />
              {c.labeled && (
                <text x={c.anchor === 'end' ? c.x - CLIP_LABEL_GAP : c.x + CLIP_LABEL_GAP} y={margin.top + 7} className="clip-label" textAnchor={c.anchor}>
                  {formatMs(c.value)}
                </text>
              )}
            </g>
          ))}
          {clipped && !compact && (
            <text x={margin.left + innerWidth} y={margin.top - 16} textAnchor="end" className="clip-note">
              Escala ajustada ao comportamento normal · picos acima de {formatMs(scale.max)} aparecem cortados (▲)
            </text>
          )}

          {snappedTime !== null && (
            <>
              <line x1={x(snappedTime)} x2={x(snappedTime)} y1={margin.top} y2={baseline} className="crosshair" />
              {hoverRows
                .filter((r) => r.point)
                .map((r) => (
                  <circle key={r.series.id} cx={x((r.point as Point).time)} cy={y((r.point as Point).value)} r={4} className="hover-dot" style={{ fill: r.series.color }} />
                ))}
            </>
          )}
        </svg>
      )}

      {emptyLabel && !series.some((s) => s.checks.length > 0) && (
        <div className={`chart-note${compact ? ' compact' : ''}`} style={{ left: margin.left, right: margin.right, top: margin.top, height: innerHeight }}>
          {emptyLabel}
        </div>
      )}

      {showTip && !compact && (
        <div ref={tipRef} className={`chart-tip${tooltipLeft > width / 2 ? ' left' : ''}`} style={{ left: tooltipLeft }}>
          {tipBody}
        </div>
      )}

      {showTip && compact && svgBox &&
        createPortal(
          <div className="chart-tip floating" style={{ left: svgBox.left + tooltipLeft, top: svgBox.top - 8 }}>
            {tipBody}
          </div>,
          document.body,
        )}
    </div>
  )
}
