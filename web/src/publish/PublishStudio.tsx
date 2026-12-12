import { useEffect, useRef, useState } from "react";

import { Badge, Button, CHROME, Panel, TextField } from "../components/suite-ui";
import { downloadDataUrl } from "../lib/lineage";
import type { AppProps, Origin } from "../suite/types";
import { BLUESKY_MAX_CHARS, blueskyLength, linkBluesky, postBluesky } from "./bluesky";
import {
  ASSISTED,
  loadSocials,
  saveSocials,
  type Assisted,
  type Bluesky,
  type Connection,
  type PostImage,
} from "./connections";
import { extensionFor, urlToBlob } from "./image";
import { linkMastodon, postMastodon, type Visibility } from "./mastodon";

const DISCLOSURE = "Made with Motive · AI-assisted";
const MAX_IMAGES = 4;
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

interface Item {
  id: string;
  name: string;
  url: string;
  origin: Origin;
  source: "shelf" | "upload";
}

interface Result {
  key: string;
  label: string;
  status: "ok" | "error" | "assist";
  url?: string;
  message?: string;
  assisted?: Assisted;
}

const field = `mt-1 w-full rounded-lg border border-motive-wood bg-motive-bg px-3 py-2 text-sm text-motive-cream placeholder:text-motive-cream/40 ${CHROME.focus}`;

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "image";
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Something went wrong.";
}

/**
 * Publish: link the socials you post to, pick finished work from the shelf (or upload),
 * write the caption, review, and post. Nothing is sent until you confirm, every time.
 */
export default function PublishStudio({
  assets,
  draft,
}: AppProps & { draft?: { nonce: number; assetId: string; caption: string } | null }) {
  const [social, setSocial] = useState(loadSocials);
  const [uploads, setUploads] = useState<Item[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [alts, setAlts] = useState<Record<string, string>>({});
  const [caption, setCaption] = useState("");
  const [disclose, setDisclose] = useState<boolean | null>(null);
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [targets, setTargets] = useState<string[]>([]);
  const [review, setReview] = useState(false);
  const [posting, setPosting] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [mast, setMast] = useState({ instance: "", token: "" });
  const [sky, setSky] = useState({ handle: "", password: "", service: "" });
  const [linking, setLinking] = useState<"mastodon" | "bluesky" | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  // A post prepared elsewhere (e.g. a Promo variant): select its image and fill the caption.
  const appliedDraft = useRef(0);
  useEffect(() => {
    if (!draft || draft.nonce === appliedDraft.current) return;
    appliedDraft.current = draft.nonce;
    setSelected([draft.assetId]);
    setCaption(draft.caption);
    setResults([]);
    setReview(false);
  }, [draft]);

  const items: Item[] = [
    ...assets
      .filter((a) => a.kind === "image")
      .map((a) => ({ id: a.id, name: a.name, url: a.url, origin: a.origin, source: "shelf" as const })),
    ...uploads,
  ];
  const chosen = selected.flatMap((id) => items.find((i) => i.id === id) ?? []);
  const needsDisclosure = chosen.some((i) => i.origin === "ai");
  const withDisclosure = disclose ?? needsDisclosure;
  const text = caption.trim() + (withDisclosure ? `${caption.trim() ? "\n\n" : ""}${DISCLOSURE}` : "");

  /* ---------------------------------------------------------- accounts */

  function persist(next: typeof social) {
    setSocial(next);
    saveSocials(next);
  }

  async function link(kind: "mastodon" | "bluesky") {
    setLinking(kind);
    setLinkError(null);
    try {
      const conn =
        kind === "mastodon"
          ? await linkMastodon(mast.instance, mast.token)
          : await linkBluesky(sky.handle, sky.password, sky.service);
      persist({ ...social, connections: [...social.connections, conn] });
      if (kind === "mastodon") setMast({ instance: "", token: "" });
      else setSky({ handle: "", password: "", service: "" });
    } catch (cause) {
      setLinkError(describe(cause));
    } finally {
      setLinking(null);
    }
  }

  function unlink(id: string) {
    persist({ ...social, connections: social.connections.filter((c) => c.id !== id) });
    setTargets((t) => t.filter((x) => x !== id));
  }

  function toggleAssisted(id: string) {
    const has = social.assisted.includes(id);
    persist({ ...social, assisted: has ? social.assisted.filter((x) => x !== id) : [...social.assisted, id] });
    if (has) setTargets((t) => t.filter((x) => x !== `assisted:${id}`));
  }

  function updateConnection(next: Bluesky) {
    setSocial((current) => {
      const merged = { ...current, connections: current.connections.map((c) => (c.id === next.id ? next : c)) };
      saveSocials(merged);
      return merged;
    });
  }

  /* ------------------------------------------------------------ content */

  function toggleImage(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  function onUpload(files: FileList | null) {
    setUploadError(null);
    const added: Item[] = [];
    for (const file of Array.from(files ?? [])) {
      if (!file.type.startsWith("image/")) {
        setUploadError(`${file.name} is not an image.`);
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        setUploadError(`${file.name} is larger than 20 MB.`);
        continue;
      }
      added.push({
        id: crypto.randomUUID(),
        name: file.name,
        url: URL.createObjectURL(file),
        origin: "artist",
        source: "upload",
      });
    }
    if (added.length) {
      setUploads((u) => [...u, ...added]);
      setSelected((s) => [...s, ...added.map((a) => a.id)].slice(0, MAX_IMAGES));
    }
  }

  /* ------------------------------------------------------------- posting */

  const picked = [
    ...social.connections.filter((c) => targets.includes(c.id)).map((c) => ({ key: c.id, label: c.label, max: c.kind === "mastodon" ? c.maxChars : BLUESKY_MAX_CHARS, media: c.kind === "mastodon" ? c.maxMedia : MAX_IMAGES, conn: c as Connection | null, assisted: null as Assisted | null })),
    ...ASSISTED.filter((a) => targets.includes(`assisted:${a.id}`)).map((a) => ({ key: `assisted:${a.id}`, label: a.label, max: a.maxChars, media: MAX_IMAGES, conn: null as Connection | null, assisted: a })),
  ];
  const length = blueskyLength(text);
  const maxImages = picked.length ? Math.min(...picked.map((p) => p.media)) : MAX_IMAGES;
  const problems: string[] = [];
  if (!picked.length) problems.push("Choose at least one place to post.");
  if (!text.trim() && !chosen.length) problems.push("Add a caption or an image.");
  for (const p of picked) {
    if (length > p.max) problems.push(`${p.label}: ${length}/${p.max} characters. Shorten the caption.`);
  }
  if (chosen.length > maxImages) problems.push(`The selected accounts take at most ${maxImages} images.`);

  async function post() {
    setPosting(true);
    setResults([]);
    const add = (r: Result) => setResults((current) => [...current, r]);
    let images: PostImage[] | null = null;
    try {
      images = await Promise.all(
        chosen.map(async (item) => {
          const blob = await urlToBlob(item.url);
          return { blob, name: `${slug(item.name)}.${extensionFor(blob.type)}`, alt: alts[item.id] ?? "" };
        }),
      );
    } catch (cause) {
      add({ key: "images", label: "Images", status: "error", message: describe(cause) });
    }
    for (const p of picked) {
      if (p.assisted) {
        add({ key: p.key, label: p.label, status: "assist", assisted: p.assisted });
      } else if (images && p.conn) {
        try {
          const out =
            p.conn.kind === "mastodon"
              ? await postMastodon(p.conn, { text, visibility, images })
              : await postBluesky(p.conn, { text, images }, updateConnection);
          add({ key: p.key, label: p.label, status: "ok", url: out.url });
        } catch (cause) {
          add({ key: p.key, label: p.label, status: "error", message: describe(cause) });
        }
      }
    }
    setReview(false);
    setPosting(false);
  }

  function openAssisted(a: Assisted) {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    for (const item of chosen) downloadDataUrl(item.url, `${slug(item.name)}.png`);
    window.open(a.open(text), "_blank", "noopener,noreferrer");
  }

  const hasMastodon = picked.some((p) => p.conn?.kind === "mastodon");

  return (
    <div className="space-y-6">
      <Panel
        title="Accounts"
        subtitle="Link the places you post to. Keys stay in this browser and go only to that platform; remove one here and it is gone."
        aside={<Badge tone="mock">You stay in control</Badge>}
      >
        {social.connections.length ? (
          <ul className="mb-4 space-y-2">
            {social.connections.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 rounded-lg border border-motive-wood px-3 py-2 text-sm">
                <span>
                  <span className="font-semibold">{c.label}</span>{" "}
                  <Badge tone="neutral">{c.kind}</Badge>
                </span>
                <Button variant="ghost" aria-label={`Remove ${c.label}`} onClick={() => unlink(c.id)}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={`mb-4 text-sm ${CHROME.muted}`}>No accounts linked yet.</p>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <fieldset className="space-y-3">
            <legend className="text-sm font-bold text-motive-tangerine">Mastodon</legend>
            <TextField id="mast-instance" label="Server" placeholder="mastodon.social" value={mast.instance} onChange={(e) => setMast({ ...mast, instance: e.target.value })} />
            <TextField id="mast-token" label="Access token" type="password" autoComplete="off" hint="Preferences → Development → New application (scopes: read:accounts, write:media, write:statuses)." value={mast.token} onChange={(e) => setMast({ ...mast, token: e.target.value })} />
            <Button variant="secondary" busy={linking === "mastodon"} busyLabel="Checking" disabled={!mast.instance || !mast.token} onClick={() => void link("mastodon")}>
              Link Mastodon
            </Button>
          </fieldset>
          <fieldset className="space-y-3">
            <legend className="text-sm font-bold text-motive-tangerine">Bluesky</legend>
            <TextField id="sky-handle" label="Handle" placeholder="you.bsky.social" value={sky.handle} onChange={(e) => setSky({ ...sky, handle: e.target.value })} />
            <TextField id="sky-password" label="App password" type="password" autoComplete="off" hint="Settings → Privacy and security → App passwords. Used once, never stored." value={sky.password} onChange={(e) => setSky({ ...sky, password: e.target.value })} />
            <Button variant="secondary" busy={linking === "bluesky"} busyLabel="Checking" disabled={!sky.handle || !sky.password} onClick={() => void link("bluesky")}>
              Link Bluesky
            </Button>
          </fieldset>
        </div>
        {linkError ? (
          <p role="alert" className="mt-4 rounded-lg bg-motive-danger-bg px-3 py-2 text-sm">{linkError}</p>
        ) : null}

        <fieldset className="mt-6">
          <legend className="text-sm font-bold text-motive-tangerine">Other socials (assisted)</legend>
          <p className={`mb-2 text-xs ${CHROME.muted}`}>
            These platforms only allow direct posting through an approved developer app. Motive prepares the caption and images and opens their composer; you press the final button there.
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {ASSISTED.map((a) => (
              <label key={a.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className={`size-4 accent-motive-tangerine ${CHROME.focus}`} checked={social.assisted.includes(a.id)} onChange={() => toggleAssisted(a.id)} />
                {a.label}
              </label>
            ))}
          </div>
        </fieldset>
      </Panel>

      <Panel title="Content" subtitle="Pick finished work from the shelf, or upload files from your computer.">
        {items.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {items.map((item) => {
              const on = selected.includes(item.id);
              return (
                <li key={item.id} className={`rounded-lg border p-2 text-xs ${on ? "border-motive-tangerine bg-motive-velvet/40" : "border-motive-wood"}`}>
                  <img src={item.url} alt={item.name} className="mb-1 aspect-square w-full rounded object-cover" />
                  <p className="truncate font-semibold">{item.name}</p>
                  <p className="mb-1 flex flex-wrap items-center gap-1">
                    <Badge tone={item.origin === "ai" ? "accent" : item.origin === "engine" ? "mock" : "neutral"}>{item.origin}</Badge>
                    <span className={CHROME.muted}>{item.source}</span>
                  </p>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className={`size-4 accent-motive-tangerine ${CHROME.focus}`} checked={on} onChange={() => toggleImage(item.id)} aria-label={`Use ${item.name}`} />
                    Use
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={`text-sm ${CHROME.muted}`}>Nothing on the shelf yet. Publish from 2D, 3D, Video or Promo, or upload a file.</p>
        )}
        <label className={`mt-4 inline-block cursor-pointer rounded-lg bg-motive-wood px-4 py-2 text-sm font-semibold ${CHROME.focus}`}>
          Upload images
          <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { onUpload(e.target.files); e.target.value = ""; }} />
        </label>
        {uploadError ? <p role="alert" className="mt-2 text-sm text-motive-tangerine">{uploadError}</p> : null}

        {chosen.length ? (
          <div className="mt-5 space-y-3">
            <h3 className="text-sm font-bold text-motive-tangerine">Describe each image (alt text)</h3>
            {chosen.map((item, i) => (
              <TextField key={item.id} id={`alt-${item.id}`} label={`Image ${i + 1}: ${item.name}`} placeholder="What it shows, for people who can't see it" value={alts[item.id] ?? ""} onChange={(e) => setAlts({ ...alts, [item.id]: e.target.value })} />
            ))}
          </div>
        ) : null}

        <div className="mt-5">
          <label htmlFor="caption" className="block text-sm font-semibold text-motive-tangerine">Caption</label>
          <textarea id="caption" rows={4} value={caption} onChange={(e) => setCaption(e.target.value)} className={field} placeholder="Say something about it. #hashtags and links work." />
          <label className="mt-2 flex items-start gap-2 text-sm">
            <input type="checkbox" className={`mt-0.5 size-4 accent-motive-tangerine ${CHROME.focus}`} checked={withDisclosure} onChange={(e) => setDisclose(e.target.checked)} />
            <span>
              Add “{DISCLOSURE}”
              {needsDisclosure ? <span className={`block text-xs ${CHROME.muted}`}>On because an AI-made image is selected. Platforms and the event rules ask that AI-assisted work is labelled.</span> : null}
            </span>
          </label>
          {needsDisclosure && !withDisclosure ? (
            <p role="alert" className="mt-2 rounded-lg bg-motive-danger-bg px-3 py-2 text-sm">This post includes AI-made work without a label.</p>
          ) : null}
          <p className={`mt-2 text-xs ${CHROME.muted}`}>{length} characters in the final post.</p>
        </div>
      </Panel>

      <Panel title="Post" subtitle="Choose where it goes, review it, then confirm.">
        {social.connections.length + social.assisted.length === 0 ? (
          <p className={`text-sm ${CHROME.muted}`}>Link an account or tick an assisted platform above first.</p>
        ) : (
          <fieldset>
            <legend className="sr-only">Post to</legend>
            <ul className="space-y-2">
              {social.connections.map((c) => (
                <TargetRow key={c.id} id={c.id} label={c.label} note={`${c.kind === "mastodon" ? c.maxChars : BLUESKY_MAX_CHARS} chars · direct`} targets={targets} setTargets={setTargets} over={length > (c.kind === "mastodon" ? c.maxChars : BLUESKY_MAX_CHARS)} />
              ))}
              {ASSISTED.filter((a) => social.assisted.includes(a.id)).map((a) => (
                <TargetRow key={a.id} id={`assisted:${a.id}`} label={a.label} note="assisted · you finish in the app" targets={targets} setTargets={setTargets} over={length > a.maxChars} />
              ))}
            </ul>
          </fieldset>
        )}

        {hasMastodon ? (
          <div className="mt-4 max-w-xs">
            <label htmlFor="visibility" className="block text-sm font-semibold text-motive-tangerine">Mastodon visibility</label>
            <select id="visibility" className={field} value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)}>
              <option value="public">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="private">Followers only</option>
            </select>
          </div>
        ) : null}

        {problems.length ? (
          <ul className={`mt-4 list-disc pl-5 text-sm ${CHROME.muted}`}>
            {problems.map((p) => <li key={p}>{p}</li>)}
          </ul>
        ) : null}

        {!review ? (
          <div className="mt-4">
            <Button disabled={problems.length > 0} onClick={() => setReview(true)}>Review &amp; post</Button>
          </div>
        ) : (
          <section aria-label="Review before posting" className="mt-4 rounded-lg border border-motive-tangerine bg-motive-bg p-4">
            <h3 className="text-sm font-bold text-motive-tangerine">This will be published now</h3>
            <p className="mt-2 text-sm">
              To: <strong>{picked.map((p) => p.label).join(", ")}</strong>
              {hasMastodon ? ` · Mastodon visibility: ${visibility}` : ""}
            </p>
            {chosen.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {chosen.map((i) => <img key={i.id} src={i.url} alt="" className="size-16 rounded object-cover" />)}
              </div>
            ) : null}
            <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-motive-wood/30 p-3 text-sm">{text || "(no caption)"}</pre>
            <div className="mt-4 flex gap-3">
              <Button busy={posting} busyLabel="Posting" onClick={() => void post()}>Confirm and post</Button>
              <Button variant="ghost" disabled={posting} onClick={() => setReview(false)}>Cancel</Button>
            </div>
          </section>
        )}

        <div aria-live="polite" className="mt-4 space-y-2">
          {results.map((r) => (
            <p key={r.key} className={`rounded-lg px-3 py-2 text-sm ${r.status === "error" ? "bg-motive-danger-bg" : "border border-motive-wood"}`}>
              <strong>{r.label}:</strong>{" "}
              {r.status === "ok" ? (
                <>Posted. <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-motive-tangerine underline">Open the post</a></>
              ) : r.status === "assist" && r.assisted ? (
                <>
                  Ready.{" "}
                  <Button variant="ghost" onClick={() => openAssisted(r.assisted!)}>
                    Copy caption, save images, open {r.assisted.label}
                  </Button>
                </>
              ) : (
                <>Not posted. {r.message}</>
              )}
            </p>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function TargetRow({
  id,
  label,
  note,
  targets,
  setTargets,
  over,
}: {
  id: string;
  label: string;
  note: string;
  targets: string[];
  setTargets: (t: string[]) => void;
  over: boolean;
}) {
  const on = targets.includes(id);
  return (
    <li>
      <label className="flex items-center gap-3 rounded-lg border border-motive-wood px-3 py-2 text-sm">
        <input type="checkbox" className={`size-4 accent-motive-tangerine ${CHROME.focus}`} checked={on} onChange={() => setTargets(on ? targets.filter((t) => t !== id) : [...targets, id])} />
        <span className="font-semibold">{label}</span>
        <span className={CHROME.muted}>{note}</span>
        {on && over ? <Badge tone="accent">too long</Badge> : null}
      </label>
    </li>
  );
}
