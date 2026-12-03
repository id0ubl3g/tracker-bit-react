import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUp } from 'lucide-react'

interface Props<T> {
  items: T[]
  rowHeight: number
  overscan?: number
  head: ReactNode
  getKey: (item: T) => string
  renderRow: (item: T) => ReactNode
  empty: ReactNode
  columns: number
}

export default function VirtualTable<T>({ items, rowHeight, overscan = 50, head, getKey, renderRow, empty, columns }: Props<T>) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewport, setViewport] = useState(0)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setViewport(el.clientHeight))
    observer.observe(el)
    setViewport(el.clientHeight)
    return () => observer.disconnect()
  }, [items.length === 0])

  const firstVisible = Math.floor(scrollTop / rowHeight)
  const visibleCount = Math.ceil(viewport / rowHeight)
  const start = Math.max(0, firstVisible - overscan)
  const end = Math.min(items.length, firstVisible + visibleCount + overscan)
  const shownFrom = items.length ? Math.min(items.length, firstVisible + 1) : 0
  const shownTo = Math.min(items.length, firstVisible + Math.max(1, visibleCount - 1))

  return (
    <>
      <div className="modal-table virtual" ref={scrollRef} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
        {items.length === 0 ? (
          empty
        ) : (
          <table className="history-table">
            <thead>{head}</thead>
            <tbody>
              {start > 0 && (
                <tr className="spacer" aria-hidden="true">
                  <td colSpan={columns} style={{ height: start * rowHeight }} />
                </tr>
              )}
              {items.slice(start, end).map((item) => (
                <Fragment key={getKey(item)}>{renderRow(item)}</Fragment>
              ))}
              {end < items.length && (
                <tr className="spacer" aria-hidden="true">
                  <td colSpan={columns} style={{ height: (items.length - end) * rowHeight }} />
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
      <footer className="modal-pager end">
        <div className="pager-controls">
          {items.length > 0 && (
            <span className="muted small mono-num">
              {shownFrom}–{shownTo} de {items.length}
            </span>
          )}
          <button
            className="btn ghost small"
            disabled={scrollTop === 0}
            onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            <ArrowUp size={13} /> Topo
          </button>
        </div>
      </footer>
    </>
  )
}

