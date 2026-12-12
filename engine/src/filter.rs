//! `/v1/filter` endpoint, the four deterministic pixel filters, and the shared
//! safe image decode/encode helpers used by both image endpoints.

use axum::{Json, extract::rejection::JsonRejection, http::StatusCode};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use image::{ImageFormat, ImageReader, Limits, RgbaImage};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::io::Cursor;

use crate::{ApiError, MAX_DIMENSION, map_json_rejection};

/// Filters accepted by `apply`. Kept public so the error details and the
/// README/tests can stay in sync with the implementation.
pub const FILTER_NAMES: [&str; 4] = ["neon", "noir", "warm", "posterize"];

#[derive(Debug, Deserialize)]
pub struct FilterRequest {
    pub image: String,
    pub filter: String,
}

#[derive(Debug, Serialize)]
pub struct FilterResponse {
    pub image: String,
}

/// `POST /v1/filter` — decode, apply one named filter, re-encode as PNG.
pub async fn handle(
    payload: Result<Json<FilterRequest>, JsonRejection>,
) -> Result<Json<FilterResponse>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    let mut img = decode_base64_image(&req.image)?;
    apply(&mut img, &req.filter)?;
    Ok(Json(FilterResponse {
        image: encode_png_base64(&img)?,
    }))
}

/// Apply a named filter in place. Alpha is preserved; only RGB changes.
pub fn apply(img: &mut RgbaImage, name: &str) -> Result<(), ApiError> {
    match name {
        "neon" => {
            for pixel in img.pixels_mut() {
                let [r, g, b, a] = pixel.0;
                let (rf, gf, bf) = (r as f32 / 255.0, g as f32 / 255.0, b as f32 / 255.0);
                // Saturation boost around the pixel's own luminance.
                let luma = 0.299 * rf + 0.587 * gf + 0.114 * bf;
                let mut nr = luma + (rf - luma) * 1.7;
                let mut ng = luma + (gf - luma) * 1.7;
                let mut nb = luma + (bf - luma) * 1.7;
                // Extra contrast, then a push toward magenta/cyan.
                nr = (nr - 0.5) * 1.2 + 0.5 + 0.06;
                ng = (ng - 0.5) * 1.2 + 0.5 - 0.05;
                nb = (nb - 0.5) * 1.2 + 0.5 + 0.12;
                pixel.0 = [
                    quantize(nr * 255.0),
                    quantize(ng * 255.0),
                    quantize(nb * 255.0),
                    a,
                ];
            }
        }
        "noir" => {
            for pixel in img.pixels_mut() {
                let [r, g, b, a] = pixel.0;
                let luma = 0.299 * r as f32 + 0.587 * g as f32 + 0.114 * b as f32;
                let contrasted = (luma - 128.0) * 1.4 + 128.0;
                let v = quantize(contrasted);
                pixel.0 = [v, v, v, a];
            }
        }
        "warm" => {
            for pixel in img.pixels_mut() {
                let [r, g, b, a] = pixel.0;
                let nr = r as f32 * 1.12 + 18.0;
                let ng = g as f32 * 1.04 + 6.0;
                let nb = b as f32 * 0.82;
                pixel.0 = [quantize(nr), quantize(ng), quantize(nb), a];
            }
        }
        "posterize" => {
            // 4 levels per channel: 0, 85, 170, 255.
            for pixel in img.pixels_mut() {
                let [r, g, b, a] = pixel.0;
                pixel.0 = [posterize(r), posterize(g), posterize(b), a];
            }
        }
        other => {
            return Err(ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "INVALID_INPUT",
                format!(
                    "unknown filter \"{other}\" (valid filters: {})",
                    FILTER_NAMES.join(", ")
                ),
            )
            .with_details(json!({
                "field": "filter",
                "value": other,
                "valid": FILTER_NAMES,
            })));
        }
    }
    Ok(())
}

fn quantize(v: f32) -> u8 {
    v.round().clamp(0.0, 255.0) as u8
}

fn posterize(v: u8) -> u8 {
    (((v as u32 * 3 + 127) / 255) * 85).min(255) as u8
}

/// Decode a base64 image. Detects the format from the bytes and accepts only
/// PNG/JPEG/WebP. Dimensions are checked through `ImageReader` + `Limits`
/// before the full decode, so a decompression bomb never allocates.
pub(crate) fn decode_base64_image(encoded: &str) -> Result<RgbaImage, ApiError> {
    let bytes = STANDARD.decode(encoded.as_bytes()).map_err(|err| {
        ApiError::new(
            StatusCode::BAD_REQUEST,
            "INVALID_INPUT",
            format!("image is not valid base64: {err}"),
        )
        .with_details(json!({"field": "image"}))
    })?;

    let format = image::guess_format(&bytes).map_err(|_| unsupported_media_type())?;
    if !matches!(
        format,
        ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP
    ) {
        return Err(unsupported_media_type());
    }

    // Header-only pass: rejects oversize images before any pixel decode.
    let mut probe = ImageReader::with_format(Cursor::new(&bytes), format);
    probe.limits(dimension_limits());
    let (width, height) = probe.into_dimensions().map_err(|err| match err {
        image::ImageError::Limits(_) => oversize_dimensions(MAX_DIMENSION + 1, MAX_DIMENSION + 1),
        other => decode_error(other),
    })?;
    if width > MAX_DIMENSION || height > MAX_DIMENSION {
        return Err(oversize_dimensions(width, height));
    }

    let mut reader = ImageReader::with_format(Cursor::new(&bytes), format);
    reader.limits(dimension_limits());
    reader.decode().map(|img| img.to_rgba8()).map_err(|err| {
        if matches!(err, image::ImageError::Limits(_)) {
            oversize_dimensions(width, height)
        } else {
            decode_error(err)
        }
    })
}

/// Encode an RGBA image as base64 PNG.
pub(crate) fn encode_png_base64(img: &RgbaImage) -> Result<String, ApiError> {
    let mut buf = Cursor::new(Vec::new());
    img.write_to(&mut buf, ImageFormat::Png).map_err(|err| {
        ApiError::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "ENCODE_ERROR",
            format!("failed to encode PNG: {err}"),
        )
    })?;
    Ok(STANDARD.encode(buf.into_inner()))
}

fn dimension_limits() -> Limits {
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_DIMENSION);
    limits.max_image_height = Some(MAX_DIMENSION);
    limits
}

fn unsupported_media_type() -> ApiError {
    ApiError::new(
        StatusCode::UNSUPPORTED_MEDIA_TYPE,
        "UNSUPPORTED_MEDIA_TYPE",
        "image must be PNG, JPEG or WebP",
    )
    .with_details(json!({"field": "image", "supported": ["png", "jpeg", "webp"]}))
}

fn oversize_dimensions(width: u32, height: u32) -> ApiError {
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "INVALID_INPUT",
        format!("image dimensions must be at most {MAX_DIMENSION}x{MAX_DIMENSION}"),
    )
    .with_details(json!({"field": "image", "width": width, "height": height}))
}

fn decode_error(err: image::ImageError) -> ApiError {
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "INVALID_INPUT",
        format!("failed to decode image: {err}"),
    )
    .with_details(json!({"field": "image"}))
}
