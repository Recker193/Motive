"use client";

import { useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type Pack = {
  promo_texts: string[];
  calendar: { date: string; platform: string; content: string }[];
  cover_prompt: string;
};

export default function Home() {
  const [title, setTitle] = useState("");
  const [genre, setGenre] = useState("pop");
  const [mood, setMood] = useState("");
  const [pack, setPack] = useState<Pack | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function generate() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API}/launch-pack`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, genre, mood }),
      });
      setPack(await res.json());
    } catch {
      setError("Nu pot contacta backend-ul. Pornește FastAPI pe portul 8000.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl p-8 space-y-6">
      <h1 className="text-3xl font-bold">Hackstage: pachet de lansare</h1>
      <p className="text-gray-500">Descrie piesa, iar AI-ul îți pregătește textele și calendarul de postări.</p>

      <div className="space-y-3">
        <input className="w-full rounded border p-2" placeholder="Titlul piesei" value={title} onChange={(e) => setTitle(e.target.value)} />
        <select className="w-full rounded border p-2" value={genre} onChange={(e) => setGenre(e.target.value)}>
          {["pop", "rap", "rock", "electronic"].map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <input className="w-full rounded border p-2" placeholder="Atmosferă (ex: nostalgic, energic)" value={mood} onChange={(e) => setMood(e.target.value)} />
        <button className="rounded bg-black px-4 py-2 text-white disabled:opacity-50" disabled={!title || loading} onClick={generate}>
          {loading ? "Se generează..." : "Generează pachetul"}
        </button>
        {error && <p className="text-red-600">{error}</p>}
      </div>

      {pack && (
        <section className="space-y-4">
          <div>
            <h2 className="font-semibold">Texte de promovare</h2>
            <ul className="list-disc pl-5">{pack.promo_texts.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          <div>
            <h2 className="font-semibold">Calendar de postări</h2>
            <ul>{pack.calendar.map((c) => <li key={c.date + c.content}>{c.date} · {c.platform} · {c.content}</li>)}</ul>
          </div>
          <div>
            <h2 className="font-semibold">Prompt pentru copertă</h2>
            <code className="text-sm">{pack.cover_prompt}</code>
          </div>
        </section>
      )}
    </main>
  );
}
