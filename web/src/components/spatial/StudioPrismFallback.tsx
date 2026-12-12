import { cn } from '@/lib/cn'

interface StudioPrismFallbackProps {
  className?: string
  label?: string
}

/**
 * Lightweight architectural SVG fallback for the 3D studio prism, used while
 * the WebGL module loads, when WebGL is unavailable, or when reduced motion
 * prefers a calm static composition.
 */
export function StudioPrismFallback({
  className,
  label = 'Motive optical prism emblem',
}: StudioPrismFallbackProps) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        'relative grid size-full place-items-center overflow-hidden select-none',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-6 rounded-full bg-gradient-to-br from-accent/18 via-transparent to-wood/18 blur-2xl"
      />
      <svg
        viewBox="0 0 260 260"
        className="relative h-[84%] w-[84%] max-h-[240px] max-w-[240px]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="motive-prism-face-a" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.42" />
            <stop offset="100%" stopColor="var(--wood)" stopOpacity="0.14" />
          </linearGradient>
          <linearGradient id="motive-prism-face-b" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--surface-card)" stopOpacity="0.78" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.18" />
          </linearGradient>
        </defs>

        <ellipse
          cx="130"
          cy="130"
          rx="96"
          ry="40"
          transform="rotate(-24 130 130)"
          fill="none"
          stroke="var(--line-strong)"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />
        <ellipse
          cx="130"
          cy="130"
          rx="84"
          ry="34"
          transform="rotate(28 130 130)"
          fill="none"
          stroke="var(--accent-ink)"
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />

        <polygon
          points="130,36 202,130 130,224 58,130"
          fill="url(#motive-prism-face-b)"
          stroke="var(--ink-strong)"
          strokeOpacity="0.32"
          strokeWidth="1.4"
        />
        <polygon
          points="130,36 202,130 130,142"
          fill="url(#motive-prism-face-a)"
        />
        <polygon
          points="130,36 58,130 130,142"
          fill="var(--surface-panel)"
          fillOpacity="0.48"
        />
        <line
          x1="130"
          y1="36"
          x2="130"
          y2="224"
          stroke="var(--accent-ink)"
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
        <line
          x1="58"
          y1="130"
          x2="202"
          y2="130"
          stroke="var(--ink-strong)"
          strokeOpacity="0.28"
          strokeWidth="1.1"
        />

        <circle cx="52" cy="84" r="4" fill="var(--accent)" />
        <circle cx="208" cy="170" r="3.5" fill="var(--wood)" />
        <circle cx="188" cy="64" r="3" fill="var(--ink-muted)" />
        <circle cx="78" cy="196" r="3" fill="var(--accent-ink)" />
      </svg>
    </div>
  )
}
