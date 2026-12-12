import type { EngineRenderRequest } from "./api";

/** Small, dependency-free colour maths for the poster canvas. */

const HEX = /^#[0-9a-f]{6}$/i;

export function isHexColour(value: string): boolean {
  return HEX.test(value);
}

export function uniqueColours(colours: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const colour of colours) {
    if (!isHexColour(colour)) continue;
    const hex = colour.toLowerCase();
    if (seen.has(hex)) continue;
    seen.add(hex);
    result.push(hex);
  }
  return result;
}

function channels(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0");
}

export function luminance(hex: string): number {
  if (!isHexColour(hex)) return 0;
  const [r, g, b] = channels(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export function saturation(hex: string): number {
  if (!isHexColour(hex)) return 0;
  const [r, g, b] = channels(hex).map((value) => value / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (max === min) return 0;
  return lightness > 0.5
    ? (max - min) / (2 - max - min)
    : (max - min) / (max + min);
}

export function mix(a: string, b: string, amount: number): string {
  if (!isHexColour(a)) return b;
  if (!isHexColour(b)) return a;
  const t = Math.max(0, Math.min(1, amount));
  const first = channels(a);
  const second = channels(b);
  return `#${first
    .map((channel, index) => toHex(channel + (second[index] - channel) * t))
    .join("")}`;
}

/** Best readable ink for a surface, before palette preferences. */
export function bestInk(background: string): string {
  return contrastRatio("#0B0D1A", background) >= contrastRatio("#F3E6D3", background)
    ? "#0B0D1A"
    : "#F3E6D3";
}

/** Prefer the most readable palette colour that passes AA, else the best ink. */
export function bestAccessibleInk(background: string, palette: string[]): string {
  const candidates = uniqueColours(palette).filter(
    (colour) => contrastRatio(colour, background) >= 4.5,
  );
  if (!candidates.length) return bestInk(background);
  return candidates.sort(
    (a, b) => contrastRatio(b, background) - contrastRatio(a, background),
  )[0];
}

export interface ColourRoles {
  background: string;
  ink: string;
  accent: string;
  surface: string;
}

export function colourRoles(
  palette: string[],
  background: string,
): ColourRoles {
  const bg = (isHexColour(background) ? background : "#0B0D1A").toLowerCase();
  const colours = uniqueColours(palette).filter((colour) => colour !== bg);

  const accentPool = colours.filter(
    (colour) => contrastRatio(colour, bg) >= 2.5,
  );
  const accent =
    (accentPool.length ? accentPool : colours).sort(
      (a, b) => saturation(b) - saturation(a),
    )[0] ?? "#E07A1F";

  const surfacePool = colours.filter(
    (colour) => contrastRatio(colour, bg) < 2.6,
  );
  const surface =
    surfacePool.sort(
      (a, b) =>
        Math.abs(luminance(a) - luminance(bg)) -
        Math.abs(luminance(b) - luminance(bg)),
    )[0] ?? mix(bg, bestInk(bg), 0.12);

  return {
    background: bg,
    ink: bestAccessibleInk(bg, colours),
    accent,
    surface,
  };
}

/** Every colour currently painted by the document, background first. */
export function documentColours(doc: EngineRenderRequest): string[] {
  const colours = [doc.background];
  for (const layer of doc.layers) {
    if (layer.type === "text" || layer.type === "shape") {
      colours.push(layer.color);
    }
  }
  return uniqueColours(colours);
}

export interface ContrastReport {
  ratio: number;
  required: number;
  pass: boolean;
  grade: "AAA" | "AA" | "AA Large" | "Fail";
  tone: "accent" | "neutral" | "mock";
}

export function contrastReport(
  foreground: string,
  background: string,
  size = 16,
): ContrastReport {
  const ratio = contrastRatio(foreground, background);
  const required = size >= 24 ? 3 : 4.5;
  const pass = ratio >= required;
  const grade = !pass
    ? "Fail"
    : ratio >= 7
      ? "AAA"
      : ratio >= 4.5
        ? "AA"
        : "AA Large";
  return {
    ratio,
    required,
    pass,
    grade,
    tone: !pass ? "mock" : grade === "AAA" ? "accent" : "neutral",
  };
}

function rgbToHsl(hex: string): [number, number, number] {
  const [r, g, b] = channels(hex).map((value) => value / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (max === min) return [0, 0, lightness];
  const delta = max - min;
  const saturationValue =
    lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue: number;
  if (max === r) hue = (g - b) / delta + (g < b ? 6 : 0);
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return [hue * 60, saturationValue, lightness];
}

function hslToHex(hue: number, saturationValue: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360;
  const s = Math.max(0, Math.min(1, saturationValue));
  const l = Math.max(0, Math.min(1, lightness));
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - chroma / 2;
  const [r, g, b] =
    h < 60
      ? [chroma, x, 0]
      : h < 120
        ? [x, chroma, 0]
        : h < 180
          ? [0, chroma, x]
          : h < 240
            ? [0, x, chroma]
            : h < 300
              ? [x, 0, chroma]
              : [chroma, 0, x];
  return `#${toHex((r + m) * 255)}${toHex((g + m) * 255)}${toHex((b + m) * 255)}`;
}

export const COLOUR_HARMONIES = [
  { id: "complementary", name: "Complementary", note: "Base plus its opposite" },
  { id: "analogous", name: "Analogous", note: "Neighbouring hues" },
  { id: "triadic", name: "Triadic", note: "Three evenly spaced hues" },
  { id: "split", name: "Split complementary", note: "Opposite, split both ways" },
  { id: "monochrome", name: "Monochrome", note: "One hue, five values" },
] as const;

export type ColourHarmony = (typeof COLOUR_HARMONIES)[number]["id"];

/** Five usable colours around a base, for swatches and shape recolouring. */
export function harmonyPalette(base: string, scheme: ColourHarmony): string[] {
  const safe = isHexColour(base) ? base : "#E07A1F";
  const [hue, saturationValue, lightness] = rgbToHsl(safe);
  const at = (rotate: number, light = 0, sat = 0) =>
    hslToHex(
      hue + rotate,
      saturationValue + sat,
      lightness + light,
    );
  const colours =
    scheme === "analogous"
      ? [at(-30), at(-15), safe, at(15), at(30)]
      : scheme === "triadic"
        ? [safe, at(120), at(240), at(120, 0.14), at(240, -0.12)]
        : scheme === "split"
          ? [safe, at(150), at(210), at(30, 0.12), at(330, -0.1)]
          : scheme === "monochrome"
            ? [at(0, -0.2), at(0, -0.1), safe, at(0, 0.1), at(0, 0.2)]
            : [safe, at(180), at(180, 0.14), at(0, 0.18), at(180, -0.12)];
  return uniqueColours(colours);
}

export interface PosterStyle {
  id: string;
  name: string;
  note: string;
  background: string;
  panel: string;
  ink: string;
  accent: string;
  filter?: string;
}

/** Five looks that only recolour layers, so the artist's layout survives. */
export const POSTER_STYLES: readonly PosterStyle[] = [
  {
    id: "editorial",
    name: "Editorial",
    note: "Warm paper, oxblood rules",
    background: "#F3E6D3",
    panel: "#E2CFB5",
    ink: "#17110C",
    accent: "#7A1F2B",
    filter: "warm",
  },
  {
    id: "velvet",
    name: "Velvet",
    note: "Plum room, dusty rose",
    background: "#2A1A22",
    panel: "#3B2630",
    ink: "#EFE4D6",
    accent: "#C98B8B",
    filter: "noir",
  },
  {
    id: "minimal",
    name: "Minimal",
    note: "Bone, charcoal, one cobalt",
    background: "#F7F2EA",
    panel: "#E7DFD2",
    ink: "#141414",
    accent: "#2357D9",
    filter: undefined,
  },
  {
    id: "riso",
    name: "Riso",
    note: "Mustard stock, red overprint",
    background: "#E3B23C",
    panel: "#F0C96A",
    ink: "#12100C",
    accent: "#B21E35",
    filter: "posterize",
  },
  {
    id: "swiss",
    name: "Swiss",
    note: "Off-white, black, signal red",
    background: "#EFEDE6",
    panel: "#DAD7CE",
    ink: "#111111",
    accent: "#D2321F",
  },
  {
    id: "clay",
    name: "Clay & sage",
    note: "Plaster, sage, terracotta",
    background: "#E9E1D3",
    panel: "#CBD1BE",
    ink: "#2B2A26",
    accent: "#B0613F",
  },
  {
    id: "midcentury",
    name: "Mid-century",
    note: "Cream, deep teal, brick",
    background: "#F1E7D0",
    panel: "#DCCFA8",
    ink: "#1E2A28",
    accent: "#1F5F5B",
  },
  {
    id: "forest",
    name: "Forest & brass",
    note: "Deep green, aged brass",
    background: "#16201C",
    panel: "#22302A",
    ink: "#E6E1D3",
    accent: "#C9A65B",
    filter: "noir",
  },
  {
    id: "dusk",
    name: "Dusk",
    note: "Slate blue, peach light",
    background: "#1E2230",
    panel: "#2B3045",
    ink: "#ECE7DE",
    accent: "#D9A38F",
  },
  {
    id: "ultramarine",
    name: "Ultramarine",
    note: "Paper, navy ink, one blue",
    background: "#F4F1EA",
    panel: "#D9DEEC",
    ink: "#0F1B4C",
    accent: "#2A3FCB",
  },
];

/** Recolour text and shapes, and retune photos, without moving any layer. */
export function applyPosterStyle(
  doc: EngineRenderRequest,
  style: PosterStyle,
): EngineRenderRequest {
  return {
    ...doc,
    background: style.background,
    layers: doc.layers.map((layer) => {
      if (layer.type === "text") {
        return { ...layer, color: style.ink };
      }
      if (layer.type === "image") {
        return { ...layer, filter: style.filter };
      }
      const isRule = layer.h <= 60 || layer.w <= 60;
      return { ...layer, color: isRule ? style.accent : style.panel };
    }),
  };
}
