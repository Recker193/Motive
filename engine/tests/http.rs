use axum::{
    body::Body,
    http::{Request, StatusCode, header},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use engine::app;
use http_body_util::BodyExt;
use image::ImageReader;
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
    let payload = json!({
        "width": 64,
        "height": 32,
        "background": "#1b1f3a",
        "layers": []
    });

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

    let (status, body) = response_json(response).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["width"], 64);
    assert_eq!(body["height"], 32);

    let b64 = body["image"].as_str().expect("image base64 string");
    let bytes = STANDARD.decode(b64).expect("valid base64 png");
    let decoded = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .expect("format")
        .decode()
        .expect("decode png");
    let rgb = decoded.to_rgb8();
    assert_eq!(rgb.width(), 64);
    assert_eq!(rgb.height(), 32);
    // Solid background color should be present at corners.
    assert_eq!(rgb.get_pixel(0, 0).0, [0x1b, 0x1f, 0x3a]);
    assert_eq!(rgb.get_pixel(63, 31).0, [0x1b, 0x1f, 0x3a]);
}

#[tokio::test]
async fn render_rejects_oversize_dimensions_with_422_json_error() {
    let payload = json!({
        "width": 5000,
        "height": 32,
        "background": "#1b1f3a",
        "layers": []
    });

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

    let (status, body) = response_json(response).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
    assert!(body["error"]["message"].as_str().unwrap().contains("width"));
}

#[tokio::test]
async fn render_rejects_bad_background_with_422_json_error() {
    let payload = json!({
        "width": 64,
        "height": 32,
        "background": "blue",
        "layers": []
    });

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

    let (status, body) = response_json(response).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
    assert_eq!(body["error"]["details"]["field"], "background");
}

#[tokio::test]
async fn render_rejects_zero_dimension_with_422_json_error() {
    let payload = json!({
        "width": 0,
        "height": 32,
        "background": "#1b1f3a",
        "layers": []
    });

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

    let (status, body) = response_json(response).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"]["code"], "INVALID_INPUT");
    assert_eq!(body["error"]["details"]["field"], "width");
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
    assert!(body["error"]["message"].is_string());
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
    // 20 MB + 1 byte payload. This exercises the body-limit rejection mapping.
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
    assert!(body["error"]["message"].is_string());
}
