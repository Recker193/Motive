import { motion, useScroll, useSpring } from 'motion/react'
import { useMotionEnabled } from '@/lib/motion'

/**
 * Subtle studio hairline indicator tracking vertical scroll progress without
 * altering document layout.
 */
export function ScrollProgressBar() {
  const motionEnabled = useMotionEnabled()
  const { scrollYProgress } = useScroll()
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 34,
    restDelta: 0.001,
  })

  if (!motionEnabled) return null

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-gradient-to-r from-accent/40 via-accent to-wood/70"
    />
  )
}
