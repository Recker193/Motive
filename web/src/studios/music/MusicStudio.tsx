import { useEffect, useRef, useState } from "react";

import { Badge, Button, CHROME, Panel } from "../../components/suite-ui";
import type { AppProps } from "../../suite/types";
import {
  INSTRUMENTS,
  MUSIC_SCHEMA,
  MUSIC_THEMES,
  ROOTS,
  SCALES,
  SONG_SCHEMA,
  STEPS_PER_BAR,
  cloneComposition,
  composeThemeSong,
  defaultComposition,
  defaultSong,
  instrumentPresets,
  isComposition,
  isSong,
  midiToName,
  normaliseComposition,
  normaliseSong,
  presetFor,
  scaleRow,
  songSeconds,
  themeById,
  totalSteps,
  type Instrument,
  type MusicComposition,
  type MusicKey,
  type MusicMode,
  type MusicSong,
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
  family: "bass" | "lead",
  midi: number,
  time: number,
  volume: number,
  presetId: string | undefined,
): void {
  const preset = presetFor(presetId, family);
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  const peak = preset.gain * Math.max(0.02, volume);
  const attackEnd = time + preset.attack;
  const decayEnd = attackEnd + preset.decay;
  const releaseEnd = decayEnd + preset.release;

  osc.type = preset.oscillator;
  osc.frequency.value = midiToHz(midi);
  filter.type = "lowpass";
  filter.frequency.value = preset.cutoff;
  filter.Q.value = preset.resonance;

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), attackEnd);
  gain.gain.exponentialRampToValueAtTime(
    Math.max(0.0002, peak * preset.sustain),
    decayEnd,
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);

  osc.connect(filter).connect(gain).connect(ctx.destination);
  osc.start(time);
  osc.stop(releaseEnd + 0.03);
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
      if (note >= 0) {
        playNote(ctx, track.instrument, note, time, track.volume, track.preset);
      }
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

function formatSeconds(seconds: number): string {
  return `${Math.max(0, seconds).toFixed(1)}s`;
}

export default function MusicStudio({ publish }: AppProps) {
  const [song, setSong] = useState<MusicSong>(() => defaultSong());
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState<{ pattern: number; step: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [themeChoice, setThemeChoice] = useState(MUSIC_THEMES[0].id);
  const songRef = useRef(song);

  const active = Math.min(activeIndex, song.patterns.length - 1);
  const composition = song.patterns[active];
  const steps = totalSteps(composition);
  const stepSeconds = 60 / composition.tempo / 4;
  const totalSeconds = songSeconds(song);

  useEffect(() => {
    songRef.current = song;
  }, [song]);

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
    const current = songRef.current;
    const schedule = current.patterns.flatMap((pattern, patternIndex) => {
      const duration = 60 / pattern.tempo / 4;
      return Array.from({ length: totalSteps(pattern) }, (_, step) => ({
        pattern: patternIndex,
        step,
        duration,
      }));
    });
    if (!schedule.length) return;

    let next = ctx.currentTime + 0.06;
    let cursor = 0;
    const timer = window.setInterval(() => {
      while (next < ctx.currentTime + 0.12) {
        const event = schedule[cursor];
        playStep(ctx, current.patterns[event.pattern], event.step, next, noise);
        setPlayhead({ pattern: event.pattern, step: event.step });
        next += event.duration;
        cursor = (cursor + 1) % schedule.length;
      }
    }, 25);
    return () => {
      window.clearInterval(timer);
      void ctx.close();
      setPlayhead(null);
    };
  }, [playing]);

  function editComposition(updater: (current: MusicComposition) => MusicComposition) {
    setSong((current) => {
      const index = Math.min(active, current.patterns.length - 1);
      return {
        ...current,
        patterns: current.patterns.map((pattern, i) =>
          i === index ? updater(pattern) : pattern,
        ),
      };
    });
  }

  function updateTrack(id: string, patch: Partial<MusicComposition["tracks"][number]>) {
    editComposition((current) => ({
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
    editComposition((current) => {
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

  function updatePatternTitle(index: number, title: string) {
    setSong((current) => ({
      ...current,
      patterns: current.patterns.map((pattern, i) => (i === index ? { ...pattern, title } : pattern)),
    }));
  }

  function duplicatePattern() {
    const copy = cloneComposition(composition);
    copy.title = `${composition.title} copy`;
    const at = active + 1;
    setSong((current) => {
      const patterns = [...current.patterns];
      patterns.splice(at, 0, copy);
      return { ...current, patterns };
    });
    setActiveIndex(at);
    setPlaying(false);
    setNote(`Duplicated “${composition.title}”.`);
  }

  function addPattern() {
    const blank = {
      ...defaultComposition(),
      title: `Pattern ${song.patterns.length + 1}`,
      tempo: composition.tempo,
      key: composition.key,
      mode: composition.mode,
    };
    const at = active + 1;
    setSong((current) => {
      const patterns = [...current.patterns];
      patterns.splice(at, 0, blank);
      return { ...current, patterns };
    });
    setActiveIndex(at);
    setPlaying(false);
    setNote("Added a new pattern after the current one.");
  }

  function removePattern(index: number) {
    if (song.patterns.length <= 1) {
      setNote("A playlist needs at least one pattern.");
      return;
    }
    setSong((current) => ({
      ...current,
      patterns: current.patterns.filter((_, i) => i !== index),
    }));
    setPlaying(false);
    setActiveIndex((current) => {
      if (current > index) return current - 1;
      if (current === index) return Math.max(0, index - 1);
      return current;
    });
    setNote("Pattern removed from the playlist.");
  }

  function movePattern(index: number, direction: -1 | 1) {
    const to = index + direction;
    if (to < 0 || to >= song.patterns.length) return;
    setSong((current) => {
      const patterns = [...current.patterns];
      [patterns[index], patterns[to]] = [patterns[to], patterns[index]];
      return { ...current, patterns };
    });
    setActiveIndex((current) => {
      if (current === index) return to;
      if (current === to) return index;
      return current;
    });
    setNote("Playlist order updated.");
  }

  function generateTheme() {
    const theme = themeById(themeChoice);
    setSong(composeThemeSong(theme.id));
    setActiveIndex(0);
    setPlaying(false);
    setNote(`Generated the “${theme.name}” set: ${theme.mood}.`);
  }

  function applyPreset(family: "bass" | "lead", presetId: string) {
    const track = composition.tracks.find((item) => item.instrument === family);
    if (!track) return;
    updateTrack(track.id, { preset: presetId });
    setNote(`Applied ${presetFor(presetId, family).name} to ${track.name}.`);
  }

  async function importComposition(file: File | undefined) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (isSong(parsed)) {
        setSong(normaliseSong(parsed));
        setActiveIndex(0);
        setPlaying(false);
        setNote(`Loaded the “${parsed.title}” playlist from a music MCP song.`);
        return;
      }
      if (!isComposition(parsed)) {
        throw new Error(`Expected a ${MUSIC_SCHEMA} composition or ${SONG_SCHEMA} playlist.`);
      }
      setSong({
        schema: SONG_SCHEMA,
        title: parsed.title,
        patterns: [normaliseComposition(parsed)],
      });
      setActiveIndex(0);
      setPlaying(false);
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
      const current = songRef.current;
      const events: { pattern: number; step: number; time: number }[] = [];
      let seconds = 0;
      for (const [patternIndex, pattern] of current.patterns.entries()) {
        const duration = 60 / pattern.tempo / 4;
        for (let step = 0; step < totalSteps(pattern); step += 1) {
          events.push({ pattern: patternIndex, step, time: seconds });
          seconds += duration;
        }
      }
      const sampleRate = 44100;
      const ctx = new Offline(2, Math.ceil((seconds + 0.5) * sampleRate), sampleRate);
      const noise = noiseBuffer(ctx);
      for (const event of events) {
        playStep(ctx, current.patterns[event.pattern], event.step, event.time, noise);
      }
      const buffer = await ctx.startRendering();
      const blob = encodeWav(buffer);
      const url = URL.createObjectURL(blob);
      setExported(url);
      const slug =
        current.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 36) || "beat";
      const file = `motive-${slug}-${Date.now()}.wav`;
      publish({
        name: file,
        kind: "audio",
        url,
        origin: "artist",
        app: "music",
      });
      setNote(
        `Rendered ${file} (${formatSeconds(seconds)}, ${(blob.size / 1024 / 1024).toFixed(1)} MB) and published it to the shelf.`,
      );
    } catch (cause) {
      setNote(cause instanceof Error ? cause.message : "WAV export failed.");
    } finally {
      setExporting(false);
    }
  }

  const playingPattern =
    playhead && song.patterns[playhead.pattern] ? song.patterns[playhead.pattern].title : null;

  return (
    <div className="space-y-6">
      <Panel
        title="Transport"
        subtitle="A browser arranger for motive.music.v1 patterns and playlists, wired to the motive-music MCP server."
        aside={<Badge tone={playing ? "accent" : "neutral"}>{playing ? "playing" : "stopped"}</Badge>}
      >
        <div className="flex flex-wrap items-end gap-3">
          <Button onClick={togglePlay}>{playing ? "Stop" : "Play"}</Button>
          <label className="text-xs font-semibold text-motive-tangerine">
            BPM
            <input
              type="number"
              min={40}
              max={240}
              value={composition.tempo}
              onChange={(event) =>
                editComposition((current) => ({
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
                editComposition((current) => ({ ...current, key: event.target.value as MusicKey }))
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
                editComposition((current) => ({ ...current, mode: event.target.value as MusicMode }))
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
        {exported ? <audio controls src={exported} className="mt-4 w-full" /> : null}
        {note ? (
          <p role="status" className="mt-3 text-xs">
            {note}
          </p>
        ) : null}
        <p className={`mt-2 text-xs ${CHROME.muted}`}>
          {song.patterns.length} pattern{song.patterns.length === 1 ? "" : "s"} · {formatSeconds(totalSeconds)} total ·{" "}
          {steps} steps in this pattern · {Math.round(stepSeconds * 1000)} ms per step.
          {playingPattern ? ` Playing “${playingPattern}”.` : ""}
        </p>
      </Panel>

      <Panel
        title="Playlist"
        subtitle="Patterns play left to right. Click one to edit it; duplicate a pattern for repeats, then export the whole set."
        aside={
          <Badge tone="accent">
            {song.patterns.length} pattern{song.patterns.length === 1 ? "" : "s"}
          </Badge>
        }
      >
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-motive-tangerine">
            Theme starter
            <select
              value={themeChoice}
              onChange={(event) => setThemeChoice(event.target.value)}
              className={`mt-1 block rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
            >
              {MUSIC_THEMES.map((theme) => (
                <option key={theme.id} value={theme.id}>
                  {theme.name} — {theme.mood}
                </option>
              ))}
            </select>
          </label>
          <Button onClick={generateTheme}>Generate theme</Button>
          <Button variant="secondary" onClick={duplicatePattern}>
            Duplicate pattern
          </Button>
          <Button variant="secondary" onClick={addPattern}>
            New pattern
          </Button>
        </div>
        <p className={`mt-2 text-xs ${CHROME.muted}`}>
          The theme starter replaces the playlist with intro, groove and lift patterns using the theme's key, tempo and instrument patches.
        </p>

        <div className="mt-4 space-y-2">
          {song.patterns.map((pattern, index) => (
            <div
              key={index}
              className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 ${
                index === active ? "border-motive-tangerine bg-motive-velvet" : "border-motive-wood"
              }`}
            >
              <button
                type="button"
                aria-pressed={index === active}
                onClick={() => setActiveIndex(index)}
                className={`size-8 rounded-md text-sm font-bold ${CHROME.focus} ${
                  index === active
                    ? "bg-motive-tangerine text-motive-bg"
                    : "bg-motive-wood text-motive-cream"
                }`}
              >
                {index + 1}
              </button>
              <input
                aria-label={`Pattern ${index + 1} title`}
                value={pattern.title}
                onChange={(event) => updatePatternTitle(index, event.target.value)}
                className={`min-w-40 flex-1 rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`}
              />
              <span className={`text-xs ${CHROME.muted}`}>
                {pattern.bars} bars · {pattern.tempo} BPM · {pattern.key} {pattern.mode}
              </span>
              <Button
                variant="ghost"
                aria-label={`Move pattern ${index + 1} up`}
                onClick={() => movePattern(index, -1)}
                disabled={index === 0}
              >
                ↑
              </Button>
              <Button
                variant="ghost"
                aria-label={`Move pattern ${index + 1} down`}
                onClick={() => movePattern(index, 1)}
                disabled={index === song.patterns.length - 1}
              >
                ↓
              </Button>
              <Button
                variant="ghost"
                aria-label={`Remove pattern ${index + 1}`}
                onClick={() => removePattern(index)}
                disabled={song.patterns.length <= 1}
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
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
                      } ${
                        playing && playhead?.pattern === active && playhead.step === step
                          ? "ring-2 ring-motive-cream/80"
                          : ""
                      }`}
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
              const family = track.instrument === "bass" ? "bass" : "lead";
              const octave = family === "bass" ? -1 : 0;
              const rows = scaleRow(composition.key, composition.mode, octave);
              return (
                <div key={track.id}>
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="w-16 text-xs font-semibold text-motive-tangerine">{track.name}</span>
                    <label className="text-[10px] text-motive-cream/60">
                      Instrument
                      <select
                        aria-label={`${track.name} instrument`}
                        value={presetFor(track.preset, family).id}
                        onChange={(event) => updateTrack(track.id, { preset: event.target.value })}
                        className={`mt-1 block rounded-md border border-motive-wood bg-motive-bg px-2 py-0.5 text-xs text-motive-cream ${CHROME.focus}`}
                      >
                        {instrumentPresets(family).map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.name}
                          </option>
                        ))}
                      </select>
                    </label>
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
                              } ${
                                playing && playhead?.pattern === active && playhead.step === step
                                  ? "ring-1 ring-motive-cream/60"
                                  : ""
                              }`}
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

      <Panel
        title="Free instrument library"
        subtitle="Original WebAudio synth patches. No samples, no downloads; every patch is CC0 and available through the MCP server too."
        aside={<Badge tone="accent">{INSTRUMENTS.length} patches</Badge>}
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {INSTRUMENTS.map((preset) => (
            <div key={preset.id} className="rounded-lg border border-motive-wood bg-motive-bg/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-motive-cream">{preset.name}</span>
                <Badge tone={preset.family === "bass" ? "neutral" : "accent"}>{preset.family}</Badge>
              </div>
              <p className={`mt-1 text-xs ${CHROME.muted}`}>{preset.description}</p>
              <p className="mt-1 text-[10px] text-motive-cream/50">{preset.license}</p>
              <Button
                variant="secondary"
                onClick={() => applyPreset(preset.family, preset.id)}
                disabled={!composition.tracks.some((track) => track.instrument === preset.family)}
              >
                Use for {preset.family}
              </Button>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
