/** The browser half of `motive.music.v1`; keep in sync with mcp/music_core.py. */

export const MUSIC_SCHEMA = "motive.music.v1";
export const STEPS_PER_BAR = 16;

export const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
} as const;

export const ROOTS = {
  C: 60,
  "C#": 61,
  D: 62,
  "D#": 63,
  E: 64,
  F: 65,
  "F#": 66,
  G: 67,
  "G#": 68,
  A: 69,
  "A#": 70,
  B: 71,
} as const;

export type MusicMode = keyof typeof SCALES;
export type MusicKey = keyof typeof ROOTS;
export type Instrument = "kick" | "snare" | "hat" | "clap" | "bass" | "lead";

export interface MusicTrack {
  id: string;
  name: string;
  instrument: Instrument;
  steps: number[];
  notes?: number[];
  volume: number;
  muted: boolean;
}

export interface MusicComposition {
  schema: typeof MUSIC_SCHEMA;
  title: string;
  tempo: number;
  bars: number;
  stepsPerBar: number;
  key: MusicKey;
  mode: MusicMode;
  tracks: MusicTrack[];
  source?: { kind: string; style?: string };
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function midiToName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

export function scaleMidi(
  key: MusicKey,
  mode: MusicMode,
  degree: number,
  octave = 0,
): number {
  const intervals = SCALES[mode];
  const base = ROOTS[key];
  const shift = Math.floor(degree / intervals.length);
  const index = ((degree % intervals.length) + intervals.length) % intervals.length;
  return base + intervals[index] + (shift + octave) * 12;
}

export function scaleRow(key: MusicKey, mode: MusicMode, octave: number): number[] {
  return Array.from({ length: 8 }, (_, degree) => scaleMidi(key, mode, degree, octave));
}

export function totalSteps(composition: MusicComposition): number {
  return composition.bars * composition.stepsPerBar;
}

function drumSteps(bar: number[], bars: number): number[] {
  return Array.from({ length: bars }, () => bar).flat();
}

function emptyNotes(total: number): number[] {
  return Array(total).fill(-1);
}

export function defaultComposition(): MusicComposition {
  const bars = 1;
  const total = bars * STEPS_PER_BAR;
  const kick = drumSteps([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], bars);
  const snare = drumSteps([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], bars);
  const hat = drumSteps([1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1], bars);
  const clap = drumSteps([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], bars);
  const bass = emptyNotes(total);
  const lead = emptyNotes(total);
  for (const step of [0, 4, 8, 12]) bass[step] = scaleMidi("C", "minor", 0, -1);
  for (const [step, degree] of [
    [0, 0],
    [2, 2],
    [4, 4],
    [6, 2],
    [8, 5],
    [10, 4],
    [12, 2],
    [14, 0],
  ] as const) {
    lead[step] = scaleMidi("C", "minor", degree, 0);
  }
  return {
    schema: MUSIC_SCHEMA,
    title: "Motive beat",
    tempo: 120,
    bars,
    stepsPerBar: STEPS_PER_BAR,
    key: "C",
    mode: "minor",
    tracks: [
      { id: "kick", name: "Kick", instrument: "kick", steps: kick, volume: 0.9, muted: false },
      { id: "snare", name: "Snare", instrument: "snare", steps: snare, volume: 0.75, muted: false },
      { id: "hat", name: "Hat", instrument: "hat", steps: hat, volume: 0.5, muted: false },
      { id: "clap", name: "Clap", instrument: "clap", steps: clap, volume: 0.6, muted: false },
      { id: "bass", name: "Bass", instrument: "bass", steps: Array(total).fill(0), notes: bass, volume: 0.75, muted: false },
      { id: "lead", name: "Lead", instrument: "lead", steps: Array(total).fill(0), notes: lead, volume: 0.5, muted: false },
    ],
  };
}

const INSTRUMENTS = new Set<Instrument>(["kick", "snare", "hat", "clap", "bass", "lead"]);

/** Shape check for MCP JSON and imported files; values are clamped after. */
export function isComposition(value: unknown): value is MusicComposition {
  if (!value || typeof value !== "object") return false;
  const doc = value as Record<string, unknown>;
  if (doc.schema !== MUSIC_SCHEMA) return false;
  if (typeof doc.tempo !== "number" || typeof doc.bars !== "number") return false;
  if (typeof doc.stepsPerBar !== "number") return false;
  if (typeof doc.key !== "string" || !(doc.key in ROOTS)) return false;
  if (typeof doc.mode !== "string" || !(doc.mode in SCALES)) return false;
  if (!Array.isArray(doc.tracks)) return false;
  const total = Math.max(1, Math.min(8, Math.round(doc.bars))) * STEPS_PER_BAR;
  return doc.tracks.every((item) => {
    if (!item || typeof item !== "object") return false;
    const track = item as Record<string, unknown>;
    return (
      typeof track.id === "string" &&
      typeof track.name === "string" &&
      INSTRUMENTS.has(track.instrument as Instrument) &&
      Array.isArray(track.steps) &&
      track.steps.length === total
    );
  });
}

export function normaliseComposition(value: MusicComposition): MusicComposition {
  const bars = Math.max(1, Math.min(8, Math.round(value.bars)));
  const total = bars * STEPS_PER_BAR;
  return {
    ...value,
    tempo: Math.max(40, Math.min(240, Math.round(value.tempo))),
    bars,
    stepsPerBar: STEPS_PER_BAR,
    tracks: value.tracks.map((track) => ({
      ...track,
      steps: Array.from({ length: total }, (_, i) => (track.steps[i] ? 1 : 0)),
      notes:
        track.instrument === "bass" || track.instrument === "lead"
          ? Array.from({ length: total }, (_, i) => {
              const note = track.notes?.[i] ?? -1;
              return Number.isFinite(note) && note >= 0 ? Math.round(note) : -1;
            })
          : undefined,
      volume: Math.max(0, Math.min(1, track.volume ?? 0.7)),
      muted: Boolean(track.muted),
    })),
  };
}
