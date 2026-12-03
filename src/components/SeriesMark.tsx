import { Activity } from 'lucide-react'

interface Props {
  color?: string
  size?: number
  title?: string
}

export default function SeriesMark({ color, size = 14, title }: Props) {
  return (
    <span className="series-mark" style={{ color }} title={title}>
      <Activity size={size} strokeWidth={2.5} aria-hidden="true" />
    </span>
  )
}
