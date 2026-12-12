import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Clapperboard,
  Mic,
  Plus,
  Radio,
  Sparkles,
} from 'lucide-react'
import { usePageTitle } from '@/lib/usePageTitle'
import { usePreferences } from '@/providers/PreferencesProvider'
import { useProjects } from '@/features/projects/ProjectProvider'
import { SectionHeading } from '@/app-shell'
import { EmptyState, buttonClasses } from '@/components/ui'
import { ScrollReveal, StudioPrismStage } from '@/components/spatial'
import {
  EditorialFade,
  LayeredParallaxScene,
  ParallaxDepthLayer,
} from '@/components/visual'
import { ProjectCard } from '@/features/projects/ProjectCard'
import { ProjectDetailDialog } from '@/features/projects/ProjectDetailDialog'
import {
  createStaggerContainer,
  createStaggerItem,
  useMotionEnabled,
} from '@/lib/motion'
import type { Project, ProjectStatus } from '@/features/projects/types'

const QUICK_WORKFLOWS = [
  { label: 'Video Production', detail: 'Cut, A-roll & storyboard', icon: Clapperboard, template: 'video' as const },
  { label: 'Podcast & Audio', detail: 'Episodes, stems & voice', icon: Mic, template: 'podcast' as const },
  { label: 'Editorial Article', detail: 'Scripts, beats & drafts', icon: BookOpen, template: 'article' as const },
  { label: 'Social Cutdown', detail: 'Short-form deliverables', icon: Radio, template: 'social' as const },
]

export function DashboardPage() {
  usePageTitle('Dashboard')
  const { preferences } = usePreferences()
  const { projects, updateProject, deleteProject } = useProjects()
  const motionEnabled = useMotionEnabled()

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null)
  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null

  const recentProjects = [...projects]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 4)

  const activeCount = projects.filter(
    (p) => p.status === 'in-progress' || p.status === 'review',
  ).length
  const publishedCount = projects.filter((p) => p.status === 'published').length

  const handleProjectClick = (project: Project) => {
    setSelectedProjectId(project.id)
  }

  const handleStatusChange = (status: ProjectStatus) => {
    if (selectedProject) {
      updateProject(selectedProject.id, { status })
    }
  }

  const handleDelete = () => {
    if (selectedProject) {
      deleteProject(selectedProject.id)
      setSelectedProjectId(null)
    }
  }

  const displayName = preferences.displayName || 'Creator'
  const staggerContainer = createStaggerContainer(motionEnabled)
  const staggerItem = createStaggerItem(motionEnabled)

  return (
    <div className="max-w-6xl mx-auto space-y-12 lg:space-y-16">
      {/* Art-Directed Asymmetric Hero Composition (60 / 40 split) */}
      <section aria-label="Studio stage" className="relative pt-2 pb-4">
        <LayeredParallaxScene pointerReactive className="relative">
          {/* Atmospheric background field with controlled radial fade */}
          <ParallaxDepthLayer
            depth="atmosphere"
            ariaHidden
            className="pointer-events-none absolute -inset-x-6 -top-8 -bottom-6 overflow-hidden rounded-3xl"
          >
            <div className="absolute right-[8%] top-0 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
            <div className="absolute left-[4%] bottom-0 h-56 w-56 rounded-full bg-wood/8 blur-3xl" />
            <EditorialFade direction="edges" />
          </ParallaxDepthLayer>

          <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Primary Editorial Column (7 / 12) */}
            <ParallaxDepthLayer depth="background" className="lg:col-span-7 space-y-6">
              <div className="space-y-4">
                <p className="eyebrow text-accent-ink">
                  Studio Overview · {displayName}
                </p>
                <h1
                  className="font-display text-ink-strong leading-[1.04] tracking-[-0.03em]"
                  style={{ fontSize: 'var(--text-h1)' }}
                >
                  One desk from rough draft to final cut.
                </h1>
                <p className="text-base sm:text-lg leading-relaxed text-ink-muted max-w-xl text-pretty">
                  Keep scripts, media assets, production tasks, and timeline pacing aligned inside a single calm workspace.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link to="/app/projects/new" className={buttonClasses({ variant: 'primary' })}>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  New project
                </Link>
                <Link to="/app/projects" className={buttonClasses({ variant: 'secondary' })}>
                  Browse library
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>

              {/* Clean typographic studio ledger (no decorative card boxes) */}
              <div className="grid grid-cols-3 gap-6 border-t border-line pt-5 max-w-md">
                <div>
                  <p className="eyebrow">Total</p>
                  <p className="mt-1 font-display text-2xl sm:text-3xl text-ink-strong">
                    {projects.length}
                  </p>
                </div>
                <div>
                  <p className="eyebrow">Active</p>
                  <p className="mt-1 font-display text-2xl sm:text-3xl text-accent-ink">
                    {activeCount}
                  </p>
                </div>
                <div>
                  <p className="eyebrow">Published</p>
                  <p className="mt-1 font-display text-2xl sm:text-3xl text-success">
                    {publishedCount}
                  </p>
                </div>
              </div>
            </ParallaxDepthLayer>

            {/* Interactive 3D Focal Stage (5 / 12) */}
            <ParallaxDepthLayer depth="primary" className="lg:col-span-5">
              <StudioPrismStage heightClassName="h-56 sm:h-64" />
            </ParallaxDepthLayer>
          </div>
        </LayeredParallaxScene>
      </section>

      {projects.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="w-8 h-8" />}
          title="No projects yet"
          description="Create your first project to get started with Motive."
          action={
            <Link to="/app/projects/new" className={buttonClasses({ variant: 'primary' })}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              Create project
            </Link>
          }
        />
      ) : (
        /* Scroll-Driven Asymmetric Content Composition (66 / 34 split) */
        <ScrollReveal>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start border-t border-line pt-10">
            {/* Main Showcase: Recent Projects (8 / 12) */}
            <div className="lg:col-span-8 space-y-5">
              <SectionHeading
                label="Recent Work"
                title="Active & recent projects"
                actions={
                  recentProjects.length > 0 && (
                    <Link
                      to="/app/projects"
                      className="group inline-flex items-center gap-1.5 text-sm font-semibold text-accent-ink transition-colors hover:text-ink-strong"
                    >
                      View all
                      <ArrowRight
                        className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  )
                }
              />

              {recentProjects.length > 0 && (
                <motion.div
                  variants={staggerContainer}
                  initial="hidden"
                  animate="visible"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                >
                  {recentProjects.map((project, index) => (
                    <motion.div
                      key={project.id}
                      variants={staggerItem}
                      className={index === 0 && recentProjects.length > 2 ? 'sm:col-span-2' : undefined}
                    >
                      <ProjectCard
                        project={project}
                        view={index === 0 && recentProjects.length > 2 ? 'list' : 'grid'}
                        onClick={() => handleProjectClick(project)}
                      />
                    </motion.div>
                  ))}
                </motion.div>
              )}
            </div>

            {/* Supporting Editorial Index: Start by Medium (4 / 12) */}
            <aside aria-label="Start by medium" className="lg:col-span-4 space-y-4">
              <div>
                <p className="eyebrow mb-1">Start Fast</p>
                <h2 className="text-xl font-medium text-ink-strong">
                  Production templates
                </h2>
              </div>

              <div className="divide-y divide-line border-y border-line">
                {QUICK_WORKFLOWS.map((workflow) => {
                  const Icon = workflow.icon
                  return (
                    <Link
                      key={workflow.template}
                      to={`/app/projects/new?template=${workflow.template}`}
                      className="group flex items-center justify-between gap-3 py-3.5 transition-colors hover:text-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70 rounded"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-panel text-ink-muted transition-colors group-hover:border-accent-ink/40 group-hover:text-accent-ink">
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink-strong group-hover:text-accent-ink transition-colors">
                            {workflow.label}
                          </p>
                          <p className="text-xs text-ink-muted truncate">{workflow.detail}</p>
                        </div>
                      </div>
                      <ArrowUpRight
                        className="size-4 shrink-0 text-ink-muted/60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent-ink"
                        aria-hidden="true"
                      />
                    </Link>
                  )
                })}
              </div>
            </aside>
          </div>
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
    </div>
  )
}
