//! Motive engine as an MCP server (stdio, JSON-RPC 2.0, one message per line), so
//! an agent (Claude Code, OpenCode, ...) can render, export, animate and batch
//! posters with the same validation as the HTTP engine. No state. The `blender_*` tools are
//! the one exception to "no network": they call the Motive Bridge add-on on 127.0.0.1 only
//! (see `engine::blender`; token from `MOTIVE_BLENDER_TOKEN`).
//!
//! Outputs are written to `$MOTIVE_MCP_OUT` (default `./motive-out`) and the tool
//! result gives the file path (plus the PNG itself for stills). In any tool input,
//! an `"image"` string starting with `file:` is read from disk and base64-encoded.
//!
//! Register: `claude mcp add motive -- /path/to/engine/target/release/motive-mcp`

use std::io::{BufRead, Write};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::{Value, json};

const PROTOCOL_VERSION: &str = "2025-06-18";

fn tools() -> Value {
    let render = json!({
        "type": "object",
        "description": "Render request: {width, height, background:'#rrggbb', layers:[...]}. Layer types: image {image, x, y, w, h, fit?:'cover', zoom?, filter?, grade?:{exposure, contrast, saturation, temperature, vignette}}, shape {shape:'rect', x, y, w, h, color, opacity?, to_opacity?}, text {text, x, y, size, color}. See docs/CONTRACT.md.",
        "required": ["width", "height", "background", "layers"]
    });
    json!([
        {"name": "render_poster", "description": "Render a layered poster to PNG.", "inputSchema": render},
        {"name": "export_svg", "description": "Export the same layers as an editable SVG (vector rects and text).", "inputSchema": render},
        {"name": "animate_poster", "description": "Animate the layers into a looping GIF (max 720x720). Layers may carry animate:{dx, dy, scale, opacity, start, end}, or set template (slide-up, slide-left, pop, zoom-in) to animate every layer that has none.",
         "inputSchema": {"type": "object", "required": ["render"], "properties": {
            "render": render, "frames": {"type": "integer", "minimum": 2, "maximum": 48}, "fps": {"type": "integer", "minimum": 1, "maximum": 30}}}},
        {"name": "batch_render", "description": "Content automation: fill {{key}} placeholders in a template render request from each row (max 24) and render each to PNG.",
         "inputSchema": {"type": "object", "required": ["template", "rows"], "properties": {
            "template": {"type": "object"}, "rows": {"type": "array", "items": {"type": "object"}}}}},
        {"name": "poster_variants", "description": "Seeded poster variants: from one brief (title, subtitle?, details?, palette?, image?) and a seed, compose up to 12 different layouts (six archetypes, readable colour roles, fitted type, per-variant grade). Same seed gives the same posters. Saves each PNG and its editable layer document.",
         "inputSchema": {"type": "object", "required": ["title"], "properties": {
            "title": {"type": "string"}, "subtitle": {"type": "string"}, "details": {"type": "string"},
            "palette": {"type": "array", "items": {"type": "string"}, "minItems": 2, "maxItems": 6},
            "image": {"type": "string", "description": "file:/path/to/photo or base64"},
            "seed": {"type": "integer", "minimum": 0}, "count": {"type": "integer", "minimum": 1, "maximum": 12},
            "width": {"type": "integer"}, "height": {"type": "integer"}}}},
        {"name": "check_poster", "description": "QA a layer stack without a model: finds text cut off by the canvas, inside the safe margin, too small for a phone, low-contrast against what is behind it, or overlapping other text. Every issue names the layer and a concrete fix (new x/y/size/colour) to apply, then re-check until ok is true.", "inputSchema": render},
        {"name": "resize_poster", "description": "One design, many formats: re-fit a layer stack to square 1080x1080, story 1080x1920, landscape 1200x630 and a4 1240x1754 (or your own targets, max 8). Saves each PNG and returns each editable layer document. Full-canvas layers stretch to fill; everything else scales and centres.",
         "inputSchema": {"type": "object", "required": ["render"], "properties": {
            "render": render, "png": {"type": "boolean"},
            "targets": {"type": "array", "maxItems": 8, "items": {"type": "object", "required": ["name", "width", "height"], "properties": {"name": {"type": "string"}, "width": {"type": "integer"}, "height": {"type": "integer"}}}}}}},
        {"name": "kit_list", "description": "List brand kits: the 7 built-in templates and saved ones (id, name, 3-6 colours with roles main/secondary/tertiary, accent, subaccent, background, ink, mood, style). poster_variants accepts kit:<id> instead of a palette.", "inputSchema": {"type": "object", "properties": {}}},
        {"name": "kit_save", "description": "Create or update a brand kit: a name and 3-6 #rrggbb colours, each with a role: 1-2 main, 2-4 secondary, 0-2 tertiary (roles are derived when omitted). Optional extras: accent, subaccent, background, ink (#rrggbb) and up to 5 mood words. Colours are stored main first. id is made from the name unless given.",
         "inputSchema": {"type": "object", "required": ["name", "palette"], "properties": {"id": {"type": "string"}, "name": {"type": "string"},
            "palette": {"type": "array", "items": {"type": "string"}, "minItems": 3, "maxItems": 6},
            "roles": {"type": "array", "items": {"type": "string", "enum": ["main", "secondary", "tertiary"]}, "description": "one per colour"},
            "accent": {"type": "string"}, "subaccent": {"type": "string"}, "background": {"type": "string"}, "ink": {"type": "string"},
            "mood": {"type": "array", "items": {"type": "string"}, "maxItems": 5}}}},
        {"name": "kit_apply", "description": "Recolour a poster document from a kit: page, text and plain shapes (images and gradients stay). Returns the new document in `render`; pass it to render_poster. Input: kit (id) and render (the document).",
         "inputSchema": {"type": "object", "required": ["kit", "render"], "properties": {"kit": {"type": "string"}, "render": {"type": "object"}}}},
        {"name": "preview_push", "description": "Show a picture in the creative suite's Live previews tab (needs the engine server running on 127.0.0.1:$MOTIVE_ENGINE_PORT, default 8787). image: file:/path or base64. The same app+name replaces the earlier preview.",
         "inputSchema": {"type": "object", "required": ["app", "image"], "properties": {"app": {"type": "string"}, "name": {"type": "string"}, "image": {"type": "string", "description": "file:/path/to.png or base64"}}}},
        {"name": "kit_preview", "description": "Draw a brand board PNG for a kit: colour blocks sized by role with hex labels, a mock poster, accent and sub-accent chips, background, ink, mood and a type sample. Give kit (a saved or template id) or draft (an unsaved kit with name, palette, roles?, accent?, ...).",
         "inputSchema": {"type": "object", "properties": {"kit": {"type": "string"}, "draft": {"type": "object"}}}},
        {"name": "kit_delete", "description": "Delete a brand kit by id.", "inputSchema": {"type": "object", "required": ["id"], "properties": {"id": {"type": "string"}}}},
        {"name": "palette_combine", "description": "Build a 5-colour palette from one base colour: scheme monochrome, analogous, complementary, triadic or split. Always ends with a dark and a light neutral so type stays readable. Pass the result to kit_save or poster_variants.",
         "inputSchema": {"type": "object", "required": ["base", "scheme"], "properties": {"base": {"type": "string"}, "scheme": {"type": "string", "enum": ["monochrome", "analogous", "complementary", "triadic", "split"]}}}},
        {"name": "plugin_list", "description": "List the plugins the operator registered (id, name, description). Webhook URLs are never shown.",
         "inputSchema": {"type": "object", "properties": {}}},
        {"name": "plugin_send", "description": "Render a poster and deliver it to a registered plugin's webhook (JSON with the PNG in base64). Only registered plugin ids are accepted.",
         "inputSchema": {"type": "object", "required": ["plugin", "render"], "properties": {
            "plugin": {"type": "string"}, "render": render}}},
        {"name": "blender_status", "description": "Is the user's Blender running the Motive Bridge add-on? Returns Blender version, file and scene. Needs no token.",
         "inputSchema": {"type": "object", "properties": {}}},
        {"name": "blender_spatial", "description": "Understand the live Blender scene in space: real sizes and bounds, which objects touch, overlap or sit on top of others, floating and out-of-view objects (each with a fix), what the camera sees and where each object appears on screen (left/right/upper/lower). Call this before editing, and again after, to verify. Needs MOTIVE_BLENDER_TOKEN.",
         "inputSchema": {"type": "object", "properties": {"fov_deg": {"type": "number", "description": "Camera horizontal field of view; default 39.6 (50 mm lens)"}, "aspect": {"type": "number", "description": "Render width/height; default 16/9"}}}},
        {"name": "blender_place", "description": "Compute WHERE to put something without guessing coordinates: on top of an object, next to it (+x/-x/+y/-y) with a gap, toward the camera, or on the ground. Give name (existing object) or kind+scale (new primitive). Returns the location and a ready op for blender_ops.",
         "inputSchema": {"type": "object", "required": ["relation"], "properties": {
            "name": {"type": "string"}, "kind": {"type": "string", "enum": ["cube", "sphere", "plane", "cylinder", "cone"]}, "scale": {"type": "array", "items": {"type": "number"}, "minItems": 3, "maxItems": 3},
            "relation": {"type": "string", "enum": ["on_top_of", "next_to", "toward_camera", "on_ground"]}, "target": {"type": "string"},
            "direction": {"type": "string", "enum": ["+x", "-x", "+y", "-y"]}, "gap": {"type": "number"}}}},
        {"name": "blender_frame", "description": "Compute a camera position and rotation that frames objects (all solid objects by default) from an azimuth and elevation, with margin. Returns a ready set_camera op for blender_ops.",
         "inputSchema": {"type": "object", "properties": {"names": {"type": "array", "items": {"type": "string"}}, "azimuth_deg": {"type": "number"}, "elevation_deg": {"type": "number"}, "fov_deg": {"type": "number"}, "aspect": {"type": "number"}, "margin": {"type": "number"}}}},
        {"name": "blender_scene", "description": "List the objects in the user's live Blender scene (name, type, transform, colour, and motive=true for objects Motive created). Needs MOTIVE_BLENDER_TOKEN.",
         "inputSchema": {"type": "object", "properties": {}}},
        {"name": "blender_ops", "description": "Edit the live Blender scene as ONE undo step. Ops: add_primitive{kind: cube|sphere|plane|cylinder|cone, name?, location?, rotation_deg?, scale?, color?}, set_transform{name, location?, rotation_deg?, scale?}, set_color{name, color:'#rrggbb'}, add_light{kind: point|sun|area, location, energy, color?}, delete{name}, select{names}, set_world_color{color}, set_camera{location, rotation_deg}. Only objects Motive created (motive=1) can be changed or deleted; the user's own objects are refused (403). Max 200 ops per call.",
         "inputSchema": {"type": "object", "required": ["ops"], "properties": {
            "ops": {"type": "array", "maxItems": 200, "items": {"type": "object", "required": ["op"], "properties": {"op": {"type": "string"}}}}}}},
        {"name": "blender_render", "description": "Render the live Blender scene to a PNG (saved to the output folder and returned). Blender's UI is busy while it renders, so keep it small.",
         "inputSchema": {"type": "object", "properties": {
            "width": {"type": "integer", "minimum": 16, "maximum": 1920}, "height": {"type": "integer", "minimum": 16, "maximum": 1920},
            "samples": {"type": "integer", "minimum": 1, "maximum": 128}, "engine": {"type": "string", "enum": ["EEVEE", "WORKBENCH"]}}}},
        {"name": "blender_viewport", "description": "Quick low-resolution capture of the Blender scene as PNG (fast preview).",
         "inputSchema": {"type": "object", "properties": {}}},
        {"name": "blender_snapshot", "description": "Remember every object Motive created, so blender_restore can undo later AI edits.",
         "inputSchema": {"type": "object", "properties": {}}},
        {"name": "blender_restore", "description": "Put the Motive-created objects back to the last blender_snapshot.",
         "inputSchema": {"type": "object", "properties": {}}},
        {"name": "extract_palette", "description": "Dominant colours of an image as #rrggbb.",
         "inputSchema": {"type": "object", "required": ["image"], "properties": {
            "image": {"type": "string", "description": "file:/path/to/image or base64"}, "count": {"type": "integer", "minimum": 1, "maximum": 8}}}}
    ])
}

/// Replace `"image": "file:<path>"` values with the file's base64 bytes.
fn inline_files(v: &mut Value) -> Result<(), String> {
    match v {
        Value::Object(o) => {
            for (k, x) in o.iter_mut() {
                if k == "image"
                    && let Some(path) = x.as_str().and_then(|s| s.strip_prefix("file:"))
                {
                    let bytes =
                        std::fs::read(path).map_err(|e| format!("cannot read {path}: {e}"))?;
                    *x = Value::String(STANDARD.encode(bytes));
                } else {
                    inline_files(x)?;
                }
            }
        }
        Value::Array(a) => a.iter_mut().try_for_each(inline_files)?,
        _ => {}
    }
    Ok(())
}

fn save(ext: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    let dir =
        PathBuf::from(std::env::var("MOTIVE_MCP_OUT").unwrap_or_else(|_| "motive-out".into()));
    std::fs::create_dir_all(&dir).map_err(|e| format!("cannot create {}: {e}", dir.display()))?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let path = dir.join(format!("motive-{stamp}.{ext}"));
    std::fs::write(&path, bytes).map_err(|e| format!("cannot write {}: {e}", path.display()))?;
    Ok(std::fs::canonicalize(&path).unwrap_or(path))
}

fn b64(v: &Value) -> Result<Vec<u8>, String> {
    STANDARD
        .decode(v.as_str().unwrap_or_default())
        .map_err(|e| e.to_string())
}

/// Tools that talk to the user's live Blender through the Motive Bridge add-on. Only the
/// fixed operations below are forwarded, with only the documented fields.
fn blender_tool(name: &str, args: &Value) -> Result<Vec<Value>, String> {
    let bridge = engine::blender::Bridge::from_env()?;
    let text = |s: String| json!({"type": "text", "text": s});
    if let Some(endpoint) = match name {
        "blender_spatial" => Some("spatial"),
        "blender_place" => Some("spatial_place"),
        "blender_frame" => Some("spatial_frame"),
        _ => None,
    } {
        // The geometry is computed by the engine (`engine::spatial`) from the live scene.
        let (status, scene) = bridge.request("GET", "/v1/scene", None, true)?;
        if status >= 400 {
            return Err(format!("Blender bridge error {status}: {scene}"));
        }
        let mut body = args.clone();
        body["scene"] = scene;
        let out = engine::call(endpoint, body)
            .map_err(|(status, body)| format!("engine error {status}: {body}"))?;
        return Ok(vec![text(out.to_string())]);
    }
    let (status, body) = match name {
        "blender_status" => bridge.request("GET", "/v1/status", None, false)?,
        "blender_scene" => bridge.request("GET", "/v1/scene", None, true)?,
        "blender_viewport" => bridge.request("GET", "/v1/viewport", None, true)?,
        "blender_snapshot" => bridge.request("POST", "/v1/snapshot", Some(&json!({})), true)?,
        "blender_restore" => bridge.request("POST", "/v1/restore", Some(&json!({})), true)?,
        "blender_ops" => {
            let ops = args["ops"]
                .as_array()
                .filter(|o| !o.is_empty())
                .ok_or("ops must be a non-empty array")?;
            bridge.request("POST", "/v1/ops", Some(&json!({ "ops": ops })), true)?
        }
        "blender_render" => {
            let mut req = serde_json::Map::new();
            for key in ["width", "height", "samples", "engine"] {
                if let Some(v) = args.get(key) {
                    req.insert(key.into(), v.clone());
                }
            }
            bridge.request("POST", "/v1/render", Some(&Value::Object(req)), true)?
        }
        _ => return Err(format!("unknown tool {name}")),
    };
    if status >= 400 {
        return Err(format!("Blender bridge error {status}: {body}"));
    }
    if body["png_base64"].is_string() {
        let path = save("png", &b64(&body["png_base64"])?)?;
        return Ok(vec![
            text(format!(
                "Saved {}x{} PNG from Blender to {}",
                body["width"],
                body["height"],
                path.display()
            )),
            json!({"type": "image", "mimeType": "image/png", "data": body["png_base64"]}),
        ]);
    }
    Ok(vec![text(body.to_string())])
}

/// Run one tool; Ok = MCP content list, Err = message for an isError result.
fn call_tool(name: &str, mut args: Value) -> Result<Vec<Value>, String> {
    if name.starts_with("blender_") {
        return blender_tool(name, &args);
    }
    inline_files(&mut args)?;
    if name == "preview_push" {
        // The previews live in the running engine server, not in this process: go over loopback.
        let port = std::env::var("MOTIVE_ENGINE_PORT")
            .ok()
            .and_then(|p| p.parse().ok())
            .unwrap_or(8787);
        let (status, body) = engine::blender::Bridge::local(port)
            .request("POST", "/v1/previews", Some(&args), false)
            .map_err(|e| format!("engine server not reachable on port {port} (start it with `cargo run --release`): {e}"))?;
        if status >= 400 {
            return Err(format!("engine error {status}: {body}"));
        }
        return Ok(vec![json!({"type": "text", "text": body.to_string()})]);
    }
    let endpoint = match name {
        "render_poster" => "render",
        "export_svg" => "svg",
        "animate_poster" => "animate",
        "batch_render" => "batch",
        "poster_variants" => "variants",
        "extract_palette" => "palette",
        "check_poster" => "check",
        "resize_poster" => "resize",
        "kit_list" => "kits",
        "kit_save" => "kit_save",
        "kit_preview" => "kit_preview",
        "kit_apply" => "kit_apply",
        "kit_delete" => "kit_delete",
        "palette_combine" => "combine",
        "plugin_list" => "plugins",
        "plugin_send" => "plugin_send",
        _ => return Err(format!("unknown tool {name}")),
    };
    let out = engine::call(endpoint, args)
        .map_err(|(status, body)| format!("engine error {status}: {body}"))?;
    let text = |s: String| json!({"type": "text", "text": s});
    let png = |data: &Value| json!({"type": "image", "mimeType": "image/png", "data": data});
    Ok(match endpoint {
        "render" => {
            let path = save("png", &b64(&out["image"])?)?;
            vec![
                text(format!(
                    "Saved {}x{} PNG to {}",
                    out["width"],
                    out["height"],
                    path.display()
                )),
                png(&out["image"]),
            ]
        }
        "svg" => {
            let path = save("svg", out["svg"].as_str().unwrap_or_default().as_bytes())?;
            vec![text(format!("Saved SVG to {}", path.display()))]
        }
        "animate" => {
            let path = save("gif", &b64(&out["image"])?)?;
            vec![text(format!(
                "Saved {}-frame GIF at {} fps to {}",
                out["frames"],
                out["fps"],
                path.display()
            ))]
        }
        "batch" => {
            let mut paths = Vec::new();
            for item in out["images"].as_array().into_iter().flatten() {
                paths.push(save("png", &b64(&item["image"])?)?.display().to_string());
            }
            vec![text(format!(
                "Saved {} posters:\n{}",
                paths.len(),
                paths.join("\n")
            ))]
        }
        "variants" => {
            let mut lines = Vec::new();
            for v in out["variants"].as_array().into_iter().flatten() {
                let png = save("png", &b64(&v["image"])?)?;
                let doc = save("json", v["document"].to_string().as_bytes())?;
                lines.push(format!(
                    "{} (seed {}): {} + {}",
                    v["layout"].as_str().unwrap_or("?"),
                    v["seed"],
                    png.display(),
                    doc.display()
                ));
            }
            vec![text(format!(
                "Saved {} variants:\n{}",
                lines.len(),
                lines.join("\n")
            ))]
        }
        "resize" => {
            let mut lines = Vec::new();
            for v in out["sizes"].as_array().into_iter().flatten() {
                let doc = save("json", v["document"].to_string().as_bytes())?;
                let png = match v["image"].is_string() {
                    true => format!("{} + ", save("png", &b64(&v["image"])?)?.display()),
                    false => String::new(),
                };
                lines.push(format!(
                    "{} {}x{}: {png}{}",
                    v["name"].as_str().unwrap_or("?"),
                    v["width"],
                    v["height"],
                    doc.display()
                ));
            }
            vec![text(format!(
                "Saved {} sizes:\n{}",
                lines.len(),
                lines.join("\n")
            ))]
        }
        "kit_preview" => {
            let path = save("png", &b64(&out["image"])?)?;
            vec![
                text(format!("Saved kit preview to {}", path.display())),
                png(&out["image"]),
            ]
        }
        "check" | "kits" | "kit_apply" | "kit_save" | "kit_delete" | "combine" | "plugins"
        | "plugin_send" => {
            vec![text(out.to_string())]
        }
        _ => vec![text(out["colors"].to_string())],
    })
}

fn handle(msg: &Value) -> Option<Value> {
    let id = msg.get("id")?.clone(); // notifications get no reply
    let method = msg["method"].as_str().unwrap_or_default();
    let result = match method {
        "initialize" => json!({
            "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or(PROTOCOL_VERSION),
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "motive-engine", "version": env!("CARGO_PKG_VERSION")}
        }),
        "ping" => json!({}),
        "tools/list" => json!({"tools": tools()}),
        "tools/call" => {
            let name = msg["params"]["name"].as_str().unwrap_or_default();
            let args = msg["params"].get("arguments").cloned().unwrap_or(json!({}));
            match call_tool(name, args) {
                Ok(content) => json!({"content": content, "isError": false}),
                Err(e) => json!({"content": [{"type": "text", "text": e}], "isError": true}),
            }
        }
        _ => {
            return Some(json!({"jsonrpc": "2.0", "id": id,
                "error": {"code": -32601, "message": format!("method not found: {method}")}}));
        }
    };
    Some(json!({"jsonrpc": "2.0", "id": id, "result": result}))
}

fn main() {
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(msg) => handle(&msg),
            Err(e) => Some(json!({"jsonrpc": "2.0", "id": null,
                "error": {"code": -32700, "message": format!("parse error: {e}")}})),
        };
        if let Some(reply) = reply {
            let _ = writeln!(stdout, "{reply}");
            let _ = stdout.flush();
        }
    }
}
