//! `/v1/animate`: the motion stage. Renders the same layer stack as `/v1/render`
//! over N frames, moving/scaling/fading layers that carry an `animate` block, and
//! returns a looping GIF. The last frame equals the static render.

use std::io::Cursor;

use axum::{Json, extract::rejection::JsonRejection, http::StatusCode};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use image::codecs::gif::{GifEncoder, Repeat};
use image::{Delay, Frame};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{
    ApiError, Layer, MAX_DIMENSION, MAX_TEXT_SIZE, MIN_TEXT_SIZE, RenderRequest, compose,
    map_json_rejection, validate_render_request,
};

/// GIF quantisation is the slow part, so animations are capped well below the
/// still-render limit. 720 px is plenty for a preview or a social post.
const MAX_ANIMATE_DIMENSION: u32 = 720;
const MAX_FRAMES: u32 = 48;
const MAX_FPS: u32 = 30;

/// Per-layer motion. At the start of its window a layer is offset by (dx, dy),
/// scaled by `scale` around its centre (image layers with scale >= 1 zoom inside
/// their own box instead, a camera push-in) and (shapes only) has its opacity
/// multiplied by `opacity`; it eases out to its normal state by `end`.
#[derive(Debug, Clone, Deserialize)]
pub struct Animate {
    #[serde(default)]
    pub dx: i64,
    #[serde(default)]
    pub dy: i64,
    #[serde(default = "one")]
    pub scale: f32,
    #[serde(default)]
    pub opacity: Option<f32>,
    /// Window within the timeline, 0.0..=1.0.
    #[serde(default)]
    pub start: f32,
    #[serde(default = "one")]
    pub end: f32,
}

fn one() -> f32 {
    1.0
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct AnimateRequest {
    render: RenderRequest,
    #[serde(default = "default_frames")]
    frames: u32,
    #[serde(default = "default_fps")]
    fps: u32,
    /// Motion preset (see `TEMPLATES`) applied to every layer that has no `animate` of its own.
    #[serde(default)]
    template: Option<String>,
}

/// name -> (text dx, text dy, text scale, shape scale, image push-in scale).
/// Text layers stagger in order; shapes grow and fade in; images push in for the whole clip.
type Preset = (i64, i64, f32, f32, f32);
const TEMPLATES: &[(&str, Preset)] = &[
    ("slide-up", (0, 90, 1.0, 0.6, 1.25)),
    ("slide-left", (-420, 0, 1.0, 0.6, 1.25)),
    ("pop", (0, 0, 0.3, 0.1, 1.15)),
    ("zoom-in", (0, 30, 1.0, 0.9, 1.5)),
];

fn apply_template(req: &mut AnimateRequest) -> Result<(), ApiError> {
    let Some(name) = req.template.as_deref() else {
        return Ok(());
    };
    let Some(&(_, (dx, dy, text_scale, shape_scale, push))) =
        TEMPLATES.iter().find(|t| t.0 == name)
    else {
        let names: Vec<_> = TEMPLATES.iter().map(|t| t.0).collect();
        return Err(invalid(
            "template",
            format!("unknown template; use one of {names:?}"),
        ));
    };
    let mut k = 0.0_f32;
    for layer in &mut req.render.layers {
        let (slot, a) = match layer {
            Layer::Image { animate, .. } => (
                animate,
                Animate {
                    dx: 0,
                    dy: 0,
                    scale: push,
                    opacity: None,
                    start: 0.0,
                    end: 1.0,
                },
            ),
            Layer::Shape { animate, .. } => {
                let start = (0.05 + 0.1 * k).min(0.6);
                (
                    animate,
                    Animate {
                        dx: 0,
                        dy: 0,
                        scale: shape_scale,
                        opacity: Some(0.0),
                        start,
                        end: start + 0.35,
                    },
                )
            }
            Layer::Text { animate, .. } => {
                let start = (0.05 + 0.12 * k).min(0.6);
                k += 1.0;
                (
                    animate,
                    Animate {
                        dx,
                        dy,
                        scale: text_scale,
                        opacity: None,
                        start,
                        end: start + 0.4,
                    },
                )
            }
        };
        slot.get_or_insert(a);
    }
    Ok(())
}

fn default_frames() -> u32 {
    24
}

fn default_fps() -> u32 {
    12
}

#[derive(Debug, Serialize)]
pub(crate) struct AnimateResponse {
    image: String,
    width: u32,
    height: u32,
    frames: u32,
    fps: u32,
}

pub(crate) async fn handle(
    payload: Result<Json<AnimateRequest>, JsonRejection>,
) -> Result<Json<AnimateResponse>, ApiError> {
    let Json(mut req) = payload.map_err(map_json_rejection)?;
    apply_template(&mut req)?;
    validate(&req)?;
    // ~1 s of CPU for a full animation: keep it off the async workers.
    tokio::task::spawn_blocking(move || encode(&req))
        .await
        .map_err(|e| render_error(format!("animation task failed: {e}")))?
        .map(Json)
}

pub(crate) fn run(req: &AnimateRequest) -> Result<AnimateResponse, ApiError> {
    let mut req = req.clone();
    apply_template(&mut req)?;
    validate(&req)?;
    encode(&req)
}

fn invalid(field: &str, message: String) -> ApiError {
    ApiError::new(StatusCode::UNPROCESSABLE_ENTITY, "INVALID_INPUT", message)
        .with_details(json!({ "field": field }))
}

fn render_error(message: String) -> ApiError {
    ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "RENDER_ERROR", message)
}

fn validate(req: &AnimateRequest) -> Result<(), ApiError> {
    validate_render_request(&req.render)?;
    let r = &req.render;
    if r.width > MAX_ANIMATE_DIMENSION || r.height > MAX_ANIMATE_DIMENSION {
        return Err(invalid(
            "render.width/height",
            format!(
                "animation size must be at most {MAX_ANIMATE_DIMENSION}x{MAX_ANIMATE_DIMENSION}"
            ),
        ));
    }
    if !(2..=MAX_FRAMES).contains(&req.frames) {
        return Err(invalid(
            "frames",
            format!("frames must be between 2 and {MAX_FRAMES}"),
        ));
    }
    if !(1..=MAX_FPS).contains(&req.fps) {
        return Err(invalid(
            "fps",
            format!("fps must be between 1 and {MAX_FPS}"),
        ));
    }
    for (i, layer) in r.layers.iter().enumerate() {
        let (anim, is_shape) = match layer {
            Layer::Image { animate, .. } | Layer::Text { animate, .. } => (animate, false),
            Layer::Shape { animate, .. } => (animate, true),
        };
        let Some(a) = anim else { continue };
        let field = |name: &str| format!("render.layers[{i}].animate.{name}");
        let unit = 0.0..=1.0;
        if !unit.contains(&a.start) || !unit.contains(&a.end) || a.start > a.end {
            return Err(invalid(
                &field("start/end"),
                "start and end must satisfy 0 <= start <= end <= 1".into(),
            ));
        }
        if !(0.1..=4.0).contains(&a.scale) {
            return Err(invalid(
                &field("scale"),
                "scale must be between 0.1 and 4".into(),
            ));
        }
        let limit = MAX_DIMENSION as i64;
        if a.dx.abs() > limit || a.dy.abs() > limit {
            return Err(invalid(
                &field("dx/dy"),
                format!("dx and dy must be within ±{limit}"),
            ));
        }
        if let Some(o) = a.opacity {
            if !is_shape {
                return Err(invalid(
                    &field("opacity"),
                    "opacity animation is supported on shape layers only".into(),
                ));
            }
            if !unit.contains(&o) {
                return Err(invalid(
                    &field("opacity"),
                    "opacity must be between 0 and 1".into(),
                ));
            }
        }
    }
    Ok(())
}

fn encode(req: &AnimateRequest) -> Result<AnimateResponse, ApiError> {
    let mut gif = Vec::new();
    {
        // speed 10: the gif crate's default balance of quantisation quality and time.
        let mut encoder = GifEncoder::new_with_speed(Cursor::new(&mut gif), 10);
        encoder
            .set_repeat(Repeat::Infinite)
            .map_err(|e| render_error(format!("failed to start GIF: {e}")))?;
        let delay = Delay::from_numer_denom_ms(1000, req.fps);
        for i in 0..req.frames {
            let t = i as f32 / (req.frames - 1) as f32;
            let frame_req = RenderRequest {
                layers: req.render.layers.iter().map(|l| at_time(l, t)).collect(),
                ..req.render.clone()
            };
            // shortcut: image layers are base64-decoded again for every frame (~10 ms each);
            // cache decoded sources if animations get longer or larger.
            let canvas = compose(&frame_req)?;
            encoder
                .encode_frame(Frame::from_parts(canvas, 0, 0, delay))
                .map_err(|e| render_error(format!("failed to encode GIF frame: {e}")))?;
        }
    }
    Ok(AnimateResponse {
        image: STANDARD.encode(gif),
        width: req.render.width,
        height: req.render.height,
        frames: req.frames,
        fps: req.fps,
    })
}

fn ease_out_cubic(p: f32) -> f32 {
    1.0 - (1.0 - p).powi(3)
}

/// The layer as it looks at time `t` (0..=1). Layers without `animate` are unchanged.
fn at_time(layer: &Layer, t: f32) -> Layer {
    let mut layer = layer.clone();
    let anim = match &layer {
        Layer::Image { animate, .. }
        | Layer::Shape { animate, .. }
        | Layer::Text { animate, .. } => animate.clone(),
    };
    let Some(a) = anim else { return layer };
    let p = if a.end > a.start {
        ease_out_cubic(((t - a.start) / (a.end - a.start)).clamp(0.0, 1.0))
    } else if t >= a.start {
        1.0
    } else {
        0.0
    };
    let rest = 1.0 - p;
    let off_x = (a.dx as f32 * rest).round() as i64;
    let off_y = (a.dy as f32 * rest).round() as i64;
    let s = a.scale + (1.0 - a.scale) * p;
    let scaled = |v: u32| ((v as f32 * s).round() as u32).clamp(1, MAX_DIMENSION);
    match &mut layer {
        Layer::Image { x, y, zoom, .. } if a.scale >= 1.0 => {
            // Push-in: zoom inside the image's own box, so it never spills over other layers.
            *x += off_x;
            *y += off_y;
            let base = zoom.unwrap_or(1.0);
            *zoom = Some((base * s).min(4.0));
        }
        Layer::Image { x, y, w, h, .. } => {
            let (nw, nh) = (scaled(*w), scaled(*h));
            *x += off_x - (nw as i64 - *w as i64) / 2;
            *y += off_y - (nh as i64 - *h as i64) / 2;
            (*w, *h) = (nw, nh);
        }
        Layer::Shape {
            x,
            y,
            w,
            h,
            opacity,
            to_opacity,
            ..
        } => {
            let (nw, nh) = (scaled(*w), scaled(*h));
            *x += off_x - (nw as i64 - *w as i64) / 2;
            *y += off_y - (nh as i64 - *h as i64) / 2;
            (*w, *h) = (nw, nh);
            if let Some(o0) = a.opacity {
                let f = o0 + (1.0 - o0) * p;
                let top = opacity.unwrap_or(1.0);
                let bottom = to_opacity.unwrap_or(top);
                (*opacity, *to_opacity) = (Some(top * f), Some(bottom * f));
            }
        }
        Layer::Text { x, y, size, .. } => {
            *x += off_x;
            *y += off_y;
            *size = ((*size as f32 * s).round() as u32).clamp(MIN_TEXT_SIZE, MAX_TEXT_SIZE);
        }
    }
    layer
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(animate: Option<Animate>) -> Layer {
        Layer::Shape {
            shape: "rect".into(),
            x: 100,
            y: 50,
            w: 200,
            h: 10,
            color: "#ffffff".into(),
            opacity: None,
            to_opacity: None,
            gradient: None,
            texture: None,
            path: None,
            rotation: None,
            animate,
        }
    }

    fn anim(dx: i64, scale: f32, opacity: Option<f32>) -> Option<Animate> {
        Some(Animate {
            dx,
            dy: 0,
            scale,
            opacity,
            start: 0.0,
            end: 1.0,
        })
    }

    #[test]
    fn template_fills_only_layers_without_animate_and_rejects_unknown() {
        let json = |t: &str| {
            format!(
                r##"{{"template":"{t}","render":{{"width":100,"height":100,"background":"#000000","layers":[
            {{"type":"text","text":"a","x":0,"y":0,"size":20,"color":"#fff"}},
            {{"type":"text","text":"b","x":0,"y":0,"size":20,"color":"#fff","animate":{{"dx":5}}}}]}}}}"##
            )
        };
        let mut req: AnimateRequest = serde_json::from_str(&json("slide-left")).unwrap();
        apply_template(&mut req).unwrap();
        let dxs: Vec<_> = req
            .render
            .layers
            .iter()
            .map(|l| match l {
                Layer::Text {
                    animate: Some(a), ..
                } => a.dx,
                _ => unreachable!(),
            })
            .collect();
        assert_eq!(dxs, [-420, 5]);
        let mut bad: AnimateRequest = serde_json::from_str(&json("nope")).unwrap();
        assert!(apply_template(&mut bad).is_err());
    }

    #[test]
    fn end_state_equals_static_layer() {
        let Layer::Shape { x, w, opacity, .. } = at_time(&rect(anim(-500, 0.2, Some(0.0))), 1.0)
        else {
            unreachable!()
        };
        assert_eq!((x, w), (100, 200));
        assert_eq!(opacity, Some(1.0));
    }

    #[test]
    fn start_state_applies_offset_scale_and_fade_around_centre() {
        let Layer::Shape { x, w, opacity, .. } = at_time(&rect(anim(-500, 0.5, Some(0.0))), 0.0)
        else {
            unreachable!()
        };
        // width 200 -> 100, kept centred (+50), then shifted by -500
        assert_eq!((x, w), (100 + 50 - 500, 100));
        assert_eq!(opacity, Some(0.0));
    }

    #[test]
    fn window_holds_before_start_and_after_end() {
        let a = Some(Animate {
            dx: 100,
            dy: 0,
            scale: 1.0,
            opacity: None,
            start: 0.5,
            end: 0.75,
        });
        let x_at = |t| match at_time(&rect(a.clone()), t) {
            Layer::Shape { x, .. } => x,
            _ => unreachable!(),
        };
        assert_eq!(x_at(0.0), 200);
        assert_eq!(x_at(0.5), 200);
        assert_eq!(x_at(0.75), 100);
        assert_eq!(x_at(1.0), 100);
        assert!(x_at(0.6) < 200 && x_at(0.6) > 100);
    }
}
