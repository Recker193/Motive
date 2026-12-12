//! `/v1/check`: automated poster QA. Reads a layer stack (the `/v1/render` body) and reports
//! problems an agent or a person can act on, each with a concrete `fix` to apply to that layer:
//! text running off the canvas or into the margin, text too small to read on a phone,
//! text with low contrast against what is drawn under it, and overlapping text.
//! shortcut: text boxes ignore `rotation`, and contrast uses the average colour under the box;
//! switch to per-pixel sampling if busy photos under type need stricter checks.

use axum::{Json, extract::rejection::JsonRejection};
use image::RgbaImage;
use serde_json::{Value, json};

use crate::{
    ApiError, Layer, RenderRequest, compose, map_json_rejection, parse_hex_color, text,
    validate_render_request,
    variants::{contrast, hex},
};

pub(crate) async fn handle(
    payload: Result<Json<RenderRequest>, JsonRejection>,
) -> Result<Json<Value>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    tokio::task::spawn_blocking(move || run(&req))
        .await
        .map_err(|e| {
            ApiError::new(
                axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                "RENDER_ERROR",
                format!("check task failed: {e}"),
            )
        })?
        .map(Json)
}

struct TextBox {
    layer: usize,
    x: f32,
    y: f32,
    w: f32,
    h: f32,
    size: u32,
    color: [u8; 3],
}

fn average(img: &RgbaImage, b: &TextBox) -> Option<[u8; 3]> {
    let x0 = b.x.max(0.0) as u32;
    let y0 = b.y.max(0.0) as u32;
    let x1 = ((b.x + b.w) as u32).min(img.width());
    let y1 = ((b.y + b.h) as u32).min(img.height());
    if x0 >= x1 || y0 >= y1 {
        return None;
    }
    let (mut sum, mut n) = ([0u64; 3], 0u64);
    for y in y0..y1 {
        for x in x0..x1 {
            let p = img.get_pixel(x, y).0;
            (0..3).for_each(|c| sum[c] += p[c] as u64);
            n += 1;
        }
    }
    Some([0, 1, 2].map(|c| (sum[c] / n) as u8))
}

pub(crate) fn run(req: &RenderRequest) -> Result<Value, ApiError> {
    validate_render_request(req)?;
    let (cw, ch) = (req.width as f32, req.height as f32);
    let mut boxes = Vec::new();
    for (i, l) in req.layers.iter().enumerate() {
        if let Layer::Text {
            text: t,
            x,
            y,
            size,
            color,
            ..
        } = l
        {
            let m = text::measure(t, *size as f32)?;
            boxes.push(TextBox {
                layer: i,
                x: *x as f32,
                y: *y as f32,
                w: m.width,
                h: *size as f32,
                size: *size,
                color: parse_hex_color(color).unwrap_or([255, 255, 255]),
            });
        }
    }
    // What the text sits on: the same stack with every text layer removed.
    let under = compose(&RenderRequest {
        layers: req
            .layers
            .iter()
            .filter(|l| !matches!(l, Layer::Text { .. }))
            .cloned()
            .collect(),
        ..req.clone()
    })?;

    let mut issues = Vec::new();
    let mut add = |layer: usize, kind: &str, severity: &str, message: String, fix: Value| {
        issues.push(json!({"layer": layer, "kind": kind, "severity": severity, "message": message, "fix": fix}));
    };
    let margin = 0.03 * cw.min(ch);
    for b in &boxes {
        let (r, bt) = (b.x + b.w, b.y + b.h);
        let fit_x = b.x.clamp(0.0, (cw - b.w).max(0.0)).round() as i64;
        let fit_y = b.y.clamp(0.0, (ch - b.h).max(0.0)).round() as i64;
        if b.x < 0.0 || b.y < 0.0 || r > cw || bt > ch {
            add(
                b.layer,
                "off_canvas",
                "error",
                format!(
                    "text is cut off by the canvas edge (box {:.0},{:.0} to {:.0},{:.0} on a {cw:.0}x{ch:.0} canvas)",
                    b.x, b.y, r, bt
                ),
                json!({"x": fit_x, "y": fit_y}),
            );
        } else if b.x < margin || b.y < margin || r > cw - margin || bt > ch - margin {
            let mx = b.x.clamp(margin, (cw - margin - b.w).max(margin)).round() as i64;
            let my = b.y.clamp(margin, (ch - margin - b.h).max(margin)).round() as i64;
            add(
                b.layer,
                "margin",
                "warning",
                format!(
                    "text is inside the {margin:.0}px safe margin and may be trimmed when printed or cropped"
                ),
                json!({"x": mx, "y": my}),
            );
        }
        if (b.size as f32) < 0.025 * ch {
            add(
                b.layer,
                "too_small",
                "warning",
                format!(
                    "size {} is under 2.5% of the canvas height and hard to read on a phone",
                    b.size
                ),
                json!({"size": (0.03 * ch).ceil() as u32}),
            );
        }
        if let Some(bg) = average(&under, b) {
            let need = if b.size as f32 >= 0.05 * ch { 3.0 } else { 4.5 };
            let have = contrast(b.color, bg);
            if have < need {
                let best = if contrast([255, 255, 255], bg) >= contrast([17, 17, 17], bg) {
                    [255, 255, 255]
                } else {
                    [17, 17, 17]
                };
                add(
                    b.layer,
                    "low_contrast",
                    "error",
                    format!("contrast {have:.1}:1 against what is behind it, needs {need}:1"),
                    json!({"color": hex(best), "contrast": (contrast(best, bg) * 10.0).round() / 10.0}),
                );
            }
        }
    }
    for (n, a) in boxes.iter().enumerate() {
        for b in &boxes[n + 1..] {
            let ix = (a.x + a.w).min(b.x + b.w) - a.x.max(b.x);
            let iy = (a.y + a.h).min(b.y + b.h) - a.y.max(b.y);
            if ix > 0.0 && iy > 0.0 && ix * iy > 0.25 * (a.w * a.h).min(b.w * b.h) {
                add(
                    b.layer,
                    "overlap",
                    "warning",
                    format!("text overlaps layer {}", a.layer),
                    json!({"y": (a.y + a.h).round() as i64}),
                );
            }
        }
    }
    let ok = !issues.iter().any(|i| i["severity"] == "error");
    Ok(json!({"ok": ok, "issues": issues}))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(layers: Value) -> Value {
        let req: RenderRequest = serde_json::from_value(
            json!({"width": 400, "height": 400, "background": "#ffffff", "layers": layers}),
        )
        .unwrap();
        run(&req).unwrap()
    }
    fn kinds(v: &Value) -> Vec<&str> {
        v["issues"]
            .as_array()
            .unwrap()
            .iter()
            .map(|i| i["kind"].as_str().unwrap())
            .collect()
    }

    #[test]
    fn clean_poster_passes() {
        let v = check(
            json!([{"type":"text","text":"HELLO","x":60,"y":60,"size":60,"color":"#111111"}]),
        );
        assert_eq!(v["ok"], true, "{v}");
        assert!(kinds(&v).is_empty());
    }

    #[test]
    fn finds_contrast_offcanvas_small_and_overlap_with_fixes() {
        let v = check(json!([
            {"type":"text","text":"PALE","x":60,"y":60,"size":60,"color":"#f5f5f5"},
            {"type":"text","text":"WIDE TEXT THAT RUNS OFF","x":300,"y":200,"size":60,"color":"#111111"},
            {"type":"text","text":"tiny","x":60,"y":300,"size":8,"color":"#111111"},
            {"type":"text","text":"ON TOP","x":60,"y":70,"size":60,"color":"#111111"}]));
        let k = kinds(&v);
        for want in ["low_contrast", "off_canvas", "too_small", "overlap"] {
            assert!(k.contains(&want), "{want} missing in {v}");
        }
        assert_eq!(v["ok"], false);
        let c = v["issues"]
            .as_array()
            .unwrap()
            .iter()
            .find(|i| i["kind"] == "low_contrast")
            .unwrap();
        assert_eq!(c["fix"]["color"], "#111111");
    }
}
