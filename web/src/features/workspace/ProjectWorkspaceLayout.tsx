import { Link, Outlet, useParams } from 'react-router-dom'
import { ArrowLeft, FolderKanban } from 'lucide-react'
import { useProjects } from '@/features/projects/ProjectProvider'
import { StatusBadge } from '@/features/projects/StatusBadge'
import { TemplateChip } from '@/features/projects/TemplateChip'
import { EmptyState, buttonClasses } from '@/components/ui'
import { EditorialFade } from '@/components/visual'
import { formatRelativeTime } from '@/lib/format'
import { usePageTitle } from '@/lib/usePageTitle'
import { WorkspaceProvider } from './WorkspaceProvider'
import { WorkspaceNav } from './WorkspaceNav'

export function ProjectWorkspaceLayout() {
  const { projectId } = useParams<{ projectId: string }>()
  const { projects } = useProjects()
  const project = projects.find((p) => p.id === projectId)

  usePageTitle(project ? `${project.name} · Workspace` : 'Workspace Not Found')

  if (!project) {
    return (
      <div className="max-w-3xl mx-auto py-12">
        <EmptyState
          icon={<FolderKanban className="size-6" />}
          title="Project workspace not found"
          description="This project may have been removed or the workspace link is invalid."
          action={
            <Link to="/app/projects" className={buttonClasses({ variant: 'primary' })}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to Projects
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <WorkspaceProvider key={project.id} project={project}>
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="relative space-y-4 rounded-card border border-line/70 bg-panel/45 p-5 sm:p-6 overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 studio-grid opacity-30"
          />
          <EditorialFade direction="bottom" className="opacity-70" />
          <div className="relative z-10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Link
                to="/app/projects"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink-strong transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70 rounded-md px-1 -ml-1"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Back to Projects
              </Link>
              <span className="text-xs font-mono text-ink-muted">
                Updated {formatRelativeTime(new Date(project.updatedAt).toISOString())}
              </span>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <TemplateChip template={project.template} />
                  <StatusBadge status={project.status} />
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink-strong truncate">
                  {project.name}
                </h1>
                {project.description && (
                  <p className="text-sm text-ink-muted max-w-2xl">{project.description}</p>
                )}
              </div>
            </div>

            <WorkspaceNav projectId={project.id} />
          </div>
        </header>

        <Outlet />
      </div>
    </WorkspaceProvider>
  )
}
