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
