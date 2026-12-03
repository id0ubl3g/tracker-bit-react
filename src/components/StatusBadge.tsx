import { STATUS_LABELS } from '../lib/format'
import type { MonitorStatus } from '../types'

export default function StatusBadge({ status, title }: { status: MonitorStatus; title?: string }) {
  return (
    <span className={`badge status-${status}`} title={title}>
      {STATUS_LABELS[status] ?? status}
    </span>
  )
}
