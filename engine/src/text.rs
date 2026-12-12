//! Text layers: single-line, left-aligned, kerned text rasterised with the
//! embedded Bebas Neue (SIL OFL 1.1) and alpha-blended onto the canvas.
//!
//! Geometry contract: `y` is the **top** of the text box, not the baseline.
//! `size` is the font's line height in pixels, and for the embedded font
//! `ascent + descent == size`, so the box is exactly
//! `x .. x + width` by `y .. y + size` (see [`measure`]). The baseline sits at
//! `y + ascent`. Text is single-line and never wrapped; ink outside the canvas
//! is clipped rather than treated as an error.
//!
//! Kerning is requested through `ScaleFont::kern`; Bebas Neue Regular carries
//! no `kern`/GPOS pairs, so in practice advances are uniform.

use ab_glyph::{Font, FontRef, Glyph, GlyphId, PxScale, PxScaleFont, ScaleFont, point};
use axum::http::StatusCode;
use image::RgbaImage;
use std::sync::OnceLock;

use crate::{ApiError, blend_pixel};

/// Bebas Neue Regular, Google Fonts `ofl/bebasneue`, licensed SIL OFL 1.1.
/// The licence text ships next to it in `assets/fonts/OFL.txt`.
pub(crate) const FONT_BYTES: &[u8] = include_bytes!("../assets/fonts/BebasNeue-Regular.ttf");

static FONT: OnceLock<Option<FontRef<'static>>> = OnceLock::new();

fn font() -> Result<&'static FontRef<'static>, ApiError> {
    FONT.get_or_init(|| FontRef::try_from_slice(FONT_BYTES).ok())
        .as_ref()
        .ok_or_else(|| {
            ApiError::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "RENDER_ERROR",
                "embedded font BebasNeue-Regular.ttf could not be parsed",
            )
        })
}

/// Size of the text box for `text` at `size` pixels.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct TextMetrics {
    /// Advance width of the laid-out line, in pixels.
    pub(crate) width: f32,
    /// Distance from the top of the box down to the baseline, in pixels.
    pub(crate) ascent: f32,
    /// Distance from the baseline down to the bottom of the box, in pixels.
    pub(crate) descent: f32,
}

/// Single-line layout: glyphs advance left to right with kerning applied and
/// no wrapping. Returns the glyphs (baseline at y = 0) and the box width.
fn layout_line(
    scaled: &PxScaleFont<&'static FontRef<'static>>,
    text: &str,
    scale: PxScale,
) -> (Vec<Glyph>, f32) {
    let mut glyphs = Vec::with_capacity(text.chars().count());
    let mut pen_x = 0.0f32;
    let mut previous: Option<GlyphId> = None;
    for ch in text.chars() {
        let id = scaled.glyph_id(ch);
        if let Some(prev) = previous {
            pen_x += scaled.kern(prev, id);
        }
        glyphs.push(id.with_scale_and_position(scale, point(pen_x, 0.0)));
        pen_x += scaled.h_advance(id);
        previous = Some(id);
    }
    (glyphs, pen_x)
}

pub(crate) fn measure(text: &str, size: f32) -> Result<TextMetrics, ApiError> {
    let font = font()?;
    let scale = PxScale::from(size);
    let scaled = font.as_scaled(scale);
    let (_, width) = layout_line(&scaled, text, scale);
    Ok(TextMetrics {
        width,
        ascent: scaled.ascent(),
        descent: -scaled.descent(),
    })
}

/// The same text as vector outlines: one SVG path `d` string in canvas pixels,
/// with the same layout and box geometry as [`draw_text`]. Outlines render
/// identically in every viewer, with no font to install.
pub(crate) fn svg_path(text: &str, x: i64, y: i64, size: f32) -> Result<String, ApiError> {
    use ab_glyph::OutlineCurve::{Cubic, Line, Quad};
    use std::fmt::Write as _;
    let font = font()?;
    let scale = PxScale::from(size);
    let scaled = font.as_scaled(scale);
    let (glyphs, _) = layout_line(&scaled, text, scale);
    let (sx, sy) = (scaled.h_scale_factor(), scaled.v_scale_factor());
    let baseline = y as f32 + scaled.ascent();
    let mut d = String::new();
    for glyph in glyphs {
        let Some(outline) = font.outline(glyph.id) else {
            continue;
        };
        let ox = x as f32 + glyph.position.x;
        let pt = |p: ab_glyph::Point| (ox + p.x * sx, baseline - p.y * sy);
        let mut last = None;
        for curve in &outline.curves {
            let (start, rest): (_, Vec<_>) = match *curve {
                Line(a, b) => (a, vec![b]),
                Quad(a, b, c) => (a, vec![b, c]),
                Cubic(a, b, c, e) => (a, vec![b, c, e]),
            };
            if last != Some(start) {
                let (px, py) = pt(start);
                let _ = write!(d, "M{px:.2} {py:.2}");
            }
            d.push(match rest.len() {
                1 => 'L',
                2 => 'Q',
                _ => 'C',
            });
            for p in &rest {
                let (px, py) = pt(*p);
                let _ = write!(d, "{px:.2} {py:.2} ");
            }
            last = rest.last().copied();
        }
    }
    Ok(d)
}

/// Draw `text` with its box top-left at (`x`, `y`). Left-aligned and kerned;
/// no wrapping. Pixels landing off-canvas are skipped.
pub(crate) fn draw_text(
    canvas: &mut RgbaImage,
    text: &str,
    x: i64,
    y: i64,
    size: f32,
    color: [u8; 3],
) -> Result<(), ApiError> {
    let metrics = measure(text, size)?;
    let canvas_w = canvas.width() as i64;
    let canvas_h = canvas.height() as i64;

    // Box is `x .. x + width` by `y .. y + ascent + descent`; bail out early
    // when it lies entirely off-canvas.
    let box_left = x as f32;
    let box_top = y as f32;
    if box_left + metrics.width <= 0.0
        || box_top + metrics.ascent + metrics.descent <= 0.0
        || box_left >= canvas_w as f32
        || box_top >= canvas_h as f32
    {
        return Ok(());
    }

    let font = font()?;
    let scale = PxScale::from(size);
    let scaled = font.as_scaled(scale);
    let (glyphs, _) = layout_line(&scaled, text, scale);
    let baseline_y = box_top + metrics.ascent;

    for glyph in glyphs {
        let Some(outline) = scaled.outline_glyph(glyph) else {
            continue;
        };
        let bounds = outline.px_bounds();
        outline.draw(|gx, gy, coverage| {
            if coverage <= 0.0 {
                return;
            }
            let px = x + bounds.min.x as i64 + gx as i64;
            let py = baseline_y as i64 + bounds.min.y as i64 + gy as i64;
            if px < 0 || py < 0 || px >= canvas_w || py >= canvas_h {
                return; // clipped off-canvas
            }
            let alpha = (coverage.clamp(0.0, 1.0) * 255.0).round() as u8;
            if alpha == 0 {
                return;
            }
            let dst = *canvas.get_pixel(px as u32, py as u32);
            let blended = blend_pixel(dst, image::Rgba([color[0], color[1], color[2], alpha]));
            canvas.put_pixel(px as u32, py as u32, blended);
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};

    const BG: [u8; 4] = [11, 13, 26, 255];

    fn blank(w: u32, h: u32) -> RgbaImage {
        RgbaImage::from_pixel(w, h, Rgba(BG))
    }

    fn changed_pixels(before: &RgbaImage, after: &RgbaImage) -> Vec<(u32, u32)> {
        let mut out = Vec::new();
        for (x, y, px) in after.enumerate_pixels() {
            if *px != *before.get_pixel(x, y) {
                out.push((x, y));
            }
        }
        out
    }

    #[test]
    fn ink_stays_inside_the_declared_text_box() {
        let (x, y, size) = (20i64, 30i64, 60.0f32);
        let before = blank(600, 300);
        let mut after = before.clone();
        draw_text(&mut after, "MIDNIGHT", x, y, size, [245, 245, 245]).unwrap();

        let m = measure("MIDNIGHT", size).unwrap();
        let left = x as u32;
        let top = y as u32;
        let right = left + m.width.ceil() as u32;
        let bottom = top + (m.ascent + m.descent).ceil() as u32;

        let changed = changed_pixels(&before, &after);
        assert!(!changed.is_empty(), "text must actually draw something");
        for (px, py) in changed {
            assert!(
                px >= left && px < right && py >= top && py < bottom,
                "pixel ({px}, {py}) painted outside box {left}..{right} x {top}..{bottom}"
            );
        }
        assert!(after.get_pixel(0, 0) == before.get_pixel(0, 0));
    }

    #[test]
    fn solid_glyph_pixels_use_the_requested_colour() {
        let before = blank(300, 150);
        let mut after = before.clone();
        draw_text(&mut after, "JAZZ", 10, 20, 80.0, [255, 60, 172]).unwrap();
        let changed = changed_pixels(&before, &after);
        assert!(
            changed
                .iter()
                .any(|&(x, y)| after.get_pixel(x, y).0 == [255, 60, 172, 255]),
            "expected at least one fully-covered interior glyph pixel in the accent colour"
        );
    }

    #[test]
    fn drawing_is_deterministic() {
        let mut a = blank(400, 160);
        let mut b = blank(400, 160);
        draw_text(&mut a, "MIDNIGHT JAZZ", 5, 5, 64.0, [255, 255, 255]).unwrap();
        draw_text(&mut b, "MIDNIGHT JAZZ", 5, 5, 64.0, [255, 255, 255]).unwrap();
        assert_eq!(a.as_raw(), b.as_raw());
    }

    #[test]
    fn y_is_the_top_of_the_box_not_the_baseline() {
        let (x, y, size) = (0i64, 100i64, 50.0f32);
        let before = blank(400, 260);
        let mut after = before.clone();
        draw_text(&mut after, "TOP", x, y, size, [255, 255, 255]).unwrap();
        let changed = changed_pixels(&before, &after);
        assert!(!changed.is_empty());
        assert!(
            changed.iter().all(|&(_, py)| py >= y as u32),
            "no ink may appear above y (the box top)"
        );
        assert!(
            changed.iter().any(|&(_, py)| py >= y as u32 + 10),
            "ink must extend down from the box top, so y is not the baseline"
        );
    }

    #[test]
    fn offcanvas_text_is_clipped_not_an_error() {
        let before = blank(64, 64);
        let mut after = before.clone();
        draw_text(&mut after, "CLIPPED", -40, -20, 48.0, [255, 0, 0]).unwrap();
        assert!(!changed_pixels(&before, &after).is_empty());
        let mut far = blank(64, 64);
        draw_text(&mut far, "NOWHERE", 500, 500, 48.0, [255, 0, 0]).unwrap();
        assert_eq!(far.as_raw(), before.as_raw());
    }
}
