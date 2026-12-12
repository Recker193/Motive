# Smoke test for the Motive engine (Windows).
# Same behaviour as engine/scripts/smoke.sh (Linux).

$ErrorActionPreference = "Stop"

$ROOT = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$ENGINE_DIR = Join-Path $ROOT "engine"
$PORT = if ($env:MOTIVE_PORT) { $env:MOTIVE_PORT } else { "8787" }
$BASE = "http://127.0.0.1:$PORT"
# Tiny 4x4 black PNG for /v1/palette and /v1/filter; /v1/render uses
# engine\fixtures\demo_render.json.
$IMG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAR0lEQVR4Ae3AA6AkWZbG8f937o3IzKdyS2Oubdu2bdu2bdu2bWmMnpZKr54yMyLu+Xa3anqmhztr1a8C5tkInhPBcyJ4TvwjQeABCsxFx0UAAAAASUVORK5CYII='
$TMP = Join-Path ([System.IO.Path]::GetTempPath()) "motive-smoke"
New-Item -ItemType Directory -Force -Path $TMP | Out-Null

$PASS = 0
$FAIL = 0

function Say($msg) { Write-Output $msg }

function Check($ok, $label, $detail) {
  if ($ok) {
    $script:PASS++
    Say "PASS $label"
  } else {
    $script:FAIL++
    Say "FAIL $label $detail"
  }
}

# build
Push-Location $ENGINE_DIR
cargo build --release
$buildOk = ($LASTEXITCODE -eq 0)
Pop-Location
if (-not $buildOk) { Write-Host "FAIL build (cargo build --release)"; exit 1 }

# Refuse if something already answers on the port: we would test that process,
# possibly an old build, instead of the binary we just built.
curl.exe -s -o NUL -m 2 "$BASE/health" 2>$null
if ($LASTEXITCODE -eq 0) { Write-Host "FAIL port $PORT already in use (stop the running engine or set MOTIVE_PORT)"; exit 1 }

$exe = if ($env:OS -eq "Windows_NT") { "engine.exe" } else { "engine" }
$bin = Join-Path $ENGINE_DIR "target/release/$exe"
$proc = Start-Process -FilePath $bin -WorkingDirectory $ENGINE_DIR -PassThru

try {
  # wait for /health (max 10 s)
  $up = $false
  for ($i = 0; $i -lt 100; $i++) {
    $resp = curl.exe -s -o "$TMP\health_body" -w "%{http_code}" "$BASE/health" 2>$null
    if ($resp -eq "200") { $up = $true; break }
    Start-Sleep -Milliseconds 100
  }
  if (-not $up) { throw "server did not answer /health within 10 s" }

  # GET /health
  $code = curl.exe -s -o "$TMP\health_body" -w "%{http_code}" "$BASE/health"
  $body = Get-Content "$TMP\health_body" -Raw
  if ($code -eq "200" -and $body -match '"ok"') {
    Check $true "/health" ""
  } else {
    Check $false "/health" "status=$code"
  }

  # POST /v1/palette
  $json = '{"image":"' + $IMG_B64 + '","count":5}'
  $code = curl.exe -s -o "$TMP\body" -w "%{http_code}" -X POST "$BASE/v1/palette" -H 'Content-Type: application/json' -d $json
  $body = Get-Content "$TMP\body" -Raw
  if ($code -eq "200" -and $body -match '"colors"') {
    Check $true "/v1/palette" ""
  } else {
    Check $false "/v1/palette" "status=$code"
  }

  # POST /v1/filter (every filter name)
  foreach ($f in @("neon", "noir", "warm", "posterize")) {
    $json = '{"image":"' + $IMG_B64 + '","filter":"' + $f + '"}'
    $code = curl.exe -s -o "$TMP\body" -w "%{http_code}" -X POST "$BASE/v1/filter" -H 'Content-Type: application/json' -d $json
    $body = Get-Content "$TMP\body" -Raw
    if ($code -eq "200" -and $body -match '"image"') {
      Check $true "/v1/filter:$f" ""
    } else {
      Check $false "/v1/filter:$f" "status=$code"
    }
  }

  # POST /v1/render with the demo fixture: 1080x1350, neon-filtered image
  # layer, accent rect and the text title.
  $fixture = Join-Path $ENGINE_DIR "fixtures\demo_render.json"
  if (-not (Test-Path $fixture)) {
    Check $false "fixture fixtures\demo_render.json" "missing: $fixture"
    return
  }
  $code = curl.exe -s -o "$TMP\body" -w "%{http_code}" -X POST "$BASE/v1/render" -H 'Content-Type: application/json' --data-binary "@$fixture"
  $body = Get-Content "$TMP\body" -Raw
  if ($code -eq "200" -and $body -match '"image"') {
    Check $true "/v1/render (fixtures\demo_render.json)" ""
  } else {
    Check $false "/v1/render (fixtures\demo_render.json)" "status=$code"
  }

  # write engine\target\smoke\poster.png from the render response image
  if ($body -match '"image":"([^"]*)"') {
    $imgB64 = $Matches[1]
    $imgFile = Join-Path $TMP "poster.b64"
    $outDir = Join-Path $ENGINE_DIR "target\smoke"
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
    $outFile = Join-Path $outDir "poster.png"
    Set-Content -Path $imgFile -Value $imgB64 -NoNewline
    certutil -decode $imgFile $outFile | Out-Null
    if ((Test-Path $outFile) -and (Get-Item $outFile).Length -gt 0) {
      Check $true "poster.png written" ""
    } else {
      Check $false "poster.png written" "decode failed"
    }
  } else {
    Check $false "poster.png written" "no image in render response"
  }

  # POST /v1/animate with the motion fixture -> engine\target\smoke\motion.gif
  $anim = Join-Path $ENGINE_DIR "fixtures\demo_animate.json"
  $code = curl.exe -s -o "$TMP\anim" -w "%{http_code}" -X POST "$BASE/v1/animate" -H 'Content-Type: application/json' --data-binary "@$anim"
  $body = Get-Content "$TMP\anim" -Raw
  $gifOk = $false
  if ($code -eq "200" -and $body -match '"image":"([^"]*)"') {
    $gifB64 = Join-Path $TMP "motion.b64"
    $gifFile = Join-Path $ENGINE_DIR "target\smoke\motion.gif"
    Set-Content -Path $gifB64 -Value $Matches[1] -NoNewline
    certutil -decode $gifB64 $gifFile | Out-Null
    $head = [System.IO.File]::ReadAllBytes($gifFile)[0..5]
    $gifOk = ([System.Text.Encoding]::ASCII.GetString($head) -eq "GIF89a")
  }
  if ($gifOk) {
    Check $true "/v1/animate (fixtures\demo_animate.json) -> motion.gif" ""
  } else {
    Check $false "/v1/animate (fixtures\demo_animate.json) -> motion.gif" "status=$code"
  }
}
finally {
  if ($proc -and -not $proc.HasExited) {
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  }
}

Say ""
Say "PASS: $PASS  FAIL: $FAIL"
if ($FAIL -ne 0) { exit 1 }
