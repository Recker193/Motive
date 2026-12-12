import { type ReactNode } from 'react'
import { cn } from '@/lib/cn'

interface SectionHeadingProps {
  label?: string
  title: string
  actions?: ReactNode
  className?: string
}

export function SectionHeading({ label, title, actions, className }: SectionHeadingProps) {
  return (
    <div className={cn('flex items-start justify-between gap-4 mb-4', className)}>
      <div>
        {label && <p className="eyebrow mb-1">{label}</p>}
        <h2 className="text-xl text-ink-strong">{title}</h2>
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  )
}
