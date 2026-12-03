import type { CSSProperties } from 'react'

function Sk({ w, h = 12, round, style }: { w?: number | string; h?: number | string; round?: boolean; style?: CSSProperties }) {
  return <span className={`sk${round ? ' round' : ''}`} style={{ width: w, height: h, ...style }} />
}

export function DashboardSkeleton() {
  return (
    <div className="dashboard skeleton-page" aria-busy="true" aria-label="Carregando o dashboard">
      <section className="panel chart-panel">
        <div className="sk-row spread">
          <div className="sk-stack">
            <Sk w={130} h={14} />
            <Sk w={170} h={9} />
          </div>
          <Sk w={320} h={30} />
        </div>
        <div className="sk-row">
          {[60, 96, 104, 130, 70, 112, 104].map((w, i) => (
            <Sk key={i} w={w} h={18} />
          ))}
        </div>
        <Sk w="100%" h="auto" style={{ flex: '1 1 auto', minHeight: 180 }} />
      </section>
      <div className="sk-cards-head">
        <Sk w={160} h={14} />
        <Sk w={90} h={10} />
      </div>
      <div className="sk-cards">
        {[0, 1, 2].map((i) => (
          <div key={i} className="perf-card">
            <div className="sk-row spread">
              <Sk w={120} h={13} />
              <Sk w={48} h={11} />
            </div>
            <Sk w="70%" h={10} />
            <div className="sk-row">
              <Sk w={60} h={22} />
              <Sk w={60} h={22} />
              <Sk w={60} h={22} />
            </div>
            <Sk w="100%" h="auto" style={{ flex: '1 1 auto', minHeight: 40 }} />
          </div>
        ))}
      </div>
    </div>
  )
}

export function IncidentsSkeleton() {
  return (
    <div className="incidents-page skeleton-page" aria-busy="true" aria-label="Carregando">
      <div className="status-banner sk-banner">
        <Sk w={38} h={38} round />
        <div className="sk-stack" style={{ flex: 1 }}>
          <Sk w={180} h={14} />
          <Sk w={260} h={10} />
        </div>
        <Sk w={320} h={30} />
      </div>
      <section className="incident-lanes">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="sk-row sk-lane">
            <Sk w={110} h={10} />
            <Sk w="100%" h={10} style={{ flex: 1 }} />
          </div>
        ))}
      </section>
      <div className="incidents-body">
        <section className="incident-feed">
          <div className="sk-row sk-feed-head">
            <Sk w={60} h={14} />
            <Sk w={100} h={14} />
            <Sk w={84} h={14} />
          </div>
          <div className="sk-stack sk-feed">
            <Sk w={70} h={9} />
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="sk-card">
                <Sk w={22} h={22} />
                <div className="sk-stack" style={{ flex: 1 }}>
                  <Sk w={200} h={11} />
                  <Sk w={140} h={9} />
                </div>
                <div className="sk-stack end">
                  <Sk w={110} h={10} />
                  <Sk w={90} h={9} />
                </div>
              </div>
            ))}
          </div>
        </section>
        <aside className="incident-side">
          <section className="side-block side-tabs-card">
            <div className="sk-row sk-feed-head">
              <Sk w={56} h={12} />
              <Sk w={90} h={12} />
            </div>
            <div className="sk-stack sk-side">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                <div key={i} className="sk-row spread">
                  <Sk w={100} h={10} />
                  <Sk w={44} h={12} />
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}
