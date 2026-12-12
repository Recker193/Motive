/** The document the video app edits and hands to the AI collaborator. */

export interface ClipGrade {
  /** -1..1, mapped to brightness around 1. */
  exposure: number;
  /** -1..1, mapped to contrast around 1. */
  contrast: number;
  /** -1..1, mapped to saturation around 1. */
  saturation: number;
  /** -1..1, warm (positive) or cool (negative). */
  temperature: number;
}

export interface ClipKeyframe {
  /** Seconds from the start of the clip. */
  time: number;
  /** 0..1; 1 is fully visible. */
  opacity?: number;
  /** Canvas fractions, -0.5..0.5; 0 is centred. */
  x?: number;
  y?: number;
}

export const NEUTRAL_GRADE: ClipGrade = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
};

export const TRANSITIONS = [
  "cut",
  "crossfade",
  "dip",
  "wipe-left",
  "wipe-right",
] as const;
export type Transition = (typeof TRANSITIONS)[number];

export function isTransition(value: unknown): value is Transition {
  return TRANSITIONS.includes(value as Transition);
}

export const CLIP_MOTIONS = ["none", "zoom-in", "zoom-out", "pan-left", "pan-right"] as const;
export type ClipMotion = (typeof CLIP_MOTIONS)[number];

export const TITLE_ANIMATIONS = ["fade", "slide", "none"] as const;
export type TitleAnimation = (typeof TITLE_ANIMATIONS)[number];

export const TITLE_ALIGNS = ["left", "center", "right"] as const;
export type TitleAlign = (typeof TITLE_ALIGNS)[number];

export function isClipMotion(value: unknown): value is ClipMotion {
  return CLIP_MOTIONS.includes(value as ClipMotion);
}

export function isTitleAnimation(value: unknown): value is TitleAnimation {
  return TITLE_ANIMATIONS.includes(value as TitleAnimation);
}

export function isTitleAlign(value: unknown): value is TitleAlign {
  return TITLE_ALIGNS.includes(value as TitleAlign);
}

export interface VideoClip {
  id: string;
  /** SuiteAsset id on the shared shelf. */
  assetId: string;
  name: string;
  /** Seconds into the source. */
  trim: number;
  /** Seconds on the timeline. */
  duration: number;
  /** How this clip joins the next one. */
  transition: Transition;
  /** Slow camera move over the still. */
  motion: ClipMotion;
  /** "cover" fills the frame (crops); "contain" shows the whole image with bars. Default cover. */
  fit?: "cover" | "contain";
  grade: ClipGrade;
  /** Optional opacity/position animation, sorted by time. */
  keyframes?: ClipKeyframe[];
}

export interface TitleCard {
  id: string;
  text: string;
  start: number;
  duration: number;
  size: number;
  color: string;
  /** Canvas fractions, 0..1. */
  x: number;
  y: number;
  align: TitleAlign;
  animation: TitleAnimation;
}

export interface SoundtrackClip {
  /** SuiteAsset id for a WAV/audio asset on the shared shelf. */
  assetId: string;
  name: string;
  /** Seconds on the timeline where the audio starts. */
  start: number;
  /** Seconds into the source file. */
  trim: number;
  /** Seconds of the source to play. */
  duration: number;
  volume: number;
  /** Seconds to ramp audio in from silence. */
  fadeIn?: number;
  /** Seconds to ramp audio out to silence. */
  fadeOut?: number;
}

export interface VideoTimeline {
  /** Read by the backend prompt; describes this document's own format. */
  schema: string;
  width: number;
  height: number;
  fps: number;
  clips: VideoClip[];
  titles: TitleCard[];
  soundtrack?: SoundtrackClip | null;
}

export const EXPORT_PRESETS = [
  { id: "match", label: "Match timeline", width: 0, height: 0 },
  { id: "square", label: "Square 1080×1080", width: 1080, height: 1080 },
  { id: "portrait", label: "Story 1080×1920", width: 1080, height: 1920 },
  { id: "landscape", label: "Landscape 1920×1080", width: 1920, height: 1080 },
] as const;
export type ExportPreset = (typeof EXPORT_PRESETS)[number];
export type ExportPresetId = ExportPreset["id"];

/** The same timeline at another output size; the document itself is not changed. */
export function timelineForPreset(
  timeline: VideoTimeline,
  preset: ExportPreset,
): VideoTimeline {
  if (preset.width <= 0 || preset.height <= 0) return timeline;
  return { ...timeline, width: preset.width, height: preset.height };
}

export const TIMELINE_SCHEMA = [
  "Motive video timeline: {schema, width, height, fps, clips:[{id, assetId, name, trim, duration, transition, grade}], titles:[{id, text, start, duration, size, color, x, y}]}.",
  "clips play in array order; trim is seconds into the source; duration is seconds; transition is 'cut', 'crossfade', 'dip', 'wipe-left' or 'wipe-right' and joins this clip to the next.",
  "motion is 'none', 'zoom-in', 'zoom-out', 'pan-left' or 'pan-right'; grade is {exposure, contrast, saturation, temperature} in -1..1; fit is 'cover' (fill, crops) or 'contain' (whole image).",
  "keyframes are optional: [{time, opacity?, x?, y?}] in seconds, opacity 0..1 and x/y canvas fractions -0.5..0.5; the clip interpolates between them.",
  "title x/y are 0..1 canvas fractions, align is 'left', 'center' or 'right', animation is 'fade', 'slide' or 'none'; all times are seconds.",
  "soundtrack is optional: {assetId, name, start, trim, duration, volume, fadeIn?, fadeOut?}; it places an audio shelf asset under the video with start/trim/duration/fadeIn/fadeOut in seconds and volume 0..1.",
].join("\n");

export function emptyTimeline(width = 1080, height = 1080): VideoTimeline {
  return {
    schema: TIMELINE_SCHEMA,
    width,
    height,
    fps: 30,
    clips: [],
    titles: [],
    soundtrack: null,
  };
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export interface ClipFrame {
  opacity: number;
  x: number;
  y: number;
}

/** Linear interpolation of a clip's opacity/position keyframes at `local` seconds. */
export function clipFrameAt(clip: VideoClip, local: number): ClipFrame {
  const frames = [...(clip.keyframes ?? [])].sort((a, b) => a.time - b.time);
  if (frames.length === 0) return { opacity: 1, x: 0, y: 0 };
  const at = (frame: ClipKeyframe): ClipFrame => ({
    opacity: frame.opacity ?? 1,
    x: frame.x ?? 0,
    y: frame.y ?? 0,
  });
  if (local <= frames[0].time) return at(frames[0]);
  const last = frames[frames.length - 1];
  if (local >= last.time) return at(last);
  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i];
    const b = frames[i + 1];
    if (local >= a.time && local <= b.time) {
      const span = Math.max(1e-6, b.time - a.time);
      const t = (local - a.time) / span;
      const mix = (from: number | undefined, to: number | undefined, fallback: number) =>
        (from ?? fallback) + ((to ?? fallback) - (from ?? fallback)) * t;
      return {
        opacity: mix(a.opacity, b.opacity, 1),
        x: mix(a.x, b.x, 0),
        y: mix(a.y, b.y, 0),
      };
    }
  }
  return { opacity: 1, x: 0, y: 0 };
}

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `v-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function totalDuration(timeline: VideoTimeline): number {
  return timeline.clips.reduce(
    (total, clip) => total + Math.max(0, clip.duration),
    0,
  );
}

export interface ActiveClip {
  index: number;
  clip: VideoClip;
  start: number;
  end: number;
  /** Seconds into this clip, including its trim. */
  local: number;
}

export function clipAt(
  timeline: VideoTimeline,
  time: number,
): ActiveClip | null {
  let start = 0;
  for (const [index, clip] of timeline.clips.entries()) {
    const end = start + Math.max(0, clip.duration);
    if (time >= start && time < end) {
      return { index, clip, start, end, local: time - start };
    }
    start = end;
  }
  const last = timeline.clips.length - 1;
  if (last >= 0 && time >= start) {
    const clip = timeline.clips[last];
    return {
      index: last,
      clip,
      start: start - clip.duration,
      end: start,
      local: clip.duration,
    };
  }
  return null;
}

/** Split a clip at the playhead, returning the two halves or null at an edge. */
export function splitClip(
  timeline: VideoTimeline,
  time: number,
): [VideoClip, VideoClip] | null {
  const active = clipAt(timeline, time);
  if (!active) return null;
  const offset = active.local;
  if (offset <= 0.1 || offset >= active.clip.duration - 0.1) return null;
  return [
    { ...active.clip, duration: offset, transition: "cut" },
    {
      ...active.clip,
      id: uid(),
      trim: active.clip.trim + offset,
      duration: active.clip.duration - offset,
    },
  ];
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`;
}

/**
 * Shape check for AI-edited documents. Values are clamped by the app after this;
 * here we only insist on the fields that make the timeline drawable.
 */
export function isTimeline(value: unknown): value is VideoTimeline {
  if (!value || typeof value !== "object") return false;
  const doc = value as Record<string, unknown>;
  if (typeof doc.schema !== "string") return false;
  if (
    typeof doc.width !== "number" ||
    typeof doc.height !== "number" ||
    typeof doc.fps !== "number"
  ) {
    return false;
  }
  if (!Array.isArray(doc.clips) || !Array.isArray(doc.titles)) return false;

  if (doc.soundtrack !== undefined && doc.soundtrack !== null) {
    if (!doc.soundtrack || typeof doc.soundtrack !== "object") return false;
    const soundtrack = doc.soundtrack as Record<string, unknown>;
    if (
      typeof soundtrack.assetId !== "string" ||
      typeof soundtrack.name !== "string" ||
      typeof soundtrack.start !== "number" ||
      typeof soundtrack.trim !== "number" ||
      typeof soundtrack.duration !== "number" ||
      typeof soundtrack.volume !== "number"
    ) {
      return false;
    }
  }

  const clipsOk = doc.clips.every((item) => {
    if (!item || typeof item !== "object") return false;
    const clip = item as Record<string, unknown>;
    const grade = clip.grade as Record<string, unknown> | undefined;
    return (
      typeof clip.id === "string" &&
      typeof clip.assetId === "string" &&
      typeof clip.name === "string" &&
      typeof clip.trim === "number" &&
      typeof clip.duration === "number" &&
      isTransition(clip.transition) &&
      (clip.motion === undefined || isClipMotion(clip.motion)) &&
      (clip.fit === undefined || clip.fit === "cover" || clip.fit === "contain") &&
      (clip.keyframes === undefined ||
        (Array.isArray(clip.keyframes) &&
          clip.keyframes.length <= 50 &&
          clip.keyframes.every((frame) => {
            if (!frame || typeof frame !== "object") return false;
            const kf = frame as Record<string, unknown>;
            return (
              typeof kf.time === "number" &&
              kf.time >= 0 &&
              (kf.opacity === undefined ||
                (typeof kf.opacity === "number" && kf.opacity >= 0 && kf.opacity <= 1)) &&
              (kf.x === undefined ||
                (typeof kf.x === "number" && Math.abs(kf.x) <= 0.5)) &&
              (kf.y === undefined ||
                (typeof kf.y === "number" && Math.abs(kf.y) <= 0.5))
            );
          }))) &&
      !!grade &&
      typeof grade.exposure === "number" &&
      typeof grade.contrast === "number" &&
      typeof grade.saturation === "number" &&
      typeof grade.temperature === "number"
    );
  });
  if (!clipsOk) return false;

  return doc.titles.every((item) => {
    if (!item || typeof item !== "object") return false;
    const title = item as Record<string, unknown>;
    return (
      typeof title.id === "string" &&
      typeof title.text === "string" &&
      typeof title.start === "number" &&
      typeof title.duration === "number" &&
      typeof title.size === "number" &&
      typeof title.color === "string" &&
      typeof title.x === "number" &&
      typeof title.y === "number" &&
      (title.align === undefined || isTitleAlign(title.align)) &&
      (title.animation === undefined || isTitleAnimation(title.animation))
    );
  });
}
