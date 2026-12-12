import { ArrowUpRight, Clock } from 'lucide-react'
import { cn } from '@/lib/cn'
import { formatRelativeTime } from '@/lib/format'
import { SpatialCard } from '@/components/spatial'
import { StatusBadge } from './StatusBadge'
import { TemplateChip } from './TemplateChip'
import type { Project } from './types'

interface ProjectCardProps {
  project: Project
  onClick: () => void
  view?: 'grid' | 'list'
  className?: string
}

export function ProjectCard({
  project,
  onClick,
  view = 'grid',
  className,
}: ProjectCardProps) {
  const isList = view === 'list'

  return (
    <SpatialCard
      tone="card"
      interactive
      maxTilt={isList ? 1.5 : 3.2}
      className={cn(
        'relative group focus-within:ring-2 focus-within:ring-accent-ink/70',
        isList ? 'px-5 py-4' : 'p-5',
        className,
      )}
    >
      <button
        type="button"
        onClick={onClick}
        className={cn(
          'text-left w-full focus:outline-none after:absolute after:inset-0',
          isList && 'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3',
        )}
      >
        <div className={cn(isList ? 'min-w-0 flex-1' : 'w-full')}>
          <div className="flex items-start justify-between gap-2 mb-3">
            <TemplateChip template={project.template} />
            {!isList && <StatusBadge status={project.status} />}
          </div>

          <div className="flex items-center justify-between gap-2 mb-1">
            <h3 className="text-ink-strong font-medium line-clamp-1 group-hover:text-accent-ink transition-colors">
              {project.name}
            </h3>
            <ArrowUpRight
              aria-hidden="true"
              className="size-4 shrink-0 text-ink-muted/60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent-ink"
            />
          </div>

          {project.description && (
            <p
              className={cn(
                'text-ink-muted text-sm',
                isList ? 'line-clamp-1' : 'line-clamp-2 mb-3',
              )}
            >
              {project.description}
            </p>
          )}
        </div>

        <div
          className={cn(
            'flex items-center gap-3 text-ink-muted text-xs',
            isList ? 'shrink-0 sm:pl-4' : 'pt-1',
          )}
        >
          {isList && <StatusBadge status={project.status} />}
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3 h-3" aria-hidden="true" />
            <span>Updated {formatRelativeTime(new Date(project.updatedAt).toISOString())}</span>
          </span>
        </div>
      </button>
    </SpatialCard>
  )
}
