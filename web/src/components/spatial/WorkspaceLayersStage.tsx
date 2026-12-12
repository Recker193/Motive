import { lazy } from 'react'
import { SpatialCanvasStage } from './SpatialCanvasStage'

const WorkspaceLayersCanvas = lazy(() => import('./WorkspaceLayersCanvas'))

function WorkspaceLayersFallback() {
  return (
    <svg
      viewBox="0 0 280 160"
      role="img"
      aria-label="Workspace layer stack diagram"
      className="h-full w-full"
    >
      {[114, 88, 62, 36].map((y, idx) => (
        <rect
          key={y}
          x={52 + idx * 8}
          y={y}
          width={176 - idx * 16}
          height="16"
          rx="4"
          fill={idx === 3 ? 'var(--accent)' : 'var(--surface-card)'}
          stroke={idx === 3 ? 'var(--accent)' : 'var(--line-strong)'}
          opacity={idx === 3 ? 0.9 : 0.95}
        />
      ))}
    </svg>
  )
}

interface WorkspaceLayersStageProps {
  className?: string
  heightClassName?: string
}

export function WorkspaceLayersStage({
  className,
  heightClassName = 'h-48 sm:h-56',
}: WorkspaceLayersStageProps) {
  return (
    <SpatialCanvasStage
      eyebrow="Project Stack"
      footerLeft="Timeline · Workflow · Media · Script"
      fallback={<WorkspaceLayersFallback />}
      heightClassName={heightClassName}
      className={className}
    >
      {({ motionEnabled, onUnsupported }) => (
        <WorkspaceLayersCanvas
          motionEnabled={motionEnabled}
          onUnsupported={onUnsupported}
        />
      )}
    </SpatialCanvasStage>
  )
}
