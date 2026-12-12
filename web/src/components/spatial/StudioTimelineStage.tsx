import { lazy } from 'react'
import { SpatialCanvasStage } from './SpatialCanvasStage'

const StudioTimelineCanvas = lazy(() => import('./StudioTimelineCanvas'))

function StudioTimelineFallback() {
  return (
    <svg
      viewBox="0 0 320 180"
      role="img"
      aria-label="4-track sequence diagram"
      className="h-full w-full"
    >
      <rect x="24" y="28" width="272" height="18" rx="4" fill="var(--surface-card)" stroke="var(--line)" />
      <rect x="36" y="31" width="94" height="12" rx="3" fill="var(--accent)" opacity="0.85" />
      <rect x="148" y="31" width="118" height="12" rx="3" fill="var(--accent)" opacity="0.65" />

      <rect x="24" y="58" width="272" height="18" rx="4" fill="var(--surface-card)" stroke="var(--line)" />
      <rect x="64" y="61" width="84" height="12" rx="3" fill="var(--wood)" opacity="0.7" />
      <rect x="172" y="61" width="76" height="12" rx="3" fill="var(--wood)" opacity="0.55" />

      <rect x="24" y="88" width="272" height="18" rx="4" fill="var(--surface-card)" stroke="var(--line)" />
      <rect x="28" y="91" width="144" height="12" rx="3" fill="var(--wood)" opacity="0.75" />
      <rect x="184" y="91" width="96" height="12" rx="3" fill="var(--wood)" opacity="0.55" />

      <rect x="24" y="118" width="272" height="18" rx="4" fill="var(--surface-card)" stroke="var(--line)" />
      <rect x="52" y="121" width="66" height="12" rx="3" fill="var(--accent)" opacity="0.75" />
      <rect x="134" y="121" width="86" height="12" rx="3" fill="var(--accent)" opacity="0.6" />

      <line x1="164" y1="18" x2="164" y2="152" stroke="var(--accent)" strokeWidth="2.5" />
      <circle cx="164" cy="18" r="4" fill="var(--accent)" />
    </svg>
  )
}

interface StudioTimelineStageProps {
  className?: string
  heightClassName?: string
}

export function StudioTimelineStage({
  className,
  heightClassName = 'h-56 sm:h-64',
}: StudioTimelineStageProps) {
  return (
    <SpatialCanvasStage
      eyebrow="Sequence Space"
      footerLeft="V1 · V2 · A1 · T1"
      fallback={<StudioTimelineFallback />}
      heightClassName={heightClassName}
      className={className}
    >
      {({ motionEnabled, onUnsupported }) => (
        <StudioTimelineCanvas
          motionEnabled={motionEnabled}
          onUnsupported={onUnsupported}
        />
      )}
    </SpatialCanvasStage>
  )
}
