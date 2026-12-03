import { useEffect, useState } from 'react'
import logo from '../assets/logo.png'
import { monitorsReady } from '../hooks/useMonitors'

const MIN_VISIBLE_MS = 900
const MAX_WAIT_MS = 8000
const FADE_MS = 350

type Phase = 'loading' | 'done' | 'leaving' | 'gone'

export default function Splash() {
  const [phase, setPhase] = useState<Phase>('loading')

  useEffect(() => {
    let cancelled = false
    const timers: number[] = []
    const wait = (ms: number) => new Promise<void>((resolve) => timers.push(window.setTimeout(resolve, ms)))
    void Promise.race([Promise.all([monitorsReady, wait(MIN_VISIBLE_MS)]), wait(MAX_WAIT_MS)])
      .then(() => {
        if (cancelled) return
        setPhase('done')
        return wait(220)
      })
      .then(() => {
        if (cancelled) return
        setPhase('leaving')
        return wait(FADE_MS)
      })
      .then(() => {
        if (!cancelled) setPhase('gone')
      })
    return () => {
      cancelled = true
      timers.forEach((t) => window.clearTimeout(t))
    }
  }, [])

  if (phase === 'gone') return null

  return (
    <div className={`splash ${phase}`} role="status" aria-label="Carregando o TrackerBit">
      <img src={logo} alt="" className="splash-logo" width={72} height={72} />
      <span className="splash-bar">
        <i />
      </span>
    </div>
  )
}
