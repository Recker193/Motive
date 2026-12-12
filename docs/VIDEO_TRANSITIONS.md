# Video transitions

The video app stores a transition on each clip. It describes the join from
that clip to the **next** clip in `timeline.clips` order, so the last clip's
value is inert and the inspector disables it.

```ts
type Transition = "cut" | "crossfade" | "dip" | "wipe-left" | "wipe-right";
```

## Semantics

| Value | Behaviour |
| --- | --- |
| `cut` | Hard change at the boundary. |
| `crossfade` | The next clip is drawn over the current clip with opacity rising 0→1. |
| `dip` | The current clip darkens to black, then the next clip brightens from black. |
| `wipe-left` | The next clip is revealed from the right edge, moving left. |
| `wipe-right` | The next clip is revealed from the left edge, moving right. |

`wipe-left` and `wipe-right` use a clipped full-opacity draw of the next clip;
they are not opacity fades.

## Timing

The transition window is:

```ts
const fade = Math.min(0.6, current.duration / 2, next.duration / 2);
```

So transitions last at most 0.6 s and never consume more than half of either
clip. At the outgoing clip's end the crossfade/wipe is fully resolved; a dip is
fully black at the exact boundary and fades in over the incoming clip.

## Rendering order

`drawTimeline()` in `web/src/studios/video/render.ts` draws:

1. The active clip at its local progress.
2. The outgoing transition (crossfade, wipe clip, or black overlay).
3. A dip fade-in overlay when the previous clip's transition was `dip`.
4. Title overlays and their alignment/animation.

Camera motion and grades are applied by `drawClip()` before the transition
composite, so a zoom or pan continues through the transition rather than
resetting at the cut.

## Validation and persistence

- `isTimeline()` accepts the five transition values; unknown values are
  normalised to `cut` in `normaliseTimeline()`.
- The timeline schema string in `model.ts` is included in AI-edited documents,
  so the collaborator is told the same vocabulary.
- Titles and clips are plain JSON; transitions survive split/duplicate because
  those operations spread the source clip.

## Manual verification

With two 3-second clips and a `dip` on the first clip, seeking to 2.7 s and
2.98 s should show a substantial drop in average frame brightness (measured
26.1 → 1.4 in the last pass). Switching the same join to `wipe-left` should
produce a different composited frame at the same playhead. The inspector shows
`Dip to black (0.6s)`, `Wipe left (0.6s)` and `Wipe right (0.6s)`.
