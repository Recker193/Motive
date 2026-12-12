import { useState } from "react";

import { Badge, CHROME, Panel } from "../components/ui";

/** Same accents and storage key as the frontend design, so both apps share a choice. */
export const ACCENTS = [
  { id: "tangerine", label: "Tangerine", note: "Motive default amber", swatch: "#ffb61f" },
  { id: "vermilion", label: "Vermilion", note: "Warm red-orange", swatch: "#e86b56" },
  { id: "copper", label: "Copper", note: "Burnt orange", swatch: "#d6855a" },
  { id: "ochre", label: "Ochre", note: "Warm golden yellow", swatch: "#d4a84f" },
  { id: "forest", label: "Forest", note: "Deep green", swatch: "#6da383" },
  { id: "teal", label: "Teal", note: "Muted blue-green", swatch: "#5baaa4" },
  { id: "cobalt", label: "Cobalt", note: "Strong blue", swatch: "#6890c7" },
  { id: "berry", label: "Berry", note: "Deep red", swatch: "#c4738f" },
  { id: "violet", label: "Violet", note: "Restrained purple", swatch: "#9d87c9" },
] as const;

const KEY = "motive:preferences:v1";

function current(): string {
  return document.documentElement.dataset.accent || "tangerine";
}

function readPrefs(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
  } catch {
    return {};
  }
}

function saveAccent(id: string): void {
  document.documentElement.dataset.accent = id;
  localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), accent: id }));
}

export default function Appearance() {
  const [accent, setAccent] = useState(current);

  function pick(id: string) {
    saveAccent(id);
    setAccent(id);
  }

  return (
    <Panel title="Appearance" subtitle="Accent colour. Applies everywhere immediately and is remembered on this device.">
      <ul className="grid gap-3 sm:grid-cols-3">
        {ACCENTS.map((a) => {
          const on = accent === a.id;
          return (
            <li key={a.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => pick(a.id)}
                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left ${CHROME.focus} ${
                  on ? "border-motive-tangerine bg-motive-velvet" : "border-motive-line hover:border-motive-wood"
                }`}
              >
                <span className="size-7 shrink-0 rounded-lg" style={{ background: a.swatch }} />
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {a.label} {on ? <Badge tone="mock">active</Badge> : null}
                  </span>
                  <span className={`block text-xs ${CHROME.muted}`}>{a.note}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
