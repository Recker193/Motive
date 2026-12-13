import { AiKeyStatus } from "./suite/AiKeyStatus";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ApiError,
  ENGINE_BASE_URL,
  createProject,
  engineAnimate,
  enginePalette,
  engineRender,
  fetchAssetBlob,
  generateConcept,
  generateImage,
  generateMusic,
  currentUser,
  getAuthToken,
  login,
  probeServices,
  setAuthToken,
  uploadAsset,
  type EngineAnimateRequest,
  type EngineRenderRequest,
  type Project,
} from "./lib/api";
import { conceptFromBrief, conceptToPrompt, type Concept } from "./lib/mockConcept";
import { POSTER_STYLES } from "./lib/colour";
import {
  LAYOUT_PRESETS,
  TYPOGRAPHY_PRESETS,
  applyLayout,
  applyTypography,
} from "./lib/typography";
import { blobToPngDataUrl, dataUrlToBase64, fileToPngDataUrl } from "./lib/raster";
import {
  FILTERS,
  buildLineage,
  downloadDataUrl,
  downloadJson,
  withoutPayloads,
  type FilterName,
  type Version,
} from "./lib/lineage";
import {
  Badge,
  Button,
  CHROME,
  ErrorBanner,
  Panel,
  Spinner,
  Stepper,
  TextField,
  type StepInfo,
} from "./components/suite-ui";
import { PageFooter, Wordmark } from "./components/Brand";
import Studios from "./studios/Studios";
import SceneStudio from "./studios/scene/SceneStudio";
import VideoStudio from "./studios/video/VideoStudio";
import MusicStudio from "./studios/music/MusicStudio";
import PublishStudio from "./publish/PublishStudio";
import Integrations from "./suite/Integrations";
import { EditorialFade, LayeredParallaxScene, ScrollProgressBar } from "./components/suite-visual";
import { AssetShelf } from "./suite/AssetShelf";
import { Variants, type Hero } from "./suite/Variants";
import type { AppId, NewAsset, SuiteAsset } from "./suite/types";

const APPS: { id: AppId; label: string; hint: string; glyph: string }[] = [
  { id: "vector", label: "2D", hint: "Vector & layout", glyph: "✎" },
  { id: "scene", label: "3D", hint: "Scene & render", glyph: "◆" },
  { id: "video", label: "Video", hint: "Edit & colour", glyph: "▶" },
  { id: "music", label: "Music", hint: "Beat & synth", glyph: "♫" },
  { id: "promo", label: "Promo", hint: "Posts from prompts", glyph: "✦" },
  { id: "publish", label: "Publish", hint: "Link socials · post", glyph: "➤" },
  { id: "settings", label: "Settings", hint: "AI key · agents", glyph: "⚙" },
];

const STEPS: readonly StepInfo[] = [
  { id: 1, label: "Idea" },
  { id: 2, label: "Concept" },
  { id: 3, label: "References" },
  { id: 4, label: "Artwork" },
  { id: 5, label: "Refine & export" },
];

const DEFAULT_BRIEF = "launch poster for a neon night market in Bucharest";

interface Reference {
  key: string;
  assetId: number;
  origin: "ai" | "upload";
  filename: string;
  pngDataUrl: string;
  /** True when a real provider drew it; false/absent is the labelled mock. */
  aiGenerated?: boolean;
}

interface Motion {
  gifDataUrl: string;
  assetId: number | null;
  filename: string;
  fromVersion: number;
  frames: number;
  fps: number;
  origin: "engine";
}

interface Soundtrack {
  assetId: number;
  filename: string;
  prompt: string;
  origin: "ai";
  url: string;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return `${error.message} (${error.code})`;
  }
  return error instanceof Error ? error.message : "Unexpected error.";
}

/** Bebas Neue advances roughly 0.45em per glyph; keep the title inside x=80..1000. */
function fitTitleSize(title: string): number {
  const length = Math.max(1, title.trim().length);
  return Math.max(40, Math.min(120, Math.floor(920 / (0.45 * length))));
}

/** WCAG relative luminance, so the accent is legible rather than just pretty. */
function relativeLuminance(colour: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(colour)) return 0;
  const [r, g, b] = [1, 3, 5].map((index) => {
    const channel = parseInt(colour.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** The palette colour that reads best on the poster background. */
function highestContrast(colours: string[], background: string): string {
  return colours.reduce(
    (best, colour) =>
      contrastRatio(colour, background) > contrastRatio(best, background) ? colour : best,
    colours[0] ?? "#E07A1F",
  );
}

const POSTER_BACKGROUND = "#0B0D1A";

interface PosterDesign {
  lookId: string;
  typeId: string;
  layoutId: string;
}

function slug(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "motive-poster"
  );
}

function half(value: number): number {
  return Math.max(0, Math.round(value / 2));
}

/** The animate stage renders at most 720px, so the still is halved first. */
function halveRequest(request: EngineRenderRequest): EngineRenderRequest {
  return {
    ...request,
    width: half(request.width),
    height: half(request.height),
    layers: request.layers.map((layer) => {
      if (layer.type === "image") {
        return {
          ...layer,
          x: half(layer.x),
          y: half(layer.y),
          w: half(layer.w),
          h: half(layer.h),
        };
      }
      if (layer.type === "shape") {
        return {
          ...layer,
          x: half(layer.x),
          y: half(layer.y),
          w: half(layer.w),
          h: half(layer.h),
        };
      }
      return {
        ...layer,
        x: half(layer.x),
        y: half(layer.y),
        size: Math.max(8, half(layer.size)),
      };
    }),
  };
}

function PosterPresetControls({
  lookId,
  setLookId,
  typeId,
  setTypeId,
  layoutId,
  setLayoutId,
}: {
  lookId: string;
  setLookId: (value: string) => void;
  typeId: string;
  setTypeId: (value: string) => void;
  layoutId: string;
  setLayoutId: (value: string) => void;
}) {
  const look = POSTER_STYLES.find((item) => item.id === lookId);
  return (
    <fieldset className="rounded-lg border border-motive-wood p-3">
      <legend className="px-1 text-sm font-semibold text-motive-tangerine">
        Poster design
      </legend>
      <div className="mt-1 grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-semibold text-motive-tangerine">
          Look
          <select
            value={lookId}
            onChange={(event) => setLookId(event.target.value)}
            className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
          >
            <option value="original">Reference palette</option>
            {POSTER_STYLES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-motive-tangerine">
          Typography
          <select
            value={typeId}
            onChange={(event) => setTypeId(event.target.value)}
            className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
          >
            <option value="classic">Classic fit</option>
            {TYPOGRAPHY_PRESETS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-motive-tangerine">
          Layout
          <select
            value={layoutId}
            onChange={(event) => setLayoutId(event.target.value)}
            className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
          >
            <option value="original">Original composition</option>
            {LAYOUT_PRESETS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className={`mt-2 text-xs ${CHROME.muted}`}>
        {look
          ? `${look.name}: ${look.note}. The look sets its own accent and photo treatment.`
          : "Uses the accent sampled from the reference and your chosen filter."}
      </p>
    </fieldset>
  );
}

/**
 * The creative suite (2D, 3D, Video, Promo, Publish, Settings). `embedded` drops the page
 * chrome (wordmark, banner, footer) when it is mounted inside the main app shell.
 */
export default function SuiteApp({
  embedded = false,
  initialMode = "vector",
}: {
  embedded?: boolean;
  initialMode?: AppId;
}) {
  /* ---------------------------------------------------------- session */
  const [signedIn, setSignedIn] = useState(false);
  // One sign-in for the whole app: if this tab already has a session, validate it instead of asking again.
  const [restoring, setRestoring] = useState(() => Boolean(getAuthToken()));
  useEffect(() => {
    if (!getAuthToken()) return;
    let live = true;
    currentUser()
      .then(() => live && setSignedIn(true))
      .catch(() => setAuthToken(null))
      .finally(() => live && setRestoring(false));
    return () => {
      live = false;
    };
  }, []);
  // The seeded demo account exists only on a local stack (scripts/dev), never on a public deployment.
  const [username, setUsername] = useState(import.meta.env.DEV ? "demo" : "");
  const [password, setPassword] = useState(import.meta.env.DEV ? "demo1234" : "");
  const [signingIn, setSigningIn] = useState(false);

  /* ------------------------------------------------------------- flow */
  const [step, setStep] = useState(1);
  const [brief, setBrief] = useState(DEFAULT_BRIEF);
  const [project, setProject] = useState<Project | null>(null);
  const [concept, setConcept] = useState<Concept | null>(null);
  const [conceptBusy, setConceptBusy] = useState(false);
  const [conceptBy, setConceptBy] = useState<string | null>(null);
  const [mode, setMode] = useState<AppId>(initialMode);
  // A document handed to the 2D app (e.g. a poster variant). `openedKey` remounts 2D with it.
  const [openedDoc, setOpenedDoc] = useState<EngineRenderRequest | null>(null);
  const [openedKey, setOpenedKey] = useState(0);
  // A post prepared in another app (a Promo variant), handed to Publish.
  const [publishDraft, setPublishDraft] = useState<{ nonce: number; assetId: string; caption: string } | null>(null);
  // Apps stay mounted once opened (just hidden), so edits survive switching tabs.
  const [visited, setVisited] = useState<ReadonlySet<AppId>>(new Set<AppId>([initialMode]));
  function go(id: AppId) {
    setVisited((v) => (v.has(id) ? v : new Set(v).add(id)));
    setMode(id);
  }

  useEffect(() => {
    if (!signedIn) return;
    function onKeyDown(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < APPS.length) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        go(APPS[idx].id);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [signedIn]);
  const [shelf, setShelf] = useState<SuiteAsset[]>([]);
  const publish = (asset: NewAsset): SuiteAsset => {
    const stored = { ...asset, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    setShelf((current) => [...current, stored]);
    return stored;
  };
  const [references, setReferences] = useState<Reference[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [generatingRef, setGeneratingRef] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [palette, setPalette] = useState<string[] | null>(null);
  const [paletteBusy, setPaletteBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [filter, setFilter] = useState<FilterName>("neon");
  const [accent, setAccent] = useState("#E07A1F");
  const [lookId, setLookId] = useState("original");
  const [typeId, setTypeId] = useState("classic");
  const [layoutId, setLayoutId] = useState("original");
  const [versions, setVersions] = useState<Version[]>([]);
  const [currentVersion, setCurrentVersion] = useState(0);
  const [rendering, setRendering] = useState(false);
  const [motion, setMotion] = useState<Motion | null>(null);
  const [animating, setAnimating] = useState(false);
  const [soundtrack, setSoundtrack] = useState<Soundtrack | null>(null);
  const [soundtrackBusy, setSoundtrackBusy] = useState(false);

  /* ------------------------------------------------------------ chrome */
  const [error, setError] = useState<string | null>(null);
  const [probe, setProbe] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const selectedReference = references.find((item) => item.key === selectedKey) ?? null;
  const seedVersion = versions[currentVersion];
  // The studios open on the full current poster (with its image), not the sanitized lineage copy.
  const studioSeed =
    seedVersion && selectedReference
      ? buildRequest(selectedReference, seedVersion.title, seedVersion.filter, seedVersion.accent, {
          lookId: seedVersion.lookId ?? "original",
          typeId: seedVersion.typeId ?? "classic",
          layoutId: seedVersion.layoutId ?? "original",
        })
      : null;
  const activeVersion = versions[currentVersion] ?? null;
  // Changes when a new poster is made or picked, so 2D re-seeds from it (and only then).
  const posterKey = `${versions.length}:${currentVersion}:${selectedKey ?? ""}`;
  const heroes: Hero[] = [
    ...(selectedReference
      ? [{ id: "reference", name: "Current reference", url: selectedReference.pngDataUrl }]
      : []),
    ...shelf
      .filter((a) => a.kind === "image")
      .map((a) => ({ id: a.id, name: a.name, url: a.url, assetId: a.id })),
  ];
  const furthest = versions.length > 0 ? 5 : selectedReference ? 4 : concept ? 3 : project ? 2 : 1;

  function fail(cause: unknown) {
    setError(errorMessage(cause));
  }

  async function checkServices() {
    setChecking(true);
    try {
      const result = await probeServices();
      setProbe(
        `backend 8000: ${result.api ? "reachable" : "down"} · engine 8787: ${
          result.engine ? "reachable" : "down"
        }${result.engine ? "" : ` — check ${ENGINE_BASE_URL}/health`}`,
      );
    } finally {
      setChecking(false);
    }
  }

  /* ---------------------------------------------------------- actions */
  async function handleLogin() {
    setSigningIn(true);
    setError(null);
    try {
      await login(username, password);
      setSignedIn(true);
    } catch (cause) {
      fail(cause);
    } finally {
      setSigningIn(false);
    }
  }

  async function handleCreateProject() {
    setError(null);
    setConceptBusy(true);
    try {
      const created = await createProject({
        title: brief.trim().slice(0, 60) || "Untitled poster",
        description: brief.trim(),
        type: "image",
      });
      setProject(created);
      try {
        const ai = await generateConcept(brief);
        const [a = "", b = "", c = ""] = ai.moodWords;
        setConcept({
          ...conceptFromBrief(brief),
          title: ai.title,
          moodWords: [a, b, c],
          composition: ai.composition,
          colorDirection: ai.colorDirection,
        });
        setConceptBy(`AI · ${ai.model}`);
      } catch {
        // No key, offline or declined: the labelled offline concept keeps the demo moving.
        setConcept(conceptFromBrief(brief));
        setConceptBy("offline concept");
      }
      setStep(2);
    } catch (cause) {
      fail(cause);
    } finally {
      setConceptBusy(false);
    }
  }

  function updateConcept(patch: Partial<Concept>) {
    setConcept((current) => (current ? { ...current, ...patch } : current));
  }

  function updateMood(index: 0 | 1 | 2, value: string) {
    setConcept((current) => {
      if (!current) return current;
      const moodWords = [...current.moodWords] as [string, string, string];
      moodWords[index] = value;
      return { ...current, moodWords };
    });
  }

  async function handleGenerateReference() {
    if (!project || !concept) return;
    setError(null);
    setGeneratingRef(true);
    try {
      const asset = await generateImage(project.id, conceptToPrompt(concept));
      const png = await blobToPngDataUrl(await fetchAssetBlob(asset.id), asset.filename);
      const reference: Reference = {
        key: `asset-${asset.id}`,
        assetId: asset.id,
        origin: "ai",
        filename: asset.filename,
        pngDataUrl: png,
        aiGenerated: asset.ai_generated === true,
      };
      setReferences((current) => [...current, reference]);
      setSelectedKey(reference.key);
      setPalette(null);
    } catch (cause) {
      fail(cause);
    } finally {
      setGeneratingRef(false);
    }
  }

  async function handleUpload(file: File) {
    if (!project) return;
    setError(null);
    setUploading(true);
    try {
      const png = await fileToPngDataUrl(file);
      const asset = await uploadAsset(project.id, file);
      const reference: Reference = {
        key: `asset-${asset.id}`,
        assetId: asset.id,
        origin: "upload",
        filename: asset.filename,
        pngDataUrl: png,
      };
      setReferences((current) => [...current, reference]);
      setSelectedKey(reference.key);
      setPalette(null);
    } catch (cause) {
      fail(cause);
    } finally {
      setUploading(false);
    }
  }

  async function handleMakeArtwork() {
    if (!concept || !selectedReference) return;
    setError(null);
    setPaletteBusy(true);
    try {
      const colors = await enginePalette(dataUrlToBase64(selectedReference.pngDataUrl), 5);
      const nextAccent = highestContrast(colors, POSTER_BACKGROUND);
      setPalette(colors);
      setAccent(nextAccent);
      setTitle(concept.title);
      setStep(4);
      await renderArtwork(concept.title, "neon", nextAccent);
    } catch (cause) {
      fail(cause);
    } finally {
      setPaletteBusy(false);
    }
  }

  function buildRequest(
    reference: Reference,
    posterTitle: string,
    posterFilter: FilterName,
    posterAccent: string,
    design?: PosterDesign,
  ): EngineRenderRequest {
    const look = POSTER_STYLES.find(
      (item) => item.id === (design?.lookId ?? lookId),
    );
    const background = look?.background ?? POSTER_BACKGROUND;
    const size = fitTitleSize(posterTitle);
    const base: EngineRenderRequest = {
      width: 1080,
      height: 1350,
      background,
      layers: [
        {
          type: "image",
          image: dataUrlToBase64(reference.pngDataUrl),
          x: 0,
          y: 0,
          w: 1080,
          h: 760,
          fit: "cover",
          filter: look?.filter ?? posterFilter,
        },
        // Fade the photo into the background instead of ending on a hard edge.
        {
          type: "shape",
          shape: "rect",
          x: 0,
          y: 460,
          w: 1080,
          h: 300,
          color: background,
          opacity: 0,
          to_opacity: 1,
        },
        {
          type: "text",
          text: posterTitle,
          x: 80,
          y: 800,
          size,
          color: look?.ink ?? "#F3E6D3",
        },
        {
          type: "shape",
          shape: "rect",
          x: 80,
          y: 800 + size + 28,
          w: 320,
          h: 14,
          color: look?.accent ?? posterAccent,
        },
      ],
    };

    const typePreset = TYPOGRAPHY_PRESETS.find(
      (item) => item.id === (design?.typeId ?? typeId),
    );
    const withType = typePreset ? applyTypography(base, typePreset) : base;
    const layout = LAYOUT_PRESETS.find(
      (item) => item.id === (design?.layoutId ?? layoutId),
    );
    return layout ? applyLayout(withType, layout) : withType;
  }

  async function renderArtwork(
    posterTitle: string,
    posterFilter: FilterName,
    posterAccent: string,
  ) {
    if (!selectedReference) return;
    setError(null);
    setRendering(true);
    try {
      const design = { lookId, typeId, layoutId };
      const request = buildRequest(selectedReference, posterTitle, posterFilter, posterAccent, design);
      const response = await engineRender(request);
      const version: Version = {
        index: versions.length + 1,
        title: posterTitle,
        filter: posterFilter,
        accent: posterAccent,
        ...design,
        pngDataUrl: `data:image/png;base64,${response.image}`,
        request: withoutPayloads(request),
        createdAt: new Date().toISOString(),
      };
      setVersions((current) => [...current, version]);
      setCurrentVersion(versions.length);
      setStep(5);
    } catch (cause) {
      fail(cause);
    } finally {
      setRendering(false);
    }
  }

  function restoreVersion(index: number) {
    const version = versions[index];
    if (!version) return;
    setCurrentVersion(index);
    setTitle(version.title);
    setFilter(version.filter);
    setAccent(version.accent);
    if (version.lookId) setLookId(version.lookId);
    if (version.typeId) setTypeId(version.typeId);
    if (version.layoutId) setLayoutId(version.layoutId);
  }

  /** The still that produced the current version, at half size, with motion. */
  function animationRequest(version: Version, reference: Reference): EngineAnimateRequest {
    const still = halveRequest(
      buildRequest(reference, version.title, version.filter, version.accent, {
        lookId: version.lookId ?? "original",
        typeId: version.typeId ?? "classic",
        layoutId: version.layoutId ?? "original",
      }),
    );
    const last = still.layers.length - 1;
    const layers = still.layers.map((layer, index) => {
      if (layer.type === "image") {
        return { ...layer, animate: { scale: 1.15 } };
      }
      if (layer.type === "text") {
        return { ...layer, animate: { dx: -600, start: 0.15, end: 0.6 } };
      }
      // The accent rule is the last layer; the fade scrim above keeps its own state.
      if (index === last) {
        return { ...layer, animate: { scale: 0.1, opacity: 0, start: 0.55, end: 0.9 } };
      }
      return layer;
    });
    return { render: { ...still, layers }, frames: 24, fps: 12 };
  }

  async function handleAnimate() {
    if (!project || !selectedReference || !activeVersion) return;
    setError(null);
    setAnimating(true);
    try {
      const response = await engineAnimate(
        animationRequest(activeVersion, selectedReference),
      );
      // Upload the GIF so it is a project asset and the lineage can point at it.
      let assetId: number | null = null;
      let filename = "motion.gif";
      try {
        const binary = atob(response.image);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
          bytes[index] = binary.charCodeAt(index);
        }
        const file = new File([bytes], "motion.gif", { type: "image/gif" });
        const asset = await uploadAsset(project.id, file, "engine");
        assetId = asset.id;
        filename = asset.filename;
      } catch (cause) {
        // The preview is still useful even if the upload failed; show the error.
        fail(cause);
      }
      setMotion({
        gifDataUrl: `data:image/gif;base64,${response.image}`,
        assetId,
        filename,
        fromVersion: activeVersion.index,
        frames: response.frames,
        fps: response.fps,
        origin: "engine",
      });
    } catch (cause) {
      fail(cause);
    } finally {
      setAnimating(false);
    }
  }

  async function handleSoundtrack() {
    if (!project || !concept) return;
    setError(null);
    setSoundtrackBusy(true);
    try {
      const prompt = concept.moodWords.join(" ");
      const asset = await generateMusic(project.id, prompt, { duration: 5 });
      const url = URL.createObjectURL(await fetchAssetBlob(asset.id));
      setSoundtrack((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return { assetId: asset.id, filename: asset.filename, prompt, origin: "ai", url };
      });
    } catch (cause) {
      fail(cause);
    } finally {
      setSoundtrackBusy(false);
    }
  }

  function handleExport() {
    if (!activeVersion || !selectedReference || !concept || !project) return;
    const base = slug(activeVersion.title);
    downloadDataUrl(activeVersion.pngDataUrl, `${base}.png`);
    downloadJson(
      buildLineage({
        brief,
        project,
        concept,
        reference: {
          assetId: selectedReference.assetId,
          origin: selectedReference.origin,
          filename: selectedReference.filename,
        },
        versions,
        motion,
        soundtrack,
      }),
      "motive-lineage.json",
    );
  }

  /* ------------------------------------------------------------ views */
  if (!signedIn && restoring) {
    return (
      <div className={embedded ? "" : CHROME.page}>
        <p role="status" className={`px-6 py-14 text-sm ${CHROME.muted}`}>
          Opening your studio…
        </p>
      </div>
    );
  }
  if (!signedIn) {
    return (
      <div className={embedded ? "" : CHROME.page}>
        {embedded ? null : <ScrollProgressBar />}
        <div className={`mx-auto flex max-w-5xl flex-col gap-8 ${embedded ? "py-4" : "px-6 py-14"}`}>
          {embedded ? null : <Wordmark />}
          {embedded ? null : (
            <EditorialFade>
              <LayeredParallaxScene />
            </EditorialFade>
          )}
          <div className="grid gap-8 md:grid-cols-[1.1fr_1fr]">
            <div>
              <h1 className="text-4xl font-black leading-tight text-motive-cream">
                From one sentence to a finished poster.
              </h1>
              <p className={`mt-4 max-w-prose ${CHROME.muted}`}>
                Motive turns a brief into a concept, references, a rendered 1080×1350 poster and an
                exportable lineage file. Five steps, one screen, nothing hidden.
              </p>
              <ol className="mt-6 space-y-2 text-sm">
                {STEPS.map((item) => (
                  <li key={item.id} className="flex items-center gap-3">
                    <span className="grid size-6 place-items-center rounded-full bg-motive-wood/40 text-xs font-bold text-motive-tangerine">
                      {item.id}
                    </span>
                    <span>{item.label}</span>
                  </li>
                ))}
              </ol>
            </div>
            <section className={CHROME.panel}>
              <h2 className="text-lg font-bold text-motive-tangerine">Welcome back</h2>
              <p className={`mt-1 mb-4 text-sm ${CHROME.muted}`}>
                {import.meta.env.DEV
                  ? "Pick up where you left off. The demo studio account is filled in for you, and you only sign in once per tab."
                  : "Sign in with your Motive account. You only sign in once per tab."}{" "}
                <Link to="/signup" className="font-semibold text-accent-ink underline">
                  Create a free account
                </Link>
              </p>
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleLogin();
                }}
              >
                <TextField
                  id="username"
                  label="Username"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                />
                <TextField
                  id="password"
                  label="Password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <Button type="submit" busy={signingIn} busyLabel="Signing in">
                  Sign in
                </Button>
              </form>
              {error ? (
                <ErrorBanner
                  message={error}
                  onCheckServices={() => void checkServices()}
                  checking={checking}
                  probe={probe}
                />
              ) : null}
            </section>
          </div>
          <PageFooter />
        </div>
      </div>
    );
  }

  return (
    <div className={embedded ? "" : CHROME.page}>
      {embedded ? null : <ScrollProgressBar />}
      <div className={embedded ? "" : "mx-auto max-w-7xl px-6 py-8"}>
        <header className="flex flex-wrap items-center justify-between gap-4 pb-4">
          {embedded ? <span /> : <Wordmark compact />}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {conceptBy ? (
              <Badge tone={conceptBy.startsWith("AI") ? "accent" : "mock"}>{conceptBy}</Badge>
            ) : null}
            <Badge tone="mock">demo backend</Badge>
            <span className={CHROME.muted}>{project ? project.title : "no project yet"}</span>
          </div>
        </header>

        {embedded ? null : (
          <LayeredParallaxScene
            height="h-24"
            label={`MOTIVE · ${(APPS.find((a) => a.id === mode)?.label ?? "").toUpperCase()}`}
            chip={APPS.find((a) => a.id === mode)?.hint ?? ""}
          />
        )}

        <nav
          aria-label="Instant suite switcher"
          className="sticky top-3 z-20 mt-5 flex flex-wrap items-center gap-2 rounded-2xl border border-motive-velvet bg-gradient-to-r from-motive-maroon via-motive-bg to-motive-maroon p-2 shadow-xl backdrop-blur"
        >
          {APPS.map((a, idx) => {
            const active = mode === a.id;
            return (
              <button
                key={a.id}
                type="button"
                aria-pressed={active}
                aria-label={`${a.label} (Alt+${idx + 1})`}
                title={`${a.label}: ${a.hint} (Alt+${idx + 1})`}
                onClick={() => go(a.id)}
                className={`group flex min-w-[112px] flex-1 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition ${CHROME.focus} ${
                  active
                    ? "border-motive-tangerine bg-motive-velvet text-motive-cream shadow-md ring-1 ring-motive-tangerine/40"
                    : "border-motive-wood/60 bg-motive-bg/70 text-motive-cream/85 hover:border-motive-tangerine/70 hover:bg-motive-velvet-deep/60"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={`grid size-7 place-items-center rounded-lg text-sm font-bold ${
                      active
                        ? "bg-motive-tangerine text-motive-accent-contrast"
                        : "bg-motive-maroon text-motive-tangerine"
                    }`}
                  >
                    {a.glyph}
                  </span>
                  <span>
                    <span className="block text-sm font-bold leading-tight">{a.label}</span>
                    <span className="block text-[11px] leading-tight text-motive-cream/75">{a.hint}</span>
                  </span>
                </span>
                <kbd
                  className={`hidden rounded border px-1.5 py-0.5 text-[10px] font-semibold 2xl:inline-block ${
                    active
                      ? "border-motive-tangerine/60 bg-motive-velvet-deep text-motive-cream"
                      : "border-motive-wood bg-motive-maroon/60 text-motive-cream/70"
                  }`}
                >
                  Alt+{idx + 1}
                </kbd>
              </button>
            );
          })}
          <AiKeyStatus onOpenSettings={() => go("settings")} />
        </nav>

        <div className="mt-6">
        <main className="min-w-0">
        <div className="space-y-6" hidden={mode === "promo"}>
          {visited.has("vector") ? (
            <div hidden={mode !== "vector"}>
              <Studios
                key={`${openedKey}:${posterKey}`}
                seed={openedDoc ?? studioSeed}
                only={["design", "color", "ship"]}
                publish={publish}
              />
            </div>
          ) : null}
          {visited.has("scene") ? (
            <div hidden={mode !== "scene"}>
              <SceneStudio assets={shelf} publish={publish} />
            </div>
          ) : null}
          {visited.has("video") ? (
            <div hidden={mode !== "video"}>
              <VideoStudio assets={shelf} publish={publish} />
            </div>
          ) : null}
          {visited.has("music") ? (
            <div hidden={mode !== "music"}>
              <MusicStudio assets={shelf} publish={publish} />
            </div>
          ) : null}
          {visited.has("publish") ? (
            <div hidden={mode !== "publish"}>
              <PublishStudio assets={shelf} publish={publish} draft={publishDraft} />
            </div>
          ) : null}
          {visited.has("settings") ? (
            <div hidden={mode !== "settings"}>
              <div className="space-y-6">
                <Studios seed={null} only={["agents"]} />
                <Integrations />
              </div>
            </div>
          ) : null}
          {mode === "vector" || mode === "scene" || mode === "video" || mode === "music" ? (
            <Panel title="Shelf" subtitle="Work shared between the apps, with who made it and what it came from.">
              <AssetShelf assets={shelf} />
            </Panel>
          ) : null}
        </div>
        {mode === "promo" ? (
          <>
        <Panel
          title="Promo"
          subtitle="The promotional layer: turn the project into posts from a reference prompt (AI with your key, or the labelled offline concept)."
        >
          <p className={`text-sm ${CHROME.muted}`}>
            Brief → concept → reference → poster versions → motion and soundtrack, then batch posts below.
          </p>
        </Panel>
        <div className="mt-6">
          <Variants
            defaults={{ title: concept?.title ?? title, subtitle: "" }}
            heroes={heroes}
            publish={publish}
            onOpen={(doc) => {
              setOpenedDoc(doc);
              setOpenedKey((k) => k + 1);
              go("vector");
            }}
            onPost={(asset, caption) => {
              setPublishDraft((d) => ({ nonce: (d?.nonce ?? 0) + 1, assetId: asset.id, caption }));
              go("publish");
            }}
          />
        </div>
        <div className="mt-6">
          <Stepper steps={STEPS} current={step} furthest={furthest} onSelect={setStep} />
        </div>

        {error ? (
          <ErrorBanner
            message={error}
            onCheckServices={() => void checkServices()}
            checking={checking}
            probe={probe}
          />
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          <div className="space-y-6">
            {step === 1 ? (
              <Panel
                title="1 · Idea"
                subtitle="One sentence is enough. It becomes the project record and the seed of the concept."
              >
                <label htmlFor="brief" className="block text-sm font-semibold text-motive-tangerine">
                  Brief
                </label>
                <textarea
                  id="brief"
                  rows={4}
                  value={brief}
                  onChange={(event) => setBrief(event.target.value)}
                  className={`mt-1 w-full rounded-lg border border-motive-wood bg-motive-bg px-3 py-2 text-sm text-motive-cream ${CHROME.focus}`}
                />
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Button
                    onClick={() => void handleCreateProject()}
                    busy={conceptBusy}
                    busyLabel="Creating project"
                    disabled={brief.trim().length === 0}
                  >
                    Create project & concept
                  </Button>
                  {project ? (
                    <span className="text-sm text-motive-cream/80">
                      Project #{project.id} created
                    </span>
                  ) : null}
                </div>
              </Panel>
            ) : null}

            {step === 2 && concept ? (
              <Panel
                title="2 · Concept"
                subtitle="Every field is editable. This text is the prompt for the reference generator."
                aside={<Badge tone="mock">AI concept (mock)</Badge>}
              >
                <div className="space-y-4">
                  <TextField
                    id="concept-title"
                    label="Title"
                    value={concept.title}
                    onChange={(event) => updateConcept({ title: event.target.value })}
                  />
                  <fieldset>
                    <legend className="text-sm font-semibold text-motive-tangerine">Mood words</legend>
                    <div className="mt-1 grid gap-2 sm:grid-cols-3">
                      {([0, 1, 2] as const).map((index) => (
                        <TextField
                          key={index}
                          id={`mood-${index}`}
                          label={`Mood ${index + 1}`}
                          value={concept.moodWords[index]}
                          onChange={(event) => updateMood(index, event.target.value)}
                        />
                      ))}
                    </div>
                  </fieldset>
                  <div>
                    <label
                      htmlFor="concept-composition"
                      className="block text-sm font-semibold text-motive-tangerine"
                    >
                      Composition
                    </label>
                    <textarea
                      id="concept-composition"
                      rows={2}
                      value={concept.composition}
                      onChange={(event) => updateConcept({ composition: event.target.value })}
                      className={`mt-1 w-full rounded-lg border border-motive-wood bg-motive-bg px-3 py-2 text-sm ${CHROME.focus}`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="concept-colour"
                      className="block text-sm font-semibold text-motive-tangerine"
                    >
                      Colour direction
                    </label>
                    <textarea
                      id="concept-colour"
                      rows={2}
                      value={concept.colorDirection}
                      onChange={(event) => updateConcept({ colorDirection: event.target.value })}
                      className={`mt-1 w-full rounded-lg border border-motive-wood bg-motive-bg px-3 py-2 text-sm ${CHROME.focus}`}
                    />
                  </div>
                  <p className={`text-xs ${CHROME.muted}`}>
                    Prompt sent to the generator: {conceptToPrompt(concept)}
                  </p>
                  <Button onClick={() => setStep(3)}>Continue to references</Button>
                </div>
              </Panel>
            ) : null}

            {step === 3 ? (
              <Panel
                title="3 · References"
                subtitle="Generate from the concept, or upload a PNG/JPEG. Pick the one the artwork is built from."
                aside={<Badge tone="mock">AI-generated / mock / uploaded</Badge>}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    onClick={() => void handleGenerateReference()}
                    busy={generatingRef}
                    busyLabel="Generating"
                    disabled={!concept}
                  >
                    Generate reference
                  </Button>
                  <label
                    className={`cursor-pointer rounded-lg bg-motive-wood px-4 py-2 text-sm font-semibold text-motive-cream ${CHROME.focus}`}
                  >
                    {uploading ? <Spinner label="Uploading" /> : null}
                    <span className="ml-2">Upload PNG / JPEG</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      className="sr-only"
                      disabled={uploading}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file) void handleUpload(file);
                      }}
                    />
                  </label>
                </div>

                {references.length === 0 ? (
                  <p className={`mt-4 text-sm ${CHROME.muted}`}>
                    No references yet — nothing downstream can be built without one.
                  </p>
                ) : (
                  <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {references.map((reference) => {
                      const selected = reference.key === selectedKey;
                      return (
                        <li key={reference.key}>
                          <label
                            className={`block cursor-pointer rounded-lg border p-2 transition ${
                              selected
                                ? "border-motive-tangerine ring-2 ring-motive-tangerine/40"
                                : "border-motive-wood"
                            }`}
                          >
                            <input
                              type="radio"
                              name="reference"
                              value={reference.key}
                              checked={selected}
                              onChange={() => {
                                setSelectedKey(reference.key);
                                setPalette(null);
                              }}
                              className="sr-only"
                            />
                            <img
                              src={reference.pngDataUrl}
                              alt={`${reference.origin === "ai" ? (reference.aiGenerated ? "AI-generated" : "AI mock") : "Uploaded"} reference ${reference.filename}`}
                              className="aspect-square w-full rounded object-cover"
                            />
                            <span className="mt-2 flex flex-wrap items-center gap-1 text-xs">
                              <Badge tone={reference.origin === "ai" ? (reference.aiGenerated ? "accent" : "mock") : "neutral"}>
                                {reference.origin === "ai"
                                  ? reference.aiGenerated
                                    ? "AI-generated"
                                    : "AI mock"
                                  : "uploaded"}
                              </Badge>
                              <span className={CHROME.muted}>from: concept</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="mt-5">
                  <PosterPresetControls
                    lookId={lookId}
                    setLookId={setLookId}
                    typeId={typeId}
                    setTypeId={setTypeId}
                    layoutId={layoutId}
                    setLayoutId={setLayoutId}
                  />
                </div>

                <div className="mt-5 flex flex-wrap gap-3">
                  <Button
                    onClick={() => void handleMakeArtwork()}
                    busy={paletteBusy}
                    busyLabel="Building artwork"
                    disabled={!selectedReference}
                  >
                    Render artwork
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => void handleGenerateReference()}
                    busy={generatingRef}
                  >
                    Generate another
                  </Button>
                </div>
                {paletteBusy ? (
                  <p className={`mt-3 text-xs ${CHROME.muted}`}>
                    Extracting the palette from the selected reference…
                  </p>
                ) : null}
              </Panel>
            ) : null}

            {step === 4 ? (
              <Panel
                title="4 · Artwork"
                subtitle="1080×1350: reference image, your look and type scale, concept title as a text layer."
                aside={palette ? <Badge tone="accent">palette</Badge> : null}
              >
                {palette ? (
                  <div className="mb-4 flex flex-wrap gap-2">
                    {palette.map((colour, index) => (
                      <span
                        key={`${colour}-${index}`}
                        className="flex items-center gap-2 rounded-md border border-motive-wood px-2 py-1 text-xs"
                      >
                        <span
                          aria-hidden="true"
                          className="inline-block size-4 rounded-sm"
                          style={{ backgroundColor: colour }}
                        />
                        <span>
                          {index === 1 ? "accent · " : ""}
                          {colour}
                        </span>
                      </span>
                    ))}
                  </div>
                ) : null}
                {rendering ? (
                  <p className="flex items-center gap-2 text-sm">
                    <Spinner label="Rendering" /> Rendering on the Rust engine…
                  </p>
                ) : (
                  <p className={`text-sm ${CHROME.muted}`}>
                    The artwork uses “{title || concept?.title}” with{" "}
                    {POSTER_STYLES.find((item) => item.id === lookId)?.name ?? "the reference palette"}.
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  <Button
                    onClick={() => {
                      setStep(5);
                      if (!activeVersion) {
                        void renderArtwork(title || concept?.title || "", filter, accent);
                      }
                    }}
                    busy={rendering}
                    busyLabel="Rendering"
                  >
                    Continue to refine
                  </Button>
                </div>
              </Panel>
            ) : null}

            {step === 5 && concept && selectedReference && project ? (
              <>
                <Panel
                  title="5 · Refine & export"
                  subtitle="Edit the title, change the filter or pick another palette colour, then re-render. Every render is a version."
                >
                  <div className="space-y-4">
                    <TextField
                      id="export-title"
                      label="Poster title"
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                    />
                    <PosterPresetControls
                      lookId={lookId}
                      setLookId={setLookId}
                      typeId={typeId}
                      setTypeId={setTypeId}
                      layoutId={layoutId}
                      setLayoutId={setLayoutId}
                    />
                    <fieldset>
                      <legend className="text-sm font-semibold text-motive-tangerine">Filter</legend>
                      <div className="mt-2 flex flex-wrap gap-3">
                        {FILTERS.map((name) => (
                          <label key={name} className="flex items-center gap-2 text-sm">
                            <input
                              type="radio"
                              name="filter"
                              value={name}
                              checked={filter === name}
                              onChange={() => setFilter(name)}
                              className="size-4 accent-motive-tangerine"
                            />
                            <span className="capitalize">{name}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <fieldset>
                      <legend className="text-sm font-semibold text-motive-tangerine">Accent</legend>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {(palette ?? [accent]).map((colour, index) => (
                          <button
                            key={`${colour}-${index}`}
                            type="button"
                            onClick={() => setAccent(colour)}
                            aria-pressed={accent === colour}
                            aria-label={`Use accent ${colour}`}
                            className={`size-8 rounded-full border-2 ${CHROME.focus} ${
                              accent === colour ? "border-[#F3E6D3]" : "border-transparent"
                            }`}
                            style={{ backgroundColor: colour }}
                          />
                        ))}
                        <span className={`text-xs ${CHROME.muted}`}>{accent}</span>
                      </div>
                    </fieldset>
                    <div className="flex flex-wrap gap-3">
                      <Button
                        onClick={() => void renderArtwork(title, filter, accent)}
                        busy={rendering}
                        busyLabel="Re-rendering"
                      >
                        Re-render
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => restoreVersion(currentVersion - 1)}
                        disabled={currentVersion === 0 || rendering}
                      >
                        Undo version
                      </Button>
                      <Button variant="secondary" onClick={handleExport} disabled={!activeVersion}>
                        Export PNG + lineage
                      </Button>
                    </div>
                  </div>
                </Panel>

                <Panel title="Versions" subtitle="Newest last. Undo steps back through the list.">
                  {versions.length === 0 ? (
                    <p className={`text-sm ${CHROME.muted}`}>No renders yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {versions.map((version, index) => (
                        <li key={version.index}>
                          <button
                            type="button"
                            onClick={() => restoreVersion(index)}
                            aria-current={index === currentVersion ? "true" : undefined}
                            className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm ${CHROME.focus} ${
                              index === currentVersion
                                ? "border-motive-tangerine bg-motive-tangerine/10"
                                : "border-motive-wood hover:bg-motive-wood/20"
                            }`}
                          >
                            <span className="font-semibold">
                              v{version.index} · {version.title}
                            </span>
                            <span className={CHROME.muted}>
                              {version.filter} · {version.accent}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>

                <Panel
                  title="Motion"
                  subtitle="Animates the current version at half size (540×675), then stores the GIF with the project."
                  aside={motion ? <Badge tone="accent">motion ← v{motion.fromVersion}</Badge> : null}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      onClick={() => void handleAnimate()}
                      busy={animating}
                      busyLabel="Animating"
                      disabled={!activeVersion}
                    >
                      Animate poster
                    </Button>
                    {motion ? (
                      <span className={`text-xs ${CHROME.muted}`}>
                        origin: engine · {motion.frames} frames @ {motion.fps} fps ·{" "}
                        {motion.assetId === null
                          ? `${motion.filename} (not uploaded)`
                          : `${motion.filename} · asset #${motion.assetId}`}
                      </span>
                    ) : (
                      <span className={`text-xs ${CHROME.muted}`}>
                        Fade in the title, settle the accent rule, push into the photo.
                      </span>
                    )}
                  </div>
                  {motion ? (
                    <div className="mt-4 max-w-sm overflow-hidden rounded-lg border border-motive-wood bg-[#0B0D1A]">
                      <img
                        src={motion.gifDataUrl}
                        alt={`Animated poster from version ${motion.fromVersion}`}
                        className="block h-auto w-full"
                      />
                    </div>
                  ) : null}
                </Panel>

                <Panel
                  title="Soundtrack"
                  subtitle="A five-second cue generated from the concept's mood words by the mock music provider."
                  aside={soundtrack ? <Badge tone="mock">soundtrack ← concept</Badge> : null}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      onClick={() => void handleSoundtrack()}
                      busy={soundtrackBusy}
                      busyLabel="Generating soundtrack"
                      disabled={!concept}
                    >
                      Add soundtrack
                    </Button>
                    {soundtrack ? (
                      <span className={`text-xs ${CHROME.muted}`}>
                        origin: ai (mock) · {soundtrack.filename} · asset #{soundtrack.assetId}
                      </span>
                    ) : (
                      <span className={`text-xs ${CHROME.muted}`}>
                        Prompt: {concept?.moodWords.join(" ")}
                      </span>
                    )}
                  </div>
                  {soundtrack ? (
                    <audio controls src={soundtrack.url} className="mt-4 w-full">
                      Your browser cannot play this audio file.
                    </audio>
                  ) : null}
                </Panel>

                <Panel
                  title="Lineage"
                  subtitle="Written next to the PNG as motive-lineage.json: brief → concept → reference → versions → motion + soundtrack."
                >
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-motive-bg p-3 text-xs">
                    {JSON.stringify(
                      buildLineage({
                        brief,
                        project,
                        concept,
                        reference: {
                          assetId: selectedReference.assetId,
                          origin: selectedReference.origin,
                          filename: selectedReference.filename,
                        },
                        versions,
                        motion,
                        soundtrack,
                      }),
                      null,
                      2,
                    )}
                  </pre>
                </Panel>
              </>
            ) : null}
          </div>

          <aside className="lg:sticky lg:top-6 lg:self-start">
            <section className={CHROME.panel}>
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-motive-tangerine">
                {activeVersion ? "Poster" : selectedReference ? "Selected reference" : "Preview"}
              </h2>
              <div className="overflow-hidden rounded-lg border border-motive-wood bg-[#0B0D1A]">
                {activeVersion ? (
                  <img
                    src={activeVersion.pngDataUrl}
                    alt={`Rendered poster: ${activeVersion.title}`}
                    className="block h-auto w-full"
                  />
                ) : selectedReference ? (
                  <img
                    src={selectedReference.pngDataUrl}
                    alt="Selected reference"
                    className="block h-auto w-full"
                  />
                ) : (
                  <p className={`p-6 text-sm ${CHROME.muted}`}>
                    Artwork shows up here once a reference is rendered.
                  </p>
                )}
              </div>
              {activeVersion ? (
                <p className={`mt-3 text-xs ${CHROME.muted}`}>
                  1080×1350 · {activeVersion.filter} · v{activeVersion.index}
                </p>
              ) : null}
            </section>
          </aside>
        </div>
        <div className="mt-6">
          <Studios seed={studioSeed} only={["automate"]} publish={publish} />
        </div>
          </>
        ) : null}
        </main>
        </div>

        {embedded ? null : <PageFooter />}
      </div>
    </div>
  );
}
