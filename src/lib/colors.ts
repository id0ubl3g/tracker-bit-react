import type { Monitor } from '../types'

export const SERIES_COLORS = ['#338ced', '#00a888', '#9887ef', '#e24d8b']
export const OVERFLOW_SERIES_COLOR = '#a3a3a3'
export const COLOR_CHOICES = ['#338ced', '#00a888', '#9887ef', '#e24d8b', '#38bdf8', '#facc15', '#f5f5f5', '#a3a3a3']

export function seriesColors(monitors: Monitor[]): Map<string, string> {
  const byAge = [...monitors].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  const taken = new Set(byAge.map((m) => m.color).filter(Boolean))
  const free = SERIES_COLORS.filter((c) => !taken.has(c))
  const result = new Map<string, string>()
  let next = 0
  for (const m of byAge) {
    if (m.color) result.set(m.id, m.color)
    else result.set(m.id, free[next++] ?? OVERFLOW_SERIES_COLOR)
  }
  return result
}
