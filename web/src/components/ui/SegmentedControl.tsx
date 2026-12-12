import { useId, useRef, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { MOTION_SPRING_SNAPPY, useMotionEnabled } from '@/lib/motion'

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
 * Single-select segmented control built on a radiogroup with a spring-animated
 * active pill indicator. Arrow keys, Tab and screen readers work natively.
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
  const pillId = useId()
  const motionEnabled = useMotionEnabled()

  const move = (from: number, delta: number) => {
    const next = (from + delta + options.length) % options.length
    onChange(options[next].value)
    refs.current[next]?.focus()
  }

  return (
    <div className={cn('space-y-2', className)}>
      <span
        className={cn(
          'block text-sm font-semibold text-ink-strong',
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
                'relative inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition-colors duration-200',
                size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-[0.8125rem]',
                selected
                  ? 'text-accent-contrast'
                  : 'text-ink-muted hover:text-ink-strong',
              )}
            >
              {selected &&
                (motionEnabled ? (
                  <motion.span
                    layoutId={`segmented-pill-${pillId}`}
                    transition={MOTION_SPRING_SNAPPY}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-accent shadow-soft"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-accent shadow-soft"
                  />
                ))}
              {option.icon && (
                <span aria-hidden="true" className="relative z-10 grid place-items-center">
                  {option.icon}
                </span>
              )}
              <span className="relative z-10">{option.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
