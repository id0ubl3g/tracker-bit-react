import { useCallback, useState } from 'react'
import { api } from '../lib/api'
import { DataCache } from '../lib/cache'
import { isLive, parsePeriodKey, periodKey, type Period } from '../lib/period'
import type { CheckHistory } from '../types'
import { usePolling } from './usePolling'

const cache = new DataCache<CheckHistory>()

export function useChecks(period: Period, monitorId?: string) {
  const key = periodKey(period)
  const requestKey = `${key}|${monitorId ?? ''}`
  const [history, setHistory] = useState<CheckHistory | null>(() => cache.get(requestKey) ?? null)
  const [loadedKey, setLoadedKey] = useState<string | null>(() => (cache.get(requestKey) ? requestKey : null))
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const cachedHistory = cache.get(requestKey)
    if (cachedHistory) {
      setHistory(cachedHistory)
      setLoadedKey(requestKey)
    }
    try {
      const fresh = await api.listChecks(parsePeriodKey(key), monitorId)
      cache.set(requestKey, fresh)
      setHistory(fresh)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar o histórico.')
    } finally {
      setLoadedKey(requestKey)
    }
  }, [key, monitorId, requestKey])

  usePolling(reload, isLive(parsePeriodKey(key)))

  return { history, loading: loadedKey !== requestKey, error, reload }
}
