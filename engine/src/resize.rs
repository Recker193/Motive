//! `/v1/resize`: one design, many formats. Takes a `/v1/render` body and target sizes
//! (default: square, story, landscape, a4) and returns each as an editable layer document
//! plus PNG. Content is scaled uniformly to fit and centred; layers that cover the whole
//! source canvas (backgrounds, scrims, hero photos) stretch to cover the whole target, so
//! there are no empty bands. Works on the JSON document, so every layer type and field survives.
//! shortcut: no per-format re-layout (e.g. stacking side by side blocks); add per-target rules if
//! extreme ratios such as 1:4 banners are needed.

use axum::{Json, extract::rejection::JsonRejection, http::StatusCode};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    ApiError, MAX_DIMENSION, MAX_TEXT_SIZE, MIN_TEXT_SIZE, RenderRequest, compose,
    encode_png_base64, map_json_rejection, validate_render_request,
};

const MAX_TARGETS: usize = 8;
const PRESETS: [(&str, u32, u32); 4] = [
    ("square", 1080, 1080),
    ("story", 1080, 1920),
    ("landscape", 1200, 630),
    ("a4", 1240, 1754),
];

#[derive(Debug, Deserialize)]
pub(crate) struct ResizeRequest {
    render: Value,
    #[serde(default)]
    targets: Option<Vec<Target>>,
    #[serde(default = "yes")]
    png: bool,
}

#[derive(Debug, Deserialize)]
struct Target {
    name: String,
    width: u32,
    height: u32,
}

fn yes() -> bool {
    true
}

pub(crate) async fn handle(
    payload: Result<Json<ResizeRequest>, JsonRejection>,
) -> Result<Json<Value>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    tokio::task::spawn_blocking(move || run(&req))
        .await
        .map_err(|e| {
            ApiError::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "RENDER_ERROR",
                format!("resize task failed: {e}"),
            )
        })?
        .map(Json)
}

fn bad(m: String) -> ApiError {
    ApiError::new(StatusCode::UNPROCESSABLE_ENTITY, "INVALID_INPUT", m)
}

fn num(l: &Value, k: &str) -> f64 {
    l[k].as_f64().unwrap_or(0.0)
}

fn fit(doc: &Value, tw: u32, th: u32) -> Value {
    let (sw, sh) = (num(doc, "width"), num(doc, "height"));
    let s = (tw as f64 / sw).min(th as f64 / sh);
    let (ox, oy) = ((tw as f64 - sw * s) / 2.0, (th as f64 - sh * s) / 2.0);
    let mut out = doc.clone();
    out["width"] = json!(tw);
    out["height"] = json!(th);
    for l in out["layers"].as_array_mut().into_iter().flatten() {
        let kind = l["type"].as_str().unwrap_or_default().to_string();
        let (x, y) = (num(l, "x"), num(l, "y"));
        if kind != "text" && x <= 0.0 && y <= 0.0 && x + num(l, "w") >= sw && y + num(l, "h") >= sh
        {
            (l["x"], l["y"], l["w"], l["h"]) = (json!(0), json!(0), json!(tw), json!(th));
            continue;
        }
        l["x"] = json!((ox + x * s).round() as i64);
        l["y"] = json!((oy + y * s).round() as i64);
        if kind == "text" {
            let size = (num(l, "size") * s).round() as u32;
            l["size"] = json!(size.clamp(MIN_TEXT_SIZE, MAX_TEXT_SIZE));
        } else {
            l["w"] = json!(((num(l, "w") * s).round() as u32).clamp(1, MAX_DIMENSION));
            l["h"] = json!(((num(l, "h") * s).round() as u32).clamp(1, MAX_DIMENSION));
        }
    }
    out
}

pub(crate) fn run(req: &ResizeRequest) -> Result<Value, ApiError> {
    let source: RenderRequest = serde_json::from_value(req.render.clone())
        .map_err(|e| bad(format!("render is not a valid render request: {e}")))?;
    validate_render_request(&source)?;
    let targets: Vec<(String, u32, u32)> = match &req.targets {
        Some(t) => t
            .iter()
            .map(|t| (t.name.clone(), t.width, t.height))
            .collect(),
        None => PRESETS
            .iter()
            .map(|&(n, w, h)| (n.to_string(), w, h))
            .collect(),
    };
    if targets.is_empty() || targets.len() > MAX_TARGETS {
        return Err(bad(format!(
            "targets must contain 1 to {MAX_TARGETS} sizes"
        )));
    }
    let mut sizes = Vec::new();
    for (name, w, h) in targets {
        if !(1..=MAX_DIMENSION).contains(&w) || !(1..=MAX_DIMENSION).contains(&h) {
            return Err(bad(format!(
                "target {name:?}: width and height must be 1 to {MAX_DIMENSION}"
            )));
        }
        let doc = fit(&req.render, w, h);
        let parsed: RenderRequest = serde_json::from_value(doc.clone())
            .map_err(|e| bad(format!("target {name:?} produced an invalid document: {e}")))?;
        validate_render_request(&parsed)?;
        let mut item = json!({"name": name, "width": w, "height": h, "document": doc});
        if req.png {
            item["image"] = json!(encode_png_base64(&compose(&parsed)?)?);
        }
        sizes.push(item);
    }
    Ok(json!({"sizes": sizes}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scales_centres_and_stretches_full_bleed() {
        let doc = json!({"width": 100, "height": 100, "background": "#000000", "layers": [
            {"type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 100, "h": 100, "color": "#112233"},
            {"type": "text", "text": "HI", "x": 10, "y": 20, "size": 30, "color": "#ffffff"}]});
        let out = fit(&doc, 200, 400);
        assert_eq!(out["layers"][0]["w"], 200);
        assert_eq!(out["layers"][0]["h"], 400);
        // scale 2, content is 200x200 centred vertically: oy = 100
        assert_eq!(out["layers"][1]["x"], 20);
        assert_eq!(out["layers"][1]["y"], 140);
        assert_eq!(out["layers"][1]["size"], 60);
    }

    #[test]
    fn presets_render_and_bad_targets_fail() {
        let render = json!({"width": 400, "height": 400, "background": "#000000", "layers": [
            {"type": "text", "text": "HI", "x": 40, "y": 40, "size": 60, "color": "#ffffff"}]});
        let ok = run(&ResizeRequest {
            render: render.clone(),
            targets: None,
            png: false,
        })
        .unwrap();
        assert_eq!(ok["sizes"].as_array().unwrap().len(), 4);
        let bad = run(&ResizeRequest {
            render,
            targets: Some(vec![Target {
                name: "x".into(),
                width: 0,
                height: 5,
            }]),
            png: false,
        });
        assert!(bad.is_err());
    }
}
