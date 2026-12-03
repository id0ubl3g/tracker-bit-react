import { useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import ProtocolTag from './ProtocolTag'
import ProviderTag from './ProviderTag'
import LearningTag, { learningDetail } from './LearningTag'
import PeriodSelector from './PeriodSelector'
import VirtualTable from './VirtualTable'
import StatusBadge from './StatusBadge'
import AvailabilityTimeline from './charts/AvailabilityTimeline'
import LatencyChart from './charts/LatencyChart'
import { useChecks } from '../hooks/useChecks'
import { useMaintenanceWindows } from '../hooks/useMaintenanceWindows'
import { useElementSize } from '../hooks/useElementSize'
import { describeTimings, formatDateTime, formatDuration, formatMs, METRIC_LABELS, monitorMetric, otherMeasures, TYPE_LABELS } from '../lib/format'
import { incidentDuration, incidents, overlapDuration } from '../lib/incidents'
import { historyStart, learningState, latencyStats, pauseWindows, slowLimit, uptime } from '../lib/metrics'
import { DEFAULT_PERIOD, periodKey, tickRange, type Period } from '../lib/period'
import type { Check, Monitor } from '../types'

const ROW_HEIGHT = 36

type Tab = 'overview' | 'checks'
export type StatusFilter = 'all' | 'offline' | 'degraded'

const STATUS_FILTERS: { value: StatusFilter; label: string; empty: string; emptyBucket: string }[] = [
  { value: 'all', label: 'Todas', empty: 'Nenhuma verificação no período.', emptyBucket: 'Sem verificações neste intervalo' },
  { value: 'offline', label: 'Incidentes', empty: 'Nenhum incidente no período.', emptyBucket: 'Nenhum incidente neste intervalo' },
  { value: 'degraded', label: 'Instabilidade', empty: 'Nenhuma instabilidade no período.', emptyBucket: 'Nenhuma instabilidade neste intervalo' },
]

interface Props {
  monitor: Monitor
  color?: string
  initialPeriod?: Period
  initialStatus?: StatusFilter
  onClose: () => void
}

export default function MonitorHistoryModal({ monitor, color, initialPeriod, initialStatus = 'all', onClose }: Props) {
  const [period, setPeriod] = useState<Period>(initialPeriod ?? DEFAULT_PERIOD)
  const range = tickRange(period)
  const [tab, setTab] = useState<Tab>('overview')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatus)
  const chartBox = useElementSize<HTMLDivElement>()
  const { history, loading, error } = useChecks(period, monitor.id)
  const maintenanceWindows = useMaintenanceWindows()


  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.classList.add('modal-open')
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.classList.remove('modal-open')
    }
  }, [onClose])

  const allChecks = history?.checks ?? []
  const filtered = statusFilter !== 'all'
  const checks = filtered ? allChecks.filter((c: Check) => c.status === statusFilter) : allChecks
  const newestFirst = [...checks].reverse()
  const stats = latencyStats(checks)
  const up = uptime(allChecks)
  const from = historyStart(history)
  const to = history ? new Date(history.to).getTime() : Date.now()
  const pauses = useMemo(() => pauseWindows(history), [history])
  const slowMs = slowLimit(monitor)
  const learning = learningState(monitor)
  // Checks of the period above the limit learning leads to: peaks that do
  // not count yet, and would once the monitor has learned.
  const pendingPeaks = learning?.final ? allChecks.filter((c: Check) => c.status === 'online' && c.response_time > (learning.final as number)).length : 0
  const series = [{ id: monitor.id, name: monitor.name, checks, color, slowMs, metric: monitorMetric(monitor), maintenance: maintenanceWindows.get(monitor.id) }]
  const filterInfo = STATUS_FILTERS.find((f) => f.value === statusFilter) ?? STATUS_FILTERS[0]
  const falls = statusFilter === 'offline' ? incidents(allChecks).filter((inc) => inc.status === 'offline') : []
  const downtime = falls.reduce((acc, inc) => acc + overlapDuration(inc, from, to), 0)
  const longestFall = falls.reduce((acc, inc) => Math.max(acc, incidentDuration(inc)), 0)
  const errorCounts = new Map<string, number>()
  for (const c of checks) if (c.error) errorCounts.set(c.error, (errorCounts.get(c.error) ?? 0) + 1)
  const commonError = [...errorCounts.entries()].sort((a, b) => b[1] - a[1])[0]

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="history-title">
        <header className="modal-header history-header">
          <div className="history-title">
            <h2 id="history-title">{monitor.name}</h2>
            <div className="history-meta">
              <span className="mono muted url-text" title={monitor.url}>{monitor.url}</span>
              <ProtocolTag monitor={monitor} />
              <span className="tag">{TYPE_LABELS[monitor.type]}</span>
              <ProviderTag monitor={monitor} />
              <StatusBadge status={monitor.status} title={monitor.last_error} />
            </div>
          </div>
          <div className="actions">
            <PeriodSelector value={period} onChange={setPeriod} />
            <button className="icon-btn" onClick={onClose} aria-label="Fechar">
              <X size={18} />
            </button>
          </div>
        </header>

        <nav className="modal-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'overview'} className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>
            Visão geral
          </button>
          <button type="button" role="tab" aria-selected={tab === 'checks'} className={tab === 'checks' ? 'active' : ''} onClick={() => setTab('checks')}>
            Histórico <span className="tab-count">{checks.length}</span>
          </button>
          <div className="modal-filters" role="group" aria-label="Filtrar verificações por status">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={statusFilter === f.value}
                className={`type-toggle${f.value === 'all' ? '' : ` tone-${f.value}`}${statusFilter === f.value ? ' active' : ''}`}
                onClick={() => setStatusFilter(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </nav>

        <div className="modal-body">
          {history?.truncated && (
            <p className="small truncated-note">
              Período incompleto: há mais de 20.000 verificações, então aparecem só as mais recentes, a partir de {formatDateTime(new Date(from).toISOString())}. Escolha um período menor ou um dia no calendário para ver o restante.
            </p>
          )}
          {error && <div className="alert error">{error}</div>}

          {tab === 'overview' ? (
            <>
              <section className="kpi-strip kpi-6" aria-label="Resumo do período">
                <MiniKpi
                  label={filtered ? filterInfo.label : 'Verificações'}
                  value={filtered ? `${checks.length} de ${allChecks.length}` : String(checks.length)}
                  title={filtered ? `Verificações com status ${filterInfo.label.toLowerCase()} entre todas do período` : undefined}
                />
                <MiniKpi label="Uptime" value={up === null ? '—' : `${up.toFixed(2)}%`} title={filtered ? 'Calculado com todas as verificações do período' : undefined} />
                {statusFilter === 'offline' ? (
                  <>
                    <MiniKpi label="Incidentes" value={String(falls.length)} />
                    <MiniKpi label="Fora do ar" value={downtime ? formatDuration(downtime) : '0'} title="Soma da duração dos incidentes dentro do período" />
                    <MiniKpi label="Mais longo" value={falls.length ? formatDuration(longestFall) : '—'} />
                    <MiniKpi
                      label="Erro mais comum"
                      value={commonError ? `${commonError[1]}×` : '—'}
                      hint={commonError?.[0]}
                      title={commonError ? `${commonError[0]}: ${commonError[1]} de ${checks.length} verificações com falha` : undefined}
                    />
                  </>
                ) : (
                  <>
                    <MiniKpi label="Média" value={stats ? formatMs(stats.avg) : '—'} />
                    <MiniKpi label="Mínimo" value={stats ? formatMs(stats.min) : '—'} />
                    <MiniKpi label="Máximo" value={stats ? formatMs(stats.max) : '—'} />
                    <MiniKpi label="P95" value={stats?.p95 != null ? formatMs(stats.p95) : '—'} title="Calculado a partir de 5 respostas" />
                  </>
                )}
              </section>

              {learning && (
                <div className="learning-note">
                  <LearningTag monitor={monitor} />
                  <span>
                    {learningDetail(learning)}
                    {learning.final !== null &&
                      (pendingPeaks
                        ? ` Neste período, ${pendingPeaks} ${pendingPeaks === 1 ? 'verificação passou' : 'verificações passaram'} de ${formatMs(learning.final)} sem contar como instabilidade.`
                        : ` Neste período, nenhuma verificação passou de ${formatMs(learning.final)}.`)}
                  </span>
                </div>
              )}

              <section className="modal-section grow">
                <h3 className="modal-section-title">Response Time</h3>
                <div className="modal-chart" ref={chartBox.ref}>
                  {chartBox.height > 0 && (
                    <LatencyChart
                      series={[{ id: monitor.id, name: monitor.name, checks: allChecks, color, slowMs, metric: monitorMetric(monitor), maintenance: maintenanceWindows.get(monitor.id) }]}
                      from={from}
                      to={to}
                      range={range}
                      height={chartBox.height}
                      emphasis={statusFilter === 'all' ? undefined : statusFilter}
                      emptyLabel="Nenhuma verificação neste período ainda"
                      pauses={pauses}
                      guide={learning?.final ? { ms: learning.final, label: `Limite após aprender: ${formatMs(learning.final)}` } : undefined}
                    />
                  )}
                </div>
              </section>

              <section className="modal-section">
                <h3 className="modal-section-title">Availability Timeline</h3>
                <AvailabilityTimeline rows={series} from={from} to={to} showNames={false} showUptime={!filtered} emptyLabel={filterInfo.emptyBucket} pauses={pauses} />
              </section>
            </>
          ) : (
            <section className="modal-section grow">
              <VirtualTable
                key={`checks-${periodKey(period)}-${statusFilter}`}
                items={newestFirst}
                rowHeight={ROW_HEIGHT}
                columns={5}
                getKey={(c) => c.id}
                empty={<p className="muted pad">{loading ? 'Carregando…' : filterInfo.empty}</p>}
                head={
                  <tr>
                    <th>Data e hora</th>
                    <th>Status</th>
                    <th>Tempo de resposta</th>
                    <th>Código HTTP</th>
                    <th>Detalhe</th>
                  </tr>
                }
                renderRow={(c) => (
                  <tr className={c.status !== 'online' ? `row-${c.status}` : undefined}>
                    <td>{formatDateTime(c.checked_at)}</td>
                    <td><StatusBadge status={c.status} /></td>
                    <td
                      className="mono"
                      title={[
                        c.measures ? otherMeasures(c.measures, monitorMetric(monitor)) : '',
                        c.timings ? `Etapas: ${describeTimings(c.timings)}` : '',
                      ].filter(Boolean).join('\n') || undefined}
                    >
                      {formatMs(c.response_time)}
                      {c.measures && <span className="timing-split">{METRIC_LABELS[monitorMetric(monitor)].toLowerCase()}</span>}
                    </td>
                    <td className="mono">{c.status_code ?? '—'}</td>
                    <td className="muted detail-cell" title={c.error}>
                      {c.error ?? '—'}
                      {c.retried && <span className="retried-tag" title="O primeiro resultado foi refeito 2 s depois, e este é o resultado confirmado">confirmado</span>}
                    </td>
                  </tr>
                )}
              />
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

function MiniKpi({ label, value, title, hint }: { label: string; value: string; title?: string; hint?: string }) {
  return (
    <div className="kpi" title={title}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value small-value">{value}</span>
      {hint && <span className="kpi-hint">{hint}</span>}
    </div>
  )
}
