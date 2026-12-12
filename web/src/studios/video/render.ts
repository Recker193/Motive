import { clipFrameAt, type ClipGrade, type VideoClip, type VideoTimeline } from "./model";

export type ImageCache = Map<string, HTMLImageElement>;

export function cssFilter(grade: ClipGrade): string {
  const exposure = Math.max(-1, Math.min(1, grade.exposure));
  const contrast = Math.max(-1, Math.min(1, grade.contrast));
  const saturation = Math.max(-1, Math.min(1, grade.saturation));
  return `brightness(${(1 + exposure * 0.6).toFixed(3)}) contrast(${(
    1 +
    contrast * 0.6
  ).toFixed(3)}) saturate(${(1 + saturation).toFixed(3)})`;
}

const BACKGROUND = "#0B0D1A";

function drawClip(
  ctx: CanvasRenderingContext2D,
  clip: VideoClip,
  images: ImageCache,
  width: number,
  height: number,
  alpha: number,
  progress = 0,
): void {
  const image = images.get(clip.assetId);
  const frame = clipFrameAt(clip, progress * Math.max(0, clip.duration));
  ctx.save();
  ctx.globalAlpha = alpha * frame.opacity;

  if (!image) {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#241428");
    gradient.addColorStop(1, "#0B0D1A");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "rgba(243, 230, 211, 0.75)";
    ctx.font = `600 ${Math.round(width / 28)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${clip.name} (loading)`, width / 2, height / 2);
    ctx.restore();
    return;
  }

  const sourceWidth = image.naturalWidth || image.width || 1;
  const sourceHeight = image.naturalHeight || image.height || 1;
  const fitAll = clip.fit === "contain";
  const base = (fitAll ? Math.min : Math.max)(width / sourceWidth, height / sourceHeight);
  const p = Math.max(0, Math.min(1, progress));
  const motion = clip.motion ?? "none";
  let zoom = 1;
  let pan = 0;
  if (motion === "zoom-in") zoom = 1 + p * 0.14;
  if (motion === "zoom-out") zoom = 1.14 - p * 0.14;
  if (motion === "pan-left") {
    zoom = 1.14;
    pan = (0.5 - p) * width * 0.08;
  }
  if (motion === "pan-right") {
    zoom = 1.14;
    pan = (p - 0.5) * width * 0.08;
  }
  const scale = base * zoom;
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const x = (width - drawWidth) / 2 + pan + frame.x * width;
  const y = (height - drawHeight) / 2 + frame.y * height;

  if (fitAll) {
    // Soft backdrop so the bars are not dead black: the same image, blurred and zoomed to fill.
    const fill = Math.max(width / sourceWidth, height / sourceHeight);
    ctx.filter = `${cssFilter(clip.grade)} blur(28px) brightness(0.55)`;
    ctx.drawImage(image, (width - sourceWidth * fill) / 2, (height - sourceHeight * fill) / 2, sourceWidth * fill, sourceHeight * fill);
  }
  ctx.filter = cssFilter(clip.grade);
  ctx.drawImage(image, x, y, drawWidth, drawHeight);
  ctx.filter = "none";

  // Temperature is a tint, not a hue rotation, so skin tones stay believable.
  const temperature = Math.max(-1, Math.min(1, clip.grade.temperature));
  if (Math.abs(temperature) > 0.01) {
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle =
      temperature > 0
        ? `rgba(255, 132, 64, ${Math.abs(temperature) * 0.35})`
        : `rgba(64, 132, 255, ${Math.abs(temperature) * 0.35})`;
    ctx.fillRect(x, y, drawWidth, drawHeight);
    ctx.globalCompositeOperation = "source-over";
  }

  ctx.restore();
}

function drawTitles(
  ctx: CanvasRenderingContext2D,
  timeline: VideoTimeline,
  time: number,
): void {
  const { width, height } = timeline;
  for (const title of timeline.titles) {
    if (time < title.start || time >= title.start + title.duration) continue;
    const fade = Math.min(0.2, title.duration / 2);
    const raw = Math.max(
      0,
      Math.min(
        1,
        (time - title.start) / Math.max(0.01, fade),
        (title.start + title.duration - time) / Math.max(0.01, fade),
      ),
    );
    const animation = title.animation ?? "fade";
    const alpha = animation === "none" ? 1 : raw;
    const slide = animation === "slide" ? (1 - raw) * title.size * 0.6 : 0;
    const lines = title.text.split("\n");
    const lineHeight = title.size * 1.08;
    const left = title.x * width;
    const top = title.y * height + slide - ((lines.length - 1) * lineHeight) / 2;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 ${Math.max(8, title.size)}px "Bebas Neue", "Arial Narrow", sans-serif`;
    ctx.textAlign = title.align ?? "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = title.color;
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = Math.max(4, title.size * 0.14);
    ctx.shadowOffsetY = Math.max(1, title.size * 0.04);
    lines.forEach((line, index) => {
      ctx.fillText(line, left, top + index * lineHeight);
    });
    ctx.restore();
  }
}

/** Draw one timeline frame. Missing images show a labelled placeholder. */
export function drawTimeline(
  ctx: CanvasRenderingContext2D,
  timeline: VideoTimeline,
  images: ImageCache,
  time: number,
): void {
  const { width, height } = timeline;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, width, height);

  let start = 0;
  let drawn = false;
  for (const [index, clip] of timeline.clips.entries()) {
    const end = start + Math.max(0, clip.duration);
    if (time >= start && time < end) {
      const progress = clip.duration > 0 ? (time - start) / clip.duration : 1;
      drawClip(ctx, clip, images, width, height, 1, progress);
      drawn = true;

      const next = timeline.clips[index + 1];
      const fade = next
        ? Math.min(0.6, clip.duration / 2, Math.max(0, next.duration) / 2)
        : 0;
      if (next && fade > 0 && time > end - fade) {
        const p = Math.min(1, (time - (end - fade)) / fade);
        if (clip.transition === "crossfade") {
          drawClip(ctx, next, images, width, height, p, 0);
        } else if (clip.transition === "wipe-left") {
          ctx.save();
          ctx.beginPath();
          ctx.rect(width * (1 - p), 0, width * p, height);
          ctx.clip();
          drawClip(ctx, next, images, width, height, 1, 0);
          ctx.restore();
        } else if (clip.transition === "wipe-right") {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, width * p, height);
          ctx.clip();
          drawClip(ctx, next, images, width, height, 1, 0);
          ctx.restore();
        } else if (clip.transition === "dip") {
          ctx.save();
          ctx.globalAlpha = p;
          ctx.fillStyle = "#000000";
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      }

      // A dip arrives from black on the first half of the incoming clip.
      const previous = timeline.clips[index - 1];
      if (previous?.transition === "dip") {
        const fadeIn = Math.min(
          0.6,
          previous.duration / 2,
          clip.duration / 2,
        );
        if (fadeIn > 0 && time - start < fadeIn) {
          ctx.save();
          ctx.globalAlpha = 1 - (time - start) / fadeIn;
          ctx.fillStyle = "#000000";
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      }
      break;
    }
    start = end;
  }

  if (!drawn && timeline.clips.length > 0 && time >= start) {
    const last = timeline.clips[timeline.clips.length - 1];
    drawClip(ctx, last, images, width, height, 1, 1);
  }

  if (timeline.clips.length === 0) {
    ctx.fillStyle = "rgba(243, 230, 211, 0.55)";
    ctx.font = `600 ${Math.round(width / 32)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Add a clip from the shelf", width / 2, height / 2);
  }

  drawTitles(ctx, timeline, time);
  ctx.restore();
}
