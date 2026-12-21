import type { ReactNode } from 'react'
import { CircleAlert, Inbox } from 'lucide-react'

export function ProgressIndicator({
  value,
  max = 100,
  label,
}: {
  value?: number
  max?: number
  label: string
}) {
  const bound = Number.isFinite(max) && max > 0 ? max : 100
  const position =
    value === undefined || !Number.isFinite(value) ? undefined : Math.min(bound, Math.max(0, value))
  return <progress aria-label={label} className="ff-progress" max={bound} value={position} />
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string
  description?: string
  icon?: ReactNode
  action?: ReactNode
}) {
  return (
    <section className="ff-state">
      <span className="ff-state-icon" aria-hidden="true">
        {icon ?? <Inbox size={24} />}
      </span>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {action}
    </section>
  )
}

export function ErrorState({
  title = 'Không thể tải dữ liệu',
  description,
  action,
}: {
  title?: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="ff-state ff-state--error" role="alert">
      <span className="ff-state-icon" aria-hidden="true">
        <CircleAlert size={24} />
      </span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  )
}

export function Skeleton({ label = 'Đang tải', rows = 3 }: { label?: string; rows?: number }) {
  const validRows = Number.isFinite(rows) ? Math.max(1, Math.min(10, Math.round(rows))) : 3
  return (
    <div className="ff-skeleton" role="status" aria-label={label} aria-busy="true">
      {Array.from({ length: validRows }, (_, index) => (
        <span key={index} aria-hidden="true" />
      ))}
    </div>
  )
}
