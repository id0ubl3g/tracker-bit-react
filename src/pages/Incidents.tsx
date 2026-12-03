import { useMemo, useState } from 'react'
import { CheckCircle2, CircleAlert, Gauge, Siren, TriangleAlert } from 'lucide-react'
import MonitorHistoryModal from '../components/MonitorHistoryModal'
import PageLoader from '../components/PageLoader'
import { IncidentsSkeleton } from '../components/Skeletons'
import PeriodSelector from '../components/PeriodSelector'
import SeriesMark from '../components/SeriesMark'
import { useIncidents } from '../hooks/useIncidents'
import { useMonitors } from '../hooks/useMonitors'
import { seriesColors } from '../lib/colors'
import { formatDateTime, formatDuration, formatMs } from '../lib/format'
import { fromApi, incidentDetail, incidentDuration, incidentEnd, INSTABILITY_RECOVERY_MS, overlapDuration, type Incident } from '../lib/incidents'
import { formatTick, RANGE_TICK_STEP, slowLimit, slowLimitSource, SLOW_RESPONSE_MS } from '../lib/metrics'
import { tickRange, toDayISO, type Period } from '../lib/period'
import type { Monitor } from '../types'

const DEFAULT_INCIDENTS_PERIOD: Period = { kind: 'range', range: '7d' }
const RANKING_SIZE = 5
const MIN_INCIDENTS_FOR_PATTERN = 3

// Falls are open or resolved; an instability is an alert, going on now or not.
type StateFilter = 'open' | 'resolved' | 'all'
export type IncidentKind = 'offline' | 'degraded'

const KIND_TEXT = {
  offline: {
    title: 'Incidentes',
    one: 'incidente',
    many: 'incidentes',
    feedLabel: 'Incidentes',
    allClear: 'Todos os monitores no ar',
    empty: 'Nenhum incidente no período. Todos os monitores ficaram no ar.',
    lanesLabel: 'Incidentes por monitor ao longo do período',
  },
  degraded: {
    title: 'Instabilidade',
    one: 'alerta',
    many: 'alertas',
    feedLabel: 'Alertas de instabilidade',
    allClear: 'Desempenho normal',
    empty: 'Nenhuma instabilidade no período. Todas as respostas ficaram abaixo do limite de cada monitor.',
    lanesLabel: 'Instabilidade por monitor ao longo do período',
  },
} as const

interface Row extends Incident {
  monitorId: string
  monitorName: string
}

const timeFormatter = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
})
const dayFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
})

function dayLabel(day: string): string {
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (day === toDayISO(today)) return 'Hoje'
  if (day === toDayISO(yesterday)) return 'Ontem'
  const [y, m, d] = day.split('-').map(Number)
  return dayFormatter.format(new Date(y, m - 1, d))
}

function topEntry(values: string[], weight: (value: string) => number = (value) => values.filter((v) => v === value).length): { value: string; count: number; weight: number } | null {
  const counts = new Map<string, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  let best: { value: string; count: number; weight: number } | null = null
  for (const [value, count] of counts) {
    const w = weight(value)
    if (!best || w > best.weight) best = { value, count, weight: w }
  }
  return best
}

function formatDayShort(day: string): string {
  const [, m, d] = day.split('-')
  return `${d}/${m}`
}

function sentence(r: Row): string {
  if (r.end === null && r.recoveringSince !== null) return `${r.monitorName} está estabilizando`
  if (r.end === null) return r.status === 'offline' ? `${r.monitorName} está offline` : `${r.monitorName} está instável`
  return r.status === 'offline' ? `${r.monitorName} ficou offline` : `${r.monitorName} ficou instável`
}

export default function IncidentsPage({ kind }: { kind: IncidentKind }) {
  const text = KIND_TEXT[kind]
  const isOffline = kind === 'offline'
  const [period, setPeriod] = useState<Period>(DEFAULT_INCIDENTS_PERIOD)
  const [stateFilter, setStateFilter] = useState<StateFilter>('open')
  const [monitorFilter, setMonitorFilter] = useState<string | null>(null)
  const [opened, setOpened] = useState<{ monitorId: string; day: string } | null>(null)
  const [sideTab, setSideTab] = useState<'summary' | 'ranking'>('summary')
  const { monitors, loading: monitorsLoading } = useMonitors()
  const { list, loading, error } = useIncidents(period)
  const colors = useMemo(() => seriesColors(monitors), [monitors])
  const names = useMemo(() => new Map(monitors.map((m) => [m.id, m.name])), [monitors])
  const limits = useMemo(() => new Map(monitors.map((m) => [m.id, slowLimit(m)])), [monitors])
  const limitValues = monitors.map((m) => slowLimit(m))
  const lowestLimit = limitValues.length ? Math.min(...limitValues) : SLOW_RESPONSE_MS
  const highestLimit = limitValues.length ? Math.max(...limitValues) : SLOW_RESPONSE_MS
  const autoLimits = monitors.filter((m) => slowLimitSource(m) === 'auto').length
  const learningLimits = monitors.filter((m) => slowLimitSource(m) === 'learning').length
  const ownLimits = monitors.filter((m) => slowLimitSource(m) === 'own').length

  const from = list ? new Date(list.from).getTime() : Date.now()
  const to = list ? new Date(list.to).getTime() : Date.now()

  const rows: Row[] = useMemo(
    () =>
      (list?.incidents ?? [])
        .map((api) => ({
          ...fromApi(api),
          monitorId: api.monitor_id,
          monitorName: names.get(api.monitor_id) ?? 'Monitor removido',
        }))
        .filter((r) => r.status === kind)
        .sort((a, b) => b.start - a.start),
    [list, names, kind],
  )

  const open = rows.filter((r) => r.end === null)
  const resolved = rows.filter((r) => r.end !== null)
  const stabilizing = open.filter((r) => r.recoveringSince !== null).length
  // Alerts are the instabilities that started in the period.
  const alerts = rows.filter((r) => r.start >= from)
  const instability = list?.summary?.instability
  const totalTime = !isOffline && instability ? instability.unstable_ms : rows.reduce((acc, r) => acc + overlapDuration(r, from, to), 0)
  const alertCount = instability?.alerts ?? alerts.length
  // The page is shared by both kinds: a tab of the other kind maps to its peer.
  const filter: StateFilter = isOffline ? (stateFilter === 'all' ? 'resolved' : stateFilter) : stateFilter === 'resolved' ? 'all' : stateFilter
  const mttr = resolved.length ? resolved.reduce((acc, r) => acc + incidentDuration(r), 0) / resolved.length : null
  const longest = rows.reduce<Row | null>((acc, r) => (!acc || incidentDuration(r) > incidentDuration(acc) ? r : acc), null)
  const shortest = rows.reduce<Row | null>((acc, r) => (!acc || incidentDuration(r) < incidentDuration(acc) ? r : acc), null)
  const monitoredTime = monitors.reduce((acc, m) => acc + Math.max(0, to - Math.max(from, new Date(m.created_at).getTime())), 0)
  const availability = monitoredTime > 0 ? Math.max(0, 1 - totalTime / monitoredTime) * 100 : null
  const mtbf = rows.length ? monitoredTime / rows.length : null
  const affectedMonitors = new Set(rows.map((r) => r.monitorId)).size
  const badChecks = rows.reduce((acc, r) => acc + r.checks, 0)
  const avgSlow = badChecks ? rows.reduce((acc, r) => acc + r.totalMs, 0) / badChecks : null
  const worstResponse = rows.reduce<Row | null>((acc, r) => (!acc || r.maxMs > acc.maxMs ? r : acc), null)
  const commonError = topEntry(rows.filter((r) => r.error).map((r) => r.error as string))
  const worstDay = topEntry(
    rows.map((r) => toDayISO(new Date(r.start))),
    (day) => rows.filter((r) => toDayISO(new Date(r.start)) === day).reduce((acc, r) => acc + overlapDuration(r, from, to), 0),
  )
  const hourEntry = topEntry(rows.map((r) => String(new Date(r.start).getHours())))
  const peakHour = rows.length >= MIN_INCIDENTS_FOR_PATTERN && hourEntry && hourEntry.count >= 2 ? hourEntry : null
  const plural = (n: number) => `${n} ${n === 1 ? text.one : text.many}`

  const perMonitor = new Map<string, { count: number; time: number; worst: number }>()
  for (const r of rows) {
    const entry = perMonitor.get(r.monitorId) ?? { count: 0, time: 0, worst: 0 }
    entry.count += 1
    entry.worst = Math.max(entry.worst, r.maxMs)
    entry.time += overlapDuration(r, from, to)
    perMonitor.set(r.monitorId, entry)
  }
  const ranking = [...perMonitor.entries()].sort((a, b) => b[1].time - a[1].time).slice(0, RANKING_SIZE)
  const rankingMax = ranking[0]?.[1].time ?? 0

  const visible = rows.filter(
    (r) =>
      (filter === 'open' ? r.end === null : filter === 'all' ? r.start >= from : r.end !== null) &&
      (!monitorFilter || r.monitorId === monitorFilter),
  )
  const groups: { day: string; items: Row[] }[] = []
  for (const r of visible) {
    const day = toDayISO(new Date(r.start))
    const last = groups[groups.length - 1]
    if (last && last.day === day) last.items.push(r)
    else groups.push({ day, items: [r] })
  }

  const openedMonitor = opened ? monitors.find((m) => m.id === opened.monitorId) : undefined
  const openRow = (r: Row) => setOpened({ monitorId: r.monitorId, day: toDayISO(new Date(r.start)) })

  if (!error && monitorsLoading) return <PageLoader />
  if (!error && !list) return <IncidentsSkeleton />

  return (
    <div className="incidents-page">
      <h1 className="sr-only">{text.title}</h1>

      <header className={`status-banner ${open.length ? (isOffline ? 'down' : 'degraded') : 'up'}`}>
        <span className="banner-icon">{open.length ? isOffline ? <Siren size={20} /> : <TriangleAlert size={20} /> : <CheckCircle2 size={20} />}</span>
        <div className="banner-text">
          {open.length ? (
            <>
              <strong>
                {isOffline
                  ? `${open.length} ${open.length === 1 ? 'monitor fora do ar' : 'monitores fora do ar'}`
                  : `${open.length} ${open.length === 1 ? 'monitor instável' : 'monitores instáveis'}`}
              </strong>
              <span>
                {open
                  .map((r) =>
                    isOffline
                      ? `${r.monitorName} offline há ${formatDuration(Date.now() - r.start)}${r.error ? ` (${r.error})` : ''}`
                      : r.recoveringSince !== null
                        ? `${r.monitorName} estabilizando desde ${timeFormatter.format(r.recoveringSince)}, encerra às ${timeFormatter.format(r.recoveringSince + INSTABILITY_RECOVERY_MS)} se continuar normal`
                        : `${r.monitorName} lento há ${formatDuration(Date.now() - r.start)}, até ${formatMs(r.maxMs)}`,
                  )
                  .join(' · ')}
              </span>
            </>
          ) : (
            <>
              <strong>{text.allClear}</strong>
              <span>
                {loading && !list
                  ? 'Carregando…'
                  : rows[0]?.end
                    ? `${isOffline ? 'Último incidente resolvido' : 'Último alerta encerrado'} há ${formatDuration(Date.now() - rows[0].end)}: ${rows[0].monitorName}`
                    : `Nenhum ${text.one} no período`}
              </span>
            </>
          )}
        </div>
        <PeriodSelector value={period} onChange={setPeriod} />
      </header>

      {error && <div className="alert error">{error}</div>}

      <IncidentLanes
        monitors={monitors}
        rows={rows}
        from={from}
        to={to}
        period={period}
        label={text.lanesLabel}
        colors={colors}
        selected={monitorFilter}
        onSelect={(id) => setMonitorFilter(monitorFilter === id ? null : id)}
        onOpen={openRow}
      />

      <div className="incidents-body">
        <section className="incident-feed" aria-label={text.feedLabel}>
          <header className="feed-head">
            <div className="feed-tabs" role="tablist">
              {(isOffline
                ? ([
                    ['open', 'Em andamento', open.length],
                    ['resolved', 'Resolvidos', resolved.length],
                  ] as const)
                : ([
                    ['open', 'Agora', open.length],
                    ['all', 'Alertas', alerts.length],
                  ] as const)
              ).map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={filter === value}
                  className={filter === value ? 'active' : ''}
                  onClick={() => setStateFilter(value)}
                >
                  {label} <span className="tab-count">{count}</span>
                </button>
              ))}
            </div>
            <div className="feed-types">
              {monitorFilter && (
                <button type="button" className="type-toggle active" onClick={() => setMonitorFilter(null)} title="Remover o filtro de monitor">
                  <SeriesMark color={colors.get(monitorFilter)} size={12} /> {names.get(monitorFilter)} ✕
                </button>
              )}
            </div>
          </header>

          <div className="feed-scroll">
            {groups.length === 0 ? (
              <div className="feed-empty">
                <CheckCircle2 size={28} />
                <p>
                  {loading && !list
                    ? 'Carregando…'
                    : filter === 'open' && !monitorFilter
                      ? isOffline
                        ? `Nenhum ${text.one} em andamento agora.`
                        : 'Nenhum monitor instável agora.'
                      : rows.length === 0
                        ? text.empty
                        : `Nenhum ${text.one} com esses filtros.`}
                </p>
              </div>
            ) : (
              groups.map((group) => (
                <section key={group.day} className="feed-day">
                  <h3 className="feed-day-title">
                    {dayLabel(group.day)} <span>{group.items.length}</span>
                  </h3>
                  <ol className="feed-list">
                    {group.items.map((r) => {
                      const detail = incidentDetail(r, limits.get(r.monitorId))
                      return (
                        <li key={r.id}>
                          <button
                            type="button"
                            className={`incident-card tone-${r.status}${r.end === null ? ' ongoing' : ''}`}
                            onClick={() => openRow(r)}
                            title={`Ver ${isOffline ? 'os incidentes' : 'a instabilidade'} deste dia`}
                          >
                            <span className="incident-icon">{r.status === 'offline' ? <CircleAlert size={13} /> : <TriangleAlert size={13} />}</span>
                            <span className="incident-main">
                              <span className="incident-title">
                                <SeriesMark color={colors.get(r.monitorId)} size={12} />
                                {sentence(r)}
                              </span>
                              {detail && <span className="incident-detail">{detail}</span>}
                            </span>
                            <span className="incident-meta">
                              <span
                                className={`incident-state ${r.end !== null ? 'done' : r.recoveringSince !== null ? 'recovering' : `live tone-${r.status}`}`}
                                title={
                                  r.end === null && r.recoveringSince !== null
                                    ? `Respondendo normal desde ${timeFormatter.format(r.recoveringSince)}. Encerra às ${timeFormatter.format(r.recoveringSince + INSTABILITY_RECOVERY_MS)} se não ficar lento de novo.`
                                    : undefined
                                }
                              >
                                {r.end !== null ? (isOffline ? 'Resolvido' : 'Encerrado') : r.recoveringSince !== null ? 'Estabilizando' : 'Em andamento'}
                              </span>
                              <span className="incident-time">
                                {timeFormatter.format(r.start)} →{' '}
                                {r.end === null
                                  ? r.recoveringSince !== null
                                    ? timeFormatter.format(r.recoveringSince)
                                    : 'agora'
                                  : r.end - r.start >= 86_400_000
                                    ? new Date(r.end).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + timeFormatter.format(r.end)
                                    : timeFormatter.format(r.end)}
                              </span>
                              <span className="incident-duration">
                                {formatDuration(incidentDuration(r))} · {r.checks} {r.checks === 1 ? 'verificação' : 'verificações'}
                              </span>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ol>
                </section>
              ))
            )}
          </div>
        </section>

        <aside className="incident-side">
          <section className="side-block side-tabs-card">
            <div className="side-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={sideTab === 'summary'} className={sideTab === 'summary' ? 'active' : ''} onClick={() => setSideTab('summary')}>
                Resumo
              </button>
              <button type="button" role="tab" aria-selected={sideTab === 'ranking'} className={sideTab === 'ranking' ? 'active' : ''} onClick={() => setSideTab('ranking')}>
                <Gauge size={13} /> Mais afetados
              </button>
            </div>
            <div className="side-tab-body">
              {sideTab === 'summary' ? (
                <>
                  <h4 className="side-group-title">Volume</h4>
                  <dl className="side-stats">
                    {isOffline ? (
                      <>
                        <Stat label="Incidentes" value={String(rows.length)} />
                        <Stat label="Em andamento" value={String(open.length)} tone={open.length ? kind : undefined} />
                      </>
                    ) : (
                      <>
                        <Stat label="Alertas" value={String(alertCount)} title="Quantas vezes um monitor ficou instável no período" />
                        <Stat
                          label="Instável agora"
                          value={String(open.length)}
                          hint={stabilizing ? `${stabilizing} estabilizando` : undefined}
                          tone={open.length ? kind : undefined}
                        />
                      </>
                    )}
                    <Stat label="Monitores afetados" value={`${affectedMonitors} de ${monitors.length}`} />
                    <Stat
                      label={isOffline ? 'Verificações com falha' : 'Verificações lentas'}
                      value={String(badChecks)}
                      title={isOffline ? 'Soma das verificações offline dentro dos incidentes' : 'Soma das verificações acima do limite dentro dos alertas'}
                    />
                  </dl>
                  <h4 className="side-group-title">Tempo</h4>
                  <dl className="side-stats">
                    {isOffline && (
                      <Stat
                        label="Disponibilidade"
                        value={availability === null ? '—' : `${availability.toFixed(availability >= 99.99 ? 3 : 2)}%`}
                        title="Tempo sem incidente sobre o tempo monitorado de todos os monitores no período. Instabilidade conta como disponível."
                        tone={availability !== null && availability < 99 ? 'offline' : undefined}
                      />
                    )}
                    <Stat label={isOffline ? 'Fora do ar' : 'Tempo instável'} value={totalTime ? formatDuration(totalTime) : '0'} tone={totalTime ? kind : undefined} />
                    <Stat
                      label={isOffline ? 'Recuperação média' : 'Duração média'}
                      value={mttr === null ? '—' : formatDuration(mttr)}
                      title={isOffline ? 'Tempo médio entre o início e o fim dos incidentes resolvidos (MTTR)' : 'Tempo médio dos alertas já encerrados'}
                    />
                    <Stat
                      label={isOffline ? 'Intervalo entre incidentes' : 'Intervalo entre alertas'}
                      value={mtbf === null ? '—' : formatDuration(mtbf)}
                      hint="por monitor, em média"
                      title={`Tempo monitorado dividido pelo número de ${text.many}`}
                    />
                    <Stat label="Mais longo" value={longest ? formatDuration(incidentDuration(longest)) : '—'} hint={longest?.monitorName} />
                    <Stat label="Mais curto" value={shortest ? formatDuration(incidentDuration(shortest)) : '—'} hint={shortest?.monitorName} />
                  </dl>
                  {!isOffline && (
                    <>
                      <h4 className="side-group-title">Respostas</h4>
                      <dl className="side-stats">
                        <Stat label="Média nos alertas" value={avgSlow === null ? '—' : formatMs(avgSlow)} tone={avgSlow === null ? undefined : 'degraded'} />
                        <Stat label="Pior resposta" value={worstResponse ? formatMs(worstResponse.maxMs) : '—'} hint={worstResponse?.monitorName} tone={worstResponse ? 'degraded' : undefined} />
                        <Stat
                          label="Limite"
                          value={lowestLimit === highestLimit ? formatMs(lowestLimit) : `${Math.round(lowestLimit)}–${formatMs(highestLimit)}`}
                          hint={[autoLimits && `${autoLimits} pelo histórico`, learningLimits && `${learningLimits} aprendendo`, ownLimits && `${ownLimits} ${ownLimits === 1 ? 'próprio' : 'próprios'}`].filter(Boolean).join(' · ') || 'padrão'}
                          title={[
                            `O monitor fica instável quando 3 das últimas 5 verificações passam do limite; um pico isolado aparece só no gráfico. Sem limite próprio, o limite vem do histórico de 7 dias: 3× o tempo normal e pelo menos 300 ms acima dele, até ${formatMs(SLOW_RESPONSE_MS)}. Nos 3 primeiros dias ele está aprendendo e desce aos poucos de ${formatMs(SLOW_RESPONSE_MS)} até esse valor.`,
                            ...monitors.map((m) => {
                              const source = slowLimitSource(m)
                              const detail = source === 'own' ? 'próprio' : source === 'auto' ? `pelo histórico, normal ${formatMs(m.normal_ms ?? 0)}` : source === 'learning' ? `aprendendo até ${formatDateTime(m.learning_ends_at ?? null)}, normal ${formatMs(m.normal_ms ?? 0)}` : 'padrão, pouco histórico'
                              return `${m.name}: ${formatMs(slowLimit(m))} (${detail})`
                            }),
                          ].join('\n')}
                        />
                      </dl>
                    </>
                  )}
                  <h4 className="side-group-title">Padrões</h4>
                  <dl className="side-stats">
                    {isOffline && <Stat label="Erro mais comum" value={commonError ? `${commonError.count}×` : '—'} hint={commonError?.value} />}
                    <Stat label="Dia mais afetado" value={worstDay ? formatDayShort(worstDay.value) : '—'} hint={worstDay ? `${plural(worstDay.count)} · ${formatDuration(worstDay.weight)}` : undefined} />
                    <Stat
                      label="Horário mais frequente"
                      value={peakHour ? `${peakHour.value.padStart(2, '0')}h–${String((Number(peakHour.value) + 1) % 24).padStart(2, '0')}h` : '—'}
                      hint={peakHour ? `${peakHour.count} de ${rows.length} começaram nessa hora` : rows.length >= MIN_INCIDENTS_FOR_PATTERN ? 'nenhum horário se repete' : rows.length ? `precisa de ${MIN_INCIDENTS_FOR_PATTERN}+ ${text.many}` : undefined}
                    />
                  </dl>
                </>
              ) : (
                <>
                  {ranking.length === 0 ? (
                    <p className="muted small">Nenhum monitor teve {text.many} no período.</p>
                  ) : (
                    <ol className="ranking">
                      {ranking.map(([id, entry]) => (
                        <li key={id}>
                          <button type="button" className={monitorFilter === id ? 'active' : ''} onClick={() => setMonitorFilter(monitorFilter === id ? null : id)}>
                            <span className="ranking-name">
                              <SeriesMark color={colors.get(id)} size={12} />
                              {names.get(id) ?? 'Monitor removido'}
                            </span>
                            <span className="ranking-value">{formatDuration(entry.time)}</span>
                            <span className={`ranking-bar tone-${kind}`}>
                              <i
                                style={{
                                  width: `${rankingMax ? Math.max(4, (entry.time / rankingMax) * 100) : 0}%`,
                                }}
                              />
                            </span>
                            <small>
                              {plural(entry.count)}
                              {!isOffline && ` · pior ${formatMs(entry.worst)}`}
                            </small>
                          </button>
                        </li>
                      ))}
                    </ol>
                  )}
                </>
              )}
            </div>
          </section>
        </aside>
      </div>

      {opened && openedMonitor && (
        <MonitorHistoryModal
          key={`${opened.monitorId}-${opened.day}`}
          monitor={openedMonitor}
          color={colors.get(openedMonitor.id)}
          initialPeriod={{ kind: 'day', day: opened.day }}
          initialStatus={kind}
          onClose={() => setOpened(null)}
        />
      )}
    </div>
  )
}

interface LanesProps {
  monitors: Monitor[]
  rows: Row[]
  from: number
  to: number
  period: Period
  label: string
  colors: Map<string, string>
  selected: string | null
  onSelect: (id: string) => void
  onOpen: (row: Row) => void
}

function IncidentLanes({ monitors, rows, from, to, period, label, colors, selected, onSelect, onOpen }: LanesProps) {
  const span = Math.max(1, to - from)
  const pct = (t: number) => `${((Math.min(Math.max(t, from), to) - from) / span) * 100}%`
  const range = tickRange(period)
  const step = RANGE_TICK_STEP[range]
  const ticks: number[] = []
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) ticks.push(t)
  const byMonitor = new Map<string, Row[]>()
  for (const r of rows) byMonitor.set(r.monitorId, [...(byMonitor.get(r.monitorId) ?? []), r])
  const ordered = [...monitors].sort((a, b) => (byMonitor.get(b.id)?.length ?? 0) - (byMonitor.get(a.id)?.length ?? 0) || a.name.localeCompare(b.name))

  return (
    <section className="incident-lanes" aria-label={label}>
      <div className="lanes-scroll">
        {ordered.map((m) => (
          <div key={m.id} className={`lane${selected && selected !== m.id ? ' dimmed' : ''}${selected === m.id ? ' selected' : ''}`}>
            <button type="button" className="lane-name" onClick={() => onSelect(m.id)} title={selected === m.id ? 'Mostrar todos' : `Mostrar só ${m.name}`}>
              <SeriesMark color={colors.get(m.id)} size={12} />
              <span>{m.name}</span>
            </button>
            <div className="lane-track">
              {(byMonitor.get(m.id) ?? []).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`lane-bar tone-${r.status}${r.end === null && r.recoveringSince === null ? ' ongoing' : ''}`}
                  style={{
                    left: pct(r.start),
                    width: `max(4px, calc(${pct(incidentEnd(r))} - ${pct(r.start)}))`,
                  }}
                  onClick={() => onOpen(r)}
                  title={`${sentence(r)} · ${formatDuration(incidentDuration(r))}`}
                  aria-label={sentence(r)}
                />
              ))}
            </div>
            <span className="lane-count">{byMonitor.get(m.id)?.length ?? 0}</span>
          </div>
        ))}
      </div>
      <div className="lane lane-axis" aria-hidden="true">
        <span />
        <div className="lane-track">
          {ticks.map((t) => (
            <span key={t} className="lane-tick" style={{ left: pct(t) }}>
              {formatTick(t, range)}
            </span>
          ))}
        </div>
        <span />
      </div>
    </section>
  )
}

function Stat({ label, value, hint, tone, title }: { label: string; value: string; hint?: string; tone?: IncidentKind; title?: string }) {
  return (
    <div title={title}>
      <dt>{label}</dt>
      <dd className={tone ? `tone-${tone}` : ''}>
        {value}
        {hint && <small>{hint}</small>}
      </dd>
    </div>
  )
}
