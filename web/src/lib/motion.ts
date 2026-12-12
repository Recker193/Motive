import { useEffect, useState } from "react";

/** Shared studio easing curves inspired by frontend/003-visual-motion. */
export const MOTION_CURVES = {
  standard: "cubic-bezier(0.2, 0, 0, 1)",
  enter: "cubic-bezier(0, 0, 0.2, 1)",
  exit: "cubic-bezier(0.4, 0, 1, 1)",
  editorial: "cubic-bezier(0.22, 1, 0.36, 1)",
} as const;

/** Shared motion duration scale in milliseconds. */
export const MOTION_DURATIONS = {
  feedback: 140,
  hover: 200,
  small: 220,
  panel: 300,
  reveal: 480,
  editorial: 720,
} as const;

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}
