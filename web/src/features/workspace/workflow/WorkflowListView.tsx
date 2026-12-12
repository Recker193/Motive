import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Clock,
  Flame,
  User,
} from 'lucide-react'
import { Badge, Card, Select } from '@/components/ui'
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

interface WorkflowListViewProps {
  items: WorkflowItem[]
  scripts: ScriptDocument[]
  assets: MediaAsset[]
  onOpen: (itemId: string) => void
  onStageChange: (itemId: string, nextStage: WorkflowStageId) => void
}

export function WorkflowListView({
  items,
  scripts,
  assets,
  onOpen,
  onStageChange,
}: WorkflowListViewProps) {
  return (
    <Card className="overflow-hidden">
      <div className="divide-y divide-line">
        {items.map((item) => {
          const isCompleted = item.stage === 'completed'
          const overdue = isTaskOverdue(item)
          const dueSoon = isTaskDueSoon(item)
          const priorityMeta = PRIORITY_META[item.priority]
          const checklist = getChecklistProgress(item)
          const readiness = getTaskReadiness(item, scripts, assets)

          return (
            <div
              key={item.id}
              className={cn(
                'flex flex-col gap-3 p-4 transition-colors hover:bg-panel/60 sm:flex-row sm:items-center sm:justify-between',
                overdue && 'bg-danger/[0.03]',
              )}
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={priorityMeta.tone}>
                    {item.priority === 'urgent' && <Flame className="size-3" aria-hidden="true" />}
                    {priorityMeta.label}
                  </Badge>

                  {overdue && (
                    <Badge tone="danger">
                      <AlertTriangle className="size-3" aria-hidden="true" />
                      Overdue
                    </Badge>
                  )}

                  {!overdue && dueSoon && !isCompleted && (
                    <Badge tone="warning">Due soon</Badge>
                  )}

                  {isCompleted ? (
                    <Badge tone="success">
                      <CheckCircle2 className="size-3" aria-hidden="true" />
                      Completed
                    </Badge>
                  ) : !readiness.ready ? (
                    <Badge tone="warning">
                      <AlertTriangle className="size-3" aria-hidden="true" />
                      {readiness.warnings.length} readiness note{readiness.warnings.length > 1 ? 's' : ''}
                    </Badge>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => onOpen(item.id)}
                  className="block text-left focus-visible:outline-none focus-visible:underline"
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
                    <p className="text-xs text-ink-muted line-clamp-1 mt-0.5">
                      {item.description}
                    </p>
                  )}
                </button>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1">
                    <User className="size-3" aria-hidden="true" />
                    {item.assignee}
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1',
                      overdue && 'text-danger font-medium',
                    )}
                  >
                    <Clock className="size-3" aria-hidden="true" />
                    {item.dueLabel}
                  </span>
                  {checklist.total > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <CheckSquare className="size-3" aria-hidden="true" />
                      {checklist.completed}/{checklist.total} ({checklist.pct}%)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 sm:w-44 shrink-0">
                <Select
                  aria-label={`Stage for ${item.title}`}
                  value={item.stage}
                  onChange={(e) => onStageChange(item.id, e.target.value as WorkflowStageId)}
                  className="h-9 text-xs"
                >
                  {WORKFLOW_STAGES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}
