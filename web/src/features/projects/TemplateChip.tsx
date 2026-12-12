import { cn } from '@/lib/cn'
import { getTemplate } from './templates'
import type { ProjectTemplate } from './types'

interface TemplateChipProps {
  template: ProjectTemplate
  className?: string
}

export function TemplateChip({ template, className }: TemplateChipProps) {
  const { label, icon: Icon } = getTemplate(template)

  return (
    <span className={cn('inline-flex items-center gap-1.5 text-ink-muted text-sm', className)}>
      <Icon className="w-3.5 h-3.5" />
      {label}
    </span>
  )
}
