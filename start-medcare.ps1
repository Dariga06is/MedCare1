$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
docker compose up --build -d
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host "MedCare http://localhost:3000/"
