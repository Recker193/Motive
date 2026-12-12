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
