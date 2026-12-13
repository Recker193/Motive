# Motive: pitch, scoring and Q&A prep

Judging weights: **Impact 30 · Functionality 25 · Originality 20 · Applicability 15 · Presentation 10**.
Everything here is what the build does today. Where something is a stub or untested it says so, because a jury that catches an overclaim marks the whole pitch down.

## 1. The pitch

**One sentence.** Motive is a creative suite (2D, 3D, video) where an artist and an AI edit the *same document*, and every hand-off between apps remembers who made what.

**Thirty seconds.** Most AI creative tools take a prompt and hand back a finished picture you can't edit. Motive does the opposite. The artist works in real editors that behave like Inkscape and DaVinci Resolve (layers, snapping, align, a timeline). The AI works in those same editors on the same layers, one undoable step at a time, labelled "AI" in a log. A shared shelf carries work from 2D to video to publishing, and each item records who made it and what it came from. A local Rust engine does the rendering, so it is fast and private. On top of that: brand kits that recolour a poster in one click, a poster checker, one-click size packs, live previews from other apps, and a catalogue of the open-source and paid tools creatives use.

**Why it matters (Impact).** Artists don't want to lose authorship to a generator, and clients increasingly need to know what is AI-made. Motive makes the AI visible, reversible and traceable by design, and the lineage record doubles as the AI-labelling most platforms are starting to require.

## 2. Demo script (4 minutes, one presenter)

| Min | Do | Say |
|---|---|---|
| 0:00 | Landing page, then "Open the suite" | "One window, three editors, one shelf." |
| 0:20 | 2D: drag a layer so it snaps to the page edge (pink guide appears), select three layers, Align and Distribute | "Inkscape-style snapping and alignment, not a canvas toy." |
| 0:40 | 2D > Check & Ship: Check poster, click a brand kit (page, text and shapes recolour), Make sizes | "A poster check, one-click brand colours and every format, all from the engine, no AI needed." |
| 0:50 | Ask the AI: "make it feel like a velvet jazz-club poster", then Undo one change | "The AI edits my layers. I keep what I like and undo the rest." |
| 1:30 | Publish to shelf, open Video, add the poster, trim by dragging an edge, drag to reorder, add a title, press S to split, Ctrl+Z | "Resolve-style timeline, every edit undoable." |
| 2:30 | Export WebM, publish to shelf | "Exported locally in the browser, parented to the poster." |
| 3:00 | Shelf: show origin (artist / ai / engine) and parent | "This is the lineage. Every piece can be traced." |
| 3:10 | Tools archive: open the page signed out (Pro cards locked), sign up, demo checkout to Pro, cards unlock | "A map of the tools creatives use, with a demo subscription. No real payment." |
| 3:20 | Promo: one brief becomes N poster variants in one batch | "One idea, many formats, in a single engine call." |
| 3:45 | Publish tab: show the confirm step (do **not** post live) | "Nothing posts without the artist's confirmation." |

**Never do live:** post to a real account, paste an API key on screen, rely on real Blender, Krita/Inkscape/Resolve bridges (never run against the real apps), or the image-ml high-quality repair (not merged). Keep the fallback video one click away.

## 3. Scoring against the criteria (honest self-assessment)

| Criterion (weight) | Where we are strong | Where we are exposed | What to say |
|---|---|---|---|
| **Impact (30)** | Clear problem (authorship and AI transparency), working lineage, AI is undoable and labelled | The 3D app depends on a Blender bridge we only tested against a fake | Lead with authorship and traceability, then show it working in 2D and Video |
| **Functionality (25)** | The 2D to video to shelf path runs end to end with real files; engine (136 tests), backend (52 tests) and web gates pass; kits, poster check, size pack and the tools archive work in the browser | Video export has no sound unless a soundtrack is chosen and the WebM has no duration in its header (MediaRecorder); backend video generation is a stub; image generation is a mock SVG; quick chat needs an Anthropic key; the Krita, Inkscape and Resolve bridges were never run against the real apps; about half the archive's licences are marked unverified | Demo only the path that works; name the stubs before they are found |
| **Originality (20)** | The AI works inside the artist's document and every step is labelled and undoable; the shelf has lineage; the engine is also an MCP server | "AI assistant in an editor" is a crowded idea | Stress lineage and the shared-document model, not "we have AI" |
| **Applicability (15)** | Runs locally, bring-your-own key, MIT/Apache/OFL dependencies only, disclosure log; accounts with self-service deletion; Fly.io + Vercel deployment files; terms, privacy and cookie documents that match what the code stores | No teams, demo checkout only (no real payments), SQLite on one machine, hosted engine has no login | "A solo artist or small studio can use this today" |
| **Presentation (10)** | Polished landing page, consistent look, dark/light/accent themes | Easy to run long; live demos fail | Rehearse to 4:00, use the fallback video |

## 4. Are the tools efficient?

Measured on the demo machine (release build, 1080×1350 poster, 10 runs):

- **Engine render to PNG: median 2 ms, worst 8 ms.** SVG export under 1 ms. The preview re-renders on every edit with no visible wait.
- **Front end:** production build is about 2.3 MB on disk; the 3D hero scene chunk is about 7.6 kB gzipped.
- **Editing is direct manipulation**, not form-filling: 2D has drag, marquee, snap to page and layers with guide lines, grid snap, align to seven reference types, distribute by gaps or centres, duplicate, rotate, undo. Video has drag-to-trim, drag-to-reorder, drag titles, scrub, split, undo/redo, and keyboard shortcuts (Space, S, Delete, arrows, Home/End, Ctrl+Z).
- **Weak spots to own:**
  - Video export records in real time (a 9 s timeline takes 9 s to export).
  - No resize-handle snapping and no pull-out ruler guides in 2D.
  - 3D framerate has only been checked on software rendering, not a real GPU.
  - No multi-track video; one video lane, one audio lane, one title lane.

## 5. Who answers what

Each person owns their lane's questions. If a question belongs to another lane, hand it over by name rather than guessing.

### Captain / frontend (Recker193): product, scope, UI
- *What is it and who is it for?* Artists and small studios who want AI help without losing authorship.
- *Why a suite, not one app?* Real work crosses tools; the shelf and lineage only matter when work moves between them.
- *What did you cut?* Teams, real payments (the subscription is a demo checkout), a plugin marketplace, multi-provider AI. Said on purpose.
- *How did you divide the work?* Three lanes (frontend, backend, engine and integration) with reviewed PRs to a protected main.
- *Is the UI really like Inkscape and Resolve?* Same layout ideas and shortcuts (snapping, align panel, media pool, program monitor, tabbed inspector, timeline). It is inspired by them, not a clone.

### Backend (Matei): accounts, AI route, storage, security
- *How does the AI work?* One route, `/api/v1/ai/assist`. Claude returns a structured edit, the backend validates it against a schema, the UI applies it as one undoable step.
- *Where does the API key go?* Entered in Settings, kept in the browser, sent per request, never stored or logged by the backend.
- *What if there is no key or the provider is down?* Every app works by hand; the offline concept is clearly labelled as an offline mock.
- *Auth and data?* JWT login, SQLite for the slice; Go modular monolith is the scale path, not built.
- *What is stubbed?* Backend video generation (text file), image generation (mock SVG). Say so.

### Engine and integration (PRSro): Rust engine, MCP, kits, deployment
- *What are brand kits?* 3 to 6 colours with roles (1-2 main, 2-4 secondary, 0-2 tertiary) plus accent, sub-accent, page and text colours and a mood. A kit recolours a poster, drives the seeded variants, and draws a brand board.
- *What is the tools archive?* A catalogue of 47 open-source and paid creative tools with links and setup notes. Free entries are open; Pro entries need the demo subscription. Licences marked unverified are exactly that.
- *Can another app show its work in Motive?* Yes: any app can push a picture to the Live previews tab (`bridges/motive_push.py`, tested). The Krita, Inkscape and Resolve scripts exist but were not run against the real apps.
- *How is it deployed?* Web on Vercel, backend and engine on Fly.io (Frankfurt). The hosted engine serves only the stateless routes, because it has no login.
- *Why Rust?* Local, fast (2 ms renders), deterministic, no upload of the artist's files.
- *What does it do?* Compositing, text, gradients and textures, filters, colour grade, SVG export, GIF motion, batch templating, palette, variants, and an MCP server so coding agents can drive the same tools.
- *Does PNG match SVG?* Yes, tested for parity; noise textures are approximate.
- *How do you know it works?* Cargo tests (including paint) pass with clippy clean; Playwright runs with real images and real mouse drags for 2D snapping and video editing.
- *What did the merge involve?* Combining the frontend person's router app with the suite; conflicts in the 2D studio were resolved by hand.

### Video, sound and 3D (Gemini's lane; a human must be able to answer)
- *Is the video editor real?* Yes: timeline editing and WebM export run in the browser (MediaRecorder + canvas), verified with real photos and screenshots.
- *Sound?* A generated soundtrack can be attached and the export code adds it as an audio track (I have not verified an exported file with sound, so test it before claiming it). The exported file has no duration metadata, which some players show as unknown length.
- *3D?* Raw three.js scenes and a Rust bridge to Blender over MCP. The bridge was tested against a fake; real Blender is **not** verified. Do not demo it live.

### 2D editor (Freebuff's lane; a human must be able to answer)
- *Snapping?* Layer edges and centres snap to the page and to other layers within 6 screen pixels, with guide lines; separate 8 px grid snap; toggle in the toolbar.
- *Align?* Relative to selection, page, drawing, first, last, biggest or smallest; distribute by gaps or centres.
- *Colour and style?* Muted curated palettes, textures, gradients, image filters; apply a palette in one click.

## 6. Hard questions and how to reply

| Question | Reply |
|---|---|
| "Is this just a ChatGPT wrapper?" | "The AI is one route. The product is the editors, the local engine, the shared shelf and the lineage record. Without a key, every app still works by hand." |
| "What's actually AI here?" | "Claude edits the artist's layers or timeline through a validated schema. Poster variants and renders are the Rust engine, not AI. Image generation is a mock today." |
| "Did you write all of this in 24 hours?" | "We built it at the event with AI coding assistants, which are listed in the disclosure log with every library and asset. Nothing pre-event is in the repository." |
| "How do you stop it posting something bad?" | "Posting needs a per-post confirmation by the artist. AI-made images get a disclosure line. Agents and MCP cannot trigger a post." |
| "What about the artist's data and keys?" | "Rendering is local. Keys stay in the browser. The backend never stores or logs them." |
| "Does it scale?" | "Honestly, no, by design for the slice: SQLite, one user. The contract between UI, backend and engine is versioned, and the stated path is a Go service later." |
| "Why not just use Inkscape plus Resolve?" | "Those don't share a document with an AI, and they don't carry authorship between them. Motive's difference is the shared shelf with lineage." |
| "Show me the 3D." | "The scenes and the Blender bridge exist, but I won't run real Blender live; here is the recorded path." (Only say this if true at that moment.) |
| "The export has no sound / length." | "Sound mixes in when a soundtrack is attached. The WebM header has no duration because browsers' MediaRecorder omits it; a remux step would fix it and is on the list." |
| "What would you do next?" | "Real clip ingestion, audio ducking, resize-handle snapping, multi-track video, then the backend scale path." |
| "Can a user delete their data?" | "Yes: Settings > Delete account removes the account, projects, files, tasks and subscription from the server after a password check. Browser storage is cleared too. There are no cookies and no analytics." |
| "What failed?" | Pick one true thing: the first video layout was a form, we rebuilt it as a Resolve-style workspace; or a merge between lanes forced a branch reconciliation. Honest and short. |

## 7. Rules for everyone in the room

1. Answer only for your lane; pass the rest by name.
2. If you don't know, say "I'd have to check, but here is what I did verify."
3. Never claim anything in the "Where we are exposed" column works.
4. Never paste a key or post to a live account during the demo.
5. Stay on the demo path; if it breaks, switch to the fallback video, don't debug on stage.

## 8. Before 22:00 checklist

- [ ] Run the full demo path once on the demo machine, including Check & Ship, the archive unlock and the Publish confirm step (`docs/RUNBOOK.md`).
- [ ] Hosted site: run `seed_plans.py` on the live backend (plans are empty until then, so the Pro checkout fails); never run `seed.py` there.
- [ ] Fallback video recorded and on two devices.
- [ ] Disclosure log has rows for the hero 3D files, the prism and sequencer scenes, TiltGlare and the snapping and video-editing changes.
- [ ] Secret scan and IP report clean.
- [ ] Each person has read their section in §5 aloud once.
