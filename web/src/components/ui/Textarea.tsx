import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '@/lib/cn'

export interface TextareaProps
  extends ComponentPropsWithoutRef<'textarea'> {
  invalid?: boolean
}

export function Textarea({
  invalid = false,
  className,
  rows = 4,
  ...rest
}: TextareaProps) {
  return (
    <textarea
      rows={rows}
      className={cn(
        'w-full resize-y rounded-xl border bg-card px-3.5 py-3 text-sm leading-relaxed text-ink-strong shadow-soft transition duration-200 placeholder:text-ink-muted/70 hover:border-line-strong focus:border-accent-ink focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_16%,transparent)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60',
        invalid ? 'border-danger focus:border-danger' : 'border-line',
        className,
      )}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  )
}
