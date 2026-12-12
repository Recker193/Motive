import { Clock } from 'lucide-react'
import { cn } from '@/lib/cn'
import { formatRelativeTime } from '@/lib/format'
import { Card } from '@/components/ui'
import { StatusBadge } from './StatusBadge'
import { TemplateChip } from './TemplateChip'
import type { Project } from './types'

interface ProjectCardProps {
  project: Project
  onClick: () => void
  className?: string
}

export function ProjectCard({ project, onClick, className }: ProjectCardProps) {
  return (
    <Card tone="card" interactive className={cn('relative group', className)}>
      <button
        type="button"
        onClick={onClick}
        className="text-left w-full after:absolute after:inset-0"
      >
        <div className="flex items-start justify-between gap-2 mb-3">
          <TemplateChip template={project.template} />
          <StatusBadge status={project.status} />
        </div>
        <h3 className="text-ink-strong font-medium mb-1 line-clamp-1">{project.name}</h3>
        {project.description && (
          <p className="text-ink-muted text-sm line-clamp-2 mb-3">{project.description}</p>
        )}
        <div className="flex items-center gap-1 text-ink-muted text-xs">
          <Clock className="w-3 h-3" />
          <span>Updated {formatRelativeTime(new Date(project.updatedAt).toISOString())}</span>
        </div>
      </button>
    </Card>
  )
}
