//! /v1/animate: the motion stage (GIF from the same layer stack as /v1/render).

use std::io::Cursor;

use axum::{
    body::Body,
    http::{Request, StatusCode, header},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use engine::app;
use http_body_util::BodyExt;
use image::{AnimationDecoder, ImageFormat, RgbaImage, codecs::gif::GifDecoder};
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

fn gif_frames(body: &Value) -> Vec<RgbaImage> {
    let bytes = STANDARD.decode(body["image"].as_str().unwrap()).unwrap();
    assert!(bytes.starts_with(b"GIF89a"), "response is a GIF");
    GifDecoder::new(Cursor::new(bytes))
        .unwrap()
        .into_frames()
        .collect_frames()
        .unwrap()
        .into_iter()
        .map(|f| f.into_buffer())
        .collect()
}

/// Flat colours only, so GIF quantisation is lossless and frames compare exactly.
fn scene() -> Value {
    json!({
        "width": 120, "height": 80, "background": "#0b0d1a",
        "layers": [
            {"type":"shape","shape":"rect","x":10,"y":10,"w":100,"h":20,"color":"#ff3cac",
             "animate":{"dx":-120,"start":0.0,"end":0.5}},
            {"type":"shape","shape":"rect","x":10,"y":50,"w":60,"h":6,"color":"#2bcefb",
             "animate":{"scale":0.1,"opacity":0.0,"start":0.5,"end":1.0}}
        ]
    })
}

#[tokio::test]
async fn animate_returns_looping_gif_whose_last_frame_is_the_static_render() {
    let (status, body) = post(
        "/v1/animate",
        json!({"render": scene(), "frames": 6, "fps": 10}),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(
        (body["width"].as_u64(), body["frames"].as_u64()),
        (Some(120), Some(6))
    );
    let frames = gif_frames(&body);
    assert_eq!(frames.len(), 6);

    let (status, still) = post("/v1/render", scene()).await;
    assert_eq!(status, StatusCode::OK);
    let still = image::load_from_memory_with_format(
        &STANDARD.decode(still["image"].as_str().unwrap()).unwrap(),
        ImageFormat::Png,
    )
    .unwrap()
    .to_rgba8();
    assert_eq!(frames[5], still, "last frame equals the static poster");
    assert_ne!(frames[0], still, "first frame is the start of the motion");
    // first frame: the pink bar is still off-canvas to the left
    assert_eq!(frames[0].get_pixel(60, 20).0, [11, 13, 26, 255]);
}

#[tokio::test]
async fn animate_is_deterministic() {
    let req = json!({"render": scene(), "frames": 4});
    let (_, a) = post("/v1/animate", req.clone()).await;
    let (_, b) = post("/v1/animate", req).await;
    assert_eq!(a["image"], b["image"]);
}

#[tokio::test]
async fn animate_validates_size_frames_and_fields() {
    let mut big = scene();
    big["width"] = json!(800);
    let cases = [
        (json!({"render": big, "frames": 4}), "render.width/height"),
        (json!({"render": scene(), "frames": 1}), "frames"),
        (json!({"render": scene(), "fps": 0}), "fps"),
        (
            json!({"render": {"width": 10, "height": 10, "background": "#000000", "layers": [
                {"type":"text","text":"HI","x":0,"y":0,"size":8,"color":"#ffffff","animate":{"opacity":0.0}}]}}),
            "render.layers[0].animate.opacity",
        ),
        (
            json!({"render": {"width": 10, "height": 10, "background": "#000000", "layers": [
                {"type":"shape","shape":"rect","x":0,"y":0,"w":2,"h":2,"color":"#ffffff","animate":{"start":0.8,"end":0.2}}]}}),
            "render.layers[0].animate.start/end",
        ),
    ];
    for (req, field) in cases {
        let (status, body) = post("/v1/animate", req).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{field}: {body}");
        assert_eq!(body["error"]["details"]["field"], field);
    }
}

#[tokio::test]
async fn image_push_in_stays_inside_its_box() {
    // A bright image in a 40x30 box at (20,20) with a 2x push-in: no frame may paint
    // outside the box (the bug this guards against spilled the image over the title).
    let src = {
        let img: RgbaImage = image::ImageBuffer::from_pixel(8, 6, image::Rgba([255, 0, 255, 255]));
        let mut buf = Cursor::new(Vec::new());
        image::DynamicImage::ImageRgba8(img)
            .write_to(&mut buf, ImageFormat::Png)
            .unwrap();
        STANDARD.encode(buf.into_inner())
    };
    let (status, body) = post(
        "/v1/animate",
        json!({"frames": 4, "render": {"width": 80, "height": 70, "background": "#000000", "layers": [
            {"type":"image","image": src,"x":20,"y":20,"w":40,"h":30,"fit":"cover","animate":{"scale":2.0}}]}}),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    for (i, frame) in gif_frames(&body).iter().enumerate() {
        for (x, y) in [(19, 30), (60, 30), (40, 19), (40, 50)] {
            assert_eq!(
                frame.get_pixel(x, y).0,
                [0, 0, 0, 255],
                "frame {i} painted outside the box at ({x},{y})"
            );
        }
        assert_eq!(
            frame.get_pixel(40, 35).0,
            [255, 0, 255, 255],
            "frame {i} shows the image inside"
        );
    }
}

#[tokio::test]
async fn demo_animate_fixture_renders() {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/fixtures/demo_animate.json");
    let req: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let (status, body) = post("/v1/animate", req).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(gif_frames(&body).len(), 12);
}
