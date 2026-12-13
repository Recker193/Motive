//! `/v1/kits/preview`: a brand board for a kit, drawn with the same layer renderer as posters.
//! Colour blocks are sized by role (main largest, tertiary smallest) and labelled with their hex;
//! beside them sit a mock poster built from the kit, the accent and sub-accent chips, the
//! background and ink, mood words and a type sample. Takes a saved kit id or an unsaved draft,
//! so the editor can show a live preview. Returns the PNG and the editable layer document.

use axum::{Json, extract::rejection::JsonRejection, http::StatusCode};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    ApiError, RenderRequest, compose, encode_png_base64, kits, map_json_rejection, parse_hex_color,
    text, validate_render_request,
    variants::{contrast, hex},
};

const W: f32 = 1200.0;
const H: f32 = 800.0;

#[derive(Debug, Deserialize)]
pub(crate) struct PreviewRequest {
    /// Id of a saved or built-in kit ...
    #[serde(default)]
    kit: Option<String>,
    /// ... or an unsaved draft (id and name optional).
    #[serde(default)]
    draft: Option<kits::Kit>,
}

type Rgb = [u8; 3];

fn rgb(c: &str) -> Rgb {
    parse_hex_color(c).unwrap_or([128, 128, 128])
}

fn luminance_rank(c: Rgb) -> f32 {
    contrast(c, [0, 0, 0])
}

/// Black or white, whichever reads better on `bg`.
fn on(bg: Rgb) -> Rgb {
    if contrast([255, 255, 255], bg) >= contrast([17, 17, 17], bg) {
        [255, 255, 255]
    } else {
        [17, 17, 17]
    }
}

fn rect(x: f32, y: f32, w: f32, h: f32, c: Rgb) -> Value {
    json!({"type": "shape", "shape": "rect", "x": x.round() as i64, "y": y.round() as i64,
           "w": w.round().max(1.0) as u32, "h": h.round().max(1.0) as u32, "color": hex(c)})
}

fn label(t: &str, x: f32, y: f32, size: f32, c: Rgb) -> Value {
    json!({"type": "text", "text": t, "x": x.round() as i64, "y": y.round() as i64,
           "size": size.round().max(8.0) as u32, "color": hex(c)})
}

/// Text sized to the largest `size <= max` whose width fits `maxw`.
fn fitted(t: &str, x: f32, y: f32, max: f32, maxw: f32, c: Rgb) -> Result<(Value, f32), ApiError> {
    let w = text::measure(t, max)?.width;
    let size = if w > maxw { max * maxw / w } else { max };
    Ok((label(t, x, y, size, c), size))
}

pub(crate) fn render(kit: &kits::Kit) -> Result<Value, ApiError> {
    let by_role = |role: &str| -> Vec<Rgb> {
        kit.palette
            .iter()
            .zip(&kit.roles)
            .filter(|(_, r)| *r == role)
            .map(|(c, _)| rgb(c))
            .collect()
    };
    let (mains, seconds, thirds) = (by_role("main"), by_role("secondary"), by_role("tertiary"));
    let all: Vec<Rgb> = kit.palette.iter().map(|c| rgb(c)).collect();
    let background = kit.background.as_deref().map(rgb).unwrap_or_else(|| {
        *all.iter()
            .max_by(|a, b| luminance_rank(**a).total_cmp(&luminance_rank(**b)))
            .unwrap()
    });
    let ink = kit
        .ink
        .as_deref()
        .map(rgb)
        .unwrap_or_else(|| on(background));
    let accent = kit.accent.as_deref().map(rgb).unwrap_or(mains[0]);
    let subaccent = kit.subaccent.as_deref().map(rgb).unwrap_or(seconds[0]);

    let mut layers: Vec<Value> = Vec::new();
    // Header: name and mood.
    let (title, _) = fitted(&kit.name.to_uppercase(), 60.0, 40.0, 76.0, 640.0, ink)?;
    layers.push(title);
    let mood = if kit.mood.is_empty() {
        "BRAND KIT".to_string()
    } else {
        kit.mood.join(" / ").to_uppercase()
    };
    layers.push(label(&mood, 62.0, 128.0, 24.0, mix(ink, background, 0.35)));

    // Colour blocks: one row per role present, heights by weight.
    let (ax, ay, aw, ah, gap) = (60.0, 180.0, 640.0, 560.0, 14.0);
    let rows: Vec<(&str, &Vec<Rgb>, f32)> = [
        ("main", &mains, 5.0),
        ("secondary", &seconds, 3.0),
        ("tertiary", &thirds, 1.4),
    ]
    .into_iter()
    .filter(|(_, v, _)| !v.is_empty())
    .collect();
    let total_w: f32 = rows.iter().map(|r| r.2).sum();
    let free = ah - gap * (rows.len() as f32 - 1.0);
    let mut y = ay;
    for (role, colours, weight) in &rows {
        let h = free * weight / total_w;
        let bw = (aw - gap * (colours.len() as f32 - 1.0)) / colours.len() as f32;
        for (i, c) in colours.iter().enumerate() {
            let x = ax + i as f32 * (bw + gap);
            let ink_here = on(*c);
            if contrast(*c, background) < 1.4 {
                // A block that matches the page would vanish: give it a hairline edge.
                layers.push(rect(
                    x - 2.0,
                    y - 2.0,
                    bw + 4.0,
                    h + 4.0,
                    mix(ink, background, 0.5),
                ));
            }
            layers.push(rect(x, y, bw, h, *c));
            layers.push(label(
                &role.to_uppercase(),
                x + 14.0,
                y + 12.0,
                16.0,
                ink_here,
            ));
            layers.push(label(&hex(*c), x + 14.0, y + h - 36.0, 24.0, ink_here));
        }
        y += h + gap;
    }

    // Mock poster built from the kit.
    let (px, py, pw, ph) = (760.0, 40.0, 380.0, 470.0);
    let poster_bg = mains[0];
    let poster_ink = on(poster_bg);
    layers.push(rect(px, py, pw, ph, poster_bg));
    // Everything stays inside the poster: a circle top right, a band under the title.
    layers.push(json!({"type": "shape", "shape": "ellipse", "x": (px + pw - 250.0) as i64, "y": (py + 28.0) as i64,
                       "w": 220, "h": 220, "color": hex(accent)}));
    layers.push(rect(px, py + ph - 118.0, pw, 54.0, subaccent));
    let (t, size) = fitted(
        "YOUR TITLE",
        px + 28.0,
        py + 262.0,
        96.0,
        pw - 56.0,
        poster_ink,
    )?;
    layers.push(t);
    layers.push(label(
        "A SUBTITLE GOES HERE",
        px + 30.0,
        py + 262.0 + size + 4.0,
        22.0,
        poster_ink,
    ));
    layers.push(rect(px + 30.0, py + ph - 38.0, 90.0, 6.0, accent));

    // Accent and sub-accent chips, background and ink, type sample.
    let (cy, cw, ch) = (540.0, 180.0, 96.0);
    for (i, (name, c)) in [("ACCENT", accent), ("SUB-ACCENT", subaccent)]
        .into_iter()
        .enumerate()
    {
        let x = px + i as f32 * (cw + 20.0);
        layers.push(rect(x, cy, cw, ch, c));
        layers.push(label(name, x + 12.0, cy + 10.0, 16.0, on(c)));
        layers.push(label(&hex(c), x + 12.0, cy + ch - 32.0, 22.0, on(c)));
    }
    layers.push(label(
        &format!("BACKGROUND {}   INK {}", hex(background), hex(ink)),
        px,
        cy + ch + 14.0,
        18.0,
        mix(ink, background, 0.35),
    ));
    layers.push(label("AA BB CC 123", px, cy + ch + 46.0, 62.0, ink));

    let doc = json!({"width": W as u32, "height": H as u32, "background": hex(background), "layers": layers});
    let req: RenderRequest = serde_json::from_value(doc.clone()).map_err(|e| {
        ApiError::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "RENDER_ERROR",
            format!("preview document invalid: {e}"),
        )
    })?;
    validate_render_request(&req)?;
    let image = encode_png_base64(&compose(&req)?)?;
    Ok(
        json!({"image": image, "width": W as u32, "height": H as u32, "document": doc,
              "kit": {"id": kit.id, "name": kit.name}}),
    )
}

/// `t` of the way from `a` to `b`.
fn mix(a: Rgb, b: Rgb, t: f32) -> Rgb {
    [0, 1, 2].map(|i| (a[i] as f32 + (b[i] as f32 - a[i] as f32) * t).round() as u8)
}

pub(crate) fn run(req: &PreviewRequest) -> Result<Value, ApiError> {
    let kit = match (&req.kit, &req.draft) {
        (Some(id), _) => {
            let mut k = kits::get(id)?;
            // Kits saved before roles existed still preview: derive roles instead of failing.
            if kits::normalise(&mut k).is_err() {
                k.roles.clear();
                kits::normalise(&mut k)?;
            }
            k
        }
        (None, Some(d)) => {
            let mut k = d.clone();
            if k.name.trim().is_empty() {
                k.name = "Untitled kit".into();
            }
            kits::normalise(&mut k)?;
            k
        }
        (None, None) => {
            return Err(ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "INVALID_INPUT",
                "give kit (an id) or draft (an unsaved kit)",
            ));
        }
    };
    render(&kit)
}

pub(crate) async fn handle(
    p: Result<Json<PreviewRequest>, JsonRejection>,
) -> Result<Json<Value>, ApiError> {
    let Json(req) = p.map_err(map_json_rejection)?;
    tokio::task::spawn_blocking(move || run(&req))
        .await
        .map_err(|e| {
            ApiError::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "RENDER_ERROR",
                format!("preview task failed: {e}"),
            )
        })?
        .map(Json)
}

#[derive(Debug, Deserialize)]
pub(crate) struct ApplyRequest {
    kit: String,
    /// A render document (`width`, `height`, `background`, `layers`).
    render: Value,
}

/// Recolour a document from a kit: page, text and shapes. Images, gradients and every other
/// property are left alone. Shapes take the main then secondary colours in turn.
pub(crate) fn apply_json(req: &ApplyRequest) -> Result<Value, ApiError> {
    let mut kit = kits::get(&req.kit)?;
    if kits::normalise(&mut kit).is_err() {
        kit.roles.clear();
        kits::normalise(&mut kit)?;
    }
    let fills: Vec<&String> = kit
        .palette
        .iter()
        .zip(&kit.roles)
        .filter(|(_, r)| *r != "tertiary")
        .map(|(c, _)| c)
        .collect();
    let ink = kit
        .ink
        .clone()
        .unwrap_or_else(|| kit.palette[kit.palette.len() - 1].clone());
    let mut doc = req.render.clone();
    if !doc["layers"].is_array() {
        return Err(ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            "render needs a layers array",
        ));
    }
    doc["background"] = json!(
        kit.background
            .clone()
            .unwrap_or_else(|| kit.palette[0].clone())
    );
    let mut n = 0;
    for l in doc["layers"].as_array_mut().into_iter().flatten() {
        match l["type"].as_str() {
            Some("text") => l["color"] = json!(ink),
            Some("shape") if l.get("gradient").is_none_or(Value::is_null) => {
                l["color"] = json!(fills[n % fills.len()]);
                n += 1;
            }
            _ => {}
        }
    }
    let parsed: RenderRequest = serde_json::from_value(doc.clone()).map_err(|e| {
        ApiError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "INVALID_INPUT",
            format!("render is not a valid document: {e}"),
        )
    })?;
    validate_render_request(&parsed)?;
    Ok(json!({"render": doc, "kit": {"id": kit.id, "name": kit.name}}))
}

pub(crate) async fn handle_apply(
    p: Result<Json<ApplyRequest>, JsonRejection>,
) -> Result<Json<Value>, ApiError> {
    let Json(req) = p.map_err(map_json_rejection)?;
    apply_json(&req).map(Json)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draft(v: Value) -> PreviewRequest {
        PreviewRequest {
            kit: None,
            draft: Some(serde_json::from_value(v).unwrap()),
        }
    }

    #[test]
    fn every_template_renders_and_main_blocks_are_the_biggest() {
        for id in ["night-market", "swiss-minimal", "neon-club", "mono-noir"] {
            let out = run(&PreviewRequest {
                kit: Some(id.into()),
                draft: None,
            })
            .unwrap();
            assert_eq!(out["width"], 1200);
            assert!(out["image"].as_str().unwrap().len() > 2000, "{id}");
            // first colour block (a main) is taller than the first tertiary block
            let layers = out["document"]["layers"].as_array().unwrap();
            let blocks: Vec<&Value> = layers
                .iter()
                .filter(|l| {
                    l["type"] == "shape"
                        && l["x"].as_i64() < Some(700)
                        && l["h"].as_u64() > Some(40)
                })
                .collect();
            assert!(
                blocks[0]["h"].as_u64() > blocks.last().unwrap()["h"].as_u64(),
                "{id}"
            );
        }
    }

    #[test]
    fn apply_recolours_page_text_and_plain_shapes_only() {
        let doc = json!({"width": 200, "height": 100, "background": "#ffffff", "layers": [
            {"type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 50, "h": 50, "color": "#123456"},
            {"type": "shape", "shape": "rect", "x": 0, "y": 0, "w": 50, "h": 50, "color": "#123456",
             "gradient": {"from": "#000000", "to": "#ffffff", "angle": 0}},
            {"type": "text", "text": "Hi", "x": 5, "y": 5, "size": 20, "color": "#000000"}]});
        let out = apply_json(&ApplyRequest {
            kit: "neon-club".into(),
            render: doc.clone(),
        })
        .unwrap();
        let r = &out["render"];
        assert_eq!(r["background"], "#0B0D1A");
        assert_eq!(
            r["layers"][0]["color"], "#FF3CAC",
            "first shape takes the first main colour"
        );
        assert_eq!(
            r["layers"][1]["color"], "#123456",
            "gradient shape untouched"
        );
        assert_eq!(r["layers"][2]["color"], "#F5F5F5");
        assert_eq!(doc["background"], "#ffffff", "input is not modified");
        assert!(
            apply_json(&ApplyRequest {
                kit: "nope".into(),
                render: doc
            })
            .is_err()
        );
        assert!(
            apply_json(&ApplyRequest {
                kit: "neon-club".into(),
                render: json!({"width": 1})
            })
            .is_err()
        );
    }

    #[test]
    fn draft_previews_and_bad_drafts_are_rejected() {
        let ok = run(&draft(
            json!({"name": "", "palette": ["#112233", "#445566", "#778899"]}),
        ))
        .unwrap();
        assert_eq!(ok["kit"]["name"], "Untitled kit");
        let txt = ok["document"]["layers"].to_string();
        assert!(
            txt.contains("#112233") && txt.contains("SUB-ACCENT"),
            "{txt}"
        );
        assert!(
            run(&draft(
                json!({"name": "x", "palette": ["#112233", "#445566"]})
            ))
            .is_err()
        );
        assert!(
            run(&draft(
                json!({"name": "x", "palette": ["#112233", "#445566", "#778899"], "accent": "nope"})
            ))
            .is_err()
        );
        assert!(
            run(&PreviewRequest {
                kit: None,
                draft: None
            })
            .is_err()
        );
    }
}
