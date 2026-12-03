// Swaps two monitors in the saved order and returns the new list of ids.
export function swapIds(ids: string[], a: string, b: string): string[] {
  const next = [...ids]
  const i = next.indexOf(a)
  const j = next.indexOf(b)
  if (i < 0 || j < 0) return ids
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

// Moves a monitor to a new index and returns the new list of ids.
export function moveId(ids: string[], id: string, to: number): string[] {
  const next = ids.filter((x) => x !== id)
  next.splice(Math.max(0, Math.min(next.length, to)), 0, id)
  return next
}
