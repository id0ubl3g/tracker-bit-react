import type { CheckRange } from '../types'

export type Period = { kind: 'range'; range: CheckRange } | { kind: 'day'; day: string }

export const PERIOD_RANGES: CheckRange[] = ['1h', '6h', '24h', '7d', '30d', '2m', '3m', '4m', '5m', '6m']
export const DEFAULT_PERIOD: Period = { kind: 'range', range: '24h' }

const CHECK_RETENTION_DAYS = 180
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function toDayISO(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function todayISO(): string {
  return toDayISO(new Date())
}

export function oldestDayISO(): string {
  const date = new Date()
  date.setDate(date.getDate() - CHECK_RETENTION_DAYS)
  return toDayISO(date)
}

export function periodKey(period: Period): string {
  return period.kind === 'range' ? period.range : `day:${period.day}`
}

export function parsePeriodKey(key: string): Period {
  if (key.startsWith('day:') && DAY_PATTERN.test(key.slice(4))) return { kind: 'day', day: key.slice(4) }
  return { kind: 'range', range: key as CheckRange }
}

export function dayBounds(day: string): { from: Date; to: Date } {
  const [year, month, date] = day.split('-').map(Number)
  const from = new Date(year, month - 1, date)
  const to = new Date(year, month - 1, date + 1)
  const now = new Date()
  return { from, to: to > now ? now : to }
}

export function isLive(period: Period): boolean {
  return period.kind === 'range' || period.day === todayISO()
}

export function tickRange(period: Period): CheckRange {
  return period.kind === 'range' ? period.range : '24h'
}

export function formatDay(day: string): string {
  const [year, month, date] = day.split('-')
  return day === todayISO() ? 'Hoje' : `${date}/${month}${year === String(new Date().getFullYear()) ? '' : `/${year.slice(2)}`}`
}
