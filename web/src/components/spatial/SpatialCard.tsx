import { useRef, type MouseEvent, type ReactNode } from 'react'
import { motion, useMotionValue, useSpring } from 'motion/react'
import { cn } from '@/lib/cn'
import { useMotionEnabled } from '@/lib/motion'

interface SpatialCardProps {
  children: ReactNode
  tone?: 'card' | 'panel' | 'plain'
  interactive?: boolean
  maxTilt?: number
  className?: string
}

const tones = {
  card: 'border-line bg-card shadow-soft',
  panel: 'border-line bg-panel',
  plain: 'border-transparent bg-transparent',
} as const

/**
 * Tactile card surface with GPU-driven pointer-tracking perspective tilt and a
 * subtle optical sheen. Tilt updates MotionValues directly so pointer movement
 * never triggers React re-renders.
 */
export function SpatialCard({
  children,
  tone = 'card',
  interactive = true,
  maxTilt = 3.2,
  className,
}: SpatialCardProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const motionEnabled = useMotionEnabled()

  const rotateXRaw = useMotionValue(0)
  const rotateYRaw = useMotionValue(0)
  const rotateX = useSpring(rotateXRaw, { stiffness: 320, damping: 28, mass: 0.6 })
  const rotateY = useSpring(rotateYRaw, { stiffness: 320, damping: 28, mass: 0.6 })

  const canTilt =
    motionEnabled &&
    interactive &&
    typeof window !== 'undefined' &&
    window.matchMedia('(pointer: fine)').matches

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (!canTilt || !containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return

    const px = (event.clientX - rect.left) / rect.width
    const py = (event.clientY - rect.top) / rect.height

    rotateYRaw.set((px - 0.5) * maxTilt * 2)
    rotateXRaw.set((0.5 - py) * maxTilt * 2)

    containerRef.current.style.setProperty('--glint-x', `${(px * 100).toFixed(1)}%`)
    containerRef.current.style.setProperty('--glint-y', `${(py * 100).toFixed(1)}%`)
  }

  const handleMouseLeave = () => {
    rotateXRaw.set(0)
    rotateYRaw.set(0)
  }

  if (!canTilt) {
    return (
      <div
        className={cn(
          'rounded-card border',
          tones[tone],
          interactive &&
            'transition duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift',
          className,
        )}
      >
        {children}
      </div>
    )
  }

  return (
    <div style={{ perspective: 960 }}>
      <motion.div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          rotateX,
          rotateY,
          transformStyle: 'preserve-3d',
        }}
        whileHover={{ y: -2 }}
        transition={{ duration: 0.2 }}
        className={cn(
          'spatial-glint relative overflow-hidden rounded-card border transition-colors duration-200 hover:border-line-strong hover:shadow-lift',
          tones[tone],
          className,
        )}
      >
        {children}
      </motion.div>
    </div>
  )
}
