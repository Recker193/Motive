//! `/v1/filter` endpoint and the four deterministic pixel filters.

use axum::{Json, extract::rejection::JsonRejection, http::StatusCode};
use image::RgbaImage;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{ApiError, decode_base64_image, encode_png_base64, map_json_rejection};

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
pub(crate) async fn handle(
    payload: Result<Json<FilterRequest>, JsonRejection>,
) -> Result<Json<FilterResponse>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    let mut img = decode_base64_image(&req.image, "image", StatusCode::BAD_REQUEST)?;
    apply(&mut img, &req.filter)?;
    Ok(Json(FilterResponse {
        image: encode_png_base64(&img)?,
    }))
}

/// Apply a named filter in place. Alpha is preserved; only RGB changes.
pub(crate) fn apply(img: &mut RgbaImage, name: &str) -> Result<(), ApiError> {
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
