import { useEffect, useRef, useState } from "react";

import {
  aiAssist,
  enginePalette,
  engineVariants,
  type EngineRenderRequest,
  type EngineVariant,
} from "../lib/api";
import { downloadDataUrl } from "../lib/lineage";
import { blobToPngDataUrl, dataUrlToBase64 } from "../lib/raster";
import { Badge, Button, CHROME, Panel, TextField } from "../components/suite-ui";
import type { NewAsset, SuiteAsset } from "./types";

const MOTIVE_PALETTE = ["#2B1A12", "#E07A1F", "#7A1F2B", "#F3E6D3", "#6B4226"];
const SIZES = [
  { id: "post", label: "Post 1080×1350", width: 1080, height: 1350 },
  { id: "square", label: "Square 1080×1080", width: 1080, height: 1080 },
  { id: "story", label: "Story 1080×1920", width: 1080, height: 1920 },
];
const COUNTS = [3, 6, 9, 12];
const MAX_SEED = Number.MAX_SAFE_INTEGER;

export interface Hero {
  id: string;
  name: string;
  url: string;
  /** Set when the hero is a shelf asset, so published variants record their parent. */
  assetId?: string;
}

const select = `mt-1 w-full rounded-lg border border-motive-wood bg-motive-bg px-3 py-2 text-sm text-motive-cream ${CHROME.focus}`;

async function toBase64(url: string): Promise<string> {
  if (url.startsWith("data:")) return dataUrlToBase64(url);
  const blob = await (await fetch(url)).blob();
  return dataUrlToBase64(await blobToPngDataUrl(blob, "hero"));
}

/** A first caption from the brief: the lines the artist already wrote, plus tags from the title. */
export function suggestCaption(title: string, subtitle: string, details: string): string {
  const tags = [
    ...new Set(
      title
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length >= 4)
        .slice(0, 3)
        .map((w) => `#${w[0].toUpperCase()}${w.slice(1).toLowerCase()}`),
    ),
  ];
  return [title.trim(), subtitle.trim(), details.trim(), tags.join(" ")].filter(Boolean).join("\n");
}

function describeError(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Something went wrong.";
}

/**
 * Promo: seeded poster variants. The same brief and seed always give the same posters;
 * another seed gives another set. Each variant is a normal layer document, so it can be
 * opened in the 2D app and edited by hand or with the AI collaborator.
 */
export function Variants({
  defaults,
  heroes,
  publish,
  onOpen,
  onPost,
}: {
  defaults: { title: string; subtitle: string };
  heroes: Hero[];
  publish: (asset: NewAsset) => SuiteAsset;
  onOpen: (document: EngineRenderRequest) => void;
  /** Hand a published variant to the Publish tab with a suggested caption. */
  onPost: (asset: SuiteAsset, caption: string) => void;
}) {
  const [title, setTitle] = useState(defaults.title);
  const [subtitle, setSubtitle] = useState(defaults.subtitle);
  const [details, setDetails] = useState("");
  const [seed, setSeed] = useState(7);
  const [count, setCount] = useState(6);
  const [sizeId, setSizeId] = useState("post");
  const [heroId, setHeroId] = useState("");
  const [paletteFromHero, setPaletteFromHero] = useState(false);
  const [palette, setPalette] = useState(MOTIVE_PALETTE);
  const [variants, setVariants] = useState<EngineVariant[]>([]);
  const [shown, setShown] = useState<{ seed: number; heroId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState<Record<number, SuiteAsset>>({});
  const edited = useRef({ title: false, subtitle: false });
  // The caption that goes to Publish: a suggestion from the brief until the artist edits it or asks the AI.
  const [caption, setCaption] = useState<string | null>(null);
  const [captionBusy, setCaptionBusy] = useState(false);
  const [captionNote, setCaptionNote] = useState<string | null>(null);
  const suggested = suggestCaption(title, subtitle, details);
  const shownCaption = caption ?? suggested;

  async function writeCaption() {
    setCaptionBusy(true);
    setCaptionNote(null);
    try {
      const res = await aiAssist<{ posts?: { caption?: unknown }[] }>(
        "promo",
        "Write one punchy caption for this poster. Keep the brief's facts (date, place, link). Return exactly one post.",
        { brief: [title, subtitle, details].filter(Boolean).join(" · "), posts: [{ title: title.trim().slice(0, 24), caption: shownCaption, accent: palette[1] ?? "#E07A1F" }] },
      );
      const next = res.document.posts?.[0]?.caption;
      if (typeof next !== "string" || !next.trim()) {
        setCaptionNote("The AI did not return a caption, so nothing changed.");
        return;
      }
      setCaption(next.trim().slice(0, 600));
      setCaptionNote(`AI wrote this caption (${res.model}). Edit it freely; Publish labels AI-made work.`);
    } catch (cause) {
      const message = describeError(cause);
      setCaptionNote(message.includes("No AI key") ? "Add an Anthropic API key in Settings to let the AI write captions." : message);
    } finally {
      setCaptionBusy(false);
    }
  }

  // Follow the concept until the user types their own text.
  useEffect(() => {
    if (!edited.current.title) setTitle(defaults.title);
    if (!edited.current.subtitle) setSubtitle(defaults.subtitle);
  }, [defaults.title, defaults.subtitle]);

  const hero = heroes.find((h) => h.id === heroId) ?? null;
  const size = SIZES.find((s) => s.id === sizeId) ?? SIZES[0];

  async function generate(nextSeed: number) {
    if (!title.trim()) {
      setError("Give the poster a title first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const image = hero ? await toBase64(hero.url) : undefined;
      let colours = MOTIVE_PALETTE;
      if (paletteFromHero && image) {
        const found = await enginePalette(image, 5);
        if (found.length >= 2) colours = found;
      }
      setPalette(colours);
      const out = await engineVariants({
        title: title.trim(),
        subtitle: subtitle.trim() || undefined,
        details: details.trim() || undefined,
        palette: colours,
        image,
        seed: nextSeed,
        count,
        width: size.width,
        height: size.height,
      });
      setSeed(nextSeed);
      setVariants(out.variants);
      setShown({ seed: out.seed, heroId });
      setPublished({});
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setBusy(false);
    }
  }

  function clampSeed(value: number): number {
    return Number.isFinite(value) ? Math.min(MAX_SEED, Math.max(0, Math.floor(value))) : 0;
  }

  async function open(variant: EngineVariant) {
    let doc = variant.document;
    if (hero) {
      const image = await toBase64(hero.url);
      doc = {
        ...doc,
        layers: doc.layers.map((layer) =>
          layer.type === "image" && layer.image === "@hero" ? { ...layer, image } : layer,
        ),
      };
    }
    onOpen(doc);
  }

  function publishVariant(variant: EngineVariant): SuiteAsset {
    const existing = published[variant.index];
    if (existing) return existing;
    const asset = publish({
      name: `${title.trim()} · ${variant.layout} · seed ${shown?.seed ?? seed} #${variant.index + 1}`,
      kind: "image",
      url: `data:image/png;base64,${variant.image}`,
      origin: "engine",
      app: "promo",
      parentId: hero?.assetId,
    });
    setPublished((current) => ({ ...current, [variant.index]: asset }));
    return asset;
  }

  return (
    <Panel
      title="Poster variants"
      subtitle="One brief, many compositions. The seed decides the layouts, colours and type; the same seed always gives the same set."
      aside={<Badge tone="mock">Engine · seeded</Badge>}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          id="var-title"
          label="Title"
          value={title}
          maxLength={80}
          onChange={(e) => {
            edited.current.title = true;
            setTitle(e.target.value);
          }}
        />
        <TextField
          id="var-subtitle"
          label="Subtitle"
          value={subtitle}
          maxLength={120}
          onChange={(e) => {
            edited.current.subtitle = true;
            setSubtitle(e.target.value);
          }}
        />
        <TextField
          id="var-details"
          label="Details"
          hint="Date, place, link"
          value={details}
          maxLength={120}
          onChange={(e) => setDetails(e.target.value)}
        />
      </div>

      <div className="mt-4">
        <label htmlFor="var-caption" className="block text-sm font-semibold text-motive-tangerine">
          Caption for the post
        </label>
        <textarea
          id="var-caption"
          rows={3}
          maxLength={600}
          value={shownCaption}
          onChange={(e) => {
            setCaption(e.target.value);
          }}
          className={`mt-1 w-full rounded-lg border border-motive-wood bg-motive-bg px-3 py-2 text-sm text-motive-cream ${CHROME.focus}`}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void writeCaption()} busy={captionBusy} busyLabel="Writing">
            Write caption with AI
          </Button>
          {captionNote ? <span role="status" className="text-xs">{captionNote}</span> : null}
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-4">
        <div>
          <label htmlFor="var-hero" className="block text-sm font-semibold text-motive-tangerine">
            Hero image
          </label>
          <select id="var-hero" className={select} value={heroId} onChange={(e) => setHeroId(e.target.value)}>
            <option value="">None (shapes and type)</option>
            {heroes.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="var-size" className="block text-sm font-semibold text-motive-tangerine">
            Format
          </label>
          <select id="var-size" className={select} value={sizeId} onChange={(e) => setSizeId(e.target.value)}>
            {SIZES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="var-count" className="block text-sm font-semibold text-motive-tangerine">
            Variants
          </label>
          <select id="var-count" className={select} value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {COUNTS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <TextField
          id="var-seed"
          label="Seed"
          type="number"
          min={0}
          max={MAX_SEED}
          value={seed}
          onChange={(e) => setSeed(clampSeed(Number(e.target.value)))}
        />
      </div>

      <label className="mt-4 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={paletteFromHero}
          disabled={!hero}
          onChange={(e) => setPaletteFromHero(e.target.checked)}
          className={`size-4 accent-motive-tangerine ${CHROME.focus}`}
        />
        <span className={hero ? "" : CHROME.muted}>Take the colours from the hero image</span>
      </label>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={() => void generate(seed)} busy={busy} busyLabel="Composing">
          Generate
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void generate(Math.floor(Math.random() * 1_000_000_000))}
        >
          Shuffle
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => void generate(clampSeed(seed + 1))}>
          Next seed
        </Button>
        <span className="flex items-center gap-1" aria-label="Palette in use">
          {palette.map((c) => (
            <span
              key={c}
              title={c}
              className="size-5 rounded-full border border-motive-cream/30"
              style={{ background: c }}
            />
          ))}
        </span>
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-lg bg-motive-danger-bg px-3 py-2 text-sm text-motive-cream">
          {error}
        </p>
      ) : null}

      <p aria-live="polite" className={`mt-4 text-sm ${CHROME.muted}`}>
        {shown
          ? `${variants.length} variants for seed ${shown.seed}. Same seed, same posters.`
          : "Pick a seed and press Generate, or Shuffle for a surprise."}
      </p>

      {variants.length > 0 ? (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {variants.map((v) => (
            <li key={v.index} className="rounded-lg border border-motive-wood bg-motive-bg/60 p-3">
              <img
                src={`data:image/png;base64,${v.image}`}
                alt={`Variant ${v.index + 1}, ${v.layout} layout`}
                className="block h-auto w-full rounded-md"
              />
              <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-motive-cream">
                  {v.index + 1}. {v.layout}
                </span>
                <span className="flex gap-1" aria-hidden="true">
                  {[v.colors.background, v.colors.accent, v.colors.ink].map((c) => (
                    <span
                      key={c}
                      className="size-3 rounded-full border border-motive-cream/30"
                      style={{ background: c }}
                    />
                  ))}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  aria-label={`Open variant ${v.index + 1} in the 2D app`}
                  onClick={() => void open(v).catch((c) => setError(describeError(c)))}
                >
                  Open in 2D
                </Button>
                <Button
                  variant="secondary"
                  aria-label={`Publish variant ${v.index + 1} to the shelf`}
                  disabled={Boolean(published[v.index])}
                  onClick={() => publishVariant(v)}
                >
                  {published[v.index] ? "On shelf" : "Publish"}
                </Button>
                <Button
                  aria-label={`Post variant ${v.index + 1}`}
                  onClick={() =>
                    onPost(publishVariant(v), shownCaption)
                  }
                >
                  Post…
                </Button>
                <Button
                  variant="ghost"
                  aria-label={`Download variant ${v.index + 1}`}
                  onClick={() =>
                    downloadDataUrl(
                      `data:image/png;base64,${v.image}`,
                      `motive-${v.layout}-seed${shown?.seed ?? seed}-${v.index + 1}.png`,
                    )
                  }
                >
                  PNG
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}
