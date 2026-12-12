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
    /// 3 to 6 colours, ordered main, secondary, tertiary (see `roles`).
    pub(crate) palette: Vec<String>,
    /// One role per colour: `main` (1-2), `secondary` (2-4), `tertiary` (0-2). Missing: derived.
    #[serde(default)]
    pub(crate) roles: Vec<String>,
    /// Optional extras outside the 3-6: a highlight, a quieter second highlight, the page
    /// colour and the text colour. Used by the preview; agents read them from `kit_list`.
    #[serde(default)]
    pub(crate) accent: Option<String>,
    #[serde(default)]
    pub(crate) subaccent: Option<String>,
    #[serde(default)]
    pub(crate) background: Option<String>,
    #[serde(default)]
    pub(crate) ink: Option<String>,
    /// Up to 5 short mood words, e.g. "warm", "loud".
    #[serde(default)]
    pub(crate) mood: Vec<String>,
    #[serde(default)]
    pub(crate) style: Option<Style>,
    /// Shipped template kit: read-only, listed first.
    #[serde(default, skip_deserializing)]
    pub(crate) builtin: bool,
}

struct Tpl {
    id: &'static str,
    name: &'static str,
    /// (colour, role letter M/S/T), already in main, secondary, tertiary order.
    colours: &'static [(&'static str, char)],
    background: &'static str,
    ink: &'static str,
    accent: &'static str,
    subaccent: &'static str,
    mood: &'static [&'static str],
    layouts: &'static [&'static str],
    grade: &'static [(&'static str, [f32; 2])],
}

/// Template kits: colour, role, extras and style together.
const TEMPLATES: &[Tpl] = &[
    Tpl {
        id: "night-market",
        name: "Night Market",
        colours: &[
            ("#E07A1F", 'M'),
            ("#7A1F2B", 'S'),
            ("#6B4226", 'S'),
            ("#2B1A12", 'S'),
            ("#F3E6D3", 'T'),
        ],
        background: "#2B1A12",
        ink: "#F3E6D3",
        accent: "#E07A1F",
        subaccent: "#F3C98B",
        mood: &["warm", "lively", "handmade"],
        layouts: &[],
        grade: &[("temperature", [0.1, 0.35]), ("contrast", [1.1, 1.3])],
    },
    Tpl {
        id: "swiss-minimal",
        name: "Swiss Minimal",
        colours: &[
            ("#111111", 'M'),
            ("#E63946", 'S'),
            ("#6B6B6B", 'S'),
            ("#F1F1F1", 'S'),
            ("#FFFFFF", 'T'),
        ],
        background: "#FFFFFF",
        ink: "#111111",
        accent: "#E63946",
        subaccent: "#6B6B6B",
        mood: &["clean", "precise", "quiet"],
        layouts: &["stack-left", "split", "top-banner"],
        grade: &[("saturation", [0.0, 0.3])],
    },
    Tpl {
        id: "neon-club",
        name: "Neon Club",
        colours: &[
            ("#FF3CAC", 'M'),
            ("#7B2FF7", 'M'),
            ("#00E5FF", 'S'),
            ("#0B0D1A", 'S'),
            ("#F5F5F5", 'S'),
        ],
        background: "#0B0D1A",
        ink: "#F5F5F5",
        accent: "#00E5FF",
        subaccent: "#FF3CAC",
        mood: &["loud", "electric", "nightlife"],
        layouts: &["centered", "diagonal", "badge"],
        grade: &[
            ("contrast", [1.2, 1.4]),
            ("saturation", [1.2, 1.5]),
            ("vignette", [0.4, 0.6]),
        ],
    },
    Tpl {
        id: "pastel-spring",
        name: "Pastel Spring",
        colours: &[
            ("#FFB5A7", 'M'),
            ("#CDEAC0", 'S'),
            ("#A0C4FF", 'S'),
            ("#FFF4E6", 'S'),
            ("#5C5470", 'T'),
        ],
        background: "#FFF4E6",
        ink: "#5C5470",
        accent: "#FFB5A7",
        subaccent: "#A0C4FF",
        mood: &["soft", "fresh", "friendly"],
        layouts: &["centered", "badge", "top-banner"],
        grade: &[
            ("exposure", [0.1, 0.3]),
            ("saturation", [0.7, 0.95]),
            ("vignette", [0.0, 0.1]),
        ],
    },
    Tpl {
        id: "retro-sunset",
        name: "Retro Sunset",
        colours: &[
            ("#F46036", 'M'),
            ("#FFB400", 'S'),
            ("#5B2A86", 'S'),
            ("#2D1E2F", 'S'),
            ("#FDF0D5", 'T'),
        ],
        background: "#2D1E2F",
        ink: "#FDF0D5",
        accent: "#FFB400",
        subaccent: "#F46036",
        mood: &["nostalgic", "warm", "bold"],
        layouts: &["diagonal", "badge", "split"],
        grade: &[("temperature", [0.2, 0.5])],
    },
    Tpl {
        id: "forest-calm",
        name: "Forest Calm",
        colours: &[
            ("#2F6B4F", 'M'),
            ("#A7C957", 'S'),
            ("#6B705C", 'S'),
            ("#14281D", 'S'),
            ("#F2E8CF", 'T'),
        ],
        background: "#14281D",
        ink: "#F2E8CF",
        accent: "#A7C957",
        subaccent: "#6B705C",
        mood: &["natural", "calm", "grounded"],
        layouts: &["stack-left", "top-banner", "centered"],
        grade: &[("saturation", [0.8, 1.0]), ("temperature", [-0.1, 0.1])],
    },
    Tpl {
        id: "mono-noir",
        name: "Mono Noir",
        colours: &[
            ("#0A0A0A", 'M'),
            ("#F5F5F5", 'S'),
            ("#9A9A9A", 'S'),
            ("#3A3A3A", 'S'),
            ("#D9D9D9", 'T'),
        ],
        background: "#0A0A0A",
        ink: "#F5F5F5",
        accent: "#F5F5F5",
        subaccent: "#9A9A9A",
        mood: &["dramatic", "sharp", "timeless"],
        layouts: &["stack-left", "centered", "split"],
        grade: &[
            ("saturation", [0.0, 0.05]),
            ("contrast", [1.2, 1.4]),
            ("vignette", [0.4, 0.6]),
        ],
    },
];

fn builtins() -> Vec<Kit> {
    TEMPLATES
        .iter()
        .map(|t| Kit {
            id: t.id.into(),
            name: t.name.into(),
            palette: t.colours.iter().map(|c| c.0.to_string()).collect(),
            roles: t
                .colours
                .iter()
                .map(|c| role_name(c.1).to_string())
                .collect(),
            accent: Some(t.accent.into()),
            subaccent: Some(t.subaccent.into()),
            background: Some(t.background.into()),
            ink: Some(t.ink.into()),
            mood: t.mood.iter().map(|m| m.to_string()).collect(),
            style: Some(Style {
                layouts: t.layouts.iter().map(|l| l.to_string()).collect(),
                grade: t.grade.iter().map(|&(k, r)| (k.to_string(), r)).collect(),
            }),
            builtin: true,
        })
        .collect()
}

fn role_name(c: char) -> &'static str {
    match c {
        'M' => "main",
        'S' => "secondary",
        _ => "tertiary",
    }
}

/// Roles for `n` colours when the author gave none: one or two mains, 2-4 secondaries, at most
/// one tertiary.
pub(crate) fn auto_roles(n: usize) -> Vec<String> {
    let (m, t) = match n {
        0..=4 => (1, 0),
        5 => (1, 1),
        _ => (2, 1),
    };
    let s = n.saturating_sub(m + t).max(1);
    let mut r = vec!["main".to_string(); m.min(n)];
    r.extend(vec![
        "secondary".to_string();
        s.min(n.saturating_sub(r.len()))
    ]);
    r.resize(n, "tertiary".to_string());
    r
}

/// Enforce the kit rule and put colours in main, secondary, tertiary order.
fn apply_roles(kit: &mut Kit) -> Result<(), ApiError> {
    let n = kit.palette.len();
    if !(3..=6).contains(&n) {
        return Err(bad("a kit needs 3 to 6 colours"));
    }
    if kit.roles.is_empty() {
        kit.roles = auto_roles(n);
    }
    if kit.roles.len() != n {
        return Err(bad("roles must list one role per colour"));
    }
    if let Some(r) = kit
        .roles
        .iter()
        .find(|r| !["main", "secondary", "tertiary"].contains(&r.as_str()))
    {
        return Err(bad(format!(
            "unknown role {r:?}; use main, secondary or tertiary"
        )));
    }
    let count = |role: &str| kit.roles.iter().filter(|r| *r == role).count();
    let (m, s, t) = (count("main"), count("secondary"), count("tertiary"));
    if !(1..=2).contains(&m) || !(2..=4).contains(&s) || t > 2 {
        return Err(bad(format!(
            "a kit needs 1-2 main, 2-4 secondary and 0-2 tertiary colours (got {m}, {s}, {t})"
        )));
    }
    let rank = |r: &String| {
        ["main", "secondary", "tertiary"]
            .iter()
            .position(|x| x == r)
            .unwrap_or(2)
    };
    let mut pairs: Vec<(String, String)> = kit.palette.drain(..).zip(kit.roles.drain(..)).collect();
    pairs.sort_by_key(|p| rank(&p.1)); // stable: keeps the author's order inside a role
    (kit.palette, kit.roles) = pairs.into_iter().unzip();
    Ok(())
}

/// Validate colours, roles and extras of a kit (saved or draft) and put it in canonical form.
pub(crate) fn normalise(kit: &mut Kit) -> Result<(), ApiError> {
    for c in &mut kit.palette {
        let rgb = parse_hex_color(c).ok_or_else(|| bad(format!("{c} is not #rrggbb")))?;
        *c = hex(rgb);
    }
    apply_roles(kit)?;
    clean_hex("accent", &mut kit.accent)?;
    clean_hex("subaccent", &mut kit.subaccent)?;
    clean_hex("background", &mut kit.background)?;
    clean_hex("ink", &mut kit.ink)?;
    clean_mood(&mut kit.mood)
}

fn clean_hex(field: &str, v: &mut Option<String>) -> Result<(), ApiError> {
    if let Some(c) = v {
        let rgb = parse_hex_color(c).ok_or_else(|| bad(format!("{field} {c:?} is not #rrggbb")))?;
        *c = hex(rgb);
    }
    Ok(())
}

fn clean_mood(mood: &mut Vec<String>) -> Result<(), ApiError> {
    let cleaned: Vec<String> = mood
        .iter()
        .map(|m| {
            m.to_lowercase()
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == ' ' || *c == '-')
                .collect::<String>()
                .trim()
                .chars()
                .take(20)
                .collect()
        })
        .filter(|m: &String| !m.is_empty())
        .collect();
    if cleaned.len() > 5 {
        return Err(bad("mood takes at most 5 words"));
    }
    *mood = cleaned;
    Ok(())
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
    normalise(&mut kit)?;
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
    let roles = auto_roles(palette.len());
    Ok(json!({"palette": palette, "roles": roles}))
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
            roles: vec![],
            accent: None,
            subaccent: None,
            background: None,
            ink: None,
            mood: vec![],
            style: None,
            builtin: false,
        };
        let saved = save_json(kit("Test Market!", &["#e07a1f", "#2b1a12", "#f3e6d3"])).unwrap();
        assert_eq!(saved["id"], "test-market");
        assert_eq!(saved["palette"][0], "#E07A1F");
        assert_eq!(get("test-market").unwrap().palette.len(), 3);
        assert_eq!(saved["roles"], json!(["main", "secondary", "secondary"]));
        assert!(
            save_json(kit("x", &["#e07a1f", "#000000"])).is_err(),
            "fewer than 3 colours"
        );
        assert!(save_json(kit("x", &["red", "#000000", "#ffffff"])).is_err());
        assert_eq!(
            list_json().unwrap()["kits"].as_array().unwrap().len(),
            TEMPLATES.len() + 1
        );
        assert!(
            save_json(kit("Swiss Minimal", &["#ffffff", "#000000", "#999999"])).is_err(),
            "built-in id is reserved"
        );
        assert!(delete_json("neon-club").is_err());
        let mut styled = kit("Styled", &["#ffffff", "#000000", "#999999"]);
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

#[cfg(test)]
mod role_tests {
    use super::*;

    fn kit(palette: &[&str], roles: &[&str]) -> Kit {
        Kit {
            id: String::new(),
            name: "T".into(),
            palette: palette.iter().map(|s| s.to_string()).collect(),
            roles: roles.iter().map(|s| s.to_string()).collect(),
            accent: None,
            subaccent: None,
            background: None,
            ink: None,
            mood: vec![],
            style: None,
            builtin: false,
        }
    }
    const C: [&str; 6] = [
        "#111111", "#222222", "#333333", "#444444", "#555555", "#666666",
    ];

    #[test]
    fn auto_roles_always_satisfy_the_rule() {
        for n in 3..=6 {
            let mut k = kit(&C[..n], &[]);
            apply_roles(&mut k).unwrap_or_else(|e| panic!("n={n}: {}", e.message));
            let count = |r: &str| k.roles.iter().filter(|x| *x == r).count();
            assert!(
                (1..=2).contains(&count("main"))
                    && (2..=4).contains(&count("secondary"))
                    && count("tertiary") <= 2,
                "{n}: {:?}",
                k.roles
            );
        }
    }

    #[test]
    fn explicit_roles_are_validated_and_sorted() {
        let mut k = kit(
            &C[..5],
            &["tertiary", "secondary", "main", "secondary", "secondary"],
        );
        apply_roles(&mut k).unwrap();
        assert_eq!(
            k.roles,
            ["main", "secondary", "secondary", "secondary", "tertiary"]
        );
        assert_eq!(k.palette[0], "#333333", "the main colour moves first");
        for (roles, why) in [
            (
                vec!["main", "main", "main", "secondary", "secondary"],
                "three mains",
            ),
            (
                vec!["main", "secondary", "tertiary", "tertiary", "tertiary"],
                "one secondary and three tertiary",
            ),
            (
                vec![
                    "secondary",
                    "secondary",
                    "secondary",
                    "secondary",
                    "secondary",
                ],
                "no main",
            ),
            (
                vec!["main", "secondary", "secondary", "secondary", "accent"],
                "unknown role",
            ),
        ] {
            assert!(apply_roles(&mut kit(&C[..5], &roles)).is_err(), "{why}");
        }
        assert!(
            apply_roles(&mut kit(&C[..5], &["main", "secondary"])).is_err(),
            "length mismatch"
        );
        assert!(apply_roles(&mut kit(&C[..2], &[])).is_err());
        assert!(apply_roles(&mut kit(&["#111111"; 7], &[])).is_err());
    }

    #[test]
    fn every_template_obeys_the_rule() {
        for mut k in builtins() {
            apply_roles(&mut k).unwrap_or_else(|e| panic!("{}: {}", k.id, e.message));
        }
    }
}
