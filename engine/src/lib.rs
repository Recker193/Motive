use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, rejection::JsonRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use image::{ImageBuffer, Rgb, RgbImage};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::io::Cursor;

mod filter;
mod palette;

const MAX_DIMENSION: u32 = 4096;
const MAX_BODY_BYTES: usize = 20 * 1024 * 1024;

pub fn app() -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/v1/render", post(render))
        .route("/v1/filter", post(filter::handle))
        .route("/v1/palette", post(palette::handle))
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
}

async fn health() -> Json<Value> {
    Json(json!({
        "status": "ok",
        "version": env!("CARGO_PKG_VERSION")
    }))
}

#[derive(Debug, Deserialize)]
pub struct RenderRequest {
    pub width: u32,
    pub height: u32,
    pub background: String,
    #[serde(default)]
    pub layers: Vec<Layer>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Layer {
    Image {
        image: String,
        x: i64,
        y: i64,
        w: u32,
        h: u32,
        filter: Option<String>,
    },
    Shape {
        shape: String,
        x: i64,
        y: i64,
        w: u32,
        h: u32,
        color: String,
    },
    Text {
        text: String,
        x: i64,
        y: i64,
        size: u32,
        color: String,
    },
}

#[derive(Debug, Serialize)]
struct RenderResponse {
    image: String,
    width: u32,
    height: u32,
}

#[derive(Debug, Serialize)]
struct ErrorResponse {
    error: ErrorBody,
}

#[derive(Debug, Serialize)]
struct ErrorBody {
    code: &'static str,
    message: String,
    details: Value,
}

#[derive(Debug)]
struct ApiError {
    status: StatusCode,
    code: &'static str,
    message: String,
    details: Value,
}

impl ApiError {
    fn new(status: StatusCode, code: &'static str, message: impl Into<String>) -> Self {
        Self {
            status,
            code,
            message: message.into(),
            details: json!({}),
        }
    }

    fn with_details(mut self, details: Value) -> Self {
        self.details = details;
        self
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let body = ErrorResponse {
            error: ErrorBody {
                code: self.code,
                message: self.message,
                details: self.details,
            },
        };
        (self.status, Json(body)).into_response()
    }
}

fn map_json_rejection(err: JsonRejection) -> ApiError {
    match &err {
        JsonRejection::JsonDataError(_) => ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            err.body_text(),
        ),
        JsonRejection::JsonSyntaxError(_) => {
            ApiError::new(StatusCode::BAD_REQUEST, "BAD_JSON", err.body_text())
        }
        JsonRejection::MissingJsonContentType(_) => ApiError::new(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "UNSUPPORTED_MEDIA_TYPE",
            err.body_text(),
        ),
        JsonRejection::BytesRejection(bytes_err) => {
            // axum's BytesRejection wraps PayloadTooLarge etc.
            let msg = bytes_err.to_string();
            if msg.to_lowercase().contains("too large") || msg.contains("length limit exceeded") {
                ApiError::new(
                    StatusCode::PAYLOAD_TOO_LARGE,
                    "PAYLOAD_TOO_LARGE",
                    "request body exceeds 20 MB limit",
                )
            } else {
                ApiError::new(StatusCode::BAD_REQUEST, "BAD_REQUEST", msg)
            }
        }
        _ => ApiError::new(StatusCode::BAD_REQUEST, "BAD_REQUEST", err.body_text()),
    }
}

async fn render(
    payload: Result<Json<RenderRequest>, JsonRejection>,
) -> Result<Json<RenderResponse>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    validate_render_request(&req)?;

    // STUB: render a solid-colour PNG at the requested size. Real layer compositing comes next.
    let rgb = parse_hex_color(&req.background).ok_or_else(|| {
        ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            "background must be a hex color in #rrggbb format",
        )
        .with_details(json!({"field": "background"}))
    })?;

    let img: RgbImage = ImageBuffer::from_pixel(req.width, req.height, Rgb(rgb));
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, image::ImageFormat::Png)
        .map_err(|e| {
            ApiError::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "RENDER_ERROR",
                format!("failed to encode PNG: {e}"),
            )
        })?;

    let encoded = STANDARD.encode(buf.into_inner());
    Ok(Json(RenderResponse {
        image: encoded,
        width: req.width,
        height: req.height,
    }))
}

fn validate_render_request(req: &RenderRequest) -> Result<(), ApiError> {
    if req.width == 0 || req.width > MAX_DIMENSION {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("width must be between 1 and {MAX_DIMENSION}"),
        )
        .with_details(json!({"field": "width", "value": req.width})));
    }
    if req.height == 0 || req.height > MAX_DIMENSION {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("height must be between 1 and {MAX_DIMENSION}"),
        )
        .with_details(json!({"field": "height", "value": req.height})));
    }
    if parse_hex_color(&req.background).is_none() {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            "background must be a hex color in #rrggbb format",
        )
        .with_details(json!({"field": "background", "value": req.background})));
    }
    // Stub: accept layer shapes structurally but do not render them yet.
    // Validate basic layer fields that are cheap to check now.
    for (i, layer) in req.layers.iter().enumerate() {
        validate_layer(layer, i)?;
    }
    Ok(())
}

fn validate_layer(layer: &Layer, index: usize) -> Result<(), ApiError> {
    match layer {
        Layer::Image { image, w, h, .. } => {
            if image.is_empty() {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "image layer data must not be empty",
                )
                .with_details(json!({"field": format!("layers[{index}].image")})));
            }
            if *w == 0 || *h == 0 || *w > MAX_DIMENSION || *h > MAX_DIMENSION {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    format!("image layer dimensions must be between 1 and {MAX_DIMENSION}"),
                )
                .with_details(json!({"field": format!("layers[{index}].w/h") })));
            }
            Ok(())
        }
        Layer::Shape {
            shape, w, h, color, ..
        } => {
            if shape != "rect" {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "unsupported shape type (supported: rect)",
                )
                .with_details(json!({"field": format!("layers[{index}].shape"), "value": shape})));
            }
            if *w == 0 || *h == 0 || *w > MAX_DIMENSION || *h > MAX_DIMENSION {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    format!("shape layer dimensions must be between 1 and {MAX_DIMENSION}"),
                )
                .with_details(json!({"field": format!("layers[{index}].w/h") })));
            }
            if parse_hex_color(color).is_none() {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "shape color must be a hex color in #rrggbb format",
                )
                .with_details(json!({"field": format!("layers[{index}].color"), "value": color})));
            }
            Ok(())
        }
        Layer::Text {
            text, size, color, ..
        } => {
            if text.is_empty() {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "text layer text must not be empty",
                )
                .with_details(json!({"field": format!("layers[{index}].text")})));
            }
            if *size == 0 {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "text size must be greater than 0",
                )
                .with_details(json!({"field": format!("layers[{index}].size") })));
            }
            if parse_hex_color(color).is_none() {
                return Err(ApiError::new(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "INVALID_INPUT",
                    "text color must be a hex color in #rrggbb format",
                )
                .with_details(json!({"field": format!("layers[{index}].color"), "value": color})));
            }
            Ok(())
        }
    }
}

fn parse_hex_color(s: &str) -> Option<[u8; 3]> {
    let hex = s.strip_prefix('#')?;
    if hex.len() != 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
    let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
    let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
    Some([r, g, b])
}

#[cfg(test)]
mod unit_tests {
    use super::*;

    #[test]
    fn parses_valid_hex_color() {
        assert_eq!(parse_hex_color("#1b1f3a"), Some([0x1b, 0x1f, 0x3a]));
        assert_eq!(parse_hex_color("#FFFFFF"), Some([255, 255, 255]));
    }

    #[test]
    fn rejects_invalid_hex_color() {
        assert_eq!(parse_hex_color("1b1f3a"), None);
        assert_eq!(parse_hex_color("#fff"), None);
        assert_eq!(parse_hex_color("#zzzzzz"), None);
        assert_eq!(parse_hex_color("#12345g"), None);
    }
}
