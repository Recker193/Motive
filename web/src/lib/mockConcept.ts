/** Deterministic, clearly-labelled stand-in for the future concept endpoint. */

export interface Concept {
  title: string;
  moodWords: [string, string, string];
  composition: string;
  colorDirection: string;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "into",
  "about",
  "over",
  "under",
  "a",
  "an",
  "of",
  "to",
  "in",
  "on",
  "at",
  "is",
  "are",
  "be",
  "it",
  "its",
  "my",
  "our",
  "your",
  "their",
  "we",
  "you",
  "they",
  "make",
  "create",
  "build",
  "some",
  "very",
]);

const MOODS = [
  "moody",
  "electric",
  "sultry",
  "bold",
  "hushed",
  "graphic",
  "velvet",
  "restless",
  "cinematic",
  "raw",
  "smoky",
  "bright",
];

const COMPOSITIONS = [
  "Off-centre title on the lower third, a large image block bleeding off the top-right, one thin rule as an anchor.",
  "Wide top image band, a stacked title bottom-left, one accent bar separating title from credits.",
  "Centred image mass with a short left-aligned title block and generous dark margins.",
  "Diagonal image crop in the upper half, title tight to the left edge, accent rule underneath.",
  "Full-bleed image on the right half, title bottom-left, one accent line for rhythm.",
];

const COLOR_DIRECTIONS = [
  "Near-black canvas, one hot magenta accent, off-white type.",
  "Deep indigo ground, electric violet and cyan light, warm white title.",
  "Charcoal ground, amber and rust accents, cream type.",
  "Dark teal ground, acid green highlight, paper-white title.",
  "Ink-blue ground, coral accent and pale yellow rule.",
];

/** FNV-1a: tiny, stable across browsers, good enough to spread inputs. */
function hash(input: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    value ^= input.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

function titleFromBrief(brief: string): string {
  const words = brief
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
  const picked = words.slice(0, 3);
  if (picked.length === 0) {
    return "UNTITLED STUDY";
  }
  const title = picked.join(" ").toUpperCase();
  return title.length > 28 ? title.slice(0, 28).trim() : title;
}

/**
 * Same brief always gives the same concept: no randomness, no network.
 * The UI labels the result "AI concept (mock)" and every field is editable.
 */
export function conceptFromBrief(brief: string): Concept {
  const normalised = brief.trim().toLowerCase() || "untitled brief";
  const seed = hash(normalised);
  const first = seed % MOODS.length;
  const second = (first + 3 + (seed % 4)) % MOODS.length;
  const third = (second + 3 + ((seed >>> 3) % 4)) % MOODS.length;

  return {
    title: titleFromBrief(normalised),
    moodWords: [MOODS[first], MOODS[second], MOODS[third]],
    composition: COMPOSITIONS[(seed >>> 5) % COMPOSITIONS.length],
    colorDirection: COLOR_DIRECTIONS[(seed >>> 9) % COLOR_DIRECTIONS.length],
  };
}

/** Prompt handed to the (mock) image generator in step 3. */
export function conceptToPrompt(concept: Concept): string {
  return [
    concept.title,
    `Mood: ${concept.moodWords.join(", ")}.`,
    concept.composition,
    `Colour direction: ${concept.colorDirection}`,
  ].join(" ");
}
