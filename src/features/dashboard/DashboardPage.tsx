import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, ArrowRight, Clapperboard, Mic, BookOpen, Radio, Sparkles } from 'lucide-react'
import { usePageTitle } from '@/lib/usePageTitle'
import { usePreferences } from '@/providers/PreferencesProvider'
import { useProjects } from '@/features/projects/ProjectProvider'
import { PageHeader, SectionHeading } from '@/app-shell'
import { Button, Card, EmptyState } from '@/components/ui'
import { ProjectCard } from '@/features/projects/ProjectCard'
import { ProjectDetailDialog } from '@/features/projects/ProjectDetailDialog'
import type { Project, ProjectStatus } from '@/features/projects/types'

const QUICK_WORKFLOWS = [
  { label: 'Video', icon: Clapperboard, template: 'video' as const },
  { label: 'Podcast', icon: Mic, template: 'podcast' as const },
  { label: 'Article', icon: BookOpen, template: 'article' as const },
  { label: 'Social', icon: Radio, template: 'social' as const },
]

export function DashboardPage() {
  usePageTitle('Dashboard')
  const { preferences } = usePreferences()
  const { projects, updateProject, deleteProject } = useProjects()

  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)

  const recentProjects = [...projects]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 4)

  const handleProjectClick = (project: Project) => {
    setSelectedProject(project)
    setDetailOpen(true)
  }

  const handleStatusChange = (status: ProjectStatus) => {
    if (selectedProject) {
      updateProject(selectedProject.id, { status })
    }
  }

  const handleDelete = () => {
    if (selectedProject) {
      deleteProject(selectedProject.id)
    }
  }

  const displayName = preferences.displayName || 'Creator'

  return (
    <div className="max-w-5xl mx-auto">
      <PageHeader
        title={`Welcome, ${displayName}`}
        description="Here's what's happening with your projects today."
        actions={
          <Link to="/projects/new">
            <Button variant="primary">
              <Plus className="w-4 h-4 mr-2" />
              New project
            </Button>
          </Link>
        }
      />

      {projects.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="w-8 h-8" />}
          title="No projects yet"
          description="Create your first project to get started with Motive."
          action={
            <Link to="/projects/new">
              <Button variant="primary">
                <Plus className="w-4 h-4 mr-2" />
                Create project
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          <SectionHeading
            label="Recent"
            title="Recent projects"
            actions={
              recentProjects.length > 0 && (
                <Link to="/projects">
                  <button className="text-accent hover:text-accent-strong text-sm flex items-center gap-1">
                    View all
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </Link>
              )
            }
          />

          {recentProjects.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
              {recentProjects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  onClick={() => handleProjectClick(project)}
                />
              ))}
            </div>
          ) : null}

          <SectionHeading title="Quick workflows" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {QUICK_WORKFLOWS.map((workflow) => {
              const Icon = workflow.icon
              return (
                <Link
                  key={workflow.template}
                  to={`/projects/new?template=${workflow.template}`}
                  className="block"
                >
                  <Card tone="panel" interactive className="p-4 text-center">
                    <Icon className="w-6 h-6 text-ink-muted mx-auto mb-2" />
                    <p className="text-sm text-ink">{workflow.label}</p>
                  </Card>
                </Link>
              )
            })}
          </div>
        </>
      )}

      {selectedProject && (
        <ProjectDetailDialog
          open={detailOpen}
          onClose={() => setDetailOpen(false)}
          project={selectedProject}
          onStatusChange={handleStatusChange}
          onDelete={handleDelete}
        />
      )}
    </div>
  )
}
