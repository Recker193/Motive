/** Pure geometry for Inkscape-style snapping and Align & Distribute (no React). */

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** What to align to, as in Inkscape's "Relative to" list. */
export type AlignRelative =
  | "selection"
  | "page"
  | "first"
  | "last"
  | "biggest"
  | "smallest"
  | "drawing";

export const RELATIVE_LABELS: Record<AlignRelative, string> = {
  selection: "Selection area",
  page: "Page",
  drawing: "Drawing (all layers)",
  first: "First selected",
  last: "Last selected",
  biggest: "Biggest object",
  smallest: "Smallest object",
};

export const union = (list: Bounds[]): Bounds => ({
  x0: Math.min(...list.map((b) => b.x0)),
  y0: Math.min(...list.map((b) => b.y0)),
  x1: Math.max(...list.map((b) => b.x1)),
  y1: Math.max(...list.map((b) => b.y1)),
});

const area = (b: Bounds) => (b.x1 - b.x0) * (b.y1 - b.y0);

/**
 * The rectangle layers align to. `ids` is in selection order (first ... last).
 * `anchor` is the layer that defines it (it stays put), or null for page/drawing/selection.
 */
export function alignTarget(
  relative: AlignRelative,
  ids: number[],
  boundsOf: (id: number) => Bounds,
  page: { w: number; h: number },
  everyLayer: Bounds[],
): { target: Bounds; anchor: number | null } {
  if (relative === "page") return { target: { x0: 0, y0: 0, x1: page.w, y1: page.h }, anchor: null };
  if (relative === "drawing" && everyLayer.length) return { target: union(everyLayer), anchor: null };
  if (relative === "first") return { target: boundsOf(ids[0]), anchor: ids[0] };
  if (relative === "last") return { target: boundsOf(ids[ids.length - 1]), anchor: ids[ids.length - 1] };
  if (relative === "biggest" || relative === "smallest") {
    const pick = ids.reduce((best, id) => {
      const better = relative === "biggest" ? area(boundsOf(id)) > area(boundsOf(best)) : area(boundsOf(id)) < area(boundsOf(best));
      return better ? id : best;
    }, ids[0]);
    return { target: boundsOf(pick), anchor: pick };
  }
  return { target: union(ids.map(boundsOf)), anchor: null };
}

export interface SnapResult {
  dx: number;
  dy: number;
  /** x / y positions of the lines to draw (where the snap landed). */
  guideX: number[];
  guideY: number[];
}

/**
 * Snap a moving box to the page and to other boxes: its left/centre/right to their
 * left/centre/right, and its top/middle/bottom likewise. Returns the nudge needed
 * (0 on an axis with nothing within `threshold`) and the guide lines to show.
 */
export function snapBounds(
  moving: Bounds,
  others: Bounds[],
  page: { w: number; h: number },
  threshold: number,
): SnapResult {
  const targets = [{ x0: 0, y0: 0, x1: page.w, y1: page.h }, ...others];
  const mx = [moving.x0, (moving.x0 + moving.x1) / 2, moving.x1];
  const my = [moving.y0, (moving.y0 + moving.y1) / 2, moving.y1];
  const best = (vals: number[], goals: number[]) => {
    let delta: number | null = null;
    for (const v of vals) {
      for (const g of goals) {
        const d = g - v;
        if (Math.abs(d) <= threshold && (delta === null || Math.abs(d) < Math.abs(delta))) delta = d;
      }
    }
    return delta;
  };
  const gx = targets.flatMap((t) => [t.x0, (t.x0 + t.x1) / 2, t.x1]);
  const gy = targets.flatMap((t) => [t.y0, (t.y0 + t.y1) / 2, t.y1]);
  const dx = best(mx, gx) ?? 0;
  const dy = best(my, gy) ?? 0;
  const lines = (vals: number[], goals: number[], d: number, active: boolean) =>
    active ? [...new Set(goals.filter((g) => vals.some((v) => Math.abs(v + d - g) < 0.5)))] : [];
  return {
    dx,
    dy,
    guideX: lines(mx, gx, dx, best(mx, gx) !== null),
    guideY: lines(my, gy, dy, best(my, gy) !== null),
  };
}
