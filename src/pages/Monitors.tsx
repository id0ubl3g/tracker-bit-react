import { useState } from 'react'
import { ChevronDown, ChevronUp, CornerDownRight, GripVertical, History, Pencil, Plus, Trash2, Wrench } from 'lucide-react'
import MaintenanceModal from '../components/MaintenanceModal'
import MonitorFormModal from '../components/MonitorFormModal'
import MonitorHistoryModal from '../components/MonitorHistoryModal'
import PageLoader from '../components/PageLoader'
import ProtocolTag from '../components/ProtocolTag'
import SeriesMark from '../components/SeriesMark'
import StatusBadge from '../components/StatusBadge'
import { useHistoryModal } from '../hooks/useHistoryModal'
import { useMonitors } from '../hooks/useMonitors'
import { useSortableRows } from '../hooks/useSortableRows'
import { seriesColors } from '../lib/colors'
import { api } from '../lib/api'
import { formatCompact, formatDateTime, formatResponseTime, formatShort, maintenanceTooltip, METRIC_LABELS, monitorMetric, monitorProvider, otherMeasures, TYPE_LABELS } from '../lib/format'
import { moveId } from '../lib/order'
import type { Monitor } from '../types'

export default function Monitors() {
  const { monitors, loading, error, reload, reorder } = useMonitors()
  const ids = monitors.map((m) => m.id)
  const sortable = useSortableRows(ids, (next) => void reorder(next))

  function moveBy(m: Monitor, delta: -1 | 1) {
    const index = ids.indexOf(m.id)
    if (index + delta < 0 || index + delta >= ids.length) return
    void reorder(moveId(ids, m.id, index + delta))
  }

  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Monitor | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [adoptingId, setAdoptingId] = useState<string | null>(null)
  const [maintenanceFor, setMaintenanceFor] = useState<Monitor | null>(null)

  async function adoptFinalUrl(monitor: Monitor) {
    if (!monitor.redirects_to) return
    setAdoptingId(monitor.id)
    setActionError(null)
    try {
      await api.updateMonitor(monitor.id, { url: monitor.redirects_to })
      await reload()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao atualizar a URL.')
    } finally {
      setAdoptingId(null)
    }
  }
  const history = useHistoryModal()
  const historyMonitor = monitors.find((m) => m.id === history.historyId)
  const colors = seriesColors(monitors)

  async function handleSaved() {
    setShowForm(false)
    setEditing(null)
    await reload()
  }

  async function handleDelete(monitor: Monitor) {
    if (confirmingId !== monitor.id) {
      setConfirmingId(monitor.id)
      return
    }
    setDeletingId(monitor.id)
    setActionError(null)
    try {
      await api.deleteMonitor(monitor.id)
      await reload()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erro ao excluir monitor.')
    } finally {
      setDeletingId(null)
      setConfirmingId(null)
    }
  }

  if (loading && !error) return <PageLoader />

  return (
    <div className="monitors-page">
      <header className="page-header page-actions">
        <h1 className="sr-only">Monitores</h1>
        <div className="actions">
          <button className="btn primary" onClick={() => setShowForm(true)}>
            <Plus size={16} /> Novo monitor
          </button>
        </div>
      </header>

      {(error || actionError) && <div className="alert error">{actionError ?? error}</div>}

      <section className="panel table-panel">
        {loading && monitors.length === 0 ? (
          <p className="muted pad">Carregando monitores…</p>
        ) : monitors.length === 0 && !error ? (
          <div className="empty">
            <p>Nenhum monitor cadastrado ainda.</p>
            <button className="btn primary" onClick={() => setShowForm(true)}>
              <Plus size={16} /> Cadastrar primeiro monitor
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="monitors-table">
              <thead>
                <tr>
                  <th className="order-col"><span className="sr-only">Ordem</span></th>
                  <th>Nome</th>
                  <th>URL</th>
                  <th className="type-col">Tipo</th>
                  <th>Status</th>
                  <th>Resposta</th>
                  <th className="checked-col">Verificado</th>
                  <th className="right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {monitors.map((m, index) => (
                  <tr key={m.id} ref={sortable.rowRef(m.id)}>
                    <td className="order-col">
                      <span className="order-cell">
                        <button
                          type="button"
                          className="drag-handle"
                          {...sortable.handleProps(m.id)}
                          aria-label={`Mover ${m.name} (arraste, ou use as setas ↑ ↓)`}
                          title="Arraste para mudar a ordem (ou use ↑ ↓ com o teclado)"
                        >
                          <GripVertical size={14} />
                        </button>
                        <span className="order-arrows vertical">
                          <button type="button" className="icon-btn tiny" onClick={() => moveBy(m, -1)} disabled={index === 0} aria-label={`Mover ${m.name} para cima`} title="Mover para cima">
                            <ChevronUp size={12} />
                          </button>
                          <button type="button" className="icon-btn tiny" onClick={() => moveBy(m, 1)} disabled={index === monitors.length - 1} aria-label={`Mover ${m.name} para baixo`} title="Mover para baixo">
                            <ChevronDown size={12} />
                          </button>
                        </span>
                      </span>
                    </td>
                    <td className="strong">
                      <span className="name-cell">
                        <SeriesMark color={colors.get(m.id)} title={m.color ? 'Cor escolhida' : 'Cor automática'} />
                        <button type="button" className="name-link" onClick={() => history.open(m.id)}>{m.name}</button>
                      </span>
                    </td>
                    <td>
                      <div className="url-cell">
                        <span className="mono url-text" title={m.url}>{m.url.replace(/^https?:\/\//, '')}</span>
                        <ProtocolTag monitor={m} />
                      </div>
                      {m.redirects_to && (
                        <div className="redirect-hint" title={`Cada verificação abre uma conexão para ${m.url} e outra para ${m.redirects_to}, e o tempo das duas soma no tempo de resposta.`}>
                          <CornerDownRight size={12} />
                          <span className="mono url-text">{m.redirects_to}</span>
                          <button type="button" className="btn small ghost" onClick={() => void adoptFinalUrl(m)} disabled={adoptingId === m.id}>
                            {adoptingId === m.id ? 'Verificando…' : 'Usar URL final'}
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="type-col">
                      <span className="tag">{TYPE_LABELS[m.type] ?? m.type}</span>
                      {monitorProvider(m) && (
                        <div className="provider-tag" title={m.provider ? 'Provedor informado no cadastro' : 'Provedor identificado pela resposta do site'}>
                          {monitorProvider(m)}
                        </div>
                      )}
                    </td>
                    <td title={m.last_checked && !m.maintenance ? `Verificado em ${formatDateTime(m.last_checked)}` : undefined}>
                      <div className="status-cell">
                        <StatusBadge
                          status={m.status}
                          title={m.maintenance ? maintenanceTooltip(m.maintenance) : m.last_error}
                        />
                        {m.maintenance ? (
                          <span className="maintenance-note" title={maintenanceTooltip(m.maintenance)}>
                            {m.maintenance.ends_at ? `Até ${formatShort(m.maintenance.ends_at)}` : 'Até ser encerrada'}
                            {m.maintenance.reason && ` · ${m.maintenance.reason}`}
                          </span>
                        ) : (
                          m.last_error && <span className="muted small">{m.last_error}</span>
                        )}
                        {!m.maintenance && m.next_maintenance && (
                          <span className="maintenance-note scheduled" title={maintenanceTooltip(m.next_maintenance)}>
                            <Wrench size={11} /> Manutenção em {formatShort(m.next_maintenance.starts_at)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="mono response-cell" title={m.last_checked ? `${METRIC_LABELS[monitorMetric(m)]}: número principal deste monitor` : undefined}>
                      {formatResponseTime(m.response_time, m.last_checked)}
                      {m.last_checked && m.type !== 'dns' && <span className="metric-name">{METRIC_LABELS[monitorMetric(m)]}</span>}
                      {m.measures && (m.type === 'http' || m.type === 'api') && <span className="other-measures">{otherMeasures(m.measures, monitorMetric(m))}</span>}
                    </td>
                    <td className="checked-col">
                      {m.last_checked ? <span title={formatDateTime(m.last_checked)}>{formatCompact(m.last_checked)}</span> : <span className="muted">Nunca</span>}
                      {m.status === 'unknown' && m.last_checked && <span className="muted small block">Aguardando verificação</span>}
                    </td>
                    <td className="right">
                      <div className="row-actions">
                      <button type="button" className="btn small ghost icon-only" onClick={() => history.open(m.id)} aria-label={`Histórico de ${m.name}`} title="Histórico">
                        <History size={14} />
                      </button>
                      <button type="button" className="btn small ghost icon-only" onClick={() => setEditing(m)} aria-label={`Editar ${m.name}`} title="Editar">
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className={`btn small ghost icon-only${m.maintenance ? ' active-tool' : ''}`}
                        onClick={() => setMaintenanceFor(m)}
                        aria-label={`Manutenção de ${m.name}`}
                        title={m.maintenance ? `${maintenanceTooltip(m.maintenance)}\n\nClique para ver ou encerrar` : 'Manutenção: as verificações não contam como queda'}
                      >
                        <Wrench size={14} />
                      </button>
                      <button
                        type="button"
                        className={`btn small icon-only ${confirmingId === m.id ? 'danger' : 'ghost'}`}
                        title={deletingId === m.id ? 'Excluindo…' : confirmingId === m.id ? 'Clique de novo para excluir' : 'Excluir'}
                        onClick={() => void handleDelete(m)}
                        onBlur={() => confirmingId === m.id && !deletingId && setConfirmingId(null)}
                        disabled={deletingId === m.id}
                        aria-label={confirmingId === m.id ? `Confirmar exclusão de ${m.name}` : `Excluir ${m.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showForm && <MonitorFormModal onClose={() => setShowForm(false)} onSaved={() => void handleSaved()} />}
      {editing && (
        <MonitorFormModal
          monitor={editing}
          autoColor={seriesColors(monitors.map((m) => (m.id === editing.id ? { ...m, color: undefined } : m))).get(editing.id)}
          onClose={() => setEditing(null)}
          onSaved={() => void handleSaved()}
        />
      )}
      {maintenanceFor && (
        <MaintenanceModal
          monitor={maintenanceFor}
          monitors={monitors}
          onClose={() => setMaintenanceFor(null)}
          onChanged={() => void reload()}
        />
      )}
      {historyMonitor && <MonitorHistoryModal monitor={historyMonitor} color={colors.get(historyMonitor.id)} onClose={history.close} />}
    </div>
  )
}
