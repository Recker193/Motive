import { lazy, Suspense, useCallback, useState } from 'react'
import { useMotionEnabled } from '@/lib/motion'

const HeroDepthCanvas = lazy(() => import('./HeroDepthCanvas'))

/** Decorative 3D layer behind the hero. Renders nothing when motion is reduced or WebGL fails. */
export function HeroBackdrop() {
  const motion = useMotionEnabled()
  const [failed, setFailed] = useState(false)
  const onUnsupported = useCallback(() => setFailed(true), [])
  if (!motion || failed) return null
  return (
    <div aria-hidden="true" className="pointer-events-none absolute -top-8 bottom-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden">
      <Suspense fallback={null}>
        <HeroDepthCanvas onUnsupported={onUnsupported} />
      </Suspense>
    </div>
  )
}
