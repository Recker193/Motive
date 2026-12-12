import { cn } from '@/lib/cn'

interface BrandMarkProps {
  className?: string
}

export function BrandMark({ className }: BrandMarkProps) {
  return (
    <span className={cn('group inline-flex items-center gap-2.5 select-none', className)}>
      <span
        aria-hidden="true"
        className="relative grid size-8 place-items-center rounded-xl border border-line-strong bg-card shadow-soft transition-transform duration-300 ease-out group-hover:rotate-12"
      >
        <svg viewBox="0 0 24 24" className="size-4.5">
          <polygon
            points="12,3 20,12 12,21 4,12"
            fill="none"
            stroke="var(--ink-strong)"
            strokeWidth="1.7"
          />
          <circle cx="12" cy="12" r="2.6" fill="var(--accent)" />
        </svg>
      </span>
      <span className="font-display font-semibold tracking-tight text-ink-strong">
        Motive
      </span>
    </span>
  )
}
