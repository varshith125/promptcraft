# Starts the PromptCraft backend and frontend in two new PowerShell windows.
# Run from anywhere:  powershell -ExecutionPolicy Bypass -File C:\Users\varsh\-ai-prompt-manager\start-app.ps1

$root = $PSScriptRoot
$backend = Join-Path $root "BACKEND"
$client = Join-Path $root "CLIENT"

# 1. Start PostgreSQL (Docker Desktop must be running)
Write-Host "Starting PostgreSQL (docker compose)..."
Push-Location $root
docker compose up -d --wait
if ($LASTEXITCODE -ne 0) {
    Write-Host "Could not start PostgreSQL. Open Docker Desktop, wait until it says 'Engine running', then run this script again." -ForegroundColor Red
    Pop-Location; exit 1
}
Pop-Location

if (-not (Test-Path (Join-Path $client "node_modules"))) {
    Write-Host "Installing frontend packages (first run only)..."
    Push-Location $client; npm install; Pop-Location
}

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$backend'; python manage.py migrate; python manage.py runserver"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$client'; npm run dev"

Write-Host ""
Write-Host "Database: PostgreSQL on 127.0.0.1:5432 (Docker container promptcraft-db)"
Write-Host "Backend : http://127.0.0.1:8000  (window 1)"
Write-Host "Frontend: http://localhost:5173  (window 2)"
Write-Host "Opening the app in your browser..."
Start-Sleep -Seconds 4
Start-Process "http://localhost:5173"
