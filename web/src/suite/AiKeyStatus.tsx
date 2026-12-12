import { useEffect, useState } from "react";
import { aiStatus, getAiKey } from "../lib/api";
import { CHROME } from "../components/suite-ui";

/** Shows where AI requests will get their key from, in every app. Click to open Settings. */
export function AiKeyStatus({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [server, setServer] = useState<boolean | null>(null);
  const [own, setOwn] = useState(Boolean(getAiKey()));

  useEffect(() => {
    let live = true;
    aiStatus()
      .then((s) => live && setServer(s.server_key))
      .catch(() => live && setServer(false));
    // The key is saved in Settings (same tab), so re-read it when the window regains focus or storage changes.
    const refresh = () => setOwn(Boolean(getAiKey()));
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    const timer = window.setInterval(refresh, 1500);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
      window.clearInterval(timer);
    };
  }, []);

  const state = own ? "your key" : server ? "server key" : "no key";
  const ready = own || server;
  return (
    <button
      type="button"
      onClick={onOpenSettings}
      title={
        ready
          ? `AI requests use ${state}. Open Settings to change it.`
          : "No AI key yet: apps work by hand, the AI collaborator needs a key. Open Settings."
      }
      data-ai-key={state}
      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${CHROME.focus} ${
        ready
          ? "border-motive-wood/60 bg-motive-bg/70 text-motive-cream/90"
          : "border-motive-tangerine bg-motive-velvet text-motive-cream"
      }`}
    >
      <span aria-hidden="true" className={`size-2 rounded-full ${ready ? "bg-green-500" : "bg-motive-tangerine"}`} />
      AI: {state}
    </button>
  );
}
