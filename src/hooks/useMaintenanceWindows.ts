import { useCallback, useState } from 'react'
import { api } from '../lib/api'
import type { MaintenanceWindow } from '../lib/metrics'
import { usePolling } from './usePolling'

// The maintenance windows of every monitor, for the bands on the charts:
// nothing is checked during a window, so the checks cannot show it.
export function useMaintenanceWindows(): Map<string, MaintenanceWindow[]> {
  const [windows, setWindows] = useState<Map<string, MaintenanceWindow[]>>(new Map())

  const reload = useCallback(async () => {
    try {
      const { maintenances } = await api.listMaintenances()
      const now = Date.now()
      const byMonitor = new Map<string, MaintenanceWindow[]>()
      for (const m of maintenances) {
        if (m.state === 'scheduled') continue
        const window = { start: new Date(m.starts_at).getTime(), end: m.ends_at ? Math.min(new Date(m.ends_at).getTime(), now) : now, reason: m.reason }
        for (const id of m.monitor_ids) byMonitor.set(id, [...(byMonitor.get(id) ?? []), window])
      }
      setWindows(byMonitor)
    } catch {
      // The bands are a detail: without them the charts still work.
    }
  }, [])

  usePolling(reload)
  return windows
}
