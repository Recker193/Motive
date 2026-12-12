import { createContext, useContext, useState, type ReactNode } from 'react'
import type { Project, ProjectTemplate } from './types'

const STORAGE_KEY = 'motive:projects:v1'

interface ProjectsContextValue {
  projects: Project[]
  createProject: (data: { name: string, description: string, template: ProjectTemplate }) => void
  updateProject: (id: string, data: Partial<Pick<Project, 'name' | 'description' | 'status'>>) => void
  deleteProject: (id: string) => void
}

const ProjectsContext = createContext<ProjectsContextValue | null>(null)

function generateId(): string {
  return Math.random().toString(36).slice(2)
}

function seedDemoData(): Project[] {
  const now = Date.now()
  const day = 24 * 60 * 60 * 1000

  return [
    {
      id: generateId(),
      name: 'Product Launch Video',
      description: 'Announcement video for the new feature release',
      status: 'published',
      template: 'video',
      createdAt: now - 3 * day,
      updatedAt: now - 1 * day,
    },
    {
      id: generateId(),
      name: 'Q4 Roadmap Podcast',
      description: 'Quarterly planning discussion with the product team',
      status: 'in-progress',
      template: 'podcast',
      createdAt: now - 5 * day,
      updatedAt: now - 2 * day,
    },
    {
      id: generateId(),
      name: 'API Documentation',
      description: 'Developer documentation for the new API endpoints',
      status: 'review',
      template: 'article',
      createdAt: now - 7 * day,
      updatedAt: now - 3 * day,
    },
    {
      id: generateId(),
      name: 'Twitter Thread: Tips',
      description: '10 quick tips for better productivity',
      status: 'draft',
      template: 'social',
      createdAt: now - 10 * day,
      updatedAt: now - 10 * day,
    },
    {
      id: generateId(),
      name: 'Onboarding Video',
      description: 'New employee onboarding walkthrough',
      status: 'draft',
      template: 'video',
      createdAt: now - 14 * day,
      updatedAt: now - 14 * day,
    },
  ]
}

function loadProjects(): Project[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      return JSON.parse(stored)
    }
  } catch {
    // Ignore parse errors
  }
  const seeded = seedDemoData()
  saveProjects(seeded)
  return seeded
}

function saveProjects(projects: Project[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects))
  } catch {
    // Ignore write errors
  }
}

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<Project[]>(() => loadProjects())

  const createProject = (data: { name: string, description: string, template: ProjectTemplate }) => {
    const now = Date.now()
    const newProject: Project = {
      id: generateId(),
      name: data.name,
      description: data.description,
      status: 'draft',
      template: data.template,
      createdAt: now,
      updatedAt: now,
    }
    const updated = [...projects, newProject]
    setProjects(updated)
    saveProjects(updated)
  }

  const updateProject = (id: string, data: Partial<Pick<Project, 'name' | 'description' | 'status'>>) => {
    const updated = projects.map((p) =>
      p.id === id
        ? { ...p, ...data, updatedAt: Date.now() }
        : p
    )
    setProjects(updated)
    saveProjects(updated)
  }

  const deleteProject = (id: string) => {
    const updated = projects.filter((p) => p.id !== id)
    setProjects(updated)
    saveProjects(updated)
  }

  return (
    <ProjectsContext.Provider value={{ projects, createProject, updateProject, deleteProject }}>
      {children}
    </ProjectsContext.Provider>
  )
}

export function useProjects() {
  const context = useContext(ProjectsContext)
  if (!context) {
    throw new Error('useProjects must be used within ProjectProvider')
  }
  return context
}
