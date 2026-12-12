#!/usr/bin/env bash
# Start the whole Motive dev stack in one terminal: Rust engine (8787),
# FastAPI backend (8000) and the Vite dev server (5173). Ctrl+C stops all three.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKEND_DIR="$ROOT/Hackstage backend Freebuff/backend"
ENGINE_DIR="$ROOT/engine"
ENGINE_BIN="$ENGINE_DIR/target/release/engine"
PYTHON="$BACKEND_DIR/.venv/bin/python"
ENGINE_URL="http://127.0.0.1:8787"
BACKEND_URL="http://127.0.0.1:8000"
WEB_URL="http://localhost:5173"
PIDS=()

say() { printf '%s\n' "$*"; }
ok() { printf '  %-8s up   %s\n' "$1" "$2"; }

cleanup() {
  trap - INT TERM EXIT
  if ((${#PIDS[@]})); then
    say ""
    say "Stopping Motive services..."
    for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null || true; done
    wait 2>/dev/null || true
  fi
}
trap cleanup INT TERM EXIT

# Poll a health URL until it answers. Fail fast if the process dies first, so a
# broken service does not sit behind a full timeout.
wait_for() { # url seconds name pid
  local url=$1 seconds=$2 name=$3 pid=$4
  for ((i = 0; i < seconds; i++)); do
    if ! kill -0 "$pid" 2>/dev/null; then
      say "ERROR: $name exited before it became healthy." >&2
      return 1
    fi
    if curl -fsS -o /dev/null -m 2 "$url"; then return 0; fi
    sleep 1
  done
  say "ERROR: $name did not answer $url within ${seconds}s." >&2
  return 1
}

PYTHON_BIN="$(command -v python3 || command -v python || true)"
if [[ -z "$PYTHON_BIN" ]] || ! "$PYTHON_BIN" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)'; then
  say "ERROR: Python 3.11+ is required." >&2
  exit 1
fi
if ! command -v curl >/dev/null 2>&1; then
  say "ERROR: curl is required for the health checks." >&2
  exit 1
fi

# The signing key lives in this process environment only; it is never written
# to .env or any other file, so no secret lands on disk.
export JWT_SECRET_KEY="$("$PYTHON_BIN" -c 'import secrets; print(secrets.token_urlsafe(48))')"

if [[ ! -x "$PYTHON" ]]; then
  say "Creating the backend virtualenv (first run only)..."
  "$PYTHON_BIN" -m venv "$BACKEND_DIR/.venv"
  "$PYTHON" -m pip install --quiet --upgrade pip
  "$PYTHON" -m pip install --quiet -r "$BACKEND_DIR/requirements.txt"
fi

say "Seeding the demo user if it is missing..."
(cd "$BACKEND_DIR" && "$PYTHON" seed.py)

say "Building the Rust engine (release; the first run compiles)..."
(cd "$ENGINE_DIR" && cargo build --release)

# Run the built binary directly, so the PID we stop is the server itself and not
# a cargo parent that can leave the engine listening after Ctrl+C.
say "Starting the Rust engine..."
"$ENGINE_BIN" &
PIDS+=($!)

say "Starting the FastAPI backend..."
(cd "$BACKEND_DIR" && exec "$PYTHON" -m uvicorn app.main:app --port 8000) &
PIDS+=($!)

say "Waiting for the engine..."
wait_for "$ENGINE_URL/health" 60 engine "${PIDS[0]}"
ok engine "$ENGINE_URL"

say "Waiting for the backend..."
wait_for "$BACKEND_URL/health" 60 backend "${PIDS[1]}"
ok backend "$BACKEND_URL"

# Prefer the installed Vite binary: bun/npm wrappers can spawn a child that
# survives the wrapper being stopped.
VITE_BIN="$ROOT/web/node_modules/.bin/vite"
if [[ -x "$VITE_BIN" ]]; then
  (cd "$ROOT/web" && exec "$VITE_BIN" --port 5173 --strictPort) &
elif command -v bun >/dev/null 2>&1; then
  (cd "$ROOT/web" && exec bun run dev -- --port 5173 --strictPort) &
else
  (cd "$ROOT/web" && exec npm run dev -- --port 5173 --strictPort) &
fi
PIDS+=($!)

say "Waiting for the web server..."
wait_for "$WEB_URL" 60 web "${PIDS[2]}"
ok web "$WEB_URL"

say ""
say "Motive is running. Sign in with demo / demo1234. Press Ctrl+C to stop."

# Keep the terminal honest: if any service dies, stop the rest instead of
# leaving a half-running stack behind.
while true; do
  for pid in "${PIDS[@]}"; do
    if ! kill -0 "$pid" 2>/dev/null; then
      say "A Motive service stopped; shutting the rest down." >&2
      exit 1
    fi
  done
  sleep 2
done
