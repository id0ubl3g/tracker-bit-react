import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { formatDateTime } from '../lib/format'
import type { CreateMaintenanceInput, Maintenance, Monitor } from '../types'

interface Props {
  monitor: Monitor
  monitors: Monitor[]
  onClose: () => void
  onChanged: () => void
}

type Length = '30' | '60' | '120' | '240' | 'open' | 'custom'

const LENGTHS: { value: Length; label: string }[] = [
  { value: '30', label: '30 min' },
  { value: '60', label: '1 h' },
  { value: '120', label: '2 h' },
  { value: '240', label: '4 h' },
  { value: 'open', label: 'Até eu encerrar' },
  { value: 'custom', label: 'Até…' },
]

// A datetime-local value, in the browser's time zone, for a moment from now.
function localInput(offsetMs: number): string {
  const d = new Date(Date.now() + offsetMs)
  d.setSeconds(0, 0)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function describeWindow(m: Maintenance): string {
  const end = m.ends_at ? formatDateTime(m.ends_at) : 'até ser encerrada'
  if (m.state === 'scheduled') return `De ${formatDateTime(m.starts_at)} a ${end}`
  return m.ends_at ? `Desde ${formatDateTime(m.starts_at)}, até ${end}` : `Desde ${formatDateTime(m.starts_at)}, até ser encerrada`
}

export default function MaintenanceModal({ monitor, monitors, onClose, onChanged }: Props) {
  const [windows, setWindows] = useState<Maintenance[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set([monitor.id]))
  const [scheduled, setScheduled] = useState(false)
  const [startsAt, setStartsAt] = useState(localInput(60 * 60_000))
  const [length, setLength] = useState<Length>('60')
  const [endsAt, setEndsAt] = useState(localInput(2 * 60 * 60_000))
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [endingId, setEndingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  const loadWindows = useCallback(async () => {
    try {
      const list = await api.listMaintenances({ monitorId: monitor.id })
      setWindows(list.maintenances.filter((m) => m.state !== 'finished').sort((a, b) => a.starts_at.localeCompare(b.starts_at)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar as manutenções.')
    }
  }, [monitor.id])

  useEffect(() => {
    void loadWindows()
  }, [loadWindows])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !submitting && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    setFieldErrors({})
    const input: CreateMaintenanceInput = { monitor_ids: monitors.filter((m) => selected.has(m.id)).map((m) => m.id), reason }
    if (scheduled) input.starts_at = new Date(startsAt).toISOString()
    if (length === 'custom') input.ends_at = new Date(endsAt).toISOString()
    else if (length !== 'open') input.duration_minutes = Number(length)
    try {
      await api.createMaintenance(input)
      onChanged()
      onClose()
    } catch (err) {
      if (err instanceof ApiError && err.details) setFieldErrors(err.details)
      setError(err instanceof Error ? err.message : 'Erro ao criar a manutenção.')
      setSubmitting(false)
    }
  }

  async function endWindow(m: Maintenance) {
    setEndingId(m.id)
    setError(null)
    try {
      await api.endMaintenance(m.id)
      await loadWindows()
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao encerrar a manutenção.')
    } finally {
      setEndingId(null)
    }
  }

  const names = new Map(monitors.map((m) => [m.id, m.name]))

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !submitting && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="maintenance-title">
        <header className="modal-header">
          <h2 id="maintenance-title">Manutenção · {monitor.name}</h2>
          <button className="icon-btn" onClick={onClose} disabled={submitting} aria-label="Fechar">
            <X size={18} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="form" noValidate>
          {windows.length > 0 && (
            <div className="maintenance-list">
              <p className="form-section-title">Manutenções deste monitor</p>
              {windows.map((m) => (
                <div key={m.id} className={`maintenance-item ${m.state}`}>
                  <div>
                    <strong>{m.state === 'active' ? 'Em andamento' : 'Agendada'}</strong>
                    {m.reason && <> · {m.reason}</>}
                    <div className="when">{describeWindow(m)}</div>
                    {m.monitor_ids.length > 1 && (
                      <div className="when">Junto com {m.monitor_ids.filter((id) => id !== monitor.id).map((id) => names.get(id) ?? 'monitor excluído').join(', ')}</div>
                    )}
                  </div>
                  <button type="button" className="btn small ghost" onClick={() => void endWindow(m)} disabled={endingId === m.id}>
                    {endingId === m.id ? 'Encerrando…' : m.state === 'active' ? 'Encerrar agora' : 'Cancelar'}
                  </button>
                </div>
              ))}
            </div>
          )}

          <p className="form-section-title">Nova janela</p>
          <small className="muted">
            Durante a janela o monitor não é verificado: nada abre incidente nem instabilidade e o período não conta no uptime. Ao iniciar, fecha o que estava aberto; se o problema continuar quando a janela acabar, o incidente abre normalmente.
          </small>

          <fieldset className="field color-field">
            <legend>Monitores</legend>
            <div className="monitor-picks">
              {monitors.map((m) => (
                <label key={m.id}>
                  <input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle(m.id)} />
                  {m.name}
                  {m.maintenance ? (
                    <span className="maintenance-note">em manutenção</span>
                  ) : m.next_maintenance ? (
                    <span className="maintenance-note scheduled">agendada {formatDateTime(m.next_maintenance.starts_at)}</span>
                  ) : null}
                </label>
              ))}
            </div>
            {fieldErrors.monitor_ids && <small className="field-error">{fieldErrors.monitor_ids}</small>}
          </fieldset>

          <fieldset className="field color-field">
            <legend>Início</legend>
            <div className="choice-row">
              <button type="button" className={`btn small ghost${!scheduled ? ' selected' : ''}`} onClick={() => setScheduled(false)} aria-pressed={!scheduled}>
                Agora
              </button>
              <button type="button" className={`btn small ghost${scheduled ? ' selected' : ''}`} onClick={() => setScheduled(true)} aria-pressed={scheduled}>
                Agendar
              </button>
            </div>
            {scheduled && <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} aria-label="Início da manutenção" />}
            {fieldErrors.starts_at && <small className="field-error">{fieldErrors.starts_at}</small>}
          </fieldset>

          <fieldset className="field color-field">
            <legend>Duração</legend>
            <div className="choice-row">
              {LENGTHS.map((l) => (
                <button key={l.value} type="button" className={`btn small ghost${length === l.value ? ' selected' : ''}`} onClick={() => setLength(l.value)} aria-pressed={length === l.value}>
                  {l.label}
                </button>
              ))}
            </div>
            {length === 'custom' && <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} aria-label="Fim da manutenção" />}
            {length === 'open' && <small className="muted">Fica ativa até você encerrar aqui. Lembre de encerrar ao terminar.</small>}
            {(fieldErrors.ends_at || fieldErrors.duration_minutes) && <small className="field-error">{fieldErrors.ends_at ?? fieldErrors.duration_minutes}</small>}
          </fieldset>

          <label className="field">
            <span>Motivo (opcional)</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: migração de servidor" maxLength={200} />
            {fieldErrors.reason && <small className="field-error">{fieldErrors.reason}</small>}
          </label>

          {error && !Object.keys(fieldErrors).length && <div className="alert error">{error}</div>}

          <footer className="modal-footer">
            <button type="button" className="btn ghost" onClick={onClose} disabled={submitting}>
              Fechar
            </button>
            <button type="submit" className="btn primary" disabled={submitting || selected.size === 0}>
              {submitting ? 'Salvando…' : scheduled ? 'Agendar manutenção' : 'Iniciar manutenção'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}
