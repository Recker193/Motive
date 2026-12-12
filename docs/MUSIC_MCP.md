# Music composition and MCP

Motive's Music app and the `motive-music` MCP server share one document:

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

There are always four drum tracks (`kick`, `snare`, `hat`, `clap`) and two
melodic tracks (`bass`, `lead`). Every track has a `steps` array whose length
is `bars * stepsPerBar`; drums use `0/1`, melodic tracks also carry `notes`
with a MIDI number per step or `-1` for a rest. `volume` is 0–1 and `muted`
is a boolean.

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
| `list_music_presets` | Drum styles, scales, keys, grid size and schema name. |
| `compose_pattern` | Generate a full six-track pattern, optionally save it. |
| `compose_chords` | Return MIDI notes for a scale-degree progression. |
| `save_music_composition` | Validate and save an edited composition. |

Example call:

```bash
MOTIVE_MUSIC_OUT=/tmp/motive-music python3 mcp/music_mcp.py <<'EOF'
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{
  "name":"compose_pattern",
  "arguments":{"style":"trap","key":"F#","mode":"dorian","bpm":140,"bars":2}
}}
EOF
```

That writes `/tmp/motive-music/<title>.json`, which can be imported into the
Music app with **Import MCP JSON**. The browser cannot speak stdio MCP, so file
import is the deliberate bridge; the same schema is validated on both sides.

## Browser Music app

`web/src/studios/music/MusicStudio.tsx` provides:

- 16-step (or multi-bar) channel rack with per-track level and mute.
- Piano roll for bass and lead, with rows generated from the selected key/mode.
- WebAudio transport (kick/snare/hat/clap plus triangle bass and saw lead).
- Offline render to 16-bit WAV, published to the shelf as an `audio` asset and
  available in the shared shelf player.
- Import of a `motive.music.v1` JSON file from the MCP server.

`web/src/studios/music/model.ts` is the browser-side contract mirror. If the
MCP schema changes, change both files together.

## Limitations

- The MCP server composes JSON; it does not synthesize or upload audio. WAV
  rendering is browser-side.
- The sequencer is monophonic per melodic track and one pattern long; it does
  not yet support clips on a playlist, automation or a mixer bus.
- The exported WAV is not automatically attached to the video timeline yet.
