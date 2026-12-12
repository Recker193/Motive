import { Dialog } from '@/components/ui'
import { CreateProjectForm } from './CreateProjectForm'
import type { ProjectTemplate } from './types'

interface CreateProjectDialogProps {
  open: boolean
  onClose: () => void
  initialTemplate?: ProjectTemplate
  onCreate: (data: { name: string, description: string, template: ProjectTemplate }) => void
}

export function CreateProjectDialog({
  open,
  onClose,
  initialTemplate,
  onCreate,
}: CreateProjectDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Create new project"
      size="lg"
    >
      <CreateProjectForm
        initialTemplate={initialTemplate}
        onSubmit={onCreate}
        onCancel={onClose}
      />
    </Dialog>
  )
}
