import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/cn'

interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const spinnerSizes = {
  sm: 'size-4',
  md: 'size-5',
  lg: 'size-7',
} as const

export function Spinner({ size = 'md', className }: SpinnerProps) {
  return (
    <LoaderCircle
      aria-hidden="true"
      className={cn('animate-spin text-accent-ink', spinnerSizes[size], className)}
    />
  )
}

interface LoadingStateProps {
  label?: string
  rows?: number
  className?: string
}

/** Block-level loading placeholder with an announced status. */
export function LoadingState({
  label = 'Loading content',
  rows = 3,
  className,
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('space-y-4', className)}
    >
      <span className="sr-only">{label}</span>
      <div className="flex items-center gap-2 text-sm font-medium text-ink-muted">
        <Spinner size="sm" />
        {label}
      </div>
      <div className="space-y-2.5" aria-hidden="true">
        {Array.from({ length: rows }, (_, index) => (
          <div
            key={index}
            className="h-3.5 animate-pulse rounded-full bg-sunken"
            style={{ width: `${92 - index * 12}%` }}
          />
        ))}
      </div>
    </div>
  )
}

interface SkeletonProps {
  className?: string
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-xl bg-sunken', className)}
    />
  )
}

/** Full-route fallback while a lazy page chunk loads. */
export function PageLoading({ label = 'Loading page' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid min-h-[50vh] place-items-center"
    >
      <div className="flex flex-col items-center gap-3">
        <Spinner size="lg" />
        <span className="text-sm font-medium text-ink-muted">{label}</span>
      </div>
    </div>
  )
}
