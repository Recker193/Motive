# Video soundtrack

A video timeline can carry one audio clip, usually a WAV exported by the Music
app. The clip is stored on the timeline document:

```ts
interface SoundtrackClip {
  assetId: string; // audio SuiteAsset on the shared shelf
  name: string;
  start: number; // seconds on the timeline
  trim: number; // seconds into the source
  duration: number; // seconds of the source to play
  volume: number; // 0..1
}
```

`timeline.soundtrack` is `null` when the video is silent. The optional field is
accepted by `isTimeline()` and clamped by `normaliseTimeline()`; a soundtrack
whose shelf asset is missing or is not `kind: "audio"` is dropped. The schema
string handed to the AI collaborator describes the same fields.

## UI

The Video **Soundtrack** panel lists audio assets on the shelf and exposes
start, trim, play duration and volume. It includes a native audio preview and a
remove action. The timeline draws an **Audio** lane under the clips, and the
timeline header shows a `soundtrack` badge.

## Playback

The Program monitor uses one `HTMLAudioElement` per playback run. On each
animation frame it computes:

```ts
const local = playhead - soundtrack.start;
if (local >= 0 && local < soundtrack.duration) {
  audio.currentTime = soundtrack.trim + local;
  audio.play();
}
```

Corrections are only applied when drift exceeds 0.2 s, so normal playback is not
constantly seeked. The audio pauses outside the clip window and when playback
stops.

## WebM export

The exporter keeps the canvas stream and adds a WebAudio stream:

1. `canvas.captureStream(fps)` supplies the video track.
2. An `AudioContext` creates a media-element source from the WAV.
3. A gain node applies `soundtrack.volume`.
4. `createMediaStreamDestination()` supplies an audio track, which is added to
   the canvas stream.
5. `MediaRecorder` records VP9/Opus (falling back to VP8/Opus or WebM).
6. The audio element is seeked and played from the same export clock as the
   canvas frames.
7. On stop, the audio, context and all stream tracks are closed.

The code deliberately does not `await audioContext.resume()`: in a browser that
blocks autoplay, that promise can remain pending and stall the recorder before
it starts. Recording proceeds even when audio is unavailable; the export is
still a valid silent file.

## Verification

Manual pass on 12 Dec 2026: a 15 s Warehouse WAV was attached to a 3 s 2D clip
and exported. `ffprobe` reported:

```text
stream 0: vp9 / video
stream 1: opus / audio
```

`ffmpeg -af volumedetect` measured `mean_volume: -17.9 dB` and
`max_volume: -2.1 dB`, confirming the exported audio was not silent. The
preview played, the Audio lane appeared, and there were no console errors.
