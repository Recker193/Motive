import { useState, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { Search, LayoutGrid, List, Plus, Filter } from 'lucide-react'
import { usePageTitle } from '@/lib/usePageTitle'
import { usePreferences } from '@/providers/PreferencesProvider'
import { useProjects } from './ProjectProvider'
import { PageHeader } from '@/app-shell'
import { Button, SegmentedControl, Select, Input, EmptyState } from '@/components/ui'
import { ProjectCard } from './ProjectCard'
import { ProjectDetailDialog } from './ProjectDetailDialog'
import { CreateProjectDialog } from './CreateProjectDialog'
import { useToast } from '@/providers/ToastProvider'
import type { Project, ProjectStatus } from './types'

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'review', label: 'Review' },
  { value: 'published', label: 'Published' },
]

const VIEW_OPTIONS = [
  { value: 'grid', label: 'Grid', icon: <LayoutGrid className="w-4 h-4" /> },
  { value: 'list', label: 'List', icon: <List className="w-4 h-4" /> },
]

export function ProjectsPage() {
  usePageTitle('Projects')
  const { preferences, setDefaultProjectView } = usePreferences()
  const { projects, createProject, updateProject, deleteProject } = useProjects()
  const { toast } = useToast()
  const location = useLocation()

  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [view, setView] = useState(() => preferences.defaultProjectView)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const processedLocationRef = useRef(false)

  // Handle deep-link from location.state.openProjectId
  useEffect(() => {
    if (processedLocationRef.current) return

    const openProjectId = location.state?.openProjectId as string | undefined
    if (openProjectId) {
      const project = projects.find((p) => p.id === openProjectId)
      if (project) {
        requestAnimationFrame(() => {
          setSelectedProject(project)
          setDetailOpen(true)
        })
      }
      // Clear the state to prevent reopening on navigation
      window.history.replaceState({}, document.title)
      processedLocationRef.current = true
    }
  }, [location.state, projects])

  const handleViewChange = (value: string) => {
    setView(value as 'grid' | 'list')
    setDefaultProjectView(value as 'grid' | 'list')
  }

  const filteredProjects = projects.filter((project) => {
    const matchesSearch =
      searchQuery === '' ||
      project.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      project.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      project.template.toLowerCase().includes(searchQuery.toLowerCase())

    const matchesStatus = statusFilter === 'all' || project.status === statusFilter

    return matchesSearch && matchesStatus
  })

  const handleProjectClick = (project: Project) => {
    setSelectedProject(project)
    setDetailOpen(true)
  }

  const handleStatusChange = (status: ProjectStatus) => {
    if (selectedProject) {
      updateProject(selectedProject.id, { status })
      toast('Status updated', { tone: 'success' })
    }
  }

  const handleDelete = () => {
    if (selectedProject) {
      deleteProject(selectedProject.id)
      toast('Project deleted', { tone: 'neutral' })
    }
  }

  const handleCreateProject = (data: { name: string, description: string, template: string }) => {
    createProject({
      name: data.name,
      description: data.description,
      template: data.template as 'blank' | 'video' | 'podcast' | 'article' | 'social',
    })
    setCreateDialogOpen(false)
    toast('Project created', { tone: 'success' })
  }

  return (
    <div className="max-w-6xl mx-auto">
      <PageHeader
        title="Projects"
        description="Manage all your content projects in one place."
        actions={
          <Button onClick={() => setCreateDialogOpen(true)}>
            <Plus className="w-4 h-4 mr-2" />
            New project
          </Button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="flex-1">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects..."
              className="pl-10"
            />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-40"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <SegmentedControl
            label="View"
            value={view}
            options={VIEW_OPTIONS}
            onChange={handleViewChange}
            hideLabel
            size="sm"
          />
        </div>
      </div>

      {filteredProjects.length === 0 ? (
        <EmptyState
          icon={<Filter className="w-8 h-8" />}
          title={searchQuery || statusFilter !== 'all' ? 'No projects found' : 'No projects yet'}
          description={
            searchQuery || statusFilter !== 'all'
              ? 'Try adjusting your search or filter criteria.'
              : 'Create your first project to get started.'
          }
          action={
            !(searchQuery || statusFilter !== 'all') && (
              <Button onClick={() => setCreateDialogOpen(true)}>
                <Plus className="w-4 h-4 mr-2" />
                Create project
              </Button>
            )
          }
        />
      ) : (
        <div
          className={
            view === 'grid'
              ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
              : 'flex flex-col gap-3'
          }
        >
          {filteredProjects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onClick={() => handleProjectClick(project)}
            />
          ))}
        </div>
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

      <CreateProjectDialog
        open={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        onCreate={handleCreateProject}
      />
    </div>
  )
}
