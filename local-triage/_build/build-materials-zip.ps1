$ErrorActionPreference = 'Stop'
python -B (Join-Path $PSScriptRoot 'bundle.py')
if ($LASTEXITCODE -ne 0) { throw 'Local Triage archive build failed' }
