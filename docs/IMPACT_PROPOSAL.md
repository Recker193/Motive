# Impact enhancement proposal

Status: **proposal only** — nothing below is implemented yet. The current build
already has the 2D poster studio, poster generation, video editing, transitions,
camera motion, title styling, WebM export and the shared shelf.

Priorities assume the HACKSTAGE demo deadline and a single presenter driving
one path. Impact is judged by what a viewer sees in the first 90 seconds, not
by architectural completeness.

| # | Enhancement | Demo impact | Effort | Risk | Why it matters |
| --- | --- | --- | --- | --- | --- |
| 1 | **Campaign cut: poster → video** | High | M | Low | Takes the current poster version, its look/type/layout and colour accent, and builds a 3-scene video (wide, detail, title) with transitions. Turns two demos into one story: one brief → poster → motion. |
| 2 | **Real clip ingestion** | High | L | Medium | Today clips come from shelf images. Adding MP4/WebM upload, thumbnails and an in/out trim makes this a credible editor rather than a Ken Burns slideshow. Needs decoding and memory limits. |
| 3 | **AI rough cut** | High | M | Medium | The timeline schema and validator already exist. Let the collaborator choose order, trim, motion, transitions and titles from the shelf; keep the existing undo/log. Risk is provider availability, so keep the current deterministic fallback. |
| 4 | **Audio bed with waveform and ducking** | High | L | Medium | The backend already produces music assets. Add an audio track to the editor and mix it into the WebM via WebAudio; dip music under titles. This is the biggest perceived production-value jump, but the riskiest export change. |
| 5 | **Shared design tokens** | Medium–high | S–M | Low | One typed token set for look, ink/accent/surface, type scale and layout, consumed by 2D, poster generation and video titles. Stops the three surfaces drifting and makes “apply this look everywhere” a one-click demo. |
| 6 | **Transition handles and preview** | Medium | S | Low | Put draggable handles on the timeline join, show the transition name/duration on the clip, and scrub the join in place. The renderer already supports the transition window; this is mostly interaction and clarity. |
| 7 | **Platform export presets** | Medium | S | Low | Export square, story and landscape from the same timeline, with a filename that names the format. Useful for the “one brief, many posts” claim and cheap to add because format switching already exists. |

## Recommended order

1. **Campaign cut (1)** — highest story leverage for the least new infrastructure.
2. **Shared design tokens (5)** — makes the campaign cut coherent and reduces duplicate preset code.
3. **Transition handles (6)** — visible polish on the layer we just expanded.
4. **AI rough cut (3)** — only if the provider path is stable; it reuses the timeline contract.
5. **Real clips (2) and audio (4)** — schedule only with enough time for export and fallback testing.

## Success measures

- The five-step poster path and the video path both complete without console
  errors.
- A campaign cut can be produced from the current poster without re-entering
  the brief.
- WebM export still records at the selected FPS and publishes to the shelf with
  the correct parent asset.
- Every AI edit remains undoable and visible in the collaboration log.
- No new dependency enters without a licence/disclosure row.
