import type {
  EngineLayer,
  EngineRectLayer,
  EngineRenderRequest,
  EngineTextLayer,
} from "./api";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Bebas Neue is condensed: uppercase averages ~0.30 of the engine line height
 * (the embedded font's "MOTIVE STUDIO" is 3.78×). 0.30 keeps fitting honest and
 * centres text close to the rendered pixels.
 */
function textWidth(text: string, size: number): number {
  return Math.max(1, text.length) * size * 0.3;
}

function isRule(layer: EngineLayer): layer is EngineRectLayer {
  return layer.type === "shape" && (layer.h <= 60 || layer.w <= 60);
}

export interface TypographyPreset {
  id: string;
  name: string;
  note: string;
  /** Title size as a fraction of the canvas width. */
  titleFactor: number;
  /** Secondary text size as a fraction of the canvas width. */
  bodyFactor: number;
  uppercase: boolean;
}

export const TYPOGRAPHY_PRESETS: readonly TypographyPreset[] = [
  {
    id: "poster",
    name: "Poster",
    note: "Oversized caps, one clear read",
    titleFactor: 0.155,
    bodyFactor: 0.046,
    uppercase: true,
  },
  {
    id: "editorial",
    name: "Editorial",
    note: "Large title, calm deck",
    titleFactor: 0.115,
    bodyFactor: 0.04,
    uppercase: false,
  },
  {
    id: "minimal",
    name: "Minimal",
    note: "Quiet title, generous air",
    titleFactor: 0.085,
    bodyFactor: 0.032,
    uppercase: false,
  },
  {
    id: "caption",
    name: "Caption",
    note: "Small caps-led information",
    titleFactor: 0.068,
    bodyFactor: 0.028,
    uppercase: true,
  },
];

export interface LayoutPreset {
  id: string;
  name: string;
  note: string;
  kind: "left" | "center" | "lower" | "top";
}

export const LAYOUT_PRESETS: readonly LayoutPreset[] = [
  {
    id: "left",
    name: "Left stack",
    note: "Title, deck and rule on the left margin",
    kind: "left",
  },
  {
    id: "center",
    name: "Centre stage",
    note: "Centred title, deck and rule",
    kind: "center",
  },
  {
    id: "lower",
    name: "Lower third",
    note: "Text block anchored above the bottom",
    kind: "lower",
  },
  {
    id: "top",
    name: "Top margin",
    note: "Title block sits under the top edge",
    kind: "top",
  },
];

function largestText(doc: EngineRenderRequest): EngineTextLayer | null {
  let title: EngineTextLayer | null = null;
  for (const layer of doc.layers) {
    if (layer.type !== "text") continue;
    if (!title || layer.size > title.size) title = layer;
  }
  return title;
}

function fitTitleSize(
  doc: EngineRenderRequest,
  text: string,
  preferred: number,
  margin: number,
): number {
  const available = Math.max(1, doc.width - margin * 2);
  const byWidth = available / Math.max(1, text.length * 0.3);
  return Math.round(clamp(Math.min(preferred, byWidth), 32, 512));
}

/** Resize and case text, keeping the artwork's text order and colours. */
export function applyTypography(
  doc: EngineRenderRequest,
  preset: TypographyPreset,
): EngineRenderRequest {
  const title = largestText(doc);
  if (!title) return doc;
  const margin = Math.round(Math.min(doc.width, doc.height) * 0.075);
  const text = preset.uppercase ? title.text.toUpperCase() : title.text;
  const titleSize = fitTitleSize(
    doc,
    text,
    doc.width * preset.titleFactor,
    margin,
  );
  const bodySize = Math.round(
    clamp(doc.width * preset.bodyFactor, 16, 256),
  );

  return {
    ...doc,
    layers: doc.layers.map((layer) => {
      if (layer.type !== "text") return layer;
      return {
        ...layer,
        size: layer === title ? titleSize : bodySize,
        text: preset.uppercase ? layer.text.toUpperCase() : layer.text,
      };
    }),
  };
}

function alignedX(
  layer: EngineTextLayer | EngineRectLayer,
  doc: EngineRenderRequest,
  margin: number,
  align: "left" | "center",
): number {
  const width =
    layer.type === "text" ? textWidth(layer.text, layer.size) : layer.w;
  if (align === "center") {
    return Math.round(
      clamp((doc.width - width) / 2, margin, doc.width - margin - width),
    );
  }
  return margin;
}

/** Move text and accent rules into a new composition; images and panels stay. */
export function applyLayout(
  doc: EngineRenderRequest,
  preset: LayoutPreset,
): EngineRenderRequest {
  const title = largestText(doc);
  if (!title) return doc;
  const margin = Math.round(Math.min(doc.width, doc.height) * 0.075);
  const texts = doc.layers
    .map((layer, index) => ({ layer, index }))
    .filter(
      (entry): entry is { layer: EngineTextLayer; index: number } =>
        entry.layer.type === "text",
    )
    .sort((a, b) => b.layer.size - a.layer.size);
  const body = texts.slice(1);
  const titleSize = title.size;
  const bodyGap = Math.round(body[0]?.layer.size ?? titleSize * 0.35);

  const textHeight =
    titleSize +
    body.reduce((sum, entry) => sum + entry.layer.size * 1.35, 0) +
    (body.length ? bodyGap * 0.4 : 0);
  let cursor =
    preset.kind === "lower"
      ? Math.round(doc.height - margin - textHeight)
      : preset.kind === "top"
        ? margin
        : preset.kind === "center"
          ? Math.round(doc.height * 0.36)
          : Math.round(doc.height * 0.55);
  cursor = Math.max(margin, cursor);

  const positions = new Map<number, { x: number; y: number }>();
  for (const [order, entry] of texts.entries()) {
    const x = alignedX(
      entry.layer,
      doc,
      margin,
      preset.kind === "center" ? "center" : "left",
    );
    positions.set(entry.index, { x, y: Math.round(cursor) });
    cursor +=
      order === 0
        ? titleSize * 1.18
        : entry.layer.size * 1.35;
  }

  const ruleY = Math.round(cursor + titleSize * 0.08);
  for (const [index, layer] of doc.layers.entries()) {
    if (!isRule(layer)) continue;
    const x = alignedX(
      layer,
      doc,
      margin,
      preset.kind === "center" ? "center" : "left",
    );
    positions.set(index, {
      x,
      y: clamp(ruleY, margin, doc.height - margin - layer.h),
    });
  }

  return {
    ...doc,
    layers: doc.layers.map((layer, index) => {
      const position = positions.get(index);
      return position ? { ...layer, ...position } : layer;
    }),
  };
}

export function hasText(doc: EngineRenderRequest): boolean {
  return doc.layers.some((layer) => layer.type === "text");
}
