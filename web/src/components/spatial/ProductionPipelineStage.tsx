import { lazy } from 'react'
import { SpatialCanvasStage } from './SpatialCanvasStage'

const ProductionPipelineCanvas = lazy(() => import('./ProductionPipelineCanvas'))

function ProductionPipelineFallback({ activeStepIndex }: { activeStepIndex: number }) {
  const nodes = [
    { x: 44, y: 124, label: '01' },
    { x: 102, y: 102, label: '02' },
    { x: 160, y: 82, label: '03' },
    { x: 218, y: 64, label: '04' },
    { x: 276, y: 46, label: '05' },
  ]
  return (
    <svg
      viewBox="0 0 320 160"
      role="img"
      aria-label="5-stage production pipeline diagram"
      className="h-full w-full"
    >
      <path
        d="M44 124 Q 160 80 276 46"
        fill="none"
        stroke="var(--line-strong)"
        strokeWidth="2.5"
      />
      {nodes.map((node, i) => {
        const active = i === activeStepIndex
        return (
          <g key={node.label}>
            {active && (
              <circle
                cx={node.x}
                cy={node.y}
                r="16"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="1.5"
              />
            )}
            <circle
              cx={node.x}
              cy={node.y}
              r={active ? 10 : 7}
              fill={active ? 'var(--accent)' : 'var(--wood)'}
            />
          </g>
        )
      })}
    </svg>
  )
}

interface ProductionPipelineStageProps {
  activeStepIndex: number
  className?: string
  heightClassName?: string
}

export function ProductionPipelineStage({
  activeStepIndex,
  className,
  heightClassName = 'h-48 sm:h-52',
}: ProductionPipelineStageProps) {
  return (
    <SpatialCanvasStage
      eyebrow="Pipeline Arc"
      footerLeft="Project · Media · Script · Workflow · Timeline"
      fallback={<ProductionPipelineFallback activeStepIndex={activeStepIndex} />}
      heightClassName={heightClassName}
      className={className}
    >
      {({ motionEnabled, onUnsupported }) => (
        <ProductionPipelineCanvas
          motionEnabled={motionEnabled}
          activeStepIndex={activeStepIndex}
          onUnsupported={onUnsupported}
        />
      )}
    </SpatialCanvasStage>
  )
}
