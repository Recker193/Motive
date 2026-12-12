import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileText,
  Flame,
  FolderOpen,
  User,
} from 'lucide-react'
import { Badge } from '@/components/ui'
import type { Project } from '@/features/projects/types'
import { cn } from '@/lib/cn'
import type { MediaAsset, ScriptDocument, WorkflowItem, WorkflowStageId } from '../types'
import { WORKFLOW_STAGES } from '../workspaceRepository'
import {
  PRIORITY_META,
  getChecklistProgress,
  getTaskReadiness,
  isTaskDueSoon,
  isTaskOverdue,
} from './workflowUtils'

interface WorkflowTaskCardProps {
  item: WorkflowItem
  project: Project
  scripts: ScriptDocument[]
  assets: MediaAsset[]
  showStageBadge?: boolean
  onOpen: (itemId: string) => void
  onStageChange: (itemId: string, nextStage: WorkflowStageId) => void
}

export function WorkflowTaskCard({
  item,
  project,
  scripts,
  assets,
  showStageBadge = false,
  onOpen,
  onStageChange,
}: WorkflowTaskCardProps) {
  const isCompleted = item.stage === 'completed'
  const overdue = isTaskOverdue(item)
  const dueSoon = isTaskDueSoon(item)
  const priorityMeta = PRIORITY_META[item.priority]
  const checklist = getChecklistProgress(item)
  const readiness = getTaskReadiness(item, scripts, assets)
  const stageMeta = WORKFLOW_STAGES.find((s) => s.id === item.stage)

  const linkedScript = item.scriptId ? scripts.find((s) => s.id === item.scriptId) : undefined
  const linkedAsset = item.mediaAssetId
    ? assets.find((a) => a.id === item.mediaAssetId)
    : undefined

  const stageIndex = WORKFLOW_STAGES.findIndex((s) => s.id === item.stage)
  const nextStage =
    stageIndex >= 0 && stageIndex < WORKFLOW_STAGES.length - 1
      ? WORKFLOW_STAGES[stageIndex + 1]
      : null

  return (
    <article
      className={cn(
        'rounded-xl border bg-card p-3.5 shadow-soft transition-all duration-150 hover:border-line-strong hover:-translate-y-0.5 space-y-2.5',
        overdue ? 'border-danger/45' : 'border-line',
        isCompleted && 'opacity-85',
      )}
    >
      {/* Priority & Deadline Row */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={priorityMeta.tone}>
            {item.priority === 'urgent' && <Flame className="size-3" aria-hidden="true" />}
            {priorityMeta.label}
          </Badge>
          {showStageBadge && stageMeta && (
            <Badge tone="neutral">{stageMeta.shortLabel}</Badge>
          )}
        </div>

        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.6875rem] font-medium',
            overdue
              ? 'bg-danger/12 text-danger'
              : dueSoon
                ? 'bg-warning/12 text-warning'
                : 'text-ink-muted',
          )}
        >
          {overdue ? (
            <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
          ) : (
            <Clock className="size-3 shrink-0" aria-hidden="true" />
          )}
          <span>{overdue ? `Overdue · ${item.dueLabel}` : item.dueLabel}</span>
        </span>
      </div>

      {/* Title & Description */}
      <button
        type="button"
        onClick={() => onOpen(item.id)}
        className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70 rounded"
      >
        <h3
          className={cn(
            'text-sm font-medium text-ink-strong hover:text-accent-ink transition-colors',
            isCompleted && 'line-through text-ink-muted',
          )}
        >
          {item.title}
        </h3>
        {item.description && (
          <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{item.description}</p>
        )}
      </button>

      {/* Checklist Progress */}
      {checklist.total > 0 && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[0.6875rem] text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <CheckSquare className="size-3" aria-hidden="true" />
              Checklist
            </span>
            <span className="font-mono">
              {checklist.completed}/{checklist.total}
            </span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-sunken">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-300',
                checklist.pct === 100 ? 'bg-success' : 'bg-accent',
              )}
              style={{ width: `${checklist.pct}%` }}
            />
          </div>
        </div>
      )}

      {/* Linked Entities & Readiness Advisory */}
      {(linkedScript || linkedAsset || (!readiness.ready && !isCompleted)) && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {linkedScript && (
            <Link
              to={`/app/projects/${project.id}/scripts?script=${linkedScript.id}`}
              className="inline-flex items-center gap-1 rounded-md border border-line bg-sunken px-2 py-0.5 text-[0.6875rem] text-ink-muted hover:border-accent-ink hover:text-accent-ink transition-colors"
            >
              <FileText className="size-3" aria-hidden="true" />
              <span className="truncate max-w-[120px]">{linkedScript.title}</span>
            </Link>
          )}
          {linkedAsset && (
            <Link
              to={`/app/projects/${project.id}/media?asset=${linkedAsset.id}`}
              className="inline-flex items-center gap-1 rounded-md border border-line bg-sunken px-2 py-0.5 text-[0.6875rem] text-ink-muted hover:border-accent-ink hover:text-accent-ink transition-colors"
            >
              <FolderOpen className="size-3" aria-hidden="true" />
              <span className="truncate max-w-[120px]">{linkedAsset.name}</span>
            </Link>
          )}
          {!readiness.ready && !isCompleted && (
            <span
              title={readiness.warnings.join('; ')}
              className="inline-flex items-center gap-1 rounded-md border border-warning/35 bg-warning/10 px-1.5 py-0.5 text-[0.6875rem] text-warning"
            >
              <AlertTriangle className="size-3" aria-hidden="true" />
              <span>{readiness.warnings.length} note{readiness.warnings.length > 1 ? 's' : ''}</span>
            </span>
          )}
        </div>
      )}

      {/* Footer: Assignee & Stage Transition */}
      <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2 text-xs">
        <span className="inline-flex items-center gap-1 text-ink-muted truncate">
          <User className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{item.assignee}</span>
        </span>
        {nextStage ? (
          <button
            type="button"
            onClick={() => onStageChange(item.id, nextStage.id)}
            className="inline-flex items-center gap-1 shrink-0 font-medium text-accent-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70 rounded"
          >
            <span>To {nextStage.shortLabel}</span>
            <ArrowRight className="size-3" aria-hidden="true" />
          </button>
        ) : (
          <span className="inline-flex items-center gap-1 text-success font-medium shrink-0">
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
            Done
          </span>
        )}
      </div>
    </article>
  )
}
