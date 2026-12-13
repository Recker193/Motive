//! `/v1/variants`: seeded poster variants. One brief (title, optional subtitle and
//! details, palette, optional hero image) plus a `seed` gives up to 12 different,
//! deterministic compositions: six layout archetypes (shuffled by the seed), colour
//! roles picked from the palette with readable contrast, fitted type, a per-variant
//! colour grade on the hero image. Every variant is returned as an editable layer
//! document (the same JSON `/v1/render` takes) and, unless `render` is false, as PNG.
//! Same request, same seed: byte-identical output.

use axum::{Json, extract::rejection::JsonRejection, http::StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::{
    ApiError, RenderRequest, compose, encode_png_base64, map_json_rejection, parse_hex_color, text,
    validate_render_request,
};

const MAX_COUNT: usize = 12;
const DEFAULT_PALETTE: [&str; 5] = ["#2B1A12", "#E07A1F", "#7A1F2B", "#F3E6D3", "#6B4226"];
/// Stands in for the hero image inside returned documents (the client has the image).
const HERO: &str = "@hero";
pub(crate) const LAYOUTS: [&str; 6] = [
    "stack-left",
    "centered",
    "top-banner",
    "diagonal",
    "badge",
    "split",
];

type Rgb = [u8; 3];

fn d_w() -> u32 {
    1080
}
fn d_h() -> u32 {
    1350
}
fn d_count() -> usize {
    6
}
fn d_true() -> bool {
    true
}

#[derive(Debug, Deserialize)]
pub(crate) struct VariantsRequest {
    title: String,
    #[serde(default)]
    subtitle: Option<String>,
    #[serde(default)]
    details: Option<String>,
    #[serde(default = "d_w")]
    width: u32,
    #[serde(default = "d_h")]
    height: u32,
    /// 2..=6 colours `#rrggbb`; default is the Motive palette.
    #[serde(default)]
    palette: Option<Vec<String>>,
    /// Id of a saved brand kit (`/v1/kits`); used when `palette` is not given.
    #[serde(default)]
    kit: Option<String>,
    /// Optional hero photo (base64 PNG/JPEG/WebP).
    #[serde(default)]
    image: Option<String>,
    #[serde(default)]
    seed: u64,
    #[serde(default = "d_count")]
    count: usize,
    #[serde(default = "d_true")]
    render: bool,
}

#[derive(Debug, Serialize)]
pub(crate) struct Colors {
    background: String,
    accent: String,
    ink: String,
}

#[derive(Debug, Serialize)]
pub(crate) struct Variant {
    index: usize,
    seed: u64,
    layout: &'static str,
    colors: Colors,
    /// A render request; the hero image appears as `"@hero"`.
    document: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    image: Option<String>,
}

#[derive(Debug, Serialize)]
pub(crate) struct VariantsResponse {
    seed: u64,
    hero_placeholder: &'static str,
    variants: Vec<Variant>,
}

pub(crate) async fn handle(
    payload: Result<Json<VariantsRequest>, JsonRejection>,
) -> Result<Json<VariantsResponse>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    tokio::task::spawn_blocking(move || run(&req))
        .await
        .map_err(|e| {
            ApiError::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "RENDER_ERROR",
                format!("variants task failed: {e}"),
            )
        })?
        .map(Json)
}

// ---- deterministic randomness -------------------------------------------------

/// splitmix64: tiny, fast, good enough for layout choices, and stable forever.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    fn unit(&mut self) -> f32 {
        (self.next() >> 40) as f32 / (1u64 << 24) as f32
    }
    fn range(&mut self, lo: f32, hi: f32) -> f32 {
        lo + (hi - lo) * self.unit()
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
    fn chance(&mut self, p: f32) -> bool {
        self.unit() < p
    }
}

// ---- colour ---------------------------------------------------------------------

fn luminance(c: Rgb) -> f32 {
    let lin = |v: u8| {
        let v = v as f32 / 255.0;
        if v <= 0.04045 {
            v / 12.92
        } else {
            ((v + 0.055) / 1.055).powf(2.4)
        }
    };
    0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
}

/// WCAG contrast ratio, 1.0..=21.0.
pub(crate) fn contrast(a: Rgb, b: Rgb) -> f32 {
    let (la, lb) = (luminance(a), luminance(b));
    (la.max(lb) + 0.05) / (la.min(lb) + 0.05)
}

pub(crate) fn hex(c: Rgb) -> String {
    format!("#{:02X}{:02X}{:02X}", c[0], c[1], c[2])
}

/// The best-reading colour on `bg`: a candidate with contrast >= 4.5, else cream or near-black.
fn best_ink(bg: Rgb, candidates: &[Rgb]) -> Rgb {
    let fallback = [[0xF3, 0xE6, 0xD3], [0x11, 0x11, 0x11]];
    let mut best = fallback[0];
    let mut best_ratio = 0.0;
    for &c in candidates {
        let r = contrast(c, bg);
        if r >= 4.5 && r > best_ratio {
            (best, best_ratio) = (c, r);
        }
    }
    if best_ratio == 0.0 {
        best = if contrast(fallback[0], bg) >= contrast(fallback[1], bg) {
            fallback[0]
        } else {
            fallback[1]
        };
    }
    best
}

#[derive(Clone, Copy)]
struct Roles {
    bg: Rgb,
    accent: Rgb,
    ink: Rgb,
    /// Text colour for type that sits on the accent colour.
    on_accent: Rgb,
}

fn pick_roles(rng: &mut Rng, palette: &[Rgb]) -> Roles {
    let bg = palette[rng.below(palette.len())];
    let ink = best_ink(bg, palette);
    let mut accents: Vec<Rgb> = palette
        .iter()
        .copied()
        .filter(|&c| c != bg && contrast(c, bg) >= 1.6)
        .collect();
    if accents.iter().any(|&c| c != ink) {
        accents.retain(|&c| c != ink);
    }
    let accent = if accents.is_empty() {
        ink
    } else {
        accents[rng.below(accents.len())]
    };
    let on_accent = best_ink(accent, &[bg, ink, [255, 255, 255], [0x11, 0x11, 0x11]]);
    Roles {
        bg,
        accent,
        ink,
        on_accent,
    }
}

/// A kit that names its own page, text and highlight colours fixes the roles: every variant uses
/// that background and ink, and varies only between the accent and the sub-accent.
struct KitColours {
    bg: Rgb,
    ink: Rgb,
    accents: Vec<Rgb>,
}

fn kit_colours(kit: &crate::kits::Kit) -> Option<KitColours> {
    let bg = parse_hex_color(kit.background.as_deref()?)?;
    let ink = parse_hex_color(kit.ink.as_deref()?)?;
    let accents: Vec<Rgb> = [&kit.accent, &kit.subaccent]
        .into_iter()
        .flatten()
        .filter_map(|c| parse_hex_color(c))
        .filter(|&c| contrast(c, bg) >= 1.6)
        .collect();
    // shortcut: a kit whose ink fails 4.5:1 on its own background falls back to random roles
    // instead of being repaired; the kit editor's preview shows such a kit as unreadable.
    (!accents.is_empty() && contrast(ink, bg) >= 4.5).then_some(KitColours { bg, ink, accents })
}

fn roles_for(rng: &mut Rng, palette: &[Rgb], fixed: Option<&KitColours>) -> Roles {
    let Some(k) = fixed else {
        return pick_roles(rng, palette);
    };
    let accent = k.accents[rng.below(k.accents.len())];
    let on_accent = best_ink(accent, &[k.bg, k.ink, [255, 255, 255], [0x11, 0x11, 0x11]]);
    Roles {
        bg: k.bg,
        accent,
        ink: k.ink,
        on_accent,
    }
}

// ---- text fitting ---------------------------------------------------------------

fn width(t: &str, size: f32) -> Result<f32, ApiError> {
    Ok(text::measure(t, size)?.width)
}

/// Largest size <= `start` at which one line fits `maxw`.
fn fit_line(t: &str, start: f32, maxw: f32) -> Result<(f32, f32), ApiError> {
    let mut size = start;
    loop {
        let w = width(t, size)?;
        if w <= maxw || size <= 16.0 {
            return Ok((size, w));
        }
        size = (size * 0.93).max(16.0);
    }
}

fn wrap(t: &str, size: f32, maxw: f32) -> Result<Vec<(String, f32)>, ApiError> {
    let mut lines: Vec<String> = Vec::new();
    for word in t.split_whitespace() {
        match lines.last_mut() {
            Some(last) if width(&format!("{last} {word}"), size)? <= maxw => {
                last.push(' ');
                last.push_str(word);
            }
            _ => lines.push(word.to_string()),
        }
    }
    lines
        .into_iter()
        .map(|l| width(&l, size).map(|w| (l, w)))
        .collect()
}

const PITCH: f32 = 0.8;

fn block_height(lines: usize, size: f32) -> f32 {
    PITCH * size * (lines.saturating_sub(1)) as f32 + size
}

/// Wrap `t` into at most `max_lines` lines inside `maxw` x `maxh`, as large as possible
/// up to `start`.
fn fit_block(
    t: &str,
    start: f32,
    maxw: f32,
    maxh: f32,
    max_lines: usize,
) -> Result<(Vec<(String, f32)>, f32), ApiError> {
    let mut size = start;
    loop {
        let lines = wrap(t, size, maxw)?;
        let fits = lines.len() <= max_lines
            && lines.iter().all(|(_, w)| *w <= maxw)
            && block_height(lines.len(), size) <= maxh;
        if fits || size <= 24.0 {
            return Ok((lines, size));
        }
        size = (size * 0.93).max(24.0);
    }
}

#[derive(Clone, Copy)]
enum Align {
    Left,
    Center,
    Right,
}

// ---- layer building ---------------------------------------------------------------

struct Ctx {
    w: f32,
    h: f32,
    m: f32,
    roles: Roles,
    rng: Rng,
    title: String,
    subtitle: Option<String>,
    details: Option<String>,
    hero: bool,
    /// Kit style: per-parameter `[lo, hi]` ranges that replace the default hero grade ranges.
    grade: std::collections::BTreeMap<String, [f32; 2]>,
    layers: Vec<Value>,
}

fn shape_layer(
    kind: &str,
    (x, y, w, h): (f32, f32, f32, f32),
    color: Rgb,
    opacity: Option<(f32, f32)>,
    rotation: Option<f32>,
) -> Value {
    let mut layer = Map::new();
    layer.insert("type".into(), json!("shape"));
    layer.insert("shape".into(), json!(kind));
    layer.insert("x".into(), json!(x.round() as i64));
    layer.insert("y".into(), json!(y.round() as i64));
    layer.insert("w".into(), json!(w.round().max(1.0) as u32));
    layer.insert("h".into(), json!(h.round().max(1.0) as u32));
    layer.insert("color".into(), json!(hex(color)));
    if let Some((top, bottom)) = opacity {
        layer.insert("opacity".into(), json!(top));
        layer.insert("to_opacity".into(), json!(bottom));
    }
    if let Some(r) = rotation {
        layer.insert("rotation".into(), json!((r * 10.0).round() / 10.0));
    }
    Value::Object(layer)
}

impl Ctx {
    fn shape(
        &mut self,
        kind: &str,
        b: (f32, f32, f32, f32),
        color: Rgb,
        opacity: Option<(f32, f32)>,
        rotation: Option<f32>,
    ) {
        let layer = shape_layer(kind, b, color, opacity, rotation);
        self.layers.push(layer);
    }

    /// Like `shape`, but placed at layer index `at`: decoration is positioned after the
    /// type is laid out (so it can stay clear of it) yet drawn underneath it.
    fn shape_at(
        &mut self,
        at: usize,
        kind: &str,
        b: (f32, f32, f32, f32),
        color: Rgb,
        opacity: Option<(f32, f32)>,
        rotation: Option<f32>,
    ) {
        let layer = shape_layer(kind, b, color, opacity, rotation);
        self.layers.insert(at.min(self.layers.len()), layer);
    }

    fn rect(&mut self, b: (f32, f32, f32, f32), color: Rgb) {
        self.shape("rect", b, color, None, None);
    }

    fn text(&mut self, t: &str, x: f32, y: f32, size: f32, color: Rgb, rotation: Option<f32>) {
        let mut layer = json!({
            "type": "text", "text": t,
            "x": x.round() as i64, "y": y.round() as i64,
            "size": size.round().max(8.0) as u32, "color": hex(color),
        });
        if let Some(r) = rotation {
            layer["rotation"] = json!((r * 10.0).round() / 10.0);
        }
        self.layers.push(layer);
    }

    /// Hero photo (cover crop) with a grade that varies per variant.
    fn hero(&mut self, (x, y, w, h): (f32, f32, f32, f32)) {
        let mut pick = |key: &str, lo: f32, hi: f32| {
            let [a, b] = self.grade.get(key).copied().unwrap_or([lo, hi]);
            round2(self.rng.range(a, b))
        };
        let grade = json!({
            "exposure": pick("exposure", -0.3, 0.1),
            "contrast": pick("contrast", 1.0, 1.3),
            "saturation": pick("saturation", 0.8, 1.3),
            "temperature": pick("temperature", -0.25, 0.25),
            "vignette": pick("vignette", 0.15, 0.5),
        });
        self.layers.push(json!({
            "type": "image", "image": HERO,
            "x": x.round() as i64, "y": y.round() as i64,
            "w": w.round().max(1.0) as u32, "h": h.round().max(1.0) as u32,
            "fit": "cover", "grade": grade,
        }));
    }

    /// Lines of type, left/centre/right aligned inside [x0, x1]; returns the height used.
    #[allow(clippy::too_many_arguments)]
    fn block(
        &mut self,
        lines: &[(String, f32)],
        size: f32,
        (x0, x1): (f32, f32),
        y: f32,
        align: Align,
        color: Rgb,
        rotation: Option<f32>,
    ) -> f32 {
        for (i, (line, w)) in lines.iter().enumerate() {
            let x = match align {
                Align::Left => x0,
                Align::Center => x0 + ((x1 - x0) - w) / 2.0,
                Align::Right => x1 - w,
            };
            self.text(line, x, y + i as f32 * PITCH * size, size, color, rotation);
        }
        block_height(lines.len(), size)
    }

    /// Subtitle and details, stacked upward from `bottom`; returns the new top edge.
    fn footer(
        &mut self,
        (x0, x1): (f32, f32),
        bottom: f32,
        align: Align,
        color: Rgb,
    ) -> Result<f32, ApiError> {
        let mut top = bottom;
        if let Some(d) = self.details.clone() {
            let (size, _) = fit_line(&d, self.w * 0.034, x1 - x0)?;
            let lines = wrap(&d, size, x1 - x0)?;
            top -= block_height(lines.len(), size);
            self.block(&lines, size, (x0, x1), top, align, color, None);
            top -= self.m * 0.35;
        }
        if let Some(s) = self.subtitle.clone() {
            let (size, _) = fit_line(&s, self.w * 0.055, x1 - x0)?;
            let lines = wrap(&s, size, x1 - x0)?;
            top -= block_height(lines.len(), size);
            self.block(&lines, size, (x0, x1), top, align, color, None);
            top -= self.m * 0.5;
        }
        Ok(top)
    }
}

fn round2(v: f32) -> f32 {
    (v * 100.0).round() / 100.0
}

fn build(ctx: &mut Ctx, layout: usize) -> Result<(), ApiError> {
    let (w, h, m) = (ctx.w, ctx.h, ctx.m);
    let Roles {
        bg,
        accent,
        ink,
        on_accent,
    } = ctx.roles;
    let title = ctx.title.clone();
    match LAYOUTS[layout] {
        "stack-left" => {
            if ctx.hero {
                ctx.hero((0.0, 0.0, w, h));
                ctx.shape(
                    "rect",
                    (0.0, h * 0.3, w, h * 0.7),
                    bg,
                    Some((0.0, 0.94)),
                    None,
                );
            }
            let at = ctx.layers.len();
            let tilt = ctx.rng.chance(0.3).then(|| ctx.rng.range(-3.0, 3.0));
            let start = w * ctx.rng.range(0.19, 0.26);
            let (lines, size) = fit_block(&title, start, w - 2.0 * m, h * 0.42, 3)?;
            let top = ctx.footer((m, w - m), h - m, Align::Left, ink)?;
            let title_h = block_height(lines.len(), size);
            let y = top - title_h;
            ctx.block(&lines, size, (m, w - m), y, Align::Left, ink, tilt);
            ctx.rect((m, y - m * 0.6, w * 0.2, (h * 0.012).max(8.0)), accent);
            if !ctx.hero {
                // A big circle bleeding off the top, never reaching the type.
                let room = y - m * 1.2;
                let d = (w * ctx.rng.range(0.7, 0.95)).min(room / 0.75);
                if d > w * 0.25 {
                    let x = w * ctx.rng.range(0.3, 0.55);
                    ctx.shape_at(at, "ellipse", (x, -d * 0.25, d, d), accent, None, None);
                }
            }
        }
        "centered" => {
            if ctx.hero {
                ctx.hero((0.0, 0.0, w, h));
                ctx.shape("rect", (0.0, 0.0, w, h), bg, Some((0.62, 0.62)), None);
            }
            let at = ctx.layers.len();
            // Footer first: the circle must stay above it.
            let footer_top = ctx.footer((m, w - m), h - m, Align::Center, ink)?;
            let limit = footer_top - m * 0.4;
            let d = (w * ctx.rng.range(0.66, 0.82)).min(limit - m * 0.5);
            let cx = w / 2.0;
            let cy = (h * ctx.rng.range(0.38, 0.46)).clamp(m * 0.5 + d / 2.0, limit - d / 2.0);
            ctx.shape_at(
                at,
                "ellipse",
                (cx - d / 2.0, cy - d / 2.0, d, d),
                accent,
                None,
                None,
            );
            let (lines, size) = fit_block(&title, w * 0.22, d * 0.74, d * 0.52, 3)?;
            let bh = block_height(lines.len(), size);
            ctx.block(
                &lines,
                size,
                (cx - d * 0.37, cx + d * 0.37),
                cy - bh / 2.0,
                Align::Center,
                on_accent,
                None,
            );
        }
        "top-banner" => {
            let band = h * ctx.rng.range(0.26, 0.34);
            ctx.rect((0.0, 0.0, w, band), accent);
            let (lines, size) = fit_block(&title, w * 0.2, w - 2.0 * m, band - 1.6 * m, 2)?;
            let bh = block_height(lines.len(), size);
            ctx.block(
                &lines,
                size,
                (m, w - m),
                (band - bh) / 2.0,
                Align::Left,
                on_accent,
                None,
            );
            let photo_h = h * 0.4;
            if ctx.hero {
                ctx.hero((m, band + m, w - 2.0 * m, photo_h));
            }
            let at = ctx.layers.len();
            let top = ctx.footer((m, w - m), h - m, Align::Left, ink)?;
            ctx.rect((m, top - m * 0.3, w - 2.0 * m, 4.0), accent);
            if !ctx.hero {
                // A tilted ellipse that fits between the banner and the footer rule.
                let (y0, y1) = (band + m * 0.6, top - m * 0.8);
                let (mut ew, mut eh) = (w * ctx.rng.range(0.4, 0.6), w * ctx.rng.range(0.3, 0.5));
                let rot = ctx.rng.range(-18.0, 18.0);
                let left = ctx.rng.chance(0.5);
                let (sin, cos) = rot.to_radians().sin_cos();
                let half_h =
                    |ew: f32, eh: f32| ((ew / 2.0 * sin).powi(2) + (eh / 2.0 * cos).powi(2)).sqrt();
                while half_h(ew, eh) * 2.0 > y1 - y0 && eh > 40.0 {
                    (ew, eh) = (ew * 0.92, eh * 0.92);
                }
                if half_h(ew, eh) * 2.0 <= y1 - y0 {
                    let x = if left { m } else { w - m - ew };
                    let cy = (y0 + y1) / 2.0;
                    ctx.shape_at(
                        at,
                        "ellipse",
                        (x, cy - eh / 2.0, ew, eh),
                        ink,
                        Some((0.85, 0.85)),
                        Some(rot),
                    );
                }
            }
        }
        "diagonal" => {
            if ctx.hero {
                ctx.hero((0.0, 0.0, w, h));
                ctx.shape("rect", (0.0, 0.0, w, h), bg, Some((0.55, 0.55)), None);
            } else {
                for _ in 0..2 {
                    let d = w * ctx.rng.range(0.1, 0.22);
                    let (x, y) = (
                        ctx.rng.range(0.0, w - d),
                        ctx.rng.range(0.0, (h * 0.4 - d).max(1.0)),
                    );
                    let c = if ctx.rng.chance(0.5) { accent } else { ink };
                    ctx.shape("ellipse", (x, y, d, d), c, Some((0.9, 0.9)), None);
                }
            }
            let angle = ctx.rng.range(8.0, 18.0) * if ctx.rng.chance(0.5) { -1.0 } else { 1.0 };
            let band_h = h * ctx.rng.range(0.14, 0.2);
            let (cx, cy) = (w / 2.0, h * ctx.rng.range(0.4, 0.52));
            ctx.shape(
                "rect",
                (cx - w * 0.8, cy - band_h / 2.0, w * 1.6, band_h),
                accent,
                None,
                Some(angle),
            );
            let (size, tw) = fit_line(&title, band_h * 0.8, w * 0.8)?;
            ctx.text(
                &title,
                cx - tw / 2.0,
                cy - size / 2.0,
                size,
                on_accent,
                Some(angle),
            );
            ctx.footer((m, w - m), h - m, Align::Left, ink)?;
        }
        "badge" => {
            if ctx.hero {
                ctx.hero((0.0, 0.0, w, h));
                ctx.shape(
                    "rect",
                    (0.0, h * 0.25, w, h * 0.75),
                    bg,
                    Some((0.0, 0.94)),
                    None,
                );
            }
            let at = ctx.layers.len();
            let start = w * ctx.rng.range(0.18, 0.25);
            let (lines, size) = fit_block(&title, start, w - 2.0 * m, h * 0.4, 3)?;
            let top = ctx.footer((m, w - m), h - m, Align::Right, ink)?;
            let y = top - m * 0.9 - block_height(lines.len(), size);
            ctx.rect((m, top - m * 0.5, w - 2.0 * m, 4.0), ink);
            ctx.block(&lines, size, (m, w - m), y, Align::Right, ink, None);
            // The badge hangs off the top-right corner and stays above the type.
            let sink = ctx.rng.range(0.15, 0.35);
            let d = (w * ctx.rng.range(0.55, 0.8)).min((y - m * 0.6) / (1.0 - sink));
            if d > w * 0.2 {
                let x = w - d * ctx.rng.range(0.55, 0.8);
                let top_y = -d * sink;
                ctx.shape_at(at, "ellipse", (x, top_y, d, d), accent, None, None);
                let dot = w * ctx.rng.range(0.04, 0.08);
                ctx.shape_at(
                    at + 1,
                    "ellipse",
                    (x - dot * 1.5, top_y + d * 0.7, dot, dot),
                    ink,
                    None,
                    None,
                );
            }
        }
        _ => {
            // split: a vertical title on a coloured panel, content on the right.
            let panel = w * ctx.rng.range(0.3, 0.4);
            ctx.rect((0.0, 0.0, panel, h), accent);
            let (size, tw) = fit_line(&title, panel * 0.85, h - 2.0 * m)?;
            let (cx, cy) = (panel / 2.0, h / 2.0);
            ctx.text(
                &title,
                cx - tw / 2.0,
                cy - size / 2.0,
                size,
                on_accent,
                Some(-90.0),
            );
            let (x0, x1) = (panel + m, w - m);
            if ctx.hero {
                ctx.hero((panel, 0.0, w - panel, h * 0.6));
            } else {
                let d = (x1 - x0) * ctx.rng.range(0.7, 1.0);
                let rot = ctx.rng.range(-20.0, 20.0);
                ctx.shape(
                    "ellipse",
                    (x0, m * 1.5, d, d * 0.8),
                    ink,
                    Some((0.12, 0.12)),
                    Some(rot),
                );
                ctx.shape(
                    "ellipse",
                    (x0 + d * 0.2, m * 2.5, d * 0.4, d * 0.4),
                    accent,
                    None,
                    None,
                );
            }
            let top = ctx.footer((x0, x1), h - m, Align::Left, ink)?;
            ctx.rect((x0, top - m * 0.3, (x1 - x0) * 0.35, 6.0), accent);
        }
    }
    Ok(())
}

// ---- entry point ------------------------------------------------------------------

fn invalid(field: &str, msg: impl Into<String>) -> ApiError {
    ApiError::new(
        StatusCode::UNPROCESSABLE_ENTITY,
        "INVALID_INPUT",
        msg.into(),
    )
    .with_details(json!({ "field": field }))
}

fn clean(field: &str, v: &Option<String>, max: usize) -> Result<Option<String>, ApiError> {
    match v.as_deref().map(str::trim) {
        None | Some("") => Ok(None),
        Some(s) if s.chars().count() > max => Err(invalid(
            field,
            format!("{field} is at most {max} characters"),
        )),
        Some(s) => Ok(Some(s.to_uppercase())),
    }
}

pub(crate) fn run(req: &VariantsRequest) -> Result<VariantsResponse, ApiError> {
    let title = req.title.trim();
    if title.is_empty() || title.chars().count() > 80 {
        return Err(invalid("title", "title must be 1 to 80 characters"));
    }
    if req.count == 0 || req.count > MAX_COUNT {
        return Err(invalid(
            "count",
            format!("count must be between 1 and {MAX_COUNT}"),
        ));
    }
    if !(200..=4096).contains(&req.width) || !(200..=4096).contains(&req.height) {
        return Err(invalid(
            "width",
            "width and height must be between 200 and 4096",
        ));
    }
    // An explicit palette wins; a kit also brings its style (layouts, grade ranges).
    let kit = req.kit.as_deref().map(crate::kits::get).transpose()?;
    let style = kit
        .as_ref()
        .and_then(|k| k.style.clone())
        .unwrap_or_default();
    let palette_src: Vec<String> = match (&req.palette, &kit) {
        (Some(p), _) => p.clone(),
        (None, Some(k)) => k.palette.clone(),
        (None, None) => DEFAULT_PALETTE.iter().map(|s| s.to_string()).collect(),
    };
    if !(2..=6).contains(&palette_src.len()) {
        return Err(invalid("palette", "palette needs 2 to 6 colours"));
    }
    let fixed = match (&req.palette, &kit) {
        (None, Some(k)) => kit_colours(k),
        _ => None,
    };
    let palette = palette_src
        .iter()
        .map(|c| {
            parse_hex_color(c).ok_or_else(|| invalid("palette", format!("{c} is not #rrggbb")))
        })
        .collect::<Result<Vec<Rgb>, _>>()?;
    let hero_image = req.image.as_deref().filter(|s| !s.is_empty());
    let subtitle = clean("subtitle", &req.subtitle, 120)?;
    let details = clean("details", &req.details, 120)?;

    // The seed shuffles the six layouts, so any six variants of one seed are all different.
    let mut order: Vec<usize> = (0..LAYOUTS.len()).collect();
    let mut shuffle = Rng(req.seed);
    for i in (1..order.len()).rev() {
        order.swap(i, shuffle.below(i + 1));
    }
    // A kit style may limit the layouts; the shuffled order is kept, so seeds stay stable.
    if !style.layouts.is_empty() {
        order.retain(|&i| style.layouts.iter().any(|l| l == LAYOUTS[i]));
    }

    let (w, h) = (req.width as f32, req.height as f32);
    let mut variants = Vec::with_capacity(req.count);
    for index in 0..req.count {
        let seed = req.seed ^ (index as u64 + 1).wrapping_mul(0xD1B5_4A32_D192_ED03);
        let mut rng = Rng(seed);
        rng.next();
        let roles = roles_for(&mut rng, &palette, fixed.as_ref());
        let layout = order[index % order.len()];
        let mut ctx = Ctx {
            w,
            h,
            m: (w * 0.07).round(),
            roles,
            rng,
            title: title.to_uppercase(),
            subtitle: subtitle.clone(),
            details: details.clone(),
            hero: hero_image.is_some(),
            grade: style.grade.clone(),
            layers: Vec::new(),
        };
        build(&mut ctx, layout)?;
        let document = json!({
            "width": req.width, "height": req.height,
            "background": hex(roles.bg), "layers": ctx.layers,
        });
        let image = if req.render {
            let mut renderable = document.clone();
            if let (Some(real), Some(layers)) = (hero_image, renderable["layers"].as_array_mut()) {
                for layer in layers.iter_mut().filter(|l| l["image"] == HERO) {
                    layer["image"] = json!(real);
                }
            }
            let render: RenderRequest = serde_json::from_value(renderable).map_err(|e| {
                ApiError::new(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "RENDER_ERROR",
                    format!("variant {index} produced an invalid document: {e}"),
                )
            })?;
            validate_render_request(&render)?;
            Some(encode_png_base64(&compose(&render)?)?)
        } else {
            None
        };
        variants.push(Variant {
            index,
            seed,
            layout: LAYOUTS[layout],
            colors: Colors {
                background: hex(roles.bg),
                accent: hex(roles.accent),
                ink: hex(roles.ink),
            },
            document,
            image,
        });
    }
    Ok(VariantsResponse {
        seed: req.seed,
        hero_placeholder: HERO,
        variants,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn contrast_matches_wcag_extremes() {
        assert!((contrast([0, 0, 0], [255, 255, 255]) - 21.0).abs() < 0.01);
        assert!((contrast([9, 9, 9], [9, 9, 9]) - 1.0).abs() < 1e-6);
    }

    #[test]
    fn rng_is_stable() {
        // Pinned: changing the generator would silently change every saved seed.
        let mut r = Rng(0);
        assert_eq!(r.next(), 0xE220_A839_7B1D_CDAF);
    }

    #[test]
    fn ink_always_reads_on_every_palette_background_for_many_seeds() {
        let palette: Vec<Rgb> = DEFAULT_PALETTE
            .iter()
            .map(|c| parse_hex_color(c).unwrap())
            .collect();
        for seed in 0..200 {
            let mut rng = Rng(seed);
            let roles = pick_roles(&mut rng, &palette);
            assert!(contrast(roles.ink, roles.bg) >= 4.5, "seed {seed}");
            assert!(
                contrast(roles.on_accent, roles.accent) >= 4.5,
                "seed {seed}"
            );
        }
    }

    fn layer_hex(layer: &Value) -> Rgb {
        parse_hex_color(layer["color"].as_str().unwrap()).unwrap()
    }

    /// Axis-aligned extent of a (possibly rotated) layer box: (x0, y0, x1, y1).
    fn extent(layer: &Value, w: f32, h: f32) -> (f32, f32, f32, f32) {
        let (x, y) = (
            layer["x"].as_f64().unwrap() as f32,
            layer["y"].as_f64().unwrap() as f32,
        );
        let (cx, cy) = (x + w / 2.0, y + h / 2.0);
        let (sin, cos) = layer["rotation"]
            .as_f64()
            .unwrap_or(0.0)
            .to_radians()
            .sin_cos();
        let (sin, cos) = (sin as f32, cos as f32);
        let ex = (w / 2.0 * cos).abs() + (h / 2.0 * sin).abs();
        let ey = (w / 2.0 * sin).abs() + (h / 2.0 * cos).abs();
        (cx - ex, cy - ey, cx + ex, cy + ey)
    }

    /// Does a shape (rect or ellipse, maybe rotated) cover any of a grid of points in a box?
    fn covers(shape: &Value, (x0, y0, x1, y1): (f32, f32, f32, f32)) -> bool {
        let f = |k: &str| shape[k].as_f64().unwrap() as f32;
        let (sw, sh) = (f("w"), f("h"));
        let (cx, cy) = (f("x") + sw / 2.0, f("y") + sh / 2.0);
        let (sin, cos) = shape["rotation"]
            .as_f64()
            .unwrap_or(0.0)
            .to_radians()
            .sin_cos();
        let (sin, cos) = (sin as f32, cos as f32);
        let ellipse = shape["shape"] == "ellipse";
        (0..=12).any(|i| {
            (0..=4).any(|j| {
                let px = x0 + (x1 - x0) * i as f32 / 12.0 - cx;
                let py = y0 + (y1 - y0) * j as f32 / 4.0 - cy;
                // Back into the shape's own frame.
                let (lx, ly) = (px * cos + py * sin, -px * sin + py * cos);
                if ellipse {
                    (lx / (sw / 2.0)).powi(2) + (ly / (sh / 2.0)).powi(2) <= 1.0
                } else {
                    lx.abs() <= sw / 2.0 && ly.abs() <= sh / 2.0
                }
            })
        })
    }

    #[test]
    fn type_stays_on_canvas_and_never_sits_on_a_low_contrast_shape() {
        for (cw, ch) in [(1080u32, 1350u32), (1080, 1080), (1080, 1920)] {
            for seed in 0..40u64 {
                let req = VariantsRequest {
                    title: "Night Market on the Old Bridge".into(),
                    subtitle: Some("Street food, vinyl & live jazz".into()),
                    details: Some("Fri 14 Nov · Old Town · Free entry".into()),
                    width: cw,
                    height: ch,
                    palette: None,
                    kit: None,
                    image: None,
                    seed,
                    count: 6,
                    render: false,
                };
                for v in run(&req).unwrap().variants {
                    let layers = v.document["layers"].as_array().unwrap();
                    for (i, t) in layers
                        .iter()
                        .enumerate()
                        .filter(|(_, l)| l["type"] == "text" && l.get("rotation").is_none())
                    {
                        let size = t["size"].as_f64().unwrap() as f32;
                        let tw = width(t["text"].as_str().unwrap(), size).unwrap();
                        let (x0, y0, x1, y1) = extent(t, tw, size);
                        let at = format!("{cw}x{ch} seed {seed} {} text {:?}", v.layout, t["text"]);
                        assert!(
                            x0 >= 0.0 && x1 <= cw as f32 && y0 >= 0.0 && y1 <= ch as f32,
                            "off canvas: {at} ({x0},{y0})-({x1},{y1})"
                        );
                        for under in layers[..i].iter().filter(|l| {
                            l["type"] == "shape"
                                && l.get("to_opacity").is_none()
                                && l["opacity"].as_f64().unwrap_or(1.0) >= 0.5
                        }) {
                            let overlaps = covers(under, (x0, y0, x1, y1));
                            if overlaps {
                                let c = contrast(layer_hex(under), layer_hex(t));
                                assert!(
                                    c >= 3.0,
                                    "{at} sits on a {} shape (contrast {c:.2})",
                                    under["color"]
                                );
                            }
                        }
                    }
                }
            }
        }
    }
}
