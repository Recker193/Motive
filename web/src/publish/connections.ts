/**
 * Linked social accounts. Tokens live in this browser's localStorage only (local-first,
 * like the AI key), are sent only to the platform they belong to, and are never logged.
 * Remove a connection and its token is deleted here (revoke it on the platform too).
 */

export interface Mastodon {
  id: string;
  kind: "mastodon";
  label: string;
  instance: string;
  token: string;
  maxChars: number;
  maxMedia: number;
}

export interface Bluesky {
  id: string;
  kind: "bluesky";
  label: string;
  service: string;
  did: string;
  handle: string;
  accessJwt: string;
  refreshJwt: string;
}

export type Connection = Mastodon | Bluesky;

/** Platforms Motive cannot post to directly: it prepares the post and opens the composer. */
export interface Assisted {
  id: string;
  label: string;
  maxChars: number;
  open: (text: string) => string;
}

const enc = encodeURIComponent;

export const ASSISTED: Assisted[] = [
  { id: "x", label: "X", maxChars: 280, open: (t) => `https://x.com/intent/post?text=${enc(t)}` },
  { id: "instagram", label: "Instagram", maxChars: 2200, open: () => "https://www.instagram.com/" },
  { id: "tiktok", label: "TikTok", maxChars: 2200, open: () => "https://www.tiktok.com/upload" },
  {
    id: "linkedin",
    label: "LinkedIn",
    maxChars: 3000,
    open: (t) => `https://www.linkedin.com/feed/?shareActive=true&text=${enc(t)}`,
  },
  { id: "facebook", label: "Facebook", maxChars: 63206, open: () => "https://www.facebook.com/" },
  {
    id: "threads",
    label: "Threads",
    maxChars: 500,
    open: (t) => `https://www.threads.net/intent/post?text=${enc(t)}`,
  },
  { id: "youtube", label: "YouTube", maxChars: 5000, open: () => "https://studio.youtube.com/" },
  { id: "pinterest", label: "Pinterest", maxChars: 500, open: () => "https://www.pinterest.com/pin-builder/" },
];

const KEY = "motive.socials";

interface Stored {
  connections: Connection[];
  assisted: string[];
}

export function loadSocials(): Stored {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Stored> | null;
    const connections = (raw?.connections ?? []).filter(
      (c) => c && (c.kind === "mastodon" || c.kind === "bluesky") && typeof c.id === "string",
    );
    const known = new Set(ASSISTED.map((a) => a.id));
    return { connections, assisted: (raw?.assisted ?? []).filter((id) => known.has(id)) };
  } catch {
    return { connections: [], assisted: [] };
  }
}

export function saveSocials(state: Stored): void {
  localStorage.setItem(KEY, JSON.stringify(state));
}

/**
 * The origin of a server address the user typed, or null. HTTPS only (plain http is allowed
 * for localhost testing); no credentials in the URL.
 */
export function cleanOrigin(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
    if (url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Never let a token reach an error message, a log or the screen. */
export function scrub(message: string, ...secrets: string[]): string {
  return secrets.filter(Boolean).reduce((m, s) => m.split(s).join("[hidden]"), message);
}

export interface PostImage {
  blob: Blob;
  name: string;
  alt: string;
}
