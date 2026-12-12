import { useRef, type MouseEvent, type ReactNode } from 'react'
import { motion, useMotionValue, useScroll, useSpring, useTransform } from 'motion/react'
import { cn } from '@/lib/cn'
import { useMotionEnabled } from '@/lib/motion'
import { useViewportTier } from './useViewportTier'

export type ParallaxDepth =
  | 'background'
  | 'atmosphere'
  | 'midground'
  | 'primary'
  | 'foreground'

const DEPTH_OFFSETS: Record<ParallaxDepth, [number, number]> = {
  background: [-6, 8],
  atmosphere: [-12, 16],
  midground: [-18, 22],
  primary: [-22, 26],
  foreground: [-30, 36],
}

interface LayeredParallaxSceneProps {
  children: ReactNode
  pointerReactive?: boolean
  perspective?: boolean
  className?: string
}

/**
 * Composable 5-layer parallax stage. Normal scrolling stays intact;
 * tablet reduces movement by 50%; mobile and reduced-motion render statically.
 */
export function LayeredParallaxScene({
  children,
  pointerReactive = false,
  perspective = false,
  className,
}: LayeredParallaxSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const motionEnabled = useMotionEnabled()
  const { tier, pointerFine } = useViewportTier()

  const pointerX = useMotionValue(0)
  const pointerY = useMotionValue(0)
  const tiltX = useMotionValue(0)
  const tiltY = useMotionValue(0)

  const smoothX = useSpring(pointerX, { stiffness: 180, damping: 28, mass: 0.6 })
  const smoothY = useSpring(pointerY, { stiffness: 180, damping: 28, mass: 0.6 })
  const smoothTiltX = useSpring(tiltX, { stiffness: 160, damping: 26, mass: 0.7 })
  const smoothTiltY = useSpring(tiltY, { stiffness: 160, damping: 26, mass: 0.7 })

  const canPointerMove = motionEnabled && pointerReactive && tier === 'desktop' && pointerFine

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (!canPointerMove || !containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const nx = (event.clientX - rect.left) / rect.width - 0.5
    const ny = (event.clientY - rect.top) / rect.height - 0.5
    pointerX.set(nx * 10)
    pointerY.set(ny * 8)
    if (perspective) {
      tiltX.set(-ny * 2.2)
      tiltY.set(nx * 2.8)
    }
  }

  const handleMouseLeave = () => {
    pointerX.set(0)
    pointerY.set(0)
    tiltX.set(0)
    tiltY.set(0)
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={canPointerMove ? handleMouseMove : undefined}
      onMouseLeave={canPointerMove ? handleMouseLeave : undefined}
      style={canPointerMove && perspective ? { perspective: 1200 } : undefined}
      className={cn('relative', className)}
    >
      {canPointerMove ? (
        <motion.div
          style={{
            x: smoothX,
            y: smoothY,
            rotateX: perspective ? smoothTiltX : undefined,
            rotateY: perspective ? smoothTiltY : undefined,
          }}
          className="relative will-change-transform"
        >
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
  horizontalRange?: [number, number]
  scaleRange?: [number, number]
  opacityRange?: [number, number]
  className?: string
  ariaHidden?: boolean
}

export function ParallaxDepthLayer({
  children,
  depth = 'primary',
  horizontalRange,
  scaleRange,
  opacityRange,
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
  const x = useTransform(
    smoothProgress,
    [0, 1],
    horizontalRange ? [horizontalRange[0] * factor, horizontalRange[1] * factor] : [0, 0],
  )
  const scale = useTransform(smoothProgress, [0, 1], scaleRange ?? [1, 1])
  const opacity = useTransform(smoothProgress, [0, 0.5, 1], opacityRange ? [opacityRange[0], 1, opacityRange[1]] : [1, 1, 1])

  if (!active) {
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
          x: horizontalRange ? x : undefined,
          scale: scaleRange ? scale : undefined,
          opacity: opacityRange ? opacity : undefined,
        }}
      >
        {children}
      </motion.div>
    </div>
  )
}
