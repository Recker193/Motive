import { useState, type FormEvent } from 'react'
import { Button, Dialog, Input, Select, Textarea } from '@/components/ui'
import type { MediaAsset, ScriptDocument, WorkflowPriority, WorkflowStageId } from '../types'
import type { CreateWorkflowItemInput } from '../WorkspaceProvider'
import { WORKFLOW_STAGES } from '../workspaceRepository'
import { getTodayIso } from './workflowUtils'

interface CreateWorkflowItemDialogProps {
  open: boolean
  onClose: () => void
  scripts: ScriptDocument[]
  assets: MediaAsset[]
  onCreate: (input: CreateWorkflowItemInput) => void
}

export function CreateWorkflowItemDialog({
  open,
  onClose,
  scripts,
  assets,
  onCreate,
}: CreateWorkflowItemDialogProps) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [stage, setStage] = useState<WorkflowStageId>('planning')
  const [priority, setPriority] = useState<WorkflowPriority>('medium')
  const [assignee, setAssignee] = useState('Alex')
  const [dueDate, setDueDate] = useState(getTodayIso())
  const [startDate, setStartDate] = useState('')
  const [scriptId, setScriptId] = useState('')
  const [mediaAssetId, setMediaAssetId] = useState('')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onCreate({
      title,
      description,
      stage,
      priority,
      assignee,
      dueDate: dueDate || undefined,
      startDate: startDate || undefined,
      scriptId: scriptId || undefined,
      mediaAssetId: mediaAssetId || undefined,
    })
    setTitle('')
    setDescription('')
    setStartDate('')
    setScriptId('')
    setMediaAssetId('')
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New Production Task"
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="create-workflow-task-form" variant="primary" disabled={!title.trim()}>
            Create task
          </Button>
        </div>
      }
    >
      <form id="create-workflow-task-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="new-task-title" className="eyebrow block">
            Task title
          </label>
          <Input
            id="new-task-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Grade A-roll sequence"
            required
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="new-task-desc" className="eyebrow block">
            Description
          </label>
          <Textarea
            id="new-task-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief scope or deliverable details..."
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="new-task-stage" className="eyebrow block">
              Stage
            </label>
            <Select
              id="new-task-stage"
              value={stage}
              onChange={(e) => setStage(e.target.value as WorkflowStageId)}
            >
              {WORKFLOW_STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-task-priority" className="eyebrow block">
              Priority
            </label>
            <Select
              id="new-task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as WorkflowPriority)}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-task-assignee" className="eyebrow block">
              Local Assignee
            </label>
            <Input
              id="new-task-assignee"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              placeholder="Creator name"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="new-task-start" className="eyebrow block">
              Start date (optional)
            </label>
            <Input
              id="new-task-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-task-due" className="eyebrow block">
              Due date
            </label>
            <Input
              id="new-task-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="new-task-script" className="eyebrow block">
              Link Script
            </label>
            <Select
              id="new-task-script"
              value={scriptId}
              onChange={(e) => setScriptId(e.target.value)}
            >
              <option value="">None</option>
              {scripts.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="new-task-asset" className="eyebrow block">
              Link Media Asset
            </label>
            <Select
              id="new-task-asset"
              value={mediaAssetId}
              onChange={(e) => setMediaAssetId(e.target.value)}
            >
              <option value="">None</option>
              {assets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </form>
    </Dialog>
  )
}
