import { lazy } from 'react'
import { SpatialCanvasStage } from './SpatialCanvasStage'
import type { SpatialStageWeight } from './WorkspaceLayersCanvas'

const WorkspaceLayersCanvas = lazy(() => import('./WorkspaceLayersCanvas'))

const DEFAULT_STAGES: SpatialStageWeight[] = [
  { label: 'Production', weight: 0 },
  { label: 'Review', weight: 0 },
  { label: 'Delivered', weight: 0 },
]

function WorkspaceLayersFallback({ stages }: { stages: SpatialStageWeight[] }) {
  const count = Math.max(stages.length, 1)
  return (
    <svg
      viewBox="0 0 280 160"
      role="img"
      aria-label={`Production stage stack: ${stages
        .map((stage) => `${stage.label} ${Math.round(stage.weight * 100)}%`)
        .join(', ')}`}
      className="h-full w-full"
    >
      {stages.map((stage, idx) => {
        const step = count > 1 ? idx / (count - 1) : 0.5
        const y = 132 - idx * Math.max(12, 110 / count)
        return (
          <rect
            key={stage.label}
            x={48 + step * 18}
            y={y}
            width={184 - step * 36}
            height="12"
            rx="3"
            fill="var(--accent)"
            fillOpacity={0.18 + stage.weight * 0.72}
            stroke="var(--accent)"
            strokeOpacity={0.35 + stage.weight * 0.45}
          />
        )
      })}
    </svg>
  )
}

interface WorkspaceLayersStageProps {
  className?: string
  heightClassName?: string
  /** One entry per production stage; weight is 0–1 for how much work sits there. */
  stages?: SpatialStageWeight[]
}

export function WorkspaceLayersStage({
  className,
  heightClassName = 'h-48 sm:h-56',
  stages = DEFAULT_STAGES,
}: WorkspaceLayersStageProps) {
  return (
    <SpatialCanvasStage
      eyebrow="Stage Stack"
      footerLeft={`${stages.length} stages · live task load`}
      fallback={<WorkspaceLayersFallback stages={stages} />}
      heightClassName={heightClassName}
      className={className}
    >
      {({ motionEnabled, onUnsupported }) => (
        <WorkspaceLayersCanvas
          motionEnabled={motionEnabled}
          stages={stages}
          onUnsupported={onUnsupported}
        />
      )}
    </SpatialCanvasStage>
  )
}
