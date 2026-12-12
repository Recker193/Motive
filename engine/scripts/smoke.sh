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

# Tiny base64 PNG (4x4, solid black) used for /v1/palette, /v1/filter and
# the image layer of the render request.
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

# --- POST /v1/render with one image layer, one rect, and a text layer ----
# The text layer is skipped when the endpoint answers 422 NOT_IMPLEMENTED.
RENDER_WITH_TEXT='{"width":1080,"height":1350,"background":"#1b1f3a","layers":[{"type":"image","image":"'"$IMG_B64"'","x":0,"y":0,"w":540,"h":675},{"type":"shape","shape":"rect","x":100,"y":100,"w":200,"h":100,"color":"#ff3366"},{"type":"text","text":"Hi","x":10,"y":10,"size":24,"color":"#ffffff"}]}'
RENDER_NO_TEXT='{"width":1080,"height":1350,"background":"#1b1f3a","layers":[{"type":"image","image":"'"$IMG_B64"'","x":0,"y":0,"w":540,"h":675},{"type":"shape","shape":"rect","x":100,"y":100,"w":200,"h":100,"color":"#ff3366"}]}'

code="$(post /v1/render "$RENDER_WITH_TEXT")"
if [ "$code" = "422" ] && grep -q 'NOT_IMPLEMENTED' "$TMP/body"; then
  # text layer not implemented: skip it and retry
  code="$(post /v1/render "$RENDER_NO_TEXT")"
fi
if [ "$code" = "200" ] && grep -q '"image"' "$TMP/body"; then
  check 0 "/v1/render (image+rect; text layer skipped)" ""
else
  check 1 "/v1/render (image+rect; text layer skipped)" "status=$code"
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

# summary
say ""
say "PASS: $PASS  FAIL: $FAIL"
if [ "$FAIL" -ne 0 ]; then
  exit 1
fi
