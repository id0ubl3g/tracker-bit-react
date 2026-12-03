import { useCallback, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { moveId } from '../lib/order'

const MOVE_MS = 200
const EASING = 'cubic-bezier(0.2, 0, 0, 1)'
const EDGE_SLACK = 1

interface DragState {
  id: string
  from: number
  to: number
  startY: number
  rows: { id: string; top: number; height: number; el: HTMLElement }[]
  settling: boolean
}

// Reorders table rows with the pointer (mouse, pen or touch): the row lifts and
// follows the pointer, the other rows slide to open its place, and on release it
// glides into the slot. Any other change of order (arrows, keyboard, polling)
// slides the rows from their old place to the new one.
export function useSortableRows(ids: string[], onReorder: (ids: string[]) => void) {
  const elements = useRef(new Map<string, HTMLElement>())
  const lastTops = useRef(new Map<string, number>())
  const drag = useRef<DragState | null>(null)
  const pendingClear = useRef(false)
  const orderKey = ids.join('|')

  const clearStyles = useCallback(() => {
    for (const el of elements.current.values()) {
      el.style.transition = 'none'
      el.style.transform = ''
      el.classList.remove('lifted')
    }
    document.body.classList.remove('sorting')
  }, [])

  useLayoutEffect(() => {
    if (pendingClear.current) {
      pendingClear.current = false
      clearStyles()
    } else if (!drag.current) {
      for (const [id, el] of elements.current) {
        const before = lastTops.current.get(id)
        const now = el.offsetTop
        if (before === undefined || before === now) continue
        el.style.transition = 'none'
        el.style.transform = `translateY(${before - now}px)`
        el.getBoundingClientRect()
        el.style.transition = `transform ${MOVE_MS}ms ${EASING}`
        el.style.transform = ''
      }
    }
  }, [orderKey, clearStyles])

  // Runs after the effect above on every render, so the next change of order
  // starts from where each row really is (offsetTop ignores transforms).
  useLayoutEffect(() => {
    const tops = new Map<string, number>()
    for (const [id, el] of elements.current) tops.set(id, el.offsetTop)
    lastTops.current = tops
  })

  const rowRef = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (el) elements.current.set(id, el)
      else elements.current.delete(id)
    },
    [],
  )

  // The dragged row stops at the edges of the table, where its center is at
  // most at the middle of the first or last row, so reaching the middle counts.
  function targetIndex(state: DragState, center: number): number {
    let to = state.from
    for (let i = state.from + 1; i < state.rows.length; i++) {
      if (center >= state.rows[i].top + state.rows[i].height / 2 - EDGE_SLACK) to = i
    }
    for (let i = state.from - 1; i >= 0; i--) {
      if (center <= state.rows[i].top + state.rows[i].height / 2 + EDGE_SLACK) to = i
    }
    return to
  }

  function shiftOthers(state: DragState) {
    const h = state.rows[state.from].height
    state.rows.forEach((row, i) => {
      if (i === state.from) return
      const shift = state.from < state.to && i > state.from && i <= state.to ? -h : state.to < state.from && i >= state.to && i < state.from ? h : 0
      row.el.style.transform = shift ? `translateY(${shift}px)` : ''
    })
  }

  function onPointerDown(id: string, e: PointerEvent<HTMLElement>) {
    if (drag.current || (e.pointerType === 'mouse' && e.button !== 0)) return
    const rows = ids.map((rowId) => {
      const el = elements.current.get(rowId) as HTMLElement
      return { id: rowId, top: el.offsetTop, height: el.offsetHeight, el }
    })
    const from = ids.indexOf(id)
    if (from < 0 || rows.some((r) => !r.el)) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id, from, to: from, startY: e.clientY, rows, settling: false }
    for (const row of rows) row.el.style.transition = row.id === id ? 'none' : `transform ${MOVE_MS}ms ${EASING}`
    rows[from].el.classList.add('lifted')
    document.body.classList.add('sorting')
  }

  function onPointerMove(e: PointerEvent<HTMLElement>) {
    const state = drag.current
    if (!state || state.settling) return
    const self = state.rows[state.from]
    const first = state.rows[0]
    const last = state.rows[state.rows.length - 1]
    const minDy = first.top - self.top
    const maxDy = last.top + last.height - self.height - self.top
    const raw = e.clientY - state.startY
    const dy = Math.max(minDy, Math.min(maxDy, raw))
    self.el.style.transform = `translateY(${dy}px)`
    // Pushed against an edge, the row goes first or last whatever the heights.
    const to = raw <= minDy ? 0 : raw >= maxDy ? state.rows.length - 1 : targetIndex(state, self.top + self.height / 2 + dy)
    if (to !== state.to) {
      state.to = to
      shiftOthers(state)
    }
  }

  function finish(commit: boolean) {
    const state = drag.current
    if (!state || state.settling) return
    state.settling = true
    const to = commit ? state.to : state.from
    const self = state.rows[state.from]
    const target = state.rows[to]
    const offset = to > state.from ? target.top + target.height - (self.top + self.height) : target.top - self.top
    if (!commit) {
      state.to = state.from
      shiftOthers(state)
    }
    self.el.style.transition = `transform ${MOVE_MS}ms ${EASING}`
    self.el.style.transform = offset ? `translateY(${offset}px)` : ''
    self.el.classList.remove('lifted')
    window.setTimeout(() => {
      drag.current = null
      const next = moveId(ids, state.id, to)
      if (to !== state.from && next.join('|') !== orderKey) {
        pendingClear.current = true
        onReorder(next)
      } else {
        clearStyles()
      }
    }, MOVE_MS)
  }

  function handleProps(id: string) {
    return {
      onPointerDown: (e: PointerEvent<HTMLElement>) => onPointerDown(id, e),
      onPointerMove,
      onPointerUp: () => finish(true),
      onPointerCancel: () => finish(false),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        const index = ids.indexOf(id)
        const to = index + (e.key === 'ArrowUp' ? -1 : 1)
        if (to >= 0 && to < ids.length) onReorder(moveId(ids, id, to))
      },
    }
  }

  return { rowRef, handleProps }
}
