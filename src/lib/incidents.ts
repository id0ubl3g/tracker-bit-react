import { formatDuration, formatMs, formatShort, STATUS_LABELS } from './format'
import { SLOW_RESPONSE_MS } from './metrics'
import type { ApiIncident, Check } from '../types'

export interface Incident {
  id: string
  status: 'offline' | 'degraded'
  start: number
  end: number | null
  recoveringSince: number | null
  checks: number
  error: string | null
  minMs: number
  maxMs: number
  totalMs: number
}

// Same rule as the API (models.InstabilityRecoveryWindow): an instability
// episode is resolved only after one hour without slow checks, and ends when it
// recovered. A fall resolves on the first check that is not offline.
export const INSTABILITY_RECOVERY_MS = 60 * 60_000

export function incidents(checks: Check[]): Incident[] {
  const result: Incident[] = []
  let current: Incident | null = null
  for (const c of checks) {
    const t = new Date(c.checked_at).getTime()
    // Same as the API: a maintenance window closes what was open.
    if (c.status === 'maintenance') {
      if (current) {
        current.end = current.recoveringSince ?? t
        current.recoveringSince = null
        result.push(current)
        current = null
      }
      continue
    }
    const bad = c.status === 'offline' || c.status === 'degraded' ? c.status : null
    if (current && !bad && current.status === 'degraded') {
      if (current.recoveringSince === null) current.recoveringSince = t
      if (t - current.recoveringSince < INSTABILITY_RECOVERY_MS) continue
    }
    if (current && current.status !== bad) {
      current.end = current.recoveringSince ?? t
      current.recoveringSince = null
      result.push(current)
      current = null
    }
    if (!bad) continue
    if (!current) current = { id: c.id, status: bad, start: t, end: null, recoveringSince: null, checks: 0, error: null, minMs: Infinity, maxMs: 0, totalMs: 0 }
    current.recoveringSince = null
    current.checks += 1
    current.minMs = Math.min(current.minMs, c.response_time)
    current.maxMs = Math.max(current.maxMs, c.response_time)
    current.totalMs += c.response_time
    if (c.error && !current.error) current.error = c.error
  }
  if (current) result.push(current)
  return result
}

export function incidentEnd(incident: Incident, now = Date.now()): number {
  return incident.end ?? incident.recoveringSince ?? now
}

export function incidentDuration(incident: Incident, now = Date.now()): number {
  return incidentEnd(incident, now) - incident.start
}

export function describeIncident(incident: Incident): string {
  const until = incident.end !== null ? formatShort(incident.end) : incident.recoveringSince !== null ? `${formatShort(incident.recoveringSince)} (estabilizando)` : 'agora (em andamento)'
  return `${STATUS_LABELS[incident.status]} de ${formatShort(incident.start)} até ${until} · ${formatDuration(incidentDuration(incident))}`
}

export function incidentAt(list: Incident[], time: number, tolerance: number): Incident | null {
  return list.find((inc) => inc.start - tolerance <= time && (inc.end ?? inc.recoveringSince ?? Infinity) + tolerance >= time) ?? null
}

export function responseRange(values: number[]): string | null {
  if (!values.length) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  if (values.length === 1 || min === max) return `Resposta de ${formatMs(min)}`
  return `Respostas de ${formatMs(min)} a ${formatMs(max)}`
}

export function incidentDetail(incident: Incident, slowMs = SLOW_RESPONSE_MS): string | null {
  if (incident.status === 'offline') return incident.error
  if (incident.checks === 1) return `Resposta de ${formatMs(incident.maxMs)} (limite: ${formatMs(slowMs)})`
  return `Respostas de ${formatMs(incident.minMs)} a ${formatMs(incident.maxMs)} (limite: ${formatMs(slowMs)})`
}

export function fromApi(incident: ApiIncident): Incident {
  return {
    id: incident.id,
    status: incident.status,
    start: new Date(incident.started_at).getTime(),
    end: incident.ended_at ? new Date(incident.ended_at).getTime() : null,
    recoveringSince: !incident.ended_at && incident.recovering_since ? new Date(incident.recovering_since).getTime() : null,
    checks: incident.checks,
    error: incident.last_error || incident.error || null,
    minMs: incident.min_response_time,
    maxMs: incident.max_response_time,
    totalMs: incident.total_response_time,
  }
}

export function overlapDuration(incident: Incident, from: number, to: number, now = Date.now()): number {
  const start = Math.max(incident.start, from)
  const end = Math.min(incidentEnd(incident, now), to)
  return Math.max(0, end - start)
}
