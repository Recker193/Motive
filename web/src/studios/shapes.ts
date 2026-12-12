/** Shape geometry for the 2D editor: preset polygons, conversion to/from canvas contours. */
import type { EngineLayer, EngineRectLayer } from "../lib/api";

export type Contours = [number, number][][];
export type ShapeLayer = EngineRectLayer;

export const isShape = (l: EngineLayer | undefined): l is ShapeLayer => l?.type === "shape";

/** Scale points to fill the 0..1 box exactly and report the natural width/height ratio. */
function fit(points: [number, number][]): { path: Contours; aspect: number } {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = x1 - x0 || 1;
  const h = y1 - y0 || 1;
  return { path: [points.map(([x, y]) => [(x - x0) / w, (y - y0) / h] as [number, number])], aspect: w / h };
}

/** Regular polygon with a point at the top (hexagon: n = 6). */
export function regularPolygon(n: number): { path: Contours; aspect: number } {
  return fit(
    Array.from({ length: n }, (_, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      return [Math.cos(a), Math.sin(a)] as [number, number];
    }),
  );
}

/** Star with `n` points; `inner` is the inner radius as a fraction of the outer one. */
export function star(n = 5, inner = 0.42): { path: Contours; aspect: number } {
  return fit(
    Array.from({ length: n * 2 }, (_, i) => {
      const r = i % 2 === 0 ? 1 : inner;
      const a = -Math.PI / 2 + (i * Math.PI) / n;
      return [r * Math.cos(a), r * Math.sin(a)] as [number, number];
    }),
  );
}

/** A polygon shape layer of a given height from a preset. */
export function presetLayer(
  preset: { path: Contours; aspect: number },
  color: string,
  size = 260,
  at = 160,
): ShapeLayer {
  return {
    type: "shape",
    shape: "polygon",
    x: at,
    y: at,
    w: Math.round(size * preset.aspect),
    h: size,
    color,
    path: preset.path,
  };
}

const rot = (p: [number, number], c: [number, number], deg: number): [number, number] => {
  const r = (deg * Math.PI) / 180;
  const [dx, dy] = [p[0] - c[0], p[1] - c[1]];
  return [c[0] + dx * Math.cos(r) - dy * Math.sin(r), c[1] + dx * Math.sin(r) + dy * Math.cos(r)];
};

/** A shape's outline in canvas pixels (rotation applied). Ellipses become 64-gons. */
export function shapeToDoc(layer: ShapeLayer): Contours {
  const { x, y, w, h } = layer;
  const local: Contours =
    layer.shape === "polygon" && layer.path
      ? layer.path.map((c) => c.map(([px, py]) => [x + px * w, y + py * h] as [number, number]))
      : layer.shape === "ellipse"
        ? [
            Array.from({ length: 64 }, (_, i) => {
              const a = (i * 2 * Math.PI) / 64;
              return [x + w / 2 + (Math.cos(a) * w) / 2, y + h / 2 + (Math.sin(a) * h) / 2] as [number, number];
            }),
          ]
        : [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];
  const deg = layer.rotation ?? 0;
  if (!deg) return local;
  const centre: [number, number] = [x + w / 2, y + h / 2];
  return local.map((c) => c.map((p) => rot(p, centre, deg)));
}

/** Canvas contours back to a layer box and 0..1 path (tight bounding box, integer pixels). */
export function contoursToFields(c: Contours): Pick<ShapeLayer, "x" | "y" | "w" | "h" | "path"> {
  const pts = c.flat();
  const x0 = Math.floor(Math.min(...pts.map((p) => p[0])));
  const y0 = Math.floor(Math.min(...pts.map((p) => p[1])));
  const w = Math.max(1, Math.ceil(Math.max(...pts.map((p) => p[0]))) - x0);
  const h = Math.max(1, Math.ceil(Math.max(...pts.map((p) => p[1]))) - y0);
  return { x: x0, y: y0, w, h, path: c.map((ring) => ring.map(([px, py]) => [(px - x0) / w, (py - y0) / h] as [number, number])) };
}

/** Canvas point -> the layer's own 0..1 coordinates (undoes rotation). */
export function docToLocal(layer: ShapeLayer, px: number, py: number): [number, number] {
  const { x, y, w, h } = layer;
  const [qx, qy] = layer.rotation ? rot([px, py], [x + w / 2, y + h / 2], -layer.rotation) : [px, py];
  return [(qx - x) / w, (qy - y) / h];
}

/** Mirror a path across its box (about the vertical or horizontal centre line). */
export function flip(path: Contours, axis: "h" | "v"): Contours {
  return path.map((ring) =>
    ring.map(([x, y]) => (axis === "h" ? [1 - x, y] : [x, 1 - y]) as [number, number]).reverse(),
  );
}

/** Add a node at the middle of every edge. */
export function subdivide(path: Contours): Contours {
  return path.map((ring) =>
    ring.flatMap((p, i) => {
      const q = ring[(i + 1) % ring.length];
      return [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as [number, number]];
    }),
  );
}
