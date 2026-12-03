import { useEffect, useRef } from 'react'

export const POLL_INTERVAL_MS = 60_000

export function usePolling(task: () => Promise<void>, enabled = true, intervalMs = POLL_INTERVAL_MS) {
  const running = useRef(false)
  const lastRun = useRef(0)

  useEffect(() => {
    let timer: number | undefined

    const run = async () => {
      if (running.current) return
      running.current = true
      lastRun.current = Date.now()
      try {
        await task()
      } finally {
        running.current = false
      }
    }

    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer)
      timer = undefined
    }

    const start = () => {
      stop()
      if (!enabled) return
      timer = window.setInterval(() => void run(), intervalMs)
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stop()
        return
      }
      if (enabled && Date.now() - lastRun.current >= intervalMs) void run()
      start()
    }

    void run()
    if (document.visibilityState === 'visible') start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [task, enabled, intervalMs])
}
