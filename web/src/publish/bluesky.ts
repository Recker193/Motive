import { cleanOrigin, scrub, type Bluesky, type PostImage } from "./connections";
import { fitUnder } from "./image";

const DEFAULT_SERVICE = "https://bsky.social";
const MAX_IMAGE_BYTES = 950_000; // the limit is 1,000,000
export const BLUESKY_MAX_CHARS = 300;

interface Session {
  accessJwt: string;
  refreshJwt: string;
  did: string;
  handle: string;
}

async function readError(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  return `${res.status}${body.message || body.error ? `: ${body.message ?? body.error}` : ""}`;
}

/** The app password is used once to open a session and is never stored. */
export async function linkBluesky(handle: string, appPassword: string, serviceInput: string): Promise<Bluesky> {
  const service = cleanOrigin(serviceInput || DEFAULT_SERVICE);
  if (!service) throw new Error("The server address must be https.");
  if (!handle.trim() || !appPassword.trim()) throw new Error("Enter your handle and an app password.");
  let res: Response;
  try {
    res = await fetch(`${service}/xrpc/com.atproto.server.createSession`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: handle.trim().replace(/^@/, ""), password: appPassword.trim() }),
    });
  } catch {
    throw new Error(`Could not reach ${service}.`);
  }
  if (!res.ok) throw new Error(`Bluesky did not accept these details (${await readError(res)}).`);
  const s = (await res.json()) as Session;
  return {
    id: crypto.randomUUID(),
    kind: "bluesky",
    label: `@${s.handle}`,
    service,
    did: s.did,
    handle: s.handle,
    accessJwt: s.accessJwt,
    refreshJwt: s.refreshJwt,
  };
}

/** Text positions are UTF-8 byte offsets in the Bluesky record format. */
function facets(text: string) {
  const bytes = new TextEncoder();
  const out: unknown[] = [];
  const at = (index: number) => bytes.encode(text.slice(0, index)).length;
  for (const m of text.matchAll(/(^|\s)(#[\p{L}\p{N}_]{1,64})/gu)) {
    const start = (m.index ?? 0) + m[1].length;
    out.push({
      index: { byteStart: at(start), byteEnd: at(start + m[2].length) },
      features: [{ $type: "app.bsky.richtext.facet#tag", tag: m[2].slice(1) }],
    });
  }
  for (const m of text.matchAll(/https?:\/\/[^\s]+/g)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, "");
    const start = m.index ?? 0;
    out.push({
      index: { byteStart: at(start), byteEnd: at(start + url.length) },
      features: [{ $type: "app.bsky.richtext.facet#link", uri: url }],
    });
  }
  return out;
}

export function blueskyLength(text: string): number {
  return [...new Intl.Segmenter().segment(text)].length;
}

export async function postBluesky(
  start: Bluesky,
  post: { text: string; images: PostImage[] },
  onSession: (next: Bluesky) => void,
): Promise<{ url: string }> {
  let c = start;
  const secrets = () => [c.accessJwt, c.refreshJwt];

  async function api(path: string, init: RequestInit, retry = true): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(`${c.service}/xrpc/${path}`, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${c.accessJwt}` },
      });
    } catch {
      throw new Error(`Could not reach ${c.service}.`);
    }
    if (res.status === 400 || res.status === 401) {
      const body = (await res.clone().json().catch(() => ({}))) as { error?: string };
      if (retry && body.error === "ExpiredToken") {
        const fresh = await fetch(`${c.service}/xrpc/com.atproto.server.refreshSession`, {
          method: "POST",
          headers: { Authorization: `Bearer ${c.refreshJwt}` },
        });
        if (!fresh.ok) throw new Error("The Bluesky session expired. Link the account again.");
        const s = (await fresh.json()) as Session;
        c = { ...c, accessJwt: s.accessJwt, refreshJwt: s.refreshJwt };
        onSession(c);
        return api(path, init, false);
      }
    }
    return res;
  }

  try {
    const embedImages: unknown[] = [];
    for (const image of post.images) {
      const blob = await fitUnder(image.blob, MAX_IMAGE_BYTES);
      const up = await api("com.atproto.repo.uploadBlob", {
        method: "POST",
        headers: { "Content-Type": blob.type || "image/jpeg" },
        body: blob,
      });
      if (!up.ok) throw new Error(`Image upload failed (${await readError(up)}).`);
      const { blob: ref } = (await up.json()) as { blob: unknown };
      embedImages.push({ alt: image.alt.trim(), image: ref });
    }
    const record: Record<string, unknown> = {
      $type: "app.bsky.feed.post",
      text: post.text,
      createdAt: new Date().toISOString(),
    };
    const f = facets(post.text);
    if (f.length) record.facets = f;
    if (embedImages.length) record.embed = { $type: "app.bsky.embed.images", images: embedImages };
    const res = await api("com.atproto.repo.createRecord", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repo: c.did, collection: "app.bsky.feed.post", record }),
    });
    if (!res.ok) throw new Error(`Posting failed (${await readError(res)}).`);
    const { uri } = (await res.json()) as { uri: string };
    return { url: `https://bsky.app/profile/${c.handle}/post/${uri.split("/").pop()}` };
  } catch (cause) {
    throw new Error(scrub(cause instanceof Error ? cause.message : "Posting failed.", ...secrets()), { cause });
  }
}
