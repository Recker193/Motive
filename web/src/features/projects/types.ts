export type ProjectStatus = 'draft' | 'in-progress' | 'review' | 'published'

export type ProjectTemplate = 'blank' | 'video' | 'podcast' | 'article' | 'social'

export interface Project {
  id: string
  name: string
  description: string
  status: ProjectStatus
  template: ProjectTemplate
  createdAt: number
  updatedAt: number
}
