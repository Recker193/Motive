//! `/v1/svg`: the same layer stack as `/v1/render`, exported as an editable SVG
//! (the "Inkscape" part of the workflow). Rects and text stay vectors; text is
//! outlined from the embedded Bebas Neue, so it looks the same everywhere. Image layers
//! are embedded as PNGs already fitted, filtered and graded.

use axum::{Json, extract::rejection::JsonRejection};
use serde::Serialize;
use std::fmt::Write as _;

use crate::{
    ApiError, Layer, RenderRequest, encode_png_base64, image_layer_pixels, layer_box,
    map_json_rejection, paint, text, validate_render_request,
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
        let degrees = crate::layer_rotation(layer);
        let tf = if degrees.rem_euclid(360.0) != 0.0 {
            let (bx, by, bw, bh) = layer_box(layer)?;
            let (cx, cy) = (bx as f32 + bw as f32 / 2.0, by as f32 + bh as f32 / 2.0);
            format!(r#" transform="rotate({degrees} {cx} {cy})""#)
        } else {
            String::new()
        };
        match layer {
            Layer::Image { x, y, w, h, .. } => {
                let png = encode_png_base64(&image_layer_pixels(layer, i)?)?;
                let _ = write!(
                    out,
                    r#"<image id="layer{i}"{tf} x="{x}" y="{y}" width="{w}" height="{h}" preserveAspectRatio="none" href="data:image/png;base64,{png}"/>"#
                );
            }
            Layer::Shape {
                shape,
                x,
                y,
                w,
                h,
                color,
                opacity,
                to_opacity,
                gradient,
                texture,
                path,
                ..
            } => {
                let top = opacity.unwrap_or(1.0);
                let bottom = to_opacity.unwrap_or(top);
                let c = esc(color);
                let geometry = if let (true, Some(contours)) = (shape == "polygon", path) {
                    let d = crate::poly::svg_path(*x, *y, *w, *h, contours);
                    format!(r#"<path id="layer{i}"{tf} d="{d}" fill-rule="evenodd""#)
                } else if shape == "ellipse" {
                    let (rx, ry) = (*w as f32 / 2.0, *h as f32 / 2.0);
                    let (cx, cy) = (*x as f32 + rx, *y as f32 + ry);
                    format!(r#"<ellipse id="layer{i}"{tf} cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}""#)
                } else {
                    format!(r#"<rect id="layer{i}"{tf} x="{x}" y="{y}" width="{w}" height="{h}""#)
                };
                if gradient.is_some() || texture.is_some() {
                    out.push_str(&paint::svg_paint(
                        i,
                        &geometry,
                        (*x, *y, *w, *h),
                        &c,
                        gradient.as_ref(),
                        texture.as_ref(),
                        top,
                        bottom,
                    ));
                } else if top == bottom {
                    let _ = write!(out, r#"{geometry} fill="{c}" fill-opacity="{top}"/>"#);
                } else {
                    let _ = write!(
                        out,
                        r#"<linearGradient id="fade{i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{c}" stop-opacity="{top}"/><stop offset="1" stop-color="{c}" stop-opacity="{bottom}"/></linearGradient>{geometry} fill="url(#fade{i})"/>"#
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
                    r#"<path id="layer{i}"{tf} aria-label="{}" fill="{}" d="{d}"/>"#,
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
