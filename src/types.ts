export type MonitorType = 'http' | 'api' | 'dns' | 'ping' | 'port'

export type ResponseMetric = 'server' | 'first_visit' | 'latency'

export interface Measures {
  server: number
  first_visit: number
  latency: number
}

export type MonitorStatus = 'online' | 'offline' | 'degraded' | 'unknown' | 'maintenance'

export interface Maintenance {
  id: string
  monitor_ids: string[]
  reason?: string
  starts_at: string
  ends_at: string | null
  ended_early?: boolean
  created_at: string
  state: 'scheduled' | 'active' | 'finished' | 'canceled'
}

export interface CreateMaintenanceInput {
  monitor_ids: string[]
  reason?: string
  starts_at?: string
  ends_at?: string
  duration_minutes?: number
}

export interface Monitor {
  id: string
  name: string
  url: string
  type: MonitorType
  status: MonitorStatus
  response_time: number
  has_ssl?: boolean
  status_code?: number
  last_error?: string
  last_checked: string | null
  created_at: string
  color?: string
  position?: number
  slow_after_ms?: number
  normal_ms?: number
  auto_slow_after_ms?: number
  learning_ends_at?: string
  learned_slow_after_ms?: number
  redirects_to?: string
  metric?: ResponseMetric
  detected_provider?: string
  dns_provider?: string
  measures?: Measures
  measured_status?: MonitorStatus
  maintenance?: Maintenance
  next_maintenance?: Maintenance
}

export type MonitorTypeInput = MonitorType | 'auto'

export interface CreateMonitorInput {
  name: string
  url: string
  type: MonitorTypeInput
  color?: string
  slow_after_ms?: number
  metric?: ResponseMetric
}

export type UpdateMonitorInput = Partial<CreateMonitorInput>

export type CheckRange = '1h' | '6h' | '24h' | '7d' | '30d' | '2m' | '3m' | '4m' | '5m' | '6m'

export interface Check {
  id: string
  monitor_id: string
  status: MonitorStatus
  measured_status?: MonitorStatus
  response_time: number
  status_code?: number
  error?: string
  timings?: CheckTimings
  measures?: Measures
  retried?: boolean
  checked_at: string
}

export interface CheckTimings {
  dns: number
  connect: number
  tls: number
  server: number
}

export interface CheckHistory {
  range: CheckRange | 'custom'
  from: string
  to: string
  truncated: boolean
  checks: Check[]
  pauses?: Pause[]
}

// A period TrackerBit itself did not check: its network failed or it was
// not running.
export interface Pause {
  id: string
  reason: 'network' | 'stopped'
  detail?: string
  starts_at: string
  ends_at: string
  rounds?: number
}

export interface ApiIncident {
  id: string
  monitor_id: string
  status: 'offline' | 'degraded'
  started_at: string
  ended_at: string | null
  last_checked_at: string
  recovering_since?: string | null
  checks: number
  error?: string
  last_error?: string
  min_response_time: number
  max_response_time: number
  total_response_time: number
}

export type IncidentState = 'open' | 'resolved'

export interface IncidentList {
  range: CheckRange | 'custom'
  from: string
  to: string
  truncated: boolean
  summary?: IncidentSummary
  incidents: ApiIncident[]
}

// Counts every incident of the period, whatever the page limit.
export interface IncidentSummary {
  outages: { open: number; resolved: number }
  // An instability is an alert, not something resolved: it is told by whether
  // it is going on, how often it started and how long it lasted.
  instability: { active: number; stabilizing: number; alerts: number; unstable_ms: number }
}
