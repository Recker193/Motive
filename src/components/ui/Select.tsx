import type { ComponentPropsWithoutRef } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface SelectProps extends ComponentPropsWithoutRef<'select'> {
  invalid?: boolean
}

/**
 * Native select, styled to match inputs. Staying native keeps the platform
 * picker, keyboard behaviour and screen-reader support intact.
 */
export function Select({
  invalid = false,
  className,
  children,
  ...rest
}: SelectProps) {
  return (
    <div className="relative">
      <select
        className={cn(
          'h-11 w-full appearance-none rounded-xl border bg-card pl-3.5 pr-10 text-sm font-medium text-ink-strong shadow-soft transition duration-200 hover:border-line-strong focus:border-accent-ink disabled:cursor-not-allowed disabled:opacity-60',
          invalid ? 'border-danger focus:border-danger' : 'border-line',
          className,
        )}
        aria-invalid={invalid || undefined}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
      />
    </div>
  )
}
