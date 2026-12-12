use std::net::SocketAddr;

use engine::app;

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("MOTIVE_PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(8787);
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .unwrap_or_else(|e| {
            eprintln!("failed to bind {addr}: {e}");
            std::process::exit(1);
        });

    eprintln!("motive engine listening on http://{addr}");
    axum::serve(listener, app()).await.unwrap_or_else(|e| {
        eprintln!("server error: {e}");
        std::process::exit(1);
    });
}
