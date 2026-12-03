import { GraduationCap } from 'lucide-react'
import { formatDateTime, formatMs } from '../lib/format'
import { learningState, type Learning } from '../lib/metrics'
import type { Monitor } from '../types'

type LearningFields = Pick<Monitor, 'slow_after_ms' | 'auto_slow_after_ms' | 'learning_ends_at' | 'learned_slow_after_ms'>

// What learning means for a monitor, for the hover text and the notes.
export function learningDetail(learning: Learning): string {
  const until = `Mapeando o comportamento normal até ${formatDateTime(learning.endsAt)}.`
  if (learning.final === null) {
    return `${until} Ainda há poucas verificações para calcular o normal: vale o limite padrão de ${formatMs(learning.current)}.`
  }
  return `${until} O limite de instabilidade está em ${formatMs(learning.current)} e desce aos poucos até ${formatMs(learning.final)}: picos entre os dois aparecem no gráfico, mas ainda não abrem instabilidade.`
}

export default function LearningTag({ monitor, compact = false }: { monitor: LearningFields; compact?: boolean }) {
  const learning = learningState(monitor)
  if (!learning) return null
  const percent = Math.floor(learning.progress * 100)
  return (
    <span className="learning-tag" title={learningDetail(learning)}>
      <GraduationCap size={12} />
      {compact ? `${percent}%` : `Aprendendo · ${percent}%`}
    </span>
  )
}
