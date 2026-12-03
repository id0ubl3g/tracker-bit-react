import type { Check, CheckHistory, CheckRange, Monitor, MonitorStatus } from '../types'

export const SLOW_RESPONSE_MS = 1500

type LimitFields = Pick<Monitor, 'slow_after_ms' | 'auto_slow_after_ms' | 'learning_ends_at' | 'learned_slow_after_ms'>

// Response time above which the monitor is unstable: its own limit, else the
// automatic one drawn from its history, else the default.
export function slowLimit(monitor?: LimitFields): number {
  return monitor?.slow_after_ms || monitor?.auto_slow_after_ms || SLOW_RESPONSE_MS
}

// How long a monitor learns its normal response time, as in the API.
export const LEARNING_PERIOD_MS = 3 * 24 * 60 * 60 * 1000

export interface Learning {
  // From 0 to 1, how much of the learning period has passed.
  progress: number
  endsAt: string
  // The limit in use now, and the one used once learning ends (null while
  // there are too few checks to know it).
  current: number
  final: number | null
}

// The learning state of a monitor still mapping its normal behavior, or
// null once it learned it. A monitor with its own limit does not depend on it.
export function learningState(monitor: LimitFields, now = Date.now()): Learning | null {
  if (!monitor.learning_ends_at || monitor.slow_after_ms) return null
  const ends = new Date(monitor.learning_ends_at).getTime()
  if (ends <= now) return null
  const progress = Math.min(1, Math.max(0, 1 - (ends - now) / LEARNING_PERIOD_MS))
  return { progress, endsAt: monitor.learning_ends_at, current: slowLimit(monitor), final: monitor.learned_slow_after_ms ?? null }
}

export function slowLimitSource(monitor: LimitFields): 'own' | 'auto' | 'learning' | 'default' {
  if (monitor.slow_after_ms) return 'own'
  if (!monitor.auto_slow_after_ms) return 'default'
  return monitor.learning_ends_at ? 'learning' : 'auto'
}
const PEAK_MIN_POINTS = 5
const MAX_PEAKS_PER_SERIES = 8

export interface LatencyStats {
  count: number
  avg: number
  min: number
  max: number
  p95: number | null
}

// Checks that count: the ones in a maintenance window are kept for the record
// but say nothing about the site.
export function countedChecks(checks: Check[]): Check[] {
  return checks.filter((c) => c.status !== 'maintenance')
}

export function respondedChecks(checks: Check[]): Check[] {
  return checks.filter((c) => c.status !== 'offline' && c.status !== 'maintenance')
}

export function groupByMonitor(checks: Check[]): Map<string, Check[]> {
  const groups = new Map<string, Check[]>()
  for (const check of checks) {
    const list = groups.get(check.monitor_id)
    if (list) list.push(check)
    else groups.set(check.monitor_id, [check])
  }
  return groups
}

export function latencyStats(checks: Check[]): LatencyStats | null {
  const values = respondedChecks(checks)
    .map((c) => c.response_time)
    .sort((a, b) => a - b)
  if (values.length === 0) return null
  const sum = values.reduce((acc, v) => acc + v, 0)
  return {
    count: values.length,
    avg: Math.round(sum / values.length),
    min: values[0],
    max: values[values.length - 1],
    p95: values.length >= PEAK_MIN_POINTS ? values[Math.min(values.length - 1, Math.ceil(values.length * 0.95) - 1)] : null,
  }
}

export function uptime(checks: Check[]): number | null {
  const counted = countedChecks(checks)
  if (counted.length === 0) return null
  const available = counted.filter((c) => c.status === 'online' || c.status === 'degraded').length
  return (available / counted.length) * 100
}

export function peakIds(checks: Check[], slowMs = SLOW_RESPONSE_MS): Set<string> {
  const responded = respondedChecks(checks)
  const sorted = responded.map((c) => c.response_time).sort((a, b) => a - b)
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0
  const isPeak = (c: Check) =>
    c.response_time >= slowMs ||
    (sorted.length >= PEAK_MIN_POINTS && c.response_time >= median * 2 && c.response_time - median >= 100)

  const episodes: Check[] = []
  let current: Check | null = null
  for (const c of responded) {
    if (!isPeak(c)) {
      if (current) episodes.push(current)
      current = null
      continue
    }
    if (!current || c.response_time > current.response_time) current = c
  }
  if (current) episodes.push(current)

  return new Set(
    episodes
      .sort((a, b) => b.response_time - a.response_time)
      .slice(0, MAX_PEAKS_PER_SERIES)
      .map((c) => c.id),
  )
}

const SEVERITY: Record<MonitorStatus, number> = { unknown: 0, maintenance: 0.5, online: 1, degraded: 2, offline: 3 }

export interface Bucket {
  start: number
  end: number
  // paused: no check in the slice because TrackerBit itself was not checking.
  status: MonitorStatus | 'paused' | null
  count: number
  counts: Record<'online' | 'degraded' | 'offline' | 'maintenance', number>
  // The highest peak of the slice, by the same rule as the chart.
  peak: Check | null
}

export function buckets(checks: Check[], from: number, to: number, size: number, windows?: MaintenanceWindow[], pauses?: MaintenanceWindow[], peaks?: Set<string>): Bucket[] {
  const step = (to - from) / size
  const result: Bucket[] = Array.from({ length: size }, (_, i) => ({
    start: from + i * step,
    end: from + (i + 1) * step,
    status: null,
    count: 0,
    counts: { online: 0, degraded: 0, offline: 0, maintenance: 0 },
    peak: null,
  }))
  for (const c of checks) {
    const t = new Date(c.checked_at).getTime()
    const index = Math.min(size - 1, Math.max(0, Math.floor((t - from) / step)))
    const bucket = result[index]
    bucket.count += 1
    if (c.status === 'online' || c.status === 'degraded' || c.status === 'offline' || c.status === 'maintenance') bucket.counts[c.status] += 1
    if (!bucket.status || bucket.status === 'paused' || SEVERITY[c.status] > SEVERITY[bucket.status]) bucket.status = c.status
    if (peaks?.has(c.id) && (!bucket.peak || c.response_time > bucket.peak.response_time)) bucket.peak = c
  }
  // An empty slice in a pause shows the pause, so it is not read as missing
  // data from the site.
  for (const bucket of result) if (bucket.count === 0 && windowAt(pauses, bucket.start, bucket.end)) bucket.status = 'paused'
  // A slice that touches a maintenance window shows the window, even when it
  // also holds checks from just before or after it.
  for (const bucket of result) if (windowAt(windows, bucket.start, bucket.end)) bucket.status = 'maintenance'
  return result
}

export const RANGE_LABELS: Record<CheckRange, string> = {
  '1h': '1h',
  '6h': '6h',
  '24h': '24h',
  '7d': '7d',
  '30d': '1 mês',
  '2m': '2 meses',
  '3m': '3 meses',
  '4m': '4 meses',
  '5m': '5 meses',
  '6m': '6 meses',
}

const HOUR = 3600_000
const DAY = 24 * HOUR

export const RANGE_TICK_STEP: Record<CheckRange, number> = {
  '1h': 10 * 60_000,
  '6h': HOUR,
  '24h': 4 * HOUR,
  '7d': DAY,
  '30d': 5 * DAY,
  '2m': 10 * DAY,
  '3m': 15 * DAY,
  '4m': 20 * DAY,
  '5m': 25 * DAY,
  '6m': 30 * DAY,
}

const timeFormatter = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const dayFormatter = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })

export function formatTick(value: number, range: CheckRange): string {
  return range === '1h' || range === '6h' || range === '24h' ? timeFormatter.format(value) : dayFormatter.format(value)
}

export interface MaintenanceWindow {
  start: number
  end: number
  reason?: string
  // For a pause of TrackerBit: why it stopped checking.
  kind?: 'network' | 'stopped'
}

// The pauses of a check history, as windows to draw.
export function pauseWindows(history: CheckHistory | null): MaintenanceWindow[] {
  return (history?.pauses ?? []).map((p) => ({ start: new Date(p.starts_at).getTime(), end: new Date(p.ends_at).getTime(), reason: p.detail, kind: p.reason }))
}

export function windowAt(windows: MaintenanceWindow[] | undefined, start: number, end: number): MaintenanceWindow | null {
  return windows?.find((w) => w.start < end && w.end > start) ?? null
}

// The time ranges covered by checks in a maintenance window (older checks,
// from before maintenance stopped the checks).
export function maintenanceRanges(checks: Check[], gapMs: number): [number, number][] {
  const ranges: [number, number][] = []
  let current: [number, number] | null = null
  for (const c of checks) {
    const t = new Date(c.checked_at).getTime()
    if (c.status !== 'maintenance') {
      if (current) ranges.push(current)
      current = null
      continue
    }
    if (current && t - current[1] <= gapMs) current[1] = t
    else {
      if (current) ranges.push(current)
      current = [t, t]
    }
  }
  if (current) ranges.push(current)
  return ranges
}

export function medianResponse(checks: Check[]): number | null {
  const sorted = respondedChecks(checks)
    .map((c) => c.response_time)
    .sort((a, b) => a - b)
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : null
}

export const PEAK_RULE = 'Pico: resposta acima do limite do monitor (1.500 ms por padrão), ou pelo menos 2× a mediana do período e 100 ms acima dela. Picos seguidos contam como um só.'

// The chart always covers the whole period chosen, so changing it changes the
// chart, except when the API cut the list short: then it starts at the data.
export function historyStart(history: { from: string; truncated: boolean; checks: Check[] } | null): number {
  if (!history) return Date.now()
  if (history.truncated && history.checks.length) return new Date(history.checks[0].checked_at).getTime()
  return new Date(history.from).getTime()
}

// When the first check is well after the start of the period (monitors added
// recently), its time, to say why the start of the chart is empty.
const LATE_START_SHARE = 0.05

export function lateDataStart(history: { from: string; to: string; truncated: boolean; checks: Check[] } | null): number | null {
  if (!history || history.truncated || !history.checks.length) return null
  const first = new Date(history.checks[0].checked_at).getTime()
  const from = new Date(history.from).getTime()
  const to = new Date(history.to).getTime()
  return first - from > (to - from) * LATE_START_SHARE ? first : null
}

const MIN_TICKS = 4

// The tick spacing for the span actually drawn: the widest one of the
// period's or narrower that still gives a few ticks.
export function tickRangeFor(span: number, range: CheckRange): CheckRange {
  const narrower = (Object.keys(RANGE_TICK_STEP) as CheckRange[])
    .filter((r) => RANGE_TICK_STEP[r] <= RANGE_TICK_STEP[range])
    .sort((a, b) => RANGE_TICK_STEP[b] - RANGE_TICK_STEP[a])
  return narrower.find((r) => span / RANGE_TICK_STEP[r] >= MIN_TICKS) ?? narrower[narrower.length - 1] ?? range
}
