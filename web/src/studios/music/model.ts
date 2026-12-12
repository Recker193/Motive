/** The browser half of `motive.music.v1`; keep in sync with mcp/music_core.py. */

export const MUSIC_SCHEMA = "motive.music.v1";
export const SONG_SCHEMA = "motive.music.song.v1";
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
export type InstrumentFamily = "bass" | "lead";
export type OscillatorShape = "sine" | "triangle" | "sawtooth" | "square";
export type DrumStyle = keyof typeof DRUM_STYLES;

/** One bar of sixteenth-note drum steps. The MCP server mirrors this table. */
export const DRUM_STYLES = {
  "four-on-floor": {
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
    clap: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
  },
  breakbeat: {
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat: [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 0],
    clap: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
  },
  trap: {
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat: [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1],
    clap: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
  },
} as const;

export interface InstrumentPreset {
  id: string;
  name: string;
  family: InstrumentFamily;
  oscillator: OscillatorShape;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  cutoff: number;
  resonance: number;
  gain: number;
  description: string;
  license: string;
}

/**
 * Original synthesizer patches, not samples. They are free to use and ship
 * under CC0; every one is a small oscillator/filter/envelope recipe.
 */
export const INSTRUMENTS: InstrumentPreset[] = [
  {
    id: "sub",
    name: "Sub",
    family: "bass",
    oscillator: "sine",
    attack: 0.01,
    decay: 0.38,
    sustain: 0.62,
    release: 0.24,
    cutoff: 280,
    resonance: 0.7,
    gain: 0.26,
    description: "Deep sine sub for trap and warehouse low end.",
    license: "Motive original · CC0",
  },
  {
    id: "warm",
    name: "Warm bass",
    family: "bass",
    oscillator: "triangle",
    attack: 0.012,
    decay: 0.3,
    sustain: 0.55,
    release: 0.2,
    cutoff: 640,
    resonance: 1.1,
    gain: 0.22,
    description: "Rounded triangle bass that survives phone speakers.",
    license: "Motive original · CC0",
  },
  {
    id: "upright",
    name: "Upright",
    family: "bass",
    oscillator: "triangle",
    attack: 0.008,
    decay: 0.2,
    sustain: 0.35,
    release: 0.14,
    cutoff: 920,
    resonance: 2,
    gain: 0.2,
    description: "Short, woody pluck for noir and lo-fi sections.",
    license: "Motive original · CC0",
  },
  {
    id: "acid",
    name: "Acid bass",
    family: "bass",
    oscillator: "sawtooth",
    attack: 0.005,
    decay: 0.24,
    sustain: 0.25,
    release: 0.12,
    cutoff: 1150,
    resonance: 9,
    gain: 0.16,
    description: "Resonant saw with a fast decay for arcade lines.",
    license: "Motive original · CC0",
  },
  {
    id: "saw",
    name: "Saw lead",
    family: "lead",
    oscillator: "sawtooth",
    attack: 0.01,
    decay: 0.3,
    sustain: 0.55,
    release: 0.22,
    cutoff: 2400,
    resonance: 1.2,
    gain: 0.075,
    description: "Bright, forward saw for choruses and lifts.",
    license: "Motive original · CC0",
  },
  {
    id: "glass",
    name: "Glass",
    family: "lead",
    oscillator: "sine",
    attack: 0.006,
    decay: 0.42,
    sustain: 0.25,
    release: 0.28,
    cutoff: 5200,
    resonance: 0.8,
    gain: 0.08,
    description: "Clean high sine with a long tail for smoky hooks.",
    license: "Motive original · CC0",
  },
  {
    id: "pluck",
    name: "Pluck",
    family: "lead",
    oscillator: "triangle",
    attack: 0.004,
    decay: 0.16,
    sustain: 0.05,
    release: 0.12,
    cutoff: 3200,
    resonance: 1.5,
    gain: 0.1,
    description: "Short triangle pluck for sunny, lo-fi melodies.",
    license: "Motive original · CC0",
  },
  {
    id: "square",
    name: "Square lead",
    family: "lead",
    oscillator: "square",
    attack: 0.006,
    decay: 0.22,
    sustain: 0.35,
    release: 0.16,
    cutoff: 1800,
    resonance: 2,
    gain: 0.08,
    description: "Hollow square wave for arcade and warehouse leads.",
    license: "Motive original · CC0",
  },
  {
    id: "pad",
    name: "Soft pad",
    family: "lead",
    oscillator: "sawtooth",
    attack: 0.18,
    decay: 0.8,
    sustain: 0.65,
    release: 0.6,
    cutoff: 1300,
    resonance: 1,
    gain: 0.05,
    description: "Slow filtered swell for intros and outros.",
    license: "Motive original · CC0",
  },
  {
    id: "bells",
    name: "Bells",
    family: "lead",
    oscillator: "sine",
    attack: 0.004,
    decay: 0.6,
    sustain: 0.15,
    release: 0.4,
    cutoff: 6000,
    resonance: 1,
    gain: 0.06,
    description: "High decaying bell tone for cinematic motifs.",
    license: "Motive original · CC0",
  },
];

export function instrumentPresets(family: InstrumentFamily): InstrumentPreset[] {
  return INSTRUMENTS.filter((preset) => preset.family === family);
}

export function presetFor(id: string | undefined, family: InstrumentFamily): InstrumentPreset {
  const fallback = instrumentPresets(family)[0];
  return INSTRUMENTS.find((preset) => preset.id === id && preset.family === family) ?? fallback;
}

export interface MusicTrack {
  id: string;
  name: string;
  instrument: Instrument;
  /** Bass/lead synth patch id. Drums use the fixed WebAudio kit. */
  preset?: string;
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
  theme?: string;
  source?: { kind: string; style?: string };
}

/** A playlist is played left to right; each pattern owns its tempo and key. */
export interface MusicSong {
  schema: typeof SONG_SCHEMA;
  title: string;
  patterns: MusicComposition[];
}

export interface MusicSection {
  name: string;
  bars: number;
  sparse?: boolean;
  lift?: boolean;
}

export interface MusicTheme {
  id: string;
  name: string;
  mood: string;
  tempo: number;
  key: MusicKey;
  mode: MusicMode;
  style: DrumStyle;
  bass: string;
  lead: string;
  progression: number[];
  sections: MusicSection[];
}

export const MUSIC_THEMES: MusicTheme[] = [
  {
    id: "noir",
    name: "Noir",
    mood: "smoky, late-night, cinematic",
    tempo: 84,
    key: "A",
    mode: "minor",
    style: "trap",
    bass: "upright",
    lead: "glass",
    progression: [0, 5, 3, 4],
    sections: [
      { name: "Intro", bars: 2, sparse: true },
      { name: "Groove", bars: 4 },
      { name: "Lift", bars: 2, lift: true },
    ],
  },
  {
    id: "sunrise",
    name: "Sunrise",
    mood: "open, optimistic, warm",
    tempo: 104,
    key: "C",
    mode: "major",
    style: "four-on-floor",
    bass: "warm",
    lead: "pluck",
    progression: [0, 4, 5, 3],
    sections: [
      { name: "Intro", bars: 2, sparse: true },
      { name: "Groove", bars: 4 },
      { name: "Lift", bars: 2, lift: true },
    ],
  },
  {
    id: "arcade",
    name: "Arcade",
    mood: "playful, fast, pixel-bright",
    tempo: 132,
    key: "E",
    mode: "minor",
    style: "breakbeat",
    bass: "acid",
    lead: "square",
    progression: [0, 5, 2, 4],
    sections: [
      { name: "Intro", bars: 2, sparse: true },
      { name: "Groove", bars: 4 },
      { name: "Lift", bars: 2, lift: true },
    ],
  },
  {
    id: "warehouse",
    name: "Warehouse",
    mood: "dark, driving, club",
    tempo: 128,
    key: "F#",
    mode: "phrygian",
    style: "four-on-floor",
    bass: "sub",
    lead: "saw",
    progression: [0, 1, 5, 4],
    sections: [
      { name: "Intro", bars: 2, sparse: true },
      { name: "Groove", bars: 4 },
      { name: "Lift", bars: 2, lift: true },
    ],
  },
  {
    id: "lofi",
    name: "Lo-fi",
    mood: "soft, hazy, unhurried",
    tempo: 76,
    key: "D",
    mode: "dorian",
    style: "breakbeat",
    bass: "upright",
    lead: "pluck",
    progression: [0, 5, 3, 2],
    sections: [
      { name: "Intro", bars: 2, sparse: true },
      { name: "Groove", bars: 4 },
      { name: "Lift", bars: 2, lift: true },
    ],
  },
];

export function themeById(id: string): MusicTheme {
  return MUSIC_THEMES.find((theme) => theme.id === id) ?? MUSIC_THEMES[0];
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

export function compositionSeconds(composition: MusicComposition): number {
  return totalSteps(composition) * (60 / composition.tempo / 4);
}

export function songSeconds(song: MusicSong): number {
  return song.patterns.reduce((total, pattern) => total + compositionSeconds(pattern), 0);
}

function repeat(bar: readonly number[], bars: number): number[] {
  return Array.from({ length: bars }, () => bar).flat();
}

function emptyNotes(total: number): number[] {
  return Array(total).fill(-1);
}

export interface PatternOptions {
  title: string;
  bars: number;
  tempo: number;
  key: MusicKey;
  mode: MusicMode;
  style: DrumStyle;
  bassPreset: string;
  leadPreset: string;
  progression: number[];
  theme?: string;
  sparse?: boolean;
  lift?: boolean;
}

export function makePattern(options: PatternOptions): MusicComposition {
  const total = options.bars * STEPS_PER_BAR;
  const drums = DRUM_STYLES[options.style];
  const bass = emptyNotes(total);
  const lead = emptyNotes(total);
  const leadOffsets = options.sparse
    ? ([
        [0, 0],
        [8, 4],
      ] as const)
    : ([
        [0, 0],
        [2, 2],
        [4, 4],
        [6, 2],
        [8, 5],
        [10, 4],
        [12, 2],
        [14, 0],
      ] as const);

  for (let bar = 0; bar < options.bars; bar += 1) {
    const base = bar * STEPS_PER_BAR;
    const root = options.progression[bar % options.progression.length];
    for (const step of [0, 8]) {
      bass[base + step] = scaleMidi(options.key, options.mode, root, -1);
    }
    for (const step of [4, 12]) {
      bass[base + step] = scaleMidi(options.key, options.mode, root + 2, -1);
    }
    for (const [offset, degree] of leadOffsets) {
      lead[base + offset] = scaleMidi(
        options.key,
        options.mode,
        root + degree,
        options.lift ? 1 : 0,
      );
    }
  }

  return {
    schema: MUSIC_SCHEMA,
    title: options.title,
    tempo: options.tempo,
    bars: options.bars,
    stepsPerBar: STEPS_PER_BAR,
    key: options.key,
    mode: options.mode,
    theme: options.theme,
    tracks: [
      { id: "kick", name: "Kick", instrument: "kick", steps: repeat(drums.kick, options.bars), volume: 0.9, muted: false },
      { id: "snare", name: "Snare", instrument: "snare", steps: repeat(drums.snare, options.bars), volume: 0.75, muted: false },
      { id: "hat", name: "Hat", instrument: "hat", steps: repeat(drums.hat, options.bars), volume: 0.5, muted: false },
      { id: "clap", name: "Clap", instrument: "clap", steps: repeat(drums.clap, options.bars), volume: 0.6, muted: false },
      {
        id: "bass",
        name: "Bass",
        instrument: "bass",
        preset: options.bassPreset,
        steps: Array(total).fill(0),
        notes: bass,
        volume: 0.75,
        muted: false,
      },
      {
        id: "lead",
        name: "Lead",
        instrument: "lead",
        preset: options.leadPreset,
        steps: Array(total).fill(0),
        notes: lead,
        volume: 0.5,
        muted: false,
      },
    ],
    source: { kind: "theme", style: options.style },
  };
}

export function defaultComposition(): MusicComposition {
  return makePattern({
    title: "Motive beat",
    bars: 1,
    tempo: 120,
    key: "C",
    mode: "minor",
    style: "four-on-floor",
    bassPreset: "warm",
    leadPreset: "saw",
    progression: [0, 5, 3, 4],
  });
}

export function defaultSong(): MusicSong {
  return { schema: SONG_SCHEMA, title: "Motive set", patterns: [defaultComposition()] };
}

export function composeThemeSong(id: string): MusicSong {
  const theme = themeById(id);
  const patterns = theme.sections.map((section) =>
    makePattern({
      title: `${theme.name} · ${section.name}`,
      bars: section.bars,
      tempo: theme.tempo,
      key: theme.key,
      mode: theme.mode,
      style: theme.style,
      bassPreset: theme.bass,
      leadPreset: theme.lead,
      progression: theme.progression,
      theme: theme.id,
      sparse: section.sparse,
      lift: section.lift,
    }),
  );
  return { schema: SONG_SCHEMA, title: `${theme.name} set`, patterns };
}

export function cloneComposition(composition: MusicComposition): MusicComposition {
  return {
    ...composition,
    tracks: composition.tracks.map((track) => ({
      ...track,
      steps: [...track.steps],
      notes: track.notes ? [...track.notes] : undefined,
    })),
  };
}

const INSTRUMENTS_BY_ID = new Set<Instrument>(["kick", "snare", "hat", "clap", "bass", "lead"]);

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
      INSTRUMENTS_BY_ID.has(track.instrument as Instrument) &&
      (track.preset === undefined || typeof track.preset === "string") &&
      Array.isArray(track.steps) &&
      track.steps.length === total
    );
  });
}

export function isSong(value: unknown): value is MusicSong {
  if (!value || typeof value !== "object") return false;
  const doc = value as Record<string, unknown>;
  return (
    doc.schema === SONG_SCHEMA &&
    typeof doc.title === "string" &&
    Array.isArray(doc.patterns) &&
    doc.patterns.length > 0 &&
    doc.patterns.every(isComposition)
  );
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
      preset:
        track.instrument === "bass" || track.instrument === "lead"
          ? presetFor(track.preset, track.instrument).id
          : undefined,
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

export function normaliseSong(value: MusicSong): MusicSong {
  const patterns = value.patterns
    .slice(0, 12)
    .map((pattern) => normaliseComposition(pattern));
  return {
    schema: SONG_SCHEMA,
    title: value.title || "Motive set",
    patterns: patterns.length ? patterns : [defaultComposition()],
  };
}
