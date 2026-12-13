import { useEffect, useRef, useState } from "react";

import { AssetShelf } from "../../suite/AssetShelf";
import { Copilot } from "../../suite/Copilot";
import type { AppProps, SuiteAsset } from "../../suite/types";
import { Badge, Button, CHROME } from "../../components/suite-ui";
import {
  type TitleCard,
  CLIP_MOTIONS,
  EXPORT_PRESETS,
  NEUTRAL_GRADE,
  TIMELINE_SCHEMA,
  TITLE_ALIGNS,
  TITLE_ANIMATIONS,
  TRANSITIONS,
  clamp,
  clipFrameAt,
  isClipMotion,
  isTransition,
  isTitleAlign,
  isTitleAnimation,
  emptyTimeline,
  formatTime,
  isTimeline,
  splitClip,
  timelineForPreset,
  totalDuration,
  uid,
  type ExportPresetId,
  type ClipGrade,
  type ClipKeyframe,
  type SoundtrackClip,
  type VideoClip,
  type VideoTimeline,
} from "./model";
import { drawTimeline, type ImageCache } from "./render";

const DRAWABLE = new Set(["image", "gif", "svg"]);

const MOTION_LABELS = {
  none: "Still",
  "zoom-in": "Zoom in",
  "zoom-out": "Zoom out",
  "pan-left": "Pan left",
  "pan-right": "Pan right",
} as const;

const ALIGN_LABELS = { left: "Left", center: "Centre", right: "Right" } as const;
const ANIMATION_LABELS = { fade: "Fade", slide: "Slide up", none: "Hard cut" } as const;
const TRANSITION_LABELS = {
  cut: "Cut",
  crossfade: "Crossfade (0.6s)",
  dip: "Dip to black (0.6s)",
  "wipe-left": "Wipe left (0.6s)",
  "wipe-right": "Wipe right (0.6s)",
} as const;

interface ExportedVideo {
  url: string;
  filename: string;
  size: number;
}

interface LogEntry {
  by: "artist" | "ai";
  text: string;
  at: string;
}

/** Flat dock-style pane used by the Resolve-like layout. */
function Panel({
  title,
  subtitle,
  aside,
  children,
}: {
  title: string;
  subtitle?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-md border border-motive-line bg-motive-card" title={subtitle}>
      <header className="flex items-center justify-between gap-2 border-b border-motive-line px-2.5 py-1.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-motive-muted">{title}</h3>
        {aside}
      </header>
      <div className="p-2.5 text-sm">{children}</div>
    </section>
  );
}

function isDrawable(asset: SuiteAsset): boolean {
  return DRAWABLE.has(asset.kind);
}

function isAudio(asset: SuiteAsset): boolean {
  return asset.kind === "audio";
}

function GradeSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-xs font-semibold text-motive-tangerine">
      <span className="flex justify-between">
        {label}
        <span className="font-mono text-motive-cream/80">{value.toFixed(2)}</span>
      </span>
      <input
        type="range"
        min={-1}
        max={1}
        step={0.05}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-motive-tangerine"
      />
    </label>
  );
}

export default function VideoStudio({ assets, publish }: AppProps) {
  const [timeline, setTimeline] = useState<VideoTimeline>(() =>
    emptyTimeline(1080, 1080),
  );
  const [page, setPage] = useState<"edit" | "colour" | "deliver">("edit");
  const [inspector, setInspector] = useState<"clip" | "titles" | "audio" | "ai">("clip");
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [imageVersion, setImageVersion] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<ExportedVideo | null>(null);
  const [exportPreset, setExportPreset] = useState<ExportPresetId>("match");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [beforeAi, setBeforeAi] = useState<VideoTimeline | null>(null);
  const [aiEditApplied, setAiEditApplied] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageCache = useRef<ImageCache>(new Map());
  const playheadRef = useRef(0);
  const soundtrackAudio = useRef<HTMLAudioElement | null>(null);

  const total = totalDuration(timeline);
  const selectedClip =
    timeline.clips.find((clip) => clip.id === selectedClipId) ?? null;
  const selectedClipIndex = selectedClip
    ? timeline.clips.findIndex((clip) => clip.id === selectedClip.id)
    : -1;
  const hasNextClip =
    selectedClipIndex >= 0 && selectedClipIndex < timeline.clips.length - 1;
  const selectedClipStart = selectedClip
    ? timeline.clips
        .slice(0, selectedClipIndex)
        .reduce((sum, clip) => sum + Math.max(0, clip.duration), 0)
    : 0;
  const selectedLocal = selectedClip
    ? clamp(playhead - selectedClipStart, 0, selectedClip.duration)
    : 0;
  const selectedFrame = selectedClip
    ? clipFrameAt(selectedClip, selectedLocal)
    : { opacity: 1, x: 0, y: 0 };
  const assetById = new Map(assets.map((asset) => [asset.id, asset]));
  const addable = assets.filter(isDrawable);
  const audioAssets = assets.filter(isAudio);
  const soundtrack = timeline.soundtrack ?? null;
  const soundtrackAsset = soundtrack
    ? assetById.get(soundtrack.assetId) ?? null
    : null;
  const [waveform, setWaveform] = useState<{ url: string; peaks: number[] } | null>(null);
  const waveformPeaks =
    soundtrackAsset?.url && waveform?.url === soundtrackAsset.url ? waveform.peaks : [];

  useEffect(() => {
    const url = soundtrackAsset?.url;
    if (!url) return;
    let cancelled = false;
    const AudioCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    void (async () => {
      try {
        const res = await fetch(url);
        const buf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(buf);
        if (cancelled) return;
        const data = decoded.getChannelData(0);
        const bars = 120;
        const block = Math.max(1, Math.floor(data.length / bars));
        const peaks: number[] = [];
        for (let i = 0; i < bars; i++) {
          let max = 0;
          const start = i * block;
          const end = Math.min(data.length, start + block);
          for (let j = start; j < end; j++) {
            const abs = Math.abs(data[j]);
            if (abs > max) max = abs;
          }
          peaks.push(max);
        }
        const top = Math.max(0.01, ...peaks);
        setWaveform({ url, peaks: peaks.map((p) => p / top) });
      } catch {
        if (!cancelled) setWaveform(null);
      } finally {
        void ctx.close();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [soundtrackAsset?.url]);

  useEffect(() => {
    playheadRef.current = playhead;
  }, [playhead]);

  // Undo/redo for every timeline edit. Changes within 200 ms (a drag) count as one step.
  const history = useRef<VideoTimeline[]>([]);
  const future = useRef<VideoTimeline[]>([]);
  const lastSeen = useRef(timeline);
  const lastChange = useRef(0);
  const restoring = useRef(false);
  const [undoDepth, setUndoDepth] = useState({ undo: 0, redo: 0 });
  useEffect(() => {
    if (restoring.current) {
      restoring.current = false;
      lastSeen.current = timeline;
      return;
    }
    if (lastSeen.current === timeline) return;
    const now = Date.now();
    if (now - lastChange.current > 200) {
      history.current.push(lastSeen.current);
      if (history.current.length > 100) history.current.shift();
      future.current = [];
    }
    lastChange.current = now;
    lastSeen.current = timeline;
    setUndoDepth({ undo: history.current.length, redo: 0 });
  }, [timeline]);

  function undo() {
    const prev = history.current.pop();
    if (!prev) return;
    future.current.push(timeline);
    restoring.current = true;
    setTimeline(prev);
    setUndoDepth({ undo: history.current.length, redo: future.current.length });
    setNote("Undid the last edit.");
  }

  function redo() {
    const next = future.current.pop();
    if (!next) return;
    history.current.push(timeline);
    restoring.current = true;
    setTimeline(next);
    setUndoDepth({ undo: history.current.length, redo: future.current.length });
    setNote("Redid the edit.");
  }

  const shortcutsRef = useRef({
    togglePlay: () => undefined as void,
    splitSelected: () => undefined as void,
    deleteSelected: () => undefined as void,
    undo: () => undefined as void,
    redo: () => undefined as void,
    step: undefined as unknown as (seconds: number) => void,
    jump: undefined as unknown as (to: "start" | "end") => void,
  });
  useEffect(() => {
    shortcutsRef.current = {
      togglePlay,
      splitSelected,
      deleteSelected: () => {
        if (selectedClip) removeClip(selectedClip.id);
      },
      undo,
      redo,
      step: (seconds: number) => {
        setPlaying(false);
        setPlayhead((p) => clamp(p + seconds, 0, total));
      },
      jump: (to: "start" | "end") => {
        setPlaying(false);
        setPlayhead(to === "start" ? 0 : total);
      },
    };
  });
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) shortcutsRef.current.redo();
        else shortcutsRef.current.undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "y") {
        event.preventDefault();
        shortcutsRef.current.redo();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        shortcutsRef.current.step((event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 1 : 1 / 30));
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        shortcutsRef.current.jump(event.key === "Home" ? "start" : "end");
      } else if (event.code === "Space") {
        event.preventDefault();
        shortcutsRef.current.togglePlay();
      } else if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        shortcutsRef.current.splitSelected();
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        shortcutsRef.current.deleteSelected();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Preload every drawable shelf asset once, so edits and scrubs draw immediately.
  useEffect(() => {
    let cancelled = false;
    for (const asset of assets) {
      if (!isDrawable(asset) || imageCache.current.has(asset.id)) continue;
      const image = new Image();
      image.onload = () => {
        if (cancelled) return;
        imageCache.current.set(asset.id, image);
        setImageVersion((version) => version + 1);
      };
      image.src = asset.url;
    }
    return () => {
      cancelled = true;
    };
  }, [assets]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    drawTimeline(context, timeline, imageCache.current, Math.min(playhead, total));
  }, [timeline, playhead, imageVersion, total]);

  // Realtime playback: the playhead advances only while playing.
  useEffect(() => {
    if (!playing || total <= 0) return;
    const audio = soundtrack && soundtrackAsset ? new Audio(soundtrackAsset.url) : null;
    if (audio) {
      audio.preload = "auto";
      audio.volume = soundtrack?.volume ?? 0.8;
      soundtrackAudio.current = audio;
    }

    function syncSoundtrack(time: number) {
      if (!audio || !soundtrack) return;
      const local = time - soundtrack.start;
      if (local < 0 || local >= soundtrack.duration) {
        if (!audio.paused) audio.pause();
        return;
      }
      const target = soundtrack.trim + local;
      const baseVol = clamp(soundtrack.volume, 0, 1);
      const fadeIn = Math.max(0, soundtrack.fadeIn ?? 0);
      const fadeOut = Math.max(0, soundtrack.fadeOut ?? 0);
      let gainFactor = 1;
      if (fadeIn > 0 && local < fadeIn) gainFactor = Math.min(gainFactor, local / fadeIn);
      if (fadeOut > 0 && local > soundtrack.duration - fadeOut) {
        gainFactor = Math.min(gainFactor, Math.max(0, (soundtrack.duration - local) / fadeOut));
      }
      audio.volume = clamp(baseVol * gainFactor, 0, 1);
      if (Math.abs(audio.currentTime - target) > 0.2) audio.currentTime = target;
      if (audio.paused) void audio.play().catch(() => undefined);
    }

    let frame = 0;
    const from = Math.min(playheadRef.current, total);
    const started = performance.now();
    const tick = (now: number) => {
      const next = from + (now - started) / 1000;
      if (next >= total) {
        playheadRef.current = total;
        setPlayhead(total);
        setPlaying(false);
        return;
      }
      playheadRef.current = next;
      setPlayhead(next);
      syncSoundtrack(next);
      frame = requestAnimationFrame(tick);
    };
    syncSoundtrack(from);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      audio?.pause();
      soundtrackAudio.current = null;
    };
  }, [playing, total, soundtrack, soundtrackAsset]);

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (total <= 0) return;
    if (playhead >= total - 0.01) {
      playheadRef.current = 0;
      setPlayhead(0);
    }
    setPlaying(true);
  }

  function logEntry(by: LogEntry["by"], text: string) {
    setLog((current) => [
      ...current,
      { by, text, at: new Date().toLocaleTimeString() },
    ]);
  }

  /** Clamp AI output and drop clips whose shelf asset no longer exists. */
  function normaliseTimeline(next: VideoTimeline): VideoTimeline {
    const known = new Map(assets.map((asset) => [asset.id, asset]));
    const clips = next.clips
      .filter((clip) => known.has(clip.assetId))
      .map((clip): VideoClip => ({
        ...clip,
        id: clip.id || uid(),
        name: known.get(clip.assetId)?.name ?? clip.name,
        trim: clamp(clip.trim, 0, 600),
        duration: clamp(clip.duration, 0.2, 60),
        transition: isTransition(clip.transition) ? clip.transition : "cut",
        motion: isClipMotion(clip.motion) ? clip.motion : "none",
        fit: clip.fit === "contain" ? "contain" : "cover",
        grade: {
          exposure: clamp(clip.grade.exposure, -1, 1),
          contrast: clamp(clip.grade.contrast, -1, 1),
          saturation: clamp(clip.grade.saturation, -1, 1),
          temperature: clamp(clip.grade.temperature, -1, 1),
        },
        keyframes: (clip.keyframes ?? [])
          .filter((frame) => Number.isFinite(frame.time))
          .slice(0, 50)
          .map((frame) => ({
            time: clamp(frame.time, 0, 60),
            ...(frame.opacity === undefined ? {} : { opacity: clamp(frame.opacity, 0, 1) }),
            ...(frame.x === undefined ? {} : { x: clamp(frame.x, -0.5, 0.5) }),
            ...(frame.y === undefined ? {} : { y: clamp(frame.y, -0.5, 0.5) }),
          }))
          .sort((a, b) => a.time - b.time),
      }));
    const duration = clips.reduce((sum, clip) => sum + clip.duration, 0);
    const soundtrackClip =
      next.soundtrack && known.get(next.soundtrack.assetId)?.kind === "audio"
        ? {
            assetId: next.soundtrack.assetId,
            name: known.get(next.soundtrack.assetId)?.name ?? next.soundtrack.name,
            start: clamp(next.soundtrack.start, 0, Math.max(0, duration)),
            trim: clamp(next.soundtrack.trim, 0, 600),
            duration: clamp(next.soundtrack.duration, 0.2, 600),
            volume: clamp(next.soundtrack.volume, 0, 1),
          }
        : null;
    const titles = next.titles.slice(0, 20).map((title) => ({
      ...title,
      id: title.id || uid(),
      text: title.text.slice(0, 200),
      start: clamp(title.start, 0, Math.max(0, duration - 0.1)),
      duration: clamp(title.duration, 0.2, 60),
      size: clamp(title.size, 8, Math.round(1080 * 0.3)),
      color: /^#[0-9a-f]{6}$/i.test(title.color) ? title.color : "#F3E6D3",
      x: clamp(title.x, 0, 1),
      y: clamp(title.y, 0, 1),
      align: isTitleAlign(title.align) ? title.align : "center",
      animation: isTitleAnimation(title.animation) ? title.animation : "fade",
    }));
    return {
      schema: TIMELINE_SCHEMA,
      width: 1080,
      height: next.height === 1920 ? 1920 : 1080,
      fps: clamp(Math.round(next.fps), 12, 60),
      clips,
      titles,
      soundtrack: soundtrackClip,
    };
  }

  function applyAiEdit(next: VideoTimeline, summary: string) {
    const normalised = normaliseTimeline(next);
    setBeforeAi(timeline);
    setTimeline(normalised);
    setSelectedClipId(normalised.clips[0]?.id ?? null);
    setAiEditApplied(true);
    logEntry("ai", summary);
    setNote(`AI edit applied: ${summary}`);
  }

  function undoAiEdit() {
    if (!beforeAi) return;
    setTimeline(beforeAi);
    setBeforeAi(null);
    setAiEditApplied(false);
    logEntry("artist", "Undid the AI edit");
    setNote("AI edit undone. The timeline is back to the artist's cut.");
  }

  /* -------- direct editing on the timeline: trim, reorder, move titles, scrub, import */
  const clipRow = useRef<HTMLDivElement>(null);
  const dragMoved = useRef(false);

  function watchPointer(onMove: (event: PointerEvent) => void, onDone?: () => void) {
    const up = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", up);
      onDone?.();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", up);
  }

  function beginTrim(event: React.PointerEvent, clip: VideoClip, edge: "in" | "out") {
    event.stopPropagation();
    event.preventDefault();
    const row = clipRow.current;
    if (!row || total <= 0) return;
    const secPerPx = total / row.getBoundingClientRect().width;
    const startX = event.clientX;
    const startDuration = clip.duration;
    const startTrim = clip.trim;
    setSelectedClipId(clip.id);
    watchPointer(
      (e) => {
        const ds = (e.clientX - startX) * secPerPx;
        if (edge === "out") {
          updateClip(clip.id, { duration: clamp(Math.round((startDuration + ds) * 10) / 10, 0.2, 60) });
        } else {
          const d = clamp(ds, -startTrim, startDuration - 0.2);
          updateClip(clip.id, {
            trim: Math.round((startTrim + d) * 10) / 10,
            duration: Math.round((startDuration - d) * 10) / 10,
          });
        }
      },
      () => setNote(edge === "out" ? "Clip length trimmed." : "Clip start trimmed."),
    );
  }

  function beginReorder(event: React.PointerEvent, clip: VideoClip) {
    if (event.button !== 0) return;
    const row = clipRow.current;
    if (!row) return;
    const startX = event.clientX;
    let active = false;
    watchPointer(
      (e) => {
        if (!active && Math.abs(e.clientX - startX) < 6) return;
        active = true;
        dragMoved.current = true;
        const kids = [...row.querySelectorAll<HTMLElement>("[data-clip-id]")];
        const i = kids.findIndex((k) => k.dataset.clipId === clip.id);
        const next = kids[i + 1]?.getBoundingClientRect();
        const prev = kids[i - 1]?.getBoundingClientRect();
        if (next && e.clientX > next.left + next.width / 2) moveClip(clip.id, 1);
        else if (prev && e.clientX < prev.left + prev.width / 2) moveClip(clip.id, -1);
      },
      () => window.setTimeout(() => (dragMoved.current = false), 0),
    );
  }

  function beginTitleDrag(event: React.PointerEvent, title: TitleCard, mode: "move" | "resize") {
    event.stopPropagation();
    event.preventDefault();
    const lane = (event.currentTarget as HTMLElement).closest("[data-title-lane]");
    if (!lane || total <= 0) return;
    const secPerPx = total / lane.getBoundingClientRect().width;
    const startX = event.clientX;
    const { start, duration } = title;
    setInspector("titles");
    watchPointer((e) => {
      const ds = (e.clientX - startX) * secPerPx;
      if (mode === "move") {
        updateTitle(title.id, { start: clamp(Math.round((start + ds) * 100) / 100, 0, Math.max(0, total - 0.2)) });
      } else {
        updateTitle(title.id, { duration: clamp(Math.round((duration + ds) * 100) / 100, 0.2, 60) });
      }
    });
  }

  function scrubFrom(event: React.PointerEvent<HTMLDivElement>) {
    const el = event.currentTarget;
    const seek = (clientX: number) => {
      const r = el.getBoundingClientRect();
      setPlaying(false);
      setPlayhead(clamp(((clientX - r.left) / r.width) * total, 0, total));
    };
    seek(event.clientX);
    watchPointer((e) => seek(e.clientX));
  }

  /** Bring the artist's own files in. Images and GIFs become clips; audio goes on the shelf for the Audio tab. */
  function importFiles(files: FileList | null) {
    if (!files) return;
    let added = 0;
    for (const file of Array.from(files)) {
      const isImage = file.type.startsWith("image/");
      const isSound = file.type.startsWith("audio/");
      if (!isImage && !isSound) {
        setNote(`“${file.name}” isn't an image or audio file, so it was skipped.`);
        continue;
      }
      if (file.size > 40 * 1024 * 1024) {
        setNote(`“${file.name}” is over 40 MB, so it was skipped.`);
        continue;
      }
      const kind = isSound ? "audio" : file.type === "image/gif" ? "gif" : file.type === "image/svg+xml" ? "svg" : "image";
      const asset = publish({ name: file.name, kind, url: URL.createObjectURL(file), origin: "artist", app: "video" });
      if (kind !== "audio") addClip(asset);
      added += 1;
    }
    if (added) setNote(`Imported ${added} file${added === 1 ? "" : "s"}. Audio appears under the Audio tab.`);
  }

  function addClip(asset: SuiteAsset) {
    const clip: VideoClip = {
      id: uid(),
      assetId: asset.id,
      name: asset.name,
      trim: 0,
      duration: 3,
      transition: "cut",
      motion: "none",
      grade: { ...NEUTRAL_GRADE },
    };
    setTimeline((current) => ({ ...current, clips: [...current.clips, clip] }));
    setSelectedClipId(clip.id);
    setNote(`Added “${asset.name}” to the timeline.`);
    logEntry("artist", `Added “${asset.name}” as a clip`);
  }

  function chooseSoundtrack(assetId: string) {
    if (!assetId) {
      setTimeline((current) => ({ ...current, soundtrack: null }));
      setNote("Soundtrack removed. The video will export silent.");
      logEntry("artist", "Removed the soundtrack");
      return;
    }
    const asset = audioAssets.find((item) => item.id === assetId);
    if (!asset) return;
    const clip: SoundtrackClip = {
      assetId: asset.id,
      name: asset.name,
      start: 0,
      trim: 0,
      duration: Math.min(600, Math.max(1, total || 8)),
      volume: 0.8,
    };
    setTimeline((current) => ({ ...current, soundtrack: clip }));
    setNote(`Added “${asset.name}” as the soundtrack.`);
    logEntry("artist", `Added “${asset.name}” as the soundtrack`);
  }

  function updateSoundtrack(patch: Partial<SoundtrackClip>) {
    setTimeline((current) =>
      current.soundtrack
        ? { ...current, soundtrack: { ...current.soundtrack, ...patch } }
        : current,
    );
  }

  function removeSoundtrack() {
    chooseSoundtrack("");
  }

  function updateClip(id: string, patch: Partial<VideoClip>) {
    setTimeline((current) => ({
      ...current,
      clips: current.clips.map((clip) =>
        clip.id === id ? { ...clip, ...patch } : clip,
      ),
    }));
  }

  /** Add or update a keyframe at the playhead for one clip. */
  function setKeyframeAt(id: string, local: number, patch: Partial<ClipKeyframe>) {
    setTimeline((current) => ({
      ...current,
      clips: current.clips.map((clip) => {
        if (clip.id !== id) return clip;
        const time = Math.round(clamp(local, 0, clip.duration) * 100) / 100;
        const frames = [...(clip.keyframes ?? [])];
        const index = frames.findIndex((frame) => Math.abs(frame.time - time) < 0.05);
        if (index >= 0) frames[index] = { ...frames[index], ...patch, time };
        else frames.push({ time, ...patch });
        frames.sort((a, b) => a.time - b.time);
        return { ...clip, keyframes: frames.slice(0, 50) };
      }),
    }));
  }

  function removeKeyframeAt(id: string, local: number) {
    setTimeline((current) => ({
      ...current,
      clips: current.clips.map((clip) =>
        clip.id === id
          ? {
              ...clip,
              keyframes: (clip.keyframes ?? []).filter(
                (frame) => Math.abs(frame.time - local) >= 0.05,
              ),
            }
          : clip,
      ),
    }));
  }

  function updateGrade(id: string, key: keyof ClipGrade, value: number) {
    setTimeline((current) => ({
      ...current,
      clips: current.clips.map((clip) =>
        clip.id === id
          ? { ...clip, grade: { ...clip.grade, [key]: clamp(value, -1, 1) } }
          : clip,
      ),
    }));
  }

  function copyGradeToAll() {
    if (!selectedClip) return;
    const grade = { ...selectedClip.grade };
    setTimeline((current) => ({
      ...current,
      clips: current.clips.map((clip) => ({ ...clip, grade: { ...grade } })),
    }));
    setNote(`Copied the grade from “${selectedClip.name}” to all ${timeline.clips.length} clips.`);
    logEntry("artist", `Copied the grade to all ${timeline.clips.length} clips`);
  }

  function resetGrade() {
    if (!selectedClip) return;
    updateClip(selectedClip.id, { grade: { ...NEUTRAL_GRADE } });
    setNote("Clip grade reset.");
  }

  function removeClip(id: string) {
    const remaining = timeline.clips.filter((clip) => clip.id !== id);
    setTimeline((current) => ({ ...current, clips: remaining }));
    setSelectedClipId(null);
    if (remaining.length === 0) setPlaying(false);
    setNote("Clip removed.");
    logEntry("artist", "Removed a clip");
  }

  function duplicateClip(id: string) {
    const index = timeline.clips.findIndex((clip) => clip.id === id);
    const source = timeline.clips[index];
    if (!source) return;
    const copy: VideoClip = {
      ...source,
      id: uid(),
      name: `${source.name} copy`,
      grade: { ...source.grade },
    };
    setTimeline((current) => {
      const clips = [...current.clips];
      clips.splice(index + 1, 0, copy);
      return { ...current, clips };
    });
    setSelectedClipId(copy.id);
    setNote(`Duplicated “${source.name}”.`);
    logEntry("artist", "Duplicated a clip");
  }

  function moveClip(id: string, by: -1 | 1) {
    setTimeline((current) => {
      const from = current.clips.findIndex((clip) => clip.id === id);
      const to = from + by;
      if (from < 0 || to < 0 || to >= current.clips.length) return current;
      const clips = [...current.clips];
      [clips[from], clips[to]] = [clips[to], clips[from]];
      return { ...current, clips };
    });
    logEntry("artist", "Moved a clip");
  }

  function splitSelected() {
    const halves = splitClip(timeline, playhead);
    if (!halves) {
      setNote("Put the playhead inside a clip, away from its edges, to split it.");
      return;
    }
    setTimeline((current) => {
      const index = current.clips.findIndex((clip) => clip.id === halves[0].id);
      if (index < 0) return current;
      const clips = [...current.clips];
      clips.splice(index, 1, halves[0], halves[1]);
      return { ...current, clips };
    });
    setSelectedClipId(halves[1].id);
    setNote("Clip split at the playhead.");
    logEntry("artist", "Split a clip at the playhead");
  }

  async function exportVideo() {
    if (exporting) return;
    if (timeline.clips.length === 0 || total <= 0) {
      setNote("Add clips before exporting.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setNote("This browser cannot record WebM (MediaRecorder is unavailable).");
      return;
    }
    const preset =
      EXPORT_PRESETS.find((item) => item.id === exportPreset) ?? EXPORT_PRESETS[0];
    const exportTimeline = timelineForPreset(timeline, preset);
    // Record from an offscreen canvas at the chosen format, so the preview size
    // never limits the export and the document itself is not resized.
    const canvas = document.createElement("canvas");
    canvas.width = exportTimeline.width;
    canvas.height = exportTimeline.height;
    const context = canvas.getContext("2d");
    if (!context) {
      setNote("This browser cannot create the export canvas.");
      return;
    }

    setPlaying(false);
    setExporting(true);
    setExported(null);
    setNote("Recording the timeline to WebM…");

    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;
    let exportAudio: HTMLAudioElement | null = null;
    let bufferSource: AudioBufferSourceNode | null = null;
    let scheduledBuffer: {
      source: AudioBufferSourceNode;
      gain: GainNode;
      start: number;
      trim: number;
      duration: number;
      volume: number;
      fadeIn: number;
      fadeOut: number;
    } | null = null;
    try {
      stream = canvas.captureStream(exportTimeline.fps);
      const sound = timeline.soundtrack;
      const soundAsset = sound ? assetById.get(sound.assetId) : null;
      if (sound && soundAsset?.kind === "audio") {
        const AudioCtor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtor) {
          audioContext = new AudioCtor();
          void audioContext.resume().catch(() => undefined);
          const destination = audioContext.createMediaStreamDestination();
          try {
            const resp = await fetch(soundAsset.url);
            const raw = await resp.arrayBuffer();
            const decoded = await audioContext.decodeAudioData(raw);
            const src = audioContext.createBufferSource();
            src.buffer = decoded;
            const gain = audioContext.createGain();
            gain.gain.value = clamp(sound.volume, 0, 1);
            src.connect(gain).connect(destination);
            bufferSource = src;
            const maxPlayable = Math.max(0, decoded.duration - Math.max(0, sound.trim));
            scheduledBuffer = {
              source: src,
              gain,
              start: Math.max(0, sound.start),
              trim: Math.max(0, sound.trim),
              duration: Math.min(maxPlayable, Math.max(0.05, sound.duration)),
              volume: clamp(sound.volume, 0, 1),
              fadeIn: Math.max(0, sound.fadeIn ?? 0),
              fadeOut: Math.max(0, sound.fadeOut ?? 0),
            };
          } catch {
            // Fallback to HTMLAudioElement if decodeAudioData fails.
            exportAudio = new Audio(soundAsset.url);
            exportAudio.preload = "auto";
            const source = audioContext.createMediaElementSource(exportAudio);
            const gain = audioContext.createGain();
            gain.gain.value = sound.volume;
            source.connect(gain).connect(destination);
          }
          const audioTrack = destination.stream.getAudioTracks()[0];
          if (audioTrack) stream.addTrack(audioTrack);
        }
      }
      const mimeType =
        [
          "video/webm;codecs=vp9,opus",
          "video/webm;codecs=vp8,opus",
          "video/webm;codecs=vp9",
          "video/webm;codecs=vp8",
          "video/webm",
        ].find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 5_000_000,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      const stopped = new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () => reject(new Error("The WebM recorder failed."));
      });

      recorder.start(100);
      if (scheduledBuffer && audioContext && scheduledBuffer.duration > 0) {
        const t0 = audioContext.currentTime + scheduledBuffer.start;
        const tEnd = t0 + scheduledBuffer.duration;
        const g = scheduledBuffer.gain.gain;
        const vol = scheduledBuffer.volume;
        g.setValueAtTime(scheduledBuffer.fadeIn > 0 ? 0.0001 : vol, t0);
        if (scheduledBuffer.fadeIn > 0) {
          g.linearRampToValueAtTime(vol, Math.min(tEnd, t0 + scheduledBuffer.fadeIn));
        }
        if (scheduledBuffer.fadeOut > 0 && tEnd - scheduledBuffer.fadeOut > t0) {
          g.setValueAtTime(vol, tEnd - scheduledBuffer.fadeOut);
          g.linearRampToValueAtTime(0.0001, tEnd);
        }
        scheduledBuffer.source.start(t0, scheduledBuffer.trim, scheduledBuffer.duration);
      }
      const started = performance.now();
      await new Promise<void>((resolve) => {
        const tick = () => {
          const time = Math.min(total, (performance.now() - started) / 1000);
          drawTimeline(context, exportTimeline, imageCache.current, time);
          setPlayhead(time);
          if (exportAudio && exportTimeline.soundtrack) {
            const local = time - exportTimeline.soundtrack.start;
            if (local >= 0 && local < exportTimeline.soundtrack.duration) {
              const target = exportTimeline.soundtrack.trim + local;
              if (Math.abs(exportAudio.currentTime - target) > 0.25) {
                exportAudio.currentTime = target;
              }
              if (exportAudio.paused) {
                void exportAudio.play().catch(() => undefined);
              }
            } else if (!exportAudio.paused) {
              exportAudio.pause();
            }
          }
          if (time < total) {
            requestAnimationFrame(tick);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(tick);
      });
      // Give the encoder a moment to capture the final frame.
      await new Promise((resolve) => window.setTimeout(resolve, 150));
      recorder.stop();
      await Promise.race([
        stopped,
        new Promise((resolve) => window.setTimeout(resolve, 3000)),
      ]);

      const blob = new Blob(chunks, { type: mimeType || "video/webm" });
      if (blob.size === 0) throw new Error("The recorder returned an empty file.");
      const url = URL.createObjectURL(blob);
      const filename = `motive-video-${preset.id}-${Date.now()}.webm`;
      setExported({ url, filename, size: blob.size });
      publish({
        name: filename,
        kind: "video",
        url,
        origin: aiEditApplied ? "ai" : "artist",
        app: "video",
        parentId: timeline.clips[0]?.assetId,
      });
      setNote(
        `Exported ${filename} (${exportTimeline.width}×${exportTimeline.height}, ${(
          blob.size /
          1024 /
          1024
        ).toFixed(1)} MB) and published it to the shelf.`,
      );
      logEntry("artist", `Exported ${filename} to the shelf`);
    } catch (cause) {
      setNote(
        cause instanceof Error
          ? `Export failed: ${cause.message}`
          : "Export failed.",
      );
    } finally {
      try {
        bufferSource?.stop();
      } catch {
        // already stopped
      }
      exportAudio?.pause();
      if (audioContext) void audioContext.close();
      stream?.getTracks().forEach((track) => track.stop());
      setExporting(false);
    }
  }

  function addTitle() {
    const title = {
      id: uid(),
      text: "NEW TITLE",
      start:
        Math.round(Math.min(playhead, Math.max(0, total - 2)) * 100) / 100,
      duration: 2,
      size: Math.round(timeline.width * 0.075),
      color: "#F3E6D3",
      x: 0.5,
      y: 0.82,
      align: "center" as const,
      animation: "fade" as const,
    };
    setTimeline((current) => ({
      ...current,
      titles: [...current.titles, title],
    }));
    // Past the fade-in, so the new title shows in the preview.
    setPlaying(false);
    setPlayhead(Math.min(title.start + 0.3, total));
    setNote("Title added. Edit it in the Titles tab.");
  }

  function updateTitle(id: string, patch: Partial<(typeof timeline.titles)[number]>) {
    setTimeline((current) => ({
      ...current,
      titles: current.titles.map((title) =>
        title.id === id ? { ...title, ...patch } : title,
      ),
    }));
  }

  function removeTitle(id: string) {
    setTimeline((current) => ({
      ...current,
      titles: current.titles.filter((title) => title.id !== id),
    }));
  }

  function changeFormat(height: number) {
    setTimeline((current) => ({ ...current, width: 1080, height }));
    setNote(height === 1080 ? "Square 1080×1080 preview." : "Vertical 1080×1920 preview.");
  }

  const shownPlayhead = Math.min(playhead, total);
  const progress = total > 0 ? (shownPlayhead / total) * 100 : 0;

  const monitorPane = (
        <Panel
          title="Program monitor"
          subtitle={`${timeline.width}×${timeline.height} · ${timeline.fps} fps · canvas preview`}
          aside={
            <select
              aria-label="Video format"
              value={timeline.height}
              onChange={(event) => changeFormat(Number(event.target.value))}
              className={`rounded-lg border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
            >
              <option value={1080}>Square 1080×1080</option>
              <option value={1920}>Vertical 1080×1920</option>
            </select>
          }
        >
          <div className="mx-auto" style={{ maxWidth: timeline.height > timeline.width ? "min(300px, 25vh)" : "min(440px, 45vh)" }}>
            <canvas
              ref={canvasRef}
              width={timeline.width}
              height={timeline.height}
              className="block h-auto w-full rounded-lg border border-motive-wood bg-motive-bg"
              aria-label="Video preview"
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button onClick={togglePlay} disabled={total <= 0}>
              {playing ? "Pause" : "Play"}
            </Button>
            <span className="font-mono text-sm">
              {formatTime(shownPlayhead)} / {formatTime(total)}
            </span>
            <input
              aria-label="Playhead"
              type="range"
              min={0}
              max={Math.max(total, 0.01)}
              step={0.01}
              value={shownPlayhead}
              onChange={(event) => {
                setPlaying(false);
                setPlayhead(Number(event.target.value));
              }}
              className="min-w-40 flex-1 accent-motive-tangerine"
            />
          </div>
          <p className={`mt-2 text-xs ${CHROME.muted}`}>
            The canvas draws at full {timeline.width}×{timeline.height}; the browser scales it down.
          </p>
        </Panel>
  );
  const poolPane = (
          <Panel
            title="Shelf"
            subtitle="Add an image, GIF, 2D design or 3D render as a clip."
            aside={<Badge tone="mock">{addable.length} usable</Badge>}
          >
            {addable.length === 0 ? (
              <p className={`text-sm ${CHROME.muted}`}>
                Nothing to cut with yet. Import a photo above, or publish a poster from 2D or a render from 3D.
              </p>
            ) : (
              <AssetShelf assets={addable} onPick={addClip} pickLabel="Add clip" compact />
            )}
          </Panel>
  );
  const colourPane = (
          <Panel
            title="Colour"
            subtitle="Grade the selected clip, then copy the look to the whole timeline."
            aside={<Badge tone="accent">per clip</Badge>}
          >
            {timeline.clips.length === 0 ? (
              <p className={`text-sm ${CHROME.muted}`}>
                Add clips on the Edit page before grading.
              </p>
            ) : (
              <div className="space-y-4">
                <label className="block text-xs font-semibold text-motive-tangerine">
                  Clip
                  <select
                    value={selectedClip?.id ?? ""}
                    onChange={(event) => setSelectedClipId(event.target.value)}
                    className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  >
                    <option value="" disabled>
                      Select a clip
                    </option>
                    {timeline.clips.map((clip, index) => (
                      <option key={clip.id} value={clip.id}>
                        {index + 1}. {clip.name}
                      </option>
                    ))}
                  </select>
                </label>

                {selectedClip ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <GradeSlider
                        label="Exposure"
                        value={selectedClip.grade.exposure}
                        onChange={(value) => updateGrade(selectedClip.id, "exposure", value)}
                      />
                      <GradeSlider
                        label="Contrast"
                        value={selectedClip.grade.contrast}
                        onChange={(value) => updateGrade(selectedClip.id, "contrast", value)}
                      />
                      <GradeSlider
                        label="Saturation"
                        value={selectedClip.grade.saturation}
                        onChange={(value) => updateGrade(selectedClip.id, "saturation", value)}
                      />
                      <GradeSlider
                        label="Temperature"
                        value={selectedClip.grade.temperature}
                        onChange={(value) => updateGrade(selectedClip.id, "temperature", value)}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={copyGradeToAll}>Copy grade to all</Button>
                      <Button variant="secondary" onClick={resetGrade}>
                        Reset grade
                      </Button>
                    </div>
                    <p className={`text-xs ${CHROME.muted}`}>
                      Exposure, contrast, saturation and temperature are stored per clip in the timeline document.
                    </p>
                  </>
                ) : (
                  <p className={`text-sm ${CHROME.muted}`}>Select a clip to grade it.</p>
                )}
              </div>
            )}
          </Panel>
  );
  const audioPane = (
        <Panel
          title="Soundtrack"
          subtitle="Place a WAV exported from Music under the timeline. It plays with the preview and is mixed into the WebM export."
          aside={<Badge tone={soundtrack ? "accent" : "neutral"}>{soundtrack ? "1 wav" : "silent"}</Badge>}
        >
          {audioAssets.length === 0 ? (
            <p className={`text-sm ${CHROME.muted}`}>
              No audio on the shelf yet. Export a WAV from the Music app, then return here.
            </p>
          ) : (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-motive-tangerine">
                Audio asset
                <select
                  aria-label="Soundtrack asset"
                  value={soundtrack?.assetId ?? ""}
                  onChange={(event) => chooseSoundtrack(event.target.value)}
                  className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                >
                  <option value="">No soundtrack</option>
                  {audioAssets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.name}
                    </option>
                  ))}
                </select>
              </label>

              {soundtrack && soundtrackAsset ? (
                <>
                  <audio controls src={soundtrackAsset.url} className="w-full" />
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="text-xs font-semibold text-motive-tangerine">
                      Start (s)
                      <input
                        aria-label="Soundtrack start"
                        type="number"
                        min={0}
                        max={600}
                        step={0.1}
                        value={soundtrack.start}
                        onChange={(event) =>
                          updateSoundtrack({ start: clamp(Number(event.target.value), 0, 600) })
                        }
                        className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                      />
                    </label>
                    <label className="text-xs font-semibold text-motive-tangerine">
                      Trim in (s)
                      <input
                        aria-label="Soundtrack trim"
                        type="number"
                        min={0}
                        max={600}
                        step={0.1}
                        value={soundtrack.trim}
                        onChange={(event) =>
                          updateSoundtrack({ trim: clamp(Number(event.target.value), 0, 600) })
                        }
                        className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                      />
                    </label>
                    <label className="text-xs font-semibold text-motive-tangerine">
                      Play for (s)
                      <input
                        aria-label="Soundtrack duration"
                        type="number"
                        min={0.2}
                        max={600}
                        step={0.1}
                        value={soundtrack.duration}
                        onChange={(event) =>
                          updateSoundtrack({ duration: clamp(Number(event.target.value), 0.2, 600) })
                        }
                        className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                      />
                    </label>
                    <label className="text-xs font-semibold text-motive-tangerine">
                      Volume
                      <input
                        aria-label="Soundtrack volume"
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={soundtrack.volume}
                        onChange={(event) =>
                          updateSoundtrack({ volume: clamp(Number(event.target.value), 0, 1) })
                        }
                        className="mt-2 w-full accent-motive-tangerine"
                      />
                    </label>
                    <label className="text-xs font-semibold text-motive-tangerine">
                      Fade in (s)
                      <input
                        aria-label="Soundtrack fade in"
                        type="number"
                        min={0}
                        max={30}
                        step={0.1}
                        value={soundtrack.fadeIn ?? 0}
                        onChange={(event) =>
                          updateSoundtrack({ fadeIn: clamp(Number(event.target.value), 0, 30) })
                        }
                        className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                      />
                    </label>
                    <label className="text-xs font-semibold text-motive-tangerine">
                      Fade out (s)
                      <input
                        aria-label="Soundtrack fade out"
                        type="number"
                        min={0}
                        max={30}
                        step={0.1}
                        value={soundtrack.fadeOut ?? 0}
                        onChange={(event) =>
                          updateSoundtrack({ fadeOut: clamp(Number(event.target.value), 0, 30) })
                        }
                        className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                      />
                    </label>
                  </div>
                  <Button variant="secondary" onClick={removeSoundtrack}>
                    Remove soundtrack
                  </Button>
                </>
              ) : (
                <p className={`text-sm ${CHROME.muted}`}>Choose an audio asset to place it under the video.</p>
              )}
            </div>
          )}
        </Panel>
  );
  const aiPane = (
    <div className="space-y-3">
        <Copilot
          studio="video"
          document={timeline}
          validate={isTimeline}
          suggestions={[
            "Trim the first clip to two seconds and add a title",
            "Make every cut a crossfade and warm up the grade",
            "Add a closing title over the last clip",
          ]}
          onApply={applyAiEdit}
        />
        <Panel
          title="Collaboration log"
          subtitle="Who changed what. The AI never overwrites without an undo."
          aside={
            beforeAi ? (
              <Button variant="ghost" onClick={undoAiEdit}>
                Undo AI edit
              </Button>
            ) : null
          }
        >
          {log.length ? (
            <ol className="space-y-1 text-sm">
              {log.map((entry, index) => (
                <li key={`${entry.at}-${index}`} className="flex gap-2">
                  <Badge tone={entry.by === "ai" ? "accent" : "neutral"}>
                    {entry.by}
                  </Badge>
                  <span className="flex-1">{entry.text}</span>
                  <span className={CHROME.muted}>{entry.at}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={`text-sm ${CHROME.muted}`}>
              Edit by hand or ask the AI; both show up here.
            </p>
          )}
        </Panel>
    </div>
  );
  const timelinePane = (
      <Panel
        title="Timeline"
        subtitle="One video track, left to right. Select a clip to trim, split, reorder or set its transition."
        aside={
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">{timeline.clips.length} clips</Badge>
            <Badge tone="accent">{formatTime(total)}</Badge>
            {soundtrack ? <Badge tone="mock">soundtrack</Badge> : null}
          </div>
        }
      >
        <div className="flex gap-1">
          {timeline.clips.length > 0 ? (
            <div className="flex w-9 shrink-0 flex-col font-mono text-[10px] text-motive-muted" aria-hidden="true">
              <span className="h-6" />
              <span className="grid h-24 place-items-center rounded border border-motive-line bg-motive-sunken">V1</span>
              {soundtrack ? <span className="mt-1 grid h-10 place-items-center rounded border border-motive-line bg-motive-sunken">A1</span> : null}
              <span className="mt-1 grid h-8 place-items-center rounded border border-motive-line bg-motive-sunken">T1</span>
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            {timeline.clips.length > 0 ? (
            <div
              role="presentation"
              onPointerDown={scrubFrom}
              className="relative mb-1 h-5 cursor-pointer touch-none select-none border-b border-motive-line font-mono text-[9px] text-motive-muted"
              title="Click or drag the ruler to move the playhead"
            >
              {Array.from({ length: Math.floor(total) + 1 }, (_, s) => (
                <span
                  key={s}
                  style={{ left: `${total > 0 ? (s / total) * 100 : 0}%` }}
                  className="absolute bottom-0 border-l border-motive-wood pl-0.5 leading-4"
                >
                  {formatTime(s)}
                </span>
              ))}
            </div>
            ) : null}
        {timeline.clips.length === 0 ? (
          <p className={`text-sm ${CHROME.muted}`}>
            Press Import or add a picture from the media pool to start your cut.
          </p>
        ) : (
          <div className="relative">
            <div ref={clipRow} className="flex h-24 gap-1 overflow-x-auto rounded-lg border border-motive-wood bg-motive-bg p-1">
              {timeline.clips.map((clip, index) => {
                const asset = assetById.get(clip.assetId);
                return (
                  <button
                    key={clip.id}
                    type="button"
                    data-clip-id={clip.id}
                    onPointerDown={(e) => beginReorder(e, clip)}
                    onClick={() => {
                      if (!dragMoved.current) setSelectedClipId(clip.id);
                    }}
                    aria-pressed={clip.id === selectedClipId}
                    style={{
                      width: `${Math.max(8, (clip.duration / total) * 100)}%`,
                    }}
                    className={`relative min-w-14 cursor-grab touch-none select-none overflow-hidden rounded border text-left active:cursor-grabbing ${CHROME.focus} ${
                      clip.id === selectedClipId
                        ? "border-motive-tangerine ring-2 ring-motive-tangerine/40"
                        : "border-motive-wood"
                    }`}
                  >
                    {asset ? (
                      <span
                        aria-hidden="true"
                        style={{
                          backgroundImage: `url("${asset.url}")`,
                          backgroundRepeat: "repeat-x",
                          backgroundSize: "auto 100%",
                          backgroundPosition: "left center",
                        }}
                        className="absolute inset-0 opacity-75"
                      />
                    ) : null}
                    <span className="absolute inset-x-0 bottom-0 bg-motive-bg/80 px-1 py-0.5 text-[10px]">
                      {index + 1}. {clip.name} · {clip.duration.toFixed(1)}s
                    </span>
                    <span
                      aria-hidden="true"
                      data-trim-handle="in"
                      title="Drag to trim the start"
                      onPointerDown={(e) => beginTrim(e, clip, "in")}
                      className="absolute inset-y-0 left-0 z-10 w-2 cursor-ew-resize bg-motive-tangerine/0 hover:bg-motive-tangerine/70"
                    />
                    <span
                      aria-hidden="true"
                      data-trim-handle="out"
                      title="Drag to change the length"
                      onPointerDown={(e) => beginTrim(e, clip, "out")}
                      className="absolute inset-y-0 right-0 z-10 w-2 cursor-ew-resize bg-motive-tangerine/0 hover:bg-motive-tangerine/70"
                    />
                  </button>
                );
              })}
            </div>

            {soundtrack ? (
              <div className="relative mt-1 h-10 overflow-hidden rounded-lg border border-motive-wood bg-motive-bg">
                <span className={`absolute left-2 top-0.5 z-10 text-[10px] ${CHROME.muted}`}>Audio</span>
                <div
                  title={soundtrack.name}
                  style={{
                    left: `${total > 0 ? (soundtrack.start / total) * 100 : 0}%`,
                    width: `${total > 0 ? Math.max(4, (soundtrack.duration / total) * 100) : 100}%`,
                  }}
                  className="absolute bottom-0.5 top-0.5 overflow-hidden rounded border border-motive-tangerine/50 bg-motive-tangerine/15 px-1 text-[10px] text-motive-cream"
                >
                  {waveformPeaks.length > 0 ? (
                    <svg
                      viewBox={`0 0 ${waveformPeaks.length} 24`}
                      preserveAspectRatio="none"
                      aria-hidden="true"
                      className="absolute inset-0 h-full w-full opacity-75"
                    >
                      {waveformPeaks.map((peak, i) => {
                        const h = Math.max(2, peak * 22);
                        return (
                          <rect
                            key={i}
                            x={i + 0.1}
                            y={(24 - h) / 2}
                            width={0.75}
                            height={h}
                            className="fill-motive-tangerine"
                          />
                        );
                      })}
                    </svg>
                  ) : null}
                  <span className="relative z-10 truncate leading-8 drop-shadow">
                    {soundtrack.name}
                  </span>
                </div>
              </div>
            ) : null}

            <div data-title-lane className="relative mt-1 h-8 overflow-hidden rounded-lg border border-motive-wood bg-motive-bg">
              <span className={`pointer-events-none absolute left-2 top-0.5 text-[10px] ${CHROME.muted}`}>Titles</span>
              {timeline.titles.map((title) => (
                <div
                  key={title.id}
                  role="button"
                  tabIndex={0}
                  data-title-id={title.id}
                  title={`${title.text}: drag to move, drag the right edge to resize`}
                  onPointerDown={(e) => beginTitleDrag(e, title, "move")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setInspector("titles");
                  }}
                  style={{
                    left: `${total > 0 ? (title.start / total) * 100 : 0}%`,
                    width: `${total > 0 ? Math.max(4, (title.duration / total) * 100) : 100}%`,
                  }}
                  className={`absolute bottom-0.5 top-0.5 cursor-grab touch-none select-none truncate rounded bg-motive-velvet px-1 text-[10px] leading-6 text-motive-cream ${CHROME.focus}`}
                >
                  {title.text}
                  <span
                    aria-hidden="true"
                    onPointerDown={(e) => beginTitleDrag(e, title, "resize")}
                    className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-motive-tangerine/0 hover:bg-motive-tangerine/70"
                  />
                </div>
              ))}
            </div>

            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-motive-tangerine"
              style={{ left: `${progress}%` }}
              aria-hidden="true"
            />
          </div>
        )}
          </div>
        </div>
      </Panel>
  );
  const clipPane = (
    <Panel title="Clip inspector">
        {selectedClip ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-semibold text-motive-tangerine">
                Duration (s)
                <input
                  type="number"
                  min={0.2}
                  step={0.1}
                  value={selectedClip.duration}
                  onChange={(event) =>
                    updateClip(selectedClip.id, {
                      duration: clamp(Number(event.target.value), 0.2, 60),
                    })
                  }
                  className={`mt-1 block w-24 rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                />
              </label>
              <label className="text-xs font-semibold text-motive-tangerine">
                Trim in (s)
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={selectedClip.trim}
                  onChange={(event) =>
                    updateClip(selectedClip.id, {
                      trim: clamp(Number(event.target.value), 0, 60),
                    })
                  }
                  className={`mt-1 block w-24 rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                />
              </label>
              <label className="text-xs font-semibold text-motive-tangerine">
                Transition to next
                <select
                  value={selectedClip.transition}
                  disabled={!hasNextClip}
                  onChange={(event) =>
                    updateClip(selectedClip.id, {
                      transition: isTransition(event.target.value)
                        ? event.target.value
                        : "cut",
                    })
                  }
                  className={`mt-1 block rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                >
                  {TRANSITIONS.map((transition) => (
                    <option key={transition} value={transition}>
                      {TRANSITION_LABELS[transition]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-motive-tangerine">
                Fit
                <select
                  value={selectedClip.fit ?? "cover"}
                  onChange={(event) =>
                    updateClip(selectedClip.id, {
                      fit: event.target.value === "contain" ? "contain" : "cover",
                    })
                  }
                  className={`mt-1 block rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                >
                  <option value="cover">Fill frame (crop)</option>
                  <option value="contain">Whole image</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-motive-tangerine">
                Camera motion
                <select
                  value={selectedClip.motion}
                  onChange={(event) =>
                    updateClip(selectedClip.id, {
                      motion: isClipMotion(event.target.value)
                        ? event.target.value
                        : "none",
                    })
                  }
                  className={`mt-1 block rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                >
                  {CLIP_MOTIONS.map((motion) => (
                    <option key={motion} value={motion}>
                      {MOTION_LABELS[motion]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => duplicateClip(selectedClip.id)}>
                  Duplicate
                </Button>
                <Button variant="secondary" onClick={() => moveClip(selectedClip.id, -1)}>
                  Move left
                </Button>
                <Button variant="secondary" onClick={() => moveClip(selectedClip.id, 1)}>
                  Move right
                </Button>
                <Button variant="secondary" onClick={splitSelected}>
                  Split at playhead
                </Button>
                <Button variant="ghost" onClick={() => removeClip(selectedClip.id)}>
                  Remove
                </Button>
              </div>
            </div>
            <div className="rounded-lg border border-motive-wood bg-motive-bg/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-motive-tangerine">
                  Keyframes · {selectedClip.keyframes?.length ?? 0}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => removeKeyframeAt(selectedClip.id, selectedLocal)}
                    disabled={!selectedClip.keyframes?.length}
                  >
                    Remove at playhead
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => updateClip(selectedClip.id, { keyframes: [] })}
                    disabled={!selectedClip.keyframes?.length}
                  >
                    Clear
                  </Button>
                </div>
              </div>
              <p className={`mt-1 text-xs ${CHROME.muted}`}>
                Move the playhead, then change opacity or position to add a keyframe. Values
                interpolate between keyframes.
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <label className="text-xs font-semibold text-motive-tangerine">
                  Opacity {selectedFrame.opacity.toFixed(2)}
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={selectedFrame.opacity}
                    onChange={(event) =>
                      setKeyframeAt(selectedClip.id, selectedLocal, {
                        opacity: Number(event.target.value),
                      })
                    }
                    className="mt-1 w-full accent-motive-tangerine"
                  />
                </label>
                <label className="text-xs font-semibold text-motive-tangerine">
                  X {selectedFrame.x.toFixed(2)}
                  <input
                    type="range"
                    min={-0.5}
                    max={0.5}
                    step={0.01}
                    value={selectedFrame.x}
                    onChange={(event) =>
                      setKeyframeAt(selectedClip.id, selectedLocal, {
                        x: Number(event.target.value),
                      })
                    }
                    className="mt-1 w-full accent-motive-tangerine"
                  />
                </label>
                <label className="text-xs font-semibold text-motive-tangerine">
                  Y {selectedFrame.y.toFixed(2)}
                  <input
                    type="range"
                    min={-0.5}
                    max={0.5}
                    step={0.01}
                    value={selectedFrame.y}
                    onChange={(event) =>
                      setKeyframeAt(selectedClip.id, selectedLocal, {
                        y: Number(event.target.value),
                      })
                    }
                    className="mt-1 w-full accent-motive-tangerine"
                  />
                </label>
              </div>
              {selectedClip.keyframes?.length ? (
                <ul className="mt-2 space-y-1 text-xs">
                  {[...selectedClip.keyframes]
                    .sort((a, b) => a.time - b.time)
                    .map((frame, index) => (
                      <li key={`${frame.time}-${index}`} className="flex items-center gap-2">
                        <span className="font-mono">{frame.time.toFixed(2)}s</span>
                        <span className={`flex-1 ${CHROME.muted}`}>
                          opacity {(frame.opacity ?? 1).toFixed(2)} · x {(frame.x ?? 0).toFixed(2)} · y{" "}
                          {(frame.y ?? 0).toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeKeyframeAt(selectedClip.id, frame.time)}
                          className="text-motive-tangerine"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                </ul>
              ) : null}
            </div>
            <p className={`text-xs ${CHROME.muted}`}>
              {selectedClip.name} · trim starts at {selectedClip.trim.toFixed(1)}s · {selectedClip.transition}
              {hasNextClip ? "" : " · this is the last clip, so its transition is unused"}
            </p>
          </div>
        ) : (
          <p className={`mt-4 text-sm ${CHROME.muted}`}>Click a clip on the timeline to shape it.</p>
        )}
    </Panel>
  );
  const titlesPane = (
      <Panel
        title="Titles track"
        subtitle="Overlay text on the video track. Times are seconds from the start."
        aside={<Button variant="secondary" onClick={addTitle}>Add title</Button>}
      >
        {timeline.titles.length === 0 ? (
          <p className={`text-sm ${CHROME.muted}`}>No titles yet.</p>
        ) : (
          <div className="space-y-3">
            {timeline.titles.map((title, index) => (
              <div key={title.id} className="space-y-2">
                <div className="grid gap-2 sm:grid-cols-[1.6fr_.6fr_.6fr_auto]">
                <label className={`text-xs font-semibold text-motive-tangerine`}>
                  Title {index + 1}
                  <input
                    value={title.text}
                    onChange={(event) => updateTitle(title.id, { text: event.target.value })}
                    className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  />
                </label>
                <label className="text-xs font-semibold text-motive-tangerine">
                  Start (s)
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={title.start}
                    onChange={(event) =>
                      updateTitle(title.id, {
                        start: clamp(Number(event.target.value), 0, Math.max(0, total)),
                      })
                    }
                    className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  />
                </label>
                <label className="text-xs font-semibold text-motive-tangerine">
                  Duration (s)
                  <input
                    type="number"
                    min={0.2}
                    step={0.1}
                    value={title.duration}
                    onChange={(event) =>
                      updateTitle(title.id, {
                        duration: clamp(Number(event.target.value), 0.2, 60),
                      })
                    }
                    className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  />
                </label>
                <Button variant="ghost" onClick={() => removeTitle(title.id)}>
                  Remove
                </Button>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <label className="text-xs font-semibold text-motive-tangerine">
                  Size
                  <input
                    type="number"
                    min={8}
                    max={Math.round(timeline.width * 0.3)}
                    step={1}
                    value={title.size}
                    onChange={(event) =>
                      updateTitle(title.id, {
                        size: clamp(
                          Number(event.target.value),
                          8,
                          Math.round(timeline.width * 0.3),
                        ),
                      })
                    }
                    className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  />
                </label>
                <label className="text-xs font-semibold text-motive-tangerine">
                  Colour
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(title.color) ? title.color : "#F3E6D3"}
                    onChange={(event) => updateTitle(title.id, { color: event.target.value })}
                    className="mt-1 block h-8 w-full rounded-md border border-motive-wood bg-motive-bg"
                  />
                </label>
                <label className="text-xs font-semibold text-motive-tangerine">
                  Align
                  <select
                    value={title.align}
                    onChange={(event) =>
                      updateTitle(title.id, {
                        align: isTitleAlign(event.target.value)
                          ? event.target.value
                          : "center",
                      })
                    }
                    className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  >
                    {TITLE_ALIGNS.map((align) => (
                      <option key={align} value={align}>
                        {ALIGN_LABELS[align]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <label className="text-xs font-semibold text-motive-tangerine">
                  X (0–1)
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step={0.01}
                    value={title.x}
                    onChange={(event) =>
                      updateTitle(title.id, {
                        x: clamp(Number(event.target.value), 0, 1),
                      })
                    }
                    className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  />
                </label>
                <label className="text-xs font-semibold text-motive-tangerine">
                  Y (0–1)
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step={0.01}
                    value={title.y}
                    onChange={(event) =>
                      updateTitle(title.id, {
                        y: clamp(Number(event.target.value), 0, 1),
                      })
                    }
                    className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  />
                </label>
                <label className="text-xs font-semibold text-motive-tangerine">
                  Animation
                  <select
                    value={title.animation}
                    onChange={(event) =>
                      updateTitle(title.id, {
                        animation: isTitleAnimation(event.target.value)
                          ? event.target.value
                          : "fade",
                      })
                    }
                    className={`mt-1 block w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                  >
                    {TITLE_ANIMATIONS.map((animation) => (
                      <option key={animation} value={animation}>
                        {ANIMATION_LABELS[animation]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
  );
  const exportPane = (
      <Panel
        title="Export"
        subtitle="Render the timeline in realtime to WebM, publish it to the shelf and download it."
        aside={<Badge tone="accent">canvas.captureStream</Badge>}
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-motive-tangerine">
            Format
            <select
              aria-label="Export format"
              value={exportPreset}
              onChange={(event) => setExportPreset(event.target.value as ExportPresetId)}
              disabled={exporting}
              className={`mt-1 block rounded-lg border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
            >
              {EXPORT_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </label>
          <Button
            onClick={() => void exportVideo()}
            busy={exporting}
            busyLabel="Recording"
            disabled={timeline.clips.length === 0}
          >
            Export WebM
          </Button>
          {exported ? (
            <a
              href={exported.url}
              download={exported.filename}
              className={`rounded-lg bg-motive-wood px-4 py-2 text-sm font-semibold text-motive-cream ${CHROME.focus}`}
            >
              Download {exported.filename}
            </a>
          ) : null}
        </div>
        {exported ? (
          <p className={`mt-3 text-xs ${CHROME.muted}`}>
            {(exported.size / 1024 / 1024).toFixed(1)} MB · published as a video asset, parented to the first clip.
          </p>
        ) : (
          <p className={`mt-3 text-xs ${CHROME.muted}`}>
            The export plays through the timeline at {timeline.fps} fps; keep this tab visible while it records.
          </p>
        )}
      </Panel>
  );

  return (
    <div className="resolve-dark overflow-hidden rounded-xl border border-motive-line bg-motive-line text-motive-cream">
      <div className="flex items-center justify-between gap-3 bg-motive-sunken px-3 py-1.5 text-[11px] uppercase tracking-wider text-motive-muted">
        <span className="flex items-center gap-2">
          <span className="font-semibold text-motive-cream">Motive Cut</span>
          <button
            type="button"
            onClick={undo}
            disabled={undoDepth.undo === 0}
            title="Undo (Ctrl+Z)"
            className={`rounded border border-motive-line px-2 py-0.5 normal-case enabled:hover:text-motive-cream disabled:opacity-40 ${CHROME.focus}`}
          >
            ↶ Undo
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={undoDepth.redo === 0}
            title="Redo (Ctrl+Shift+Z)"
            className={`rounded border border-motive-line px-2 py-0.5 normal-case enabled:hover:text-motive-cream disabled:opacity-40 ${CHROME.focus}`}
          >
            ↷ Redo
          </button>
        </span>
        <span className="font-mono normal-case">{timeline.width}×{timeline.height} · {timeline.fps} fps · {timeline.clips.length} clips · {formatTime(total)}</span>
      </div>
      <div className="grid gap-px xl:grid-cols-[260px_minmax(0,1fr)_340px]">
        <div className="bg-motive-bg p-2 xl:max-h-[600px] xl:overflow-y-auto">
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-motive-muted">Media pool</h2>
            <label className={`cursor-pointer rounded border border-motive-wood px-2 py-0.5 text-[11px] font-semibold text-motive-tangerine hover:bg-motive-card ${CHROME.focus}`}>
              Import…
              <input
                type="file"
                accept="image/*,audio/*"
                multiple
                aria-label="Import media files"
                className="sr-only"
                onChange={(event) => {
                  importFiles(event.target.files);
                  event.target.value = "";
                }}
              />
            </label>
          </div>
          {poolPane}
        </div>
        <div className="bg-motive-bg p-2">{monitorPane}</div>
        <div className="bg-motive-bg p-2 xl:max-h-[600px] xl:overflow-y-auto">
          {page === "edit" ? (
            <>
        <div role="tablist" aria-label="Inspector" className="mb-3 flex gap-px rounded-md border border-motive-line bg-motive-line text-[11px] font-semibold uppercase tracking-wider">
          {([["clip", "Clip"], ["titles", "Titles"], ["audio", "Audio"], ["ai", "AI"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={inspector === id}
              onClick={() => setInspector(id)}
              className={`flex-1 px-2 py-1.5 ${CHROME.focus} ${inspector === id ? "bg-motive-velvet text-motive-cream" : "bg-motive-card text-motive-muted hover:text-motive-cream"}`}
            >
              {label}
            </button>
          ))}
        </div>
              {inspector === "clip" ? clipPane : null}
              {inspector === "titles" ? titlesPane : null}
              {inspector === "audio" ? audioPane : null}
              {inspector === "ai" ? aiPane : null}
            </>
          ) : page === "colour" ? (
            colourPane
          ) : (
            exportPane
          )}
        </div>
      </div>
      <div className="mt-px bg-motive-bg p-2">{timelinePane}</div>
      {note ? (
        <p role="status" className="rounded-lg border border-motive-wood bg-motive-wood/20 p-3 text-sm">
          {note}
        </p>
      ) : null}
      <nav aria-label="Video pages" className="flex justify-center gap-px bg-motive-line">
        {(
          [
            { id: "edit", label: "Edit", icon: "✂" },
            { id: "colour", label: "Colour", icon: "◐" },
            { id: "deliver", label: "Deliver", icon: "⇪" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={page === item.id}
            onClick={() => setPage(item.id)}
            className={`flex w-28 flex-col items-center gap-0.5 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider ${CHROME.focus} ${
              page === item.id ? "bg-motive-sunken text-motive-tangerine" : "bg-motive-card text-motive-muted hover:text-motive-cream"
            }`}
          >
            <span aria-hidden="true" className="text-base leading-none">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}