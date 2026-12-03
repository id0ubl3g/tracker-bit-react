import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, Info, MonitorDot } from 'lucide-react'
import CardPager from '../components/CardPager'
import MonitorHistoryModal from '../components/MonitorHistoryModal'
import PageLoader from '../components/PageLoader'
import { DashboardSkeleton } from '../components/Skeletons'
import ProtocolTag from '../components/ProtocolTag'
import ProviderTag from '../components/ProviderTag'
import LearningTag from '../components/LearningTag'
import PeriodSelector from '../components/PeriodSelector'
import SeriesMark from '../components/SeriesMark'
import StatusBadge from '../components/StatusBadge'
import LatencyChart, { drawableSeries, type LatencySeries } from '../components/charts/LatencyChart'
import { useChecks } from '../hooks/useChecks'
import { useMaintenanceWindows } from '../hooks/useMaintenanceWindows'
import { useElementSize } from '../hooks/useElementSize'
import { useHistoryModal } from '../hooks/useHistoryModal'
import { seriesColors } from '../lib/colors'
import { useMonitors } from '../hooks/useMonitors'
import { formatDateTime, formatMs, formatRelative, formatResponseTime, maintenanceTooltip, monitorMetric } from '../lib/format'
import { groupByMonitor, historyStart, lateDataStart, latencyStats, pauseWindows, PEAK_RULE, slowLimit, uptime, type MaintenanceWindow } from '../lib/metrics'
import { DEFAULT_PERIOD, tickRange, type Period } from '../lib/period'
import type { Check, CheckRange, Monitor, MonitorStatus } from '../types'

// Monitors with a problem come first so they are never hidden on a later
// page; the others keep the order chosen with the arrows.
const PROBLEM_STATUSES: MonitorStatus[] = ['offline', 'degraded']
const isProblem = (m: Monitor) => PROBLEM_STATUSES.includes(m.status)
const ALL = 'all'
const CARDS_PER_PAGE = 3

export default function Dashboard() {
  const { monitors, loading, error } = useMonitors()
  const [period, setPeriod] = useState<Period>(DEFAULT_PERIOD)
  const range = tickRange(period)
  const [selected, setSelected] = useState<string>(ALL)
  const [highlight, setHighlight] = useState<string | null>(null)
  const { history, error: checksError } = useChecks(period)
  const maintenanceWindows = useMaintenanceWindows()
  const chartBox = useElementSize<HTMLDivElement>()
  const legendRef = useRef<HTMLUListElement>(null)
  const historyModal = useHistoryModal()
  const historyMonitor = monitors.find((m) => m.id === historyModal.historyId)

  const ordered = useMemo(
    () => [
      ...monitors.filter(isProblem).sort((a, b) => PROBLEM_STATUSES.indexOf(a.status) - PROBLEM_STATUSES.indexOf(b.status)),
      ...monitors.filter((m) => !isProblem(m)),
    ],
    [monitors],
  )
  const visible = selected === ALL ? ordered : ordered.filter((m) => m.id === selected)
  const grouped = useMemo(() => groupByMonitor(history?.checks ?? []), [history])
  const pauses = useMemo(() => pauseWindows(history), [history])
  const colors = useMemo(() => seriesColors(monitors), [monitors])
  const series: LatencySeries[] = visible.map((m) => ({ id: m.id, name: m.name, checks: grouped.get(m.id) ?? [], color: colors.get(m.id), slowMs: slowLimit(m), metric: monitorMetric(m), maintenance: maintenanceWindows.get(m.id) }))
  const from = historyStart(history)
  const lateStart = lateDataStart(history)
  const to = history ? new Date(history.to).getTime() : Date.now()
  const checksInRange = series.reduce((acc, s) => acc + s.checks.length, 0)
  const drawable = drawableSeries(series)

  useEffect(() => {
    const active = legendRef.current?.querySelector<HTMLElement>('button[aria-pressed="true"]')
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [selected])

  if (!error && !checksError && loading) return <PageLoader />
  if (!error && !checksError && monitors.length > 0 && history === null) return <DashboardSkeleton />

  return (
    <div className="dashboard">
      <h1 className="sr-only">Dashboard</h1>
      {(error || checksError) && <div className="alert error">{error ?? checksError}</div>}

      {monitors.length === 0 ? (
        <section className="panel">
          <div className="empty">
            <p>{loading ? 'Carregando monitores…' : 'Você ainda não cadastrou nenhum monitor.'}</p>
            {!loading && (
              <Link to="/monitors" className="btn primary">
                Cadastrar monitor
              </Link>
            )}
          </div>
        </section>
      ) : (
        <>
          <section className="panel chart-panel">
            <header className="panel-header">
              <div className="chart-title">
                <h2 className="section-title">
                  <Activity size={16} /> Response Time
                </h2>
                <span className="muted small tools-note" title="Cada monitor é verificado no cadastro e depois periodicamente pela API.">
                  <Info size={12} /> {checksInRange} {checksInRange === 1 ? 'verificação' : 'verificações'} no período
                  {lateStart !== null && (
                    <span title="Os monitores começaram a ser verificados depois do início do período, por isso o começo do gráfico está vazio.">
                      {' '}· dados desde {formatDateTime(new Date(lateStart).toISOString())}
                    </span>
                  )}
                  {history?.truncated && (
                    <span className="truncated-note" title="A API devolve no máximo 20.000 verificações por consulta. Escolha um período menor ou um dia no calendário para ver o restante.">
                      {' '}· período incompleto: mostrando a partir de {formatDateTime(new Date(from).toISOString())}
                    </span>
                  )}
                </span>
              </div>
              <div className="panel-tools">
                <PeriodSelector value={period} onChange={setPeriod} />
              </div>
            </header>
            <div className="legend-bar">
              <ul className="chart-legend" ref={legendRef} onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
              }} aria-label="Filtrar por monitor">
                <li>
                  <button type="button" className={selected === ALL ? 'active' : ''} aria-pressed={selected === ALL} onClick={() => setSelected(ALL)}>
                    Todos
                  </button>
                </li>
                {ordered.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className={`${highlight === s.id || selected === s.id ? 'active' : ''}${selected !== ALL && selected !== s.id ? ' muted-item' : ''}`}
                      aria-pressed={selected === s.id}
                      title={selected === s.id ? 'Mostrar todos os monitores' : `Mostrar só ${s.name}`}
                      onPointerEnter={() => setHighlight(s.id)}
                      onPointerLeave={() => setHighlight(null)}
                      onFocus={() => setHighlight(s.id)}
                      onBlur={() => setHighlight(null)}
                      onClick={() => setSelected(selected === s.id ? ALL : s.id)}
                    >
                      <SeriesMark color={colors.get(s.id)} /> {s.name}
                    </button>
                  </li>
                ))}
              </ul>
              <span className="muted small legend-keys">
                <span className="legend-key" title={PEAK_RULE}>
                  <i className="key-peak" /> Pico
                </span>
                <span className="legend-key" title="Falha: o monitor não respondeu (offline). Passe o mouse na marca para ver o período e o erro.">
                  <i className="key-offline" /> Falha
                </span>
              </span>
            </div>
            <div className="chart-fill" ref={chartBox.ref}>
              {chartBox.height > 0 && (
                <LatencyChart
                  series={drawable}
                  from={from}
                  to={to}
                  range={range}
                  height={chartBox.height}
                  highlightId={highlight}
                  onHighlight={setHighlight}
                  emptyLabel="Nenhuma verificação neste período ainda"
                  pauses={pauses}
                />
              )}
            </div>
          </section>

          <CardPager
            items={ordered}
            pageSize={CARDS_PER_PAGE}
            title={
              <>
                <MonitorDot size={16} /> Monitor Performance
              </>
            }
            getKey={(m) => m.id}
            focusKey={selected === ALL ? null : selected}
            render={(m) => (
              <PerformanceCard
                monitor={m}
                color={colors.get(m.id)}
                dimmed={selected !== ALL && selected !== m.id}
                onOpenHistory={() => historyModal.open(m.id)}
                checks={grouped.get(m.id) ?? []}
                maintenance={maintenanceWindows.get(m.id)}
                pauses={pauses}
                from={from}
                to={to}
                range={range}
              />
            )}
          />
        </>
      )}
      {historyMonitor && <MonitorHistoryModal monitor={historyMonitor} color={colors.get(historyMonitor.id)} initialPeriod={period} onClose={historyModal.close} />}
    </div>
  )
}

interface CardProps {
  monitor: Monitor
  checks: Check[]
  from: number
  to: number
  range: CheckRange
  onOpenHistory: () => void
  dimmed: boolean
  color?: string
  maintenance?: MaintenanceWindow[]
  pauses?: MaintenanceWindow[]
}

function PerformanceCard({ monitor: m, checks, from, to, range, onOpenHistory, dimmed, color, maintenance, pauses }: CardProps) {
  const stats = latencyStats(checks)
  const up = uptime(checks)
  const series = [{ id: m.id, name: m.name, checks, color, slowMs: slowLimit(m), metric: monitorMetric(m), maintenance }]

  return (
    <article className={`perf-card status-edge-${m.status}${dimmed ? ' dimmed' : ''}`}>
      <header className="perf-head">
        <div className="perf-title">
          <button type="button" className="perf-name" onClick={onOpenHistory} title="Ver histórico">
            {m.name}
          </button>
          <ProviderTag monitor={m} />
        </div>
        <div className="perf-status">
          <LearningTag monitor={m} compact />
          <StatusBadge status={m.status} title={m.maintenance ? maintenanceTooltip(m.maintenance) : m.last_error} />
        </div>
      </header>
      <div className="perf-sub">
        <div className="url-cell">
          <span className="mono url-text muted" title={m.url}>
            {m.url}
          </span>
          <ProtocolTag monitor={m} />
        </div>
        <span className="perf-last" title={`Última verificação: ${formatDateTime(m.last_checked)}`}>
          {formatRelative(m.last_checked)}
        </span>
      </div>
      <div className="perf-body">
        <dl className="perf-stats">
          <div>
            <dt>Uptime</dt>
            <dd>{up === null ? '—' : `${up.toFixed(1)}%`}</dd>
          </div>
          <div>
            <dt>Média</dt>
            <dd>{stats ? formatMs(stats.avg) : formatResponseTime(m.response_time, m.last_checked)}</dd>
          </div>
          <div>
            <dt title="Maior tempo de resposta no período">Máximo</dt>
            <dd>{stats ? formatMs(stats.max) : '—'}</dd>
          </div>
        </dl>
        <div className="perf-chart">
          <LatencyChart series={series} from={from} to={to} range={range} height={66} compact emptyLabel="Sem verificações" pauses={pauses} />
        </div>
      </div>
    </article>
  )
}
