import { cn } from '@/lib/cn'
import type { ProjectStatus } from './types'

interface StatusBadgeProps {
  status: ProjectStatus
  className?: string
}

const STATUS_LABELS: Record<ProjectStatus, string> = {
  draft: 'Draft',
  'in-progress': 'In Progress',
  review: 'Review',
  published: 'Published',
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <span className={cn('eyebrow', className)}>
      {STATUS_LABELS[status]}
    </span>
  )
}
