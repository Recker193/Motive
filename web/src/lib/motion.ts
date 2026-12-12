import { useReducedMotion } from 'motion/react'
import type { Transition, Variants } from 'motion/react'
import { usePreferences } from '@/providers/PreferencesProvider'

/** Shared studio easing curves (Part II § 8.2). */
export const MOTION_CURVES = {
  standard: [0.2, 0, 0, 1] as const,
  enter: [0, 0, 0.2, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
  editorial: [0.22, 1, 0.36, 1] as const,
} as const

/** Shared motion duration scale in seconds (Part II § 8.1). */
export const MOTION_DURATIONS = {
  feedback: 0.14,
  hover: 0.2,
  small: 0.22,
  panel: 0.3,
  reveal: 0.48,
  editorial: 0.72,
} as const

/** Primary studio ease-out curve matching --animate-rise in index.css. */
export const MOTION_EASE = MOTION_CURVES.editorial

export const MOTION_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.9,
}

export const MOTION_SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 28,
  mass: 1,
}

export const MOTION_SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 36,
  mass: 0.75,
}

export const MOTION_VIEWPORT = {
  once: true,
  amount: 0.14,
} as const

/**
 * Combines OS-level prefers-reduced-motion with Motive's in-app Reduce Motion toggle.
 */
export function useMotionEnabled(): boolean {
  const { preferences } = usePreferences()
  const systemReduced = useReducedMotion()
  return !preferences.reduceMotion && !systemReduced
}

export function createPageVariants(motionEnabled: boolean): Variants {
  if (!motionEnabled) {
    return {
      initial: { opacity: 1, y: 0 },
      animate: { opacity: 1, y: 0 },
    }
  }
  return {
    initial: { opacity: 0, y: 10 },
    animate: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.32, ease: MOTION_EASE },
    },
  }
}

export function createStaggerContainer(
  motionEnabled: boolean,
  stagger = 0.05,
  delay = 0.02,
): Variants {
  if (!motionEnabled) {
    return {
      hidden: { opacity: 1 },
      visible: { opacity: 1 },
    }
  }
  return {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: stagger,
        delayChildren: delay,
      },
    },
  }
}

export function createStaggerItem(motionEnabled: boolean): Variants {
  if (!motionEnabled) {
    return {
      hidden: { opacity: 1, y: 0 },
      visible: { opacity: 1, y: 0 },
    }
  }
  return {
    hidden: { opacity: 0, y: 14 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.38, ease: MOTION_EASE },
    },
  }
}
