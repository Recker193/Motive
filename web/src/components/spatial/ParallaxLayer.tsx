import { useRef, type ReactNode } from 'react'
import { motion, useScroll, useSpring, useTransform } from 'motion/react'
import { cn } from '@/lib/cn'
import { useMotionEnabled } from '@/lib/motion'

interface ParallaxLayerProps {
  children?: ReactNode
  offset?: [number, number]
  scaleRange?: [number, number]
  className?: string
  ariaHidden?: boolean
}

/**
 * Scroll-linked parallax wrapper using GPU-composited transforms only.
 * Degrades to static positioning when reduced motion is preferred.
 */
export function ParallaxLayer({
  children,
  offset = [-16, 24],
  scaleRange,
  className,
  ariaHidden,
}: ParallaxLayerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const motionEnabled = useMotionEnabled()

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  })

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    mass: 0.4,
  })

  const y = useTransform(smoothProgress, [0, 1], offset)
  const scale = useTransform(
    smoothProgress,
    [0, 1],
    scaleRange ?? [1, 1],
  )

  if (!motionEnabled) {
    return (
      <div ref={ref} aria-hidden={ariaHidden} className={className}>
        {children}
      </div>
    )
  }

  return (
    <div ref={ref} aria-hidden={ariaHidden} className={cn('will-change-transform', className)}>
      <motion.div
        style={{
          y,
          scale: scaleRange ? scale : undefined,
        }}
      >
        {children}
      </motion.div>
    </div>
  )
}
