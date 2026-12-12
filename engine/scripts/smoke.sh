#!/usr/bin/env bash
# Smoke test for the Motive engine (Linux).
#
# Mirrors engine/scripts/smoke.ps1 (Windows). Uses only curl (plus base64)
# for HTTP and base64 decoding; no jq or python.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENGINE_DIR="$ROOT/engine"
PORT="${MOTIVE_PORT:-8787}"
BASE="http://127.0.0.1:${PORT}"

# Tiny base64 PNG (4x4, solid black) used for /v1/palette and /v1/filter.
# /v1/render uses the demo fixture in engine/fixtures/demo_render.json.
IMG_B64='iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAR0lEQVR4Ae3AA6AkWZbG8f937o3IzKdyS2Oubdu2bdu2bdu2bWmMnpZKr54yMyLu+Xa3anqmhztr1a8C5tkInhPBcyJ4TvwjQeABCsxFx0UAAAAASUVORK5CYII='

TMP="$(mktemp -d)"
SRV=""

say() { printf '%s\n' "$*"; }
PASS=0
FAIL=0

check() {
  # check <0|1> <label> <detail>
  if [ "$1" = "0" ]; then
    PASS=$((PASS+1))
    say "PASS $2"
  else
    FAIL=$((FAIL+1))
    say "FAIL $2 ($3)"
  fi
}

cleanup() {
  if [ -n "$SRV" ]; then
    kill "$SRV" 2>/dev/null
    wait "$SRV" 2>/dev/null
  fi
}
trap cleanup EXIT

# --- build release ---------------------------------------------------------
if ! (cd "$ENGINE_DIR" && cargo build --release); then
  say "FAIL build (cargo build --release)"
  exit 1
fi

# --- start server ----------------------------------------------------------
# Refuse if something already answers on the port: we would test that process,
# possibly an old build, instead of the binary we just built.
if curl -s -o /dev/null -m 2 "$BASE/health"; then
  say "FAIL port $PORT already in use (stop the running engine or set MOTIVE_PORT)"
  exit 1
fi
mkdir -p "$ENGINE_DIR/target/smoke"
MOTIVE_PORT="$PORT" "$ENGINE_DIR/target/release/engine" > "$TMP/server.log" 2>&1 &
SRV=$!

# wait for /health (max 10 s)
up=0
for _ in $(seq 1 100); do
  if curl -s -o /dev/null "$BASE/health"; then up=1; break; fi
  sleep 0.1
done
if [ "$up" != "1" ]; then
  say "FAIL server did not answer /health within 10 s"
  exit 1
fi

# helper: POST JSON; writes the response body to $TMP/body and prints the
# HTTP status code.
post() {
  local uri="$1"
  local data="$2"
  curl -s -o "$TMP/body" -w '%{http_code}' -X POST "$BASE$uri" \
    -H 'Content-Type: application/json' -d "$data"
}

# --- GET /health -----------------------------------------------------------
code="$(curl -s -o "$TMP/health_body" -w '%{http_code}' "$BASE/health")"
if [ "$code" = "200" ] && grep -q '"ok"' "$TMP/health_body"; then
  check 0 "/health" ""
else
  check 1 "/health" "status=$code"
fi

# --- POST /v1/palette ------------------------------------------------------
code="$(post /v1/palette "{\"image\":\"$IMG_B64\",\"count\":5}")"
if [ "$code" = "200" ] && grep -q '"colors"' "$TMP/body"; then
  check 0 "/v1/palette" ""
else
  check 1 "/v1/palette" "status=$code"
fi

# --- POST /v1/filter (every filter name) ----------------------------------
for f in neon noir warm posterize; do
  code="$(post /v1/filter "{\"image\":\"$IMG_B64\",\"filter\":\"$f\"}")"
  if [ "$code" = "200" ] && grep -q '"image"' "$TMP/body"; then
    check 0 "/v1/filter:$f" ""
  else
    check 1 "/v1/filter:$f" "status=$code"
  fi
done

# --- POST /v1/render with the demo fixture --------------------------------
# 1080x1350: neon-filtered image layer, accent rect and the text title.
FIXTURE="$ENGINE_DIR/fixtures/demo_render.json"
if [ ! -f "$FIXTURE" ]; then
  say "FAIL fixture missing: $FIXTURE"
  exit 1
fi
code="$(curl -s -o "$TMP/body" -w '%{http_code}' -X POST "$BASE/v1/render" \
  -H 'Content-Type: application/json' --data-binary @"$FIXTURE")"
if [ "$code" = "200" ] && grep -q '"image"' "$TMP/body"; then
  check 0 "/v1/render (fixtures/demo_render.json)" ""
else
  check 1 "/v1/render (fixtures/demo_render.json)" "status=$code"
fi

# write engine/target/smoke/poster.png from the render response image
img="$(sed -n 's/.*"image":"\([^"]*\)".*/\1/p' "$TMP/body")"
if [ -n "$img" ]; then
  if printf '%s' "$img" | base64 -d > "$ENGINE_DIR/target/smoke/poster.png" 2>/dev/null && [ -s "$ENGINE_DIR/target/smoke/poster.png" ]; then
    check 0 "poster.png written" ""
  else
    check 1 "poster.png written" "decode failed"
  fi
else
  check 1 "poster.png written" "no image in render response"
fi

# --- POST /v1/animate with the motion fixture -------------------------------
ANIM="$ENGINE_DIR/fixtures/demo_animate.json"
code="$(curl -s -o "$TMP/anim" -w '%{http_code}' -X POST "$BASE/v1/animate" \
  -H 'Content-Type: application/json' --data-binary @"$ANIM")"
anim="$(sed -n 's/.*"image":"\([^"]*\)".*/\1/p' "$TMP/anim")"
if [ "$code" = "200" ] && [ -n "$anim" ] && printf '%s' "$anim" | base64 -d > "$ENGINE_DIR/target/smoke/motion.gif" 2>/dev/null \
   && [ "$(head -c 6 "$ENGINE_DIR/target/smoke/motion.gif")" = "GIF89a" ]; then
  check 0 "/v1/animate (fixtures/demo_animate.json) -> motion.gif" ""
else
  check 1 "/v1/animate (fixtures/demo_animate.json) -> motion.gif" "status=$code"
fi

# summary
say ""
say "PASS: $PASS  FAIL: $FAIL"
if [ "$FAIL" -ne 0 ]; then
  exit 1
fi
