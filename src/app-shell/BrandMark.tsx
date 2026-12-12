import { cn } from '@/lib/cn'

interface BrandMarkProps {
  className?: string
}

export function BrandMark({ className }: BrandMarkProps) {
  return (
    <span className={cn('font-display font-semibold text-ink-strong', className)}>
      Motive
    </span>
  )
}
