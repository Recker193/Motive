use std::net::SocketAddr;

use engine::{app, public_app};

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("MOTIVE_PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(8787);
    // Loopback unless MOTIVE_BIND says otherwise (a hosted engine, e.g. in a container).
    let ip: std::net::IpAddr = std::env::var("MOTIVE_BIND")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or_else(|| [127, 0, 0, 1].into());
    let addr = SocketAddr::from((ip, port));
    let router = if ip.is_loopback() {
        app()
    } else {
        public_app()
    };
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .unwrap_or_else(|e| {
            eprintln!("failed to bind {addr}: {e}");
            std::process::exit(1);
        });

    eprintln!("motive engine listening on http://{addr}");
    axum::serve(listener, router).await.unwrap_or_else(|e| {
        eprintln!("server error: {e}");
        std::process::exit(1);
    });
}
