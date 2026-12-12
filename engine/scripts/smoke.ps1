# Smoke test for the Motive engine (Windows).
# Same behaviour as engine/scripts/smoke.sh (Linux).

$ErrorActionPreference = "Stop"

$ROOT = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$ENGINE_DIR = Join-Path $ROOT "engine"
$PORT = if ($env:MOTIVE_PORT) { $env:MOTIVE_PORT } else { "8787" }
$BASE = "http://127.0.0.1:$PORT"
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
Pop-Location

$bin = Join-Path $ENGINE_DIR "target/release/engine"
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

  # POST /v1/render with one image layer, one rect, and a text layer.
  # The text layer is skipped when the endpoint answers 422 NOT_IMPLEMENTED.
  $renderWithText = '{"width":1080,"height":1350,"background":"#1b1f3a","layers":[{"type":"image","image":"' + $IMG_B64 + '","x":0,"y":0,"w":540,"h":675},{"type":"shape","shape":"rect","x":100,"y":100,"w":200,"h":100,"color":"#ff3366"},{"type":"text","text":"Hi","x":10,"y":10,"size":24,"color":"#ffffff"}]}'
  $renderNoText = '{"width":1080,"height":1350,"background":"#1b1f3a","layers":[{"type":"image","image":"' + $IMG_B64 + '","x":0,"y":0,"w":540,"h":675},{"type":"shape","shape":"rect","x":100,"y":100,"w":200,"h":100,"color":"#ff3366"}]}'

  $code = curl.exe -s -o "$TMP\body" -w "%{http_code}" -X POST "$BASE/v1/render" -H 'Content-Type: application/json' -d $renderWithText
  $body = Get-Content "$TMP\body" -Raw
  if ($code -eq "422" -and $body -match 'NOT_IMPLEMENTED') {
    # text layer not implemented: skip it and retry
    $code = curl.exe -s -o "$TMP\body" -w "%{http_code}" -X POST "$BASE/v1/render" -H 'Content-Type: application/json' -d $renderNoText
    $body = Get-Content "$TMP\body" -Raw
  }
  if ($code -eq "200" -and $body -match '"image"') {
    Check $true "/v1/render (image+rect; text layer skipped)" ""
  } else {
    Check $false "/v1/render (image+rect; text layer skipped)" "status=$code"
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
    if (Test-Path $outFile -and (Get-Item $outFile).Length -gt 0) {
      Check $true "poster.png written" ""
    } else {
      Check $false "poster.png written" "decode failed"
    }
  } else {
    Check $false "poster.png written" "no image in render response"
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
