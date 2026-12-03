import { useCallback, useState } from 'react'
import { api } from '../lib/api'
import type { Monitor } from '../types'
import { usePolling } from './usePolling'

let cached: Monitor[] | null = null
let markReady: () => void = () => {}

export const monitorsReady = new Promise<void>((resolve) => {
  markReady = resolve
})

export function useMonitors() {
  const [monitors, setMonitors] = useState<Monitor[]>(cached ?? [])
  const [loading, setLoading] = useState(cached === null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const list = await api.listMonitors()
      cached = list
      setMonitors(list)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar monitores.')
    } finally {
      markReady()
      setLoading(false)
    }
  }, [])

  usePolling(reload)

  // Saves a new order right away on screen and then on the API; if the API
  // refuses, the previous order comes back.
  const reorder = useCallback(
    async (ids: string[]) => {
      const previous = cached ?? monitors
      const byId = new Map(previous.map((m) => [m.id, m]))
      const next = ids.map((id) => byId.get(id)).filter((m): m is Monitor => Boolean(m))
      cached = next
      setMonitors(next)
      try {
        const saved = await api.reorderMonitors(ids)
        cached = saved
        setMonitors(saved)
        setError(null)
      } catch (err) {
        cached = previous
        setMonitors(previous)
        setError(err instanceof Error ? `Não foi possível salvar a ordem: ${err.message}` : 'Não foi possível salvar a ordem.')
        void reload()
      }
    },
    [monitors, reload],
  )

  return { monitors, loading, error, reload, reorder }
}
