import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileText,
  Flame,
  FolderOpen,
  Kanban,
  Plus,
  SlidersHorizontal,
} from 'lucide-react'
import { Badge, Card, SegmentedControl, buttonClasses } from '@/components/ui'
import { SpatialCard, WorkspaceLayersStage } from '@/components/spatial'
import { useProjects } from '@/features/projects/ProjectProvider'
import type { ProjectStatus } from '@/features/projects/types'
import { cn } from '@/lib/cn'
import { formatDate, formatRelativeTime } from '@/lib/format'
import { createStaggerContainer, createStaggerItem, useMotionEnabled } from '@/lib/motion'
import { useToast } from '@/providers/ToastProvider'
import type { WorkspaceActivity } from './types'
import { useWorkspace } from './WorkspaceProvider'
import { WORKFLOW_STAGES } from './workspaceRepository'
import {
  PRIORITY_META,
  getChecklistProgress,
  getTodayIso,
  isTaskDueSoon,
  isTaskOverdue,
} from './workflow/workflowUtils'

const STATUS_OPTIONS: { value: ProjectStatus; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'review', label: 'Review' },
  { value: 'published', label: 'Published' },
]

export function WorkspaceOverviewPage() {
  const { project, data } = useWorkspace()
  const { updateProject } = useProjects()
  const { toast } = useToast()
  const motionEnabled = useMotionEnabled()

  const todayIso = getTodayIso()
  const totalWorkflow = data.workflowItems.length
  const completedWorkflow = data.workflowItems.filter((item) => item.stage === 'completed').length
  const notStartedCount = data.workflowItems.filter(
    (item) => item.stage === 'ideation' || item.stage === 'planning',
  ).length
  const activeCount = totalWorkflow - completedWorkflow - notStartedCount
  const completionPct =
    totalWorkflow > 0 ? Math.round((completedWorkflow / totalWorkflow) * 100) : 0

  const overdueTasks = data.workflowItems.filter((item) => isTaskOverdue(item, todayIso))
  const urgentOrHighTasks = data.workflowItems.filter(
    (item) =>
      item.stage !== 'completed' &&
      (item.priority === 'urgent' || item.priority === 'high'),
  )
  const dueSoonTasks = data.workflowItems.filter((item) =>
    isTaskDueSoon(item, todayIso, 3),
  )
  const incompleteChecklistTasks = data.workflowItems.filter((item) => {
    if (item.stage === 'completed') return false
    const progress = getChecklistProgress(item)
    return progress.total > 0 && progress.completed < progress.total
  })

  const attentionItems = data.workflowItems
    .filter((item) => {
      if (item.stage === 'completed') return false
      const checklist = getChecklistProgress(item)
      return (
        isTaskOverdue(item, todayIso) ||
        isTaskDueSoon(item, todayIso, 3) ||
        item.priority === 'urgent' ||
        item.priority === 'high' ||
        (checklist.total > 0 && checklist.completed < checklist.total)
      )
    })
    .slice()
    .sort((a, b) => {
      const aOverdue = isTaskOverdue(a, todayIso) ? 1 : 0
      const bOverdue = isTaskOverdue(b, todayIso) ? 1 : 0
      if (aOverdue !== bOverdue) return bOverdue - aOverdue
      return (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31')
    })
    .slice(0, 5)

  const totalScriptWords = data.scripts.reduce((acc, doc) => {
    const words = doc.content.trim().split(/\s+/).filter(Boolean).length
    return acc + words
  }, 0)

  const linkedClipsCount = data.clips.filter(
    (c) => c.mediaAssetId && data.assets.some((a) => a.id === c.mediaAssetId),
  ).length

  // Each 3D plate shows how much work has reached or passed that stage.
  const stageWeights = WORKFLOW_STAGES.map((stage, stageIndex) => {
    const reached = data.workflowItems.filter(
      (item) =>
        WORKFLOW_STAGES.findIndex((candidate) => candidate.id === item.stage) >= stageIndex,
    ).length
    return {
      label: stage.shortLabel,
      weight: totalWorkflow > 0 ? reached / totalWorkflow : 0,
    }
  })

  const getActivityLink = (act: WorkspaceActivity): string | null => {
    if (!act.entityType) return null
    switch (act.entityType) {
      case 'script':
        return act.entityId
          ? `/app/projects/${project.id}/scripts?script=${act.entityId}`
          : `/app/projects/${project.id}/scripts`
      case 'media':
        return act.entityId
          ? `/app/projects/${project.id}/media?asset=${act.entityId}`
          : `/app/projects/${project.id}/media`
      case 'workflow':
        return act.entityId
          ? `/app/projects/${project.id}/workflow?item=${act.entityId}`
          : `/app/projects/${project.id}/workflow`
      case 'timeline':
        return act.entityId
          ? `/app/projects/${project.id}/timeline?clip=${act.entityId}`
          : `/app/projects/${project.id}/timeline`
    }
  }

  const handleStatusChange = (value: string) => {
    updateProject(project.id, { status: value as ProjectStatus })
    toast('Project status updated', { description: `Marked as ${value}.`, tone: 'success' })
  }

  const tools = [
    {
      title: 'Media Library',
      description: 'Organize keyframes, footage, stems, and production docs.',
      metric: `${data.assets.length} assets`,
      to: `/app/projects/${project.id}/media`,
      icon: FolderOpen,
    },
    {
      title: 'Script Editor',
      description: 'Write, structure, and refine scripts with live word counts.',
      metric: `${data.scripts.length} docs · ${totalScriptWords} words`,
      to: `/app/projects/${project.id}/scripts`,
      icon: FileText,
    },
    {
      title: 'Production Workflow',
      description: 'Manage tasks, priorities, checklists, deadlines, and stage readiness.',
      metric: `${completedWorkflow}/${totalWorkflow} completed`,
      to: `/app/projects/${project.id}/workflow`,
      icon: Kanban,
    },
    {
      title: 'Timeline Foundation',
      description: 'Arrange video, audio, overlay, and caption clips on tracks.',
      metric: `${data.tracks.length} tracks · ${data.clips.length} clips (${linkedClipsCount} linked)`,
      to: `/app/projects/${project.id}/timeline`,
      icon: SlidersHorizontal,
    },
  ]

  return (
    <div className="space-y-8">
      {/* Tool Launch Grid */}
      <section aria-labelledby="workspace-tools-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="workspace-tools-heading" className="eyebrow">
            Production Tools
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/app/projects/${project.id}/workflow?new=1`}
              className={buttonClasses({ variant: 'primary', size: 'sm' })}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              New task
            </Link>
            <Link
              to={`/app/projects/${project.id}/workflow?status=active`}
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              Active tasks ({totalWorkflow - completedWorkflow})
            </Link>
            <Link
              to={`/app/projects/${project.id}/workflow?status=overdue`}
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              Overdue ({overdueTasks.length})
            </Link>
            <Link
              to={`/app/projects/${project.id}/workflow?view=calendar`}
              className={buttonClasses({ variant: 'ghost', size: 'sm' })}
            >
              <Calendar className="size-3.5" aria-hidden="true" />
              Calendar
            </Link>
          </div>
        </div>

        <motion.div
          variants={createStaggerContainer(motionEnabled, 0.06, 0.02)}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          {tools.map((tool) => {
            const Icon = tool.icon
            return (
              <motion.div key={tool.title} variants={createStaggerItem(motionEnabled)}>
              <SpatialCard tone="card" interactive maxTilt={2.8} className="group h-full p-5">
                <Link
                  to={tool.to}
                  className="block focus:outline-none after:absolute after:inset-0"
                >
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <span className="inline-flex size-10 items-center justify-center rounded-xl bg-sunken text-accent-ink border border-line">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <ArrowUpRight
                      className="size-4 text-ink-muted/60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent-ink"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="text-base font-medium text-ink-strong group-hover:text-accent-ink transition-colors">
                    {tool.title}
                  </h3>
                  <p className="mt-1 text-sm text-ink-muted">{tool.description}</p>
                  <p className="mt-3 font-mono text-xs text-accent-ink">{tool.metric}</p>
                </Link>
              </SpatialCard>
              </motion.div>
            )
          })}
        </motion.div>
      </section>

      {/* Production Progress & Attention Required */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-medium text-ink-strong">
                Production Progress & Status
              </h2>
              <p className="text-sm text-ink-muted">
                Derived directly from local workspace tasks across all 7 production stages.
              </p>
            </div>
            <Badge tone="accent">{completionPct}% workflow done</Badge>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-sunken">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>

          {/* Summary Counters */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-line bg-panel/60 p-3">
              <p className="eyebrow">Completed</p>
              <p className="mt-1 font-mono text-xl font-semibold text-success">
                {completedWorkflow}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-panel/60 p-3">
              <p className="eyebrow">Active</p>
              <p className="mt-1 font-mono text-xl font-semibold text-accent-ink">
                {activeCount}
              </p>
            </div>
            <div className="rounded-xl border border-line bg-panel/60 p-3">
              <p className="eyebrow">Not Started</p>
              <p className="mt-1 font-mono text-xl font-semibold text-ink-strong">
                {notStartedCount}
              </p>
            </div>
          </div>

          {/* Stage Breakdown */}
          <div className="space-y-2">
            <h3 className="eyebrow">Tasks by Stage</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {WORKFLOW_STAGES.map((stage) => {
                const count = data.workflowItems.filter((i) => i.stage === stage.id).length
                return (
                  <Link
                    key={stage.id}
                    to={`/app/projects/${project.id}/workflow?stage=${stage.id}`}
                    className="rounded-xl border border-line bg-card px-2.5 py-2 text-center hover:border-accent-ink transition-colors"
                  >
                    <span className="block text-[0.6875rem] text-ink-muted truncate">
                      {stage.shortLabel}
                    </span>
                    <span className="mt-0.5 block font-mono text-sm font-semibold text-ink-strong">
                      {count}
                    </span>
                  </Link>
                )
              })}
            </div>
          </div>

          <SegmentedControl
            label="Project Status"
            value={project.status}
            options={STATUS_OPTIONS}
            onChange={handleStatusChange}
          />

          {/* Attention Required */}
          <div className="border-t border-line pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="eyebrow flex items-center gap-1.5">
                <AlertTriangle className="size-3.5 text-warning" aria-hidden="true" />
                Attention Required
              </h3>
              <Link
                to={`/app/projects/${project.id}/workflow?view=attention`}
                className="text-xs font-medium text-accent-ink hover:underline"
              >
                Open attention view
              </Link>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <Badge tone={overdueTasks.length > 0 ? 'danger' : 'neutral'}>
                {overdueTasks.length} overdue
              </Badge>
              <Badge tone={urgentOrHighTasks.length > 0 ? 'accent' : 'neutral'}>
                {urgentOrHighTasks.length} urgent/high
              </Badge>
              <Badge tone={dueSoonTasks.length > 0 ? 'warning' : 'neutral'}>
                {dueSoonTasks.length} due within 3d
              </Badge>
              <Badge tone={incompleteChecklistTasks.length > 0 ? 'warning' : 'neutral'}>
                {incompleteChecklistTasks.length} incomplete checklists
              </Badge>
            </div>

            {attentionItems.length === 0 ? (
              <p className="text-sm text-ink-muted flex items-center gap-1.5">
                <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                All active tasks are on track with no overdue deadlines.
              </p>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {attentionItems.map((task) => {
                  const overdue = isTaskOverdue(task, todayIso)
                  const checklist = getChecklistProgress(task)
                  const priorityMeta = PRIORITY_META[task.priority]
                  return (
                    <li key={task.id}>
                      <Link
                        to={`/app/projects/${project.id}/workflow?item=${task.id}`}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xl border bg-panel/60 px-3 py-2.5 text-sm hover:border-accent-ink transition-colors',
                          overdue ? 'border-danger/40' : 'border-line',
                        )}
                      >
                        <span className="min-w-0 space-y-0.5">
                          <span className="flex items-center gap-1.5">
                            {task.priority === 'urgent' && (
                              <Flame className="size-3.5 shrink-0 text-danger" aria-hidden="true" />
                            )}
                            <span className="truncate font-medium text-ink-strong">
                              {task.title}
                            </span>
                          </span>
                          <span className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                            <span className={cn(overdue && 'text-danger font-medium')}>
                              {overdue ? `Overdue (${task.dueLabel})` : task.dueLabel}
                            </span>
                            <span>· {priorityMeta.label}</span>
                            {checklist.total > 0 && (
                              <span className="inline-flex items-center gap-0.5 font-mono">
                                <CheckSquare className="size-3" aria-hidden="true" />
                                {checklist.completed}/{checklist.total}
                              </span>
                            )}
                          </span>
                        </span>
                        <ArrowUpRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-line pt-4 text-sm">
            <div>
              <p className="eyebrow mb-1">Template</p>
              <p className="capitalize text-ink-strong font-medium">{project.template}</p>
            </div>
            <div>
              <p className="eyebrow mb-1">Created</p>
              <p className="text-ink-muted">{formatDate(new Date(project.createdAt).toISOString())}</p>
            </div>
            <div>
              <p className="eyebrow mb-1">Last Updated</p>
              <p className="text-ink-muted">
                {formatRelativeTime(new Date(project.updatedAt).toISOString())}
              </p>
            </div>
          </div>
        </Card>

        {/* Workspace Stack + Recent Production Activity */}
        <div className="space-y-6">
          <WorkspaceLayersStage heightClassName="h-44 sm:h-48" stages={stageWeights} />
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium text-ink-strong">Recent Activity</h2>
              <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-ink-muted">
                Local log
              </span>
            </div>

            {data.activities.length === 0 ? (
              <p className="text-sm text-ink-muted">
                Task updates, checklist edits, script saves, and timeline placements will appear here.
              </p>
            ) : (
              <ul className="space-y-3">
                {data.activities.slice(0, 8).map((act) => {
                  const href = getActivityLink(act)
                  return (
                    <li
                      key={act.id}
                      className="flex flex-col gap-0.5 border-l-2 border-line pl-3 text-sm"
                    >
                      <p className="text-ink">
                        <span className="font-medium text-ink-strong">{act.actor}</span>{' '}
                        <span className="text-ink-muted">{act.action}</span>{' '}
                        {href ? (
                          <Link
                            to={href}
                            className="font-medium text-accent-ink hover:underline"
                          >
                            {act.target}
                          </Link>
                        ) : (
                          <span className="font-medium text-ink-strong">{act.target}</span>
                        )}
                      </p>
                      <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                        <Clock className="size-3" aria-hidden="true" />
                        {formatRelativeTime(new Date(act.timestamp).toISOString())}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
