import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { MOTION_EASE, MOTION_VIEWPORT, useMotionEnabled } from '@/lib/motion'

interface ScrollRevealProps {
  children: ReactNode
  delay?: number
  yOffset?: number
  className?: string
}

/**
 * Scroll-triggered section reveal that preserves layout geometry and honors
 * reduced-motion preferences.
 */
export function ScrollReveal({
  children,
  delay = 0,
  yOffset = 14,
  className,
}: ScrollRevealProps) {
  const motionEnabled = useMotionEnabled()

  if (!motionEnabled) {
    return <div className={className}>{children}</div>
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={MOTION_VIEWPORT}
      transition={{ duration: 0.44, delay, ease: MOTION_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  )
}
