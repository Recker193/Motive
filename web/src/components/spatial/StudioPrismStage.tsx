import { Component, Suspense, lazy, useCallback, useState, type ReactNode } from 'react'
import { Pause, Play, Sparkles } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useMotionEnabled } from '@/lib/motion'
import { useViewportTier } from '@/components/visual'
import { StudioPrismFallback } from './StudioPrismFallback'

const StudioPrismCanvas = lazy(() => import('./StudioPrismCanvas'))

interface CanvasBoundaryProps {
  children: ReactNode
  fallback: ReactNode
}

interface CanvasBoundaryState {
  failed: boolean
}

class CanvasErrorBoundary extends Component<CanvasBoundaryProps, CanvasBoundaryState> {
  state: CanvasBoundaryState = { failed: false }

  static getDerivedStateFromError(): CanvasBoundaryState {
    return { failed: true }
  }

  render() {
    if (this.state.failed) return this.props.fallback
    return this.props.children
  }
}

interface StudioPrismStageProps {
  className?: string
  heightClassName?: string
}

/**
 * Isolated, lazy-loaded 3D visual centerpiece representing Motive's unified
 * creative engine. Falls back seamlessly on mobile, when WebGL is unavailable,
 * or when reduced motion is enabled, and provides an explicit Pause/Play control.
 */
export function StudioPrismStage({
  className,
  heightClassName = 'h-52 sm:h-60',
}: StudioPrismStageProps) {
  const motionEnabled = useMotionEnabled()
  const { tier } = useViewportTier()
  const [webglUnsupported, setWebglUnsupported] = useState(false)
  const [paused, setPaused] = useState(false)
  const [pulseCount, setPulseCount] = useState(0)

  const handleUnsupported = useCallback(() => {
    setWebglUnsupported(true)
  }, [])

  const canUseWebGL = !webglUnsupported && motionEnabled && tier !== 'mobile'
  const activeMotion = canUseWebGL && !paused

  return (
    <div
      className={cn(
        'relative flex flex-col justify-between overflow-hidden rounded-card border border-line bg-panel/70 p-4 sm:p-5 shadow-soft',
        className,
      )}
    >
      {/* Subtle radial studio lighting behind focal prism */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_68%_28%,color-mix(in_oklab,var(--accent)_13%,transparent),transparent_58%),radial-gradient(circle_at_24%_82%,color-mix(in_oklab,var(--wood)_10%,transparent),transparent_55%)]"
      />

      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="eyebrow">Optical Core</span>
        {canUseWebGL ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-pressed={paused}
              aria-label={paused ? 'Resume 3D motion' : 'Pause 3D motion'}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-card/85 px-2.5 py-1 font-mono text-[0.65rem] font-medium uppercase tracking-wider text-ink-muted transition hover:border-line-strong hover:text-ink-strong"
            >
              {paused ? (
                <Play className="size-3 text-accent-ink" aria-hidden="true" />
              ) : (
                <Pause className="size-3 text-ink-muted" aria-hidden="true" />
              )}
              {paused ? 'Play' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={() => setPulseCount((count) => count + 1)}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card/85 px-2.5 py-1 font-mono text-[0.65rem] font-medium uppercase tracking-wider text-ink-muted transition hover:border-line-strong hover:text-ink-strong"
            >
              <Sparkles className="size-3 text-accent-ink" aria-hidden="true" />
              Refract
            </button>
          </div>
        ) : (
          <span className="rounded-full border border-line bg-card/75 px-2.5 py-1 font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
            {!motionEnabled ? 'Reduced motion' : tier === 'mobile' ? '2D emblem' : 'Static mode'}
          </span>
        )}
      </div>

      <div
        className={cn('relative z-10 my-2 w-full', heightClassName)}
        onClick={() => {
          if (activeMotion) {
            setPulseCount((count) => count + 1)
          }
        }}
      >
        {canUseWebGL ? (
          <CanvasErrorBoundary fallback={<StudioPrismFallback />}>
            <Suspense fallback={<StudioPrismFallback />}>
              <StudioPrismCanvas
                motionEnabled={activeMotion}
                pulseCount={pulseCount}
                onUnsupported={handleUnsupported}
              />
            </Suspense>
          </CanvasErrorBoundary>
        ) : (
          <StudioPrismFallback />
        )}
      </div>

      <div className="relative z-10 flex items-center justify-between gap-2 border-t border-line/80 pt-2.5 text-xs text-ink-muted">
        <span>Script · Frame · Sound · Cut</span>
        <span className="font-mono text-[0.6875rem] text-accent-ink">
          {activeMotion ? 'Drag to orbit' : paused ? 'Paused' : 'Static view'}
        </span>
      </div>
    </div>
  )
}
