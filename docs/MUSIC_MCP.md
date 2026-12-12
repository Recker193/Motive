# Music composition and MCP

Motive's Music app and the `motive-music` MCP server share two documents.

A **pattern** is `motive.music.v1`:

```json
{
  "schema": "motive.music.v1",
  "title": "Motive beat",
  "tempo": 120,
  "bars": 1,
  "stepsPerBar": 16,
  "key": "C",
  "mode": "minor",
  "tracks": []
}
```

A **playlist** is `motive.music.song.v1`:

```json
{
  "schema": "motive.music.song.v1",
  "title": "Warehouse set",
  "patterns": []
}
```

Patterns play left to right. Each pattern owns its tempo, key and bars, so a
set can change feel between sections.

There are always four drum tracks (`kick`, `snare`, `hat`, `clap`) and two
melodic tracks (`bass`, `lead`). Every track has a `steps` array whose length
is `bars * stepsPerBar`; drums use `0/1`, melodic tracks also carry `notes`
with a MIDI number per step or `-1` for a rest. `volume` is 0–1 and `muted`
is a boolean. Bass and lead tracks carry a `preset` id from the free instrument
library.

## Free instrument library

The ten synth patches are original oscillator/filter/envelope recipes, not
sample files. They are free to use and CC0, and the same list is exposed by
`list_instruments` and shown in the Music app's instrument library:

| Family | Patches |
| --- | --- |
| Bass | `sub`, `warm`, `upright`, `acid` |
| Lead | `saw`, `glass`, `pluck`, `square`, `pad`, `bells` |

A preset stores `oscillator`, `attack`, `decay`, `sustain`, `release`, `cutoff`,
`resonance`, `gain`, a description and its licence. The browser synthesizes
them with WebAudio; MCP uses the ids when composing.

## Themes

Themes are starter songs, not a separate audio format. A theme supplies a
tempo, key, mode, drum style, two instrument patches, a chord progression and
three sections (intro, groove, lift). The browser's **Generate theme** button
replaces the playlist with those three patterns; MCP exposes the same metadata
through `list_music_themes` and `compose_theme`.

Available themes: `noir`, `sunrise`, `arcade`, `warehouse`, `lofi`.

## MCP tools

The server is registered in `.mcp.json` as `motive-music`:

```json
"motive-music": {
  "command": "python3",
  "args": ["mcp/music_mcp.py"],
  "env": { "MOTIVE_MUSIC_OUT": "motive-out/music" }
}
```

| Tool | Purpose |
| --- | --- |
| `list_music_presets` | Styles, scales, keys, themes, instruments and schemas. |
| `list_instruments` | The ten CC0 synth patches and synthesis fields. |
| `list_music_themes` | Theme tempo/key/mode, patches and sections. |
| `compose_pattern` | Generate a pattern, with optional bass/lead presets. |
| `compose_theme` | Generate a three-pattern `motive.music.song.v1` playlist. |
| `compose_chords` | MIDI notes for a scale-degree progression. |
| `save_music_composition` | Validate and save an edited pattern. |
| `save_music_playlist` | Validate and save an edited/reordered playlist. |

Example theme call:

```bash
MOTIVE_MUSIC_OUT=/tmp/motive-music python3 mcp/music_mcp.py <<'EOF'
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{
  "name":"compose_theme",
  "arguments":{"theme":"warehouse"}
}}
EOF
```

That writes `/tmp/motive-music/warehouse-set-playlist.json`, which can be
imported into the Music app with **Import MCP JSON**. The browser cannot speak
stdio MCP, so file import is the deliberate bridge; both sides validate the
same schemas.

## Browser Music app

`web/src/studios/music/MusicStudio.tsx` provides:

- Ordered playlist with duplicate, new, remove and move controls.
- Theme starter generation for the five themes.
- 16-step (or multi-bar) channel rack with per-track level and mute.
- Piano roll for bass and lead, plus per-track instrument selection.
- Free instrument library with one-click bass/lead assignment.
- WebAudio transport that plays the whole playlist.
- Offline render of the whole playlist to 16-bit WAV, published to the shelf
  as an `audio` asset and playable in the shared shelf.
- Import of either `motive.music.v1` or `motive.music.song.v1` JSON.

`web/src/studios/music/model.ts` is the browser-side contract mirror. If the
MCP schema changes, change both files together.

## From Music to Video

A WAV exported by Music appears on the shared shelf. In Video, the
**Soundtrack** panel can place that asset under the timeline with start, trim,
duration and volume. Playback syncs the audio element to the playhead, and the
WebM export adds the audio through `MediaStreamAudioDestinationNode`, recording
an Opus track alongside VP9 video. The export never awaits `AudioContext.resume()`
because browsers can leave that promise pending when autoplay is blocked.

See `docs/VIDEO_SOUNDTRACK.md` for the soundtrack document and verification.

## Limitations

- The MCP server composes JSON; it does not synthesize or upload audio. WAV
  rendering is browser-side.
- The sequencer is monophonic per melodic track; there is no automation or
  mixer bus yet.
- A video has one soundtrack asset, not an arbitrary audio track stack.
