import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Check,
  Clock,
  Kanban,
  Search,
  AlertTriangle,
} from 'lucide-react'
import { usePageTitle } from '@/lib/usePageTitle'
import { cn } from '@/lib/cn'
import { PageHeader } from '@/app-shell'
import {
  Badge,
  EmptyState,
  Input,
  Select,
  buttonClasses,
} from '@/components/ui'
import { useToast } from '@/providers/ToastProvider'
import { useAllWorkspaces } from '@/features/workspace/useAllWorkspaces'
import { WORKFLOW_STAGES } from '@/features/workspace/workspaceRepository'
import {
  PRIORITY_META,
  PRIORITY_ORDER,
  getChecklistProgress,
  isTaskDueSoon,
  isTaskOverdue,
} from '@/features/workspace/workflow/workflowUtils'
import type { WorkflowPriority, WorkflowStageId } from '@/features/workspace/types'

type StatusFilter = 'all' | 'active' | 'overdue' | 'completed'
type SortOption = 'due' | 'priority' | 'updated'

export function GlobalProductionPage() {
  usePageTitle('Production')
  const { projects, workflowItems, updateWorkflowStage } = useAllWorkspaces()
  const { toast } = useToast()

  const [search, setSearch] = useState('')
  const [projectFilter, setProjectFilter] = useState<string>('all')
  const [stageFilter, setStageFilter] = useState<'all' | WorkflowStageId>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active')
  const [priorityFilter, setPriorityFilter] = useState<'all' | WorkflowPriority>('all')
  const [sortBy, setSortBy] = useState<SortOption>('due')

  const overdueItems = useMemo(
    () => workflowItems.filter((item) => isTaskOverdue(item)),
    [workflowItems],
  )
  const dueSoonItems = useMemo(
    () => workflowItems.filter((item) => isTaskDueSoon(item)),
    [workflowItems],
  )
  const completedCount = useMemo(
    () => workflowItems.filter((item) => item.stage === 'completed').length,
    [workflowItems],
  )

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase()
    return workflowItems
      .filter((item) => {
        if (projectFilter !== 'all' && item.project.id !== projectFilter) return false
        if (stageFilter !== 'all' && item.stage !== stageFilter) return false
        if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false
        if (statusFilter === 'active' && item.stage === 'completed') return false
        if (statusFilter === 'completed' && item.stage !== 'completed') return false
        if (statusFilter === 'overdue' && !isTaskOverdue(item)) return false
        if (query) {
          const hay = `${item.title} ${item.description} ${item.assignee} ${item.project.name}`.toLowerCase()
          if (!hay.includes(query)) return false
        }
        return true
      })
      .sort((a, b) => {
        if (sortBy === 'priority') {
          const diff = PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority]
          if (diff !== 0) return diff
        }
        if (sortBy === 'updated') {
          return b.updatedAt - a.updatedAt
        }
        // Sort by due date (missing dates last)
        const ad = a.dueDate ?? '9999-12-31'
        const bd = b.dueDate ?? '9999-12-31'
        if (ad !== bd) return ad.localeCompare(bd)
        return PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority]
      })
  }, [workflowItems, projectFilter, stageFilter, priorityFilter, statusFilter, search, sortBy])

  const stageLabelMap = useMemo(() => {
    return Object.fromEntries(WORKFLOW_STAGES.map((s) => [s.id, s.label])) as Record<
      WorkflowStageId,
      string
    >
  }, [])

  const handleToggleComplete = (item: (typeof workflowItems)[number]) => {
    const nextStage: WorkflowStageId = item.stage === 'completed' ? 'production' : 'completed'
    updateWorkflowStage(item.project, item.id, nextStage)
    toast(
      nextStage === 'completed'
        ? `Marked "${item.title}" completed`
        : `Reopened "${item.title}"`,
      { tone: 'success' },
    )
  }

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <PageHeader
        eyebrow="Cross-Project Operations"
        title="Production"
        description="Track deliverables, stage progress, and deadlines across every active project."
      />

      {/* Asymmetric 4 / 8 layout: Attention & Summary Rail + Production Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="lg:col-span-4 space-y-6">
          <section className="border-t border-line pt-4 space-y-4">
            <p className="eyebrow">Queue Summary</p>
            <dl className="grid grid-cols-3 gap-3 border-b border-line pb-4">
              <div>
                <dt className="text-xs text-ink-muted">Active</dt>
                <dd className="font-display text-2xl text-ink-strong">
                  {workflowItems.length - completedCount}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Overdue</dt>
                <dd className={cn('font-display text-2xl', overdueItems.length > 0 ? 'text-danger' : 'text-ink-strong')}>
                  {overdueItems.length}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Completed</dt>
                <dd className="font-display text-2xl text-ink-strong">{completedCount}</dd>
              </div>
            </dl>
          </section>

          <section className="border-t border-line pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="eyebrow flex items-center gap-1.5">
                <AlertTriangle className="size-3.5 text-warning" aria-hidden="true" />
                Needs Attention
              </p>
              <span className="font-mono text-xs text-ink-muted">
                {overdueItems.length + dueSoonItems.length}
              </span>
            </div>

            {overdueItems.length === 0 && dueSoonItems.length === 0 ? (
              <p className="text-sm text-ink-muted py-2">
                No overdue or urgent deadlines right now.
              </p>
            ) : (
              <ul className="divide-y divide-line border-y border-line">
                {[...overdueItems, ...dueSoonItems].slice(0, 6).map((item) => {
                  const overdue = isTaskOverdue(item)
                  return (
                    <li key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          to={`/app/projects/${item.project.id}/workflow?item=${item.id}`}
                          className="text-sm font-medium text-ink-strong hover:text-accent-ink transition-colors line-clamp-1"
                        >
                          {item.title}
                        </Link>
                        <p className="text-xs text-ink-muted truncate">
                          {item.project.name} · {item.assignee}
                        </p>
                      </div>
                      <Badge tone={overdue ? 'danger' : 'warning'} className="shrink-0">
                        {item.dueLabel}
                      </Badge>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </aside>

        <section className="lg:col-span-8 space-y-5">
          {/* Filter toolbar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2 relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks, assignees, or projects..."
                aria-label="Search production tasks"
                className="pl-9"
              />
            </div>

            <Select
              aria-label="Filter by project"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
            >
              <option value="all">All projects ({projects.length})</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="active">Active tasks</option>
              <option value="overdue">Overdue only</option>
              <option value="completed">Completed</option>
              <option value="all">All statuses</option>
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Filter by stage"
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value as 'all' | WorkflowStageId)}
                className="w-auto min-w-[140px]"
              >
                <option value="all">All stages</option>
                {WORKFLOW_STAGES.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.label}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as 'all' | WorkflowPriority)}
                className="w-auto min-w-[130px]"
              >
                <option value="all">All priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-ink-muted">
                {filteredItems.length} {filteredItems.length === 1 ? 'task' : 'tasks'}
              </span>
              <Select
                aria-label="Sort tasks"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="w-auto min-w-[140px]"
              >
                <option value="due">Sort: Due date</option>
                <option value="priority">Sort: Priority</option>
                <option value="updated">Sort: Updated</option>
              </Select>
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <EmptyState
              icon={<Kanban className="size-7" />}
              title="No matching production tasks"
              description="Adjust your filters or open a project workspace to create new deliverables."
              action={
                <Link to="/app/projects" className={buttonClasses({ variant: 'secondary' })}>
                  Browse projects
                </Link>
              }
            />
          ) : (
            <ul className="divide-y divide-line border-b border-line">
              {filteredItems.map((item) => {
                const isDone = item.stage === 'completed'
                const overdue = isTaskOverdue(item)
                const priorityMeta = PRIORITY_META[item.priority]
                const checklist = getChecklistProgress(item)

                return (
                  <li
                    key={item.id}
                    className="py-4 flex items-start gap-3.5 group hover:bg-panel/40 px-2 -mx-2 rounded-lg transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(item)}
                      aria-label={
                        isDone ? `Mark "${item.title}" incomplete` : `Complete "${item.title}"`
                      }
                      aria-pressed={isDone}
                      className={cn(
                        'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                        isDone
                          ? 'border-accent bg-accent text-accent-contrast'
                          : 'border-line-strong bg-card hover:border-accent-ink',
                      )}
                    >
                      {isDone && <Check className="size-3.5" aria-hidden="true" />}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/app/projects/${item.project.id}/workflow?item=${item.id}`}
                          className={cn(
                            'text-sm font-semibold transition-colors hover:text-accent-ink',
                            isDone ? 'line-through text-ink-muted' : 'text-ink-strong',
                          )}
                        >
                          {item.title}
                        </Link>
                        <Badge tone={priorityMeta.tone}>{priorityMeta.label}</Badge>
                        <Badge tone={isDone ? 'success' : 'neutral'}>
                          {stageLabelMap[item.stage]}
                        </Badge>
                      </div>

                      {item.description && (
                        <p className="text-xs text-ink-muted line-clamp-1">{item.description}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                        <Link
                          to={`/app/projects/${item.project.id}`}
                          className="font-medium text-ink hover:text-accent-ink transition-colors"
                        >
                          {item.project.name}
                        </Link>
                        <span>Assignee: {item.assignee}</span>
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
                          <span className="font-mono">
                            {checklist.completed}/{checklist.total} checks
                          </span>
                        )}
                      </div>
                    </div>

                    <Link
                      to={`/app/projects/${item.project.id}/workflow?item=${item.id}`}
                      aria-label={`Open ${item.title} in workspace`}
                      className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-accent-ink transition-colors pt-0.5"
                    >
                      <span className="hidden sm:inline">Workspace</span>
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
