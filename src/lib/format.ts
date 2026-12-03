import type { Maintenance, Measures, Monitor, MonitorStatus, MonitorType, ResponseMetric } from '../types'
import type { MaintenanceWindow } from './metrics'

export const STATUS_LABELS: Record<MonitorStatus, string> = {
  online: 'Online',
  offline: 'Offline',
  degraded: 'Instável',
  unknown: 'Desconhecido',
  maintenance: 'Em manutenção',
}

export const TYPE_LABELS: Record<MonitorType, string> = {
  http: 'Site',
  api: 'API',
  dns: 'DNS',
  ping: 'Ping',
  port: 'Porta',
}

export const METRIC_LABELS: Record<ResponseMetric, string> = {
  server: 'Servidor',
  first_visit: 'Primeira visita',
  latency: 'Latência de rede',
}

export const METRIC_HINTS: Record<ResponseMetric, string> = {
  server: 'Do pedido enviado ao primeiro byte da resposta: o que o visitante sente navegando no site.',
  first_visit: 'A requisição inteira do zero: DNS, conexão, TLS e servidor, como para quem chega pela primeira vez.',
  latency: 'O tempo para abrir a conexão TCP: a latência da rede, como um ping.',
}

export const isWebType = (type: MonitorType | 'auto') => type === 'http' || type === 'api' || type === 'auto'

export function monitorMetric(monitor: Pick<Monitor, 'type' | 'metric'>): ResponseMetric {
  if (monitor.type === 'ping' || monitor.type === 'port') return 'latency'
  return monitor.metric ?? 'server'
}

// Measures offered on screen. first_visit is still stored by the API, but
// mixes DNS, TLS and server in a number that confuses more than it helps.
export const SHOWN_METRICS = ['server', 'latency'] as const

// The measures that are not the main number, for a line under it.
export function otherMeasures(measures: Measures, main: ResponseMetric): string {
  return SHOWN_METRICS
    .filter((key) => key !== main)
    .map((key) => `${METRIC_LABELS[key]} ${formatMs(measures[key])}`)
    .join(' · ')
}

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export function formatDateTime(value: string | null): string {
  return value ? dateFormatter.format(new Date(value)) : '—'
}

const timeFormatter = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const dayMonthFormatter = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })

// A compact moment: only the time today, the day and month otherwise.
export function formatCompact(value: string): string {
  const date = new Date(value)
  const time = timeFormatter.format(date)
  return date.toDateString() === new Date().toDateString() ? `Hoje, ${time}` : `${dayMonthFormatter.format(date)}, ${time}`
}

// Hover text of a maintenance window: why and until when.
export function maintenanceTooltip(window: Maintenance): string {
  const scheduled = window.state === 'scheduled'
  const lines = [`${scheduled ? 'Manutenção agendada' : 'Em manutenção'}: ${window.reason || 'sem motivo informado'}`]
  const end = window.ends_at ? formatDateTime(window.ends_at) : 'ser encerrada'
  lines.push(scheduled ? `De ${formatDateTime(window.starts_at)} até ${end}` : `Desde ${formatDateTime(window.starts_at)}, até ${end}`)
  return lines.join('\n')
}

export function formatResponseTime(ms: number, lastChecked: string | null): string {
  if (!lastChecked) return '—'
  return formatMs(ms)
}

export function describeTimings(t: { dns: number; connect: number; tls: number; server: number }): string {
  return `DNS ${formatMs(t.dns)} · Conexão ${formatMs(t.connect)} · TLS ${formatMs(t.tls)} · Servidor ${formatMs(t.server)}`
}

export function formatMs(ms: number): string {
  return `${Math.round(ms).toLocaleString('pt-BR')} ms`
}

const relativeFormatter = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })

export function formatRelative(value: string | null, now = Date.now()): string {
  if (!value) return 'Nunca'
  const seconds = Math.round((new Date(value).getTime() - now) / 1000)
  const abs = Math.abs(seconds)
  if (abs < 45) return 'agora'
  if (abs < 3600) return relativeFormatter.format(Math.round(seconds / 60), 'minute')
  if (abs < 86400) return relativeFormatter.format(Math.round(seconds / 3600), 'hour')
  return relativeFormatter.format(Math.round(seconds / 86400), 'day')
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const restMinutes = minutes % 60
  if (hours < 24) return restMinutes ? `${hours} h ${restMinutes} min` : `${hours} h`
  const days = Math.floor(hours / 24)
  const restHours = hours % 24
  return restHours ? `${days} d ${restHours} h` : `${days} d`
}

const shortFormatter = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function formatShort(value: number | string): string {
  return shortFormatter.format(new Date(value))
}

// What a pause of TrackerBit was: its network failed or it was not running.
export function pauseLabel(pause: MaintenanceWindow): string {
  return pause.kind === 'stopped' ? 'TrackerBit desligado' : 'Rede do TrackerBit com problema'
}

export function formatPausePeriod(pause: MaintenanceWindow): string {
  const sameDay = new Date(pause.start).toDateString() === new Date(pause.end).toDateString()
  return sameDay ? `${formatShort(pause.start)}–${timeFormatter.format(pause.end)}` : `${formatShort(pause.start)} → ${formatShort(pause.end)}`
}

// The provider shown for a monitor: the one written by the user, else the
// detected one.
export function monitorProvider(monitor: Monitor): string | null {
  return monitor.provider || monitor.detected_provider || null
}
