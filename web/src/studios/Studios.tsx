import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  aiStatus,
  engineBoolean,
  engineAnimate,
  engineBatch,
  engineHealth,
  enginePalette,
  engineRender,
  engineSvg,
  generateConcept,
  getAiKey,
  setAiKey,
  type AiConcept,
  type EngineAnimateBlock,
  type EngineGrade,
  type EngineLayer,
  type EngineRenderRequest,
} from "../lib/api";
import FillControls from "./FillControls";
import ShipTab from "./ShipTab";
import { RELATIVE_LABELS, alignTarget, snapBounds, type AlignRelative } from "./arrange";
import {
  contoursToFields,
  docToLocal,
  flip,
  isShape,
  presetLayer,
  regularPolygon,
  shapeToDoc,
  star,
  subdivide,
} from "./shapes";
import { fileToPngDataUrl, dataUrlToBase64 } from "../lib/raster";
import { FILTERS, downloadDataUrl } from "../lib/lineage";
import {
  COLOUR_HARMONIES,
  POSTER_STYLES,
  applyPosterStyle,
  bestAccessibleInk,
  bestInk,
  colourRoles,
  contrastReport,
  documentColours,
  harmonyPalette,
  uniqueColours,
  type ColourHarmony,
  type PosterStyle,
} from "../lib/colour";
import {
  LAYOUT_PRESETS,
  TYPOGRAPHY_PRESETS,
  applyLayout,
  applyTypography,
  hasText,
  type LayoutPreset,
  type TypographyPreset,
} from "../lib/typography";
import { Badge, Button, CHROME, Panel, TextField } from "../components/suite-ui";
import { Copilot } from "../suite/Copilot";
import { FONT_FAMILY, emSize, fontReady, textWidth } from "./textMetrics";
import type { AppProps } from "../suite/types";

export type Tab = "design" | "color" | "automate" | "ship" | "agents";

const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: "design", label: "Design", hint: "Layers, vector export" },
  { id: "color", label: "Colour & Motion", hint: "Grade and timeline" },
  { id: "automate", label: "Automation", hint: "One template, many posts" },
  { id: "ship", label: "Check & Ship", hint: "Check, sizes, kits, send" },
  { id: "agents", label: "AI & Agents", hint: "API key, MCP" },
];

const SIZES = [
  { label: "Post 1080×1350", width: 1080, height: 1350 },
  { label: "Story 1080×1920", width: 1080, height: 1920 },
  { label: "Square 1080×1080", width: 1080, height: 1080 },
  { label: "Banner 1500×500", width: 1500, height: 500 },
];

const EMPTY_DOC: EngineRenderRequest = {
  width: 1080,
  height: 1350,
  background: "#2B1A12",
  layers: [
    {
      type: "shape",
      shape: "rect",
      x: 0,
      y: 0,
      w: 1080,
      h: 700,
      color: "#7A1F2B",
    },
    {
      type: "text",
      text: "MOTIVE STUDIO",
      x: 80,
      y: 780,
      size: 150,
      color: "#F3E6D3",
    },
    {
      type: "shape",
      shape: "rect",
      x: 80,
      y: 960,
      w: 320,
      h: 14,
      color: "#E07A1F",
    },
  ],
};

const MOTION_PRESETS: Record<
  string,
  { label: string; block: EngineAnimateBlock; shapesOnly?: boolean }
> = {
  slide: {
    label: "Slide in from left",
    block: { dx: -700, start: 0.1, end: 0.55 },
  },
  rise: { label: "Rise up", block: { dy: 240, start: 0.2, end: 0.65 } },
  zoom: { label: "Push in / grow", block: { scale: 1.15, start: 0, end: 1 } },
  pop: {
    label: "Grow and fade in",
    block: { scale: 0.1, opacity: 0, start: 0.55, end: 0.9 },
    shapesOnly: true,
  },
};

function describe(layer: EngineLayer): string {
  if (layer.type === "text") return `Text · ${layer.text}`;
  if (layer.type === "image") return `Image · ${layer.w}×${layer.h}`;
  if (layer.shape === "polygon") {
    const nodes = layer.path?.reduce((n, c) => n + c.length, 0) ?? 0;
    return `Path · ${nodes} nodes · ${layer.color}`;
  }
  return `${layer.shape === "ellipse" ? "Ellipse" : "Rect"} · ${layer.color}`;
}

/** The document without hidden layers: what the engine should draw and export. */
function visible(d: EngineRenderRequest): EngineRenderRequest {
  return d.layers.some((l) => l.hidden) ? { ...d, layers: d.layers.filter((l) => !l.hidden) } : d;
}

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";
type DistributeAxis = "x" | "y";
type DistributeBy = "gaps" | "centres";
const SNAP_GRID = 8;
/** Snap reach in screen pixels, like Inkscape's snap distance. */
const SNAP_PX = 6;

const rad = (l: EngineLayer) => ((l.rotation ?? 0) * Math.PI) / 180;

/** Rotate a vector clockwise by `a` radians (screen coordinates, y down). */
function turn(vx: number, vy: number, a: number) {
  return { x: vx * Math.cos(a) - vy * Math.sin(a), y: vx * Math.sin(a) + vy * Math.cos(a) };
}

/** Is a canvas point inside the layer's (possibly rotated) box? */
function contains(l: EngineLayer, px: number, py: number): boolean {
  const b = box(l);
  const local = turn(px - (b.x + b.w / 2), py - (b.y + b.h / 2), -rad(l));
  return Math.abs(local.x) <= b.w / 2 && Math.abs(local.y) <= b.h / 2;
}

/** Axis-aligned bounds of the rotated box, for marquee selection. */
function bounds(l: EngineLayer) {
  const b = box(l);
  const a = rad(l);
  const ex = Math.abs((b.w / 2) * Math.cos(a)) + Math.abs((b.h / 2) * Math.sin(a));
  const ey = Math.abs((b.w / 2) * Math.sin(a)) + Math.abs((b.h / 2) * Math.cos(a));
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return { x0: cx - ex, y0: cy - ey, x1: cx + ex, y1: cy + ey };
}

/** Box of a layer in canvas pixels (text measured with the same font as the engine). */
function box(layer: EngineLayer): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  if (layer.type === "text") {
    return {
      x: layer.x,
      y: layer.y,
      w: Math.max(8, textWidth(layer.text, layer.size)),
      h: layer.size,
    };
  }
  return { x: layer.x, y: layer.y, w: layer.w, h: layer.h };
}

/** Scale every geometric field (and motion offsets) by k, for GIF-sized renders. */
export function scaleRequest(
  req: EngineRenderRequest,
  k: number,
): EngineRenderRequest {
  const s = (v: number) => Math.round(v * k);
  const motion = (a?: EngineAnimateBlock) =>
    a
      ? {
          ...a,
          dx: a.dx === undefined ? undefined : s(a.dx),
          dy: a.dy === undefined ? undefined : s(a.dy),
        }
      : undefined;
  return {
    ...req,
    width: s(req.width),
    height: s(req.height),
    layers: req.layers.map((l) =>
      l.type === "text"
        ? {
            ...l,
            x: s(l.x),
            y: s(l.y),
            size: Math.max(8, s(l.size)),
            animate: motion(l.animate),
          }
        : {
            ...l,
            x: s(l.x),
            y: s(l.y),
            w: Math.max(1, s(l.w)),
            h: Math.max(1, s(l.h)),
            animate: motion(l.animate),
          },
    ),
  };
}

/** shortcut: comma-separated, no quoted commas; use a real CSV parser if people paste spreadsheets. */
export function parseRows(csv: string): Record<string, string>[] {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const keys = lines[0].split(",").map((k) => k.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim());
    return Object.fromEntries(keys.map((k, i) => [k, cells[i] ?? ""]));
  });
}

function downloadText(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className="block text-xs font-semibold text-motive-tangerine">
      {label}
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`mt-1 w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
      />
    </label>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-xs font-semibold text-motive-tangerine">
      <span className="flex justify-between">
        {label}
        <span className="text-motive-cream/80">{value.toFixed(2)}</span>
      </span>
      <input
        type="range"
        className="w-full accent-motive-tangerine"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

const LAYER_TYPES = new Set(["shape", "text", "image"]);

/** Shape check for an AI-edited document before it replaces the artist's. */
export function isRenderRequest(v: unknown): v is EngineRenderRequest {
  if (!v || typeof v !== "object") return false;
  const d = v as Record<string, unknown>;
  return (
    typeof d.width === "number" &&
    typeof d.height === "number" &&
    typeof d.background === "string" &&
    Array.isArray(d.layers) &&
    d.layers.every(
      (l) =>
        l &&
        typeof l === "object" &&
        LAYER_TYPES.has((l as { type?: string }).type ?? "") &&
        typeof (l as { x?: unknown }).x === "number" &&
        typeof (l as { y?: unknown }).y === "number",
    )
  );
}

interface LogEntry {
  by: "artist" | "ai";
  text: string;
  at: string;
}

export default function Studios({
  seed,
  only,
  publish,
}: {
  seed: EngineRenderRequest | null;
  /** Which studio tabs this app shows (the suite splits them into separate apps). */
  only?: Tab[];
  publish?: AppProps["publish"];
}) {
  const tabs = only ? TABS.filter((t) => only.includes(t.id)) : TABS;
  const [tab, setTab] = useState<Tab>(tabs[0]?.id ?? "design");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [beforeAi, setBeforeAi] = useState<EngineRenderRequest | null>(null);
  const [doc, setDoc] = useState<EngineRenderRequest>(seed ?? EMPTY_DOC);
  const [selected, setSelected] = useState(0);
  // Extra layers selected with Shift-click or a marquee; `selected` is the primary one.
  const [group, setGroup] = useState<number[]>([]);
  const [snap, setSnap] = useState(false);
  // Inkscape-style: snap to the page and other layers, with guide lines while dragging.
  const [snapObjects, setSnapObjects] = useState(true);
  const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
  const [arrangeNote, setArrangeNote] = useState<string | null>(null);
  // Node tool: show draggable nodes on the selected shape.
  const [nodeEdit, setNodeEdit] = useState(false);
  const selection = [selected, ...group.filter((i) => i !== selected && i < doc.layers.length)];
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const [marquee, setMarqueeState] = useState<Box | null>(null);
  // Mirrors `marquee` so pointer-up sees the last rectangle even before React re-renders.
  const marqueeRef = useRef<Box | null>(null);
  function setMarquee(box: Box | null) {
    marqueeRef.current = box;
    setMarqueeState(box);
  }

  function selectOne(i: number) {
    setSelected(i);
    setGroup([]);
  }

  function toggleSelect(i: number) {
    if (i === selected) {
      if (group.length) {
        setSelected(group[0]);
        setGroup(group.slice(1));
      }
      return;
    }
    setGroup((g) => (g.includes(i) ? g.filter((x) => x !== i) : [...g, i]));
  }

  function removeMany(indexes: number[]) {
    setDoc((d) => ({ ...d, layers: d.layers.filter((_, i) => !indexes.includes(i)) }));
    selectOne(0);
  }
  const [preview, setPreview] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const renderId = useRef(0);
  const rafRef = useRef<number | null>(null);
  const pendingPointerRef = useRef<{ clientX: number; clientY: number; shiftKey: boolean } | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Live preview: re-render 250 ms after the last edit; drop stale responses.
  useEffect(() => {
    const id = ++renderId.current;
    const timer = window.setTimeout(async () => {
      setPreviewBusy(true);
      try {
        // Placeholder colours ({{accent}}) only make sense per row; preview them in tangerine.
        const response = await engineRender({
          ...doc,
          layers: visible(doc).layers.map((l) =>
            l.type !== "image" && !/^#[0-9a-f]{6}$/i.test(l.color)
              ? { ...l, color: "#E07A1F" }
              : l,
          ),
        });
        if (id === renderId.current) {
          setPreview(`data:image/png;base64,${response.image}`);
          setError(null);
        }
      } catch (cause) {
        if (id === renderId.current) setError(errorText(cause));
      } finally {
        if (id === renderId.current) setPreviewBusy(false);
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [doc]);

  function updateLayer(index: number, patch: Partial<EngineLayer>) {
    setDoc((d) => ({
      ...d,
      layers: d.layers.map((l, i) =>
        i === index ? ({ ...l, ...patch } as EngineLayer) : l,
      ),
    }));
  }

  function addLayer(layer: EngineLayer) {
    setDoc((d) => ({ ...d, layers: [...d.layers, layer] }));
    selectOne(doc.layers.length);
  }

  /* ------------------------------------------ shapes: nodes and booleans */
  /** Rect and ellipse become an editable path (same outline); returns the layer index it now lives at. */
  function toPath(index: number) {
    setDoc((cur) => ({
      ...cur,
      layers: cur.layers.map((l, i) => {
        if (i !== index || !isShape(l) || l.shape === "polygon") return l;
        const fields = contoursToFields(shapeToDoc({ ...l, rotation: undefined }));
        return { ...l, shape: "polygon", ...fields } as EngineLayer;
      }),
    }));
  }

  function toggleNodes() {
    const layer = doc.layers[selected];
    if (!isShape(layer)) {
      setArrangeNote("Select a shape first; nodes are for rectangles, ellipses, hexagons, stars and paths.");
      return;
    }
    if (!nodeEdit && layer.shape !== "polygon") {
      toPath(selected);
      setArrangeNote("Converted to a path so its nodes can be edited. Drag nodes; double-click a node to delete it.");
    }
    setNodeEdit((v) => !v);
  }

  function flipSelection(axis: "h" | "v") {
    const flippable = selection.filter((i) => {
      const l = doc.layers[i];
      return isShape(l) && l.shape === "polygon" && l.path;
    });
    if (!flippable.length) {
      setArrangeNote("Flip works on paths (hexagon, star, edited or combined shapes). Use Edit nodes to turn a rectangle or ellipse into a path first.");
      return;
    }
    setDoc((cur) => ({
      ...cur,
      layers: cur.layers.map((l, i) =>
        flippable.includes(i) && isShape(l) && l.path ? { ...l, path: flip(l.path, axis) } : l,
      ),
    }));
    setArrangeNote(`Flipped ${flippable.length} path${flippable.length === 1 ? "" : "s"} ${axis === "h" ? "horizontally" : "vertically"}.`);
  }

  function subdivideNodes() {
    const layer = doc.layers[selected];
    if (!isShape(layer) || layer.shape !== "polygon" || !layer.path) return;
    updateLayer(selected, { path: subdivide(layer.path) });
    setArrangeNote("Added a node in the middle of every edge.");
  }

  function removeNode(ring: number, idx: number) {
    const layer = doc.layers[selected];
    if (!isShape(layer) || layer.shape !== "polygon" || !layer.path) return;
    if (layer.path[ring].length <= 3) {
      setArrangeNote("A shape needs at least 3 nodes.");
      return;
    }
    updateLayer(selected, {
      path: layer.path.map((r, ri) => (ri === ring ? r.filter((_, pi) => pi !== idx) : r)),
    });
  }

  function beginNodeDrag(event: ReactPointerEvent, ring: number, idx: number) {
    event.stopPropagation();
    event.preventDefault();
    const layer = doc.layers[selected];
    if (!isShape(layer) || layer.shape !== "polygon" || !layer.path) return;
    if (event.altKey) {
      removeNode(ring, idx);
      return;
    }
    const target = selected;
    const move = (e: PointerEvent) => {
      const p = toDoc(e.clientX, e.clientY);
      setDoc((d) => ({
        ...d,
        layers: d.layers.map((l, i) =>
          i === target && isShape(l) && l.path
            ? {
                ...l,
                path: l.path.map((r, ri) =>
                  ri === ring ? r.map((pt, pi) => (pi === idx ? docToLocal(l, p.x, p.y) : pt)) : r,
                ),
              }
            : l,
        ),
      }));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  /** Combine the two selected shapes: the lower layer is A, the upper is B (as in Inkscape). */
  async function shapeOp(op: "union" | "intersect" | "difference" | "xor") {
    const picks = [...selection].sort((a, b) => a - b);
    const [lo, hi] = picks.map((i) => doc.layers[i]);
    if (picks.length !== 2 || !isShape(lo) || !isShape(hi)) {
      setArrangeNote("Select exactly two shapes (shift-click) to combine them.");
      return;
    }
    try {
      const result = await engineBoolean(op, shapeToDoc(lo), shapeToDoc(hi));
      if (!result.length) {
        setArrangeNote(op === "intersect" ? "The shapes do not overlap, so nothing is left." : "Nothing is left of that combination.");
        return;
      }
      const merged: EngineLayer = {
        type: "shape",
        shape: "polygon",
        color: lo.color,
        opacity: lo.opacity,
        gradient: lo.gradient,
        texture: lo.texture,
        ...contoursToFields(result),
      };
      setDoc((cur) => ({
        ...cur,
        layers: cur.layers.flatMap((l, i) => (i === picks[0] ? [merged] : i === picks[1] ? [] : [l])),
      }));
      selectOne(picks[0]);
      setNodeEdit(false);
      setArrangeNote(
        { union: "United", intersect: "Kept the overlap of", difference: "Cut the upper shape out of the lower shape for", xor: "Excluded the overlap of" }[op] +
          " the two shapes.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The shape operation failed.");
    }
  }

  function moveLayer(index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= doc.layers.length) return;
    setDoc((d) => {
      const layers = [...d.layers];
      [layers[index], layers[to]] = [layers[to], layers[index]];
      return { ...d, layers };
    });
    selectOne(to);
  }

  /* ------------------------------------------- arrange: align and space */
  function alignSelection(mode: AlignMode, relative: AlignRelative) {
    setDoc((cur) => {
      const indexes = selection.filter((i) => i < cur.layers.length);
      if (!indexes.length) return cur;
      const { target: area, anchor } = alignTarget(
        relative,
        indexes,
        (i) => bounds(cur.layers[i]),
        { w: cur.width, h: cur.height },
        cur.layers.map(bounds),
      );
      return {
        ...cur,
        layers: cur.layers.map((layer, i) => {
          if (!indexes.includes(i) || i === anchor) return layer;
          const b = bounds(layer);
          const dx =
            mode === "left"
              ? area.x0 - b.x0
              : mode === "right"
                ? area.x1 - b.x1
                : mode === "center"
                  ? (area.x0 + area.x1) / 2 - (b.x0 + b.x1) / 2
                  : 0;
          const dy =
            mode === "top"
              ? area.y0 - b.y0
              : mode === "bottom"
                ? area.y1 - b.y1
                : mode === "middle"
                  ? (area.y0 + area.y1) / 2 - (b.y0 + b.y1) / 2
                  : 0;
          return { ...layer, x: layer.x + Math.round(dx), y: layer.y + Math.round(dy) };
        }),
      };
    });
    setArrangeNote(
      `Aligned ${selection.length} layer${selection.length === 1 ? "" : "s"} ${mode} to: ${RELATIVE_LABELS[relative].toLowerCase()}.`,
    );
  }

  function distributeSelection(axis: DistributeAxis, by: DistributeBy = "gaps") {
    setDoc((cur) => {
      const indexes = selection.filter((i) => i < cur.layers.length);
      if (indexes.length < 3) return cur;
      const items = indexes
        .map((index) => ({ index, b: bounds(cur.layers[index]) }))
        .sort((a, b) => (axis === "x" ? a.b.x0 - b.b.x0 : a.b.y0 - b.b.y0));
      const start = axis === "x" ? items[0].b.x0 : items[0].b.y0;
      const end =
        axis === "x"
          ? items[items.length - 1].b.x1
          : items[items.length - 1].b.y1;
      const total = items.reduce(
        (sum, item) =>
          sum + (axis === "x" ? item.b.x1 - item.b.x0 : item.b.y1 - item.b.y0),
        0,
      );
      const gap = (end - start - total) / (items.length - 1);
      const moves = new Map<number, number>();
      if (by === "centres") {
        // Equal spacing between centres; the outer two stay put.
        const mid = (b: { x0: number; y0: number; x1: number; y1: number }) =>
          axis === "x" ? (b.x0 + b.x1) / 2 : (b.y0 + b.y1) / 2;
        const c0 = mid(items[0].b);
        const step = (mid(items[items.length - 1].b) - c0) / (items.length - 1);
        items.forEach((item, k) => moves.set(item.index, Math.round(c0 + step * k - mid(item.b))));
      } else {
        let cursor = start;
        for (const item of items) {
          const size = axis === "x" ? item.b.x1 - item.b.x0 : item.b.y1 - item.b.y0;
          moves.set(item.index, Math.round(cursor - (axis === "x" ? item.b.x0 : item.b.y0)));
          cursor += size + gap;
        }
      }
      return {
        ...cur,
        layers: cur.layers.map((layer, i) => {
          const delta = moves.get(i);
          if (delta === undefined) return layer;
          return axis === "x"
            ? { ...layer, x: layer.x + delta }
            : { ...layer, y: layer.y + delta };
        }),
      };
    });
    setArrangeNote(
      `Made ${axis === "x" ? "horizontal" : "vertical"} ${by === "centres" ? "centre spacing" : "gaps"} equal across ${selection.length} layers.`,
    );
  }

  function duplicateSelection() {
    const indexes = selection.filter((i) => i < doc.layers.length);
    if (!indexes.length) return;
    const copies = indexes.map((i) => ({
      ...doc.layers[i],
      x: doc.layers[i].x + 24,
      y: doc.layers[i].y + 24,
    }));
    const start = doc.layers.length;
    setDoc((cur) => ({ ...cur, layers: [...cur.layers, ...copies] }));
    const picked = copies.map((_, i) => start + i);
    setSelected(picked[picked.length - 1]);
    setGroup(picked.slice(0, -1));
    setArrangeNote(`Duplicated ${copies.length} layer${copies.length === 1 ? "" : "s"}.`);
  }

  function rotateSelection() {
    setDoc((cur) => ({
      ...cur,
      layers: cur.layers.map((layer, i) =>
        selection.includes(i)
          ? { ...layer, rotation: ((((layer.rotation ?? 0) + 90) % 360) + 360) % 360 }
          : layer,
      ),
    }));
    setArrangeNote("Rotated the selection 90° clockwise.");
  }

  /* ------------------------------------------------------ undo / redo */
  // Edits that land within 400 ms of each other (a drag, a slider sweep) form one step.
  const past = useRef<EngineRenderRequest[]>([]);
  const future = useRef<EngineRenderRequest[]>([]);
  const committed = useRef(doc);
  useEffect(() => {
    if (doc === committed.current) return;
    const timer = window.setTimeout(() => {
      past.current.push(committed.current);
      future.current = [];
      committed.current = doc;
    }, 400);
    return () => window.clearTimeout(timer);
  }, [doc]);

  function undo() {
    if (doc !== committed.current) past.current.push(committed.current);
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(doc);
    committed.current = prev;
    setDoc(prev);
  }

  function redo() {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(doc);
    committed.current = next;
    setDoc(next);
  }

  /* ------------------------------------------- canvas: select, move, resize */
  const surface = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [, setFontLoaded] = useState(false);
  useEffect(() => {
    void fontReady.then(() => setFontLoaded(true));
  }, []);

  const drag = useRef<{
    mode: "move" | "rotate" | "marquee" | Handle;
    index: number;
    x: number;
    y: number;
    start: EngineLayer;
    scale: number;
    items: { i: number; x: number; y: number }[];
    origin: { x: number; y: number };
  } | null>(null);

  function toDoc(clientX: number, clientY: number) {
    const rect = surface.current!.getBoundingClientRect();
    const scale = doc.width / rect.width;
    return { x: (clientX - rect.left) * scale, y: (clientY - rect.top) * scale, scale };
  }

  /** Topmost layer under a canvas point, or -1. */
  function hit(px: number, py: number): number {
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const l = doc.layers[i];
      if (l.hidden || l.locked) continue;
      if (contains(l, px, py)) return i;
    }
    return -1;
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (editing || tab !== "design") return;
    surface.current?.focus();
    const handle = (event.target as HTMLElement).dataset.handle as Handle | "rotate" | undefined;
    const p = toDoc(event.clientX, event.clientY);
    event.currentTarget.setPointerCapture(event.pointerId);
    const base = { x: event.clientX, y: event.clientY, scale: p.scale, origin: p, items: [] };
    if (handle) {
      drag.current = { ...base, mode: handle, index: selected, start: doc.layers[selected] };
      return;
    }
    const index = event.altKey ? -1 : hit(p.x, p.y);
    if (index < 0) {
      // Empty canvas (or Alt): rubber-band selection (Shift adds to the current one).
      if (!event.shiftKey) setGroup([]);
      drag.current = { ...base, mode: "marquee", index: -1, start: doc.layers[selected] };
      setMarquee({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      return;
    }
    if (event.shiftKey) {
      toggleSelect(index);
      return;
    }
    const inSelection = selection.includes(index);
    if (inSelection) {
      setSelected(index);
      setGroup(selection.filter((i) => i !== index));
    } else {
      selectOne(index);
    }
    const moving = inSelection ? selection : [index];
    drag.current = {
      ...base,
      mode: "move",
      index,
      start: doc.layers[index],
      items: moving.map((i) => ({ i, x: doc.layers[i].x, y: doc.layers[i].y })),
    };
  }

  function applyPointerMove(clientX: number, clientY: number, shiftKey: boolean) {
    const d = drag.current;
    if (!d) return;
    const dx = (clientX - d.x) * d.scale;
    const dy = (clientY - d.y) * d.scale;
    const s = d.start;
    if (d.mode === "move") {
      let moveX = dx;
      let moveY = dy;
      let snappedX = false;
      let snappedY = false;
      let guideX: number[] = [];
      let guideY: number[] = [];
      if (snapObjects && d.items.length) {
        // Snap the moving group's edges and centre to the page and to the other layers.
        const moving = d.items.map((t) => {
          const b = bounds({ ...doc.layers[t.i], x: t.x, y: t.y });
          return { x0: b.x0 + dx, y0: b.y0 + dy, x1: b.x1 + dx, y1: b.y1 + dy };
        });
        const union = {
          x0: Math.min(...moving.map((b) => b.x0)),
          y0: Math.min(...moving.map((b) => b.y0)),
          x1: Math.max(...moving.map((b) => b.x1)),
          y1: Math.max(...moving.map((b) => b.y1)),
        };
        const others = doc.layers.flatMap((l, i) => (d.items.some((t) => t.i === i) ? [] : [bounds(l)]));
        const r = snapBounds(union, others, { w: doc.width, h: doc.height }, SNAP_PX * d.scale);
        snappedX = r.guideX.length > 0;
        snappedY = r.guideY.length > 0;
        if (snappedX) moveX = dx + r.dx;
        if (snappedY) moveY = dy + r.dy;
        guideX = r.guideX;
        guideY = r.guideY;
      }
      if (snap && d.items.length) {
        const primary = d.items.find((t) => t.i === d.index) ?? d.items[0];
        if (!snappedX) moveX = Math.round((primary.x + dx) / SNAP_GRID) * SNAP_GRID - primary.x;
        if (!snappedY) moveY = Math.round((primary.y + dy) / SNAP_GRID) * SNAP_GRID - primary.y;
      }
      setGuides((g) =>
        JSON.stringify(g.x) === JSON.stringify(guideX) && JSON.stringify(g.y) === JSON.stringify(guideY)
          ? g
          : { x: guideX, y: guideY },
      );
      setDoc((cur) => ({
        ...cur,
        layers: cur.layers.map((l, i) => {
          const item = d.items.find((t) => t.i === i);
          return item
            ? { ...l, x: Math.round(item.x + moveX), y: Math.round(item.y + moveY) }
            : l;
        }),
      }));
      return;
    }
    if (d.mode === "marquee") {
      setMarquee({ x0: d.origin.x, y0: d.origin.y, x1: d.origin.x + dx, y1: d.origin.y + dy });
      return;
    }
    const b0 = box(s);
    const c0 = { x: b0.x + b0.w / 2, y: b0.y + b0.h / 2 };
    if (d.mode === "rotate") {
      const p = toDoc(clientX, clientY);
      let deg = (Math.atan2(p.y - c0.y, p.x - c0.x) * 180) / Math.PI + 90;
      if (shiftKey) deg = Math.round(deg / 15) * 15;
      deg = ((((deg + 180) % 360) + 360) % 360) - 180;
      updateLayer(d.index, { rotation: Math.round(deg * 10) / 10 });
      return;
    }
    // Resize in the layer's own (rotated) frame, keeping the opposite handle fixed on screen.
    const h = d.mode;
    const a = rad(s);
    const local = turn(dx, dy, -a);
    let w = b0.w + (h.includes("e") ? local.x : h.includes("w") ? -local.x : 0);
    let ht = b0.h + (h.includes("s") ? local.y : h.includes("n") ? -local.y : 0);
    if (s.type === "text" || (shiftKey && h.length === 2)) {
      // Text (and Shift on a corner) scales proportionally.
      const f = Math.max(
        h.includes("e") || h.includes("w") ? w / b0.w : 0,
        h.includes("n") || h.includes("s") ? ht / b0.h : 0,
        0.05,
      );
      w = b0.w * f;
      ht = b0.h * f;
    }
    let size = 0;
    if (s.type === "text") {
      size = Math.min(512, Math.max(8, Math.round((s.size * ht) / b0.h)));
      w = (b0.w * size) / s.size;
      ht = size;
    }
    w = Math.max(1, Math.round(w));
    ht = Math.max(1, Math.round(ht));
    const ax = h.includes("w") ? 1 : h.includes("e") ? 0 : 0.5;
    const ay = h.includes("n") ? 1 : h.includes("s") ? 0 : 0.5;
    const before = turn((ax - 0.5) * b0.w, (ay - 0.5) * b0.h, a);
    const after = turn((ax - 0.5) * w, (ay - 0.5) * ht, a);
    const cx = c0.x + before.x - after.x;
    const cy = c0.y + before.y - after.y;
    const x = Math.round(cx - w / 2);
    const y = Math.round(cy - ht / 2);
    if (s.type === "text") updateLayer(d.index, { size, x, y });
    else updateLayer(d.index, { x, y, w, h: ht });
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    pendingPointerRef.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      shiftKey: event.shiftKey,
    };
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const p = pendingPointerRef.current;
      if (p) {
        pendingPointerRef.current = null;
        applyPointerMove(p.clientX, p.clientY, p.shiftKey);
      }
    });
  }

  function onPointerUp() {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    // Apply the last pointer position instead of dropping it, or a quick drag loses its end.
    const last = pendingPointerRef.current;
    pendingPointerRef.current = null;
    if (last && drag.current) applyPointerMove(last.clientX, last.clientY, last.shiftKey);
    const d = drag.current;
    drag.current = null;
    setGuides((g) => (g.x.length || g.y.length ? { x: [], y: [] } : g));
    const box = marqueeRef.current;
    if (d?.mode !== "marquee" || !box) return;
    const r = {
      x0: Math.min(box.x0, box.x1),
      y0: Math.min(box.y0, box.y1),
      x1: Math.max(box.x0, box.x1),
      y1: Math.max(box.y0, box.y1),
    };
    setMarquee(null);
    if (r.x1 - r.x0 < 4 && r.y1 - r.y0 < 4) return; // a click, not a drag
    const picked = doc.layers.flatMap((l, i) => {
      if (l.hidden || l.locked) return [];
      const b = bounds(l);
      return b.x0 < r.x1 && b.x1 > r.x0 && b.y0 < r.y1 && b.y1 > r.y0 ? [i] : [];
    });
    if (!picked.length) return;
    const merged = [...new Set([...group, ...picked])];
    setSelected(picked[picked.length - 1]);
    setGroup(merged.filter((i) => i !== picked[picked.length - 1]));
  }

  function onDoubleClick(event: React.MouseEvent<HTMLDivElement>) {
    const p = toDoc(event.clientX, event.clientY);
    const index = hit(p.x, p.y);
    if (index >= 0 && doc.layers[index].type === "text") {
      selectOne(index);
      setEditing(true);
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (editing) return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && event.key.toLowerCase() === "y") {
      event.preventDefault();
      redo();
      return;
    }
    if (mod && event.key.toLowerCase() === "a") {
      event.preventDefault();
      const all = doc.layers.map((_, i) => i);
      setSelected(all.length - 1);
      setGroup(all.slice(0, -1));
      return;
    }
    if (mod && event.key.toLowerCase() === "d") {
      event.preventDefault();
      duplicateSelection();
      return;
    }
    if (event.key === "Escape") {
      setGroup([]);
      return;
    }
    if (!mod && tab === "design") {
      const k = event.key.toLowerCase();
      if (k === "r") {
        event.preventDefault();
        addLayer({ type: "shape", shape: "rect", x: 80, y: 80, w: 300, h: 120, color: "#E07A1F" });
        return;
      }
      if (k === "e") {
        event.preventDefault();
        addLayer({ type: "shape", shape: "ellipse", x: 120, y: 120, w: 240, h: 240, color: "#7A1F2B" });
        return;
      }
      if (k === "t") {
        event.preventDefault();
        addLayer({ type: "text", text: "NEW TITLE", x: 80, y: 120, size: 96, color: "#F3E6D3" });
        return;
      }
    }
    const layer = doc.layers[selected];
    if (!layer) return;
    const step = event.shiftKey ? 10 : 1;
    const nudge: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (nudge[event.key]) {
      event.preventDefault();
      const [nx, ny] = nudge[event.key];
      setDoc((cur) => ({
        ...cur,
        layers: cur.layers.map((l, i) => (selection.includes(i) ? { ...l, x: l.x + nx, y: l.y + ny } : l)),
      }));
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      removeMany(selection);
    } else if (event.key === "Enter" && layer.type === "text") {
      event.preventDefault();
      setEditing(true);
    }
  }

  const current = doc.layers[selected];
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  async function importToolboxImage(file: File | undefined) {
    if (!file) return;
    try {
      const data = dataUrlToBase64(await fileToPngDataUrl(file));
      addLayer({
        type: "image",
        image: data,
        x: 0,
        y: 0,
        w: doc.width,
        h: Math.round(doc.height / 2),
        fit: "cover",
      });
    } catch (cause) {
      setError(errorText(cause));
    }
  }

  const canvas = (
    <div className="space-y-2">
      {tab === "design" ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-motive-wood bg-motive-maroon/65 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-motive-velvet px-2 py-0.5 font-bold text-motive-cream">
              Inkscape-style 2D
            </span>
            <button
              type="button"
              onClick={undo}
              title="Undo (Ctrl+Z)"
              className={`rounded border border-motive-wood bg-motive-bg/80 px-2 py-1 font-semibold text-motive-cream hover:border-motive-tangerine ${CHROME.focus}`}
            >
              ↶ Undo
            </button>
            <button
              type="button"
              onClick={redo}
              title="Redo (Ctrl+Shift+Z)"
              className={`rounded border border-motive-wood bg-motive-bg/80 px-2 py-1 font-semibold text-motive-cream hover:border-motive-tangerine ${CHROME.focus}`}
            >
              ↷ Redo
            </button>
            <button
              type="button"
              onClick={() => {
                const all = doc.layers.map((_, i) => i);
                setSelected(all.length - 1);
                setGroup(all.slice(0, -1));
              }}
              title="Select all layers (Ctrl+A)"
              className={`rounded border border-motive-wood bg-motive-bg/80 px-2 py-1 font-semibold text-motive-cream hover:border-motive-tangerine ${CHROME.focus}`}
            >
              Select all
            </button>
            <button
              type="button"
              aria-pressed={snapObjects}
              onClick={() => setSnapObjects((v) => !v)}
              title="Snap to the page and other layers while dragging (shows pink guide lines)"
              className={`rounded border px-2 py-1 font-semibold ${CHROME.focus} ${
                snapObjects
                  ? "border-motive-tangerine bg-motive-velvet text-motive-cream"
                  : "border-motive-wood bg-motive-bg/80 text-motive-cream/80 hover:border-motive-tangerine"
              }`}
            >
              Snap {snapObjects ? "on" : "off"}
            </button>
            {selection.length > 0 ? (
              <button
                type="button"
                onClick={() => removeMany(selection)}
                title="Delete selected (Del)"
                className={`rounded border border-motive-velvet bg-motive-velvet/70 px-2 py-1 font-semibold text-motive-cream hover:bg-motive-velvet ${CHROME.focus}`}
              >
                Delete ({selection.length})
              </button>
            ) : null}
          </div>
          <span className="text-motive-cream/80">
            {previewBusy ? "Rendering…" : "Live Rust engine"} · {doc.width}×{doc.height} · {doc.layers.length} layers
          </span>
        </div>
      ) : null}

      <div className="flex gap-2">
        {tab === "design" ? (
          <aside
            aria-label="2D drawing toolbox"
            className="flex w-11 shrink-0 flex-col items-center gap-1.5 rounded-xl border border-motive-wood bg-motive-maroon/70 p-1.5"
          >
            <button
              type="button"
              title="Select & transform (click, drag, handles, top rotation knob)"
              aria-label="Select tool"
              aria-pressed={true}
              onClick={() => surface.current?.focus()}
              className={`grid size-8 place-items-center rounded-lg border border-motive-tangerine bg-motive-velvet text-sm font-bold text-motive-cream ${CHROME.focus}`}
            >
              ↖
            </button>
            <button
              type="button"
              title="Rectangle tool (R)"
              aria-label="Add rectangle (R)"
              onClick={() =>
                addLayer({ type: "shape", shape: "rect", x: 80, y: 80, w: 300, h: 120, color: "#E07A1F" })
              }
              className={`grid size-8 place-items-center rounded-lg border border-motive-wood bg-motive-bg/80 text-sm font-bold text-motive-tangerine hover:border-motive-tangerine ${CHROME.focus}`}
            >
              ▭
            </button>
            <button
              type="button"
              title="Ellipse tool (E)"
              aria-label="Add ellipse (E)"
              onClick={() =>
                addLayer({ type: "shape", shape: "ellipse", x: 120, y: 120, w: 240, h: 240, color: "#7A1F2B" })
              }
              className={`grid size-8 place-items-center rounded-lg border border-motive-wood bg-motive-bg/80 text-sm font-bold text-motive-tangerine hover:border-motive-tangerine ${CHROME.focus}`}
            >
              ◯
            </button>
            <button
              type="button"
              title="Text tool (T)"
              aria-label="Add text (T)"
              onClick={() =>
                addLayer({ type: "text", text: "NEW TITLE", x: 80, y: 120, size: 96, color: "#F3E6D3" })
              }
              className={`grid size-8 place-items-center rounded-lg border border-motive-wood bg-motive-bg/80 text-sm font-bold text-motive-tangerine hover:border-motive-tangerine ${CHROME.focus}`}
            >
              T
            </button>
            <label
              title="Import image layer (I)"
              aria-label="Import image layer"
              className={`grid size-8 cursor-pointer place-items-center rounded-lg border border-motive-wood bg-motive-bg/80 text-sm font-bold text-motive-tangerine hover:border-motive-tangerine ${CHROME.focus}`}
            >
              🖼
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => {
                  void importToolboxImage(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </aside>
        ) : null}

        <div className="min-w-0 flex-1 rounded-xl border border-motive-wood bg-motive-maroon/30 p-3">
          <div
            ref={surface}
            tabIndex={0}
            className={`relative w-full touch-none overflow-hidden rounded-lg border border-motive-wood bg-motive-bg select-none [container-type:inline-size] ${CHROME.focus}`}
            style={{ aspectRatio: `${doc.width} / ${doc.height}` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
        aria-label="Canvas. Click to select, drag to move, drag handles to resize, double-click text to edit, arrows nudge, Delete removes, Ctrl+Z undoes."
      >
        {preview ? (
          <img
            src={preview}
            alt="Live render of the current design"
            className="pointer-events-none h-full w-full"
            decoding="async"
            draggable={false}
          />
        ) : null}
        {tab === "design"
          ? selection.map((i) => {
              const l = doc.layers[i];
              if (!l) return null;
              const b = box(l);
              const single = selection.length === 1;
              return (
                <div
                  key={i}
                  className={`pointer-events-none absolute border-dashed ${
                    single ? "border-2 border-motive-tangerine" : "border border-motive-cream"
                  }`}
                  style={{
                    left: pct(b.x, doc.width),
                    top: pct(b.y, doc.height),
                    width: pct(b.w, doc.width),
                    height: pct(b.h, doc.height),
                    transform: `rotate(${l.rotation ?? 0}deg)`,
                  }}
                >
                  {single ? (
                    <>
                      {HANDLES.map((h) => (
                        <span
                          key={h}
                          data-handle={h}
                          aria-hidden="true"
                          className="pointer-events-auto absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-motive-bg bg-motive-tangerine"
                          style={{
                            left: h.includes("w") ? "0%" : h.includes("e") ? "100%" : "50%",
                            top: h.includes("n") ? "0%" : h.includes("s") ? "100%" : "50%",
                            cursor: `${h}-resize`,
                          }}
                        />
                      ))}
                      <span aria-hidden="true" className="absolute left-1/2 -top-6 h-6 w-px bg-motive-tangerine" />
                      <span
                        data-handle="rotate"
                        aria-hidden="true"
                        title="Drag to rotate (Shift snaps to 15°)"
                        className="pointer-events-auto absolute left-1/2 -top-8 size-3.5 -translate-x-1/2 cursor-grab rounded-full border border-motive-bg bg-motive-cream"
                      />
                    </>
                  ) : null}
                </div>
              );
            })
          : null}
        {nodeEdit && isShape(doc.layers[selected]) && (doc.layers[selected] as { shape: string }).shape === "polygon"
          ? shapeToDoc(doc.layers[selected] as Parameters<typeof shapeToDoc>[0]).flatMap((ring, ri) =>
              ring.map(([nx, ny], ni) => (
                <span
                  key={`n${ri}-${ni}`}
                  data-node={`${ri}-${ni}`}
                  title="Drag to move; double-click or Alt-click to delete"
                  onPointerDown={(e) => beginNodeDrag(e, ri, ni)}
                  onDoubleClick={() => removeNode(ri, ni)}
                  className="absolute z-10 size-3 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-sm border border-motive-bg bg-[#e0358f]"
                  style={{ left: pct(nx, doc.width), top: pct(ny, doc.height) }}
                />
              )),
            )
          : null}
        {marquee ? (
          <div
            className="pointer-events-none absolute border border-motive-tangerine bg-motive-tangerine/10"
            style={{
              left: pct(Math.min(marquee.x0, marquee.x1), doc.width),
              top: pct(Math.min(marquee.y0, marquee.y1), doc.height),
              width: pct(Math.abs(marquee.x1 - marquee.x0), doc.width),
              height: pct(Math.abs(marquee.y1 - marquee.y0), doc.height),
            }}
          />
        ) : null}
        {guides.x.map((x) => (
          <div
            key={`gx${x}`}
            aria-hidden="true"
            data-snap-guide="x"
            className="pointer-events-none absolute inset-y-0 w-px bg-[#e0358f]"
            style={{ left: pct(x, doc.width) }}
          />
        ))}
        {guides.y.map((y) => (
          <div
            key={`gy${y}`}
            aria-hidden="true"
            data-snap-guide="y"
            className="pointer-events-none absolute inset-x-0 h-px bg-[#e0358f]"
            style={{ top: pct(y, doc.height) }}
          />
        ))}
        {editing && current?.type === "text" ? (
          <input
            autoFocus
            aria-label="Edit text"
            value={current.text}
            maxLength={200}
            onChange={(e) => updateLayer(selected, { text: e.target.value })}
            onBlur={() => setEditing(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
                surface.current?.focus();
              }
            }}
            className="absolute bg-motive-bg/90 p-0 leading-none outline-2 outline-motive-tangerine"
            style={{
              left: pct(current.x, doc.width),
              top: pct(current.y, doc.height),
              width: pct(box(current).w, doc.width),
              height: pct(current.size, doc.height),
              transform: `rotate(${current.rotation ?? 0}deg)`,
              fontFamily: `"${FONT_FAMILY}"`,
              fontSize: `${(emSize(current.size) / doc.width) * 100}cqw`,
              color: current.color.startsWith("#") ? current.color : "#F3E6D3",
            }}
          />
        ) : null}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-motive-wood/80 bg-motive-maroon/55 px-3 py-1.5 text-xs text-motive-cream/85">
        <span>
          {current ? `Selected: ${describe(current)}` : `${doc.layers.length} layers · Click canvas to select`}
        </span>
        {tab === "design" ? (
          <span>
            R rect · E ellipse · T text · Drag move · Shift+resize lock · Knob rotate · Double-click text · Arrows nudge
          </span>
        ) : (
          <span>
            {previewBusy ? "Rendering…" : "Live render from the Rust engine."} {doc.width}×{doc.height}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap gap-2" aria-label="Studios">
        {(tabs.length > 1 ? tabs : []).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-pressed={tab === t.id}
            className={`rounded-lg border px-4 py-2 text-left text-sm ${CHROME.focus} ${
              tab === t.id
                ? "border-motive-tangerine bg-motive-velvet text-motive-cream"
                : "border-motive-wood text-motive-cream/80 hover:border-motive-tangerine"
            }`}
          >
            <span className="block font-semibold">{t.label}</span>
            <span className="block text-xs opacity-80">{t.hint}</span>
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          {seed ? (
            <Button variant="secondary" onClick={() => setDoc(seed)}>
              Load current poster
            </Button>
          ) : null}
        </div>
      </nav>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-motive-velvet bg-motive-velvet/30 p-3 text-sm"
        >
          {error}
        </p>
      ) : null}

      {tab === "agents" ? (
        <AgentsTab />
      ) : tab === "ship" ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
          <div className="lg:sticky lg:top-4 lg:self-start">{canvas}</div>
          <ShipTab doc={doc} setDoc={setDoc} />
        </div>
      ) : tab === "automate" ? (
        <AutomateTab doc={doc} setDoc={setDoc} canvas={canvas} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
          {/* Preview stays in view while the controls scroll beside it. */}
          <div className="lg:sticky lg:top-4 lg:self-start">{canvas}</div>
          {tab === "design" ? (
            <div className="space-y-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:pr-2">
            <Copilot
              studio="vector"
              document={doc}
              validate={isRenderRequest}
              suggestions={[
                "Add a bold title and a tangerine accent bar",
                "Make it feel like a velvet jazz-club poster",
                "Tidy the layout to a clean grid",
              ]}
              onApply={(next, summary) => {
                setBeforeAi(doc);
                setDoc(next);
                setSelected(0);
                setLog((l) => [...l, { by: "ai", text: summary, at: new Date().toLocaleTimeString() }]);
              }}
            />
            <Panel
              title="Collaboration log"
              subtitle="Who changed what. The AI never overwrites without an undo."
              aside={
                <div className="flex gap-2">
                  {beforeAi ? (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setDoc(beforeAi);
                        setBeforeAi(null);
                        setLog((l) => [...l, { by: "artist", text: "Undid the AI edit", at: new Date().toLocaleTimeString() }]);
                      }}
                    >
                      Undo AI edit
                    </Button>
                  ) : null}
                  {publish ? (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        void engineRender(visible(doc))
                          .then((r) => {
                            const aiTouched = log.some((e) => e.by === "ai");
                            publish({
                              name: `2D design ${new Date().toLocaleTimeString()}`,
                              kind: "image",
                              url: `data:image/png;base64,${r.image}`,
                              origin: aiTouched ? "ai" : "artist",
                              app: "vector",
                            });
                            setLog((l) => [...l, { by: "artist", text: "Published to the shelf", at: new Date().toLocaleTimeString() }]);
                          })
                          .catch((cause) => setError(errorText(cause)));
                      }}
                    >
                      Publish to shelf
                    </Button>
                  ) : null}
                </div>
              }
            >
              {log.length ? (
                <ol className="space-y-1 text-sm">
                  {log.map((e, i) => (
                    <li key={i} className="flex gap-2">
                      <Badge tone={e.by === "ai" ? "accent" : "neutral"}>{e.by}</Badge>
                      <span className="flex-1">{e.text}</span>
                      <span className={CHROME.muted}>{e.at}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className={`text-sm ${CHROME.muted}`}>Edit by hand or ask the AI; both show up here.</p>
              )}
            </Panel>
            <DesignPanel
              doc={doc}
              setDoc={setDoc}
              selected={selected}
              setSelected={selectOne}
              selection={selection}
              toggleSelect={toggleSelect}
              removeMany={removeMany}
              updateLayer={updateLayer}
              addLayer={addLayer}
              moveLayer={moveLayer}
              onError={setError}
              snap={snap}
              setSnap={setSnap}
              snapObjects={snapObjects}
              setSnapObjects={setSnapObjects}
              arrangeNote={arrangeNote}
              onAlign={alignSelection}
              onDistribute={distributeSelection}
              onDuplicate={duplicateSelection}
              onRotate={rotateSelection}
              onShapeOp={shapeOp}
              onToggleNodes={toggleNodes}
              onFlip={flipSelection}
              onSubdivide={subdivideNodes}
              nodeEdit={nodeEdit}
            />
            </div>
          ) : (
            <ColorMotionPanel
              doc={doc}
              updateLayer={updateLayer}
              onError={setError}
            />
          )}
        </div>
      )}
    </div>
  );
}

/* =============================================================== Design */

function DesignPanel({
  doc,
  setDoc,
  selected,
  setSelected,
  selection,
  toggleSelect,
  removeMany,
  updateLayer,
  addLayer,
  moveLayer,
  onError,
  snap,
  setSnap,
  snapObjects,
  setSnapObjects,
  arrangeNote,
  onAlign,
  onDistribute,
  onDuplicate,
  onRotate,
  onShapeOp,
  onToggleNodes,
  onFlip,
  onSubdivide,
  nodeEdit,
}: {
  doc: EngineRenderRequest;
  setDoc: (fn: (d: EngineRenderRequest) => EngineRenderRequest) => void;
  selected: number;
  setSelected: (i: number) => void;
  selection: number[];
  toggleSelect: (i: number) => void;
  removeMany: (indexes: number[]) => void;
  updateLayer: (i: number, patch: Partial<EngineLayer>) => void;
  addLayer: (l: EngineLayer) => void;
  moveLayer: (i: number, by: -1 | 1) => void;
  onError: (m: string | null) => void;
  snap: boolean;
  setSnap: (value: boolean) => void;
  snapObjects: boolean;
  setSnapObjects: (value: boolean) => void;
  arrangeNote: string | null;
  onAlign: (mode: AlignMode, relative: AlignRelative) => void;
  onDistribute: (axis: DistributeAxis, by?: DistributeBy) => void;
  onDuplicate: () => void;
  onRotate: () => void;
  onShapeOp: (op: "union" | "intersect" | "difference" | "xor") => void;
  onToggleNodes: () => void;
  onFlip: (axis: "h" | "v") => void;
  onSubdivide: () => void;
  nodeEdit: boolean;
}) {
  const [exporting, setExporting] = useState<"png" | "svg" | null>(null);
  const [extractedPalette, setExtractedPalette] = useState<string[] | null>(null);
  const [paletteBusy, setPaletteBusy] = useState(false);
  const [colourNote, setColourNote] = useState<string | null>(null);
  const [harmonyScheme, setHarmonyScheme] = useState<ColourHarmony>("complementary");
  const [harmonyBase, setHarmonyBase] = useState<string | null>(null);
  const [copiedColour, setCopiedColour] = useState<string | null>(null);
  const [styleHistory, setStyleHistory] = useState<EngineRenderRequest[]>([]);
  const [styleNote, setStyleNote] = useState<string | null>(null);
  const [typeHistory, setTypeHistory] = useState<EngineRenderRequest[]>([]);
  const [typeNote, setTypeNote] = useState<string | null>(null);
  const [layoutHistory, setLayoutHistory] = useState<EngineRenderRequest[]>([]);
  const [layoutNote, setLayoutNote] = useState<string | null>(null);
  const [alignRelative, setAlignRelative] = useState<AlignRelative>("selection");
  const [section, setSection] = useState<"layers" | "colour" | "style">("layers");
  const layer = doc.layers[selected];

  const palette = uniqueColours(extractedPalette ?? documentColours(doc));
  const roles = colourRoles(palette, doc.background);
  const harmony = harmonyPalette(harmonyBase ?? roles.accent, harmonyScheme);
  const shapeCount = doc.layers.filter((item) => item.type === "shape").length;
  const textChecks = doc.layers.flatMap((item, index) =>
    item.type === "text"
      ? [
          {
            index,
            text: item.text,
            report: contrastReport(item.color, doc.background, item.size),
          },
        ]
      : [],
  );
  const failingText = textChecks.filter((check) => !check.report.pass);
  const roleCards = [
    { label: "Background", hex: roles.background, detail: "canvas base" },
    {
      label: "Ink",
      hex: roles.ink,
      detail: `${contrastReport(roles.ink, roles.background).ratio.toFixed(1)}:1`,
    },
    {
      label: "Accent",
      hex: roles.accent,
      detail: `${contrastReport(roles.accent, roles.background).ratio.toFixed(1)}:1`,
    },
    {
      label: "Surface",
      hex: roles.surface,
      detail: `${contrastReport(roles.surface, roles.background).ratio.toFixed(1)}:1`,
    },
  ];

  async function analyseColours() {
    const image = doc.layers.find((item) => item.type === "image");
    if (!image) {
      const colours = documentColours(doc);
      setExtractedPalette(colours);
      setColourNote(
        `Read ${colours.length} colours from the document. Add an image layer to sample the photo too.`,
      );
      return;
    }
    setPaletteBusy(true);
    try {
      const colours = uniqueColours(await enginePalette(image.image, 6));
      setExtractedPalette(colours);
      setColourNote(`Read ${colours.length} colours from the image layer.`);
      onError(null);
    } catch (cause) {
      onError(errorText(cause));
    } finally {
      setPaletteBusy(false);
    }
  }

  function fixTextContrast() {
    if (!textChecks.length) return;
    const ink = bestInk(doc.background);
    setDoc((current) => ({
      ...current,
      layers: current.layers.map((item) =>
        item.type === "text" ? { ...item, color: ink } : item,
      ),
    }));
    setColourNote(
      `Set ${textChecks.length} text layer${textChecks.length === 1 ? "" : "s"} to ${ink} (${contrastReport(ink, doc.background).ratio.toFixed(1)}:1).`,
    );
  }

  function applyColour(colour: string) {
    if (!/^#[0-9a-f]{6}$/i.test(colour)) return;
    const targets = [...new Set([...selection, selected])].filter((index) => {
      const item = doc.layers[index];
      return item && item.type !== "image";
    });
    if (!targets.length) {
      if (layer?.type === "image") {
        setColourNote("Image layers use the photo filter and grade, not a fill colour.");
      } else {
        setDoc((current) => ({ ...current, background: colour }));
        setColourNote(`Set the canvas background to ${colour}.`);
      }
      return;
    }
    setDoc((current) => ({
      ...current,
      layers: current.layers.map((item, index) =>
        targets.includes(index) && item.type !== "image"
          ? { ...item, color: colour }
          : item,
      ),
    }));
    setColourNote(
      `Set ${targets.length} layer${targets.length === 1 ? "" : "s"} to ${colour}.`,
    );
  }

  function applyRole(role: { label: string; hex: string }) {
    if (role.label === "Background") {
      setDoc((current) => ({ ...current, background: role.hex }));
      setColourNote(`Set the canvas background to ${role.hex}.`);
      return;
    }
    applyColour(role.hex);
  }

  function applyHarmonyToShapes() {
    if (!shapeCount) {
      setColourNote("Add a shape or rule before recolouring shapes.");
      return;
    }
    setDoc((current) => ({
      ...current,
      layers: current.layers.map((item, index) =>
        item.type === "shape"
          ? { ...item, color: harmony[index % harmony.length] }
          : item,
      ),
    }));
    setColourNote(
      `Recoloured ${shapeCount} shape${shapeCount === 1 ? "" : "s"} with the ${COLOUR_HARMONIES.find((item) => item.id === harmonyScheme)?.name.toLowerCase()} harmony.`,
    );
  }

  function copyColour() {
    if (!layer || layer.type === "image") return;
    setCopiedColour(layer.color);
    setColourNote(`Copied ${layer.color}. Select another layer and paste it.`);
  }

  function pasteColour() {
    if (!copiedColour) return;
    applyColour(copiedColour);
  }

  function makeTextSafe() {
    if (!layer || layer.type !== "text") return;
    const ink = bestAccessibleInk(doc.background, palette);
    updateLayer(selected, { color: ink });
    setColourNote(
      `Set text ${selected + 1} to ${ink} (${contrastReport(ink, doc.background).ratio.toFixed(1)}:1).`,
    );
  }

  function applyStyle(posterStyle: PosterStyle) {
    setStyleHistory((history) => [...history, doc]);
    setExtractedPalette(null);
    setDoc(() => applyPosterStyle(doc, posterStyle));
    setStyleNote(
      `Applied ${posterStyle.name}. Colours and the photo look changed; the layout stayed put.`,
    );
  }

  function undoStyle() {
    const previous = styleHistory[styleHistory.length - 1];
    if (!previous) return;
    setDoc(() => previous);
    setStyleHistory((history) => history.slice(0, -1));
    setStyleNote("Style undone. The previous colours and photo look are back.");
  }

  function applyTypePreset(preset: TypographyPreset) {
    if (!hasText(doc)) return;
    setTypeHistory((history) => [...history, doc]);
    setDoc(() => applyTypography(doc, preset));
    setTypeNote(
      `Applied ${preset.name} typography. Text sizes and case changed; positions were left alone.`,
    );
  }

  function undoType() {
    const previous = typeHistory[typeHistory.length - 1];
    if (!previous) return;
    setDoc(() => previous);
    setTypeHistory((history) => history.slice(0, -1));
    setTypeNote("Typography undone.");
  }

  function applyLayoutPreset(preset: LayoutPreset) {
    if (!hasText(doc)) return;
    setLayoutHistory((history) => [...history, doc]);
    setDoc(() => applyLayout(doc, preset));
    setLayoutNote(
      `Applied ${preset.name}. Text and rules moved; images and panels stayed.`,
    );
  }

  function undoLayout() {
    const previous = layoutHistory[layoutHistory.length - 1];
    if (!previous) return;
    setDoc(() => previous);
    setLayoutHistory((history) => history.slice(0, -1));
    setLayoutNote("Layout undone.");
  }

  async function exportAs(kind: "png" | "svg") {
    setExporting(kind);
    try {
      if (kind === "png") {
        const r = await engineRender(visible(doc));
        downloadDataUrl(
          `data:image/png;base64,${r.image}`,
          "motive-design.png",
        );
      } else {
        downloadText(
          (await engineSvg(visible(doc))).svg,
          "motive-design.svg",
          "image/svg+xml",
        );
      }
    } catch (cause) {
      onError(errorText(cause));
    } finally {
      setExporting(null);
    }
  }

  async function addImage(file: File | undefined) {
    if (!file) return;
    try {
      const data = dataUrlToBase64(await fileToPngDataUrl(file));
      addLayer({
        type: "image",
        image: data,
        x: 0,
        y: 0,
        w: doc.width,
        h: Math.round(doc.height / 2),
        fit: "cover",
      });
    } catch (cause) {
      onError(errorText(cause));
    }
  }

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="2D editing sections"
        className="sticky top-0 z-10 -mx-1 flex gap-1 rounded-xl border border-motive-line bg-motive-bg/95 p-1 backdrop-blur"
      >
        {(
          [
            ["layers", "Layers & layer"],
            ["colour", "Colour"],
            ["style", "Style & layout"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={section === id}
            onClick={() => setSection(id)}
            className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${CHROME.focus} ${
              section === id
                ? "bg-motive-tangerine text-motive-bg"
                : "text-motive-cream/80 hover:bg-motive-wood/40"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {section === "layers" ? (
        <>
      <Panel
        title="Layers"
        subtitle="Top of the list is drawn first. Drag on the canvas to move the selected layer."
        aside={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              busy={exporting === "png"}
              onClick={() => void exportAs("png")}
            >
              PNG
            </Button>
            <Button
              busy={exporting === "svg"}
              onClick={() => void exportAs("svg")}
            >
              SVG
            </Button>
          </div>
        }
      >
        <ol className="space-y-1">
          {doc.layers.map((l, i) => (
            <li key={i} className="flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => (e.shiftKey ? toggleSelect(i) : setSelected(i))}
                aria-pressed={selection.includes(i)}
                className={`min-w-0 flex-1 truncate rounded-md px-3 py-1.5 text-left text-sm ${CHROME.focus} ${
                  selection.includes(i)
                    ? "bg-motive-velvet text-motive-cream"
                    : "hover:bg-motive-wood/40"
                } ${l.hidden ? "opacity-50 line-through" : ""}`}
              >
                {i + 1}. {describe(l)}
              </button>
              <button
                type="button"
                aria-label={l.hidden ? `Show layer ${i + 1}` : `Hide layer ${i + 1}`}
                title={l.hidden ? "Show" : "Hide"}
                onClick={() => updateLayer(i, { hidden: !l.hidden })}
                className={`rounded px-1.5 py-1 text-xs ${CHROME.focus} ${l.hidden ? "text-motive-muted" : "text-motive-tangerine"}`}
              >
                {l.hidden ? "◌" : "◉"}
              </button>
              <button
                type="button"
                aria-label={l.locked ? `Unlock layer ${i + 1}` : `Lock layer ${i + 1}`}
                title={l.locked ? "Unlock" : "Lock (cannot be picked or dragged on the canvas)"}
                onClick={() => updateLayer(i, { locked: !l.locked })}
                className={`rounded px-1.5 py-1 text-xs ${CHROME.focus} ${l.locked ? "text-motive-tangerine" : "text-motive-muted"}`}
              >
                {l.locked ? "🔒" : "🔓"}
              </button>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() =>
              addLayer({
                type: "text",
                text: "NEW TITLE",
                x: 80,
                y: 120,
                size: 96,
                color: "#F3E6D3",
              })
            }
          >
            + Text
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              addLayer({
                type: "shape",
                shape: "rect",
                x: 80,
                y: 80,
                w: 300,
                h: 120,
                color: "#B0613F",
              })
            }
          >
            + Rect
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              addLayer({
                type: "shape",
                shape: "ellipse",
                x: 120,
                y: 120,
                w: 240,
                h: 240,
                color: "#7A1F2B",
              })
            }
          >
            + Ellipse
          </Button>
          <Button
            variant="secondary"
            onClick={() => addLayer(presetLayer(regularPolygon(6), "#7A1F2B"))}
          >
            + Hexagon
          </Button>
          <Button
            variant="secondary"
            onClick={() => addLayer(presetLayer(star(5, 0.42), "#E07A1F"))}
          >
            + Star
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              addLayer({
                type: "shape",
                shape: "rect",
                x: 0,
                y: 0,
                w: doc.width,
                h: doc.height,
                color: "#000000",
                opacity: 1,
                texture: { kind: "noise", color: "#ffffff", opacity: 0.12, scale: 6, overlay: true },
              })
            }
          >
            + Texture
          </Button>
          <label
            className={`cursor-pointer rounded-lg bg-motive-wood px-4 py-2 text-sm font-semibold ${CHROME.focus}`}
          >
            + Image
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => void addImage(e.target.files?.[0])}
            />
          </label>
          {layer ? (
            <>
              <Button
                variant="ghost"
                onClick={() => moveLayer(selected, -1)}
                aria-label="Move layer back"
              >
                ↑
              </Button>
              <Button
                variant="ghost"
                onClick={() => moveLayer(selected, 1)}
                aria-label="Move layer forward"
              >
                ↓
              </Button>
              <Button variant="ghost" onClick={() => removeMany(selection)}>
                Delete
              </Button>
            </>
          ) : null}
        </div>
      </Panel>

      <Panel
        title="Arrange"
        subtitle="Align and space selected layers. Shift-click or drag a marquee to select more than one."
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="text-xs font-semibold text-motive-tangerine">
            Relative to
            <select
              value={alignRelative}
              onChange={(event) => setAlignRelative(event.target.value as AlignRelative)}
              className={`mt-1 block rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
            >
              {(Object.keys(RELATIVE_LABELS) as AlignRelative[]).map((key) => (
                <option key={key} value={key}>
                  {RELATIVE_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-1">
            <label className="flex items-center gap-2 text-xs font-semibold text-motive-tangerine">
              <input
                type="checkbox"
                checked={snapObjects}
                onChange={(event) => setSnapObjects(event.target.checked)}
                className="size-4 accent-motive-tangerine"
              />
              Snap to page and layers
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-motive-tangerine">
              <input
                type="checkbox"
                checked={snap}
                onChange={(event) => setSnap(event.target.checked)}
                className="size-4 accent-motive-tangerine"
              />
              Snap to {SNAP_GRID} px grid
            </label>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <Button variant="secondary" onClick={() => onAlign("left", alignRelative)}>
            Left
          </Button>
          <Button variant="secondary" onClick={() => onAlign("center", alignRelative)}>
            Centre
          </Button>
          <Button variant="secondary" onClick={() => onAlign("right", alignRelative)}>
            Right
          </Button>
          <Button variant="secondary" onClick={() => onAlign("top", alignRelative)}>
            Top
          </Button>
          <Button variant="secondary" onClick={() => onAlign("middle", alignRelative)}>
            Middle
          </Button>
          <Button variant="secondary" onClick={() => onAlign("bottom", alignRelative)}>
            Bottom
          </Button>
        </div>

        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={selection.length < 3}
            onClick={() => onDistribute("x")}
          >
            Space horizontally
          </Button>
          <Button
            variant="secondary"
            disabled={selection.length < 3}
            onClick={() => onDistribute("y")}
          >
            Space vertically
          </Button>
          <Button
            variant="secondary"
            disabled={selection.length < 3}
            onClick={() => onDistribute("x", "centres")}
          >
            Centres horizontally
          </Button>
          <Button
            variant="secondary"
            disabled={selection.length < 3}
            onClick={() => onDistribute("y", "centres")}
          >
            Centres vertically
          </Button>
          <Button variant="secondary" onClick={onDuplicate} disabled={!doc.layers.length}>
            Duplicate (Ctrl+D)
          </Button>
          <Button variant="secondary" onClick={onRotate} disabled={!doc.layers.length}>
            Rotate 90°
          </Button>
        </div>

        <div className="mt-4 border-t border-motive-line pt-3">
          <p className="text-xs font-semibold text-motive-tangerine">Shapes: nodes and combine</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant={nodeEdit ? "primary" : "secondary"} aria-pressed={nodeEdit} onClick={onToggleNodes}>
              {nodeEdit ? "Done editing nodes" : "Edit nodes"}
            </Button>
            <Button variant="secondary" disabled={!nodeEdit} onClick={onSubdivide}>
              Add nodes
            </Button>
            <Button variant="secondary" onClick={() => onFlip("h")}>
              Flip ↔
            </Button>
            <Button variant="secondary" onClick={() => onFlip("v")}>
              Flip ↕
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="secondary" disabled={selection.length !== 2} onClick={() => onShapeOp("union")}>
              Union
            </Button>
            <Button variant="secondary" disabled={selection.length !== 2} onClick={() => onShapeOp("intersect")}>
              Intersect
            </Button>
            <Button variant="secondary" disabled={selection.length !== 2} onClick={() => onShapeOp("difference")}>
              Subtract
            </Button>
            <Button variant="secondary" disabled={selection.length !== 2} onClick={() => onShapeOp("xor")}>
              Exclude
            </Button>
          </div>
          <p className={`mt-2 text-xs ${CHROME.muted}`}>
            Combine needs two shapes selected; Subtract cuts the upper shape out of the lower one. Nodes: drag to
            move, double-click to delete, Add nodes splits every edge.
          </p>
        </div>

        <p className={`mt-2 text-xs ${CHROME.muted}`}>
          Space and Centres need at least three layers; the outer two stay fixed. With
          First, Last, Biggest or Smallest the chosen layer is the anchor and does not move.
        </p>
        {arrangeNote ? (
          <p role="status" className="mt-2 text-xs">
            {arrangeNote}
          </p>
        ) : null}
      </Panel>

      {layer ? (
        <Panel title={`Layer ${selected + 1}`} subtitle={describe(layer)}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <NumberField
              label="x"
              value={layer.x}
              onChange={(x) => updateLayer(selected, { x })}
            />
            <NumberField
              label="y"
              value={layer.y}
              onChange={(y) => updateLayer(selected, { y })}
            />
            <NumberField
              label="rotation °"
              value={layer.rotation ?? 0}
              min={-360}
              max={360}
              onChange={(rotation) => updateLayer(selected, { rotation })}
            />
            {layer.type === "text" ? (
              <NumberField
                label="size"
                value={layer.size}
                min={8}
                max={512}
                onChange={(size) => updateLayer(selected, { size })}
              />
            ) : (
              <>
                <NumberField
                  label="w"
                  value={layer.w}
                  min={1}
                  onChange={(w) => updateLayer(selected, { w })}
                />
                <NumberField
                  label="h"
                  value={layer.h}
                  min={1}
                  onChange={(h) => updateLayer(selected, { h })}
                />
              </>
            )}
          </div>
          {layer.type === "text" ? (
            <div className="mt-3">
              <TextField
                id="layer-text"
                label="Text"
                hint="Use {{title}}-style placeholders for Automation."
                value={layer.text}
                maxLength={200}
                onChange={(e) =>
                  updateLayer(selected, { text: e.target.value })
                }
              />
            </div>
          ) : null}
          {layer.type !== "image" ? (
            <div className="mt-3">
              <label className="block text-xs font-semibold text-motive-tangerine">
                Colour
                <input
                  type="color"
                  value={
                    /^#[0-9a-f]{6}$/i.test(layer.color) ? layer.color : "#000000"
                  }
                  onChange={(e) =>
                    updateLayer(selected, { color: e.target.value })
                  }
                  className="mt-1 h-8 w-full rounded-md border border-motive-wood bg-motive-bg"
                />
              </label>
              <div className="mt-2 flex flex-wrap gap-1" aria-label="Layer palette">
                {palette.slice(0, 8).map((colour) => (
                  <button
                    key={colour}
                    type="button"
                    aria-label={`Apply ${colour} to layer`}
                    title={colour}
                    onClick={() => applyColour(colour)}
                    className={`size-6 rounded border border-black/20 ${CHROME.focus}`}
                    style={{ backgroundColor: colour }}
                  />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={copyColour}>
                  Copy colour
                </Button>
                <Button
                  variant="secondary"
                  disabled={!copiedColour}
                  onClick={pasteColour}
                >
                  {copiedColour ? `Paste ${copiedColour}` : "Paste colour"}
                </Button>
                {layer.type === "text" ? (
                  <Button variant="secondary" onClick={makeTextSafe}>
                    Text-safe ink
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
          {layer.type === "shape" ? (
            <label className="mt-3 block text-xs font-semibold text-motive-tangerine">
              Shape
              <select
                className={`mt-1 w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                value={layer.shape}
                onChange={(e) => updateLayer(selected, { shape: e.target.value as "rect" | "ellipse" })}
              >
                <option value="rect">rectangle</option>
                <option value="ellipse">ellipse</option>
              </select>
            </label>
          ) : null}
          {layer.type === "shape" ? (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Slider
                label="Opacity (top)"
                value={layer.opacity ?? 1}
                min={0}
                max={1}
                step={0.05}
                onChange={(opacity) => updateLayer(selected, { opacity })}
              />
              <Slider
                label="Opacity (bottom)"
                value={layer.to_opacity ?? layer.opacity ?? 1}
                min={0}
                max={1}
                step={0.05}
                onChange={(to_opacity) => updateLayer(selected, { to_opacity })}
              />
            </div>
          ) : null}
          {layer.type === "shape" ? (
            <FillControls layer={layer} onChange={(patch) => updateLayer(selected, patch)} />
          ) : null}
          {layer.type === "image" ? (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-motive-tangerine">
                Filter
                <select
                  className={`mt-1 w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  value={layer.filter ?? ""}
                  onChange={(e) => updateLayer(selected, { filter: e.target.value || undefined })}
                >
                  <option value="">none</option>
                  <option value="neon">neon</option>
                  <option value="noir">noir</option>
                  <option value="warm">warm</option>
                  <option value="posterize">posterize</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-motive-tangerine">
                Fit
                <select
                  className={`mt-1 w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  value={layer.fit ?? "fill"}
                  onChange={(e) =>
                    updateLayer(selected, {
                      fit: e.target.value as "fill" | "cover",
                    })
                  }
                >
                  <option value="cover">cover (crop)</option>
                  <option value="fill">fill (stretch)</option>
                </select>
              </label>
              <Slider
                label="Zoom"
                value={layer.zoom ?? 1}
                min={1}
                max={4}
                step={0.05}
                onChange={(zoom) => updateLayer(selected, { zoom })}
              />
            </div>
          ) : null}
        </Panel>
      ) : null}

      <Panel title="Canvas">
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs font-semibold text-motive-tangerine">
            Format
            <select
              className={`mt-1 w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
              value={`${doc.width}x${doc.height}`}
              onChange={(e) => {
                const size = SIZES.find(
                  (s) => `${s.width}x${s.height}` === e.target.value,
                );
                if (size)
                  setDoc((d) => ({
                    ...d,
                    width: size.width,
                    height: size.height,
                  }));
              }}
            >
              {SIZES.map((s) => (
                <option key={s.label} value={`${s.width}x${s.height}`}>
                  {s.label}
                </option>
              ))}
              {SIZES.some(
                (s) => s.width === doc.width && s.height === doc.height,
              ) ? null : (
                <option value={`${doc.width}x${doc.height}`}>
                  Custom {doc.width}×{doc.height}
                </option>
              )}
            </select>
          </label>
          <label className="block text-xs font-semibold text-motive-tangerine">
            Background
            <input
              type="color"
              value={doc.background}
              onChange={(e) =>
                setDoc((d) => ({ ...d, background: e.target.value }))
              }
              className="mt-1 h-8 w-full rounded-md border border-motive-wood bg-motive-bg"
            />
          </label>
        </div>
      </Panel>
        </>
      ) : null}
      {section === "colour" ? (
        <>
      <Panel
        title="Colour system"
        subtitle="Reads the artwork into roles, then checks every text layer against the canvas."
        aside={
          <Button
            variant="secondary"
            busy={paletteBusy}
            busyLabel="Reading"
            onClick={() => void analyseColours()}
          >
            Analyse artwork
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1" aria-label="Artwork palette">
            {palette.map((colour) => (
              <button
                key={colour}
                type="button"
                aria-label={`Apply ${colour}`}
                title={`${colour} · ${contrastReport(colour, doc.background).ratio.toFixed(1)}:1 on the canvas`}
                onClick={() => applyColour(colour)}
                className={`size-6 rounded border border-black/20 ${CHROME.focus}`}
                style={{ backgroundColor: colour }}
              />
            ))}
          </div>
          {extractedPalette ? (
            <Button
              variant="ghost"
              onClick={() => {
                setExtractedPalette(null);
                setColourNote("Showing colours from the document.");
              }}
            >
              Use document colours
            </Button>
          ) : null}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {roleCards.map((role) => (
            <button
              key={role.label}
              type="button"
              aria-label={`Apply ${role.label} ${role.hex}`}
              onClick={() => applyRole(role)}
              className={`rounded-lg border border-motive-wood p-2 text-left hover:border-motive-tangerine ${CHROME.focus}`}
            >
              <span
                className="block h-12 rounded"
                style={{ backgroundColor: role.hex }}
              />
              <p className="mt-2 text-xs font-semibold text-motive-tangerine">
                {role.label}
              </p>
              <code className="block text-[10px]">{role.hex}</code>
              <p className={`text-[10px] ${CHROME.muted}`}>{role.detail}</p>
            </button>
          ))}
        </div>

        <div className="mt-4 rounded-lg border border-motive-wood p-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-semibold text-motive-tangerine">
              Harmony base
              <input
                type="color"
                aria-label="Harmony base"
                value={harmonyBase ?? roles.accent}
                onChange={(event) => setHarmonyBase(event.target.value)}
                className="mt-1 block h-8 w-20 rounded-md border border-motive-wood bg-motive-bg"
              />
            </label>
            <label className="text-xs font-semibold text-motive-tangerine">
              Scheme
              <select
                aria-label="Harmony scheme"
                value={harmonyScheme}
                onChange={(event) => setHarmonyScheme(event.target.value as ColourHarmony)}
                className={`mt-1 block rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
              >
                {COLOUR_HARMONIES.map((scheme) => (
                  <option key={scheme.id} value={scheme.id}>
                    {scheme.name} — {scheme.note}
                  </option>
                ))}
              </select>
            </label>
            <Button variant="ghost" onClick={() => setHarmonyBase(roles.accent)}>
              Use accent
            </Button>
            <Button
              variant="ghost"
              disabled={!layer || layer.type === "image"}
              onClick={() => {
                if (layer && layer.type !== "image") setHarmonyBase(layer.color);
              }}
            >
              Use selected
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1" aria-label="Harmony palette">
            {harmony.map((colour) => (
              <button
                key={colour}
                type="button"
                aria-label={`Apply harmony ${colour}`}
                title={`Apply ${colour} to the selected layer`}
                onClick={() => applyColour(colour)}
                className={`h-8 w-12 rounded border border-black/20 ${CHROME.focus}`}
                style={{ backgroundColor: colour }}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              disabled={!shapeCount}
              onClick={applyHarmonyToShapes}
            >
              Colour {shapeCount} shape{shapeCount === 1 ? "" : "s"}
            </Button>
            <span className={`text-xs ${CHROME.muted}`}>
              Click a swatch to apply it to the selected layer; shapes are recoloured in order.
            </span>
          </div>
        </div>

        <div className="mt-4">
          <p className="text-xs font-semibold text-motive-tangerine">
            Text contrast on {doc.background}
          </p>
          {textChecks.length === 0 ? (
            <p className={`mt-1 text-sm ${CHROME.muted}`}>
              No text layers yet. Add a title to check its contrast.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {textChecks.map((check) => (
                <li
                  key={check.index}
                  className="flex flex-wrap items-center gap-2 text-xs"
                >
                  <span className="min-w-0 flex-1 truncate">
                    Text {check.index + 1}: {check.text || "(empty)"}
                  </span>
                  <Badge tone={check.report.tone}>{check.report.grade}</Badge>
                  <span className={`font-mono ${CHROME.muted}`}>
                    {check.report.ratio.toFixed(1)}:1
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Button
            variant="secondary"
            className="mt-2"
            disabled={!failingText.length}
            onClick={fixTextContrast}
          >
            {failingText.length
              ? `Fix ${failingText.length} text contrast`
              : textChecks.length
                ? "Text passes AA"
                : "No text layers"}
          </Button>
        </div>

        {colourNote ? (
          <p role="status" className="mt-3 text-xs">
            {colourNote}
          </p>
        ) : null}
      </Panel>
        </>
      ) : null}
      {section === "style" ? (
        <>
      <Panel
        title="Styles"
        subtitle="Curated looks recolour text, panels, rules and the photo without moving a layer."
        aside={
          styleHistory.length ? (
            <Button variant="ghost" onClick={undoStyle}>
              Undo style
            </Button>
          ) : null
        }
      >
        <div className="grid gap-2 sm:grid-cols-2">
          {POSTER_STYLES.map((posterStyle) => (
            <button
              key={posterStyle.id}
              type="button"
              onClick={() => applyStyle(posterStyle)}
              className={`rounded-lg border border-motive-wood p-2 text-left hover:border-motive-tangerine ${CHROME.focus}`}
            >
              <span className="flex gap-1" aria-hidden="true">
                {[
                  posterStyle.background,
                  posterStyle.panel,
                  posterStyle.ink,
                  posterStyle.accent,
                ].map((colour) => (
                  <span
                    key={colour}
                    className="h-5 flex-1 rounded-sm border border-black/20"
                    style={{ backgroundColor: colour }}
                  />
                ))}
              </span>
              <span className="mt-2 block text-sm font-semibold">
                {posterStyle.name}
              </span>
              <span className={`block text-xs ${CHROME.muted}`}>
                {posterStyle.note}
              </span>
            </button>
          ))}
        </div>
        {styleNote ? (
          <p role="status" className="mt-3 text-xs">
            {styleNote}
          </p>
        ) : null}
      </Panel>

      <Panel
        title="Typography"
        subtitle="Type scales that resize the title and supporting text without moving the layout."
        aside={
          typeHistory.length ? (
            <Button variant="ghost" onClick={undoType}>
              Undo typography
            </Button>
          ) : null
        }
      >
        {!hasText(doc) ? (
          <p className={`text-sm ${CHROME.muted}`}>
            Add a text layer to apply a type scale.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TYPOGRAPHY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyTypePreset(preset)}
                className={`rounded-lg border border-motive-wood p-2 text-left hover:border-motive-tangerine ${CHROME.focus}`}
              >
                <span
                  aria-hidden="true"
                  className="block font-bold leading-none text-motive-cream"
                  style={{ fontSize: `${Math.round(20 + preset.titleFactor * 80)}px` }}
                >
                  Aa
                </span>
                <span className="mt-2 block text-sm font-semibold">
                  {preset.name}
                </span>
                <span className={`block text-xs ${CHROME.muted}`}>
                  {preset.note}
                </span>
              </button>
            ))}
          </div>
        )}
        {typeNote ? (
          <p role="status" className="mt-3 text-xs">
            {typeNote}
          </p>
        ) : null}
      </Panel>

      <Panel
        title="Layout"
        subtitle="Move the text block and accent rules into a new composition; images and panels stay put."
        aside={
          layoutHistory.length ? (
            <Button variant="ghost" onClick={undoLayout}>
              Undo layout
            </Button>
          ) : null
        }
      >
        {!hasText(doc) ? (
          <p className={`text-sm ${CHROME.muted}`}>
            Add a text layer to apply a layout.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {LAYOUT_PRESETS.map((preset) => {
              const justify =
                preset.kind === "lower"
                  ? "justify-end"
                  : preset.kind === "top"
                    ? "justify-start"
                    : "justify-center";
              const align =
                preset.kind === "center" ? "self-center" : "self-start";
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyLayoutPreset(preset)}
                  className={`rounded-lg border border-motive-wood p-2 text-left hover:border-motive-tangerine ${CHROME.focus}`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-14 flex-col gap-1 rounded border border-motive-wood bg-motive-bg p-1.5 ${justify}`}
                  >
                    <span className={`h-1.5 w-4/5 bg-motive-tangerine ${align}`} />
                    <span className={`h-1 w-3/5 bg-motive-cream/70 ${align}`} />
                    <span className={`h-1 w-2/5 bg-motive-cream/40 ${align}`} />
                  </span>
                  <span className="mt-2 block text-sm font-semibold">
                    {preset.name}
                  </span>
                  <span className={`block text-xs ${CHROME.muted}`}>
                    {preset.note}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {layoutNote ? (
          <p role="status" className="mt-3 text-xs">
            {layoutNote}
          </p>
        ) : null}
      </Panel>
        </>
      ) : null}
    </div>
  );
}

/* ======================================================= Colour & Motion */

const NEUTRAL: Required<EngineGrade> = {
  exposure: 0,
  contrast: 1,
  saturation: 1,
  temperature: 0,
  vignette: 0,
};

function ColorMotionPanel({
  doc,
  updateLayer,
  onError,
}: {
  doc: EngineRenderRequest;
  updateLayer: (i: number, patch: Partial<EngineLayer>) => void;
  onError: (m: string | null) => void;
}) {
  const [gif, setGif] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [motionFps, setMotionFps] = useState<number>(24);
  const [motionFrames, setMotionFrames] = useState<number>(24);
  const imageIndexes = doc.layers.flatMap((l, i) =>
    l.type === "image" ? [i] : [],
  );
  const first = imageIndexes.length ? doc.layers[imageIndexes[0]] : undefined;
  const grade = { ...NEUTRAL, ...(first?.type === "image" ? first.grade : {}) };
  const filter = first?.type === "image" ? (first.filter ?? "") : "";

  function setGrade(patch: Partial<EngineGrade>) {
    for (const i of imageIndexes)
      updateLayer(i, { grade: { ...grade, ...patch } });
  }

  async function renderGif() {
    setBusy(true);
    try {
      const k = Math.min(1, 720 / Math.max(doc.width, doc.height));
      const r = await engineAnimate({
        render: scaleRequest(visible(doc), k),
        frames: motionFrames,
        fps: motionFps,
      });
      setGif(`data:image/gif;base64,${r.image}`);
      onError(null);
    } catch (cause) {
      onError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Panel
        title="Colour grade"
        subtitle={
          imageIndexes.length
            ? "Applied to every image layer, after the look."
            : "Add an image layer in Design to grade it."
        }
      >
        <fieldset
          disabled={!imageIndexes.length}
          className="grid gap-3 disabled:opacity-50 sm:grid-cols-2"
        >
          <Slider
            label="Exposure"
            value={grade.exposure}
            min={-2}
            max={2}
            step={0.05}
            onChange={(exposure) => setGrade({ exposure })}
          />
          <Slider
            label="Contrast"
            value={grade.contrast}
            min={0}
            max={2}
            step={0.05}
            onChange={(contrast) => setGrade({ contrast })}
          />
          <Slider
            label="Saturation"
            value={grade.saturation}
            min={0}
            max={2}
            step={0.05}
            onChange={(saturation) => setGrade({ saturation })}
          />
          <Slider
            label="Temperature"
            value={grade.temperature}
            min={-1}
            max={1}
            step={0.05}
            onChange={(temperature) => setGrade({ temperature })}
          />
          <Slider
            label="Vignette"
            value={grade.vignette}
            min={0}
            max={1}
            step={0.05}
            onChange={(vignette) => setGrade({ vignette })}
          />
          <label className="block text-xs font-semibold text-motive-tangerine">
            Look
            <select
              disabled={!imageIndexes.length}
              className={`mt-1 w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
              value={filter}
              onChange={(e) => {
                for (const i of imageIndexes)
                  updateLayer(i, { filter: e.target.value || undefined });
              }}
            >
              <option value="">none</option>
              {FILTERS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        <div className="mt-3">
          <Button
            variant="ghost"
            onClick={() => setGrade(NEUTRAL)}
            disabled={!imageIndexes.length}
          >
            Reset grade
          </Button>
        </div>
      </Panel>

      <Panel
        title="Timeline"
        subtitle="Each layer eases into its place inside its window. The last frame is the still."
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Motion FPS"
              value={motionFps}
              onChange={(e) => setMotionFps(Number(e.target.value))}
              className={`rounded-md border border-motive-wood bg-motive-bg px-2 py-1.5 text-xs text-motive-cream ${CHROME.focus}`}
            >
              <option value={12}>12 fps</option>
              <option value={24}>24 fps</option>
              <option value={30}>30 fps</option>
            </select>
            <select
              aria-label="Motion frames"
              value={motionFrames}
              onChange={(e) => setMotionFrames(Number(e.target.value))}
              className={`rounded-md border border-motive-wood bg-motive-bg px-2 py-1.5 text-xs text-motive-cream ${CHROME.focus}`}
            >
              <option value={24}>24 frames</option>
              <option value={36}>36 frames</option>
              <option value={48}>48 frames</option>
            </select>
            <Button
              busy={busy}
              busyLabel="Rendering GIF"
              onClick={() => void renderGif()}
            >
              Render motion
            </Button>
          </div>
        }
      >
        <ol className="space-y-3">
          {doc.layers.map((l, i) => {
            const a = l.animate;
            const preset =
              Object.entries(MOTION_PRESETS).find(
                ([, p]) =>
                  a &&
                  p.block.dx === a.dx &&
                  p.block.dy === a.dy &&
                  p.block.scale === a.scale &&
                  p.block.opacity === a.opacity,
              )?.[0] ?? (a ? "custom" : "");
            return (
              <li
                key={i}
                className="rounded-md border border-motive-wood/60 p-2"
              >
                <div className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{describe(l)}</span>
                  <select
                    aria-label={`Motion for layer ${i + 1}`}
                    className={`rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-xs text-motive-cream ${CHROME.focus}`}
                    value={preset}
                    onChange={(e) => {
                      const p = MOTION_PRESETS[e.target.value];
                      updateLayer(i, {
                        animate: p ? { ...p.block } : undefined,
                      });
                    }}
                  >
                    <option value="">still</option>
                    {Object.entries(MOTION_PRESETS)
                      .filter(([, p]) => !p.shapesOnly || l.type === "shape")
                      .map(([id, p]) => (
                        <option key={id} value={id}>
                          {p.label}
                        </option>
                      ))}
                    {preset === "custom" ? (
                      <option value="custom">custom</option>
                    ) : null}
                  </select>
                </div>
                {a ? (
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    <Slider
                      label="Start"
                      value={a.start ?? 0}
                      min={0}
                      max={1}
                      step={0.05}
                      onChange={(start) =>
                        updateLayer(i, {
                          animate: {
                            ...a,
                            start,
                            end: Math.max(start, a.end ?? 1),
                          },
                        })
                      }
                    />
                    <Slider
                      label="End"
                      value={a.end ?? 1}
                      min={0}
                      max={1}
                      step={0.05}
                      onChange={(end) =>
                        updateLayer(i, {
                          animate: {
                            ...a,
                            end,
                            start: Math.min(end, a.start ?? 0),
                          },
                        })
                      }
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
        {gif ? (
          <div className="mt-4 space-y-2">
            <img
              src={gif}
              alt="Rendered motion loop"
              className="w-full max-w-sm rounded-lg border border-motive-wood"
            />
            <Button
              variant="secondary"
              onClick={() => downloadDataUrl(gif, "motive-motion.gif")}
            >
              Download GIF
            </Button>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}

/* ============================================================ Automation */

const SAMPLE_ROWS = `title,accent
MONDAY JAZZ,#E07A1F
TUESDAY SOUL,#7A1F2B
WEDNESDAY FUNK,#F3E6D3
THURSDAY BLUES,#6B4226`;

function AutomateTab({
  doc,
  setDoc,
  canvas,
}: {
  doc: EngineRenderRequest;
  setDoc: (fn: (d: EngineRenderRequest) => EngineRenderRequest) => void;
  canvas: React.ReactNode;
}) {
  const [csv, setCsv] = useState(SAMPLE_ROWS);
  const [results, setResults] = useState<{ url: string; label: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const rows = parseRows(csv);
  const placeholders = JSON.stringify(doc).match(/\{\{\w+\}\}/g) ?? [];

  function makeTemplate() {
    setDoc((d) => {
      let textDone = false;
      let accentDone = false;
      const layers = d.layers.map((l) => {
        if (l.type === "text" && !textDone) {
          textDone = true;
          return { ...l, text: "{{title}}" };
        }
        if (l.type === "shape" && !accentDone && l.h < 60) {
          accentDone = true;
          return { ...l, color: "{{accent}}" };
        }
        return l;
      });
      return { ...d, layers };
    });
  }

  async function run() {
    setBusy(true);
    setMessage(null);
    try {
      const r = await engineBatch(visible(doc), rows);
      setResults(
        r.images.map((img, i) => ({
          url: `data:image/png;base64,${img.image}`,
          label: Object.values(rows[i] ?? {})[0] || `post-${i + 1}`,
        })),
      );
      setMessage(`${r.images.length} posts rendered from one template.`);
    } catch (cause) {
      setMessage(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
      <div className="space-y-4">
        <Panel
          title="Template"
          subtitle="The current design. Placeholders are filled from each row."
        >
          <div className="max-w-xs opacity-90">{canvas}</div>
          <p className="mt-2 text-sm">
            Placeholders:{" "}
            {placeholders.length ? placeholders.join(" ") : <em>none yet</em>}
          </p>
          <div className="mt-2">
            <Button variant="secondary" onClick={makeTemplate}>
              Make title + accent variable
            </Button>
          </div>
        </Panel>
      </div>
      <div className="space-y-4">
        <Panel
          title="Content rows"
          subtitle="CSV with a header row; up to 24 posts per run."
          aside={
            <Button
              busy={busy}
              busyLabel="Rendering"
              disabled={!rows.length || rows.length > 24}
              onClick={() => void run()}
            >
              Generate {rows.length} posts
            </Button>
          }
        >
          <textarea
            aria-label="Content rows as CSV"
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            rows={7}
            className={`w-full rounded-lg border border-motive-wood bg-motive-bg p-3 font-mono text-sm text-motive-cream ${CHROME.focus}`}
          />
          {message ? (
            <p className="mt-2 text-sm" role="status">
              {message}
            </p>
          ) : null}
        </Panel>
        {results.length ? (
          <Panel
            title="Output"
            aside={
              <Button
                variant="secondary"
                onClick={() =>
                  results.forEach((r, i) =>
                    downloadDataUrl(r.url, `motive-${i + 1}.png`),
                  )
                }
              >
                Download all
              </Button>
            }
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {results.map((r, i) => (
                <figure key={i} className="space-y-1">
                  <img
                    src={r.url}
                    alt={`Generated post: ${r.label}`}
                    className="w-full rounded-md border border-motive-wood"
                  />
                  <figcaption className="truncate text-xs">
                    {r.label}
                  </figcaption>
                </figure>
              ))}
            </div>
          </Panel>
        ) : null}
      </div>
    </div>
  );
}

/* ========================================================== AI & Agents */

function AgentsTab() {
  const [key, setKey] = useState(getAiKey());
  const [saved, setSaved] = useState(Boolean(getAiKey()));
  const [status, setStatus] = useState<{
    server_key: boolean;
    model: string;
  } | null>(null);
  const [engine, setEngine] = useState<string>("checking…");
  const [brief, setBrief] = useState(
    "launch poster for a neon night market in Bucharest",
  );
  const [concept, setConcept] = useState<AiConcept | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    aiStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
    engineHealth()
      .then((h) => setEngine(`online · v${h.version}`))
      .catch(() => setEngine("offline"));
  }, []);

  async function testConcept() {
    setBusy(true);
    setMessage(null);
    try {
      setConcept(await generateConcept(brief));
    } catch (cause) {
      setConcept(null);
      setMessage(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  const mcpAdd =
    'claude mcp add motive -- "$PWD/engine/target/release/motive-mcp" && claude mcp add motive-fonts -- python3 "$PWD/mcp/fonts_mcp.py"';

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel
        title="AI provider"
        subtitle="Claude writes the concept card. Bring your own key, or set ANTHROPIC_API_KEY on the backend."
        aside={
          <Badge tone={saved || status?.server_key ? "accent" : "mock"}>
            {saved
              ? "browser key"
              : status?.server_key
                ? "server key"
                : "offline concept"}
          </Badge>
        }
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            setAiKey(key);
            setSaved(Boolean(key.trim()));
          }}
        >
          <TextField
            id="ai-key"
            label="Anthropic API key"
            hint="Stored only in this browser and sent only to your Motive backend, per request. Never logged."
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="sk-ant-…"
          />
          <div className="flex gap-2">
            <Button type="submit">Save key</Button>
            <Button
              variant="ghost"
              onClick={() => {
                setKey("");
                setAiKey("");
                setSaved(false);
              }}
            >
              Forget key
            </Button>
          </div>
        </form>
        <p className={`mt-3 text-xs ${CHROME.muted}`}>
          Model: {status?.model ?? "unknown (backend offline?)"}
        </p>
        <div className="mt-4 space-y-2">
          <TextField
            id="ai-brief"
            label="Try it: brief"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
          />
          <Button
            busy={busy}
            busyLabel="Asking Claude"
            onClick={() => void testConcept()}
          >
            Generate concept
          </Button>
          {message ? (
            <p className="text-sm" role="status">
              {message}
            </p>
          ) : null}
          {concept ? (
            <div className="rounded-lg border border-motive-wood p-3 text-sm">
              <p className="text-lg font-bold text-motive-tangerine">
                {concept.title}
              </p>
              <p>{concept.moodWords.join(" · ")}</p>
              <p className={CHROME.muted}>{concept.composition}</p>
              <p className={CHROME.muted}>{concept.colorDirection}</p>
              <Badge tone="accent">AI · {concept.model}</Badge>
            </div>
          ) : null}
        </div>
      </Panel>

      <Panel
        title="Agents (MCP)"
        subtitle="Let Claude Code or any MCP client drive the same engine."
        aside={<Badge>engine {engine}</Badge>}
      >
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li>
            Build once:{" "}
            <code className="rounded bg-motive-bg px-1">
              cd engine && cargo build --release
            </code>
          </li>
          <li>
            Register it (or open the repo in Claude Code;{" "}
            <code className="rounded bg-motive-bg px-1">.mcp.json</code> already
            lists it):
            <pre className="mt-1 overflow-x-auto rounded bg-motive-bg p-2 text-xs">
              {mcpAdd}
            </pre>
            <Button
              variant="ghost"
              onClick={() => void navigator.clipboard?.writeText(mcpAdd)}
            >
              Copy command
            </Button>
          </li>
          <li>
            Ask the agent, e.g. “Make 5 launch posts for these event names and
            export one as SVG”. Tools:
            <ul className="mt-1 flex flex-wrap gap-1">
              {[
                "render_poster",
                "export_svg",
                "search_fonts",
                "get_font_css",
                "download_font",
                "animate_poster",
                "batch_render",
                "extract_palette",
              ].map((t) => (
                <li key={t}>
                  <Badge>{t}</Badge>
                </li>
              ))}
            </ul>
          </li>
        </ol>
        <p className={`mt-3 text-xs ${CHROME.muted}`}>
          Same validation as the HTTP engine, no network access. Files land in{" "}
          <code>motive-out/</code>; image inputs can be given as{" "}
          <code>file:/path.png</code>.
        </p>
      </Panel>
    </div>
  );
}
