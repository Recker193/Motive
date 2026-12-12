//! Benchmark for the Motive engine.
//!
//! Prints the median (of 20 runs each) for:
//! - `POST /v1/palette` on a 1080x1350 image,
//! - each `POST /v1/filter` (neon, noir, warm, posterize) on a 1080x1350 image,
//! - a full demo `POST /v1/render` (1080x1350, one image layer + one rect),
//! - the same demo rendered from `fixtures/demo_render.json` (neon filter,
//!   accent rect and a 120 px text title).
//!
//! No HTTP: the engine router is invoked in-process via tower's `oneshot`.

use std::time::{Duration, Instant};

use axum::{
    body::{Body, to_bytes},
    http::{Method, Request, header},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use engine::app;
use image::{DynamicImage, ImageFormat, Rgba, RgbaImage};
use serde_json::{Value, json};
use tower::ServiceExt;

const WIDTH: u32 = 1080;
const HEIGHT: u32 = 1350;
const RUNS: usize = 20;
const FILTERS: [&str; 4] = ["neon", "noir", "warm", "posterize"];

fn make_image_b64() -> String {
    let img = RgbaImage::from_fn(WIDTH, HEIGHT, |x, _y| {
        if x < WIDTH / 2 {
            Rgba([255, 0, 0, 255])
        } else {
            Rgba([0, 0, 255, 255])
        }
    });
    let mut buf = std::io::Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(img)
        .write_to(&mut buf, ImageFormat::Png)
        .expect("encode png");
    STANDARD.encode(buf.into_inner())
}

fn palette_payload(image: &str) -> Value {
    json!({ "image": image, "count": 5 })
}

fn filter_payload(image: &str, filter: &str) -> Value {
    json!({ "image": image, "filter": filter })
}

fn demo_render_payload(image: &str) -> Value {
    json!({
        "width": WIDTH,
        "height": HEIGHT,
        "background": "#1b1f3a",
        "layers": [
            { "type": "image", "image": image, "x": 0, "y": 0, "w": 540, "h": 675 },
            { "type": "shape", "shape": "rect", "x": 100, "y": 100, "w": 200, "h": 100, "color": "#ff3366" }
        ]
    })
}

fn demo_fixture_payload() -> Value {
    serde_json::from_str(include_str!("../fixtures/demo_render.json"))
        .expect("parse fixtures/demo_render.json")
}

async fn timed_call(uri: &str, payload: Value) -> Duration {
    let body = serde_json::to_vec(&payload).expect("serialize payload");
    let request = Request::builder()
        .method(Method::POST)
        .uri(uri)
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(body))
        .expect("build request");
    let start = Instant::now();
    let response = app().oneshot(request).await.expect("call engine router");
    let _ = to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("read response body");
    start.elapsed()
}

fn median(mut durations: Vec<Duration>) -> Duration {
    durations.sort();
    let n = durations.len();
    if n % 2 == 1 {
        durations[n / 2]
    } else {
        (durations[n / 2 - 1] + durations[n / 2]) / 2
    }
}

#[tokio::main]
async fn main() {
    let image = make_image_b64();

    let mut durations = Vec::new();
    for _ in 0..RUNS {
        durations.push(timed_call("/v1/palette", palette_payload(&image)).await);
    }
    println!("palette (1080x1350): median {:?}", median(durations));

    for f in FILTERS {
        let mut durations = Vec::new();
        for _ in 0..RUNS {
            durations.push(timed_call("/v1/filter", filter_payload(&image, f)).await);
        }
        println!("{f} (1080x1350): median {:?}", median(durations));
    }

    let mut durations = Vec::new();
    for _ in 0..RUNS {
        durations.push(timed_call("/v1/render", demo_render_payload(&image)).await);
    }
    println!("render demo (1080x1350): median {:?}", median(durations));

    let mut durations = Vec::new();
    for _ in 0..RUNS {
        durations.push(timed_call("/v1/render", demo_fixture_payload()).await);
    }
    println!(
        "render demo fixture (1080x1350): median {:?}",
        median(durations)
    );
}
