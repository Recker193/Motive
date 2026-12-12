/** Image helpers for posting. */

export async function urlToBlob(url: string): Promise<Blob> {
  return (await fetch(url)).blob();
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the image."))), type, quality),
  );
}

const DIRECT_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

/**
 * Bluesky accepts images up to 1 MB. Keep PNG/JPEG/WebP as they are when small enough,
 * otherwise re-encode as JPEG, lowering quality and then size until it fits.
 */
export async function fitUnder(blob: Blob, maxBytes: number): Promise<Blob> {
  if (blob.size <= maxBytes && DIRECT_TYPES.has(blob.type)) return blob;
  const bitmap = await createImageBitmap(blob);
  let scale = 1;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    ctx.fillStyle = "#ffffff"; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.8, 0.7, 0.6]) {
      const out = await canvasToBlob(canvas, "image/jpeg", quality);
      if (out.size <= maxBytes) return out;
    }
    scale *= 0.85;
  }
  throw new Error("This image is too large to post here, even after shrinking it.");
}

export function extensionFor(type: string): string {
  return type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : type === "image/gif" ? "gif" : "png";
}
