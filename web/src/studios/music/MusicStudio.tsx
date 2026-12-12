import { useEffect, useRef, useState } from "react";

import { Badge, Button, CHROME, Panel } from "../../components/ui";
import type { AppProps } from "../../suite/types";
import {
  MUSIC_SCHEMA,
  ROOTS,
  SCALES,
  STEPS_PER_BAR,
  defaultComposition,
  isComposition,
  midiToName,
  normaliseComposition,
  scaleRow,
  totalSteps,
  type Instrument,
  type MusicComposition,
  type MusicKey,
  type MusicMode,
} from "./model";

const DRUM_ROWS: Instrument[] = ["kick", "snare", "hat", "clap"];
const MELODIC_ROWS: Instrument[] = ["bass", "lead"];

function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.2));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function envelope(
  ctx: BaseAudioContext,
  time: number,
  peak: number,
  attack: number,
  decay: number,
): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), time + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + attack + decay);
  return gain;
}

function playDrum(
  ctx: BaseAudioContext,
  instrument: Instrument,
  time: number,
  volume: number,
  noise: AudioBuffer,
): void {
  const level = Math.max(0.02, volume);
  if (instrument === "kick") {
    const osc = ctx.createOscillator();
    const gain = envelope(ctx, time, 0.9 * level, 0.005, 0.34);
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.28);
    osc.connect(gain).connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.4);
    return;
  }
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  if (instrument === "snare") {
    filter.type = "highpass";
    filter.frequency.value = 1400;
    gain.gain.setValueAtTime(0.24 * level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    const body = ctx.createOscillator();
    const bodyGain = envelope(ctx, time, 0.12 * level, 0.002, 0.1);
    body.type = "triangle";
    body.frequency.value = 185;
    body.connect(bodyGain).connect(ctx.destination);
    body.start(time);
    body.stop(time + 0.14);
  } else if (instrument === "hat") {
    filter.type = "highpass";
    filter.frequency.value = 7200;
    gain.gain.setValueAtTime(0.09 * level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
  } else {
    filter.type = "bandpass";
    filter.frequency.value = 1100;
    filter.Q.value = 0.7;
    gain.gain.setValueAtTime(0.2 * level, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
  }
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(time);
  source.stop(time + 0.2);
}

function playNote(
  ctx: BaseAudioContext,
  instrument: "bass" | "lead",
  midi: number,
  time: number,
  volume: number,
): void {
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = instrument === "bass" ? "triangle" : "sawtooth";
  osc.frequency.value = midiToHz(midi);
  filter.type = "lowpass";
  filter.frequency.value = instrument === "bass" ? 650 : 2400;
  const peak = (instrument === "bass" ? 0.18 : 0.075) * Math.max(0.02, volume);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(peak, time + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + (instrument === "bass" ? 0.3 : 0.2));
  osc.connect(filter).connect(gain).connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.34);
}

function playStep(
  ctx: BaseAudioContext,
  composition: MusicComposition,
  step: number,
  time: number,
  noise: AudioBuffer,
): void {
  for (const track of composition.tracks) {
    if (track.muted) continue;
    if (DRUM_ROWS.includes(track.instrument) && track.steps[step]) {
      playDrum(ctx, track.instrument, time, track.volume, noise);
    }
    if (track.instrument === "bass" || track.instrument === "lead") {
      const note = track.notes?.[step] ?? -1;
      if (note >= 0) playNote(ctx, track.instrument, note, time, track.volume);
    }
  }
}

function encodeWav(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const frames = buffer.length;
  const bytes = 44 + frames * channels * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, frames * channels * 2, true);
  let offset = 44;
  const data = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
  for (let frame = 0; frame < frames; frame += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, data[channel][frame]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([view], { type: "audio/wav" });
}

export default function MusicStudio({ publish }: AppProps) {
  const [composition, setComposition] = useState<MusicComposition>(() => defaultComposition());
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(-1);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const compositionRef = useRef(composition);

  const steps = totalSteps(composition);
  const stepSeconds = 60 / composition.tempo / 4;

  useEffect(() => {
    compositionRef.current = composition;
  }, [composition]);

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) {
      setNote("This browser has no Web Audio support.");
      return;
    }
    setPlaying(true);
  }

  useEffect(() => {
    if (!playing) return;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const noise = noiseBuffer(ctx);
    const current = compositionRef.current;
    const count = totalSteps(current);
    const duration = 60 / current.tempo / 4;
    let next = ctx.currentTime + 0.06;
    let step = 0;
    const timer = window.setInterval(() => {
      while (next < ctx.currentTime + 0.12) {
        playStep(ctx, compositionRef.current, step, next, noise);
        setPlayhead(step);
        next += duration;
        step = (step + 1) % count;
      }
    }, 25);
    return () => {
      window.clearInterval(timer);
      void ctx.close();
      setPlayhead(-1);
    };
  }, [playing]);

  function updateTrack(id: string, patch: Partial<MusicComposition["tracks"][number]>) {
    setComposition((current) => ({
      ...current,
      tracks: current.tracks.map((track) => (track.id === id ? { ...track, ...patch } : track)),
    }));
  }

  function toggleStep(id: string, step: number) {
    const track = composition.tracks.find((item) => item.id === id);
    if (!track) return;
    const next = track.steps.map((value, index) => (index === step ? (value ? 0 : 1) : value));
    updateTrack(id, { steps: next });
  }

  function toggleNote(id: string, step: number, midi: number) {
    const track = composition.tracks.find((item) => item.id === id);
    if (!track) return;
    const notes = [...(track.notes ?? Array(steps).fill(-1))];
    notes[step] = notes[step] === midi ? -1 : midi;
    updateTrack(id, { notes });
  }

  function changeBars(bars: number) {
    const nextBars = Math.max(1, Math.min(8, Math.round(bars)));
    setComposition((current) => {
      const nextSteps = nextBars * STEPS_PER_BAR;
      return {
        ...current,
        bars: nextBars,
        tracks: current.tracks.map((track) => ({
          ...track,
          steps: Array.from({ length: nextSteps }, (_, i) => track.steps[i % track.steps.length] ?? 0),
          notes:
            track.instrument === "bass" || track.instrument === "lead"
              ? Array.from({ length: nextSteps }, (_, i) => track.notes?.[i % (track.notes.length || 1)] ?? -1)
              : undefined,
        })),
      };
    });
  }

  async function importComposition(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!isComposition(parsed)) throw new Error(`Expected a ${MUSIC_SCHEMA} JSON file.`);
      setComposition(normaliseComposition(parsed));
      setNote(`Loaded “${parsed.title}” from a music MCP composition.`);
    } catch (cause) {
      setNote(cause instanceof Error ? cause.message : "Could not read that composition.");
    }
  }

  async function exportWav() {
    setExporting(true);
    setNote(null);
    try {
      const Offline = window.OfflineAudioContext;
      if (!Offline) throw new Error("This browser cannot render audio offline.");
      const current = compositionRef.current;
      const count = totalSteps(current);
      const duration = 60 / current.tempo / 4;
      const loops = 4;
      const sampleRate = 44100;
      const ctx = new Offline(
        2,
        Math.ceil((count * duration * loops + 0.5) * sampleRate),
        sampleRate,
      );
      const noise = noiseBuffer(ctx);
      for (let loop = 0; loop < loops; loop += 1) {
        for (let step = 0; step < count; step += 1) {
          playStep(ctx, current, step, loop * count * duration + step * duration, noise);
        }
      }
      const buffer = await ctx.startRendering();
      const blob = encodeWav(buffer);
      const url = URL.createObjectURL(blob);
      setExported(url);
      const file = `motive-beat-${Date.now()}.wav`;
      publish({
        name: file,
        kind: "audio",
        url,
        origin: "artist",
        app: "music",
      });
      setNote(`Rendered ${file} (${(blob.size / 1024 / 1024).toFixed(1)} MB) and published it to the shelf.`);
    } catch (cause) {
      setNote(cause instanceof Error ? cause.message : "WAV export failed.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Panel
        title="Transport"
        subtitle="A browser step sequencer wired to the same motive.music.v1 pattern an agent writes."
        aside={<Badge tone={playing ? "accent" : "neutral"}>{playing ? "playing" : "stopped"}</Badge>}
      >
        <div className="flex flex-wrap items-end gap-3">
          <Button onClick={togglePlay}>
            {playing ? "Stop" : "Play"}
          </Button>
          <label className="text-xs font-semibold text-motive-tangerine">
            BPM
            <input
              type="number"
              min={40}
              max={240}
              value={composition.tempo}
              onChange={(event) =>
                setComposition((current) => ({
                  ...current,
                  tempo: Math.max(40, Math.min(240, Number(event.target.value))),
                }))
              }
              className={`mt-1 block w-20 rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
            />
          </label>
          <label className="text-xs font-semibold text-motive-tangerine">
            Bars
            <input
              type="number"
              min={1}
              max={8}
              value={composition.bars}
              onChange={(event) => changeBars(Number(event.target.value))}
              className={`mt-1 block w-20 rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
            />
          </label>
          <label className="text-xs font-semibold text-motive-tangerine">
            Key
            <select
              value={composition.key}
              onChange={(event) =>
                setComposition((current) => ({ ...current, key: event.target.value as MusicKey }))
              }
              className={`mt-1 block rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
            >
              {Object.keys(ROOTS).map((key) => (
                <option key={key}>{key}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-motive-tangerine">
            Mode
            <select
              value={composition.mode}
              onChange={(event) =>
                setComposition((current) => ({ ...current, mode: event.target.value as MusicMode }))
              }
              className={`mt-1 block rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
            >
              {Object.keys(SCALES).map((mode) => (
                <option key={mode}>{mode}</option>
              ))}
            </select>
          </label>
          <Button variant="secondary" busy={exporting} busyLabel="Rendering" onClick={() => void exportWav()}>
            Export WAV
          </Button>
          <label className={`cursor-pointer rounded-lg bg-motive-wood px-4 py-2 text-sm font-semibold ${CHROME.focus}`}>
            Import MCP JSON
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void importComposition(file);
              }}
            />
          </label>
        </div>
        {exported ? (
          <audio controls src={exported} className="mt-4 w-full" />
        ) : null}
        {note ? (
          <p role="status" className="mt-3 text-xs">
            {note}
          </p>
        ) : null}
        <p className={`mt-2 text-xs ${CHROME.muted}`}>
          {steps} steps · {STEPS_PER_BAR} per bar · {Math.round(stepSeconds * 1000)} ms per step.
          Import the JSON saved by the `motive-music` MCP server.
        </p>
      </Panel>

      <Panel
        title="Channel rack"
        subtitle="Four drum channels. Click steps, set level, mute a channel."
      >
        <div className="space-y-2 overflow-x-auto">
          {composition.tracks
            .filter((track) => DRUM_ROWS.includes(track.instrument))
            .map((track) => (
              <div key={track.id} className="flex min-w-max items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateTrack(track.id, { muted: !track.muted })}
                  aria-pressed={track.muted}
                  className={`w-20 rounded px-2 py-1 text-left text-xs font-semibold ${CHROME.focus} ${
                    track.muted ? "bg-motive-wood/40 text-motive-cream/50" : "text-motive-cream"
                  }`}
                >
                  {track.name}
                </button>
                <input
                  aria-label={`${track.name} level`}
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={track.volume}
                  onChange={(event) => updateTrack(track.id, { volume: Number(event.target.value) })}
                  className="w-20 accent-motive-tangerine"
                />
                <div className="flex gap-1">
                  {track.steps.map((value, step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() => toggleStep(track.id, step)}
                      aria-label={`${track.name} step ${step + 1}`}
                      aria-pressed={Boolean(value)}
                      className={`relative size-6 rounded-sm border ${CHROME.focus} ${
                        value
                          ? "border-motive-tangerine bg-motive-tangerine"
                          : "border-motive-wood bg-motive-bg hover:border-motive-tangerine"
                      } ${playhead === step ? "ring-2 ring-motive-cream/80" : ""}`}
                    >
                      {step % 4 === 0 ? (
                        <span className="absolute inset-x-0 bottom-0.5 text-[8px] leading-none text-motive-bg">
                          {step + 1}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            ))}
        </div>
      </Panel>

      <Panel
        title="Piano roll"
        subtitle="One note per step. Rows follow the selected key and mode; click a cell to place or remove a note."
      >
        <div className="space-y-4 overflow-x-auto">
          {composition.tracks
            .filter((track) => MELODIC_ROWS.includes(track.instrument))
            .map((track) => {
              const octave = track.instrument === "bass" ? -1 : 0;
              const rows = scaleRow(composition.key, composition.mode, octave);
              return (
                <div key={track.id}>
                  <div className="mb-1 flex items-center gap-2">
                    <span className="w-16 text-xs font-semibold text-motive-tangerine">{track.name}</span>
                    <input
                      aria-label={`${track.name} level`}
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={track.volume}
                      onChange={(event) => updateTrack(track.id, { volume: Number(event.target.value) })}
                      className="w-20 accent-motive-tangerine"
                    />
                    <button
                      type="button"
                      onClick={() => updateTrack(track.id, { muted: !track.muted })}
                      aria-pressed={track.muted}
                      className={`rounded px-2 py-0.5 text-xs ${CHROME.focus} ${
                        track.muted ? "bg-motive-wood/40 text-motive-cream/50" : "text-motive-cream"
                      }`}
                    >
                      {track.muted ? "Muted" : "Mute"}
                    </button>
                  </div>
                  <div className="inline-grid gap-1" style={{ gridTemplateColumns: `56px repeat(${steps}, 24px)` }}>
                    {rows
                      .slice()
                      .reverse()
                      .map((midi) => (
                        <div key={midi} className="contents">
                          <span className="pr-1 text-right text-[10px] text-motive-cream/60">
                            {midiToName(midi)}
                          </span>
                          {Array.from({ length: steps }, (_, step) => (
                            <button
                              key={`${midi}-${step}`}
                              type="button"
                              onClick={() => toggleNote(track.id, step, midi)}
                              aria-label={`${track.name} ${midiToName(midi)} step ${step + 1}`}
                              aria-pressed={track.notes?.[step] === midi}
                              className={`h-5 rounded-sm border ${CHROME.focus} ${
                                track.notes?.[step] === midi
                                  ? "border-motive-tangerine bg-motive-tangerine"
                                  : "border-motive-wood/60 bg-motive-bg hover:border-motive-tangerine"
                              } ${playhead === step ? "ring-1 ring-motive-cream/60" : ""}`}
                            />
                          ))}
                        </div>
                      ))}
                  </div>
                </div>
              );
            })}
        </div>
      </Panel>
    </div>
  );
}
