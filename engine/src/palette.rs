//! `/v1/palette` endpoint and a deterministic k-means colour extractor.
//!
//! No RNG: initial centroids are picked from a luminance-sorted copy of the
//! pixels, and every tie-break is by value, so the same image always yields the
//! same palette.

use axum::{Json, extract::rejection::JsonRejection, http::StatusCode};
use image::{RgbaImage, imageops::FilterType};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{ApiError, decode_base64_image, map_json_rejection};

/// Longest side the k-means runs on. Larger images are downscaled first.
const MAX_SIDE: u32 = 128;
const MAX_ITERATIONS: usize = 24;
const MAX_COLORS: usize = 8;

#[derive(Debug, Deserialize)]
pub struct PaletteRequest {
    pub image: String,
    #[serde(default = "default_count")]
    pub count: usize,
}

fn default_count() -> usize {
    5
}

#[derive(Debug, Serialize)]
pub struct PaletteResponse {
    pub colors: Vec<String>,
}

/// `POST /v1/palette` — dominant colours as `#rrggbb`, largest cluster first.
pub(crate) async fn handle(
    payload: Result<Json<PaletteRequest>, JsonRejection>,
) -> Result<Json<PaletteResponse>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    run(req).map(Json)
}

pub(crate) fn run(req: PaletteRequest) -> Result<PaletteResponse, ApiError> {
    if req.count == 0 || req.count > MAX_COLORS {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("count must be between 1 and {MAX_COLORS}"),
        )
        .with_details(json!({"field": "count", "value": req.count})));
    }

    let img = decode_base64_image(&req.image, "image", StatusCode::BAD_REQUEST)?;
    let colors = extract(&img, req.count);
    if colors.is_empty() {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            "image contains no opaque pixels",
        )
        .with_details(json!({"field": "image"})));
    }

    Ok(PaletteResponse {
        colors: colors.iter().map(|c| to_hex(*c)).collect(),
    })
}

/// Extract up to `count` dominant colours, ordered by cluster size (largest
/// first). Fully transparent pixels are ignored.
pub fn extract(img: &RgbaImage, count: usize) -> Vec<[u8; 3]> {
    if count == 0 {
        return Vec::new();
    }

    let small = downscale(img);
    let mut pixels: Vec<[u8; 3]> = small
        .pixels()
        .filter(|p| p.0[3] != 0)
        .map(|p| [p.0[0], p.0[1], p.0[2]])
        .collect();
    if pixels.is_empty() {
        return Vec::new();
    }

    let k = count.min(pixels.len());

    // Deterministic initialisation: sort by luminance (then channel values) and
    // take evenly spaced samples, so the spread starts at the darkest and
    // brightest pixels.
    pixels.sort_unstable_by_key(|c| (luma(c), c[0], c[1], c[2]));
    let mut centroids: Vec<[f32; 3]> = (0..k)
        .map(|i| {
            let idx = if k == 1 {
                0
            } else {
                i * (pixels.len() - 1) / (k - 1)
            };
            let c = pixels[idx];
            [c[0] as f32, c[1] as f32, c[2] as f32]
        })
        .collect();

    let mut assignment = vec![usize::MAX; pixels.len()];
    for _ in 0..MAX_ITERATIONS {
        let mut changed = false;
        for (i, pixel) in pixels.iter().enumerate() {
            let mut best = 0;
            let mut best_dist = f32::MAX;
            for (j, centroid) in centroids.iter().enumerate() {
                let dist = distance_sq(pixel, centroid);
                if dist < best_dist {
                    best_dist = dist;
                    best = j;
                }
            }
            if assignment[i] != best {
                assignment[i] = best;
                changed = true;
            }
        }

        let mut sums = vec![[0f64; 3]; k];
        let mut counts = vec![0usize; k];
        for (i, pixel) in pixels.iter().enumerate() {
            let cluster = assignment[i];
            sums[cluster][0] += pixel[0] as f64;
            sums[cluster][1] += pixel[1] as f64;
            sums[cluster][2] += pixel[2] as f64;
            counts[cluster] += 1;
        }
        for j in 0..k {
            if counts[j] > 0 {
                let n = counts[j] as f64;
                centroids[j] = [
                    (sums[j][0] / n) as f32,
                    (sums[j][1] / n) as f32,
                    (sums[j][2] / n) as f32,
                ];
            }
            // Empty clusters keep their previous centroid; they never win an
            // assignment, so they drop out of the size ranking below.
        }
        if !changed {
            break;
        }
    }

    let mut clusters: Vec<(usize, [u8; 3])> = (0..k)
        .filter_map(|j| {
            let size = assignment.iter().filter(|&&a| a == j).count();
            (size > 0).then(|| {
                let c = centroids[j];
                let color = [
                    c[0].round().clamp(0.0, 255.0) as u8,
                    c[1].round().clamp(0.0, 255.0) as u8,
                    c[2].round().clamp(0.0, 255.0) as u8,
                ];
                (size, color)
            })
        })
        .collect();

    // Largest cluster first; ties broken by colour so the order is stable.
    clusters.sort_unstable_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));

    let mut colors: Vec<[u8; 3]> = Vec::with_capacity(k);
    for (_, color) in clusters {
        if !colors.contains(&color) {
            colors.push(color);
        }
    }
    colors
}

fn downscale(img: &RgbaImage) -> RgbaImage {
    let (w, h) = (img.width(), img.height());
    if w <= MAX_SIDE && h <= MAX_SIDE {
        return img.clone();
    }
    let scale = MAX_SIDE as f32 / w.max(h) as f32;
    let nw = ((w as f32 * scale).round() as u32).max(1);
    let nh = ((h as f32 * scale).round() as u32).max(1);
    image::imageops::resize(img, nw, nh, FilterType::Triangle)
}

fn luma(c: &[u8; 3]) -> u32 {
    (299 * c[0] as u32 + 587 * c[1] as u32 + 114 * c[2] as u32) / 1000
}

fn distance_sq(a: &[u8; 3], b: &[f32; 3]) -> f32 {
    let dr = a[0] as f32 - b[0];
    let dg = a[1] as f32 - b[1];
    let db = a[2] as f32 - b[2];
    dr * dr + dg * dg + db * db
}

fn to_hex(c: [u8; 3]) -> String {
    format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2])
}
