import { dayBounds, type Period } from './period'
import type { CheckHistory, CreateMaintenanceInput, CreateMonitorInput, IncidentList, IncidentState, Maintenance, Monitor, UpdateMonitorInput } from '../types'

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8080').replace(/\/+$/, '')

export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly details?: Record<string, string>

  constructor(message: string, status: number, code?: string, details?: Record<string, string>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

interface ErrorPayload {
  error?: { code?: string; message?: string; details?: Record<string, string> }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...init?.headers },
    })
  } catch {
    throw new ApiError(`Não foi possível conectar à API em ${API_URL}. Verifique se o backend está em execução.`, 0)
  }

  const body: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    const error = (body as ErrorPayload | null)?.error
    throw new ApiError(error?.message ?? `Erro ${response.status} ao acessar a API.`, response.status, error?.code, error?.details)
  }

  return (body as { data: T }).data
}

export const api = {
  listMonitors: () => request<Monitor[]>('/api/monitors'),

  createMonitor: (input: CreateMonitorInput) =>
    request<Monitor>('/api/monitors', { method: 'POST', body: JSON.stringify(input) }),

  updateMonitor: (id: string, input: UpdateMonitorInput) =>
    request<Monitor>(`/api/monitors/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) }),

  reorderMonitors: (ids: string[]) =>
    request<Monitor[]>('/api/monitors/order', { method: 'PUT', body: JSON.stringify({ ids }) }),

  getMonitor: (id: string) => request<Monitor>(`/api/monitors/${encodeURIComponent(id)}`),

  listChecks: (period: Period, monitorId?: string) => {
    const params = periodParams(period)
    if (monitorId) params.set('monitor_id', monitorId)
    return request<CheckHistory>(`/api/checks?${params}`)
  },

  listIncidents: (period: Period, state?: IncidentState) => {
    const params = periodParams(period)
    if (state) params.set('state', state)
    return request<IncidentList>(`/api/incidents?${params}`)
  },

  listMaintenances: (params: { state?: 'scheduled' | 'active' | 'finished'; monitorId?: string } = {}) => {
    const query = new URLSearchParams()
    if (params.state) query.set('state', params.state)
    if (params.monitorId) query.set('monitor_id', params.monitorId)
    return request<{ maintenances: Maintenance[] }>(`/api/maintenances?${query}`)
  },

  createMaintenance: (input: CreateMaintenanceInput) =>
    request<Maintenance>('/api/maintenances', { method: 'POST', body: JSON.stringify(input) }),

  endMaintenance: (id: string) => request<Maintenance>(`/api/maintenances/${encodeURIComponent(id)}/end`, { method: 'POST' }),

  deleteMonitor: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/api/monitors/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

function periodParams(period: Period): URLSearchParams {
  const params = new URLSearchParams()
  if (period.kind === 'range') {
    params.set('range', period.range)
    return params
  }
  const { from, to } = dayBounds(period.day)
  params.set('from', from.toISOString())
  params.set('to', to.toISOString())
  return params
}
