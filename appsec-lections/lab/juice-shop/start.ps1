[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ComposeFile = Join-Path $PSScriptRoot 'compose.yaml'
$StopScript = Join-Path $PSScriptRoot 'stop.ps1'
$ProjectName = 'appsec-day1-juice-shop'
$ExpectedJuiceDigest = 'sha256:cd58d79c5cb4d82f22fbaf616f9ff43bbd04ba630cd6b448a9ed99cf652fcebf'
$ExpectedProxyDigest = 'sha256:28bd5fe8b56d1bd048e5babf5b10710ebe0bae67db86916198a6eec434943f8b'

function Invoke-Docker {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)
  # Docker writes progress to stderr; only the exit code below tells about a failure.
  $ErrorActionPreference = 'Continue'
  $output = @(& docker @Arguments 2>&1)
  if ($LASTEXITCODE -ne 0) {
    throw "Docker command failed: docker $($Arguments -join ' ')`n$($output -join [Environment]::NewLine)"
  }
  # Warnings on stderr are not part of the answer.
  return @($output | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] })
}

# Addresses on which Docker has actually opened ports of the running project containers.
function Get-PublishedAddress {
  $filter = "label=com.docker.compose.project=$ProjectName"
  foreach ($containerId in @(Invoke-Docker -Arguments @('ps', '--filter', $filter, '--format', '{{.ID}}'))) {
    foreach ($line in @(Invoke-Docker -Arguments @('port', ([string]$containerId).Trim()))) {
      if ([string]$line -match '-> (?<address>\S+)\s*$') { $Matches['address'] }
    }
  }
}

function Assert-LabIsNotRunning {
  $filter = "label=com.docker.compose.project=$ProjectName"
  $running = @(Invoke-Docker -Arguments @('ps', '--filter', $filter, '--format', '{{.ID}}'))
  if ($running.Count -gt 0) {
    $addresses = @(Get-PublishedAddress) -join ', '
    if (-not $addresses) { $addresses = 'no published port' }
    throw "The lab is already running ($addresses); use it or stop it first: .\stop.ps1"
  }
}

function Assert-LoopbackOnly {
  param([Parameter(Mandatory = $true)][int]$Port)
  $addresses = @(Get-PublishedAddress) -join ', '
  if ($addresses -cne "127.0.0.1:$Port") {
    if (-not $addresses) { $addresses = 'nothing' }
    throw "The lab must be published on 127.0.0.1:$Port only; found: $addresses"
  }
}

# Nothing is changed or stopped before "up": an error here just ends the script.
$serverVersion = (Invoke-Docker -Arguments @('version', '--format', '{{.Server.Version}}') | Select-Object -First 1).Trim()
$versionMatch = [regex]::Match($serverVersion, '^(?<major>[0-9]+)\.')
if (-not $versionMatch.Success -or [int]$versionMatch.Groups['major'].Value -lt 28) {
  throw "Docker Engine 28.0.0 or newer is required; found '$serverVersion'"
}
[void](Invoke-Docker -Arguments @('compose', 'version'))
[void](Invoke-Docker -Arguments @('compose', '--project-name', $ProjectName, '-f', $ComposeFile, 'config', '--quiet'))

foreach ($image in @("bkimminich/juice-shop@$ExpectedJuiceDigest", "alpine@$ExpectedProxyDigest")) {
  $digests = (Invoke-Docker -Arguments @('image', 'inspect', '--format', '{{json .RepoDigests}}', $image)) -join ''
  if (-not $digests.Contains($image.Split('@')[1])) { throw "Local image identity mismatch for $image" }
}

& $StopScript -ValidateOnly
Assert-LabIsNotRunning
# A stopped copy keeps the results of earlier work: a failed start must not delete it.
$left = @(Invoke-Docker -Arguments @('ps', '--all', '--filter', "label=com.docker.compose.project=$ProjectName", '--format', '{{.ID}}'))
$listener = try {
  Get-NetTCPConnection -State Listen -LocalPort 3000 -ErrorAction Stop
} catch {
  # "Not found" means a free port; any other error must not look like one.
  if ($_.CategoryInfo.Category -ne 'ObjectNotFound') { throw }
}
if ($listener) { throw 'Local port 3000 is occupied; stop and investigate before starting the lab' }

try {
  [void](Invoke-Docker -Arguments @('compose', '--project-name', $ProjectName, '-f', $ComposeFile, 'up', '--detach', '--wait'))
  Assert-LoopbackOnly -Port 3000
  $ready = $false
  foreach ($attempt in 1..30) {
    try {
      $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/' -TimeoutSec 3
      if ($response.StatusCode -eq 200) { $ready = $true; break }
    } catch {
      Start-Sleep -Milliseconds 500
    }
  }
  if (-not $ready) { throw 'Juice Shop did not become HTTP-ready within the bounded wait' }
  Write-Output 'LAB READY http://127.0.0.1:3000/'
} catch {
  $startError = $_
  if ($left.Count -gt 0) {
    try {
      [void](Invoke-Docker -Arguments @('compose', '--project-name', $ProjectName, '-f', $ComposeFile, 'stop'))
    } catch { throw "$startError`nStopping also failed: $_" }
    throw "$startError`nThe earlier copy of the lab is stopped, not removed. To start afresh, remove it: .\stop.ps1"
  }
  try { & $StopScript } catch { throw "$startError`nCleanup also failed: $_" }
  throw $startError
}
