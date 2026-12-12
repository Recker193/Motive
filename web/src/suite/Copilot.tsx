import { useState } from "react";
import { aiAssist } from "../lib/api";
import { Badge, Button, CHROME } from "../components/suite-ui";

/** Strings longer than this (embedded images) never go to the AI; they travel as @asset:N tokens. */
const LONG = 2000;

export function stripPayloads(doc: unknown): { doc: unknown; payloads: string[] } {
  const payloads: string[] = [];
  const walk = (v: unknown): unknown => {
    if (typeof v === "string" && v.length > LONG) {
      payloads.push(v);
      return `@asset:${payloads.length - 1}`;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  return { doc: walk(doc), payloads };
}

export function restorePayloads(doc: unknown, payloads: string[]): unknown {
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      const m = /^@asset:(\d+)$/.exec(v);
      return m && payloads[Number(m[1])] !== undefined ? payloads[Number(m[1])] : v;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  return walk(doc);
}

/**
 * The AI collaborator panel. The artist types an instruction; Claude returns an edited
 * copy of the document; `validate` decides if it is usable; `onApply` commits it as one
 * undoable step that the app labels "AI". The artist can always undo or keep editing.
 */
export function Copilot<T>({
  studio,
  document,
  validate,
  onApply,
  suggestions = [],
}: {
  studio: "vector" | "scene" | "video" | "promo";
  document: T;
  validate: (candidate: unknown) => candidate is T;
  onApply: (next: T, summary: string) => void;
  suggestions?: string[];
}) {
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function run(text: string) {
    if (!text.trim()) return;
    setBusy(true);
    setNote(null);
    try {
      const { doc, payloads } = stripPayloads(document);
      const response = await aiAssist<unknown>(studio, text, doc);
      const next = restorePayloads(response.document, payloads);
      if (!validate(next)) {
        setNote("The AI's edit did not match this app's format, so nothing changed.");
        return;
      }
      onApply(next, response.summary);
      setNote(`AI: ${response.summary}`);
      setInstruction("");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setNote(
        message.includes("No AI key")
          ? "Add an Anthropic API key in Settings to collaborate with the AI."
          : message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={CHROME.panel} aria-label="AI collaborator">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-lg font-bold text-motive-tangerine">AI collaborator</h2>
        <Badge tone="accent">edits are undoable</Badge>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(instruction);
        }}
      >
        <input
          aria-label="Instruction for the AI"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder="e.g. make the title bolder and add a tangerine frame"
          className={`min-w-0 flex-1 rounded-lg border border-motive-wood bg-motive-bg px-3 py-2 text-sm text-motive-cream ${CHROME.focus}`}
        />
        <Button type="submit" busy={busy} busyLabel="Thinking">
          Ask
        </Button>
      </form>
      {suggestions.length ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {suggestions.map((s) => (
            <Button key={s} variant="ghost" disabled={busy} onClick={() => void run(s)}>
              {s}
            </Button>
          ))}
        </div>
      ) : null}
      {note ? (
        <p className="mt-2 text-sm" role="status">
          {note}
        </p>
      ) : null}
    </section>
  );
}
