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
