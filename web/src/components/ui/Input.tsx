import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '@/lib/cn'

const control =
  'w-full rounded-xl border bg-card px-3.5 text-sm text-ink-strong shadow-soft transition duration-200 placeholder:text-ink-muted/70 hover:border-line-strong focus:border-accent-ink focus:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_16%,transparent)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60'

export interface InputProps extends ComponentPropsWithoutRef<'input'> {
  invalid?: boolean
}

export function Input({ invalid = false, className, ...rest }: InputProps) {
  return (
    <input
      className={cn(
        control,
        'h-11',
        invalid
          ? 'border-danger focus:border-danger'
          : 'border-line',
        className,
      )}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  )
}
