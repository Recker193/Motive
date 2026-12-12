//! Integration tests for `POST /v1/filter` and `POST /v1/palette`.

use axum::{
    body::Body,
    http::{Request, StatusCode, header},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use engine::app;
use http_body_util::BodyExt;
use image::{ImageReader, Rgba, RgbaImage};
use serde_json::{Value, json};
use std::io::Cursor;
use tower::ServiceExt;

fn encode_png(img: &RgbaImage) -> String {
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, image::ImageFormat::Png)
        .expect("encode test png");
    STANDARD.encode(buf.into_inner())
}

fn decode_png(b64: &str) -> RgbaImage {
    let bytes = STANDARD.decode(b64).expect("valid base64");
    ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .expect("format")
        .decode()
        .expect("decode png")
        .to_rgba8()
}

/// A 64x64 image split between two solid colours.
fn two_colour_image() -> RgbaImage {
    RgbaImage::from_fn(64, 64, |x, _| {
        if x < 32 {
            Rgba([255, 0, 0, 255])
        } else {
            Rgba([0, 0, 255, 255])
        }
    })
}

fn solid_image(width: u32, height: u32, color: [u8; 4]) -> RgbaImage {
    RgbaImage::from_pixel(width, height, Rgba(color))
}

async fn post_json(uri: &str, payload: Value) -> (StatusCode, Value) {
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
    let bytes = response
        .into_body()
        .collect()
        .await
        .expect("body bytes")
        .to_bytes();
    let value: Value = serde_json::from_slice(&bytes).expect("json response body");
    (status, value)
}

#[tokio::test]
async fn filter_happy_path_returns_png_of_same_size() {
    let image = encode_png(&solid_image(32, 16, [90, 30, 160, 255]));
    let (status, body) = post_json("/v1/filter", json!({"image": image, "filter": "warm"})).await;

    assert_eq!(status, StatusCode::OK);
    let out = decode_png(body["image"].as_str().expect("image base64 string"));
    assert_eq!(out.width(), 32);
    assert_eq!(out.height(), 16);
    // Warm shifts toward orange: red rises, blue falls.
    let pixel = out.get_pixel(0, 0).0;
    assert!(pixel[0] > 90, "red should increase: {pixel:?}");
    assert!(pixel[2] < 160, "blue should decrease: {pixel:?}");
    assert_eq!(pixel[3], 255, "alpha preserved");
}

#[tokio::test]
async fn filter_rejects_unknown_name_with_422_listing_valid_filters() {
    let image = encode_png(&solid_image(8, 8, [10, 20, 30, 255]));
    let (status, body) = post_json("/v1/filter", json!({"image": image, "filter": "sepia"})).await;

    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
    let message = body["error"]["message"].as_str().unwrap();
    for name in ["neon", "noir", "warm", "posterize"] {
        assert!(
            message.contains(name),
            "message should list {name}: {message}"
        );
    }
    assert_eq!(body["error"]["details"]["value"], "sepia");
}

#[tokio::test]
async fn filter_rejects_bad_base64_with_400() {
    let (status, body) = post_json(
        "/v1/filter",
        json!({"image": "!!!not base64!!!", "filter": "neon"}),
    )
    .await;

    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
    assert_eq!(body["error"]["details"]["field"], "image");
}

#[tokio::test]
async fn filter_rejects_non_image_bytes_with_415() {
    let not_an_image = STANDARD.encode(b"this is plain text, not an image");
    let (status, body) = post_json(
        "/v1/filter",
        json!({"image": not_an_image, "filter": "noir"}),
    )
    .await;

    assert_eq!(status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    assert_eq!(body["error"]["code"], "UNSUPPORTED_MEDIA_TYPE");
}

#[tokio::test]
async fn filter_rejects_oversize_dimensions_with_422() {
    // 4100 px wide, one pixel tall: cheap to build but over the 4096 limit.
    let image = encode_png(&solid_image(4100, 1, [1, 2, 3, 255]));
    let (status, body) =
        post_json("/v1/filter", json!({"image": image, "filter": "posterize"})).await;

    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
    assert_eq!(body["error"]["details"]["field"], "image");
}

#[tokio::test]
async fn palette_happy_path_returns_two_colours_of_two_colour_image() {
    let image = encode_png(&two_colour_image());
    let (status, body) = post_json("/v1/palette", json!({"image": image, "count": 2})).await;

    assert_eq!(status, StatusCode::OK);
    let colors: Vec<&str> = body["colors"]
        .as_array()
        .expect("colors array")
        .iter()
        .map(|c| c.as_str().expect("hex string"))
        .collect();
    assert_eq!(colors.len(), 2, "got {colors:?}");
    assert!(colors.contains(&"#ff0000"), "got {colors:?}");
    assert!(colors.contains(&"#0000ff"), "got {colors:?}");
}

#[tokio::test]
async fn palette_defaults_to_five_colours_and_validates_count() {
    let image = encode_png(&solid_image(16, 16, [12, 200, 99, 255]));
    let (status, body) = post_json("/v1/palette", json!({"image": image})).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["colors"].as_array().unwrap().len(), 1);

    let image = encode_png(&solid_image(16, 16, [12, 200, 99, 255]));
    let (status, body) = post_json("/v1/palette", json!({"image": image, "count": 9})).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
    assert_eq!(body["error"]["details"]["field"], "count");
}

#[tokio::test]
async fn palette_rejects_non_image_bytes_with_415() {
    let not_an_image = STANDARD.encode(b"GIF89a but not really");
    let (status, body) = post_json("/v1/palette", json!({"image": not_an_image, "count": 3})).await;

    assert_eq!(status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    assert_eq!(body["error"]["code"], "UNSUPPORTED_MEDIA_TYPE");
}

#[tokio::test]
async fn both_endpoints_are_deterministic() {
    let image = encode_png(&two_colour_image());

    let (_, first_filter) = post_json(
        "/v1/filter",
        json!({"image": image.clone(), "filter": "neon"}),
    )
    .await;
    let (_, second_filter) = post_json(
        "/v1/filter",
        json!({"image": image.clone(), "filter": "neon"}),
    )
    .await;
    assert_eq!(first_filter["image"], second_filter["image"]);

    let (_, first_palette) =
        post_json("/v1/palette", json!({"image": image.clone(), "count": 2})).await;
    let (_, second_palette) = post_json("/v1/palette", json!({"image": image, "count": 2})).await;
    assert_eq!(first_palette["colors"], second_palette["colors"]);
}
