import { useEffect, useRef, useState } from "react";
import { MOTION_CURVES, usePrefersReducedMotion } from "../../lib/motion";

/**
 * 5-layer pointer-reactive parallax scene inspired by frontend/003-visual-motion,
 * built with pure CSS/React (zero extra dependencies) in Motive's palette.
 */
export function LayeredParallaxScene({
  className = "",
  height = "h-44",
  label = "MOTIVE · 2D · 3D · VIDEO",
  chip = "5-Layer Spatial Motion",
}: {
  className?: string;
  height?: string;
  label?: string;
  chip?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);
  const targetRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (reduced) return;
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [reduced]);

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (reduced) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    targetRef.current = { x: nx, y: ny };
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      setOffset(targetRef.current);
    });
  }

  function onPointerLeave() {
    targetRef.current = { x: 0, y: 0 };
    setOffset({ x: 0, y: 0 });
  }

  const layerStyle = (depth: number) =>
    reduced
      ? undefined
      : {
          transform: `translate3d(${(offset.x * depth).toFixed(1)}px, ${(offset.y * depth).toFixed(1)}px, 0)`,
          transition: `transform 180ms ${MOTION_CURVES.standard}`,
        };

  return (
    <div
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      aria-hidden="true"
      className={`relative ${height} w-full overflow-hidden rounded-2xl border border-motive-velvet bg-gradient-to-br from-motive-maroon via-motive-bg to-motive-velvet-deep shadow-inner ${className}`}
    >
      {/* Layer 1: Deep ambient glow */}
      <div
        style={layerStyle(4)}
        className="pointer-events-none absolute -top-10 -left-10 size-48 rounded-full bg-motive-velvet/45 blur-2xl"
      />
      {/* Layer 2: Warm tangerine horizon */}
      <div
        style={layerStyle(8)}
        className="pointer-events-none absolute right-8 -bottom-12 size-44 rounded-full bg-motive-tangerine/30 blur-xl"
      />
      {/* Layer 3: Wood-maroon geometric frame */}
      <div
        style={layerStyle(12)}
        className="pointer-events-none absolute inset-4 rounded-xl border border-motive-wood/70 bg-motive-bg/25"
      />
      {/* Layer 4: Tangerine accent bar & poster card */}
      <div
        style={layerStyle(18)}
        className="pointer-events-none absolute top-1/2 left-8 -translate-y-1/2 flex items-center gap-3 rounded-lg border border-motive-tangerine/60 bg-motive-maroon/85 px-3.5 py-2 shadow-lg"
      >
        <span className="h-6 w-1.5 rounded-full bg-motive-tangerine" />
        <span className="text-xs font-black tracking-[0.18em] text-motive-cream">
          {label}
        </span>
      </div>
      {/* Layer 5: Foreground floating chip */}
      <div
        style={layerStyle(24)}
        className="pointer-events-none absolute right-8 bottom-6 rounded-full border border-motive-tangerine bg-motive-velvet px-3 py-1 text-[11px] font-bold text-motive-cream shadow-md"
      >
        {chip}
      </div>
    </div>
  );
}
