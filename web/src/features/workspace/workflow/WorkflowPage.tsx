import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  AlertTriangle,
  Calendar,
  Kanban,
  List,
  Plus,
  RotateCcw,
} from 'lucide-react'
import {
  Button,
  Card,
  EmptyState,
  SegmentedControl,
  Select,
  type SegmentedOption,
} from '@/components/ui'
import { cn } from '@/lib/cn'
import { MOTION_SPRING, useMotionEnabled } from '@/lib/motion'
import { useToast } from '@/providers/ToastProvider'
import { useWorkspace } from '../WorkspaceProvider'
import { WORKFLOW_STAGES } from '../workspaceRepository'
import type { WorkflowItem, WorkflowPriority, WorkflowStageId } from '../types'
import { CreateWorkflowItemDialog } from './CreateWorkflowItemDialog'
import { WorkflowCalendarView } from './WorkflowCalendarView'
import { WorkflowItemDialog } from './WorkflowItemDialog'
import { WorkflowListView } from './WorkflowListView'
import { WorkflowTaskCard } from './WorkflowTaskCard'
import {
  PRIORITY_ORDER,
  getTaskReadiness,
  getTodayIso,
  isTaskDueSoon,
  isTaskOverdue,
} from './workflowUtils'

type WorkflowViewMode = 'board' | 'list' | 'attention' | 'calendar'
type StatusFilter = 'all' | 'active' | 'completed' | 'overdue' | 'due-soon' | 'no-date'
type SortKey = 'priority' | 'dueDate' | 'updatedAt' | 'createdAt' | 'title'

const VIEW_OPTIONS: SegmentedOption<WorkflowViewMode>[] = [
  { value: 'board', label: 'Stages', icon: <Kanban className="size-3.5" /> },
  { value: 'list', label: 'List', icon: <List className="size-3.5" /> },
  { value: 'attention', label: 'Attention', icon: <AlertTriangle className="size-3.5" /> },
  { value: 'calendar', label: 'Calendar', icon: <Calendar className="size-3.5" /> },
]

function isValidView(v: string | null): v is WorkflowViewMode {
  return v === 'board' || v === 'list' || v === 'attention' || v === 'calendar'
}

function isValidStatus(v: string | null): v is StatusFilter {
  return (
    v === 'all' ||
    v === 'active' ||
    v === 'completed' ||
    v === 'overdue' ||
    v === 'due-soon' ||
    v === 'no-date'
  )
}

function isValidStage(v: string | null): v is WorkflowStageId {
  return WORKFLOW_STAGES.some((s) => s.id === v)
}

export function WorkflowPage() {
  const {
    project,
    data,
    createWorkflowItem,
    updateWorkflowStage,
    updateWorkflowItem,
    deleteWorkflowItem,
  } = useWorkspace()
  const { toast } = useToast()
  const motionEnabled = useMotionEnabled()
  const [searchParams, setSearchParams] = useSearchParams()

  const initialView = searchParams.get('view')
  const initialStage = searchParams.get('stage')
  const initialStatus = searchParams.get('status')

  const [view, setView] = useState<WorkflowViewMode>(
    isValidView(initialView) ? initialView : 'board',
  )
  const [stageFilter, setStageFilter] = useState<'all' | WorkflowStageId>(
    isValidStage(initialStage) ? initialStage : 'all',
  )
  const [priorityFilter, setPriorityFilter] = useState<'all' | WorkflowPriority>('all')
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    isValidStatus(initialStatus) ? initialStatus : 'all',
  )
  const [sortBy, setSortBy] = useState<SortKey>('priority')
  const [createOpen, setCreateOpen] = useState(() => searchParams.get('new') === '1')

  const itemParamId = searchParams.get('item')
  const activeItem = data.workflowItems.find((i) => i.id === itemParamId) ?? null

  const openItem = (id: string) => {
    const next = new URLSearchParams(searchParams)
    next.set('item', id)
    setSearchParams(next, { replace: true })
  }

  const closeItem = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('item')
    setSearchParams(next, { replace: true })
  }

  const todayIso = getTodayIso()

  const assignees = useMemo(() => {
    const set = new Set<string>()
    for (const item of data.workflowItems) {
      if (item.assignee.trim()) set.add(item.assignee.trim())
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [data.workflowItems])

  const requiresAttention = useMemo(() => {
    const ids = new Set<string>()
    for (const item of data.workflowItems) {
      if (item.stage === 'completed') continue
      const overdue = isTaskOverdue(item, todayIso)
      const dueSoon = isTaskDueSoon(item, todayIso)
      const highPriority = item.priority === 'urgent' || item.priority === 'high'
      const readiness = getTaskReadiness(item, data.scripts, data.assets)
      if (overdue || dueSoon || highPriority || !readiness.ready) {
        ids.add(item.id)
      }
    }
    return ids
  }, [data.assets, data.scripts, data.workflowItems, todayIso])

  const filteredAndSortedItems = useMemo(() => {
    const filtered = data.workflowItems.filter((item) => {
      if (view === 'attention' && !requiresAttention.has(item.id)) return false
      if (stageFilter !== 'all' && item.stage !== stageFilter) return false
      if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false
      if (assigneeFilter !== 'all' && item.assignee !== assigneeFilter) return false

      if (statusFilter === 'active' && item.stage === 'completed') return false
      if (statusFilter === 'completed' && item.stage !== 'completed') return false
      if (statusFilter === 'overdue' && !isTaskOverdue(item, todayIso)) return false
      if (statusFilter === 'due-soon' && !isTaskDueSoon(item, todayIso)) return false
      if (statusFilter === 'no-date' && Boolean(item.dueDate)) return false

      return true
    })

    return filtered.slice().sort((a, b) => {
      switch (sortBy) {
        case 'priority': {
          const diff = PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority]
          if (diff !== 0) return diff
          return (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31')
        }
        case 'dueDate': {
          const da = a.dueDate ?? '9999-12-31'
          const db = b.dueDate ?? '9999-12-31'
          if (da !== db) return da.localeCompare(db)
          return PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority]
        }
        case 'updatedAt':
          return b.updatedAt - a.updatedAt
        case 'createdAt':
          return b.createdAt - a.createdAt
        case 'title':
          return a.title.localeCompare(b.title)
      }
    })
  }, [
    assigneeFilter,
    data.workflowItems,
    priorityFilter,
    requiresAttention,
    sortBy,
    stageFilter,
    statusFilter,
    todayIso,
    view,
  ])

  const hasActiveFilters =
    stageFilter !== 'all' ||
    priorityFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    statusFilter !== 'all'

  const resetFilters = () => {
    setStageFilter('all')
    setPriorityFilter('all')
    setAssigneeFilter('all')
    setStatusFilter('all')
  }

  const completedCount = data.workflowItems.filter((i) => i.stage === 'completed').length
  const totalCount = data.workflowItems.length
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0
  const overdueCount = data.workflowItems.filter((i) => isTaskOverdue(i, todayIso)).length

  const visibleStages = useMemo(() => {
    if (stageFilter === 'all') return WORKFLOW_STAGES
    return WORKFLOW_STAGES.filter((s) => s.id === stageFilter)
  }, [stageFilter])

  const handleStageChange = (itemId: string, nextStage: WorkflowStageId) => {
    updateWorkflowStage(itemId, nextStage)
    const stageMeta = WORKFLOW_STAGES.find((s) => s.id === nextStage)
    toast('Workflow stage updated', {
      description: `Moved to ${stageMeta?.label ?? nextStage}.`,
      tone: 'success',
    })
  }

  const handleDueDateChange = (itemId: string, dueDate: string | undefined) => {
    updateWorkflowItem(itemId, { dueDate }, 'updated due date on')
    toast('Due date updated', { tone: 'success' })
  }

  const handleDelete = (itemId: string) => {
    deleteWorkflowItem(itemId)
    toast('Task deleted', { tone: 'neutral' })
  }

  return (
    <div className="space-y-6">
      {/* Progress & Primary Action Header */}
      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 flex-1 max-w-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-ink-strong">
                Production Pipeline Progress
              </span>
              <span className="font-mono text-xs text-accent-ink">
                {completedCount} of {totalCount} completed ({progressPct}%)
                {overdueCount > 0 && (
                  <span className="ml-2 text-danger">· {overdueCount} overdue</span>
                )}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-sunken">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 max-w-full">
            <div className="w-full min-w-0 max-w-full overflow-x-auto scrollbar-none sm:w-auto">
              <SegmentedControl
                label="Workflow view"
                hideLabel
                size="sm"
                value={view}
                options={VIEW_OPTIONS}
                onChange={setView}
              />
            </div>
            <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              New task
            </Button>
          </div>
        </div>

        {/* Filter & Sort Controls */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 border-t border-line pt-3.5">
          <Select
            aria-label="Filter by workflow stage"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as 'all' | WorkflowStageId)}
            className="h-9 text-xs"
          >
            <option value="all">All stages (7)</option>
            {WORKFLOW_STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label} ({data.workflowItems.filter((i) => i.stage === s.id).length})
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | WorkflowPriority)}
            className="h-9 text-xs"
          >
            <option value="all">All priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>

          <Select
            aria-label="Filter by assignee"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="h-9 text-xs"
          >
            <option value="all">All assignees</option>
            {assignees.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by status or deadline"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="h-9 text-xs"
          >
            <option value="all">All statuses</option>
            <option value="active">Active tasks</option>
            <option value="completed">Completed</option>
            <option value="overdue">Overdue</option>
            <option value="due-soon">Due within 3 days</option>
            <option value="no-date">No due date</option>
          </Select>

          <Select
            aria-label="Sort tasks"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="h-9 text-xs"
          >
            <option value="priority">Sort: Priority</option>
            <option value="dueDate">Sort: Due date</option>
            <option value="updatedAt">Sort: Recently updated</option>
            <option value="createdAt">Sort: Created date</option>
            <option value="title">Sort: Title (A–Z)</option>
          </Select>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!hasActiveFilters}
            onClick={resetFilters}
            className="h-9 justify-center text-xs"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reset filters
          </Button>
        </div>
      </Card>

      {/* Main Content */}
      {data.workflowItems.length === 0 ? (
        <EmptyState
          icon={<Kanban className="size-6" />}
          title="No production tasks yet"
          description="Create your first task to start organizing deliverables across the 7 production stages."
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              Create first task
            </Button>
          }
        />
      ) : filteredAndSortedItems.length === 0 && view !== 'board' ? (
        <EmptyState
          icon={<AlertTriangle className="size-6" />}
          title={
            view === 'attention'
              ? 'No tasks require attention'
              : 'No tasks match current filters'
          }
          description={
            view === 'attention'
              ? 'All active tasks are on track with no overdue deadlines or missing readiness items.'
              : 'Try adjusting or resetting your stage, priority, assignee, or deadline filters.'
          }
          action={
            hasActiveFilters ? (
              <Button variant="secondary" onClick={resetFilters}>
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset filters
              </Button>
            ) : undefined
          }
        />
      ) : view === 'board' ? (
        <div
          className={cn(
            'grid gap-4',
            stageFilter === 'all'
              ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
              : 'grid-cols-1 max-w-2xl',
          )}
        >
          {visibleStages.map((stage) => {
            const items = filteredAndSortedItems.filter((item) => item.stage === stage.id)
            return (
              <section
                key={stage.id}
                aria-labelledby={`stage-heading-${stage.id}`}
                className="flex flex-col rounded-card border border-line bg-panel/60 p-3.5 space-y-3"
              >
                <header className="flex items-center justify-between gap-2 px-1">
                  <div>
                    <h2
                      id={`stage-heading-${stage.id}`}
                      className="text-sm font-semibold text-ink-strong"
                    >
                      {stage.label}
                    </h2>
                    <p className="text-xs text-ink-muted">{stage.description}</p>
                  </div>
                  <span className="inline-flex size-6 items-center justify-center rounded-full bg-sunken border border-line font-mono text-xs text-ink-strong">
                    {items.length}
                  </span>
                </header>

                {items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-line bg-card/40 px-3 py-6 text-center text-xs text-ink-muted">
                    No matching items in {stage.label}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((item: WorkflowItem) => (
                      <motion.div
                        key={item.id}
                        layout={motionEnabled ? 'position' : false}
                        transition={MOTION_SPRING}
                      >
                        <WorkflowTaskCard
                          item={item}
                          project={project}
                          scripts={data.scripts}
                          assets={data.assets}
                          onOpen={openItem}
                          onStageChange={handleStageChange}
                        />
                      </motion.div>
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      ) : view === 'list' ? (
        <WorkflowListView
          items={filteredAndSortedItems}
          scripts={data.scripts}
          assets={data.assets}
          onOpen={openItem}
          onStageChange={handleStageChange}
        />
      ) : view === 'attention' ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-ink-muted">
              Showing {filteredAndSortedItems.length} active task
              {filteredAndSortedItems.length === 1 ? '' : 's'} that are overdue, due soon,
              high/urgent priority, or have incomplete checklists / missing links.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAndSortedItems.map((item) => (
              <WorkflowTaskCard
                key={item.id}
                item={item}
                project={project}
                scripts={data.scripts}
                assets={data.assets}
                showStageBadge
                onOpen={openItem}
                onStageChange={handleStageChange}
              />
            ))}
          </div>
        </div>
      ) : (
        <WorkflowCalendarView
          items={filteredAndSortedItems}
          onOpen={openItem}
          onDueDateChange={handleDueDateChange}
        />
      )}

      <WorkflowItemDialog
        key={activeItem?.id ?? 'none'}
        item={activeItem}
        project={project}
        scripts={data.scripts}
        assets={data.assets}
        onClose={closeItem}
        onUpdate={(itemId, patch, activityAction) => {
          updateWorkflowItem(itemId, patch, activityAction)
        }}
        onDelete={handleDelete}
      />

      <CreateWorkflowItemDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        scripts={data.scripts}
        assets={data.assets}
        onCreate={(input) => {
          const created = createWorkflowItem(input)
          toast('Production task created', {
            description: created.title,
            tone: 'success',
          })
        }}
      />
    </div>
  )
}
