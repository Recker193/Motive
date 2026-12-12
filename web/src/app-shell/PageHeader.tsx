import { type ReactNode } from 'react'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { MOTION_EASE, useMotionEnabled } from '@/lib/motion'

interface PageHeaderProps {
  title: string
  description?: string
  eyebrow?: string
  actions?: ReactNode
  className?: string
}

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  className,
}: PageHeaderProps) {
  const motionEnabled = useMotionEnabled()

  return (
    <motion.header
      initial={motionEnabled ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.34, ease: MOTION_EASE }}
      className={cn(
        'flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-8',
        className,
      )}
    >
      <div>
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="text-2xl sm:text-3xl text-ink-strong">{title}</h1>
        {description && (
          <p className="text-ink-muted mt-2 max-w-2xl text-pretty">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </motion.header>
  )
}
