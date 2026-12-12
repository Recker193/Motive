import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  aiStatus,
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
import { fileToPngDataUrl, dataUrlToBase64 } from "../lib/raster";
import { FILTERS, downloadDataUrl } from "../lib/lineage";
import {
  POSTER_STYLES,
  applyPosterStyle,
  bestInk,
  colourRoles,
  contrastReport,
  documentColours,
  uniqueColours,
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
import { Badge, Button, CHROME, Panel, TextField } from "../components/ui";
import { Copilot } from "../suite/Copilot";
import type { AppProps } from "../suite/types";

export type Tab = "design" | "color" | "automate" | "agents";

const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: "design", label: "Design", hint: "Layers, vector export" },
  { id: "color", label: "Colour & Motion", hint: "Grade and timeline" },
  { id: "automate", label: "Automation", hint: "One template, many posts" },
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
  return `Rect · ${layer.color}`;
}

/** Approximate box of a layer, for the selection outline (text width is estimated). */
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
      w: layer.text.length * layer.size * 0.42,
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
  const [preview, setPreview] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const renderId = useRef(0);

  // Live preview: re-render 250 ms after the last edit; drop stale responses.
  useEffect(() => {
    const id = ++renderId.current;
    const timer = window.setTimeout(async () => {
      setPreviewBusy(true);
      try {
        // Placeholder colours ({{accent}}) only make sense per row; preview them in tangerine.
        const response = await engineRender({
          ...doc,
          layers: doc.layers.map((l) =>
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
    }, 250);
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
    setSelected(doc.layers.length);
  }

  function removeLayer(index: number) {
    setDoc((d) => ({ ...d, layers: d.layers.filter((_, i) => i !== index) }));
    setSelected(Math.max(0, index - 1));
  }

  function moveLayer(index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= doc.layers.length) return;
    setDoc((d) => {
      const layers = [...d.layers];
      [layers[index], layers[to]] = [layers[to], layers[index]];
      return { ...d, layers };
    });
    setSelected(to);
  }

  /* ---------------------------------------------------------- dragging */
  const drag = useRef<{
    x: number;
    y: number;
    lx: number;
    ly: number;
    scale: number;
  } | null>(null);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const layer = doc.layers[selected];
    if (!layer) return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      lx: layer.x,
      ly: layer.y,
      scale: doc.width / rect.width,
    };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    updateLayer(selected, {
      x: Math.round(d.lx + (event.clientX - d.x) * d.scale),
      y: Math.round(d.ly + (event.clientY - d.y) * d.scale),
    });
  }

  const current = doc.layers[selected];
  const outline = current ? box(current) : null;

  const canvas = (
    <div className="space-y-2">
      <div
        className="relative w-full cursor-move touch-none overflow-hidden rounded-lg border border-motive-wood bg-motive-bg select-none"
        style={{ aspectRatio: `${doc.width} / ${doc.height}` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        aria-label="Canvas preview. Drag to move the selected layer."
      >
        {preview ? (
          <img
            src={preview}
            alt="Live render of the current design"
            className="h-full w-full"
            draggable={false}
          />
        ) : null}
        {outline && tab === "design" ? (
          <div
            className="pointer-events-none absolute border-2 border-dashed border-motive-tangerine"
            style={{
              left: `${(outline.x / doc.width) * 100}%`,
              top: `${(outline.y / doc.height) * 100}%`,
              width: `${(outline.w / doc.width) * 100}%`,
              height: `${(outline.h / doc.height) * 100}%`,
            }}
          />
        ) : null}
      </div>
      <p className={`text-xs ${CHROME.muted}`}>
        {previewBusy ? "Rendering…" : "Live render from the Rust engine."}{" "}
        {doc.width}×{doc.height}
      </p>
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
      ) : tab === "automate" ? (
        <AutomateTab doc={doc} setDoc={setDoc} canvas={canvas} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
          {canvas}
          {tab === "design" ? (
            <div className="space-y-4">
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
                        void engineRender(doc)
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
              setSelected={setSelected}
              updateLayer={updateLayer}
              addLayer={addLayer}
              removeLayer={removeLayer}
              moveLayer={moveLayer}
              onError={setError}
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
  updateLayer,
  addLayer,
  removeLayer,
  moveLayer,
  onError,
}: {
  doc: EngineRenderRequest;
  setDoc: (fn: (d: EngineRenderRequest) => EngineRenderRequest) => void;
  selected: number;
  setSelected: (i: number) => void;
  updateLayer: (i: number, patch: Partial<EngineLayer>) => void;
  addLayer: (l: EngineLayer) => void;
  removeLayer: (i: number) => void;
  moveLayer: (i: number, by: -1 | 1) => void;
  onError: (m: string | null) => void;
}) {
  const [exporting, setExporting] = useState<"png" | "svg" | null>(null);
  const [extractedPalette, setExtractedPalette] = useState<string[] | null>(null);
  const [paletteBusy, setPaletteBusy] = useState(false);
  const [colourNote, setColourNote] = useState<string | null>(null);
  const [styleHistory, setStyleHistory] = useState<EngineRenderRequest[]>([]);
  const [styleNote, setStyleNote] = useState<string | null>(null);
  const [typeHistory, setTypeHistory] = useState<EngineRenderRequest[]>([]);
  const [typeNote, setTypeNote] = useState<string | null>(null);
  const [layoutHistory, setLayoutHistory] = useState<EngineRenderRequest[]>([]);
  const [layoutNote, setLayoutNote] = useState<string | null>(null);
  const layer = doc.layers[selected];

  const palette = uniqueColours(extractedPalette ?? documentColours(doc));
  const roles = colourRoles(palette, doc.background);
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
        const r = await engineRender(doc);
        downloadDataUrl(
          `data:image/png;base64,${r.image}`,
          "motive-design.png",
        );
      } else {
        downloadText(
          (await engineSvg(doc)).svg,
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
            <li key={i}>
              <button
                type="button"
                onClick={() => setSelected(i)}
                aria-pressed={i === selected}
                className={`w-full truncate rounded-md px-3 py-1.5 text-left text-sm ${CHROME.focus} ${
                  i === selected
                    ? "bg-motive-velvet text-motive-cream"
                    : "hover:bg-motive-wood/40"
                }`}
              >
                {i + 1}. {describe(l)}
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
                color: "#E07A1F",
              })
            }
          >
            + Rect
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
              <Button variant="ghost" onClick={() => removeLayer(selected)}>
                Delete
              </Button>
            </>
          ) : null}
        </div>
      </Panel>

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
              <span
                key={colour}
                title={`${colour} · ${contrastReport(colour, doc.background).ratio.toFixed(1)}:1 on the canvas`}
                className="size-6 rounded border border-black/20"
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
            <div
              key={role.label}
              className="rounded-lg border border-motive-wood p-2"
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
            </div>
          ))}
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
            <label className="mt-3 block text-xs font-semibold text-motive-tangerine">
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
          {layer.type === "image" ? (
            <div className="mt-3 grid grid-cols-2 gap-3">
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
        render: scaleRequest(doc, k),
        frames: 24,
        fps: 12,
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
          <Button
            busy={busy}
            busyLabel="Rendering GIF"
            onClick={() => void renderGif()}
          >
            Render motion
          </Button>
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
      const r = await engineBatch(doc, rows);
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
    'claude mcp add motive -- "$PWD/engine/target/release/motive-mcp"';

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
