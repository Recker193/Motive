import { useRef, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
}

interface SegmentedControlProps<T extends string> {
  label: string
  value: T
  options: SegmentedOption<T>[]
  onChange: (value: T) => void
  size?: 'sm' | 'md'
  hideLabel?: boolean
  className?: string
}

/**
 * Single-select segmented control built on a radiogroup, so arrow keys,
 * Tab and screen readers behave as users expect.
 */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  size = 'md',
  hideLabel = false,
  className,
}: SegmentedControlProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const move = (from: number, delta: number) => {
    const next = (from + delta + options.length) % options.length
    onChange(options[next].value)
    refs.current[next]?.focus()
  }

  return (
    <div className={cn('space-y-2', className)}>
      <span
        className={cn(
          'text-sm font-semibold text-ink-strong',
          hideLabel && 'sr-only',
        )}
      >
        {label}
      </span>
      <div
        role="radiogroup"
        aria-label={label}
        className="inline-flex rounded-full border border-line bg-panel p-1 shadow-soft"
      >
        {options.map((option, index) => {
          const selected = option.value === value
          return (
            <button
              key={option.value}
              ref={(node) => {
                refs.current[index] = node
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(option.value)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                  event.preventDefault()
                  move(index, 1)
                } else if (
                  event.key === 'ArrowLeft' ||
                  event.key === 'ArrowUp'
                ) {
                  event.preventDefault()
                  move(index, -1)
                } else if (event.key === 'Home') {
                  event.preventDefault()
                  move(0, 0)
                } else if (event.key === 'End') {
                  event.preventDefault()
                  move(0, options.length - 1)
                }
              }}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition duration-200',
                size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-[0.8125rem]',
                selected
                  ? 'bg-accent text-accent-contrast shadow-soft'
                  : 'text-ink-muted hover:text-ink-strong',
              )}
            >
              {option.icon && (
                <span aria-hidden="true" className="grid place-items-center">
                  {option.icon}
                </span>
              )}
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
