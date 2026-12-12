import { useEffect, useRef, useState } from "react";

import { AssetShelf } from "../../suite/AssetShelf";
import type { AppProps, SuiteAsset } from "../../suite/types";
import { Badge, Button, CHROME, Panel } from "../../components/ui";
import {
  NEUTRAL_GRADE,
  clamp,
  emptyTimeline,
  formatTime,
  splitClip,
  totalDuration,
  uid,
  type VideoClip,
  type VideoTimeline,
} from "./model";
import { drawTimeline, type ImageCache } from "./render";

const DRAWABLE = new Set(["image", "gif", "svg"]);

function isDrawable(asset: SuiteAsset): boolean {
  return DRAWABLE.has(asset.kind);
}

export default function VideoStudio({ assets }: AppProps) {
  const [timeline, setTimeline] = useState<VideoTimeline>(() =>
    emptyTimeline(1080, 1080),
  );
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [imageVersion, setImageVersion] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageCache = useRef<ImageCache>(new Map());
  const playheadRef = useRef(0);

  const total = totalDuration(timeline);
  const selectedClip =
    timeline.clips.find((clip) => clip.id === selectedClipId) ?? null;
  const assetById = new Map(assets.map((asset) => [asset.id, asset]));
  const addable = assets.filter(isDrawable);

  useEffect(() => {
    playheadRef.current = playhead;
  }, [playhead]);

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
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, total]);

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

  function addClip(asset: SuiteAsset) {
    const clip: VideoClip = {
      id: uid(),
      assetId: asset.id,
      name: asset.name,
      trim: 0,
      duration: 3,
      transition: "cut",
      grade: { ...NEUTRAL_GRADE },
    };
    setTimeline((current) => ({ ...current, clips: [...current.clips, clip] }));
    setSelectedClipId(clip.id);
    setNote(`Added “${asset.name}” to the timeline.`);
  }

  function updateClip(id: string, patch: Partial<VideoClip>) {
    setTimeline((current) => ({
      ...current,
      clips: current.clips.map((clip) =>
        clip.id === id ? { ...clip, ...patch } : clip,
      ),
    }));
  }

  function removeClip(id: string) {
    const remaining = timeline.clips.filter((clip) => clip.id !== id);
    setTimeline((current) => ({ ...current, clips: remaining }));
    setSelectedClipId(null);
    if (remaining.length === 0) setPlaying(false);
    setNote("Clip removed.");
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
  }

  function addTitle() {
    const title = {
      id: uid(),
      text: "NEW TITLE",
      start: Math.min(playhead, Math.max(0, total - 2)),
      duration: 2,
      size: Math.round(timeline.width * 0.075),
      color: "#F3E6D3",
      x: 0.5,
      y: 0.82,
    };
    setTimeline((current) => ({
      ...current,
      titles: [...current.titles, title],
    }));
    setNote("Title added. Edit it below.");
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

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr]">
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
          <div className="mx-auto" style={{ maxWidth: timeline.height > timeline.width ? 300 : 440 }}>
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

        <Panel
          title="Shelf"
          subtitle="Add an image, GIF, 2D design or 3D render as a clip."
          aside={<Badge tone="mock">{addable.length} usable</Badge>}
        >
          {addable.length === 0 ? (
            <p className={`text-sm ${CHROME.muted}`}>
              The shelf has nothing drawable yet. Publish an image from the 2D app, or a render from 3D.
            </p>
          ) : (
            <AssetShelf assets={addable} onPick={addClip} pickLabel="Add clip" />
          )}
        </Panel>
      </div>

      <Panel
        title="Timeline"
        subtitle="One video track, left to right. Select a clip to trim, split, reorder or set its transition."
        aside={
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">{timeline.clips.length} clips</Badge>
            <Badge tone="accent">{formatTime(total)}</Badge>
          </div>
        }
      >
        {timeline.clips.length === 0 ? (
          <p className={`text-sm ${CHROME.muted}`}>
            Add a clip from the shelf to start the video track.
          </p>
        ) : (
          <div className="relative">
            <div className="flex h-24 gap-1 overflow-x-auto rounded-lg border border-motive-wood bg-motive-bg p-1">
              {timeline.clips.map((clip, index) => {
                const asset = assetById.get(clip.assetId);
                return (
                  <button
                    key={clip.id}
                    type="button"
                    onClick={() => setSelectedClipId(clip.id)}
                    aria-pressed={clip.id === selectedClipId}
                    style={{
                      width: `${Math.max(8, (clip.duration / total) * 100)}%`,
                    }}
                    className={`relative min-w-14 overflow-hidden rounded border text-left ${CHROME.focus} ${
                      clip.id === selectedClipId
                        ? "border-motive-tangerine ring-2 ring-motive-tangerine/40"
                        : "border-motive-wood"
                    }`}
                  >
                    {asset ? (
                      <img
                        src={asset.url}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover opacity-60"
                      />
                    ) : null}
                    <span className="absolute inset-x-0 bottom-0 bg-motive-bg/80 px-1 py-0.5 text-[10px]">
                      {index + 1}. {clip.name} · {clip.duration.toFixed(1)}s
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative mt-1 h-8 overflow-hidden rounded-lg border border-motive-wood bg-motive-bg">
              <span className={`absolute left-2 top-0.5 text-[10px] ${CHROME.muted}`}>Titles</span>
              {timeline.titles.map((title) => (
                <span
                  key={title.id}
                  title={title.text}
                  style={{
                    left: `${total > 0 ? (title.start / total) * 100 : 0}%`,
                    width: `${total > 0 ? Math.max(4, (title.duration / total) * 100) : 100}%`,
                  }}
                  className="absolute bottom-0.5 top-0.5 truncate rounded bg-motive-velvet px-1 text-[10px] leading-6 text-motive-cream"
                >
                  {title.text}
                </span>
              ))}
            </div>

            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-motive-tangerine"
              style={{ left: `${progress}%` }}
              aria-hidden="true"
            />
          </div>
        )}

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
                  onChange={(event) =>
                    updateClip(selectedClip.id, {
                      transition: event.target.value === "crossfade" ? "crossfade" : "cut",
                    })
                  }
                  className={`mt-1 block rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
                >
                  <option value="cut">Cut</option>
                  <option value="crossfade">Crossfade (0.6s)</option>
                </select>
              </label>
              <div className="flex flex-wrap gap-2">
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
            <p className={`text-xs ${CHROME.muted}`}>
              {selectedClip.name} · trim starts at {selectedClip.trim.toFixed(1)}s · {selectedClip.transition}
            </p>
          </div>
        ) : (
          <p className={`mt-4 text-sm ${CHROME.muted}`}>Select a clip to edit it.</p>
        )}
      </Panel>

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
              <div key={title.id} className="grid gap-2 sm:grid-cols-[1.6fr_.6fr_.6fr_auto]">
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
            ))}
          </div>
        )}
      </Panel>

      {note ? (
        <p role="status" className="rounded-lg border border-motive-wood bg-motive-wood/20 p-3 text-sm">
          {note}
        </p>
      ) : null}
    </div>
  );
}
