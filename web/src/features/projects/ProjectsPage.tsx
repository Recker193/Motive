import { useState, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { LayoutGroup, motion } from 'motion/react'
import { Search, LayoutGrid, List, Plus, Filter } from 'lucide-react'
import { usePageTitle } from '@/lib/usePageTitle'
import { usePreferences } from '@/providers/PreferencesProvider'
import { useProjects } from './ProjectProvider'
import { PageHeader } from '@/app-shell'
import { Button, SegmentedControl, Select, Input, EmptyState } from '@/components/ui'
import { ScrollReveal } from '@/components/spatial'
import { ProjectCard } from './ProjectCard'
import { ProjectDetailDialog } from './ProjectDetailDialog'
import { CreateProjectDialog } from './CreateProjectDialog'
import { useToast } from '@/providers/ToastProvider'
import { MOTION_SPRING, createStaggerContainer, createStaggerItem, useMotionEnabled } from '@/lib/motion'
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
  const motionEnabled = useMotionEnabled()

  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [view, setView] = useState<'grid' | 'list'>(() => preferences.defaultProjectView)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null)
  const processedLocationRef = useRef(false)

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null

  // Handle deep-link from location.state.openProjectId
  useEffect(() => {
    if (processedLocationRef.current) return

    const openProjectId = location.state?.openProjectId as string | undefined
    if (openProjectId) {
      const project = projects.find((p) => p.id === openProjectId)
      if (project) {
        requestAnimationFrame(() => {
          setSelectedProjectId(project.id)
        })
      }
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
    setSelectedProjectId(project.id)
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
      setSelectedProjectId(null)
      toast('Project deleted', { tone: 'neutral' })
    }
  }

  const handleCreateProject = (data: { name: string; description: string; template: string }) => {
    createProject({
      name: data.name,
      description: data.description,
      template: data.template as 'blank' | 'video' | 'podcast' | 'article' | 'social',
    })
    setCreateDialogOpen(false)
    toast('Project created', { tone: 'success' })
  }

  const staggerContainer = createStaggerContainer(motionEnabled, 0.04, 0.01)
  const staggerItem = createStaggerItem(motionEnabled)

  return (
    <div className="max-w-6xl mx-auto">
      <PageHeader
        eyebrow="Library"
        title="Projects"
        description="Manage all your content projects in one place."
        actions={
          <Button onClick={() => setCreateDialogOpen(true)}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            New project
          </Button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-4 pb-6 mb-6 border-b border-line">
        <div className="flex-1">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted"
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects..."
              aria-label="Search projects"
              className="pl-10"
            />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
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
            searchQuery || statusFilter !== 'all' ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchQuery('')
                  setStatusFilter('all')
                }}
              >
                Reset search and filters
              </Button>
            ) : (
              <Button onClick={() => setCreateDialogOpen(true)}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                Create project
              </Button>
            )
          }
        />
      ) : (
        <ScrollReveal>
          <LayoutGroup id="projects-collection">
            <motion.div
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              className={
                view === 'grid'
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
                  : 'flex flex-col gap-3'
              }
            >
              {filteredProjects.map((project) => (
                <motion.div
                  key={project.id}
                  layout={motionEnabled ? 'position' : false}
                  variants={staggerItem}
                  transition={MOTION_SPRING}
                >
                  <ProjectCard
                    project={project}
                    view={view}
                    onClick={() => handleProjectClick(project)}
                  />
                </motion.div>
              ))}
            </motion.div>
          </LayoutGroup>
        </ScrollReveal>
      )}

      {selectedProject && (
        <ProjectDetailDialog
          open={Boolean(selectedProject)}
          onClose={() => setSelectedProjectId(null)}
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
