import { useState } from "react";

import { Badge, Button, CHROME, Panel, TextField } from "../components/suite-ui";
import { cleanOrigin, scrub } from "../publish/connections";

/* ---------------------------------------------------------- provider keys */

interface Provider {
  id: string;
  label: string;
  note: string;
  placeholder: string;
  /** Key-less providers (a local server) store an address instead. */
  address?: boolean;
  test: (value: string) => Promise<string>;
}

async function okOrThrow(res: Response): Promise<Response> {
  if (!res.ok) throw new Error(`${res.status} ${res.statusText || "rejected"}`);
  return res;
}

const PROVIDERS: Provider[] = [
  {
    id: "openai",
    label: "OpenAI (Codex / GPT)",
    note: "platform.openai.com → API keys",
    placeholder: "sk-…",
    test: async (key) => {
      const res = await okOrThrow(
        await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` } }),
      );
      const body = (await res.json()) as { data?: unknown[] };
      return `${body.data?.length ?? 0} models available`;
    },
  },
  {
    id: "gemini",
    label: "Google Gemini (Gemini CLI / Antigravity)",
    note: "aistudio.google.com → Get API key",
    placeholder: "AIza…",
    test: async (key) => {
      const res = await okOrThrow(
        await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
          headers: { "x-goog-api-key": key },
        }),
      );
      const body = (await res.json()) as { models?: unknown[] };
      return `${body.models?.length ?? 0} models available`;
    },
  },
  {
    id: "openrouter",
    label: "OpenRouter (OpenCode, Freebuff and others)",
    note: "openrouter.ai → Keys",
    placeholder: "sk-or-…",
    test: async (key) => {
      await okOrThrow(
        await fetch("https://openrouter.ai/api/v1/auth/key", { headers: { Authorization: `Bearer ${key}` } }),
      );
      return "key accepted";
    },
  },
  {
    id: "ollama",
    label: "Ollama (local models)",
    note: "Runs on your machine. Start it with OLLAMA_ORIGINS set to this page's address so the browser may call it.",
    placeholder: "http://localhost:11434",
    address: true,
    test: async (value) => {
      const origin = cleanOrigin(value);
      if (!origin) throw new Error("Use an https address, or http://localhost");
      const res = await okOrThrow(await fetch(`${origin}/api/tags`));
      const body = (await res.json()) as { models?: { name: string }[] };
      return body.models?.length ? `models: ${body.models.map((m) => m.name).join(", ")}` : "reachable, no models pulled yet";
    },
  },
];

const KEYS = "motive.providers";

function load(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  } catch {
    return {};
  }
}

/** A provider's saved key (or address), for features that use it. */
export function getProviderValue(id: string): string {
  return load()[id] ?? "";
}

function ProviderRow({ p }: { p: Provider }) {
  const [saved, setSaved] = useState(() => load()[p.id] ?? "");
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  function store(value: string) {
    const all = load();
    if (value) all[p.id] = value;
    else delete all[p.id];
    localStorage.setItem(KEYS, JSON.stringify(all));
    setSaved(value);
    setResult(null);
  }

  async function test() {
    setBusy(true);
    try {
      setResult({ ok: true, text: await p.test(saved) });
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : "failed";
      setResult({ ok: false, text: scrub(`Not confirmed: ${text}. (A browser block, e.g. CORS, looks the same as a wrong key.)`, saved) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-lg border border-motive-wood p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">{p.label}</span>
        <Badge tone={saved ? "accent" : "mock"}>{saved ? (p.address ? "address saved" : "key saved") : "not set"}</Badge>
      </div>
      <p className={`mt-1 text-xs ${CHROME.muted}`}>{p.note}</p>
      <form
        className="mt-2 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) store(draft.trim());
          setDraft("");
        }}
      >
        <div className="min-w-48 flex-1">
          <TextField
            id={`prov-${p.id}`}
            label={p.address ? "Address" : "API key"}
            type={p.address ? "text" : "password"}
            autoComplete="off"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={saved && !p.address ? "saved (hidden). Paste a new one to replace" : p.placeholder}
          />
        </div>
        <Button type="submit" variant="secondary" disabled={!draft.trim()}>Save</Button>
        <Button variant="ghost" disabled={!saved || busy} onClick={() => void test()}>
          {busy ? "Testing" : "Test"}
        </Button>
        <Button variant="ghost" disabled={!saved} onClick={() => store("")}>Forget</Button>
      </form>
      {result ? (
        <p role="status" className={`mt-2 text-xs ${result.ok ? "text-motive-cream" : "text-motive-tangerine"}`}>
          {result.ok ? "Works: " : ""}{result.text}
        </p>
      ) : null}
    </li>
  );
}

/* ----------------------------------------------------------- agent clients */

interface Client {
  id: string;
  label: string;
  where: string;
  snippet: (engine: string) => string;
  unverified?: boolean;
}

const json = (engine: string) =>
  JSON.stringify({ mcpServers: { motive: { command: engine, env: { MOTIVE_MCP_OUT: "motive-out" } } } }, null, 2);

const CLIENTS: Client[] = [
  { id: "claude", label: "Claude Code", where: "run in a terminal", snippet: (e) => `claude mcp add motive -- "${e}"` },
  { id: "codex", label: "Codex CLI", where: "run in a terminal", snippet: (e) => `codex mcp add motive -- "${e}"` },
  { id: "gemini", label: "Gemini CLI", where: "run in a terminal", snippet: (e) => `gemini mcp add motive "${e}"` },
  {
    id: "opencode",
    label: "OpenCode",
    where: "add to opencode.json",
    snippet: (e) => JSON.stringify({ mcp: { motive: { type: "local", command: [e], enabled: true } } }, null, 2),
  },
  { id: "antigravity", label: "Antigravity", where: "Agent panel → MCP servers → raw config", snippet: json },
  { id: "freebuff", label: "Freebuff", where: "its MCP settings", snippet: json, unverified: true },
];

const PATH_KEY = "motive.repoPath";

export default function Integrations() {
  const [repo, setRepo] = useState(() => localStorage.getItem(PATH_KEY) ?? "");
  const [copied, setCopied] = useState<string | null>(null);
  const engine = `${repo.trim().replace(/\/+$/, "") || "/path/to/Motive"}/engine/target/release/motive-mcp`;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel
        title="Other AI keys"
        subtitle="Keep keys for the other assistants you use. They stay in this browser and go only to that provider."
        aside={<Badge tone="mock">browser only</Badge>}
      >
        <ul className="space-y-3">
          {PROVIDERS.map((p) => <ProviderRow key={p.id} p={p} />)}
        </ul>
        <p className={`mt-3 text-xs ${CHROME.muted}`}>
          Today Motive writes concepts with Claude only; these keys are tested here and ready for features that use them. Nothing is sent to the Motive backend.
        </p>
      </Panel>

      <Panel title="Connect your coding agent" subtitle="Give Codex, Gemini, Antigravity, OpenCode or Freebuff the same Motive tools (render, variants, Blender).">
        <TextField
          id="repo-path"
          label="Where is the Motive folder?"
          hint="Used to fill in the commands below. Build the engine first: cd engine && cargo build --release"
          placeholder="/home/you/Motive"
          value={repo}
          onChange={(e) => {
            setRepo(e.target.value);
            localStorage.setItem(PATH_KEY, e.target.value);
          }}
        />
        <ul className="mt-4 space-y-3">
          {CLIENTS.map((c) => {
            const text = c.snippet(engine);
            return (
              <li key={c.id} className="rounded-lg border border-motive-wood p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{c.label}</span>
                  <span className={`text-xs ${CHROME.muted}`}>{c.where}</span>
                </div>
                <pre className="mt-2 overflow-x-auto rounded bg-motive-bg p-2 text-xs">{text}</pre>
                <div className="mt-1 flex items-center gap-3">
                  <Button
                    variant="ghost"
                    aria-label={`Copy ${c.label} setup`}
                    onClick={() => {
                      void navigator.clipboard?.writeText(text);
                      setCopied(c.id);
                    }}
                  >
                    {copied === c.id ? "Copied" : "Copy"}
                  </Button>
                  {c.unverified ? <Badge tone="mock">check its docs: format not verified</Badge> : null}
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>
    </div>
  );
}
