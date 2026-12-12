//! Plugin registry + outbound webhooks. The operator lists plugins in a JSON file
//! (`$MOTIVE_PLUGINS`, default `./plugins.json`): `[{"id","name","description","webhook"}]`.
//! `GET /v1/plugins` lists them; `POST /v1/plugins/{id}/send` renders a poster and POSTs
//! it as JSON to that plugin's webhook. Requests never carry a URL, only a plugin id,
//! so callers cannot aim the engine at arbitrary hosts (no SSRF).
//! shortcut: webhooks are plain `http://` (no TLS crate); point them at a local relay
//! (n8n, a small proxy) for https services, or add rustls when a hosted target is needed.

use std::time::Duration;

use axum::{
    Json,
    extract::{Path, rejection::JsonRejection},
    http::StatusCode,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpStream,
    time::timeout,
};

use crate::{
    ApiError, RenderRequest, compose, encode_png_base64, map_json_rejection,
    validate_render_request,
};

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct Plugin {
    id: String,
    name: String,
    #[serde(default)]
    description: String,
    /// `http://host[:port]/path`. Never shown by the list route (may hold a secret path).
    #[serde(skip_serializing)]
    webhook: String,
}

fn load() -> Result<Vec<Plugin>, ApiError> {
    let path = std::env::var("MOTIVE_PLUGINS").unwrap_or_else(|_| "plugins.json".into());
    let text = match std::fs::read_to_string(&path) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(config_error(format!("cannot read {path}: {e}"))),
    };
    let plugins: Vec<Plugin> =
        serde_json::from_str(&text).map_err(|e| config_error(format!("{path} is invalid: {e}")))?;
    for p in &plugins {
        split_url(&p.webhook).map_err(|m| config_error(format!("plugin {}: {m}", p.id)))?;
    }
    Ok(plugins)
}

fn config_error(m: String) -> ApiError {
    ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "PLUGIN_CONFIG_ERROR", m)
}

/// `http://host:port/path` -> ("host:port", "/path").
fn split_url(url: &str) -> Result<(String, String), String> {
    let rest = url
        .strip_prefix("http://")
        .ok_or("webhook must start with http://")?;
    let (host, path) = rest
        .split_once('/')
        .map_or((rest, "/".to_string()), |(h, p)| (h, format!("/{p}")));
    if host.is_empty() || host.contains(['@', ' ']) {
        return Err("webhook host is empty or malformed".into());
    }
    let addr = if host.contains(':') {
        host.to_string()
    } else {
        format!("{host}:80")
    };
    Ok((addr, path))
}

pub(crate) fn list_json() -> Result<serde_json::Value, ApiError> {
    Ok(json!({ "plugins": load()? }))
}

pub(crate) async fn list() -> Result<Json<serde_json::Value>, ApiError> {
    list_json().map(Json)
}

/// Blocking entry for the MCP server, which has no async runtime of its own.
pub(crate) fn send_blocking(id: &str, req: SendRequest) -> Result<serde_json::Value, ApiError> {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|e| config_error(format!("runtime failed: {e}")))?
        .block_on(deliver(id, req))
}

#[derive(Debug, Deserialize)]
pub(crate) struct SendRequest {
    render: RenderRequest,
}

pub(crate) async fn send(
    Path(id): Path<String>,
    payload: Result<Json<SendRequest>, JsonRejection>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let Json(req) = payload.map_err(map_json_rejection)?;
    deliver(&id, req).await.map(Json)
}

async fn deliver(id: &str, req: SendRequest) -> Result<serde_json::Value, ApiError> {
    let plugin = load()?.into_iter().find(|p| p.id == id).ok_or_else(|| {
        ApiError::new(
            StatusCode::NOT_FOUND,
            "PLUGIN_NOT_FOUND",
            format!("no plugin with id {id:?}"),
        )
    })?;
    validate_render_request(&req.render)?;
    let render = req.render;
    let image = tokio::task::spawn_blocking(move || -> Result<_, ApiError> {
        Ok((
            encode_png_base64(&compose(&render)?)?,
            render.width,
            render.height,
        ))
    })
    .await
    .map_err(|e| config_error(format!("render task failed: {e}")))??;
    let body = json!({"plugin": plugin.id, "event": "render", "image": image.0, "width": image.1, "height": image.2});
    let status = post(&plugin.webhook, &body.to_string())
        .await
        .map_err(|m| {
            ApiError::new(StatusCode::BAD_GATEWAY, "WEBHOOK_FAILED", m)
                .with_details(json!({"plugin": plugin.id}))
        })?;
    Ok(json!({"plugin": plugin.id, "delivered": true, "status": status}))
}

/// POST `body` as JSON; Ok(status) for any 2xx, Err for connect/timeout/non-2xx.
async fn post(url: &str, body: &str) -> Result<u16, String> {
    let (addr, path) = split_url(url)?;
    let host = addr.rsplit_once(':').map_or(addr.as_str(), |(h, _)| h);
    let req = format!(
        "POST {path} HTTP/1.1\r\nHost: {host}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let io = async {
        let mut s = TcpStream::connect(&addr)
            .await
            .map_err(|e| format!("connect failed: {e}"))?;
        s.write_all(req.as_bytes())
            .await
            .map_err(|e| format!("write failed: {e}"))?;
        let mut head = [0u8; 32];
        let n = s
            .read(&mut head)
            .await
            .map_err(|e| format!("read failed: {e}"))?;
        let line = String::from_utf8_lossy(&head[..n]);
        line.split(' ')
            .nth(1)
            .and_then(|c| c.parse::<u16>().ok())
            .ok_or_else(|| "bad HTTP response".to_string())
    };
    let status = timeout(Duration::from_secs(5), io)
        .await
        .map_err(|_| "webhook timed out after 5 s".to_string())??;
    if (200..300).contains(&status) {
        Ok(status)
    } else {
        Err(format!("webhook answered {status}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::net::TcpListener;

    #[test]
    fn url_split_and_rejects() {
        assert_eq!(
            split_url("http://localhost:5678/hook/a").unwrap(),
            ("localhost:5678".into(), "/hook/a".into())
        );
        assert_eq!(
            split_url("http://example.com").unwrap(),
            ("example.com:80".into(), "/".into())
        );
        assert!(split_url("https://example.com").is_err());
        assert!(split_url("http://u@evil.com/").is_err());
    }

    #[tokio::test]
    async fn post_delivers_json_and_reports_non_2xx() {
        for (reply, ok) in [("200 OK", true), ("500 Oops", false)] {
            let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let port = l.local_addr().unwrap().port();
            let srv = tokio::spawn(async move {
                let (mut s, _) = l.accept().await.unwrap();
                let mut buf = vec![0u8; 4096];
                let n = s.read(&mut buf).await.unwrap();
                s.write_all(format!("HTTP/1.1 {reply}\r\nContent-Length: 0\r\n\r\n").as_bytes())
                    .await
                    .unwrap();
                String::from_utf8_lossy(&buf[..n]).to_string()
            });
            let r = post(&format!("http://127.0.0.1:{port}/in"), r#"{"a":1}"#).await;
            assert_eq!(r.is_ok(), ok);
            let got = srv.await.unwrap();
            assert!(got.starts_with("POST /in HTTP/1.1") && got.ends_with(r#"{"a":1}"#));
        }
    }
}
