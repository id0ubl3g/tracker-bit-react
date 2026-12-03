import { useCallback, useState } from 'react'
import { api } from '../lib/api'
import { DataCache } from '../lib/cache'
import { isLive, parsePeriodKey, periodKey, type Period } from '../lib/period'
import type { IncidentList, IncidentState } from '../types'
import { usePolling } from './usePolling'

const cache = new DataCache<IncidentList>()

export function useIncidents(period: Period, state?: IncidentState) {
  const key = periodKey(period)
  const requestKey = `${key}|${state ?? ''}`
  const [list, setList] = useState<IncidentList | null>(() => cache.get(requestKey) ?? null)
  const [loadedKey, setLoadedKey] = useState<string | null>(() => (cache.get(requestKey) ? requestKey : null))
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const cachedList = cache.get(requestKey)
    if (cachedList) {
      setList(cachedList)
      setLoadedKey(requestKey)
    }
    try {
      const fresh = await api.listIncidents(parsePeriodKey(key), state)
      cache.set(requestKey, fresh)
      setList(fresh)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar os incidentes.')
    } finally {
      setLoadedKey(requestKey)
    }
  }, [key, state, requestKey])

  usePolling(reload, isLive(parsePeriodKey(key)))

  return { list, loading: loadedKey !== requestKey, error, reload }
}
