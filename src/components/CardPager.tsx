import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

interface Props<T> {
  items: T[]
  pageSize: number
  title: ReactNode
  getKey: (item: T) => string
  render: (item: T) => ReactNode
  focusKey?: string | null
}

const DRAG_THRESHOLD = 6

export default function CardPager<T>({ items, pageSize, title, getKey, render, focusKey }: Props<T>) {
  const stripRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null)
  const [page, setPage] = useState(0)

  const pages: T[][] = []
  for (let i = 0; i < items.length; i += pageSize) pages.push(items.slice(i, i + pageSize))

  useEffect(() => {
    if (page > pages.length - 1) goTo(Math.max(0, pages.length - 1))
  })

  const focusIndex = focusKey ? items.findIndex((item) => getKey(item) === focusKey) : -1
  useEffect(() => {
    if (focusIndex >= 0) goTo(Math.floor(focusIndex / pageSize))
  }, [focusIndex, pageSize])

  function goTo(index: number) {
    const strip = stripRef.current
    if (!strip) return
    const target = Math.max(0, Math.min(pages.length - 1, index))
    strip.scrollTo({ left: target * strip.clientWidth, behavior: 'smooth' })
    setPage(target)
  }

  function handleScroll() {
    const strip = stripRef.current
    if (!strip || drag.current) return
    setPage(Math.round(strip.scrollLeft / Math.max(1, strip.clientWidth)))
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse' || e.button !== 0 || pages.length < 2) return
    drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false }
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    const state = drag.current
    if (!state) return
    const dx = e.clientX - state.x
    if (!state.moved && Math.abs(dx) < DRAG_THRESHOLD) return
    if (!state.moved) {
      state.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
      e.currentTarget.classList.add('dragging')
    }
    e.currentTarget.scrollLeft = state.left - dx
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    const state = drag.current
    drag.current = null
    if (!state?.moved) return
    e.currentTarget.classList.remove('dragging')
    const dx = e.clientX - state.x
    const width = e.currentTarget.clientWidth
    const start = Math.round(state.left / width)
    goTo(Math.abs(dx) > width / 6 ? start + (dx < 0 ? 1 : -1) : start)
    const block = (click: MouseEvent) => {
      click.stopPropagation()
      click.preventDefault()
    }
    window.addEventListener('click', block, { capture: true, once: true })
    window.setTimeout(() => window.removeEventListener('click', block, { capture: true }), 0)
  }

  return (
    <section className="perf-section">
      <header className="perf-section-head">
        <h2 className="section-title">{title}</h2>
        {pages.length > 1 && (
          <div className="pager-nav" aria-label="Páginas de monitores">
            <span className="muted small">
              {page * pageSize + 1}–{Math.min(items.length, (page + 1) * pageSize)} de {items.length}
            </span>
            <button type="button" className="icon-btn" onClick={() => goTo(page - 1)} disabled={page === 0} aria-label="Página anterior">
              <ChevronLeft size={16} />
            </button>
            {pages.map((_, i) => (
              <button key={i} type="button" className={`pager-dot${i === page ? ' active' : ''}`} onClick={() => goTo(i)} aria-label={`Página ${i + 1}`} aria-current={i === page} />
            ))}
            <button type="button" className="icon-btn" onClick={() => goTo(page + 1)} disabled={page >= pages.length - 1} aria-label="Próxima página">
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </header>
      <div
        className="card-strip"
        ref={stripRef}
        onScroll={handleScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {pages.map((group, i) => (
          <div className="card-page" key={i} aria-hidden={i !== page} style={{ gridTemplateColumns: `repeat(${pageSize}, minmax(0, 1fr))` }}>
            {group.map((item) => (
              <div className="card-slot" key={getKey(item)}>
                {render(item)}
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
