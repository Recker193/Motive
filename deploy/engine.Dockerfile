# Hosted Rust engine (Fly.io). Build from the repo root: docker build -f deploy/engine.Dockerfile .
FROM rust:1-slim AS build
WORKDIR /src
COPY engine/ engine/
RUN cd engine && cargo build --release --locked --bin engine

FROM debian:bookworm-slim
RUN useradd --system --uid 10001 motive
COPY --from=build /src/engine/target/release/engine /usr/local/bin/engine
USER motive
# Not loopback, so the engine serves only its stateless routes (see engine/src/lib.rs public_app).
ENV MOTIVE_BIND=0.0.0.0 MOTIVE_PORT=8080
EXPOSE 8080
CMD ["engine"]
