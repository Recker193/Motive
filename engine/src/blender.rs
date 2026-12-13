//! Client for the Motive Bridge, the add-on that runs inside the user's Blender
//! session (`blender/motive_bridge.py`). Used by the MCP server so an agent can drive
//! Blender with the same fixed operations the web app uses.
//!
//! Safety: the target is always `127.0.0.1` (the port is configurable, the host is not,
//! so a tool call can never be pointed at another machine). The token comes from
//! `MOTIVE_BLENDER_TOKEN`, never from tool arguments, and is never echoed in errors.
//! Plain HTTP/1.1 over `std::net`: no extra dependency for a loopback call.

use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpStream};
use std::time::Duration;

use serde_json::Value;

const DEFAULT_PORT: u16 = 8788;
const MAX_RESPONSE: u64 = 64 * 1024 * 1024;

#[derive(Debug)]
pub struct Bridge {
    port: u16,
    token: Option<String>,
}

impl Bridge {
    /// An unauthenticated loopback client for another local service (the running engine).
    pub fn local(port: u16) -> Self {
        Bridge { port, token: None }
    }

    /// `MOTIVE_BLENDER_PORT` (default 8788) and `MOTIVE_BLENDER_TOKEN` (from Blender's
    /// N-panel > Motive).
    pub fn from_env() -> Result<Self, String> {
        let port = match std::env::var("MOTIVE_BLENDER_PORT") {
            Ok(v) => v
                .parse::<u16>()
                .ok()
                .filter(|p| *p != 0)
                .ok_or("MOTIVE_BLENDER_PORT must be a port number")?,
            Err(_) => DEFAULT_PORT,
        };
        let token = std::env::var("MOTIVE_BLENDER_TOKEN")
            .ok()
            .filter(|t| !t.is_empty());
        // A header value must not be able to carry extra lines.
        if token
            .as_deref()
            .is_some_and(|t| !t.bytes().all(|b| b.is_ascii_graphic()))
        {
            return Err("MOTIVE_BLENDER_TOKEN contains characters that are not allowed".into());
        }
        Ok(Self { port, token })
    }

    /// One request, one response (`Connection: close`). `authed` endpoints need the token.
    pub fn request(
        &self,
        method: &str,
        path: &str,
        body: Option<&Value>,
        authed: bool,
    ) -> Result<(u16, Value), String> {
        if authed && self.token.is_none() {
            return Err("MOTIVE_BLENDER_TOKEN is not set. In Blender open the N-panel > Motive, \
                        click Start, copy the token, and set it in the environment of this MCP server."
                .into());
        }
        let addr = SocketAddr::from((Ipv4Addr::LOCALHOST, self.port));
        let mut stream =
            TcpStream::connect_timeout(&addr, Duration::from_secs(3)).map_err(|e| {
                format!(
                    "cannot reach the Motive Bridge on 127.0.0.1:{} ({e}). In Blender enable the \
                     Motive Bridge add-on and click Start.",
                    self.port
                )
            })?;
        // A full render can take a while; everything else answers at once.
        let _ = stream.set_read_timeout(Some(Duration::from_secs(120)));
        let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

        let payload = body.map(Value::to_string).unwrap_or_default();
        let mut head = format!(
            "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\nAccept: application/json\r\n",
            self.port
        );
        if authed && let Some(token) = &self.token {
            head.push_str(&format!("X-Motive-Token: {token}\r\n"));
        }
        if body.is_some() {
            head.push_str(&format!(
                "Content-Type: application/json\r\nContent-Length: {}\r\n",
                payload.len()
            ));
        }
        head.push_str("\r\n");
        stream
            .write_all(head.as_bytes())
            .and_then(|_| stream.write_all(payload.as_bytes()))
            .map_err(|e| format!("could not send to the Motive Bridge: {e}"))?;

        let mut raw = Vec::new();
        stream
            .take(MAX_RESPONSE + 1)
            .read_to_end(&mut raw)
            .map_err(|e| format!("the Motive Bridge did not answer: {e}"))?;
        if raw.len() as u64 > MAX_RESPONSE {
            return Err("the Motive Bridge response is larger than 64 MB".into());
        }
        parse_response(&raw)
    }
}

fn parse_response(raw: &[u8]) -> Result<(u16, Value), String> {
    let split = raw
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .ok_or("malformed response from the Motive Bridge")?;
    let head = String::from_utf8_lossy(&raw[..split]);
    let status = head
        .lines()
        .next()
        .and_then(|l| l.split_whitespace().nth(1))
        .and_then(|s| s.parse::<u16>().ok())
        .ok_or("malformed status line from the Motive Bridge")?;
    let body = serde_json::from_slice(&raw[split + 4..]).unwrap_or(Value::Null);
    Ok((status, body))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_status_and_json_body() {
        let raw =
            b"HTTP/1.0 403 Forbidden\r\nContent-Type: application/json\r\n\r\n{\"error\":\"no\"}";
        let (status, body) = parse_response(raw).unwrap();
        assert_eq!(status, 403);
        assert_eq!(body["error"], "no");
    }

    #[test]
    fn rejects_garbage() {
        assert!(parse_response(b"nonsense").is_err());
        assert!(parse_response(b"HTTP/1.1 abc\r\n\r\n").is_err());
    }
}
