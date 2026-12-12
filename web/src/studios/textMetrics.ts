import fontUrl from "../assets/fonts/BebasNeue-Regular.ttf?url";

/**
 * The engine draws text with Bebas Neue where `size` is the line height
 * (ascent + descent). The browser loads the same font so the canvas overlay
 * (hit-testing, handles, in-place editing) matches the rendered pixels.
 */
export const FONT_FAMILY = "Motive Bebas";

let ratio = 0; // CSS font-size (em) per engine `size`
const measurer = document.createElement("canvas").getContext("2d");

export const fontReady: Promise<void> = new FontFace(FONT_FAMILY, `url(${fontUrl})`)
  .load()
  .then((face) => {
    document.fonts.add(face);
    if (!measurer) return;
    measurer.font = `100px "${FONT_FAMILY}"`;
    const m = measurer.measureText("H");
    ratio = 100 / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
  })
  .catch(() => undefined);

/** CSS font-size in px that matches an engine text `size`. */
export function emSize(size: number): number {
  return size * (ratio || 0.83);
}

/** Width in px of `text` at engine `size` (falls back to an estimate before the font loads). */
export function textWidth(text: string, size: number): number {
  if (!ratio || !measurer) return text.length * size * 0.42;
  measurer.font = `${emSize(size)}px "${FONT_FAMILY}"`;
  return measurer.measureText(text).width;
}
