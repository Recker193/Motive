import { useRef, type MouseEvent, type ReactNode } from 'react'
import { motion, useMotionValue, useScroll, useSpring, useTransform } from 'motion/react'
import { cn } from '@/lib/cn'
import { useMotionEnabled } from '@/lib/motion'
import { useViewportTier } from './useViewportTier'

type ParallaxDepth = 'background' | 'atmosphere' | 'primary' | 'foreground'

const DEPTH_OFFSETS: Record<ParallaxDepth, [number, number]> = {
  background: [-8, 10],
  atmosphere: [-14, 18],
  primary: [-20, 24],
  foreground: [-28, 34],
}

interface LayeredParallaxSceneProps {
  children: ReactNode
  pointerReactive?: boolean
  className?: string
}

/**
 * Composable multi-layer parallax stage. Normal scrolling stays intact;
 * tablet reduces movement by 50%; mobile and reduced-motion render statically.
 */
export function LayeredParallaxScene({
  children,
  pointerReactive = false,
  className,
}: LayeredParallaxSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const motionEnabled = useMotionEnabled()
  const { tier, pointerFine } = useViewportTier()

  const pointerX = useMotionValue(0)
  const pointerY = useMotionValue(0)
  const smoothX = useSpring(pointerX, { stiffness: 180, damping: 28, mass: 0.6 })
  const smoothY = useSpring(pointerY, { stiffness: 180, damping: 28, mass: 0.6 })

  const canPointerMove = motionEnabled && pointerReactive && tier === 'desktop' && pointerFine

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (!canPointerMove || !containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const nx = (event.clientX - rect.left) / rect.width - 0.5
    const ny = (event.clientY - rect.top) / rect.height - 0.5
    pointerX.set(nx * 10)
    pointerY.set(ny * 8)
  }

  const handleMouseLeave = () => {
    pointerX.set(0)
    pointerY.set(0)
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={canPointerMove ? handleMouseMove : undefined}
      onMouseLeave={canPointerMove ? handleMouseLeave : undefined}
      className={cn('relative', className)}
    >
      {canPointerMove ? (
        <motion.div style={{ x: smoothX, y: smoothY }} className="relative">
          {children}
        </motion.div>
      ) : (
        children
      )}
    </div>
  )
}

interface ParallaxDepthLayerProps {
  children?: ReactNode
  depth?: ParallaxDepth
  className?: string
  ariaHidden?: boolean
}

export function ParallaxDepthLayer({
  children,
  depth = 'primary',
  className,
  ariaHidden,
}: ParallaxDepthLayerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const motionEnabled = useMotionEnabled()
  const { tier } = useViewportTier()

  const active = motionEnabled && tier !== 'mobile'
  const factor = tier === 'tablet' ? 0.5 : 1
  const [start, end] = DEPTH_OFFSETS[depth]

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  })

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 32,
    mass: 0.4,
  })

  const y = useTransform(smoothProgress, [0, 1], [start * factor, end * factor])

  if (!active) {
    return (
      <div ref={ref} aria-hidden={ariaHidden} className={className}>
        {children}
      </div>
    )
  }

  return (
    <div ref={ref} aria-hidden={ariaHidden} className={className}>
      <motion.div style={{ y }}>{children}</motion.div>
    </div>
  )
}
