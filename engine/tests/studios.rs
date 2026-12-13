//! The studio endpoints that reuse the poster's layer stack: colour grade (in
//! /v1/render), SVG export, batch templating, and the MCP server binary.

use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};

use axum::{
    body::Body,
    http::{Request, StatusCode, header},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use engine::app;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

async fn post(uri: &str, payload: Value) -> (StatusCode, Value) {
    let response = app()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri(uri)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(payload.to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap())
}

fn fixture() -> Value {
    serde_json::from_str(include_str!("../fixtures/demo_render.json")).unwrap()
}

fn png_pixel(body: &Value, x: u32, y: u32) -> [u8; 4] {
    let bytes = STANDARD.decode(body["image"].as_str().unwrap()).unwrap();
    image::load_from_memory(&bytes)
        .unwrap()
        .to_rgba8()
        .get_pixel(x, y)
        .0
}

#[tokio::test]
async fn grade_changes_only_the_image_layer() {
    let plain = fixture();
    let mut graded = fixture();
    graded["layers"][0]["grade"] = json!({"saturation": 0.0, "exposure": -1.0});
    let (s1, a) = post("/v1/render", plain).await;
    let (s2, b) = post("/v1/render", graded).await;
    assert_eq!((s1, s2), (StatusCode::OK, StatusCode::OK));
    let p = png_pixel(&b, 800, 300);
    assert_eq!(p[0], p[1], "zero saturation is grey");
    assert_ne!(png_pixel(&a, 800, 300), p);
    assert_eq!(
        png_pixel(&a, 10, 10),
        png_pixel(&b, 10, 10),
        "background untouched"
    );
}

#[tokio::test]
async fn grade_out_of_range_is_rejected() {
    let mut req = fixture();
    req["layers"][0]["grade"] = json!({"vignette": 2.0});
    let (status, body) = post("/v1/render", req).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        body["error"]["details"]["field"],
        "layers[0].grade.vignette"
    );
}

#[tokio::test]
async fn svg_keeps_vectors_and_escapes_text() {
    let mut req = fixture();
    req["layers"][2]["text"] = json!("JAZZ & <BLUES>");
    req["layers"].as_array_mut().unwrap().push(
        json!({"type": "shape", "shape": "rect", "x": 0, "y": 900, "w": 1080, "h": 450,
                     "color": "#0b0d1a", "opacity": 0, "to_opacity": 1}),
    );
    let (status, body) = post("/v1/svg", req).await;
    assert_eq!(status, StatusCode::OK);
    let svg = body["svg"].as_str().unwrap();
    assert!(
        svg.starts_with("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1080\" height=\"1350\"")
    );
    assert!(svg.contains(
        "<path id=\"layer2\" aria-label=\"JAZZ &amp; &lt;BLUES&gt;\" fill=\"#f5f5f5\" d=\"M"
    ));
    assert!(svg.contains("<image id=\"layer0\" x=\"540\" y=\"0\" width=\"540\" height=\"675\""));
    assert!(svg.contains(
        "<rect id=\"layer1\" x=\"80\" y=\"920\" width=\"320\" height=\"14\" fill=\"#ff3cac\""
    ));
    assert!(svg.contains("stop-opacity=\"0\"") && svg.contains("fill=\"url(#fade3)\""));
    assert!(svg.ends_with("</svg>"));
}

#[tokio::test]
async fn svg_validates_like_render() {
    let mut req = fixture();
    req["width"] = json!(0);
    let (status, _) = post("/v1/svg", req).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn batch_fills_rows_and_varies_numbers() {
    let mut template = fixture();
    template["layers"][2]["text"] = json!("{{title}}");
    template["layers"][1]["color"] = json!("{{accent}}");
    template["width"] = json!("{{w}}");
    let rows = json!([
        {"title": "MONDAY JAZZ", "accent": "#e07a1f", "w": 1080},
        {"title": "TUESDAY SOUL", "accent": "#7a1f2b", "w": 900}
    ]);
    let (status, body) = post("/v1/batch", json!({"template": template, "rows": rows})).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    let images = body["images"].as_array().unwrap();
    assert_eq!(images.len(), 2);
    assert_eq!(images[1]["width"], 900);
    assert_eq!(png_pixel(&images[0], 90, 925), [0xe0, 0x7a, 0x1f, 255]);
    assert_eq!(png_pixel(&images[1], 90, 925), [0x7a, 0x1f, 0x2b, 255]);
}

#[tokio::test]
async fn batch_reports_the_bad_row_and_limits_rows() {
    let mut template = fixture();
    template["layers"][1]["color"] = json!("{{accent}}");
    let rows = json!([{"accent": "#e07a1f"}, {"accent": "orange"}]);
    let (status, body) = post("/v1/batch", json!({"template": template, "rows": rows})).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["details"]["row"], 1);

    let rows: Vec<Value> = (0..25).map(|_| json!({})).collect();
    let (status, _) = post("/v1/batch", json!({"template": fixture(), "rows": rows})).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[test]
fn mcp_server_lists_tools_and_renders_to_a_file() {
    let out = std::env::temp_dir().join(format!("motive-mcp-test-{}", std::process::id()));
    let mut child = Command::new(env!("CARGO_BIN_EXE_motive-mcp"))
        .env("MOTIVE_MCP_OUT", &out)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let mut ask = |msg: Value| -> Value {
        writeln!(stdin, "{msg}").unwrap();
        serde_json::from_str(&lines.next().unwrap().unwrap()).unwrap()
    };

    let init = ask(json!({"jsonrpc": "2.0", "id": 1, "method": "initialize",
        "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "0"}}}));
    assert_eq!(init["result"]["serverInfo"]["name"], "motive-engine");
    let list = ask(json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}));
    let names: Vec<&str> = list["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["name"].as_str().unwrap())
        .collect();
    assert_eq!(
        names,
        [
            "render_poster",
            "export_svg",
            "animate_poster",
            "batch_render",
            "poster_variants",
            "check_poster",
            "resize_poster",
            "kit_list",
            "kit_save",
            "kit_apply",
            "preview_push",
            "kit_preview",
            "kit_delete",
            "palette_combine",
            "plugin_list",
            "plugin_send",
            "blender_status",
            "blender_spatial",
            "blender_place",
            "blender_frame",
            "blender_scene",
            "blender_ops",
            "blender_render",
            "blender_viewport",
            "blender_snapshot",
            "blender_restore",
            "extract_palette"
        ]
    );

    let call = ask(json!({"jsonrpc": "2.0", "id": 3, "method": "tools/call",
        "params": {"name": "render_poster", "arguments": fixture()}}));
    assert_eq!(call["result"]["isError"], false, "{call}");
    assert_eq!(call["result"]["content"][1]["mimeType"], "image/png");
    let text = call["result"]["content"][0]["text"].as_str().unwrap();
    let path = text.rsplit(" to ").next().unwrap();
    assert!(std::fs::read(path).unwrap().starts_with(b"\x89PNG"));

    let bad = ask(json!({"jsonrpc": "2.0", "id": 4, "method": "tools/call",
        "params": {"name": "render_poster", "arguments": {"width": 0, "height": 1, "background": "#000000"}}}));
    assert_eq!(bad["result"]["isError"], true);
    let missing = ask(json!({"jsonrpc": "2.0", "id": 5, "method": "tools/call",
        "params": {"name": "extract_palette", "arguments": {"image": "file:/nonexistent/x.png"}}}));
    assert_eq!(missing["result"]["isError"], true);

    drop(stdin);
    child.wait().unwrap();
    let _ = std::fs::remove_dir_all(out);
}

fn blank(layers: Value) -> Value {
    json!({"width": 200, "height": 200, "background": "#000000", "layers": layers})
}

#[tokio::test]
async fn ellipse_fills_its_centre_not_its_corners() {
    let req = blank(
        json!([{"type": "shape", "shape": "ellipse", "x": 20, "y": 40, "w": 160, "h": 120, "color": "#e07a1f"}]),
    );
    let (status, body) = post("/v1/render", req).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(png_pixel(&body, 100, 100), [0xe0, 0x7a, 0x1f, 255]);
    assert_eq!(
        png_pixel(&body, 22, 42),
        [0, 0, 0, 255],
        "box corner stays empty"
    );
    let rim = png_pixel(&body, 20, 100); // left edge of the ellipse: partially covered
    assert!(rim[0] > 0 && rim[0] < 0xe0, "antialiased rim, got {rim:?}");
}

#[tokio::test]
async fn rotation_turns_a_wide_bar_upright_and_360_is_identity() {
    let bar = |rotation: f32| {
        blank(
            json!([{"type": "shape", "shape": "rect", "x": 40, "y": 95, "w": 120, "h": 10,
                       "color": "#ffffff", "rotation": rotation}]),
        )
    };
    let (_, flat) = post("/v1/render", bar(0.0)).await;
    let (_, upright) = post("/v1/render", bar(90.0)).await;
    let (_, full) = post("/v1/render", bar(360.0)).await;
    assert_eq!(png_pixel(&flat, 50, 100)[0], 255);
    assert_eq!(
        png_pixel(&upright, 50, 100)[0],
        0,
        "the bar left the horizontal"
    );
    assert_eq!(
        png_pixel(&upright, 100, 50)[0],
        255,
        "and stands vertically around its centre"
    );
    assert_eq!(flat["image"], full["image"]);
}

#[tokio::test]
async fn rotated_text_and_images_render_and_bad_rotation_is_rejected() {
    let mut req = fixture();
    req["layers"][0]["rotation"] = json!(-12.5);
    req["layers"][2]["rotation"] = json!(30);
    let (status, _) = post("/v1/render", req).await;
    assert_eq!(status, StatusCode::OK);

    let mut bad = fixture();
    bad["layers"][1]["rotation"] = json!(5000);
    let (status, body) = post("/v1/render", bad).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["details"]["field"], "layers[1].rotation");

    let unknown = blank(
        json!([{"type": "shape", "shape": "star", "x": 0, "y": 0, "w": 9, "h": 9, "color": "#ffffff"}]),
    );
    let (status, _) = post("/v1/render", unknown).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn svg_exports_ellipses_and_rotation() {
    let req = blank(
        json!([{"type": "shape", "shape": "ellipse", "x": 20, "y": 40, "w": 160, "h": 120,
                            "color": "#e07a1f", "rotation": 45}]),
    );
    let (status, body) = post("/v1/svg", req).await;
    assert_eq!(status, StatusCode::OK);
    let svg = body["svg"].as_str().unwrap();
    assert!(svg.contains(r#"<ellipse id="layer0" transform="rotate(45 100 100)" cx="100" cy="100" rx="80" ry="60""#), "{svg}");
}

fn brief(seed: u64, count: u64) -> Value {
    json!({"title": "Night Market on the Old Bridge", "subtitle": "Street food & jazz",
           "details": "Fri 14 Nov", "seed": seed, "count": count, "render": false})
}

#[tokio::test]
async fn variants_are_deterministic_per_seed_and_differ_between_seeds() {
    let (s, a) = post("/v1/variants", brief(7, 6)).await;
    let (_, b) = post("/v1/variants", brief(7, 6)).await;
    let (_, c) = post("/v1/variants", brief(8, 6)).await;
    assert_eq!(s, StatusCode::OK, "{a}");
    assert_eq!(a, b, "same seed, same posters");
    assert_ne!(a["variants"], c["variants"], "another seed, other posters");

    let layouts: std::collections::HashSet<&str> = a["variants"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v["layout"].as_str().unwrap())
        .collect();
    assert_eq!(layouts.len(), 6, "six variants use six different layouts");
    let docs: std::collections::HashSet<String> = a["variants"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v["document"].to_string())
        .collect();
    assert_eq!(docs.len(), 6);
}

#[tokio::test]
async fn variant_documents_render_and_stay_on_canvas() {
    let mut req = brief(42, 12);
    req["render"] = json!(true);
    req["width"] = json!(800);
    req["height"] = json!(1000);
    let (status, out) = post("/v1/variants", req).await;
    assert_eq!(status, StatusCode::OK, "{out}");
    for v in out["variants"].as_array().unwrap() {
        let doc = &v["document"];
        assert_eq!(
            (doc["width"].as_u64(), doc["height"].as_u64()),
            (Some(800), Some(1000))
        );
        let bytes = STANDARD.decode(v["image"].as_str().unwrap()).unwrap();
        assert_eq!(image::load_from_memory(&bytes).unwrap().width(), 800);
        // The returned document is editable as-is: /v1/render accepts it.
        let (s, _) = post("/v1/render", doc.clone()).await;
        assert_eq!(
            s,
            StatusCode::OK,
            "variant {} ({})",
            v["index"],
            v["layout"]
        );
        for l in doc["layers"].as_array().unwrap() {
            if l["type"] == "text" && l.get("rotation").is_none() {
                assert!(l["x"].as_i64().unwrap() >= 0, "text starts on canvas: {l}");
            }
        }
    }
}

#[tokio::test]
async fn variants_use_a_hero_image_and_keep_documents_light() {
    let hero = fixture()["layers"][0]["image"].clone();
    let mut req = brief(3, 6);
    req["image"] = hero;
    req["render"] = json!(true);
    let (status, out) = post("/v1/variants", req).await;
    assert_eq!(status, StatusCode::OK, "{out}");
    let docs = out["variants"].to_string();
    assert!(
        docs.contains("\"@hero\""),
        "documents carry the placeholder"
    );
    assert!(
        out["variants"][0]["document"].to_string().len() < 20_000,
        "documents must not embed the photo"
    );
    assert_eq!(out["hero_placeholder"], "@hero");
}

#[tokio::test]
async fn variants_reject_bad_input() {
    for (patch, field) in [
        (json!({"count": 13}), "count"),
        (json!({"count": 0}), "count"),
        (json!({"title": "  "}), "title"),
        (json!({"palette": ["#fff"]}), "palette"),
        (json!({"palette": ["#000000", "red"]}), "palette"),
        (json!({"width": 50}), "width"),
        (json!({"details": "x".repeat(121)}), "details"),
    ] {
        let mut req = brief(1, 2);
        for (k, v) in patch.as_object().unwrap() {
            req[k] = v.clone();
        }
        let (status, body) = post("/v1/variants", req).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{field}: {body}");
        assert_eq!(body["error"]["details"]["field"], field);
    }
}

// ---- Blender MCP tools against a fake Motive Bridge -------------------------------

type Seen = std::sync::Arc<std::sync::Mutex<Vec<(String, String, String, String, String)>>>;

/// Serves `connections` requests on an ephemeral loopback port, answering by path, and
/// records (method, path, host header, token header, body) for each.
fn fake_bridge(connections: usize) -> (u16, Seen, std::thread::JoinHandle<()>) {
    use std::io::Read;
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let seen: Seen = Default::default();
    let log = seen.clone();
    let handle = std::thread::spawn(move || {
        for _ in 0..connections {
            let (mut sock, _) = listener.accept().unwrap();
            let mut buf = Vec::new();
            let mut chunk = [0u8; 4096];
            let (head_end, len) = loop {
                let n = sock.read(&mut chunk).unwrap();
                buf.extend_from_slice(&chunk[..n]);
                if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                    let head = String::from_utf8_lossy(&buf[..i]).to_lowercase();
                    let len = head
                        .lines()
                        .find_map(|l| l.strip_prefix("content-length:"))
                        .map_or(0, |v| v.trim().parse::<usize>().unwrap());
                    if buf.len() >= i + 4 + len {
                        break (i, len);
                    }
                }
            };
            let head = String::from_utf8_lossy(&buf[..head_end]).to_string();
            let header = |name: &str| {
                head.lines()
                    .find_map(|l| {
                        l.to_lowercase()
                            .strip_prefix(&format!("{name}:"))
                            .map(|v| v.trim().to_string())
                    })
                    .unwrap_or_default()
            };
            let mut first = head.lines().next().unwrap().split_whitespace();
            let (method, path) = (
                first.next().unwrap().to_string(),
                first.next().unwrap().to_string(),
            );
            let body = String::from_utf8_lossy(&buf[head_end + 4..head_end + 4 + len]).to_string();
            log.lock().unwrap().push((
                method,
                path.clone(),
                header("host"),
                header("x-motive-token"),
                body.clone(),
            ));
            let (status, reply) = match path.as_str() {
                "/v1/status" => (
                    200,
                    json!({"blender": "4.2.0", "scene": "Scene", "auth_required": true}),
                ),
                "/v1/scene" => (
                    200,
                    json!({"objects": [{"name": "Cube", "type": "MESH", "kind": "cube", "motive": true,
                        "location": [0.0, 0.0, 1.0], "rotation_deg": [0.0, 0.0, 0.0], "scale": [1.0, 1.0, 1.0]}]}),
                ),
                "/v1/previews" => (200, json!({"id": 1, "app": "krita"})),
                "/v1/ops" if body.contains("Foreign") => {
                    (403, json!({"error": "not owned by Motive"}))
                }
                "/v1/ops" => (200, json!({"ok": true, "applied": 1})),
                "/v1/render" => {
                    let mut png = Vec::new();
                    image::DynamicImage::new_rgba8(16, 16)
                        .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
                        .unwrap();
                    (
                        200,
                        json!({"png_base64": STANDARD.encode(png), "width": 16, "height": 16}),
                    )
                }
                _ => (404, json!({"error": "nope"})),
            };
            let payload = reply.to_string();
            let resp = format!(
                "HTTP/1.0 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{payload}",
                payload.len()
            );
            sock.write_all(resp.as_bytes()).unwrap();
        }
    });
    (port, seen, handle)
}

struct Mcp {
    child: std::process::Child,
    stdin: std::process::ChildStdin,
    lines: std::io::Lines<BufReader<std::process::ChildStdout>>,
    id: u64,
}

impl Mcp {
    fn start(envs: &[(&str, String)]) -> Self {
        let mut cmd = Command::new(env!("CARGO_BIN_EXE_motive-mcp"));
        cmd.env_remove("MOTIVE_BLENDER_TOKEN")
            .env_remove("MOTIVE_BLENDER_PORT");
        for (k, v) in envs {
            cmd.env(k, v);
        }
        let mut child = cmd
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let stdin = child.stdin.take().unwrap();
        let lines = BufReader::new(child.stdout.take().unwrap()).lines();
        Mcp {
            child,
            stdin,
            lines,
            id: 0,
        }
    }
    fn call(&mut self, tool: &str, args: Value) -> Value {
        self.id += 1;
        let msg = json!({"jsonrpc": "2.0", "id": self.id, "method": "tools/call",
                         "params": {"name": tool, "arguments": args}});
        writeln!(self.stdin, "{msg}").unwrap();
        serde_json::from_str(&self.lines.next().unwrap().unwrap()).unwrap()
    }
}

impl Drop for Mcp {
    fn drop(&mut self) {
        let _ = self.child.kill();
    }
}

#[test]
fn blender_tools_forward_fixed_calls_to_the_bridge_with_the_token() {
    let out = std::env::temp_dir().join(format!("motive-blender-test-{}", std::process::id()));
    let (port, seen, bridge) = fake_bridge(5);
    let mut mcp = Mcp::start(&[
        ("MOTIVE_BLENDER_PORT", port.to_string()),
        ("MOTIVE_BLENDER_TOKEN", "s3cret-token".into()),
        ("MOTIVE_MCP_OUT", out.display().to_string()),
    ]);

    let status = mcp.call("blender_status", json!({}));
    assert_eq!(status["result"]["isError"], false, "{status}");
    assert!(
        status["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .contains("4.2.0")
    );

    let scene = mcp.call("blender_scene", json!({}));
    assert!(
        scene["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .contains("Cube")
    );

    let ops = mcp.call(
        "blender_ops",
        json!({"ops": [{"op": "add_primitive", "kind": "cube"}], "evil": "x"}),
    );
    assert_eq!(ops["result"]["isError"], false, "{ops}");

    let denied = mcp.call(
        "blender_ops",
        json!({"ops": [{"op": "delete", "name": "Foreign"}]}),
    );
    assert_eq!(denied["result"]["isError"], true);
    let msg = denied["result"]["content"][0]["text"].as_str().unwrap();
    assert!(
        msg.contains("403") && !msg.contains("s3cret-token"),
        "{msg}"
    );

    let render = mcp.call(
        "blender_render",
        json!({"width": 16, "height": 16, "script": "import os"}),
    );
    assert_eq!(render["result"]["isError"], false, "{render}");
    let content = render["result"]["content"].as_array().unwrap();
    assert_eq!(content[1]["type"], "image");
    let text = content[0]["text"].as_str().unwrap();
    let path = text.rsplit(" to ").next().unwrap();
    assert!(
        std::fs::metadata(path).unwrap().len() > 0,
        "PNG written to {path}"
    );

    drop(mcp);
    bridge.join().unwrap();
    let seen = seen.lock().unwrap();
    let host = format!("127.0.0.1:{port}");
    assert!(
        seen.iter().all(|r| r.2 == host),
        "always loopback Host: {seen:?}"
    );
    assert_eq!(seen[0].3, "", "status is sent without the token");
    assert!(seen[1..].iter().all(|r| r.3 == "s3cret-token"));
    assert_eq!(
        seen[2].4, r#"{"ops":[{"kind":"cube","op":"add_primitive"}]}"#,
        "only ops are forwarded"
    );
    assert!(
        !seen[4].4.contains("script"),
        "unknown render fields are dropped: {}",
        seen[4].4
    );
    let _ = std::fs::remove_dir_all(out);
}

#[test]
fn blender_tools_explain_missing_token_and_missing_bridge() {
    // No token set: refused before any connection is attempted.
    let mut mcp = Mcp::start(&[("MOTIVE_BLENDER_PORT", "9".into())]);
    let r = mcp.call("blender_scene", json!({}));
    assert_eq!(r["result"]["isError"], true);
    assert!(
        r["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .contains("MOTIVE_BLENDER_TOKEN")
    );

    // Token set, nothing listening: a clear hint, not a hang.
    let closed = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = closed.local_addr().unwrap().port();
    drop(closed);
    let mut mcp = Mcp::start(&[
        ("MOTIVE_BLENDER_PORT", port.to_string()),
        ("MOTIVE_BLENDER_TOKEN", "t".into()),
    ]);
    let r = mcp.call("blender_status", json!({}));
    assert_eq!(r["result"]["isError"], true);
    assert!(
        r["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .contains("Motive Bridge")
    );

    // A token that could inject headers is rejected outright.
    let mut mcp = Mcp::start(&[("MOTIVE_BLENDER_TOKEN", "a\r\nX-Evil: 1".into())]);
    let r = mcp.call("blender_status", json!({}));
    assert_eq!(r["result"]["isError"], true);
}

#[test]
fn plugin_tools_list_without_urls_and_deliver_to_the_registered_webhook() {
    use std::io::Read;
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = l.local_addr().unwrap().port();
    let hook = std::thread::spawn(move || {
        let (mut s, _) = l.accept().unwrap();
        let mut buf = vec![0u8; 1 << 20];
        let n = s.read(&mut buf).unwrap();
        s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n")
            .unwrap();
        String::from_utf8_lossy(&buf[..n]).to_string()
    });
    let reg = std::env::temp_dir().join(format!("motive-plugins-{}.json", std::process::id()));
    std::fs::write(
        &reg,
        format!(r#"[{{"id":"n8n","name":"n8n","webhook":"http://127.0.0.1:{port}/hook"}}]"#),
    )
    .unwrap();
    let mut mcp = Mcp::start(&[("MOTIVE_PLUGINS", reg.display().to_string())]);

    let list = mcp.call("plugin_list", json!({}));
    let text = list["result"]["content"][0]["text"].as_str().unwrap();
    assert!(
        text.contains("n8n") && !text.contains("127.0.0.1"),
        "{text}"
    );

    let sent = mcp.call("plugin_send", json!({"plugin": "n8n", "render": fixture()}));
    assert_eq!(sent["result"]["isError"], false, "{sent}");
    assert!(hook.join().unwrap().starts_with("POST /hook HTTP/1.1"));

    let unknown = mcp.call(
        "plugin_send",
        json!({"plugin": "nope", "render": fixture()}),
    );
    assert_eq!(unknown["result"]["isError"], true);
    let _ = std::fs::remove_file(reg);
}

#[tokio::test]
async fn check_and_resize_routes_work_end_to_end() {
    let req = blank(json!([
        {"type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 200, "h": 200, "color": "#f5f5f5"},
        {"type": "text", "text": "PALE", "x": 20, "y": 40, "size": 60, "color": "#fafafa"}]));
    let (status, body) = post("/v1/check", req.clone()).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["ok"], false);
    assert_eq!(body["issues"][0]["kind"], "low_contrast");

    let (status, body) = post(
        "/v1/resize",
        json!({"render": req, "targets": [{"name": "wide", "width": 400, "height": 200}]}),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["sizes"][0]["document"]["layers"][0]["w"], 400);
    assert!(body["sizes"][0]["image"].is_string());
}

#[test]
fn kit_tools_save_combine_and_feed_variants_over_mcp() {
    let kits = std::env::temp_dir().join(format!("motive-kits-mcp-{}.json", std::process::id()));
    let out = std::env::temp_dir().join(format!("motive-kits-out-{}", std::process::id()));
    let mut mcp = Mcp::start(&[
        ("MOTIVE_KITS", kits.display().to_string()),
        ("MOTIVE_MCP_OUT", out.display().to_string()),
    ]);
    let combo = mcp.call(
        "palette_combine",
        json!({"base": "#E07A1F", "scheme": "triadic"}),
    );
    let palette: Value =
        serde_json::from_str(combo["result"]["content"][0]["text"].as_str().unwrap()).unwrap();
    let saved = mcp.call(
        "kit_save",
        json!({"name": "Test Kit", "palette": palette["palette"]}),
    );
    assert_eq!(saved["result"]["isError"], false, "{saved}");
    let v = mcp.call(
        "poster_variants",
        json!({"title": "Hello", "kit": "test-kit", "count": 1}),
    );
    assert_eq!(v["result"]["isError"], false, "{v}");
    let missing = mcp.call(
        "poster_variants",
        json!({"title": "Hello", "kit": "nope", "count": 1}),
    );
    assert_eq!(missing["result"]["isError"], true);
    let del = mcp.call("kit_delete", json!({"id": "test-kit"}));
    assert_eq!(del["result"]["isError"], false, "{del}");
    let _ = std::fs::remove_file(kits);
    let _ = std::fs::remove_dir_all(out);
}

#[tokio::test]
async fn template_kit_limits_variant_layouts_and_lists_first() {
    let (status, body) = post(
        "/v1/variants",
        json!({"title": "Hello", "kit": "swiss-minimal", "count": 6, "render": false}),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    for v in body["variants"].as_array().unwrap() {
        let l = v["layout"].as_str().unwrap();
        assert!(["stack-left", "split", "top-banner"].contains(&l), "{l}");
    }
    let kits = engine::call("kits", json!({})).unwrap();
    assert_eq!(kits["kits"][0]["builtin"], true);
}

#[tokio::test]
async fn kit_with_page_and_ink_colours_fixes_them_for_every_variant() {
    let (status, body) = post(
        "/v1/variants",
        json!({"title": "Hello", "kit": "neon-club", "count": 6, "render": false}),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    for v in body["variants"].as_array().unwrap() {
        assert_eq!(
            v["document"]["background"], "#0B0D1A",
            "page colour is the kit's"
        );
    }
    // an explicit palette still wins over the kit
    let (_, body) = post(
        "/v1/variants",
        json!({"title": "Hello", "kit": "neon-club", "palette": ["#ffffff", "#000000"], "count": 3, "render": false}),
    )
    .await;
    assert!(
        body["variants"]
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v["document"]["background"] != "#0B0D1A")
    );
}

#[test]
fn spatial_tools_read_the_live_scene_and_return_ready_ops() {
    let (port, _seen, bridge) = fake_bridge(3);
    let mut mcp = Mcp::start(&[
        ("MOTIVE_BLENDER_PORT", port.to_string()),
        ("MOTIVE_BLENDER_TOKEN", "tok".into()),
    ]);
    let text = |v: &Value| {
        v["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .to_string()
    };

    let spatial = mcp.call("blender_spatial", json!({}));
    assert_eq!(spatial["result"]["isError"], false, "{spatial}");
    let t = text(&spatial);
    assert!(
        t.contains("\"extent_known\":true") && t.contains("Ground at z=0.00"),
        "{t}"
    );

    let place = mcp.call("blender_place", json!({"kind": "sphere", "scale": [0.5, 0.5, 0.5], "relation": "on_top_of", "target": "Cube"}));
    let p: Value = serde_json::from_str(&text(&place)).unwrap();
    assert_eq!(p["location"], json!([0.0, 0.0, 2.5]), "{p}");
    assert_eq!(p["op"]["op"], "add_primitive");

    let frame = mcp.call(
        "blender_frame",
        json!({"azimuth_deg": -90.0, "elevation_deg": 0.0}),
    );
    let f: Value = serde_json::from_str(&text(&frame)).unwrap();
    assert_eq!(f["op"]["op"], "set_camera");
    assert_eq!(
        f["rotation_deg"][2], 0.0,
        "camera on -Y looks along +Y: {f}"
    );

    drop(mcp);
    bridge.join().unwrap();
}

#[tokio::test]
async fn spatial_route_validates_input() {
    let (status, body) = post(
        "/v1/spatial",
        json!({"scene": {"objects": []}, "fov_deg": 500}),
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    let (status, body) = post(
        "/v1/spatial/place",
        json!({"scene": {"objects": []}, "relation": "on_top_of"}),
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
}

#[test]
fn mcp_preview_push_goes_to_the_running_engine_and_kit_apply_recolours() {
    let (port, seen, bridge) = fake_bridge(1);
    let mut mcp = Mcp::start(&[("MOTIVE_ENGINE_PORT", port.to_string())]);
    let pushed = mcp.call(
        "preview_push",
        json!({"app": "krita", "name": "doc", "image": "aGk="}),
    );
    assert_eq!(pushed["result"]["isError"], false, "{pushed}");
    bridge.join().unwrap();
    let log = seen.lock().unwrap();
    assert_eq!(
        (log[0].0.as_str(), log[0].1.as_str()),
        ("POST", "/v1/previews")
    );
    assert!(log[0].4.contains("\"app\":\"krita\""), "{}", log[0].4);
    drop(log);

    let doc = json!({"width": 100, "height": 100, "background": "#ffffff",
        "layers": [{"type": "text", "text": "A", "x": 1, "y": 1, "size": 20, "color": "#000000"}]});
    let applied = mcp.call("kit_apply", json!({"kit": "neon-club", "render": doc}));
    let text = applied["result"]["content"][0]["text"].as_str().unwrap();
    assert!(
        text.contains("#0B0D1A") && text.contains("#F5F5F5"),
        "{text}"
    );
    let bad = mcp.call("kit_apply", json!({"kit": "nope", "render": doc}));
    assert_eq!(bad["result"]["isError"], true);

    // no engine server on that port: a clear error, not a hang
    let mut off = Mcp::start(&[("MOTIVE_ENGINE_PORT", "9".into())]);
    let r = off.call("preview_push", json!({"app": "krita", "image": "aGk="}));
    assert_eq!(r["result"]["isError"], true);
    assert!(r.to_string().contains("not reachable"), "{r}");
}
