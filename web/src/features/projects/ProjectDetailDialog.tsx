import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Trash } from 'lucide-react'
import { Dialog, Button, buttonClasses, SegmentedControl, Dropdown, type DropdownItem } from '@/components/ui'
import { StatusBadge } from './StatusBadge'
import { TemplateChip } from './TemplateChip'
import { formatRelativeTime, formatDate } from '@/lib/format'
import type { Project, ProjectStatus } from './types'

interface ProjectDetailDialogProps {
  open: boolean
  onClose: () => void
  project: Project
  onStatusChange: (status: ProjectStatus) => void
  onDelete: () => void
}

const STATUS_OPTIONS: { value: ProjectStatus, label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'review', label: 'Review' },
  { value: 'published', label: 'Published' },
]

export function ProjectDetailDialog({
  open,
  onClose,
  project,
  onStatusChange,
  onDelete,
}: ProjectDetailDialogProps) {
  const [confirmFor, setConfirmFor] = useState<string | null>(null)

  const handleStatusChange = (value: string) => {
    onStatusChange(value as ProjectStatus)
  }

  const handleDeleteClick = () => {
    if (confirmFor === project.id) {
      onDelete()
      setConfirmFor(null)
      onClose()
    } else {
      setConfirmFor(project.id)
    }
  }

  const closeAndReset = () => {
    setConfirmFor(null)
    onClose()
  }

  const dropdownItems: DropdownItem[] = [
    {
      key: 'delete',
      label: confirmFor === project.id ? 'Confirm delete' : 'Delete project',
      onSelect: handleDeleteClick,
      icon: <Trash className="w-4 h-4" />,
      tone: 'danger',
    },
  ]

  return (
    <Dialog
      open={open}
      onClose={closeAndReset}
      title={project.name}
      size="lg"
      footer={
        <div className="flex items-center justify-between">
          <Dropdown
            items={dropdownItems}
            trigger={
              <Button variant="danger" size="sm">
                <Trash className="w-4 h-4 mr-2" />
                Delete
              </Button>
            }
            label="Actions"
            align="start"
          />
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={closeAndReset}>
              Close
            </Button>
            <Link
              to={`/app/projects/${project.id}`}
              onClick={closeAndReset}
              className={buttonClasses({ variant: 'primary' })}
            >
              Open Workspace
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <TemplateChip template={project.template} />
          <StatusBadge status={project.status} />
        </div>

        {project.description && (
          <div>
            <p className="text-ink">{project.description}</p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="eyebrow mb-1">Created</p>
            <p className="text-ink-muted">{formatDate(new Date(project.createdAt).toISOString())}</p>
          </div>
          <div>
            <p className="eyebrow mb-1">Last updated</p>
            <p className="text-ink-muted">{formatRelativeTime(new Date(project.updatedAt).toISOString())}</p>
          </div>
        </div>

        <div>
          <SegmentedControl
            label="Status"
            value={project.status}
            options={STATUS_OPTIONS}
            onChange={handleStatusChange}
          />
        </div>
      </div>
    </Dialog>
  )
}
