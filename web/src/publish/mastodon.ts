import { cleanOrigin, scrub, type Mastodon, type PostImage } from "./connections";

export type Visibility = "public" | "unlisted" | "private";

async function readError(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return `${res.status}${body.error ? `: ${body.error}` : ""}`;
}

async function call(instance: string, token: string, path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${instance}${path}`, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    });
  } catch (cause) {
    throw new Error(
      scrub(`Could not reach ${instance} (${cause instanceof Error ? cause.message : "network error"}).`, token),
      { cause },
    );
  }
  return res;
}

/** Check the token and read the instance limits. The token is only kept if it works. */
export async function linkMastodon(instanceInput: string, token: string): Promise<Mastodon> {
  const instance = cleanOrigin(instanceInput);
  if (!instance) throw new Error("Enter the instance address, e.g. mastodon.social (https only).");
  if (!token.trim()) throw new Error("Paste an access token.");
  const res = await call(instance, token.trim(), "/api/v1/accounts/verify_credentials");
  if (!res.ok) throw new Error(`The instance did not accept this token (${await readError(res)}).`);
  const me = (await res.json()) as { acct?: string; username?: string };
  let maxChars = 500;
  let maxMedia = 4;
  try {
    const info = (await (await fetch(`${instance}/api/v2/instance`)).json()) as {
      configuration?: { statuses?: { max_characters?: number; max_media_attachments?: number } };
    };
    maxChars = info.configuration?.statuses?.max_characters ?? maxChars;
    maxMedia = info.configuration?.statuses?.max_media_attachments ?? maxMedia;
  } catch {
    /* keep the defaults */
  }
  const host = new URL(instance).host;
  return {
    id: crypto.randomUUID(),
    kind: "mastodon",
    label: `@${me.acct ?? me.username ?? "me"}@${host}`,
    instance,
    token: token.trim(),
    maxChars,
    maxMedia: Math.min(maxMedia, 4),
  };
}

async function uploadMedia(c: Mastodon, image: PostImage): Promise<string> {
  const form = new FormData();
  form.append("file", image.blob, image.name);
  if (image.alt.trim()) form.append("description", image.alt.trim());
  const res = await call(c.instance, c.token, "/api/v2/media", { method: "POST", body: form });
  if (!res.ok) throw new Error(`Image upload failed (${await readError(res)}).`);
  const media = (await res.json()) as { id: string };
  if (res.status === 202) {
    // Still processing: wait until it is ready.
    for (let i = 0; i < 30; i += 1) {
      await new Promise((r) => setTimeout(r, 1000));
      const poll = await call(c.instance, c.token, `/api/v1/media/${media.id}`);
      if (poll.status === 200) return media.id;
      if (!poll.ok && poll.status !== 206) throw new Error(`Image processing failed (${await readError(poll)}).`);
    }
    throw new Error("The instance took too long to process the image.");
  }
  return media.id;
}

export async function postMastodon(
  c: Mastodon,
  post: { text: string; visibility: Visibility; images: PostImage[] },
): Promise<{ url: string }> {
  const ids: string[] = [];
  for (const image of post.images) ids.push(await uploadMedia(c, image));
  const res = await call(c.instance, c.token, "/api/v1/statuses", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ status: post.text, visibility: post.visibility, media_ids: ids }),
  });
  if (!res.ok) throw new Error(`Posting failed (${await readError(res)}).`);
  const status = (await res.json()) as { url?: string };
  return { url: status.url ?? c.instance };
}
