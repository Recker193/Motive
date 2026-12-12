# Start the whole Motive dev stack in one terminal: Rust engine (8787),
# FastAPI backend (8000) and the Vite dev server (5173). Ctrl+C stops all three.
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $Root "Hackstage backend Freebuff/backend"
$EngineDir = Join-Path $Root "engine"
$EngineExe = Join-Path $EngineDir "target/release/engine.exe"
$Python = Join-Path $BackendDir ".venv/Scripts/python.exe"
$EngineUrl = "http://127.0.0.1:8787"
$BackendUrl = "http://127.0.0.1:8000"
$WebUrl = "http://localhost:5173"
$Processes = @()

function Wait-ForHealth([string]$Url, [int]$Seconds, [string]$Name, $Process) {
    for ($i = 0; $i -lt $Seconds; $i++) {
        if ($Process -and $Process.HasExited) {
            throw "$Name exited before it became healthy."
        }
        try {
            Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri $Url | Out-Null
            return
        } catch {
            Start-Sleep -Seconds 1
        }
    }
    throw "$Name did not answer $Url within ${Seconds}s."
}

# The signing key lives in this process environment only; it is never written
# to .env or any other file, so no secret lands on disk.
$bytes = New-Object byte[] 48
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
$env:JWT_SECRET_KEY = [Convert]::ToBase64String($bytes)

if (-not (Test-Path $Python)) {
    Write-Host "Creating the backend virtualenv (first run only)..."
    python -m venv (Join-Path $BackendDir ".venv")
    & $Python -m pip install --quiet --upgrade pip
    & $Python -m pip install --quiet -r (Join-Path $BackendDir "requirements.txt")
}

Write-Host "Seeding the demo user if it is missing..."
Push-Location $BackendDir
try { & $Python seed.py } finally { Pop-Location }

Write-Host "Building the Rust engine (release; the first run compiles)..."
Push-Location $EngineDir
try { & cargo build --release } finally { Pop-Location }

try {
    # Run the built binary directly, so the PID we stop is the server itself.
    Write-Host "Starting the Rust engine..."
    $engine = Start-Process -FilePath $EngineExe -PassThru -NoNewWindow
    $Processes += $engine

    Write-Host "Starting the FastAPI backend..."
    $backend = Start-Process -FilePath $Python `
        -ArgumentList "-m", "uvicorn", "app.main:app", "--port", "8000" `
        -WorkingDirectory $BackendDir -PassThru -NoNewWindow
    $Processes += $backend

    Write-Host "Waiting for the engine..."
    Wait-ForHealth "$EngineUrl/health" 60 "engine" $engine
    Write-Host ("  {0,-8} up   {1}" -f "engine", $EngineUrl)

    Write-Host "Waiting for the backend..."
    Wait-ForHealth "$BackendUrl/health" 60 "backend" $backend
    Write-Host ("  {0,-8} up   {1}" -f "backend", $BackendUrl)

    # Prefer the installed Vite binary: bun/npm wrappers can spawn a child that
    # survives the wrapper being stopped.
    $vite = Join-Path $Root "web/node_modules/.bin/vite.cmd"
    if (Test-Path $vite) {
        $web = Start-Process -FilePath $vite `
            -ArgumentList "--port", "5173", "--strictPort" `
            -WorkingDirectory (Join-Path $Root "web") -PassThru -NoNewWindow
    } elseif (Get-Command bun -ErrorAction SilentlyContinue) {
        $web = Start-Process -FilePath "bun" `
            -ArgumentList "run", "dev", "--", "--port", "5173", "--strictPort" `
            -WorkingDirectory (Join-Path $Root "web") -PassThru -NoNewWindow
    } else {
        $web = Start-Process -FilePath "npm" `
            -ArgumentList "run", "dev", "--", "--port", "5173", "--strictPort" `
            -WorkingDirectory (Join-Path $Root "web") -PassThru -NoNewWindow
    }
    $Processes += $web

    Write-Host "Waiting for the web server..."
    Wait-ForHealth $WebUrl 60 "web" $web
    Write-Host ("  {0,-8} up   {1}" -f "web", $WebUrl)

    Write-Host ""
    Write-Host "Motive is running. Sign in with demo / demo1234. Press Ctrl+C to stop."

    # Keep the terminal honest: if any service dies, stop the rest instead of
    # leaving a half-running stack behind.
    while ($true) {
        foreach ($process in $Processes) {
            if ($process.HasExited) {
                throw "A Motive service stopped; shutting the rest down."
            }
        }
        Start-Sleep -Seconds 2
    }
} finally {
    Write-Host ""
    Write-Host "Stopping Motive services..."
    foreach ($process in $Processes) {
        if ($process -and -not $process.HasExited) {
            # /T stops the whole tree, so no child server keeps a port open.
            & taskkill /PID $process.Id /T /F 2>$null | Out-Null
        }
    }
}
