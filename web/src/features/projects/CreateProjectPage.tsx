import { useNavigate, useSearchParams } from 'react-router-dom'
import { usePageTitle } from '@/lib/usePageTitle'
import { useProjects } from './ProjectProvider'
import { PageHeader } from '@/app-shell'
import { Card } from '@/components/ui'
import { CreateProjectForm } from './CreateProjectForm'
import { useToast } from '@/providers/ToastProvider'
import type { ProjectTemplate } from './types'

export function CreateProjectPage() {
  usePageTitle('New Project')
  const navigate = useNavigate()
  const { createProject } = useProjects()
  const { toast } = useToast()
  const [searchParams] = useSearchParams()

  const templateParam = searchParams.get('template') as ProjectTemplate | null
  const initialTemplate: ProjectTemplate =
    templateParam && ['blank', 'video', 'podcast', 'article', 'social'].includes(templateParam)
      ? templateParam
      : 'blank'

  const handleSubmit = (data: { name: string, description: string, template: ProjectTemplate }) => {
    createProject(data)
    toast('Project created', { tone: 'success' })
    navigate('/app/projects')
  }

  const handleCancel = () => {
    navigate('/app/projects')
  }

  return (
    <div className="max-w-2xl mx-auto">
      <PageHeader
        title="Create new project"
        description="Set up your project and choose a template to get started."
      />

      <Card tone="card" className="p-6">
        <CreateProjectForm
          initialTemplate={initialTemplate}
          onSubmit={handleSubmit}
          onCancel={handleCancel}
          submitLabel="Create project"
        />
      </Card>
    </div>
  )
}
