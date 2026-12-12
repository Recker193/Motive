//! Gradient fills and textures for shapes.
//!
//! A shape with neither field renders exactly as before. With either, the shape is drawn as a
//! white mask on its own transparent tile (so shape, opacity fade and antialiasing stay the
//! same) and each covered pixel is then given its colour here. `svg_paint` writes the matching
//! SVG (gradient and `<pattern>` fills); only `noise` is approximated there (feTurbulence).

use axum::http::StatusCode;
use image::{Rgba, RgbaImage};
use serde::Deserialize;
use serde_json::json;
use std::fmt::Write as _;

use crate::{ApiError, parse_hex_color};

#[derive(Debug, Clone, Deserialize)]
pub struct Gradient {
    /// End colour `#rrggbb`; the layer's `color` is the start.
    pub to: String,
    /// Degrees. 0 runs left to right, 90 top to bottom. Default 90. Ignored for radial.
    #[serde(default)]
    pub angle: Option<f32>,
    /// "linear" (default) or "radial" (start in the centre, end at the edge).
    #[serde(default)]
    pub kind: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Texture {
    /// stripes, dots, grid, checker or noise.
    pub kind: String,
    /// Colour of the pattern `#rrggbb`.
    pub color: String,
    /// 0..=1, default 0.25.
    #[serde(default)]
    pub opacity: Option<f32>,
    /// Pattern size in pixels, 2..=200, default 12.
    #[serde(default)]
    pub scale: Option<f32>,
    /// Stripe direction in degrees, default 45. Only used by stripes.
    #[serde(default)]
    pub angle: Option<f32>,
    /// true: draw only the pattern, with no fill underneath (a grain or scanline overlay).
    #[serde(default)]
    pub overlay: Option<bool>,
}

const KINDS: [&str; 5] = ["stripes", "dots", "grid", "checker", "noise"];

fn bad(index: usize, field: &str, message: &str, value: serde_json::Value) -> ApiError {
    ApiError::new(StatusCode::UNPROCESSABLE_ENTITY, "INVALID_INPUT", message)
        .with_details(json!({"field": format!("layers[{index}].{field}"), "value": value}))
}

pub(crate) fn validate(
    index: usize,
    gradient: Option<&Gradient>,
    texture: Option<&Texture>,
) -> Result<(), ApiError> {
    if let Some(g) = gradient {
        if parse_hex_color(&g.to).is_none() {
            return Err(bad(
                index,
                "gradient.to",
                "gradient.to must be a hex color in #rrggbb format",
                json!(g.to),
            ));
        }
        if let Some(a) = g.angle.filter(|a| !a.is_finite() || a.abs() > 3600.0) {
            return Err(bad(
                index,
                "gradient.angle",
                "gradient.angle must be between -3600 and 3600",
                json!(a),
            ));
        }
        if !matches!(g.kind.as_deref(), None | Some("linear" | "radial")) {
            return Err(bad(
                index,
                "gradient.kind",
                "gradient.kind must be linear or radial",
                json!(g.kind),
            ));
        }
    }
    if let Some(t) = texture {
        if !KINDS.contains(&t.kind.as_str()) {
            return Err(bad(
                index,
                "texture.kind",
                "texture.kind must be stripes, dots, grid, checker or noise",
                json!(t.kind),
            ));
        }
        if parse_hex_color(&t.color).is_none() {
            return Err(bad(
                index,
                "texture.color",
                "texture.color must be a hex color in #rrggbb format",
                json!(t.color),
            ));
        }
        if let Some(o) = t.opacity.filter(|o| !(0.0..=1.0).contains(o)) {
            return Err(bad(
                index,
                "texture.opacity",
                "texture.opacity must be between 0 and 1",
                json!(o),
            ));
        }
        if let Some(s) = t.scale.filter(|s| !(2.0..=200.0).contains(s)) {
            return Err(bad(
                index,
                "texture.scale",
                "texture.scale must be between 2 and 200",
                json!(s),
            ));
        }
        if let Some(a) = t.angle.filter(|a| !a.is_finite() || a.abs() > 3600.0) {
            return Err(bad(
                index,
                "texture.angle",
                "texture.angle must be between -3600 and 3600",
                json!(a),
            ));
        }
    }
    Ok(())
}

fn rgb(hex: &str) -> [f32; 3] {
    let c = parse_hex_color(hex).unwrap_or([0, 0, 0]);
    [c[0] as f32, c[1] as f32, c[2] as f32]
}

fn mix(a: [f32; 3], b: [f32; 3], t: f32) -> [f32; 3] {
    [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
    ]
}

/// Position of a pixel along the gradient, 0 at the start colour and 1 at the end.
fn gradient_t(g: &Gradient, x: f32, y: f32, w: f32, h: f32) -> f32 {
    if g.kind.as_deref() == Some("radial") {
        let (dx, dy) = ((x - w / 2.0) / (w / 2.0), (y - h / 2.0) / (h / 2.0));
        return (dx * dx + dy * dy).sqrt().clamp(0.0, 1.0);
    }
    let a = g.angle.unwrap_or(90.0).to_radians();
    let (dx, dy) = (a.cos(), a.sin());
    let extent = (w * dx).abs() + (h * dy).abs();
    (((x - w / 2.0) * dx + (y - h / 2.0) * dy) / extent.max(1e-3) + 0.5).clamp(0.0, 1.0)
}

fn hash(x: i64, y: i64) -> f32 {
    let mut v = (x as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15)
        ^ (y as u64).wrapping_mul(0xC2B2_AE3D_27D4_EB4F);
    v ^= v >> 29;
    v = v.wrapping_mul(0xBF58_476D_1CE4_E5B9);
    v ^= v >> 32;
    (v & 0xFFFF) as f32 / 65535.0
}

/// How much of the pattern colour a pixel gets, 0..=1 (before the texture's opacity).
fn texture_mask(t: &Texture, x: f32, y: f32) -> f32 {
    let s = t.scale.unwrap_or(12.0);
    match t.kind.as_str() {
        "stripes" => {
            let a = t.angle.unwrap_or(45.0).to_radians();
            let u = (x * a.cos() + y * a.sin()) / s;
            let band = u.floor();
            let f = u - band;
            let edge = f.min(1.0 - f) * s; // px to the nearest stripe edge
            if (band as i64).rem_euclid(2) == 0 {
                (0.5 + edge).clamp(0.0, 1.0)
            } else {
                (0.5 - edge).clamp(0.0, 1.0)
            }
        }
        "dots" => {
            let cell = s * 2.0;
            let (lx, ly) = (x.rem_euclid(cell) - s, y.rem_euclid(cell) - s);
            (s * 0.55 - (lx * lx + ly * ly).sqrt() + 0.5).clamp(0.0, 1.0)
        }
        "grid" => {
            let (cell, line) = (s * 2.0, (s / 8.0).max(1.0));
            let cover = |v: f32| (line - v.rem_euclid(cell) + 0.5).clamp(0.0, 1.0);
            cover(x).max(cover(y))
        }
        "checker" => {
            if ((x / s).floor() as i64 + (y / s).floor() as i64).rem_euclid(2) == 0 {
                1.0
            } else {
                0.0
            }
        }
        _ => {
            let cell = (s / 6.0).max(1.0);
            hash((x / cell).floor() as i64, (y / cell).floor() as i64)
        }
    }
}

/// Give every covered pixel of `tile` (a white mask: the alpha is kept) its gradient and texture colour.
pub(crate) fn paint_tile(
    tile: &mut RgbaImage,
    base: [u8; 3],
    gradient: Option<&Gradient>,
    texture: Option<&Texture>,
) {
    let (w, h) = (tile.width() as f32, tile.height() as f32);
    let start = [base[0] as f32, base[1] as f32, base[2] as f32];
    let end = gradient.map(|g| rgb(&g.to));
    let tex = texture.map(|t| (t, rgb(&t.color), t.opacity.unwrap_or(0.25)));
    let overlay = texture.is_some_and(|t| t.overlay == Some(true));
    for (px, py, pixel) in tile.enumerate_pixels_mut() {
        if pixel[3] == 0 {
            continue;
        }
        let (x, y) = (px as f32 + 0.5, py as f32 + 0.5);
        if let (true, Some((t, tc, opacity))) = (overlay, &tex) {
            let a = pixel[3] as f32 * texture_mask(t, x, y) * opacity;
            *pixel = Rgba([
                tc[0].round() as u8,
                tc[1].round() as u8,
                tc[2].round() as u8,
                a.round() as u8,
            ]);
            continue;
        }
        let mut c = match (gradient, end) {
            (Some(g), Some(e)) => mix(start, e, gradient_t(g, x, y, w, h)),
            _ => start,
        };
        if let Some((t, tc, opacity)) = &tex {
            c = mix(c, *tc, texture_mask(t, x, y) * opacity);
        }
        *pixel = Rgba([
            c[0].round() as u8,
            c[1].round() as u8,
            c[2].round() as u8,
            pixel[3],
        ]);
    }
}

/// SVG for a shape with a gradient and/or texture. `geometry` is the element opening up to (not
/// including) its fill, e.g. `<rect id="layer2" x=".." .../`; `top`/`bottom` are the opacity fade.
#[allow(clippy::too_many_arguments)]
pub(crate) fn svg_paint(
    i: usize,
    geometry: &str,
    (x, y, w, h): (i64, i64, u32, u32),
    color: &str,
    gradient: Option<&Gradient>,
    texture: Option<&Texture>,
    top: f32,
    bottom: f32,
) -> String {
    let mut out = String::new();
    let (xf, yf, wf, hf) = (x as f32, y as f32, w as f32, h as f32);
    let (cx, cy) = (xf + wf / 2.0, yf + hf / 2.0);
    let fade = top != bottom;
    let mask = if fade {
        let _ = write!(
            out,
            r##"<linearGradient id="fade{i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="{top}"/><stop offset="1" stop-color="#fff" stop-opacity="{bottom}"/></linearGradient><mask id="mask{i}" maskUnits="userSpaceOnUse" x="{x}" y="{y}" width="{w}" height="{h}"><rect x="{x}" y="{y}" width="{w}" height="{h}" fill="url(#fade{i})"/></mask>"##
        );
        format!(r#" mask="url(#mask{i})""#)
    } else {
        String::new()
    };
    let opacity = if fade {
        String::new()
    } else {
        format!(r#" opacity="{top}""#)
    };
    let fill = match gradient {
        None => color.to_string(),
        Some(g) if g.kind.as_deref() == Some("radial") => {
            let _ = write!(
                out,
                r#"<radialGradient id="grad{i}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate({cx} {cy}) scale({} {})"><stop offset="0" stop-color="{color}"/><stop offset="1" stop-color="{}"/></radialGradient>"#,
                wf / 2.0,
                hf / 2.0,
                g.to
            );
            format!("url(#grad{i})")
        }
        Some(g) => {
            let a = g.angle.unwrap_or(90.0).to_radians();
            let (dx, dy) = (a.cos(), a.sin());
            let half = ((wf * dx).abs() + (hf * dy).abs()) / 2.0;
            let _ = write!(
                out,
                r#"<linearGradient id="grad{i}" gradientUnits="userSpaceOnUse" x1="{}" y1="{}" x2="{}" y2="{}"><stop offset="0" stop-color="{color}"/><stop offset="1" stop-color="{}"/></linearGradient>"#,
                cx - dx * half,
                cy - dy * half,
                cx + dx * half,
                cy + dy * half,
                g.to
            );
            format!("url(#grad{i})")
        }
    };
    if texture.is_none_or(|t| t.overlay != Some(true)) {
        let _ = write!(out, r#"{geometry} fill="{fill}"{opacity}{mask}/>"#);
    }
    if let Some(t) = texture {
        let s = t.scale.unwrap_or(12.0);
        let o = t.opacity.unwrap_or(0.25);
        let c = &t.color;
        let tile = match t.kind.as_str() {
            "stripes" => format!(
                r#"<pattern id="tex{i}" patternUnits="userSpaceOnUse" width="{p}" height="{p}" patternTransform="translate({x} {y}) rotate({a})"><rect width="{s}" height="{p}" fill="{c}"/></pattern>"#,
                p = s * 2.0,
                a = t.angle.unwrap_or(45.0)
            ),
            "dots" => format!(
                r#"<pattern id="tex{i}" patternUnits="userSpaceOnUse" width="{p}" height="{p}" patternTransform="translate({x} {y})"><circle cx="{s}" cy="{s}" r="{r}" fill="{c}"/></pattern>"#,
                p = s * 2.0,
                r = s * 0.55
            ),
            "grid" => format!(
                r#"<pattern id="tex{i}" patternUnits="userSpaceOnUse" width="{p}" height="{p}" patternTransform="translate({x} {y})"><rect width="{l}" height="{p}" fill="{c}"/><rect width="{p}" height="{l}" fill="{c}"/></pattern>"#,
                p = s * 2.0,
                l = (s / 8.0).max(1.0)
            ),
            "checker" => format!(
                r#"<pattern id="tex{i}" patternUnits="userSpaceOnUse" width="{p}" height="{p}" patternTransform="translate({x} {y})"><rect width="{s}" height="{s}" fill="{c}"/><rect x="{s}" y="{s}" width="{s}" height="{s}" fill="{c}"/></pattern>"#,
                p = s * 2.0
            ),
            // Approximation: the PNG uses seeded per-cell noise; SVG uses fractal noise.
            _ => format!(
                r#"<filter id="tex{i}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="{f}" numOctaves="1" seed="3" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 {r} 0 0 0 0 {g} 0 0 0 0 {b} 1 0 0 0 0"/></filter>"#,
                f = 0.65 / (s / 6.0).max(1.0), // non-integer: whole numbers give flat noise
                r = rgb(c)[0] / 255.0,
                g = rgb(c)[1] / 255.0,
                b = rgb(c)[2] / 255.0
            ),
        };
        out.push_str(&tile);
        let paint = if t.kind == "noise" {
            format!(
                r##"{geometry} fill="#000" filter="url(#tex{i})" opacity="{}"{mask}/>"##,
                top * o
            )
        } else {
            format!(
                r#"{geometry} fill="url(#tex{i})" opacity="{}"{mask}/>"#,
                if fade { o } else { top * o }
            )
        };
        out.push_str(&paint);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn g(to: &str, angle: f32, kind: Option<&str>) -> Gradient {
        Gradient {
            to: to.into(),
            angle: Some(angle),
            kind: kind.map(Into::into),
        }
    }
    fn mask(w: u32, h: u32) -> RgbaImage {
        RgbaImage::from_pixel(w, h, Rgba([255, 255, 255, 255]))
    }

    #[test]
    fn linear_gradient_runs_from_start_to_end_colour() {
        let mut t = mask(100, 10);
        paint_tile(&mut t, [255, 0, 0], Some(&g("#0000ff", 0.0, None)), None);
        assert!(t.get_pixel(0, 5)[0] > 245 && t.get_pixel(0, 5)[2] < 10);
        assert!(t.get_pixel(99, 5)[2] > 245 && t.get_pixel(99, 5)[0] < 10);
        let mid = t.get_pixel(50, 5);
        assert!((mid[0] as i32 - 127).abs() < 6 && (mid[2] as i32 - 128).abs() < 6);
    }

    #[test]
    fn vertical_gradient_varies_only_with_y() {
        let mut t = mask(20, 100);
        paint_tile(&mut t, [0, 0, 0], Some(&g("#ffffff", 90.0, None)), None);
        assert_eq!(t.get_pixel(0, 40), t.get_pixel(19, 40));
        assert!(t.get_pixel(5, 90)[0] > t.get_pixel(5, 10)[0]);
    }

    #[test]
    fn radial_gradient_is_start_at_centre_and_end_at_edge() {
        let mut t = mask(101, 101);
        paint_tile(
            &mut t,
            [255, 255, 255],
            Some(&g("#000000", 0.0, Some("radial"))),
            None,
        );
        assert!(t.get_pixel(50, 50)[0] > 245);
        assert!(t.get_pixel(0, 50)[0] < 5 && t.get_pixel(50, 100)[0] < 5);
    }

    #[test]
    fn painting_keeps_the_mask_alpha() {
        let mut t = RgbaImage::from_pixel(4, 4, Rgba([255, 255, 255, 0]));
        t.put_pixel(1, 1, Rgba([255, 255, 255, 128]));
        paint_tile(&mut t, [10, 20, 30], Some(&g("#ffffff", 0.0, None)), None);
        assert_eq!(t.get_pixel(0, 0)[3], 0);
        assert_eq!(t.get_pixel(1, 1)[3], 128);
    }

    fn tex(kind: &str, scale: f32, opacity: f32) -> Texture {
        Texture {
            kind: kind.into(),
            color: "#ffffff".into(),
            opacity: Some(opacity),
            scale: Some(scale),
            angle: Some(0.0),
            overlay: None,
        }
    }

    #[test]
    fn stripes_alternate_by_scale() {
        let mut t = mask(40, 4);
        paint_tile(&mut t, [0, 0, 0], None, Some(&tex("stripes", 10.0, 1.0)));
        assert!(t.get_pixel(5, 1)[0] > 250, "first band is on");
        assert!(t.get_pixel(15, 1)[0] < 5, "second band is off");
        assert!(t.get_pixel(25, 1)[0] > 250, "third band is on");
    }

    #[test]
    fn checker_dots_and_grid_hit_expected_pixels() {
        let mut c = mask(40, 40);
        paint_tile(&mut c, [0, 0, 0], None, Some(&tex("checker", 10.0, 1.0)));
        assert!(
            c.get_pixel(5, 5)[0] > 250 && c.get_pixel(15, 5)[0] < 5 && c.get_pixel(15, 15)[0] > 250
        );
        let mut d = mask(40, 40);
        paint_tile(&mut d, [0, 0, 0], None, Some(&tex("dots", 10.0, 1.0)));
        assert!(d.get_pixel(10, 10)[0] > 250, "dot centre");
        assert!(d.get_pixel(0, 0)[0] < 5, "between dots");
        let mut gr = mask(60, 60);
        paint_tile(&mut gr, [0, 0, 0], None, Some(&tex("grid", 10.0, 1.0)));
        assert!(gr.get_pixel(0, 7)[0] > 250 && gr.get_pixel(7, 7)[0] < 5);
    }

    #[test]
    fn overlay_draws_only_the_pattern() {
        let mut t = mask(20, 4);
        let overlay = Texture {
            overlay: Some(true),
            ..tex("stripes", 10.0, 1.0)
        };
        paint_tile(&mut t, [255, 0, 0], None, Some(&overlay));
        assert_eq!(
            t.get_pixel(5, 1).0,
            [255, 255, 255, 255],
            "on band is the pattern colour"
        );
        assert!(
            t.get_pixel(15, 1)[3] < 5,
            "off band stays transparent (no red fill)"
        );
    }

    #[test]
    fn noise_is_deterministic_and_varied() {
        let (mut a, mut b) = (mask(64, 64), mask(64, 64));
        paint_tile(&mut a, [0, 0, 0], None, Some(&tex("noise", 12.0, 1.0)));
        paint_tile(&mut b, [0, 0, 0], None, Some(&tex("noise", 12.0, 1.0)));
        assert_eq!(a, b);
        let levels: std::collections::HashSet<u8> = a.pixels().map(|p| p[0]).collect();
        assert!(
            levels.len() > 10,
            "grain has many levels, got {}",
            levels.len()
        );
    }

    #[test]
    fn texture_opacity_scales_the_effect() {
        let mut t = mask(8, 8);
        paint_tile(&mut t, [0, 0, 0], None, Some(&tex("checker", 4.0, 0.5)));
        assert!((t.get_pixel(1, 1)[0] as i32 - 128).abs() <= 1);
    }

    #[test]
    fn validation_rejects_bad_values_with_field_names() {
        let bad_kind = Texture {
            kind: "plaid".into(),
            ..tex("dots", 10.0, 0.5)
        };
        assert!(
            validate(2, None, Some(&bad_kind)).unwrap_err().details["field"]
                == "layers[2].texture.kind"
        );
        let bad_scale = tex("dots", 1.0, 0.5);
        assert!(validate(0, None, Some(&bad_scale)).is_err());
        assert!(validate(0, None, Some(&tex("dots", 10.0, 1.5))).is_err());
        assert!(validate(0, Some(&g("red", 0.0, None)), None).is_err());
        assert!(validate(0, Some(&g("#fff000", f32::NAN, None)), None).is_err());
        assert!(validate(0, Some(&g("#fff000", 10.0, Some("conic"))), None).is_err());
        assert!(
            validate(
                0,
                Some(&g("#fff000", 45.0, Some("radial"))),
                Some(&tex("noise", 10.0, 0.3))
            )
            .is_ok()
        );
    }
}
