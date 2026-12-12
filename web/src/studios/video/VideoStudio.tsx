import { useEffect, useMemo, useRef, useState } from "react";
import { engineAnimate, type EngineAnimateBlock } from "../../lib/api";
import { dataUrlToBase64 } from "../../lib/raster";
import { Badge, Button, CHROME, Panel, TextField } from "../../components/ui";
import { Copilot } from "../../suite/Copilot";
import type { AppProps, SuiteAsset } from "../../suite/types";

type AspectRatio = "16:9" | "9:16" | "1:1";
type TransitionKind = "cut" | "fade" | "slide" | "zoom";
type LookKind = "none" | "warm" | "noir" | "neon" | "posterize";

interface VideoClip {
  id: string;
  name: string;
  kind: "image" | "title";
  src?: string;
  titleText?: string;
  bgColor: string;
  duration: number;
  transition: TransitionKind;
  look: LookKind;
}

interface VideoDoc {
  schema: "motive.video/1";
  fps: 24 | 30 | 60;
  aspect: AspectRatio;
  clips: VideoClip[];
  audioName?: string;
}

interface LogEntry {
  by: "artist" | "ai";
  text: string;
  at: string;
}

const ASPECT_DIMS: Record<AspectRatio, { w: number; h: number; css: string }> = {
  "16:9": { w: 1280, h: 720, css: "16 / 9" },
  "9:16": { w: 720, h: 1280, css: "9 / 16" },
  "1:1": { w: 960, h: 960, css: "1 / 1" },
};

const LOOK_CSS: Record<LookKind, string> = {
  none: "none",
  warm: "sepia(0.35) saturate(1.3) contrast(1.05)",
  noir: "grayscale(1) contrast(1.35) brightness(0.95)",
  neon: "saturate(1.85) contrast(1.2) hue-rotate(-10deg)",
  posterize: "contrast(1.6) saturate(1.4)",
};

const TRANSITION_ANIMATE: Record<TransitionKind, EngineAnimateBlock | undefined> = {
  cut: undefined,
  fade: { opacity: 0, start: 0, end: 0.35 },
  slide: { dx: -480, start: 0, end: 0.4 },
  zoom: { scale: 1.15, start: 0, end: 1 },
};

const DEFAULT_DOC: VideoDoc = {
  schema: "motive.video/1",
  fps: 24,
  aspect: "16:9",
  clips: [
    {
      id: "intro-title",
      name: "Opening Title",
      kind: "title",
      titleText: "MOTIVE STUDIO",
      bgColor: "#7A1F2B",
      duration: 2.5,
      transition: "fade",
      look: "none",
    },
    {
      id: "tagline-card",
      name: "Tagline Card",
      kind: "title",
      titleText: "DESIGNED WITH AI",
      bgColor: "#2B1A12",
      duration: 2.5,
      transition: "slide",
      look: "warm",
    },
  ],
};

function isVideoDoc(candidate: unknown): candidate is VideoDoc {
  if (!candidate || typeof candidate !== "object") return false;
  const d = candidate as Record<string, unknown>;
  if (d.schema !== "motive.video/1") return false;
  if (d.fps !== 24 && d.fps !== 30 && d.fps !== 60) return false;
  if (d.aspect !== "16:9" && d.aspect !== "9:16" && d.aspect !== "1:1") return false;
  if (!Array.isArray(d.clips)) return false;
  return d.clips.every((c) => {
    if (!c || typeof c !== "object") return false;
    const clip = c as Record<string, unknown>;
    return (
      typeof clip.id === "string" &&
      typeof clip.name === "string" &&
      (clip.kind === "image" || clip.kind === "title") &&
      typeof clip.bgColor === "string" &&
      typeof clip.duration === "number" &&
      Number.isFinite(clip.duration) &&
      clip.duration >= 0.5 &&
      clip.duration <= 30
    );
  });
}

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, "0")}:${rem.toFixed(1).padStart(4, "0")}`;
}

export default function VideoStudio({ assets, publish }: AppProps) {
  const [doc, setDoc] = useState<VideoDoc>(DEFAULT_DOC);
  const [beforeAi, setBeforeAi] = useState<VideoDoc | null>(null);
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_DOC.clips[0].id);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportedGif, setExportedGif] = useState<string | null>(null);
  const [aiTouched, setAiTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nextIdRef = useRef(1);

  const totalDuration = useMemo(
    () => Math.max(0.5, doc.clips.reduce((acc, c) => acc + c.duration, 0)),
    [doc.clips],
  );

  const clipSpans = useMemo(
    () =>
      doc.clips.reduce<{ clip: VideoClip; start: number; end: number }[]>((acc, clip) => {
        const start = acc.length ? acc[acc.length - 1].end : 0;
        acc.push({ clip, start, end: start + clip.duration });
        return acc;
      }, []),
    [doc.clips],
  );

  const activeSpan = useMemo(
    () =>
      clipSpans.find((s) => playhead >= s.start && playhead < s.end) ??
      clipSpans[clipSpans.length - 1] ??
      null,
    [clipSpans, playhead],
  );

  const selectedClip = useMemo(
    () => doc.clips.find((c) => c.id === selectedId) ?? doc.clips[0] ?? null,
    [doc.clips, selectedId],
  );

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setPlayhead((prev) => {
        const next = prev + dt;
        if (next >= totalDuration) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [playing, totalDuration]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.currentTime = Math.min(playhead, el.duration || playhead);
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [playing, playhead]);

  const visualShelfAssets = useMemo(
    () => assets.filter((a) => a.kind === "image" || a.kind === "gif"),
    [assets],
  );
  const audioShelfAssets = useMemo(
    () => assets.filter((a) => a.kind === "audio"),
    [assets],
  );

  function addClip(clip: VideoClip, note: string) {
    setDoc((d) => ({ ...d, clips: [...d.clips, clip] }));
    setSelectedId(clip.id);
    setLog((l) => [...l, { by: "artist", text: note, at: new Date().toLocaleTimeString() }]);
  }

  function addShelfVisual(asset: SuiteAsset) {
    nextIdRef.current += 1;
    addClip(
      {
        id: `clip-${nextIdRef.current}`,
        name: asset.name,
        kind: "image",
        src: asset.url,
        bgColor: "#2B1A12",
        duration: 3,
        transition: "fade",
        look: "none",
      },
      `Added ${asset.name} from shelf`,
    );
  }

  function updateSelectedClip(patch: Partial<VideoClip>) {
    if (!selectedClip) return;
    setDoc((d) => ({
      ...d,
      clips: d.clips.map((c) => (c.id === selectedClip.id ? { ...c, ...patch } : c)),
    }));
  }

  function moveSelectedClip(dir: -1 | 1) {
    if (!selectedClip) return;
    setDoc((d) => {
      const idx = d.clips.findIndex((c) => c.id === selectedClip.id);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= d.clips.length) return d;
      const next = [...d.clips];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...d, clips: next };
    });
  }

  function splitSelectedClip() {
    if (!selectedClip || selectedClip.duration < 1) return;
    const half = Math.round((selectedClip.duration / 2) * 10) / 10;
    const second: VideoClip = {
      ...selectedClip,
      id: `${selectedClip.id}-b-${Date.now().toString(36)}`,
      name: `${selectedClip.name} (part 2)`,
      duration: half,
    };
    setDoc((d) => {
      const idx = d.clips.findIndex((c) => c.id === selectedClip.id);
      if (idx < 0) return d;
      const next = [...d.clips];
      next[idx] = { ...selectedClip, duration: half };
      next.splice(idx + 1, 0, second);
      return { ...d, clips: next };
    });
    setLog((l) => [...l, { by: "artist", text: `Split ${selectedClip.name}`, at: new Date().toLocaleTimeString() }]);
  }

  function deleteSelectedClip() {
    if (!selectedClip || doc.clips.length <= 1) return;
    const remaining = doc.clips.filter((c) => c.id !== selectedClip.id);
    setDoc((d) => ({ ...d, clips: remaining }));
    setSelectedId(remaining[0].id);
    setLog((l) => [...l, { by: "artist", text: `Removed ${selectedClip.name}`, at: new Date().toLocaleTimeString() }]);
  }

  async function handleExportGif() {
    const target = selectedClip ?? doc.clips[0];
    if (!target) return;
    setExporting(true);
    setError(null);
    try {
      const dims = ASPECT_DIMS[doc.aspect];
      const scale = Math.min(1, 720 / Math.max(dims.w, dims.h));
      const w = Math.round(dims.w * scale);
      const h = Math.round(dims.h * scale);
      const animate = TRANSITION_ANIMATE[target.transition];
      const layers =
        target.kind === "image" && target.src?.startsWith("data:image/png;base64,")
          ? [
              {
                type: "image" as const,
                image: dataUrlToBase64(target.src),
                x: 0,
                y: 0,
                w,
                h,
                fit: "cover" as const,
                ...(target.look !== "none" ? { filter: target.look } : {}),
                ...(animate ? { animate } : {}),
              },
            ]
          : [
              {
                type: "shape" as const,
                shape: "rect" as const,
                x: 0,
                y: 0,
                w,
                h,
                color: target.bgColor,
                ...(animate ? { animate } : {}),
              },
              {
                type: "text" as const,
                text: (target.titleText || target.name).slice(0, 48),
                x: Math.round(w * 0.08),
                y: Math.round(h * 0.42),
                size: Math.max(24, Math.round(w * 0.08)),
                color: "#F3E6D3",
              },
            ];

      const res = await engineAnimate({
        render: { width: w, height: h, background: target.bgColor, layers },
        frames: Math.min(48, Math.max(12, Math.round(target.duration * 12))),
        fps: doc.fps === 60 ? 30 : doc.fps,
      });
      const url = `data:image/gif;base64,${res.image}`;
      setExportedGif(url);
      setLog((l) => [
        ...l,
        { by: "artist", text: `Exported ${target.name} (${res.frames}f @ ${res.fps}fps)`, at: new Date().toLocaleTimeString() },
      ]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setExporting(false);
    }
  }

  function handlePublish() {
    if (!exportedGif) return;
    publish({
      name: `Video cut ${new Date().toLocaleTimeString()}`,
      kind: "gif",
      url: exportedGif,
      origin: aiTouched ? "ai" : "artist",
      app: "video",
    });
    setAiTouched(false);
    setLog((l) => [...l, { by: "artist", text: "Published video GIF to the shelf", at: new Date().toLocaleTimeString() }]);
  }

  const activeProgress = activeSpan
    ? Math.max(0, Math.min(1, (playhead - activeSpan.start) / Math.max(0.1, activeSpan.clip.duration)))
    : 0;
  const activeClip = activeSpan?.clip ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-motive-wood bg-motive-maroon/65 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">Clipchamp-style Video Suite</Badge>
          <select
            aria-label="Video aspect ratio"
            value={doc.aspect}
            onChange={(e) => setDoc((d) => ({ ...d, aspect: e.target.value as AspectRatio }))}
            className={`rounded-lg border border-motive-wood bg-motive-bg px-2.5 py-1.5 text-xs font-semibold text-motive-cream ${CHROME.focus}`}
          >
            <option value="16:9">16:9 Widescreen</option>
            <option value="9:16">9:16 Vertical</option>
            <option value="1:1">1:1 Square</option>
          </select>
          <select
            aria-label="Video FPS"
            value={doc.fps}
            onChange={(e) => setDoc((d) => ({ ...d, fps: Number(e.target.value) as 24 | 30 | 60 }))}
            className={`rounded-lg border border-motive-wood bg-motive-bg px-2.5 py-1.5 text-xs font-semibold text-motive-cream ${CHROME.focus}`}
          >
            <option value={24}>24 fps</option>
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button busy={exporting} busyLabel="Exporting" onClick={() => void handleExportGif()}>
            Export motion GIF
          </Button>
          <Button variant="secondary" disabled={!exportedGif} onClick={handlePublish}>
            Publish to shelf
          </Button>
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-motive-velvet bg-motive-velvet/30 px-3 py-2 text-sm text-motive-cream" role="alert">
          {error}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[260px_1fr_320px]">
        {/* Left: Media Bin */}
        <Panel title="Media bin" subtitle="Shelf assets & title cards">
          <div className="space-y-3">
            <Button
              variant="secondary"
              className="w-full"
              onClick={() =>
                addClip(
                  {
                    id: `title-${Date.now()}`,
                    name: `Title ${doc.clips.length + 1}`,
                    kind: "title",
                    titleText: "NEW SCENE",
                    bgColor: "#7A1F2B",
                    duration: 2.5,
                    transition: "fade",
                    look: "none",
                  },
                  "Added title card",
                )
              }
            >
              + Title card
            </Button>
            <div>
              <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-motive-tangerine">
                From Shelf ({visualShelfAssets.length})
              </h3>
              {visualShelfAssets.length ? (
                <ul className="space-y-1.5">
                  {visualShelfAssets.map((a) => (
                    <li key={a.id} className="flex items-center gap-2 rounded-lg border border-motive-wood bg-motive-bg/70 p-1.5">
                      <img src={a.url} alt={a.name} className="size-10 rounded object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-motive-cream">{a.name}</p>
                        <p className="text-[10px] text-motive-cream/70">{a.app} · {a.origin}</p>
                      </div>
                      <Button variant="ghost" onClick={() => addShelfVisual(a)}>
                        + Add
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={`text-xs ${CHROME.muted}`}>Publish from 2D or 3D to use assets here.</p>
              )}
            </div>
            {audioShelfAssets.length ? (
              <div>
                <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-motive-tangerine">
                  Audio ({audioShelfAssets.length})
                </h3>
                <ul className="space-y-1">
                  {audioShelfAssets.map((a) => (
                    <li key={a.id}>
                      <Button
                        variant="secondary"
                        className="w-full justify-between text-xs"
                        onClick={() => {
                          setAudioUrl(a.url);
                          setDoc((d) => ({ ...d, audioName: a.name }));
                          setLog((l) => [...l, { by: "artist", text: `Attached audio ${a.name}`, at: new Date().toLocaleTimeString() }]);
                        }}
                      >
                        <span className="truncate">{a.name}</span>
                        <span>Attach</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </Panel>

        {/* Center: Stage Preview */}
        <Panel
          title="Stage"
          subtitle={`${doc.aspect} · ${doc.fps} fps · ${formatTime(playhead)} / ${formatTime(totalDuration)}`}
          aside={
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setPlayhead(0)}>
                ⏮ Start
              </Button>
              <Button onClick={() => setPlaying((p) => !p)}>
                {playing ? "⏸ Pause" : "▶ Play"}
              </Button>
            </div>
          }
        >
          <div className="flex items-center justify-center rounded-xl border border-motive-wood bg-motive-maroon/40 p-4">
            <div
              className="relative flex w-full max-w-lg items-center justify-center overflow-hidden rounded-lg border border-motive-wood shadow-lg"
              style={{
                aspectRatio: ASPECT_DIMS[doc.aspect].css,
                backgroundColor: activeClip?.bgColor ?? "#2B1A12",
              }}
            >
              {activeClip ? (
                <div
                  className="flex h-full w-full items-center justify-center transition-transform duration-150"
                  style={{
                    filter: LOOK_CSS[activeClip.look],
                    opacity:
                      activeClip.transition === "fade" && activeProgress < 0.25
                        ? activeProgress / 0.25
                        : 1,
                    transform:
                      activeClip.transition === "zoom"
                        ? `scale(${1 + activeProgress * 0.12})`
                        : activeClip.transition === "slide" && activeProgress < 0.3
                          ? `translateX(${(1 - activeProgress / 0.3) * -20}%)`
                          : "none",
                  }}
                >
                  {activeClip.kind === "image" && activeClip.src ? (
                    <img
                      src={activeClip.src}
                      alt={activeClip.name}
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <p className="px-6 text-center text-3xl font-black tracking-wide text-motive-cream">
                      {activeClip.titleText || activeClip.name}
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          </div>
          {exportedGif ? (
            <div className="mt-3 flex items-center gap-3 rounded-lg border border-motive-tangerine/50 bg-motive-bg/70 p-2">
              <img src={exportedGif} alt="Exported motion GIF" className="h-16 w-auto rounded border border-motive-wood" />
              <div className="text-xs">
                <p className="font-bold text-motive-tangerine">Motion GIF ready</p>
                <p className={CHROME.muted}>Click Publish to shelf to send it to Promo.</p>
              </div>
            </div>
          ) : null}
          {audioUrl ? <audio ref={audioRef} src={audioUrl} className="hidden" /> : null}
        </Panel>

        {/* Right: Clip Inspector & Copilot */}
        <div className="space-y-4">
          {selectedClip ? (
            <Panel
              title={`Clip · ${selectedClip.name}`}
              aside={
                <Button variant="ghost" disabled={doc.clips.length <= 1} onClick={deleteSelectedClip}>
                  Delete
                </Button>
              }
            >
              <div className="space-y-3">
                <TextField
                  id="clip-name"
                  label="Label"
                  value={selectedClip.name}
                  onChange={(e) => updateSelectedClip({ name: e.target.value })}
                />
                {selectedClip.kind === "title" ? (
                  <TextField
                    id="clip-title-text"
                    label="Title text"
                    value={selectedClip.titleText ?? ""}
                    onChange={(e) => updateSelectedClip({ titleText: e.target.value })}
                  />
                ) : null}
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs text-motive-cream">
                    <span className="font-semibold text-motive-tangerine">Duration (s)</span>
                    <input
                      type="number"
                      min={0.5}
                      max={30}
                      step={0.5}
                      value={selectedClip.duration}
                      onChange={(e) =>
                        updateSelectedClip({ duration: Math.max(0.5, Math.min(30, Number(e.target.value) || 1)) })
                      }
                      className={`mt-1 w-full rounded-lg border border-motive-wood bg-motive-bg px-2 py-1.5 text-sm text-motive-cream ${CHROME.focus}`}
                    />
                  </label>
                  <label className="block text-xs text-motive-cream">
                    <span className="font-semibold text-motive-tangerine">Transition</span>
                    <select
                      value={selectedClip.transition}
                      onChange={(e) => updateSelectedClip({ transition: e.target.value as TransitionKind })}
                      className={`mt-1 w-full rounded-lg border border-motive-wood bg-motive-bg px-2 py-1.5 text-sm text-motive-cream ${CHROME.focus}`}
                    >
                      <option value="cut">Cut</option>
                      <option value="fade">Fade</option>
                      <option value="slide">Slide</option>
                      <option value="zoom">Zoom</option>
                    </select>
                  </label>
                </div>
                <label className="block text-xs text-motive-cream">
                  <span className="font-semibold text-motive-tangerine">Colour look</span>
                  <select
                    value={selectedClip.look}
                    onChange={(e) => updateSelectedClip({ look: e.target.value as LookKind })}
                    className={`mt-1 w-full rounded-lg border border-motive-wood bg-motive-bg px-2 py-1.5 text-sm text-motive-cream ${CHROME.focus}`}
                  >
                    <option value="none">None</option>
                    <option value="warm">Warm</option>
                    <option value="noir">Noir</option>
                    <option value="neon">Neon</option>
                    <option value="posterize">Posterize</option>
                  </select>
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => moveSelectedClip(-1)}>
                    ← Earlier
                  </Button>
                  <Button variant="secondary" onClick={() => moveSelectedClip(1)}>
                    Later →
                  </Button>
                  <Button variant="ghost" onClick={splitSelectedClip}>
                    Split
                  </Button>
                </div>
              </div>
            </Panel>
          ) : null}

          <Copilot
            studio="video"
            document={doc}
            validate={isVideoDoc}
            suggestions={[
              "Make the pacing snappier with 1.5s cuts and zoom transitions",
              "Apply a warm cinematic look to every clip",
              "Update the opening title to NIGHT MARKET LIVE",
            ]}
            onApply={(next, summary) => {
              setBeforeAi(doc);
              setDoc(next);
              setAiTouched(true);
              setLog((l) => [...l, { by: "ai", text: summary, at: new Date().toLocaleTimeString() }]);
            }}
          />
        </div>
      </div>

      {/* Bottom: Multi-track Timeline */}
      <Panel
        title="Timeline"
        subtitle="Scrub playhead or click a clip to inspect, trim, split, or reorder."
        aside={
          beforeAi ? (
            <Button
              variant="ghost"
              onClick={() => {
                setDoc(beforeAi);
                setBeforeAi(null);
                setAiTouched(false);
                setLog((l) => [...l, { by: "artist", text: "Undid the AI edit", at: new Date().toLocaleTimeString() }]);
              }}
            >
              Undo AI edit
            </Button>
          ) : null
        }
      >
        <div className="space-y-3">
          <input
            aria-label="Timeline playhead"
            type="range"
            min={0}
            max={totalDuration}
            step={0.1}
            value={playhead}
            onChange={(e) => setPlayhead(Number(e.target.value))}
            className={`w-full accent-motive-tangerine ${CHROME.focus}`}
          />
          <div className="space-y-2 rounded-xl border border-motive-wood bg-motive-bg p-3">
            <div className="flex items-center gap-2">
              <span className="w-10 text-xs font-bold text-motive-tangerine">V1</span>
              <div className="flex flex-1 gap-1.5 overflow-x-auto">
                {clipSpans.map(({ clip, start }) => {
                  const active = clip.id === selectedClip?.id;
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(clip.id);
                        setPlayhead(start);
                      }}
                      style={{ flexGrow: clip.duration }}
                      className={`min-w-[90px] rounded-lg border px-2.5 py-2 text-left text-xs transition ${CHROME.focus} ${
                        active
                          ? "border-motive-tangerine bg-motive-velvet text-motive-cream"
                          : "border-motive-wood bg-motive-maroon/70 text-motive-cream/90 hover:border-motive-tangerine/70"
                      }`}
                    >
                      <span className="block truncate font-bold">{clip.name}</span>
                      <span className="block text-[10px] opacity-80">
                        {clip.duration}s · {clip.transition}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-10 text-xs font-bold text-motive-cream/70">A1</span>
              <div className="flex-1 rounded-lg border border-dashed border-motive-wood/70 bg-motive-maroon/25 px-3 py-1.5 text-xs text-motive-cream/75">
                {doc.audioName ? `Audio track: ${doc.audioName}` : "No audio attached — pick an audio track from the Shelf."}
              </div>
            </div>
          </div>

          {log.length ? (
            <ol className="space-y-1 text-xs">
              {log.map((e, i) => (
                <li key={i} className="flex gap-2">
                  <Badge tone={e.by === "ai" ? "accent" : "neutral"}>{e.by}</Badge>
                  <span className="flex-1">{e.text}</span>
                  <span className={CHROME.muted}>{e.at}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </Panel>
    </div>
  );
}
