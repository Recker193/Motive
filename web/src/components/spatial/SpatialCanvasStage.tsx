import {
  Component,
  Suspense,
  useCallback,
  useState,
  type ReactNode,
} from 'react'
import { Pause, Play } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useMotionEnabled } from '@/lib/motion'
import { useViewportTier } from '@/components/visual'

interface CanvasBoundaryProps {
  children: ReactNode
  fallback: ReactNode
}

interface CanvasBoundaryState {
  failed: boolean
}

class SpatialErrorBoundary extends Component<CanvasBoundaryProps, CanvasBoundaryState> {
  state: CanvasBoundaryState = { failed: false }

  static getDerivedStateFromError(): CanvasBoundaryState {
    return { failed: true }
  }

  render() {
    if (this.state.failed) return this.props.fallback
    return this.props.children
  }
}

export interface SpatialCanvasRenderProps {
  motionEnabled: boolean
  onUnsupported: () => void
}

interface SpatialCanvasStageProps {
  eyebrow: string
  footerLeft: string
  footerHint?: string
  fallback: ReactNode
  children: (props: SpatialCanvasRenderProps) => ReactNode
  extraControls?: ReactNode
  heightClassName?: string
  className?: string
}

/**
 * Shared accessible stage wrapper for lazy-loaded 3D scenes.
 * Handles WebGL error boundaries, mobile/reduced-motion fallbacks, and Pause/Play.
 */
export function SpatialCanvasStage({
  eyebrow,
  footerLeft,
  footerHint = 'Drag to orbit',
  fallback,
  children,
  extraControls,
  heightClassName = 'h-56 sm:h-64',
  className,
}: SpatialCanvasStageProps) {
  const motionEnabled = useMotionEnabled()
  const { tier } = useViewportTier()
  const [webglUnsupported, setWebglUnsupported] = useState(false)
  const [paused, setPaused] = useState(false)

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
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="eyebrow">{eyebrow}</span>
        {canUseWebGL ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-pressed={paused}
              aria-label={paused ? `Resume ${eyebrow} motion` : `Pause ${eyebrow} motion`}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-card/85 px-2.5 py-1 font-mono text-[0.65rem] font-medium uppercase tracking-wider text-ink-muted transition hover:border-line-strong hover:text-ink-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70"
            >
              {paused ? (
                <Play className="size-3 text-accent-ink" aria-hidden="true" />
              ) : (
                <Pause className="size-3 text-ink-muted" aria-hidden="true" />
              )}
              {paused ? 'Play' : 'Pause'}
            </button>
            {extraControls}
          </div>
        ) : (
          <span className="rounded-full border border-line bg-card/75 px-2.5 py-1 font-mono text-[0.65rem] uppercase tracking-wider text-ink-muted">
            {!motionEnabled ? 'Reduced motion' : tier === 'mobile' ? '2D view' : 'Static mode'}
          </span>
        )}
      </div>

      <div className={cn('relative z-10 my-2 w-full', heightClassName)}>
        {canUseWebGL ? (
          <SpatialErrorBoundary fallback={fallback}>
            <Suspense fallback={fallback}>
              {children({ motionEnabled: activeMotion, onUnsupported: handleUnsupported })}
            </Suspense>
          </SpatialErrorBoundary>
        ) : (
          fallback
        )}
      </div>

      <div className="relative z-10 flex items-center justify-between gap-2 border-t border-line/80 pt-2.5 text-xs text-ink-muted">
        <span>{footerLeft}</span>
        <span className="font-mono text-[0.6875rem] text-accent-ink">
          {activeMotion ? footerHint : paused ? 'Paused' : 'Static view'}
        </span>
      </div>
    </div>
  )
}
