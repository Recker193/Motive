//! Brand kits: named palettes the operator or a user can create, list and delete, and a palette
//! generator from one base colour. Kits live in a JSON file (`$MOTIVE_KITS`, default `kits.json`,
//! git-ignored) written atomically; `/v1/variants` takes `"kit": "<id>"` instead of a palette.
//!
//! `GET /v1/kits`, `POST /v1/kits {name, palette[, id]}`, `DELETE /v1/kits/{id}`,
//! `POST /v1/kits/combine {base, scheme}` with scheme monochrome | analogous | complementary |
//! triadic | split.
//! shortcut: one JSON file behind a process-wide lock, fine for one local engine; move to the
//! backend database if several engines must share kits.

use std::{collections::BTreeMap, sync::Mutex};

use axum::{
    Json,
    extract::{Path, rejection::JsonRejection},
    http::StatusCode,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{ApiError, map_json_rejection, parse_hex_color, variants::hex};

const MAX_KITS: usize = 50;
static LOCK: Mutex<()> = Mutex::new(());

/// How a kit looks beyond colour: which layout archetypes variants may use, and `[lo, hi]`
/// ranges (exposure, contrast, saturation, temperature, vignette) for the hero photo grade.
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub(crate) struct Style {
    #[serde(default)]
    pub(crate) layouts: Vec<String>,
    #[serde(default)]
    pub(crate) grade: BTreeMap<String, [f32; 2]>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct Kit {
    #[serde(default)]
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) palette: Vec<String>,
    #[serde(default)]
    pub(crate) style: Option<Style>,
    /// Shipped template kit: read-only, listed first.
    #[serde(default, skip_deserializing)]
    pub(crate) builtin: bool,
}

type Template = (
    &'static str,
    &'static str,
    [&'static str; 5],
    &'static [&'static str],
    &'static [(&'static str, [f32; 2])],
);
/// Template kits: colour and style together. Palettes follow the variants rule that every
/// kit holds a dark and a light colour for readable type.
const TEMPLATES: &[Template] = &[
    (
        "night-market",
        "Night Market",
        ["#2B1A12", "#E07A1F", "#7A1F2B", "#F3E6D3", "#6B4226"],
        &[],
        &[("temperature", [0.1, 0.35]), ("contrast", [1.1, 1.3])],
    ),
    (
        "swiss-minimal",
        "Swiss Minimal",
        ["#FFFFFF", "#111111", "#E63946", "#F1F1F1", "#6B6B6B"],
        &["stack-left", "split", "top-banner"],
        &[("saturation", [0.0, 0.3])],
    ),
    (
        "neon-club",
        "Neon Club",
        ["#0B0D1A", "#FF3CAC", "#7B2FF7", "#00E5FF", "#F5F5F5"],
        &["centered", "diagonal", "badge"],
        &[
            ("contrast", [1.2, 1.4]),
            ("saturation", [1.2, 1.5]),
            ("vignette", [0.4, 0.6]),
        ],
    ),
    (
        "pastel-spring",
        "Pastel Spring",
        ["#FFF4E6", "#FFB5A7", "#CDEAC0", "#A0C4FF", "#5C5470"],
        &["centered", "badge", "top-banner"],
        &[
            ("exposure", [0.1, 0.3]),
            ("saturation", [0.7, 0.95]),
            ("vignette", [0.0, 0.1]),
        ],
    ),
    (
        "retro-sunset",
        "Retro Sunset",
        ["#2D1E2F", "#F46036", "#FFB400", "#5B2A86", "#FDF0D5"],
        &["diagonal", "badge", "split"],
        &[("temperature", [0.2, 0.5])],
    ),
    (
        "forest-calm",
        "Forest Calm",
        ["#14281D", "#2F6B4F", "#A7C957", "#F2E8CF", "#6B705C"],
        &["stack-left", "top-banner", "centered"],
        &[("saturation", [0.8, 1.0]), ("temperature", [-0.1, 0.1])],
    ),
    (
        "mono-noir",
        "Mono Noir",
        ["#0A0A0A", "#F5F5F5", "#9A9A9A", "#3A3A3A", "#D9D9D9"],
        &["stack-left", "centered", "split"],
        &[
            ("saturation", [0.0, 0.05]),
            ("contrast", [1.2, 1.4]),
            ("vignette", [0.4, 0.6]),
        ],
    ),
];

fn builtins() -> Vec<Kit> {
    TEMPLATES
        .iter()
        .map(|&(id, name, pal, layouts, grade)| Kit {
            id: id.into(),
            name: name.into(),
            palette: pal.iter().map(|c| c.to_string()).collect(),
            style: Some(Style {
                layouts: layouts.iter().map(|l| l.to_string()).collect(),
                grade: grade.iter().map(|&(k, r)| (k.to_string(), r)).collect(),
            }),
            builtin: true,
        })
        .collect()
}

const GRADE_LIMITS: [(&str, f32, f32); 5] = [
    ("exposure", -2.0, 2.0),
    ("contrast", 0.0, 2.0),
    ("saturation", 0.0, 2.0),
    ("temperature", -1.0, 1.0),
    ("vignette", 0.0, 1.0),
];

fn check_style(style: &Style) -> Result<(), ApiError> {
    if let Some(l) = style
        .layouts
        .iter()
        .find(|l| !crate::variants::LAYOUTS.contains(&l.as_str()))
    {
        return Err(bad(format!(
            "unknown layout {l:?}; use one of {:?}",
            crate::variants::LAYOUTS
        )));
    }
    for (k, [lo, hi]) in &style.grade {
        let Some(&(_, min, max)) = GRADE_LIMITS.iter().find(|g| g.0 == k) else {
            return Err(bad(format!(
                "unknown grade key {k:?}; use exposure, contrast, saturation, temperature or vignette"
            )));
        };
        if !(min..=max).contains(lo) || !(min..=max).contains(hi) || lo > hi {
            return Err(bad(format!(
                "grade.{k} must be [lo, hi] within {min}..={max}"
            )));
        }
    }
    Ok(())
}

fn err(status: StatusCode, code: &'static str, m: impl Into<String>) -> ApiError {
    ApiError::new(status, code, m)
}

fn bad(m: impl Into<String>) -> ApiError {
    err(StatusCode::UNPROCESSABLE_ENTITY, "INVALID_INPUT", m)
}

fn path() -> String {
    std::env::var("MOTIVE_KITS").unwrap_or_else(|_| "kits.json".into())
}

fn load() -> Result<Vec<Kit>, ApiError> {
    match std::fs::read_to_string(path()) {
        Ok(t) => serde_json::from_str(&t).map_err(|e| {
            err(
                StatusCode::INTERNAL_SERVER_ERROR,
                "KITS_ERROR",
                format!("kits file is invalid: {e}"),
            )
        }),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(e) => Err(err(
            StatusCode::INTERNAL_SERVER_ERROR,
            "KITS_ERROR",
            format!("cannot read kits: {e}"),
        )),
    }
}

fn store(kits: &[Kit]) -> Result<(), ApiError> {
    let p = path();
    let tmp = format!("{p}.tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec_pretty(kits).expect("kits serialise"),
    )
    .and_then(|_| std::fs::rename(&tmp, &p))
    .map_err(|e| {
        err(
            StatusCode::INTERNAL_SERVER_ERROR,
            "KITS_ERROR",
            format!("cannot save kits: {e}"),
        )
    })
}

fn slug(name: &str) -> String {
    let s: String = name
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    s.split('-')
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

/// A kit by id: shipped templates first, then saved kits (used by `/v1/variants`).
pub(crate) fn get(id: &str) -> Result<Kit, ApiError> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    builtins()
        .into_iter()
        .chain(load()?)
        .find(|k| k.id == id)
        .ok_or_else(|| {
            err(
                StatusCode::NOT_FOUND,
                "KIT_NOT_FOUND",
                format!("no kit with id {id:?}"),
            )
        })
}

pub(crate) fn list_json() -> Result<Value, ApiError> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    Ok(json!({"kits": builtins().into_iter().chain(load()?).collect::<Vec<_>>()}))
}

pub(crate) fn save_json(mut kit: Kit) -> Result<Value, ApiError> {
    kit.name = kit.name.trim().to_string();
    if kit.name.is_empty() || kit.name.chars().count() > 40 {
        return Err(bad("name must be 1 to 40 characters"));
    }
    if !(2..=6).contains(&kit.palette.len()) {
        return Err(bad("palette needs 2 to 6 colours"));
    }
    for c in &mut kit.palette {
        let rgb = parse_hex_color(c).ok_or_else(|| bad(format!("{c} is not #rrggbb")))?;
        *c = hex(rgb);
    }
    if kit.id.is_empty() {
        kit.id = slug(&kit.name);
    }
    if kit.id.is_empty() || kit.id.len() > 40 || kit.id != slug(&kit.id) {
        return Err(bad(
            "id must be lowercase letters, digits and dashes (max 40)",
        ));
    }
    if builtins().iter().any(|b| b.id == kit.id) {
        return Err(bad(format!(
            "{:?} is a built-in template kit; save a copy under another name",
            kit.id
        )));
    }
    kit.builtin = false;
    if let Some(s) = &kit.style {
        check_style(s)?;
    }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut kits = load()?;
    if let Some(i) = kits.iter().position(|k| k.id == kit.id) {
        kits[i] = kit.clone();
    } else if kits.len() >= MAX_KITS {
        return Err(bad(format!("at most {MAX_KITS} kits")));
    } else {
        kits.push(kit.clone());
    }
    store(&kits)?;
    Ok(json!(kit))
}

pub(crate) fn delete_json(id: &str) -> Result<Value, ApiError> {
    if builtins().iter().any(|b| b.id == id) {
        return Err(bad("built-in template kits cannot be deleted"));
    }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut kits = load()?;
    let before = kits.len();
    kits.retain(|k| k.id != id);
    if kits.len() == before {
        return Err(err(
            StatusCode::NOT_FOUND,
            "KIT_NOT_FOUND",
            format!("no kit with id {id:?}"),
        ));
    }
    store(&kits)?;
    Ok(json!({"deleted": id}))
}

#[derive(Debug, Deserialize)]
pub(crate) struct CombineRequest {
    base: String,
    scheme: String,
}

fn to_hsl([r, g, b]: [u8; 3]) -> (f32, f32, f32) {
    let (r, g, b) = (r as f32 / 255.0, g as f32 / 255.0, b as f32 / 255.0);
    let (mx, mn) = (r.max(g).max(b), r.min(g).min(b));
    let l = (mx + mn) / 2.0;
    let d = mx - mn;
    if d == 0.0 {
        return (0.0, 0.0, l);
    }
    let s = d / (1.0 - (2.0 * l - 1.0).abs());
    let h = if mx == r {
        ((g - b) / d).rem_euclid(6.0)
    } else if mx == g {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    };
    (h * 60.0, s, l)
}

fn from_hsl(h: f32, s: f32, l: f32) -> [u8; 3] {
    let (h, s, l) = (h.rem_euclid(360.0), s.clamp(0.0, 1.0), l.clamp(0.0, 1.0));
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let x = c * (1.0 - ((h / 60.0) % 2.0 - 1.0).abs());
    let m = l - c / 2.0;
    let (r, g, b) = match (h / 60.0) as u32 {
        0 => (c, x, 0.0),
        1 => (x, c, 0.0),
        2 => (0.0, c, x),
        3 => (0.0, x, c),
        4 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    [r, g, b].map(|v| ((v + m) * 255.0).round() as u8)
}

pub(crate) fn combine_json(req: &CombineRequest) -> Result<Value, ApiError> {
    let base = parse_hex_color(&req.base).ok_or_else(|| bad("base must be #rrggbb"))?;
    let (h, s, l) = to_hsl(base);
    // Every palette ends with a dark and a light neutral tinted by the base hue, so type stays readable.
    let (dark, light) = (from_hsl(h, s * 0.5, 0.1), from_hsl(h, s * 0.4, 0.94));
    let hues: Vec<[u8; 3]> = match req.scheme.as_str() {
        "monochrome" => vec![from_hsl(h, s, 0.3), base, from_hsl(h, s, 0.7)],
        "analogous" => vec![from_hsl(h - 30.0, s, l), base, from_hsl(h + 30.0, s, l)],
        "complementary" => vec![
            base,
            from_hsl(h + 180.0, s, l),
            from_hsl(h + 180.0, s, l * 0.6),
        ],
        "triadic" => vec![base, from_hsl(h + 120.0, s, l), from_hsl(h + 240.0, s, l)],
        "split" => vec![base, from_hsl(h + 150.0, s, l), from_hsl(h + 210.0, s, l)],
        other => {
            return Err(bad(format!(
                "unknown scheme {other:?}; use monochrome, analogous, complementary, triadic or split"
            )));
        }
    };
    let palette: Vec<String> = hues.into_iter().chain([dark, light]).map(hex).collect();
    Ok(json!({"palette": palette}))
}

pub(crate) async fn list() -> Result<Json<Value>, ApiError> {
    list_json().map(Json)
}

pub(crate) async fn create(
    payload: Result<Json<Kit>, JsonRejection>,
) -> Result<Json<Value>, ApiError> {
    let Json(kit) = payload.map_err(map_json_rejection)?;
    save_json(kit).map(Json)
}

pub(crate) async fn remove(Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    delete_json(&id).map(Json)
}

pub(crate) async fn combine(
    payload: Result<Json<CombineRequest>, JsonRejection>,
) -> Result<Json<Value>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    combine_json(&req).map(Json)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hsl_round_trips_and_schemes_end_with_dark_and_light() {
        for c in [[224, 122, 31], [10, 200, 90], [128, 128, 128]] {
            let (h, s, l) = to_hsl(c);
            let back = from_hsl(h, s, l);
            assert!(
                c.iter()
                    .zip(back)
                    .all(|(a, b)| (*a as i32 - b as i32).abs() <= 1),
                "{c:?} {back:?}"
            );
        }
        for scheme in [
            "monochrome",
            "analogous",
            "complementary",
            "triadic",
            "split",
        ] {
            let v = combine_json(&CombineRequest {
                base: "#E07A1F".into(),
                scheme: scheme.into(),
            })
            .unwrap();
            let p = v["palette"].as_array().unwrap();
            assert_eq!(p.len(), 5, "{scheme}");
        }
        assert!(
            combine_json(&CombineRequest {
                base: "#E07A1F".into(),
                scheme: "x".into()
            })
            .is_err()
        );
    }

    #[test]
    fn kit_crud_round_trip_and_validation() {
        let file = std::env::temp_dir().join(format!("motive-kits-{}.json", std::process::id()));
        // SAFETY: only this test touches MOTIVE_KITS in this test binary.
        unsafe { std::env::set_var("MOTIVE_KITS", &file) };
        let kit = |name: &str, pal: &[&str]| Kit {
            id: String::new(),
            name: name.into(),
            palette: pal.iter().map(|s| s.to_string()).collect(),
            style: None,
            builtin: false,
        };
        let saved = save_json(kit("Test Market!", &["#e07a1f", "#2b1a12"])).unwrap();
        assert_eq!(saved["id"], "test-market");
        assert_eq!(saved["palette"][0], "#E07A1F");
        assert_eq!(get("test-market").unwrap().palette.len(), 2);
        assert!(save_json(kit("x", &["#e07a1f"])).is_err());
        assert!(save_json(kit("x", &["red", "#000000"])).is_err());
        assert_eq!(
            list_json().unwrap()["kits"].as_array().unwrap().len(),
            TEMPLATES.len() + 1
        );
        assert!(
            save_json(kit("Swiss Minimal", &["#ffffff", "#000000"])).is_err(),
            "built-in id is reserved"
        );
        assert!(delete_json("neon-club").is_err());
        let mut styled = kit("Styled", &["#ffffff", "#000000"]);
        styled.style = Some(Style {
            layouts: vec!["nope".into()],
            grade: BTreeMap::new(),
        });
        assert!(save_json(styled).is_err());
        delete_json("test-market").unwrap();
        assert!(delete_json("test-market").is_err());
        let _ = std::fs::remove_file(file);
    }
}

#[cfg(test)]
mod template_tests {
    use super::*;

    #[test]
    fn every_template_is_valid() {
        for k in builtins() {
            assert_eq!(k.palette.len(), 5, "{}", k.id);
            assert!(
                k.palette.iter().all(|c| parse_hex_color(c).is_some()),
                "{}",
                k.id
            );
            check_style(k.style.as_ref().unwrap())
                .unwrap_or_else(|e| panic!("{}: {}", k.id, e.message));
        }
    }
}
