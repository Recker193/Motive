import { useEffect, useState, type ReactNode } from "react";
import { MOTION_CURVES, MOTION_DURATIONS, usePrefersReducedMotion } from "../../lib/motion";

export function EditorialFade({
  children,
  delay = 0,
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(reduced);

  useEffect(() => {
    if (reduced) return;
    const id = window.setTimeout(() => setVisible(true), Math.max(16, delay));
    return () => window.clearTimeout(id);
  }, [delay, reduced]);

  return (
    <div
      className={className}
      style={
        reduced
          ? undefined
          : {
              opacity: visible ? 1 : 0,
              transform: visible ? "translateY(0)" : "translateY(14px)",
              transition: `opacity ${MOTION_DURATIONS.editorial}ms ${MOTION_CURVES.editorial}, transform ${MOTION_DURATIONS.editorial}ms ${MOTION_CURVES.editorial}`,
            }
      }
    >
      {children}
    </div>
  );
}
