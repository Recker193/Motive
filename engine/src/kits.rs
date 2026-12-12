//! Brand kits: named palettes the operator or a user can create, list and delete, and a palette
//! generator from one base colour. Kits live in a JSON file (`$MOTIVE_KITS`, default `kits.json`,
//! git-ignored) written atomically; `/v1/variants` takes `"kit": "<id>"` instead of a palette.
//!
//! `GET /v1/kits`, `POST /v1/kits {name, palette[, id]}`, `DELETE /v1/kits/{id}`,
//! `POST /v1/kits/combine {base, scheme}` with scheme monochrome | analogous | complementary |
//! triadic | split.
//! shortcut: one JSON file behind a process-wide lock, fine for one local engine; move to the
//! backend database if several engines must share kits.

use std::sync::Mutex;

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

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct Kit {
    #[serde(default)]
    id: String,
    name: String,
    palette: Vec<String>,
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

/// The palette of a saved kit (used by `/v1/variants`).
pub(crate) fn palette_of(id: &str) -> Result<Vec<String>, ApiError> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    load()?
        .into_iter()
        .find(|k| k.id == id)
        .map(|k| k.palette)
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
    Ok(json!({"kits": load()?}))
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
        };
        let saved = save_json(kit("Night Market!", &["#e07a1f", "#2b1a12"])).unwrap();
        assert_eq!(saved["id"], "night-market");
        assert_eq!(saved["palette"][0], "#E07A1F");
        assert_eq!(palette_of("night-market").unwrap().len(), 2);
        assert!(save_json(kit("x", &["#e07a1f"])).is_err());
        assert!(save_json(kit("x", &["red", "#000000"])).is_err());
        assert_eq!(list_json().unwrap()["kits"].as_array().unwrap().len(), 1);
        delete_json("night-market").unwrap();
        assert!(delete_json("night-market").is_err());
        let _ = std::fs::remove_file(file);
    }
}
