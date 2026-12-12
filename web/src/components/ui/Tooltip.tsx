import { cloneElement, useId, type ReactElement } from 'react'
import { cn } from '@/lib/cn'

interface TooltipProps {
  label: string
  side?: 'top' | 'bottom'
  children: ReactElement
  className?: string
}

/**
 * Hover/focus hint for icon-only controls.
 * The child keeps its own semantics; we only add aria-describedby so the
 * hint is announced by assistive technology rather than being visual-only.
 */
export function Tooltip({
  label,
  side = 'top',
  children,
  className,
}: TooltipProps) {
  const id = useId()
  const existing = (children.props as Record<string, unknown>)[
    'aria-describedby'
  ] as string | undefined

  const trigger = cloneElement(children as ReactElement<Record<string, unknown>>, {
    'aria-describedby': [existing, id].filter(Boolean).join(' '),
  })

  return (
    <span className={cn('group/tooltip relative inline-flex', className)}>
      {trigger}
      <span
        id={id}
        role="tooltip"
        className={cn(
          'pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-lg border border-line-strong bg-ink-strong px-2.5 py-1.5 text-xs font-medium text-paper opacity-0 shadow-lift transition duration-150',
          'group-focus-within/tooltip:opacity-100 group-hover/tooltip:opacity-100',
          side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
        )}
      >
        {label}
      </span>
    </span>
  )
}
