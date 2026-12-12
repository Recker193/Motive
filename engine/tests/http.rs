use axum::{
    body::Body,
    http::{Request, StatusCode, header},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use engine::app;
use http_body_util::BodyExt;
use image::{ImageBuffer, ImageFormat, Rgba, RgbaImage};
use serde_json::{Value, json};
use std::io::Cursor;
use tower::ServiceExt;

async fn response_json(response: axum::response::Response) -> (StatusCode, Value) {
    let status = response.status();
    let bytes = response
        .into_body()
        .collect()
        .await
        .expect("body bytes")
        .to_bytes();
    let value: Value = serde_json::from_slice(&bytes).expect("json response body");
    (status, value)
}

async fn post_render(payload: Value) -> (StatusCode, Value) {
    let response = app()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/render")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(payload.to_string()))
                .unwrap(),
        )
        .await
        .unwrap();
    response_json(response).await
}

fn decode_png_from_body(body: &Value) -> RgbaImage {
    let b64 = body["image"].as_str().expect("image base64 string");
    let bytes = STANDARD.decode(b64).expect("valid base64 png");
    image::load_from_memory_with_format(&bytes, ImageFormat::Png)
        .expect("decode png")
        .to_rgba8()
}

fn make_png_b64(color: [u8; 4], w: u32, h: u32) -> String {
    let img: RgbaImage = ImageBuffer::from_pixel(w, h, Rgba(color));
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, ImageFormat::Png)
        .expect("encode png");
    STANDARD.encode(buf.into_inner())
}

fn make_jpeg_b64(rgb: [u8; 3], w: u32, h: u32) -> String {
    // JPEG has no alpha; write an RGB buffer so the encoder accepts it.
    let img: image::RgbImage = ImageBuffer::from_pixel(w, h, image::Rgb(rgb));
    let mut buf = Cursor::new(Vec::new());
    image::DynamicImage::ImageRgb8(img)
        .write_to(&mut buf, ImageFormat::Jpeg)
        .expect("encode jpeg");
    STANDARD.encode(buf.into_inner())
}

fn make_webp_b64(color: [u8; 4], w: u32, h: u32) -> String {
    let img: RgbaImage = ImageBuffer::from_pixel(w, h, Rgba(color));
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, ImageFormat::WebP)
        .expect("encode webp");
    STANDARD.encode(buf.into_inner())
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = 0xffff_ffffu32;
    for &b in bytes {
        crc ^= b as u32;
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xedb8_8320 & mask);
        }
    }
    !crc
}

fn png_chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(data.len() + 12);
    out.extend_from_slice(&(data.len() as u32).to_be_bytes());
    out.extend_from_slice(kind);
    out.extend_from_slice(data);
    let mut crc_input = kind.to_vec();
    crc_input.extend_from_slice(data);
    out.extend_from_slice(&crc32(&crc_input).to_be_bytes());
    out
}

/// A PNG whose IHDR declares `w`x`h` but whose pixel data is a single byte:
/// if the engine decoded it fully it would report a corrupt-data error, so a
/// dimensions error proves the header was rejected before the pixel decode.
fn png_with_declared_size(w: u32, h: u32) -> Vec<u8> {
    let mut ihdr = Vec::with_capacity(13);
    ihdr.extend_from_slice(&w.to_be_bytes());
    ihdr.extend_from_slice(&h.to_be_bytes());
    ihdr.extend_from_slice(&[8, 6, 0, 0, 0]); // 8-bit RGBA, deflate, no filter, no interlace

    let mut png = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
    png.extend_from_slice(&png_chunk(b"IHDR", &ihdr));
    png.extend_from_slice(&png_chunk(b"IDAT", &[0x00]));
    png.extend_from_slice(&png_chunk(b"IEND", &[]));
    png
}

#[tokio::test]
async fn health_returns_ok_and_version() {
    let response = app()
        .oneshot(
            Request::builder()
                .uri("/health")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();

    let (status, body) = response_json(response).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], "ok");
    assert_eq!(body["version"], env!("CARGO_PKG_VERSION"));
}

#[tokio::test]
async fn render_happy_path_returns_solid_png() {
    let (status, body) = post_render(json!({
        "width": 64,
        "height": 32,
        "background": "#1b1f3a",
        "layers": []
    }))
    .await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["width"], 64);
    assert_eq!(body["height"], 32);
    let rgb = decode_png_from_body(&body);
    assert_eq!(rgb.width(), 64);
    assert_eq!(rgb.height(), 32);
    assert_eq!(rgb.get_pixel(0, 0).0, [0x1b, 0x1f, 0x3a, 255]);
    assert_eq!(rgb.get_pixel(63, 31).0, [0x1b, 0x1f, 0x3a, 255]);
}

#[tokio::test]
async fn render_shape_layer_composites_rect() {
    let (status, body) = post_render(json!({
        "width": 20,
        "height": 10,
        "background": "#000000",
        "layers": [
            {"type":"shape","shape":"rect","x":2,"y":1,"w":3,"h":2,"color":"#ff0000"}
        ]
    }))
    .await;
    assert_eq!(status, StatusCode::OK);
    let img = decode_png_from_body(&body);
    assert_eq!(img.get_pixel(2, 1).0, [255, 0, 0, 255]); // inside rect
    assert_eq!(img.get_pixel(4, 2).0, [255, 0, 0, 255]); // inside rect
    assert_eq!(img.get_pixel(0, 0).0, [0, 0, 0, 255]); // background
    assert_eq!(img.get_pixel(5, 1).0, [0, 0, 0, 255]); // outside rect
}

#[tokio::test]
async fn render_image_layer_decodes_resizes_and_clips_offcanvas() {
    // 2x2 red source image, placed partly off-canvas and resized to 4x4.
    let src = make_png_b64([255, 0, 0, 255], 2, 2);
    let (status, body) = post_render(json!({
        "width": 5,
        "height": 5,
        "background": "#0000ff",
        "layers": [
            {"type":"image","image": src, "x": -2, "y": -2, "w": 4, "h": 4}
        ]
    }))
    .await;
    assert_eq!(status, StatusCode::OK);
    let img = decode_png_from_body(&body);
    // Top-left 2x2 should be covered by the resized red image (clipped source region).
    assert_eq!(img.get_pixel(0, 0).0, [255, 0, 0, 255]);
    assert_eq!(img.get_pixel(1, 1).0, [255, 0, 0, 255]);
    // Outside the placed image should remain background.
    assert_eq!(img.get_pixel(3, 3).0, [0, 0, 255, 255]);
}

#[tokio::test]
async fn render_image_layer_filter_noir_renders_grayscale_pixels() {
    // Red+blue source: noir should produce grayscale (R==G==B) while preserving alpha.
    let mut src: RgbaImage = ImageBuffer::from_pixel(4, 4, Rgba([255, 0, 0, 255]));
    for p in src.pixels_mut().take(8) {
        *p = Rgba([0, 0, 255, 255]);
    }
    let mut buf = Cursor::new(Vec::new());
    image::DynamicImage::ImageRgba8(src)
        .write_to(&mut buf, ImageFormat::Png)
        .unwrap();
    let b64 = STANDARD.encode(buf.into_inner());

    let (status, body) = post_render(json!({
        "width": 4,
        "height": 4,
        "background": "#000000",
        "layers": [
            {"type":"image","image": b64, "x":0, "y":0, "w":4, "h":4, "filter":"noir"}
        ]
    }))
    .await;
    assert_eq!(status, StatusCode::OK);
    let img = decode_png_from_body(&body);
    let px = img.get_pixel(0, 0).0;
    assert_eq!(px[0], px[1], "noir should be grayscale: {:?}", px);
    assert_eq!(px[1], px[2], "noir should be grayscale: {:?}", px);
    assert_eq!(px[3], 255, "alpha preserved");
}

#[tokio::test]
async fn render_jpeg_image_layer_decodes_and_composites() {
    // Solid RGB source encoded as JPEG (lossy, so compare with tolerance).
    let src = make_jpeg_b64([200, 40, 60], 16, 16);
    let (status, body) = post_render(json!({
        "width": 8,
        "height": 8,
        "background": "#000000",
        "layers": [
            {"type":"image","image": src, "x":0, "y":0, "w":8, "h":8}
        ]
    }))
    .await;
    assert_eq!(status, StatusCode::OK, "jpeg layer should render: {body}");
    let img = decode_png_from_body(&body);
    let px = img.get_pixel(4, 4).0;
    assert_eq!(px[3], 255, "jpeg has no alpha, layer is opaque: {px:?}");
    for (got, want) in px[..3].iter().zip([200u8, 40, 60]) {
        let delta = got.abs_diff(want);
        assert!(
            delta <= 12,
            "jpeg keeps the source colour within lossy tolerance: {px:?} vs [200, 40, 60]"
        );
    }
}

#[tokio::test]
async fn render_webp_image_layer_decodes_and_preserves_color() {
    // WebP is written losslessly here, so colours must match exactly.
    let src = make_webp_b64([20, 140, 220, 255], 6, 6);
    let (status, body) = post_render(json!({
        "width": 12,
        "height": 12,
        "background": "#ffffff",
        "layers": [
            {"type":"image","image": src, "x":3, "y":3, "w":6, "h":6}
        ]
    }))
    .await;
    assert_eq!(status, StatusCode::OK, "webp layer should render: {body}");
    let img = decode_png_from_body(&body);
    assert_eq!(
        img.get_pixel(5, 5).0,
        [20, 140, 220, 255],
        "inside the layer"
    );
    assert_eq!(
        img.get_pixel(0, 0).0,
        [255, 255, 255, 255],
        "outside the layer"
    );
}

#[tokio::test]
async fn render_rejects_oversize_png_header_before_decoding_pixels() {
    let png = png_with_declared_size(5000, 5000);
    let b64 = STANDARD.encode(&png);
    let (status, body) = post_render(json!({
        "width": 16,
        "height": 16,
        "background": "#000000",
        "layers": [
            {"type":"image","image": b64, "x":0, "y":0, "w":16, "h":16}
        ]
    }))
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
    assert_eq!(body["error"]["details"]["field"], "layers[0].image");
    // Exactly the pre-decode message: a full decode would instead report
    // "image exceeds allowed limits (...)" or a corrupt-data error.
    assert_eq!(
        body["error"]["message"],
        "image dimensions must be at most 4096x4096"
    );
}

#[tokio::test]
async fn render_is_deterministic_for_same_request() {
    let src = make_png_b64([10, 200, 30, 255], 3, 3);
    let payload = json!({
        "width": 32,
        "height": 16,
        "background": "#112233",
        "layers": [
            {"type":"image","image": src, "x": 1, "y": 2, "w": 10, "h": 6},
            {"type":"shape","shape":"rect","x":5,"y":4,"w":8,"h":3,"color":"#ffeeaa"}
        ]
    });
    let (s1, b1) = post_render(payload.clone()).await;
    let (s2, b2) = post_render(payload).await;
    assert_eq!(s1, StatusCode::OK);
    assert_eq!(s2, StatusCode::OK);
    let bytes1 = STANDARD.decode(b1["image"].as_str().unwrap()).unwrap();
    let bytes2 = STANDARD.decode(b2["image"].as_str().unwrap()).unwrap();
    assert_eq!(
        bytes1, bytes2,
        "same request must produce byte-identical PNG"
    );
}

#[tokio::test]
async fn render_text_layer_paints_glyph_pixels_in_the_requested_colour() {
    let (status, body) = post_render(json!({
        "width": 320,
        "height": 180,
        "background": "#000000",
        "layers": [
            {"type":"text","text":"MIDNIGHT JAZZ","x":20,"y":60,"size":48,"color":"#ff3cac"}
        ]
    }))
    .await;
    assert_eq!(status, StatusCode::OK, "text layers should render: {body}");
    let img = decode_png_from_body(&body);

    let mut solid_glyph_pixels = 0usize;
    for (x, y, px) in img.enumerate_pixels() {
        if y < 60 {
            assert_eq!(
                px.0,
                [0, 0, 0, 255],
                "no ink above y, which is the top of the text box (pixel {x},{y})"
            );
        }
        if px.0 == [255, 60, 172, 255] {
            solid_glyph_pixels += 1;
        }
    }
    assert!(
        solid_glyph_pixels > 50,
        "expected covered glyph pixels in the requested colour, got {solid_glyph_pixels}"
    );
    assert_eq!(
        img.get_pixel(0, 179).0,
        [0, 0, 0, 255],
        "canvas bottom-left untouched"
    );
    assert_eq!(
        img.get_pixel(319, 0).0,
        [0, 0, 0, 255],
        "canvas top-right untouched"
    );
}

#[tokio::test]
async fn render_text_layer_is_deterministic() {
    let payload = json!({
        "width": 200,
        "height": 100,
        "background": "#0b0d1a",
        "layers": [
            {"type":"text","text":"JAZZ","x":10,"y":20,"size":64,"color":"#f5f5f5"}
        ]
    });
    let (s1, b1) = post_render(payload.clone()).await;
    let (s2, b2) = post_render(payload).await;
    assert_eq!(s1, StatusCode::OK);
    assert_eq!(s2, StatusCode::OK);
    assert_eq!(
        b1["image"], b2["image"],
        "text rendering must be reproducible"
    );
}

#[tokio::test]
async fn render_text_layer_rejects_empty_text_and_bad_size() {
    let cases: [(&str, &str); 5] = [
        ("empty text", "layers[0].text"),
        ("201 chars", "layers[0].text"),
        ("size 7", "layers[0].size"),
        ("size 513", "layers[0].size"),
        ("bad colour", "layers[0].color"),
    ];
    let long = "W".repeat(201);
    let payloads = [
        json!({"type":"text","text":"","x":0,"y":0,"size":32,"color":"#ffffff"}),
        json!({"type":"text","text": long,"x":0,"y":0,"size":32,"color":"#ffffff"}),
        json!({"type":"text","text":"A","x":0,"y":0,"size":7,"color":"#ffffff"}),
        json!({"type":"text","text":"A","x":0,"y":0,"size":513,"color":"#ffffff"}),
        json!({"type":"text","text":"A","x":0,"y":0,"size":32,"color":"red"}),
    ];

    for ((label, field), layer) in cases.into_iter().zip(payloads) {
        let (status, body) = post_render(json!({
            "width": 64,
            "height": 64,
            "background": "#000000",
            "layers": [layer]
        }))
        .await;
        assert_eq!(
            status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{label} must be 422"
        );
        assert_eq!(body["error"]["code"], "INVALID_INPUT", "{label}");
        assert_eq!(body["error"]["details"]["field"], field, "{label}");
    }
}

const DEMO_FIXTURE: &str = include_str!("../fixtures/demo_render.json");

#[tokio::test]
async fn render_demo_fixture_posters_the_expected_picture() {
    let payload: Value = serde_json::from_str(DEMO_FIXTURE).expect("fixture is valid json");
    assert_eq!(payload["width"], 1080);
    assert_eq!(payload["height"], 1350);

    let (status, body) = post_render(payload).await;
    assert_eq!(status, StatusCode::OK, "demo fixture must render: {body}");
    assert_eq!(body["width"], 1080);
    assert_eq!(body["height"], 1350);

    let img = decode_png_from_body(&body);
    assert_eq!(img.dimensions(), (1080, 1350));

    // Dark background where nothing is drawn.
    assert_eq!(img.get_pixel(20, 20).0, [0x0b, 0x0d, 0x1a, 255]);
    assert_eq!(img.get_pixel(20, 1340).0, [0x0b, 0x0d, 0x1a, 255]);

    // Accent rect, #ff3cac at x 80..400, y 920..934.
    assert_eq!(img.get_pixel(80, 920).0, [255, 60, 172, 255]);
    assert_eq!(img.get_pixel(399, 933).0, [255, 60, 172, 255]);
    assert_eq!(img.get_pixel(400, 920).0, [0x0b, 0x0d, 0x1a, 255]);

    // Title: solid #f5f5f5 glyph pixels inside the text box (x=80, y=760, size=120).
    let mut title_pixels = 0usize;
    for y in 760..880 {
        for x in 80..540 {
            if img.get_pixel(x, y).0 == [245, 245, 245, 255] {
                title_pixels += 1;
            }
        }
    }
    assert!(
        title_pixels > 1_000,
        "expected a rendered title, got {title_pixels} solid glyph pixels"
    );

    // The neon-filtered image layer covers the top-right quadrant.
    let mut non_background = 0usize;
    for y in (0..675).step_by(10) {
        for x in (540..1080).step_by(10) {
            if img.get_pixel(x, y).0 != [0x0b, 0x0d, 0x1a, 255] {
                non_background += 1;
            }
        }
    }
    let sampled = (675 / 10) * (540 / 10);
    assert!(
        non_background * 10 > sampled * 9,
        "image layer should cover its quadrant: {non_background}/{sampled} sampled pixels differ"
    );
}

#[tokio::test]
async fn render_rejects_bad_base64_image_layer() {
    let (status, body) = post_render(json!({
        "width": 10,
        "height": 10,
        "background": "#000000",
        "layers": [
            {"type":"image","image":"%%%not-base64%%%", "x":0,"y":0,"w":1,"h":1}
        ]
    }))
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
}

#[tokio::test]
async fn render_rejects_unsupported_image_format() {
    // GIF header bytes (not supported) -> 415.
    let gif_bytes = b"GIF89a small";
    let b64 = STANDARD.encode(gif_bytes);
    let (status, body) = post_render(json!({
        "width": 10,
        "height": 10,
        "background": "#000000",
        "layers": [
            {"type":"image","image": b64, "x":0,"y":0,"w":1,"h":1}
        ]
    }))
    .await;
    assert_eq!(status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    assert_eq!(body["error"]["code"], "UNSUPPORTED_MEDIA_TYPE");
}

#[tokio::test]
async fn render_rejects_oversize_dimensions_with_422_json_error() {
    let (status, body) = post_render(json!({
        "width": 5000,
        "height": 32,
        "background": "#1b1f3a",
        "layers": []
    }))
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
}

#[tokio::test]
async fn render_rejects_bad_background_with_422_json_error() {
    let (status, body) = post_render(json!({
        "width": 64,
        "height": 32,
        "background": "blue",
        "layers": []
    }))
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
    assert_eq!(body["error"]["details"]["field"], "background");
}

#[tokio::test]
async fn render_rejects_zero_dimension_with_422_json_error() {
    let (status, body) = post_render(json!({
        "width": 0,
        "height": 32,
        "background": "#1b1f3a",
        "layers": []
    }))
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
}

#[tokio::test]
async fn render_malformed_json_returns_400_json_error() {
    let response = app()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/render")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from("{\"width\": 64,"))
                .unwrap(),
        )
        .await
        .unwrap();
    let (status, body) = response_json(response).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "BAD_JSON");
}

#[tokio::test]
async fn render_wrong_content_type_returns_415_json_error() {
    let response = app()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/render")
                .header(header::CONTENT_TYPE, "text/plain")
                .body(Body::from("hello"))
                .unwrap(),
        )
        .await
        .unwrap();
    let (status, body) = response_json(response).await;
    assert_eq!(status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    assert_eq!(body["error"]["code"], "UNSUPPORTED_MEDIA_TYPE");
}

#[tokio::test]
async fn render_oversize_body_returns_413_json_error() {
    let big = "a".repeat(20 * 1024 * 1024 + 1);
    let response = app()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/render")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(big))
                .unwrap(),
        )
        .await
        .unwrap();
    let (status, body) = response_json(response).await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(body["error"]["code"], "PAYLOAD_TOO_LARGE");
}

#[tokio::test]
async fn render_rect_opacity_blends_over_background() {
    // 50% black over white gives mid grey; opaque pixels stay untouched elsewhere.
    let (status, body) = post_render(json!({
        "width": 4, "height": 4, "background": "#ffffff",
        "layers": [{"type":"shape","shape":"rect","x":0,"y":0,"w":2,"h":4,"color":"#000000","opacity":0.5}]
    }))
    .await;
    assert_eq!(status, StatusCode::OK);
    let img = decode_png_from_body(&body);
    let px = img.get_pixel(0, 0).0;
    assert!(
        (126..=129).contains(&px[0]),
        "expected ~50% grey, got {px:?}"
    );
    assert_eq!(px[3], 255, "canvas stays opaque");
    assert_eq!(img.get_pixel(3, 0).0, [255, 255, 255, 255]);
}

#[tokio::test]
async fn render_rect_fades_vertically_with_to_opacity() {
    // Scrim: transparent at the top, opaque black at the bottom.
    let (status, body) = post_render(json!({
        "width": 2, "height": 11, "background": "#ffffff",
        "layers": [{"type":"shape","shape":"rect","x":0,"y":0,"w":2,"h":11,
                    "color":"#000000","opacity":0.0,"to_opacity":1.0}]
    }))
    .await;
    assert_eq!(status, StatusCode::OK);
    let img = decode_png_from_body(&body);
    assert_eq!(img.get_pixel(0, 0).0, [255, 255, 255, 255], "top untouched");
    assert_eq!(img.get_pixel(0, 10).0, [0, 0, 0, 255], "bottom fully dark");
    let mid = img.get_pixel(0, 5).0[0];
    assert!((120..=135).contains(&mid), "middle about half, got {mid}");
    let rows: Vec<u8> = (0..11).map(|y| img.get_pixel(0, y).0[0]).collect();
    assert!(
        rows.windows(2).all(|w| w[0] >= w[1]),
        "fade is monotonic: {rows:?}"
    );
}

#[tokio::test]
async fn render_rejects_out_of_range_opacity() {
    for (field, value) in [("opacity", 1.5), ("to_opacity", -0.1)] {
        let mut layer =
            json!({"type":"shape","shape":"rect","x":0,"y":0,"w":1,"h":1,"color":"#000000"});
        layer[field] = json!(value);
        let (status, body) = post_render(json!({
            "width": 2, "height": 2, "background": "#ffffff", "layers": [layer]
        }))
        .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{field}");
        assert_eq!(
            body["error"]["details"]["field"],
            format!("layers[0].{field}")
        );
    }
}

#[tokio::test]
async fn render_image_fit_cover_crops_centre_without_stretching() {
    // 4x2 source: left half red, right half blue. Cover into a 2x2 box keeps the
    // aspect ratio and crops the centre, so we see one red and one blue column
    // instead of a squashed 4-wide image.
    let mut src: RgbaImage = ImageBuffer::from_pixel(4, 2, Rgba([255, 0, 0, 255]));
    for y in 0..2 {
        for x in 2..4 {
            src.put_pixel(x, y, Rgba([0, 0, 255, 255]));
        }
    }
    let mut buf = Cursor::new(Vec::new());
    image::DynamicImage::ImageRgba8(src)
        .write_to(&mut buf, ImageFormat::Png)
        .unwrap();
    let b64 = STANDARD.encode(buf.into_inner());
    let (status, body) = post_render(json!({
        "width": 2, "height": 2, "background": "#000000",
        "layers": [{"type":"image","image": b64, "x":0,"y":0,"w":2,"h":2,"fit":"cover"}]
    }))
    .await;
    assert_eq!(status, StatusCode::OK);
    let img = decode_png_from_body(&body);
    let left = img.get_pixel(0, 0).0;
    let right = img.get_pixel(1, 0).0;
    assert!(left[0] > left[2], "left column is mostly red: {left:?}");
    assert!(
        right[2] > right[0],
        "right column is mostly blue: {right:?}"
    );
}

#[tokio::test]
async fn render_rejects_unknown_fit() {
    let (status, body) = post_render(json!({
        "width": 2, "height": 2, "background": "#000000",
        "layers": [{"type":"image","image": make_png_b64([0,0,0,255], 1, 1),
                    "x":0,"y":0,"w":2,"h":2,"fit":"stretch"}]
    }))
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["details"]["field"], "layers[0].fit");
}

#[tokio::test]
async fn render_image_fit_cover_handles_extreme_aspect_ratio() {
    // 1x1000 sliver covered into a large box must not blow up memory or time.
    let (status, body) = post_render(json!({
        "width": 2000, "height": 2000, "background": "#000000",
        "layers": [{"type":"image","image": make_png_b64([10, 200, 30, 255], 1, 1000),
                    "x":0,"y":0,"w":2000,"h":2000,"fit":"cover"}]
    }))
    .await;
    assert_eq!(status, StatusCode::OK);
    let img = decode_png_from_body(&body);
    assert_eq!(img.get_pixel(1000, 1000).0, [10, 200, 30, 255]);
}

#[tokio::test]
async fn render_rejects_out_of_range_zoom() {
    let (status, body) = post_render(json!({
        "width": 2, "height": 2, "background": "#000000",
        "layers": [{"type":"image","image": make_png_b64([0,0,0,255], 1, 1),
                    "x":0,"y":0,"w":2,"h":2,"zoom":0.5}]
    }))
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["details"]["field"], "layers[0].zoom");
}
