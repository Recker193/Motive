//! Motive engine as an MCP server (stdio, JSON-RPC 2.0, one message per line), so
//! an agent (Claude Code, OpenCode, ...) can render, export, animate and batch
//! posters with the same validation as the HTTP engine. No network, no state.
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
        {"name": "animate_poster", "description": "Animate the layers into a looping GIF (max 720x720). Layers may carry animate:{dx, dy, scale, opacity, start, end}.",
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

/// Run one tool; Ok = MCP content list, Err = message for an isError result.
fn call_tool(name: &str, mut args: Value) -> Result<Vec<Value>, String> {
    inline_files(&mut args)?;
    let endpoint = match name {
        "render_poster" => "render",
        "export_svg" => "svg",
        "animate_poster" => "animate",
        "batch_render" => "batch",
        "poster_variants" => "variants",
        "extract_palette" => "palette",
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
