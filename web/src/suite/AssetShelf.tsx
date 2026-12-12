import type { SuiteAsset } from "./types";
import { Badge, CHROME } from "../components/suite-ui";

/** The shared shelf: what every app has published, with who made it and from what. */
export function AssetShelf({
  assets,
  onPick,
  pickLabel = "Use",
  compact = false,
}: {
  assets: SuiteAsset[];
  onPick?: (asset: SuiteAsset) => void;
  pickLabel?: string;
  /** One column, for narrow side docks. */
  compact?: boolean;
}) {
  if (!assets.length) {
    return <p className={`text-sm ${CHROME.muted}`}>Nothing on the shelf yet. Publish from 2D, 3D or Video and it lands here, with a note of who made it.</p>;
  }
  const byId = new Map(assets.map((a) => [a.id, a]));
  return (
    <ul className={compact ? "grid grid-cols-2 gap-2" : "grid grid-cols-2 gap-3 sm:grid-cols-4"}>
      {assets.map((a) => (
        <li key={a.id} className="rounded-lg border border-motive-wood p-2 text-xs">
          {a.kind === "image" || a.kind === "svg" || a.kind === "gif" ? (
            <img src={a.url} alt={a.name} className="mb-1 aspect-square w-full rounded object-cover" />
          ) : a.kind === "video" ? (
            <video src={a.url} className="mb-1 aspect-square w-full rounded object-cover" muted />
          ) : a.kind === "audio" ? (
            <audio src={a.url} controls className="mb-1 w-full" />
          ) : (
            <div className="mb-1 grid aspect-square place-items-center rounded bg-motive-bg">{a.kind}</div>
          )}
          <p className="truncate font-semibold">{a.name}</p>
          <p className="flex flex-wrap items-center gap-1">
            <Badge tone={a.origin === "ai" ? "accent" : a.origin === "engine" ? "mock" : "neutral"}>{a.origin}</Badge>
            <span className={CHROME.muted}>{a.app}</span>
          </p>
          {a.parentId && byId.get(a.parentId) ? (
            <p className={`truncate ${CHROME.muted}`}>from {byId.get(a.parentId)?.name}</p>
          ) : null}
          {onPick ? (
            <button type="button" className={`mt-1 text-motive-tangerine underline ${CHROME.focus}`} onClick={() => onPick(a)}>
              {pickLabel}
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
