import { useEffect, useState, type FormEvent } from 'react'
import { Check, X } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { COLOR_CHOICES } from '../lib/colors'
import { SLOW_RESPONSE_MS } from '../lib/metrics'
import { formatDateTime } from '../lib/format'
import type { Monitor, MonitorTypeInput, UpdateMonitorInput } from '../types'

interface Props {
  monitor?: Monitor
  autoColor?: string
  onClose: () => void
  onSaved: (monitor: Monitor) => void
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i

const TYPE_OPTIONS: { value: MonitorTypeInput; label: string; placeholder: string }[] = [
  { value: 'auto', label: 'Detectar automaticamente', placeholder: 'exemplo.com ou api.exemplo.com/health' },
  { value: 'http', label: 'Site', placeholder: 'exemplo.com' },
  { value: 'api', label: 'API — endpoint', placeholder: 'api.exemplo.com/health' },
  { value: 'dns', label: 'DNS — domínio / subdomínio', placeholder: 'app.exemplo.com' },
  { value: 'ping', label: 'Ping — servidor ou IP', placeholder: 'servidor.exemplo.com ou 203.0.113.10' },
  { value: 'port', label: 'Porta — serviço TCP', placeholder: 'db.exemplo.com:5432' },
]

const URL_LABELS: Partial<Record<MonitorTypeInput, string>> = { dns: 'Domínio', ping: 'Host ou IP', port: 'Host e porta' }

export default function MonitorFormModal({ monitor, autoColor, onClose, onSaved }: Props) {
  const editing = Boolean(monitor)
  const [name, setName] = useState(monitor?.name ?? '')
  const [url, setUrl] = useState(monitor?.url ?? '')
  const [type, setType] = useState<MonitorTypeInput>(monitor?.type ?? 'auto')
  const [color, setColor] = useState(monitor?.color ?? '')
  const [slowAfter, setSlowAfter] = useState(monitor?.slow_after_ms ? String(monitor.slow_after_ms) : '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !submitting && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    setFieldErrors({})
    const slow_after_ms = slowAfter.trim() === '' ? 0 : Number(slowAfter)
    try {
      if (monitor) {
        const changes: UpdateMonitorInput = { name, color, slow_after_ms, metric: 'server' }
        if (url.trim() !== monitor.url) changes.url = url
        if (type !== monitor.type) changes.type = type
        onSaved(await api.updateMonitor(monitor.id, changes))
      } else {
        onSaved(await api.createMonitor({ name, url, type, color, slow_after_ms }))
      }
    } catch (err) {
      if (err instanceof ApiError && err.details) setFieldErrors(err.details)
      setError(err instanceof Error ? err.message : editing ? 'Erro ao salvar monitor.' : 'Erro ao cadastrar monitor.')
      setSubmitting(false)
    }
  }

  const placeholder = TYPE_OPTIONS.find((o) => o.value === type)?.placeholder
  const willRecheck = !monitor || url.trim() !== monitor.url || type !== monitor.type
  const preview = color || autoColor || COLOR_CHOICES[0]

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !submitting && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="monitor-form-title">
        <header className="modal-header">
          <h2 id="monitor-form-title">{editing ? 'Editar monitor' : 'Novo monitor'}</h2>
          <button className="icon-btn" onClick={onClose} disabled={submitting} aria-label="Fechar">
            <X size={18} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="form" noValidate>
          <label className="field">
            <span>Nome do monitor</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Site principal"
              maxLength={100}
              required
            />
            {fieldErrors.name && <small className="field-error">{fieldErrors.name}</small>}
          </label>

          <label className="field">
            <span>Tipo</span>
            <select value={type} onChange={(e) => setType(e.target.value as MonitorTypeInput)}>
              {TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {fieldErrors.type && <small className="field-error">{fieldErrors.type}</small>}
          </label>

          <label className="field">
            <span>{URL_LABELS[type] ?? 'Site ou URL'}</span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={placeholder}
              inputMode="url"
              required
            />
            {fieldErrors.url && <small className="field-error">{fieldErrors.url}</small>}
          </label>

          {type !== 'dns' && (
            <label className="field">
              <span>Instável acima de (ms)</span>
              <input
                type="number"
                inputMode="numeric"
                min={100}
                max={9999}
                step={100}
                value={slowAfter}
                onChange={(e) => setSlowAfter(e.target.value)}
                placeholder={monitor?.auto_slow_after_ms ? `${monitor.auto_slow_after_ms} (${monitor.learning_ends_at ? 'aprendendo' : 'automático'})` : `${SLOW_RESPONSE_MS} (padrão)`}
              />
              <small className="muted">
                O monitor fica instável quando 3 das últimas 5 verificações passam deste tempo; um pico isolado aparece só no gráfico. Vazio: o TrackerBit calcula pelo histórico de 7 dias, 3× o tempo normal e pelo menos 300 ms acima dele, até {SLOW_RESPONSE_MS.toLocaleString('pt-BR')} ms.
                {monitor?.normal_ms ? ` O normal deste monitor é ${monitor.normal_ms.toLocaleString('pt-BR')} ms.` : ' Até ter 60 verificações, vale o padrão.'}
                {monitor?.learning_ends_at ? ` Aprendendo até ${formatDateTime(monitor.learning_ends_at)}: o limite desce aos poucos até o calculado.` : ''}
              </small>
              {fieldErrors.slow_after_ms && <small className="field-error">{fieldErrors.slow_after_ms}</small>}
            </label>
          )}

          <fieldset className="field color-field">
            <legend>Cor no gráfico</legend>
            <div className="color-options">
              <button
                type="button"
                className={`color-auto${color === '' ? ' selected' : ''}`}
                onClick={() => setColor('')}
                aria-pressed={color === ''}
                title="A cor é escolhida automaticamente"
              >
                <i style={{ background: autoColor ?? COLOR_CHOICES[0] }} /> Automática
              </button>
              {COLOR_CHOICES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`color-swatch${color === c ? ' selected' : ''}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                  aria-pressed={color === c}
                  aria-label={`Cor ${c}`}
                  title={c}
                >
                  {color === c && <Check size={12} />}
                </button>
              ))}
              <label className={`color-custom${color && !COLOR_CHOICES.includes(color) ? ' selected' : ''}`} title="Escolher outra cor">
                <input type="color" value={HEX_COLOR.test(preview) ? preview : '#338ced'} onChange={(e) => setColor(e.target.value.toLowerCase())} aria-label="Outra cor" />
                <span>Outra</span>
              </label>
            </div>
            <small className="muted">Evite verde, vermelho e laranja: no TrackerBit essas cores indicam online, offline e instável.</small>
            {fieldErrors.color && <small className="field-error">{fieldErrors.color}</small>}
          </fieldset>

          {error && !Object.keys(fieldErrors).length && <div className="alert error">{error}</div>}

          <footer className="modal-footer">
            <button type="button" className="btn ghost" onClick={onClose} disabled={submitting}>
              Cancelar
            </button>
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? (willRecheck ? 'Verificando…' : 'Salvando…') : editing ? (willRecheck ? 'Salvar e verificar' : 'Salvar') : 'Cadastrar e verificar'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  )
}
