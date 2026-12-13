import { useEffect, useState } from "react";
import {
  engineCheck, engineKits, enginePluginSend, enginePlugins, engineResize,
  type BrandKit, type EngineRenderRequest, type PosterIssue, type SizedPoster,
} from "../lib/api";

type SetDoc = (fn: (d: EngineRenderRequest) => EngineRenderRequest) => void;

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const btn = "rounded border border-black/20 px-3 py-1 text-sm hover:bg-black/5 disabled:opacity-50";

/** Recolour a document from a kit: page, text and shapes. Images and gradients are left alone. */
export function applyKit(d: EngineRenderRequest, kit: BrandKit): EngineRenderRequest {
  const roles = kit.roles ?? [];
  const pick = (role: string) => kit.palette.filter((_, i) => roles[i] === role);
  const fills = [...pick("main"), ...pick("secondary")];
  const ink = kit.ink ?? kit.palette[kit.palette.length - 1];
  let n = 0;
  return {
    ...d,
    background: kit.background ?? kit.palette[0],
    layers: d.layers.map((l) => {
      if (l.type === "text") return { ...l, color: ink };
      if (l.type === "shape" && !l.gradient) return { ...l, color: fills[n++ % Math.max(fills.length, 1)] ?? l.color };
      return l;
    }),
  };
}

/** Poster check, size pack, kit colours and send-to-plugin for the current 2D document. */
export default function ShipTab({ doc, setDoc }: { doc: EngineRenderRequest; setDoc: SetDoc }) {
  const [issues, setIssues] = useState<PosterIssue[] | null>(null);
  const [sizes, setSizes] = useState<SizedPoster[]>([]);
  const [kits, setKits] = useState<BrandKit[]>([]);
  const [plugins, setPlugins] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    engineKits().then(setKits).catch(() => setKits([]));
    enginePlugins().then(setPlugins).catch(() => setPlugins([]));
  }, []);

  const run = async (what: string, job: () => Promise<void>) => {
    setBusy(what);
    setNote("");
    try { await job(); } catch (e) { setNote(msg(e)); } finally { setBusy(""); }
  };

  return (
    <div className="space-y-6" aria-label="Check, sizes and kits">
      <section>
        <h3 className="font-semibold">Poster check</h3>
        <p className="text-sm opacity-70">Finds text off the canvas, low contrast, tiny type, tight margins and overlaps.</p>
        <button className={btn} disabled={!!busy} onClick={() => run("check", async () => setIssues((await engineCheck(doc)).issues))}>
          {busy === "check" ? "Checking…" : "Check poster"}
        </button>
        {issues && (issues.length === 0
          ? <p className="mt-2 text-sm">No problems found.</p>
          : <ul className="mt-2 space-y-1 text-sm">
              {issues.map((i, k) => (
                <li key={k}><strong>{i.severity === "error" ? "Error" : "Warning"}</strong>{i.layer !== null && ` · layer ${i.layer + 1}`}: {i.message} <em>{i.fix}</em></li>
              ))}
            </ul>)}
      </section>

      <section>
        <h3 className="font-semibold">Brand kit</h3>
        <p className="text-sm opacity-70">Recolour this poster from a kit: page, text and shapes.</p>
        <div className="flex flex-wrap gap-2">
          {kits.map((k) => (
            <button key={k.id} className={btn} title={k.name} onClick={() => { setDoc((d) => applyKit(d, k)); setIssues(null); }}>
              <span className="mr-1 inline-flex">{k.palette.map((c, i) => <span key={i} style={{ background: c }} className="inline-block size-3" />)}</span>{k.name}
            </button>
          ))}
          {kits.length === 0 && <span className="text-sm">No kits (engine not reachable).</span>}
        </div>
      </section>

      <section>
        <h3 className="font-semibold">Size pack</h3>
        <p className="text-sm opacity-70">Square, story, landscape and A4 from this design.</p>
        <button className={btn} disabled={!!busy} onClick={() => run("sizes", async () => setSizes((await engineResize(doc)).sizes))}>
          {busy === "sizes" ? "Resizing…" : "Make sizes"}
        </button>
        <ul className="mt-2 grid gap-3 sm:grid-cols-2">
          {sizes.map((s) => (
            <li key={s.name}>
              {s.image && <img src={`data:image/png;base64,${s.image}`} alt={s.name} className="max-h-48 border border-black/10" />}
              <p className="text-sm">{s.name} · {s.width}×{s.height}{" "}
                {s.image && <a className="underline" href={`data:image/png;base64,${s.image}`} download={`${s.name}.png`}>PNG</a>}{" "}
                <button className="underline" onClick={() => setDoc(() => s.document)}>Open as design</button>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="font-semibold">Send to an integration</h3>
        {plugins.length === 0
          ? <p className="text-sm opacity-70">No integrations registered (add plugins.json to the engine).</p>
          : <div className="flex flex-wrap gap-2">
              {plugins.map((p) => (
                <button key={p.id} className={btn} disabled={!!busy}
                  onClick={() => run("send", async () => { const r = await enginePluginSend(p.id, doc); setNote(`${p.name}: ${r.delivered ? "delivered" : "not delivered"} (${r.status})`); })}>
                  {p.name}
                </button>
              ))}
            </div>}
      </section>
      {note && <p role="status" className="text-sm">{note}</p>}
    </div>
  );
}
