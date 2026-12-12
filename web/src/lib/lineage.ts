import type {
  EngineImageLayer,
  EngineRectLayer,
  EngineRenderRequest,
  EngineTextLayer,
  Project,
} from "./api";
import type { Concept } from "./mockConcept";

export type FilterName = "neon" | "noir" | "warm" | "posterize";

export const FILTERS: readonly FilterName[] = ["neon", "noir", "warm", "posterize"];

/** A render request with every base64 payload replaced by a marker. */
export interface SanitizedImageLayer extends Omit<EngineImageLayer, "image"> {
  image: string;
}

export type SansPayloadsRequest = Omit<EngineRenderRequest, "layers"> & {
  layers: Array<EngineRectLayer | SanitizedImageLayer | EngineTextLayer>;
};

export interface Version {
  index: number;
  title: string;
  filter: FilterName;
  accent: string;
  /** The stored poster asset; studio saves use it as their parent. */
  assetId: number | null;
  pngDataUrl: string;
  request: SansPayloadsRequest;
  createdAt: string;
}

export type StudioName = "Design" | "Colour & Motion" | "Automation";

/** A studio output stored under the poster version it was made from. */
export interface StudioChild {
  assetId: number;
  filename: string;
  studio: StudioName;
  origin: "artist" | "ai" | "engine";
  parentAssetId: number;
}

export interface ReferenceRef {
  assetId: number | null;
  origin: "ai" | "upload";
  filename: string;
}

export interface MotionRef {
  assetId: number | null;
  filename: string;
  fromVersion: number;
  frames: number;
  fps: number;
  origin: "engine";
}

export interface SoundtrackRef {
  assetId: number;
  filename: string;
  prompt: string;
  origin: "ai";
}

export interface VersionLineage extends Omit<Version, "pngDataUrl"> {
  children: StudioChild[];
}

export interface Lineage {
  app: string;
  exportedAt: string;
  brief: string;
  project: Pick<Project, "id" | "title" | "type">;
  concept: Concept;
  reference: ReferenceRef;
  versions: VersionLineage[];
  motion: MotionRef | null;
  soundtrack: SoundtrackRef | null;
  /** Readable order of the file: brief → concept → reference → versions → motion + soundtrack. */
  chain: string[];
}

/** Replace base64 image payloads so the lineage file stays readable. */
export function withoutPayloads(request: EngineRenderRequest): SansPayloadsRequest {
  return {
    ...request,
    layers: request.layers.map((layer) =>
      layer.type === "image"
        ? { ...layer, image: `<omitted: ${layer.image.length} base64 chars>` }
        : layer,
    ) as SansPayloadsRequest["layers"],
  };
}

export function buildLineage(input: {
  brief: string;
  project: Project;
  concept: Concept;
  reference: ReferenceRef;
  versions: Version[];
  children?: StudioChild[];
  motion?: MotionRef | null;
  soundtrack?: SoundtrackRef | null;
}): Lineage {
  const children = input.children ?? [];
  // Copy only the reference fields: the UI state also carries the GIF data URL
  // and the audio blob URL, which must not end up in the exported file.
  const motion: MotionRef | null = input.motion
    ? {
        assetId: input.motion.assetId,
        filename: input.motion.filename,
        fromVersion: input.motion.fromVersion,
        frames: input.motion.frames,
        fps: input.motion.fps,
        origin: input.motion.origin,
      }
    : null;
  const soundtrack: SoundtrackRef | null = input.soundtrack
    ? {
        assetId: input.soundtrack.assetId,
        filename: input.soundtrack.filename,
        prompt: input.soundtrack.prompt,
        origin: input.soundtrack.origin,
      }
    : null;
  return {
    app: "Motive",
    exportedAt: new Date().toISOString(),
    brief: input.brief,
    project: {
      id: input.project.id,
      title: input.project.title,
      type: input.project.type,
    },
    concept: input.concept,
    reference: input.reference,
    versions: input.versions.map((version) => ({
      index: version.index,
      title: version.title,
      filter: version.filter,
      accent: version.accent,
      assetId: version.assetId,
      request: version.request,
      createdAt: version.createdAt,
      children: children.filter(
        (child) =>
          version.assetId !== null && child.parentAssetId === version.assetId,
      ),
    })),
    motion,
    soundtrack,
    chain: [
      "brief",
      "concept",
      `reference:${input.reference.assetId ?? "none"}`,
      ...input.versions.flatMap((version) => [
        `version:${version.index}`,
        ...children
          .filter(
            (child) =>
              version.assetId !== null &&
              child.parentAssetId === version.assetId,
          )
          .map((child) => `${child.studio}:${child.filename} ← version:${version.index}`),
      ]),
      ...(motion ? [`motion:${motion.filename} ← version:${motion.fromVersion}`] : []),
      ...(soundtrack ? [`soundtrack:${soundtrack.filename} ← concept`] : []),
    ],
  };
}

function triggerDownload(href: string, filename: string): void {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  triggerDownload(dataUrl, filename);
}

export function downloadJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  try {
    triggerDownload(url, filename);
  } finally {
    // Give the click a tick before the URL is released.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
