import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  FileText,
  FolderOpen,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { Badge, Button, Dialog, Input, Select, Textarea, buttonClasses } from '@/components/ui'
import type { Project } from '@/features/projects/types'
import { cn } from '@/lib/cn'
import { formatRelativeTime } from '@/lib/format'
import type {
  MediaAsset,
  ScriptDocument,
  WorkflowItem,
  WorkflowPriority,
  WorkflowStageId,
} from '../types'
import { WORKFLOW_STAGES } from '../workspaceRepository'
import {
  PRIORITY_META,
  getChecklistProgress,
  getTaskReadiness,
  isTaskOverdue,
} from './workflowUtils'

interface WorkflowItemDialogProps {
  item: WorkflowItem | null
  project: Project
  scripts: ScriptDocument[]
  assets: MediaAsset[]
  onClose: () => void
  onUpdate: (
    itemId: string,
    patch: Partial<
      Pick<
        WorkflowItem,
        | 'title'
        | 'description'
        | 'notes'
        | 'stage'
        | 'priority'
        | 'assignee'
        | 'dueDate'
        | 'startDate'
        | 'scriptId'
        | 'mediaAssetId'
        | 'checklist'
      >
    >,
    activityAction?: string,
  ) => void
  onDelete: (itemId: string) => void
}

export function WorkflowItemDialog({
  item,
  project,
  scripts,
  assets,
  onClose,
  onUpdate,
  onDelete,
}: WorkflowItemDialogProps) {
  const [newCheckText, setNewCheckText] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (!item) return null

  const linkedScript = item.scriptId ? scripts.find((s) => s.id === item.scriptId) ?? null : null
  const linkedScriptWords = linkedScript
    ? linkedScript.content.trim().split(/\s+/).filter(Boolean).length
    : 0
  const linkedAsset = item.mediaAssetId
    ? assets.find((a) => a.id === item.mediaAssetId) ?? null
    : null

  const overdue = isTaskOverdue(item)
  const checklist = getChecklistProgress(item)
  const readiness = getTaskReadiness(item, scripts, assets)
  const priorityMeta = PRIORITY_META[item.priority]

  const handleAddCheck = () => {
    const trimmed = newCheckText.trim()
    if (!trimmed) return
    const nextChecklist = [
      ...item.checklist,
      { id: `${item.id}-chk-${Date.now()}`, text: trimmed, completed: false },
    ]
    onUpdate(item.id, { checklist: nextChecklist }, 'updated checklist on')
    setNewCheckText('')
  }

  const handleToggleCheck = (checkId: string) => {
    const nextChecklist = item.checklist.map((c) =>
      c.id === checkId ? { ...c, completed: !c.completed } : c,
    )
    onUpdate(item.id, { checklist: nextChecklist }, 'updated checklist on')
  }

  const handleEditCheckText = (checkId: string, text: string) => {
    const nextChecklist = item.checklist.map((c) => (c.id === checkId ? { ...c, text } : c))
    onUpdate(item.id, { checklist: nextChecklist })
  }

  const handleRemoveCheck = (checkId: string) => {
    const nextChecklist = item.checklist.filter((c) => c.id !== checkId)
    onUpdate(item.id, { checklist: nextChecklist }, 'updated checklist on')
  }

  const handleClose = () => {
    setConfirmDelete(false)
    setNewCheckText('')
    onClose()
  }

  return (
    <Dialog
      open={Boolean(item)}
      onClose={handleClose}
      title="Task Details"
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    onDelete(item.id)
                    handleClose()
                  }}
                >
                  Confirm delete
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="size-4" aria-hidden="true" />
                Delete task
              </Button>
            )}
          </div>
          <Button variant="secondary" onClick={handleClose}>
            Done
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Status & Readiness Badges */}
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={priorityMeta.tone}>{priorityMeta.label} priority</Badge>
          {overdue && <Badge tone="danger">Overdue</Badge>}
          {item.stage === 'completed' ? (
            <Badge tone="success">
              <CheckCircle2 className="size-3 mr-1" aria-hidden="true" />
              Completed
            </Badge>
          ) : readiness.ready ? (
            <Badge tone="success">Ready</Badge>
          ) : (
            <Badge tone="warning">
              <AlertTriangle className="size-3 mr-1" aria-hidden="true" />
              Needs attention
            </Badge>
          )}
          <span className="ml-auto text-xs text-ink-muted">
            Updated {formatRelativeTime(new Date(item.updatedAt).toISOString())}
          </span>
        </div>

        {/* Readiness Advisory Warnings */}
        {!readiness.ready && item.stage !== 'completed' && (
          <div className="rounded-xl border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-xs text-ink-strong space-y-1">
            <p className="font-medium flex items-center gap-1.5">
              <AlertTriangle className="size-3.5 text-warning" aria-hidden="true" />
              Production readiness notes (advisory)
            </p>
            <ul className="list-disc pl-5 text-ink-muted">
              {readiness.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Title & Description */}
        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="detail-task-title" className="eyebrow block">
              Title
            </label>
            <Input
              id="detail-task-title"
              value={item.title}
              onChange={(e) => onUpdate(item.id, { title: e.target.value })}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="detail-task-desc" className="eyebrow block">
              Description
            </label>
            <Textarea
              id="detail-task-desc"
              rows={2}
              value={item.description}
              onChange={(e) => onUpdate(item.id, { description: e.target.value })}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="detail-task-notes" className="eyebrow block">
              Production Notes
            </label>
            <Textarea
              id="detail-task-notes"
              rows={2}
              value={item.notes ?? ''}
              placeholder="Camera, timing, or review notes..."
              onChange={(e) => onUpdate(item.id, { notes: e.target.value })}
            />
          </div>
        </div>

        {/* Stage, Priority, Assignee */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label htmlFor="workflow-stage-select" className="eyebrow block">
              Stage
            </label>
            <Select
              id="workflow-stage-select"
              value={item.stage}
              onChange={(e) =>
                onUpdate(
                  item.id,
                  { stage: e.target.value as WorkflowStageId },
                  `moved to ${e.target.value}:`,
                )
              }
            >
              {WORKFLOW_STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <label htmlFor="workflow-priority-select" className="eyebrow block">
              Priority
            </label>
            <Select
              id="workflow-priority-select"
              value={item.priority}
              onChange={(e) =>
                onUpdate(
                  item.id,
                  { priority: e.target.value as WorkflowPriority },
                  `set priority to ${e.target.value} on`,
                )
              }
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>

          <div className="space-y-1">
            <label htmlFor="workflow-assignee-input" className="eyebrow block">
              Local Assignee
            </label>
            <Input
              id="workflow-assignee-input"
              value={item.assignee}
              onChange={(e) => onUpdate(item.id, { assignee: e.target.value })}
              placeholder="Creator name"
            />
          </div>
        </div>

        {/* Dates */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="workflow-start-date" className="eyebrow block">
              Start date
            </label>
            <Input
              id="workflow-start-date"
              type="date"
              value={item.startDate ?? ''}
              onChange={(e) => onUpdate(item.id, { startDate: e.target.value || undefined })}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="workflow-due-date" className="eyebrow block">
              Due date
            </label>
            <Input
              id="workflow-due-date"
              type="date"
              value={item.dueDate ?? ''}
              onChange={(e) =>
                onUpdate(
                  item.id,
                  { dueDate: e.target.value || undefined },
                  'updated due date on',
                )
              }
            />
          </div>
        </div>

        {/* Checklist Section */}
        <div className="rounded-xl border border-line bg-panel/50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="eyebrow">Checklist</span>
            <span className="font-mono text-xs text-ink-muted">
              {checklist.completed}/{checklist.total} ({checklist.pct}%)
            </span>
          </div>

          {checklist.total > 0 && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-sunken">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{ width: `${checklist.pct}%` }}
              />
            </div>
          )}

          <ul className="space-y-2">
            {item.checklist.map((entry) => (
              <li key={entry.id} className="flex items-center gap-2">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={entry.completed}
                  aria-label={`Toggle ${entry.text}`}
                  onClick={() => handleToggleCheck(entry.id)}
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                    entry.completed
                      ? 'border-accent bg-accent text-accent-contrast'
                      : 'border-line-strong bg-card hover:border-accent-ink',
                  )}
                >
                  {entry.completed && <Check className="size-3.5" aria-hidden="true" />}
                </button>
                <Input
                  value={entry.text}
                  onChange={(e) => handleEditCheckText(entry.id, e.target.value)}
                  aria-label="Checklist item text"
                  className={cn(
                    'h-8 flex-1 text-sm',
                    entry.completed && 'line-through text-ink-muted',
                  )}
                />
                <button
                  type="button"
                  onClick={() => handleRemoveCheck(entry.id)}
                  aria-label={`Remove ${entry.text}`}
                  className="rounded p-1 text-ink-muted hover:text-danger transition-colors"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>

          <div className="flex items-center gap-2">
            <Input
              value={newCheckText}
              onChange={(e) => setNewCheckText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleAddCheck()
                }
              }}
              placeholder="Add checklist item..."
              aria-label="New checklist item"
              className="h-9 text-sm"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAddCheck}
              disabled={!newCheckText.trim()}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add
            </Button>
          </div>
        </div>

        {/* Linked Script & Media */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-line bg-panel/50 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="workflow-script-select" className="eyebrow">
                Linked Script
              </label>
              {linkedScript && (
                <Link
                  to={`/app/projects/${project.id}/scripts?script=${linkedScript.id}`}
                  onClick={handleClose}
                  className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                >
                  <FileText className="size-3.5" aria-hidden="true" />
                  {linkedScriptWords}w
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
            <Select
              id="workflow-script-select"
              value={item.scriptId ?? ''}
              onChange={(e) =>
                onUpdate(item.id, { scriptId: e.target.value || undefined })
              }
            >
              <option value="">No linked script</option>
              {scripts.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </Select>
          </div>

          <div className="rounded-xl border border-line bg-panel/50 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="workflow-asset-select" className="eyebrow">
                Linked Media
              </label>
              {linkedAsset && (
                <Link
                  to={`/app/projects/${project.id}/media?asset=${linkedAsset.id}`}
                  onClick={handleClose}
                  className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                >
                  <FolderOpen className="size-3.5" aria-hidden="true" />
                  Open
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
            <Select
              id="workflow-asset-select"
              value={item.mediaAssetId ?? ''}
              onChange={(e) =>
                onUpdate(item.id, { mediaAssetId: e.target.value || undefined })
              }
            >
              <option value="">No linked media</option>
              {assets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
