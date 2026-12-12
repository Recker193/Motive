/**
 * The engine only accepts PNG/JPEG/WebP bytes, but the mock generator returns
 * SVG and uploads can be any size. Everything therefore goes through a canvas
 * and comes out as a PNG data URL, which doubles as the preview and as the
 * image layer payload.
 */

const MAX_EDGE = 1536;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The image could not be loaded."));
    image.src = url;
  });
}

function drawToPngDataUrl(source: CanvasImageSource, width: number, height: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("This browser cannot rasterise images (no 2D canvas context).");
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

function fitWithin(image: HTMLImageElement): { width: number; height: number } {
  const naturalWidth = image.naturalWidth || image.width || 1;
  const naturalHeight = image.naturalHeight || image.height || 1;
  const scale = Math.min(1, MAX_EDGE / Math.max(naturalWidth, naturalHeight));
  return { width: naturalWidth * scale, height: naturalHeight * scale };
}

/** Render an SVG string (the mock provider's output) to PNG. */
export async function svgToPngDataUrl(svg: string): Promise<string> {
  const blob = new Blob([svg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadImage(url);
    const { width, height } = fitWithin(image);
    return drawToPngDataUrl(image, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Fetched blob (e.g. an asset file from the backend) to PNG. */
export async function blobToPngDataUrl(blob: Blob, name: string): Promise<string> {
  const type = blob.type || "";
  if (type.includes("svg") || name.toLowerCase().endsWith(".svg")) {
    return svgToPngDataUrl(await blob.text());
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadImage(url);
    const { width, height } = fitWithin(image);
    return drawToPngDataUrl(image, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function fileToPngDataUrl(file: File): Promise<string> {
  return blobToPngDataUrl(file, file.name);
}

export function dataUrlToBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  return comma === -1 ? "" : dataUrl.slice(comma + 1);
}

/** Engine responses are base64; uploads need bytes. */
export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
