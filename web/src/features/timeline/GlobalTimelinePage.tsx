import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Calendar, SlidersHorizontal } from 'lucide-react'
import { usePageTitle } from '@/lib/usePageTitle'
import { cn } from '@/lib/cn'
import { PageHeader } from '@/app-shell'
import { Badge, EmptyState, Select, buttonClasses } from '@/components/ui'
import { useAllWorkspaces } from '@/features/workspace/useAllWorkspaces'
import { formatDuration } from '@/features/workspace/media/mediaUtils'
import { isTaskOverdue } from '@/features/workspace/workflow/workflowUtils'

export function GlobalTimelinePage() {
  usePageTitle('Timeline')
  const { projects, timelines, workflowItems } = useAllWorkspaces()
  const [projectFilter, setProjectFilter] = useState<string>('all')

  const filteredTimelines = useMemo(() => {
    if (projectFilter === 'all') return timelines
    return timelines.filter((t) => t.project.id === projectFilter)
  }, [timelines, projectFilter])

  const scheduledMilestones = useMemo(() => {
    return workflowItems
      .filter((item) => {
        if (!item.dueDate) return false
        if (projectFilter !== 'all' && item.project.id !== projectFilter) return false
        return true
      })
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
  }, [workflowItems, projectFilter])

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <PageHeader
        eyebrow="Cross-Project Schedule & Cuts"
        title="Timeline"
        description="Monitor project deadlines alongside multi-track sequence assemblies."
        actions={
          <Select
            aria-label="Filter timeline by project"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="w-auto min-w-[200px]"
          >
            <option value="all">All projects ({projects.length})</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
        }
      />

      {filteredTimelines.length === 0 ? (
        <EmptyState
          icon={<SlidersHorizontal className="size-7" />}
          title="No project timelines available"
          description="Create a project to start assembling sequences and tracking milestones."
          action={
            <Link to="/app/projects/new" className={buttonClasses({ variant: 'primary' })}>
              New project
            </Link>
          }
        />
      ) : (
        /* 4 / 8 Asymmetric Schedule Rail + Project Sequence Lanes */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <aside className="lg:col-span-4 border-t border-line pt-4 space-y-4">
            <div className="flex items-center justify-between">
              <p className="eyebrow flex items-center gap-1.5">
                <Calendar className="size-3.5 text-accent-ink" aria-hidden="true" />
                Upcoming Milestones
              </p>
              <span className="font-mono text-xs text-ink-muted">
                {scheduledMilestones.length}
              </span>
            </div>

            {scheduledMilestones.length === 0 ? (
              <p className="text-sm text-ink-muted py-2">No dated milestones found.</p>
            ) : (
              <ol className="relative border-l border-line ml-2 space-y-4 pl-5 py-1">
                {scheduledMilestones.slice(0, 12).map((item) => {
                  const done = item.stage === 'completed'
                  const overdue = isTaskOverdue(item)
                  return (
                    <li key={item.id} className="relative">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute -left-[25px] top-1.5 size-2.5 rounded-full border-2 border-paper',
                          done ? 'bg-success' : overdue ? 'bg-danger' : 'bg-accent',
                        )}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'font-mono text-[0.6875rem]',
                            overdue ? 'text-danger font-semibold' : 'text-ink-muted',
                          )}
                        >
                          {item.dueLabel}
                        </span>
                        <Badge tone={done ? 'success' : overdue ? 'danger' : 'neutral'}>
                          {done ? 'Done' : item.stage}
                        </Badge>
                      </div>
                      <Link
                        to={`/app/projects/${item.project.id}/workflow?item=${item.id}`}
                        className={cn(
                          'mt-0.5 block text-sm font-medium hover:text-accent-ink transition-colors',
                          done ? 'line-through text-ink-muted' : 'text-ink-strong',
                        )}
                      >
                        {item.title}
                      </Link>
                      <p className="text-xs text-ink-muted">{item.project.name}</p>
                    </li>
                  )
                })}
              </ol>
            )}
          </aside>

          <section className="lg:col-span-8 space-y-6">
            <div className="flex items-center justify-between border-t border-line pt-4">
              <p className="eyebrow">Project Sequences</p>
              <span className="font-mono text-xs text-ink-muted">
                {filteredTimelines.length}{' '}
                {filteredTimelines.length === 1 ? 'sequence' : 'sequences'}
              </span>
            </div>

            <div className="space-y-5">
              {filteredTimelines.map((entry) => {
                const maxSec = Math.max(entry.totalDurationSec, 1)
                return (
                  <article
                    key={entry.project.id}
                    className="border border-line bg-card rounded-card p-5 space-y-4"
                  >
                    <header className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-lg text-ink-strong">
                          {entry.project.name}
                        </h2>
                        <p className="font-mono text-xs text-ink-muted">
                          {entry.tracks.length} tracks · {entry.clips.length} clips ·{' '}
                          {formatDuration(entry.totalDurationSec)} runtime
                        </p>
                      </div>
                      <Link
                        to={`/app/projects/${entry.project.id}/timeline`}
                        className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                      >
                        Open Timeline
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </header>

                    {/* Compact multi-track preview derived from real clips */}
                    <div className="space-y-2 border-t border-line pt-3">
                      {entry.tracks.map((track) => {
                        const trackClips = entry.clips.filter((c) => c.trackId === track.id)
                        return (
                          <div key={track.id} className="grid grid-cols-12 items-center gap-3">
                            <span className="col-span-4 sm:col-span-3 truncate font-mono text-[0.6875rem] text-ink-muted">
                              {track.name}
                            </span>
                            <div className="col-span-8 sm:col-span-9 relative h-6 rounded bg-sunken/80 border border-line/60 overflow-hidden">
                              {trackClips.map((clip) => {
                                const leftPct = (clip.startSec / maxSec) * 100
                                const widthPct = Math.max((clip.durationSec / maxSec) * 100, 4)
                                return (
                                  <div
                                    key={clip.id}
                                    title={`${clip.title} (${clip.durationSec}s)`}
                                    style={{
                                      left: `${leftPct}%`,
                                      width: `${widthPct}%`,
                                    }}
                                    className={cn(
                                      'absolute top-0.5 bottom-0.5 rounded-sm px-1.5 flex items-center text-[0.625rem] font-medium truncate border',
                                      clip.colorTone === 'accent' &&
                                        'bg-accent/25 border-accent/50 text-ink-strong',
                                      clip.colorTone === 'wood' &&
                                        'bg-wood/20 border-wood/40 text-ink-strong',
                                      clip.colorTone === 'success' &&
                                        'bg-success/20 border-success/40 text-ink-strong',
                                      clip.colorTone === 'neutral' &&
                                        'bg-card border-line-strong text-ink',
                                    )}
                                  >
                                    {clip.title}
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
