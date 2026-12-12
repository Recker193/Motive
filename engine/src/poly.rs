//! Filled polygons with holes: contours in 0..1 box coordinates, filled even-odd.
//! This is what hexagons, stars, edited nodes and boolean results render as.

use axum::http::StatusCode;
use image::{Rgba, RgbaImage};
use serde_json::json;

use crate::ApiError;

pub type Contours = Vec<Vec<[f32; 2]>>;

const MAX_CONTOURS: usize = 64;
const MAX_POINTS: usize = 5000;
const SUB: usize = 4; // sub-scanlines per pixel row

pub(crate) fn validate(index: usize, path: Option<&Contours>) -> Result<(), ApiError> {
    let bad = |msg: &str| {
        ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            msg.to_string(),
        )
        .with_details(json!({"field": format!("layers[{index}].path")}))
    };
    let path = path.ok_or_else(|| bad("a polygon shape needs a `path` of contours"))?;
    if path.is_empty() || path.len() > MAX_CONTOURS {
        return Err(bad("path must have between 1 and 64 contours"));
    }
    let mut total = 0;
    for contour in path {
        if contour.len() < 3 {
            return Err(bad("every contour needs at least 3 points"));
        }
        total += contour.len();
        if contour.iter().any(|p| {
            !p[0].is_finite() || !p[1].is_finite() || p[0].abs() > 10.0 || p[1].abs() > 10.0
        }) {
            return Err(bad(
                "path coordinates must be finite numbers between -10 and 10",
            ));
        }
    }
    if total > MAX_POINTS {
        return Err(bad("path has too many points (max 5000)"));
    }
    Ok(())
}

/// Coverage (0..1) of the polygon over a `w` x `h` box, anti-aliased 4x vertically and exactly horizontally.
fn coverage(w: u32, h: u32, path: &Contours) -> Vec<f32> {
    let (wf, hf) = (w as f32, h as f32);
    let mut cov = vec![0f32; (w * h) as usize];
    let edges: Vec<([f32; 2], [f32; 2])> = path
        .iter()
        .flat_map(|c| {
            (0..c.len()).map(move |i| {
                let (a, b) = (c[i], c[(i + 1) % c.len()]);
                ([a[0] * wf, a[1] * hf], [b[0] * wf, b[1] * hf])
            })
        })
        .collect();
    let mut xs: Vec<f32> = Vec::new();
    for row in 0..h as usize {
        for s in 0..SUB {
            let y = row as f32 + (s as f32 + 0.5) / SUB as f32;
            xs.clear();
            for (a, b) in &edges {
                if (a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y) {
                    xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
                }
            }
            xs.sort_by(|p, q| p.total_cmp(q));
            for pair in xs.as_chunks::<2>().0 {
                let (x0, x1) = (pair[0].max(0.0), pair[1].min(wf));
                if x1 <= x0 {
                    continue;
                }
                let (c0, c1) = (x0.floor() as usize, (x1.ceil() as usize).min(w as usize));
                for col in c0..c1 {
                    let left = x0.max(col as f32);
                    let right = x1.min(col as f32 + 1.0);
                    if right > left {
                        cov[row * w as usize + col] += (right - left) / SUB as f32;
                    }
                }
            }
        }
    }
    cov
}

/// A white mask tile (alpha = coverage x opacity, fading top to bottom) the same way rects fade.
pub(crate) fn mask_tile(w: u32, h: u32, path: &Contours, top: f32, bottom: f32) -> RgbaImage {
    let cov = coverage(w, h, path);
    let mut tile = RgbaImage::new(w, h);
    for (px, py, pixel) in tile.enumerate_pixels_mut() {
        let t = if h > 1 {
            py as f32 / (h - 1) as f32
        } else {
            0.0
        };
        let a = cov[(py * w + px) as usize].min(1.0) * (top + (bottom - top) * t);
        *pixel = Rgba([255, 255, 255, (a * 255.0).round() as u8]);
    }
    tile
}

/// SVG path data in canvas coordinates for a layer box at (x, y) of size w x h.
pub(crate) fn svg_path(x: i64, y: i64, w: u32, h: u32, path: &Contours) -> String {
    let mut d = String::new();
    for contour in path {
        for (i, p) in contour.iter().enumerate() {
            let (px, py) = (x as f32 + p[0] * w as f32, y as f32 + p[1] * h as f32);
            d.push_str(&format!(
                "{}{:.2} {:.2} ",
                if i == 0 { "M" } else { "L" },
                px,
                py
            ));
        }
        d.push_str("Z ");
    }
    d.trim_end().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn square(a: f32, b: f32) -> Vec<[f32; 2]> {
        vec![[a, a], [b, a], [b, b], [a, b]]
    }

    #[test]
    fn square_fills_and_hole_is_empty() {
        let solid = vec![square(0.0, 1.0)];
        let tile = mask_tile(20, 20, &solid, 1.0, 1.0);
        assert_eq!(tile.get_pixel(10, 10)[3], 255);
        let holed = vec![square(0.0, 1.0), square(0.25, 0.75)];
        let tile = mask_tile(20, 20, &holed, 1.0, 1.0);
        assert_eq!(tile.get_pixel(2, 2)[3], 255);
        assert_eq!(tile.get_pixel(10, 10)[3], 0, "even-odd hole");
    }

    #[test]
    fn triangle_edges_are_antialiased() {
        let tri = vec![vec![[0.0, 0.0], [1.0, 0.0], [0.0, 1.0]]];
        let tile = mask_tile(20, 20, &tri, 1.0, 1.0);
        assert_eq!(tile.get_pixel(2, 2)[3], 255);
        assert_eq!(tile.get_pixel(18, 18)[3], 0);
        let edge = tile.get_pixel(10, 9)[3];
        assert!(edge > 0 && edge < 255, "edge pixel is partial, got {edge}");
    }

    #[test]
    fn validation_rejects_bad_paths() {
        assert!(validate(0, None).is_err());
        assert!(validate(0, Some(&vec![vec![[0.0, 0.0], [1.0, 1.0]]])).is_err());
        assert!(
            validate(
                0,
                Some(&vec![vec![[0.0, 0.0], [f32::NAN, 1.0], [1.0, 0.0]]])
            )
            .is_err()
        );
        assert!(validate(0, Some(&vec![square(0.0, 1.0)])).is_ok());
    }

    #[test]
    fn svg_path_uses_canvas_coordinates() {
        let d = svg_path(10, 20, 100, 50, &vec![square(0.0, 1.0)]);
        assert!(d.starts_with("M10.00 20.00 L110.00 20.00"), "{d}");
        assert!(d.ends_with('Z'));
    }
}
