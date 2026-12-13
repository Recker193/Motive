# Preview bridges

Small scripts that send what you are working on in another app to the Motive creative suite
(**Tools > Live previews**). They talk to the local engine only (`127.0.0.1:8787`, started with
`cargo run --release` in `engine/`). Nothing leaves your machine.

| App | How | Tested here |
|---|---|---|
| Any app | `python bridges/motive_push.py --app NAME file.png`, or `--watch file.png` to re-send on every save/export | yes |
| Krita | copy `krita/pykrita/*` and `motive_push.py` (into `motive_preview/`) into Krita's `pykrita` folder, enable "Motive preview", then Tools > Scripts > Send to Motive | no (needs Krita) |
| Inkscape | copy `inkscape/*` and `motive_push.py` into the user extensions folder; Extensions > Motive > Send to Motive | no (needs Inkscape) |
| DaVinci Resolve | `resolve/motive_resolve_push.py` from Workspace > Scripts (free edition) or externally (Studio only) | no (needs Resolve) |
| Blender | use the Motive Bridge add-on (`blender/`) and the `blender_viewport` MCP tool | yes (fake bridge) |

API: `POST /v1/previews {app, name, image}` (base64 PNG/JPEG/WebP), `GET /v1/previews`,
`GET /v1/previews/{id}/image`, `DELETE /v1/previews`. Pushing the same `app` + `name` replaces that
preview, which gives a live view.
