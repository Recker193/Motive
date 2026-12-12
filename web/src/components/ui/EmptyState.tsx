import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { MOTION_EASE, useMotionEnabled } from '@/lib/motion'

interface EmptyStateProps {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
  compact?: boolean
  className?: string
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  const motionEnabled = useMotionEnabled()

  return (
    <motion.div
      initial={motionEnabled ? { opacity: 0, y: 12 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: MOTION_EASE }}
      className={cn(
        'relative flex flex-col items-center justify-center overflow-hidden rounded-card border border-dashed border-line-strong bg-card/70 text-center shadow-soft',
        compact ? 'gap-3 px-6 py-8' : 'gap-4 px-8 py-14',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-12 -top-12 h-28 rounded-full bg-accent/10 blur-2xl"
      />
      <motion.span
        aria-hidden="true"
        animate={
          motionEnabled
            ? { y: [0, -3, 0] }
            : undefined
        }
        transition={
          motionEnabled
            ? { duration: 4.5, repeat: Infinity, ease: 'easeInOut' }
            : undefined
        }
        className="relative grid size-12 place-items-center rounded-full border border-line bg-panel text-accent-ink shadow-soft"
      >
        {icon}
      </motion.span>
      <div className="relative max-w-sm space-y-1.5">
        <h3 className="text-lg">{title}</h3>
        <p className="text-sm leading-relaxed text-ink-muted">{description}</p>
      </div>
      {action && <div className="relative pt-1">{action}</div>}
    </motion.div>
  )
}
