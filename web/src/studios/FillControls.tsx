import { CHROME } from "../components/suite-ui";
import type { EngineGradient, EngineRectLayer, EngineTexture } from "../lib/api";

const selectCls = `mt-1 w-full rounded-md border border-motive-wood bg-motive-bg px-2 py-1 text-sm text-motive-cream ${CHROME.focus}`;
const labelCls = "block text-xs font-semibold text-motive-tangerine";

const TEXTURES = ["stripes", "dots", "grid", "checker", "noise"] as const;

/** One-click looks: a gradient and/or texture (and the base colour they start from). */
export const FILL_LOOKS: { name: string; color: string; gradient?: EngineGradient; texture?: EngineTexture }[] = [
  { name: "Clay wash", color: "#C98A66", gradient: { to: "#8E4F3A", angle: 90 } },
  { name: "Dusk fade", color: "#39425E", gradient: { to: "#171B28", angle: 90 } },
  { name: "Sage light", color: "#D5DBC6", gradient: { to: "#A9B596", kind: "radial" } },
  { name: "Paper grain", color: "#EDE3D0", texture: { kind: "noise", color: "#2B2A26", opacity: 0.14, scale: 6 } },
  { name: "Linen", color: "#E4DCCB", texture: { kind: "grid", color: "#B7AC95", opacity: 0.35, scale: 5 } },
  { name: "Halftone", color: "#2B2622", texture: { kind: "dots", color: "#C9A65B", opacity: 0.7, scale: 8 } },
  { name: "Scanlines", color: "#16201C", texture: { kind: "stripes", color: "#E6E1D3", opacity: 0.1, scale: 3, angle: 0 } },
  { name: "Blueprint", color: "#2A4A6B", texture: { kind: "grid", color: "#9DB8D9", opacity: 0.4, scale: 12 } },
];

function Range({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className={labelCls}>
      <span className="flex justify-between">
        {label}
        <span className="text-motive-cream/80">{value}</span>
      </span>
      <input
        type="range"
        aria-label={label}
        className="w-full accent-motive-tangerine"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function colourOf(c: string | undefined, fallback: string): string {
  return c && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback;
}

/** Gradient and texture controls for a shape layer. */
export default function FillControls({
  layer,
  onChange,
}: {
  layer: EngineRectLayer;
  onChange: (patch: Partial<EngineRectLayer>) => void;
}) {
  const g = layer.gradient;
  const t = layer.texture;
  const gradientKind = !g ? "solid" : g.kind === "radial" ? "radial" : "linear";

  return (
    <div className="mt-4 space-y-3 border-t border-motive-line pt-3">
      <p className="text-xs font-semibold text-motive-tangerine">Looks</p>
      <div className="flex flex-wrap gap-2">
        {FILL_LOOKS.map((look) => (
          <button
            key={look.name}
            type="button"
            onClick={() =>
              onChange({ color: look.color, gradient: look.gradient, texture: look.texture })
            }
            className={`rounded-full border border-motive-wood px-3 py-1 text-xs hover:border-motive-tangerine ${CHROME.focus}`}
          >
            {look.name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className={labelCls}>
          Fill
          <select
            className={selectCls}
            value={gradientKind}
            onChange={(e) => {
              const kind = e.target.value;
              if (kind === "solid") onChange({ gradient: undefined });
              else
                onChange({
                  gradient: {
                    to: g?.to ?? "#15100B",
                    angle: g?.angle ?? 90,
                    kind: kind === "radial" ? "radial" : "linear",
                  },
                });
            }}
          >
            <option value="solid">solid</option>
            <option value="linear">linear gradient</option>
            <option value="radial">radial gradient</option>
          </select>
        </label>
        {g ? (
          <label className={labelCls}>
            Gradient end colour
            <input
              type="color"
              aria-label="Gradient end colour"
              value={colourOf(g.to, "#15100b")}
              onChange={(e) => onChange({ gradient: { ...g, to: e.target.value } })}
              className="mt-1 h-8 w-full rounded-md border border-motive-wood bg-motive-bg"
            />
          </label>
        ) : null}
      </div>
      {g && g.kind !== "radial" ? (
        <Range
          label="Gradient angle"
          value={g.angle ?? 90}
          min={0}
          max={360}
          step={5}
          onChange={(angle) => onChange({ gradient: { ...g, angle } })}
        />
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <label className={labelCls}>
          Texture
          <select
            className={selectCls}
            value={t?.kind ?? "none"}
            onChange={(e) => {
              const kind = e.target.value;
              if (kind === "none") onChange({ texture: undefined });
              else
                onChange({
                  texture: {
                    kind: kind as EngineTexture["kind"],
                    color: t?.color ?? "#ffffff",
                    opacity: t?.opacity ?? 0.25,
                    scale: t?.scale ?? 12,
                    angle: t?.angle ?? 45,
                  },
                });
            }}
          >
            <option value="none">none</option>
            {TEXTURES.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        {t ? (
          <label className={labelCls}>
            Texture colour
            <input
              type="color"
              aria-label="Texture colour"
              value={colourOf(t.color, "#ffffff")}
              onChange={(e) => onChange({ texture: { ...t, color: e.target.value } })}
              className="mt-1 h-8 w-full rounded-md border border-motive-wood bg-motive-bg"
            />
          </label>
        ) : null}
      </div>
      {t ? (
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="size-4 accent-motive-tangerine"
            checked={t.overlay === true}
            onChange={(e) => onChange({ texture: { ...t, overlay: e.target.checked || undefined } })}
          />
          Pattern only (no fill underneath, so artwork shows through)
        </label>
      ) : null}
      {t ? (
        <div className="grid grid-cols-2 gap-3">
          <Range
            label="Texture strength"
            value={t.opacity ?? 0.25}
            min={0}
            max={1}
            step={0.05}
            onChange={(opacity) => onChange({ texture: { ...t, opacity } })}
          />
          <Range
            label="Texture size"
            value={t.scale ?? 12}
            min={2}
            max={80}
            step={1}
            onChange={(scale) => onChange({ texture: { ...t, scale } })}
          />
          {t.kind === "stripes" ? (
            <Range
              label="Stripe angle"
              value={t.angle ?? 45}
              min={-90}
              max={90}
              step={5}
              onChange={(angle) => onChange({ texture: { ...t, angle } })}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
