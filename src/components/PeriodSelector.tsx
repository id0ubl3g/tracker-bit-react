import { useEffect, useRef } from 'react'
import { CalendarDays } from 'lucide-react'
import { RANGE_LABELS } from '../lib/metrics'
import { formatDay, oldestDayISO, PERIOD_RANGES, todayISO, type Period } from '../lib/period'

interface Props {
  value: Period
  onChange: (period: Period) => void
}

export default function PeriodSelector({ value, onChange }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const day = value.kind === 'day' ? value.day : null
  const activeRange = value.kind === 'range' ? value.range : null

  useEffect(() => {
    const strip = scrollRef.current
    const active = strip?.querySelector<HTMLElement>('button.active')
    if (!strip || !active) return
    const offset = active.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft
    strip.scrollTo({ left: offset - strip.clientWidth / 2 + active.offsetWidth / 2, behavior: 'smooth' })
  }, [activeRange])

  return (
    <div className="segmented period-selector" role="radiogroup" aria-label="Período">
      <div
        className="period-scroll"
        ref={scrollRef}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
        }}
      >
        {PERIOD_RANGES.map((range) => {
          const active = activeRange === range
          return (
            <button key={range} type="button" role="radio" aria-checked={active} className={active ? 'active' : ''} onClick={() => onChange({ kind: 'range', range })}>
              {RANGE_LABELS[range]}
            </button>
          )
        })}
      </div>
      <label className={`calendar-btn${day ? ' active' : ''}`} title={day ? 'Trocar o dia' : 'Ver um dia específico'}>
        <CalendarDays size={14} />
        {day && <span>{formatDay(day)}</span>}
        <input
          type="date"
          aria-label="Escolher um dia"
          min={oldestDayISO()}
          max={todayISO()}
          value={day ?? ''}
          onClick={(e) => {
            try {
              e.currentTarget.showPicker()
            } catch {
              return
            }
          }}
          onChange={(e) => e.target.value && onChange({ kind: 'day', day: e.target.value })}
        />
      </label>
    </div>
  )
}
