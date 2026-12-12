//! `/v1/svg`: the same layer stack as `/v1/render`, exported as an editable SVG
//! (the "Inkscape" part of the workflow). Rects and text stay vectors; text is
//! outlined from the embedded Bebas Neue, so it looks the same everywhere. Image layers
//! are embedded as PNGs already fitted, filtered and graded.

use axum::{Json, extract::rejection::JsonRejection};
use serde::Serialize;
use std::fmt::Write as _;

use crate::{
    ApiError, Layer, RenderRequest, encode_png_base64, image_layer_pixels, map_json_rejection,
    text, validate_render_request,
};

#[derive(Debug, Serialize)]
pub(crate) struct SvgResponse {
    svg: String,
    width: u32,
    height: u32,
}

pub(crate) async fn handle(
    payload: Result<Json<RenderRequest>, JsonRejection>,
) -> Result<Json<SvgResponse>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    tokio::task::spawn_blocking(move || run(&req))
        .await
        .map_err(|e| {
            ApiError::new(
                axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                "RENDER_ERROR",
                format!("svg task failed: {e}"),
            )
        })?
        .map(Json)
}

pub(crate) fn run(req: &RenderRequest) -> Result<SvgResponse, ApiError> {
    validate_render_request(req)?;
    let (w, h) = (req.width, req.height);
    let mut out = String::new();
    let _ = write!(
        out,
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">"#
    );
    let _ = write!(
        out,
        r#"<rect width="{w}" height="{h}" fill="{}"/>"#,
        esc(&req.background)
    );
    for (i, layer) in req.layers.iter().enumerate() {
        match layer {
            Layer::Image { x, y, w, h, .. } => {
                let png = encode_png_base64(&image_layer_pixels(layer, i)?)?;
                let _ = write!(
                    out,
                    r#"<image id="layer{i}" x="{x}" y="{y}" width="{w}" height="{h}" preserveAspectRatio="none" href="data:image/png;base64,{png}"/>"#
                );
            }
            Layer::Shape {
                x,
                y,
                w,
                h,
                color,
                opacity,
                to_opacity,
                ..
            } => {
                let top = opacity.unwrap_or(1.0);
                let bottom = to_opacity.unwrap_or(top);
                let c = esc(color);
                if top == bottom {
                    let _ = write!(
                        out,
                        r#"<rect id="layer{i}" x="{x}" y="{y}" width="{w}" height="{h}" fill="{c}" fill-opacity="{top}"/>"#
                    );
                } else {
                    let _ = write!(
                        out,
                        r#"<linearGradient id="fade{i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{c}" stop-opacity="{top}"/><stop offset="1" stop-color="{c}" stop-opacity="{bottom}"/></linearGradient><rect id="layer{i}" x="{x}" y="{y}" width="{w}" height="{h}" fill="url(#fade{i})"/>"#
                    );
                }
            }
            Layer::Text {
                text: t,
                x,
                y,
                size,
                color,
                ..
            } => {
                let d = text::svg_path(t, *x, *y, *size as f32)?;
                let _ = write!(
                    out,
                    r#"<path id="layer{i}" aria-label="{}" fill="{}" d="{d}"/>"#,
                    esc(t),
                    esc(color)
                );
            }
        }
    }
    out.push_str("</svg>");
    Ok(SvgResponse {
        svg: out,
        width: w,
        height: h,
    })
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}
