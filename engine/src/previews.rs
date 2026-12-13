//! Live previews from other apps. A bridge (a script or extension inside Krita, Inkscape,
//! DaVinci Resolve, ...) pushes the current picture to `POST /v1/previews {app, name, image}`
//! and the creative suite shows it. The engine listens on loopback only. Newest first, at most
//! `MAX` kept in memory; pushing the same `app` + `name` again replaces that entry, so a bridge
//! can update one live view. shortcut: memory only, lost on restart; add a disk cache if
//! previews must survive.

use std::{
    collections::VecDeque,
    sync::{
        Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};

use axum::{
    Json,
    body::Body,
    extract::{Path, rejection::JsonRejection},
    http::{HeaderValue, Response, StatusCode, header},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{ApiError, decode_base64_image, encode_png_base64, map_json_rejection};

const MAX: usize = 12;

struct Preview {
    id: u64,
    app: String,
    name: String,
    width: u32,
    height: u32,
    at: u64,
    png: Vec<u8>,
}

static STORE: Mutex<VecDeque<Preview>> = Mutex::new(VecDeque::new());
static NEXT: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Deserialize)]
pub(crate) struct PushRequest {
    app: String,
    #[serde(default)]
    name: String,
    /// Base64 PNG, JPEG or WebP, up to 4096 px a side.
    image: String,
}

fn bad(m: impl Into<String>) -> ApiError {
    ApiError::new(StatusCode::UNPROCESSABLE_ENTITY, "INVALID_INPUT", m)
}

fn view(p: &Preview) -> Value {
    json!({"id": p.id, "app": p.app, "name": p.name, "width": p.width, "height": p.height, "at": p.at})
}

pub(crate) fn push_json(req: &PushRequest) -> Result<Value, ApiError> {
    let app = req.app.trim().to_lowercase();
    if app.is_empty()
        || app.len() > 24
        || !app
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(bad("app must be 1-24 letters, digits, - or _"));
    }
    let name: String = req
        .name
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .collect();
    if name.chars().count() > 60 {
        return Err(bad("name must be at most 60 characters"));
    }
    let name = if name.is_empty() {
        "current view".to_string()
    } else {
        name
    };
    let img = decode_base64_image(&req.image, "image", StatusCode::UNPROCESSABLE_ENTITY)?;
    let png = STANDARD
        .decode(encode_png_base64(&img)?)
        .map_err(|e| bad(format!("re-encode failed: {e}")))?;
    let p = Preview {
        id: NEXT.fetch_add(1, Ordering::Relaxed),
        app,
        name,
        width: img.width(),
        height: img.height(),
        at: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_secs()),
        png,
    };
    let out = view(&p);
    let mut store = STORE.lock().unwrap_or_else(|e| e.into_inner());
    store.retain(|q| !(q.app == p.app && q.name == p.name));
    store.push_front(p);
    store.truncate(MAX);
    Ok(out)
}

pub(crate) fn list_json() -> Value {
    let store = STORE.lock().unwrap_or_else(|e| e.into_inner());
    json!({"previews": store.iter().map(view).collect::<Vec<_>>()})
}

pub(crate) fn clear_json() -> Value {
    STORE.lock().unwrap_or_else(|e| e.into_inner()).clear();
    json!({"cleared": true})
}

pub(crate) async fn push(
    p: Result<Json<PushRequest>, JsonRejection>,
) -> Result<Json<Value>, ApiError> {
    let Json(req) = p.map_err(map_json_rejection)?;
    tokio::task::spawn_blocking(move || push_json(&req))
        .await
        .map_err(|e| {
            ApiError::new(
                StatusCode::INTERNAL_SERVER_ERROR,
                "RENDER_ERROR",
                e.to_string(),
            )
        })?
        .map(Json)
}

pub(crate) async fn list() -> Json<Value> {
    Json(list_json())
}

pub(crate) async fn clear() -> Json<Value> {
    Json(clear_json())
}

pub(crate) async fn image(Path(id): Path<u64>) -> Result<Response<Body>, ApiError> {
    let png = STORE
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .iter()
        .find(|p| p.id == id)
        .map(|p| p.png.clone())
        .ok_or_else(|| ApiError::new(StatusCode::NOT_FOUND, "NOT_FOUND", "no such preview"))?;
    let mut res = Response::new(Body::from(png));
    res.headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static("image/png"));
    res.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(res)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageFormat, RgbaImage};

    fn png_b64(w: u32, h: u32) -> String {
        let mut buf = std::io::Cursor::new(Vec::new());
        RgbaImage::new(w, h)
            .write_to(&mut buf, ImageFormat::Png)
            .unwrap();
        STANDARD.encode(buf.into_inner())
    }
    fn push(app: &str, name: &str, image: String) -> Result<Value, ApiError> {
        push_json(&PushRequest {
            app: app.into(),
            name: name.into(),
            image,
        })
    }

    #[test]
    fn push_replaces_same_view_caps_the_store_and_rejects_bad_input() {
        clear_json();
        let first = push("Krita", "doc", png_b64(4, 3)).unwrap();
        assert_eq!(
            (first["app"].as_str(), first["width"].as_u64()),
            (Some("krita"), Some(4))
        );
        push("krita", "doc", png_b64(8, 8)).unwrap();
        assert_eq!(
            list_json()["previews"].as_array().unwrap().len(),
            1,
            "same app+name replaces"
        );
        for i in 0..MAX + 3 {
            push("resolve", &format!("frame {i}"), png_b64(2, 2)).unwrap();
        }
        let l = list_json();
        let items = l["previews"].as_array().unwrap();
        assert_eq!(items.len(), MAX);
        assert_eq!(
            items[0]["name"],
            format!("frame {}", MAX + 2),
            "newest first"
        );
        assert!(push("bad app!", "", png_b64(1, 1)).is_err());
        assert!(push("krita", "", "not base64!!".into()).is_err());
        assert!(push("krita", &"x".repeat(61), png_b64(1, 1)).is_err());
        clear_json();
        assert!(list_json()["previews"].as_array().unwrap().is_empty());
    }
}
