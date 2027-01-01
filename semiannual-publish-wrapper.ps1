# semiannual-publish-wrapper.ps1 - the full twice-a-year publish pipeline.
#
# Runs unattended on Jan 1 / Jul 1 (see schedule_semiannual.ps1) and does the
# ENTIRE flow that used to be manual, end to end:
#
#   1. Download the three provincial layers fresh from the ArcGIS FeatureServer
#      into a throwaway staging dir  (r/download_provincial_snapshot.R --
#      count-verified pagination + shrink guard vs the published history, so a
#      truncated layer aborts instead of becoming the source-of-record)
#   2. Archive them as a new dated MAOSnapshots capture + provenance sidecars
#      (r/archive_snapshot.R, pointed at staging so mao-assembly is untouched)
#   3. Build per-muni historical display shards for the current year
#      (r/build_historical_shards.R --year <yyyy> --require zoning,devplan --
#      a snapshot missing either layer hard-fails instead of publishing
#      parcels-only), then assert the <stamp> snapshot dir actually exists
#   4. (retired 2026-12-02: the semiannual lineage/ JSON; the site reads
#      lineage from the weekly change shards)
#   5. Commit + push the mb-parcel-history data repo -> capture new commit SHA
#   6. App-repo updates -> commit + push -> Vercel redeploys production:
#      (a) refresh the Esri Wayback historical-imagery list (one per year) for
#          Manitoba (web/scripts/refresh-wayback.mjs, best-effort -- a
#          Wayback service outage warns but does not abort the publish),
#      (b) repoint HISTORICAL_CDN (web/src/arcgis.js) to the new data SHA,
#      then push whichever of the two changed.
#
# ANY failed step fires a push + email alert (alert-lib.ps1) and stops. The
# manual MB geoPortal download is no longer required -- this pulls the same
# authoritative layers directly from the FeatureServer.
#
# Dead-man's switch: this wrapper can only alert when it RUNS. The daily
# mb-parcelsearch-history-staleness task (history-staleness-check.ps1, registered by
# schedule_history_check.ps1) watches from the outside and alerts when the
# newest built or app-pinned snapshot goes > ~7 months old -- covering the
# "task never fired at all" failure mode.
#
# ntfy topic: mbps-semiannual-archive-jks  (shared with the old archive job so
# an existing subscription keeps working).
#
# Test the alert path only (no pipeline):
#   powershell -ExecutionPolicy Bypass -File semiannual-publish-wrapper.ps1 -TestAlert

param([switch]$TestAlert)

$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $root 'alert-lib.ps1')
. (Join-Path $root 'git-sync-lib.ps1')
# Rebase onto origin, push, and if origin moved in between (PR merges / other
# PCs -- the 2026-11-29 failure), rebase again and retry, up to 3 tries.
# See Push-GitWithRetry in git-sync-lib.ps1.
function Push-WithRetry([string]$repo, [string]$what) {
  $s = Push-GitWithRetry $repo
  $s.Output | ForEach-Object { Add-Content -Path $log -Value $_ }
  if (-not $s.Ok) { Die "$what push" $s.Reason }
  Log "${what}: $($s.Reason)"
}
$NtfyTopic = 'mbps-semiannual-archive-jks'

# --- repo + path config (env-overridable, matches r/config.R defaults) ---
$AppRepo  = $root
$ArcgisJs = Join-Path $root 'web\src\arcgis.js'
$HistRepo = if ($env:MB_PARCEL_HISTORY_ROOT) { $env:MB_PARCEL_HISTORY_ROOT } `
            else { 'D:\Dropbox\ClaudeCode\MBOpenData\mb-parcel-history' }
$StagingRoot   = Join-Path $env:LOCALAPPDATA 'mao-publish-staging'
$StagingInputs = Join-Path $StagingRoot 'inputs'

if ($TestAlert) {
  $ok = Send-FailureAlert $root $NtfyTopic 'TEST - MB parcel semiannual PUBLISH alerts' `
    ("Test alert from semiannual-publish-wrapper.ps1 on $env:COMPUTERNAME at $(Get-Date -Format s).`n" +
     'If this reached you, publish-pipeline alerts are wired up.')
  if ($ok) { exit 0 } else { exit 1 }
}

function Resolve-Rscript {
  $cmd = Get-Command Rscript.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  Get-ChildItem 'C:\Program Files\R\R-*\bin\Rscript.exe' -ErrorAction SilentlyContinue |
    Sort-Object { [version]($_.FullName -replace '.*\\R-([\d.]+)\\.*', '$1') } -Descending |
    Select-Object -First 1 -ExpandProperty FullName
}
$rscript = Resolve-Rscript

if (-not (Test-Path (Join-Path $root 'logs'))) { New-Item -ItemType Directory -Path (Join-Path $root 'logs') | Out-Null }
$ts  = Get-Date -Format 'yyyyMMdd-HHmm'
$log = Join-Path $root "logs\publish-$ts.log"
$stamp = Get-Date -Format 'yyyy-MM-dd'
$year  = (Get-Date).Year

function Log([string]$m) { $line = "$(Get-Date -Format s)  $m"; Write-Host $line; Add-Content -Path $log -Value $line }
function Die([string]$title, [string]$detail) {
  Log "FAILED: $title`n$detail"
  Send-FailureAlert $root $NtfyTopic "FAILED - MB parcel semiannual publish: $title" `
    ("$detail`n`nHost: $env:COMPUTERNAME  Time: $(Get-Date -Format s)`nLog: $log") | Out-Null
  exit 1
}

# Run an Rscript step; die on nonzero exit. Extra env vars via $envMap.
function Invoke-R([string]$scriptRel, [string[]]$argv, [hashtable]$envMap, [string]$label) {
  Log "== $label =="
  $saved = @{}
  if ($envMap) { foreach ($k in $envMap.Keys) { $saved[$k] = [Environment]::GetEnvironmentVariable($k); Set-Item "env:$k" $envMap[$k] } }
  try {
    $out = & $rscript (Join-Path $root $scriptRel) @argv 2>&1 | ForEach-Object { "$_" }
    $code = $LASTEXITCODE
    $out | ForEach-Object { Add-Content -Path $log -Value $_ }
    if ($code -ne 0) { Die $label (($out | Select-Object -Last 30) -join "`n") }
    return $out
  } finally {
    if ($envMap) { foreach ($k in $envMap.Keys) { if ($null -eq $saved[$k]) { Remove-Item "env:$k" -ErrorAction SilentlyContinue } else { Set-Item "env:$k" $saved[$k] } } }
  }
}

if (-not $rscript) { Die 'no Rscript' 'Rscript.exe not found on PATH or under C:\Program Files\R.' }

# 0. Already published this half-year? Then exit 0 without touching anything.
#    A rerun (manual, to clear a red last-result, or a StartWhenAvailable
#    catch-up) must not download, build or push a second snapshot. "Published"
#    means: origin/main of mb-parcel-history has a snapshot dir in this
#    half-year with a manifest, AND the app's pin on origin/main points at a
#    commit containing it (the weekly job may have moved both on since -- fine).
#    On 2027-01-01 the publish finished except the app push, which was fixed by
#    hand; this is what lets the task be rerun green. If the published state
#    can't be confirmed, stop instead of risking a second publish.
$half = if ((Get-Date).Month -le 6) { '0[1-6]' } else { '(0[7-9]|1[0-2])' }
foreach ($repo in @($HistRepo, $AppRepo)) {
  $fetchOut = @(& git -C $repo fetch --quiet origin 2>&1 | ForEach-Object { "$_" })
  if ($LASTEXITCODE -ne 0) {
    Die 'publish check fetch' ("Could not confirm published state: git fetch origin failed in $repo. Not publishing." + [Environment]::NewLine + ($fetchOut -join [Environment]::NewLine))
  }
}
$halfDirs = @(& git -C $HistRepo ls-tree --name-only origin/main 2>$null |
  Where-Object { $_ -match "^$year-$half-\d{2}$" } | Sort-Object -Descending)
if ($LASTEXITCODE -ne 0) { Die 'publish check' 'Could not confirm published state: could not read mb-parcel-history origin/main. Not publishing.' }
$appJs = (& git -C $AppRepo show origin/main:web/src/arcgis.js 2>$null) -join "`n"
if ($LASTEXITCODE -ne 0) { Die 'publish check' 'Could not confirm published state: could not read the app pin on origin/main. Not publishing.' }
$pinM  = [regex]::Match($appJs, 'mb-parcel-history[@/]([0-9a-f]{40})')
if ($halfDirs.Count -gt 0 -and $pinM.Success) {
  $livePin = $pinM.Groups[1].Value
  foreach ($d in $halfDirs) {
    & git -C $HistRepo cat-file -e "${livePin}:$d/manifest.json" 2>$null
    if ($LASTEXITCODE -eq 0) {
      Log "Already published: snapshot $d is on mb-parcel-history origin/main and the app pin ($($livePin.Substring(0,7))) includes it -- nothing to do"
      exit 0
    }
  }
}

Log "Publish pipeline start -- snapshot $stamp, year $year"

# 1. fresh download into a clean staging dir
if (Test-Path $StagingInputs) { Remove-Item $StagingInputs -Recurse -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Path $StagingInputs -Force | Out-Null
Invoke-R 'r\download_provincial_snapshot.R' @() @{ PROVINCIAL_STAGING_DIR = $StagingInputs } 'download provincial layers' | Out-Null

# 2. archive (dated capture + provenance) -- point the archiver at staging
$arch = Invoke-R 'r\archive_snapshot.R' @() @{ MAO_ASSEMBLY_ROOT = $StagingRoot } 'archive snapshot'
if ($arch | Where-Object { $_ -match 'STALE|SKIP\s+.*\(not found' }) {
  Die 'archive source stale/missing' (($arch | Where-Object { $_ -match 'STALE|SKIP' }) -join "`n")
}

# 3. shards (zoning + dev-plan REQUIRED on the publish path -- a snapshot must
#    never quietly publish parcels-only)
Invoke-R 'r\build_historical_shards.R' @('--year', "$year", '--require', 'zoning,devplan') $null 'build historical shards' | Out-Null

# Belt-and-braces: prove the snapshot this run set out to publish actually
# exists before anything is pushed or repinned. Without this, a filename/year
# mismatch would commit nothing new, repin the app,
# and report success while publishing nothing new.
$snapManifest = Join-Path $HistRepo (Join-Path $stamp 'manifest.json')
if (-not (Test-Path $snapManifest)) {
  $have = (Get-ChildItem $HistRepo -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}$' } |
    Sort-Object Name -Descending | Select-Object -First 5 -ExpandProperty Name) -join ', '
  Die 'snapshot not built' ("Expected $snapManifest after the shard build (stamp $stamp), but it does not exist. " +
    "Newest snapshot dirs: $have. Likely a date/year mismatch between the archived file names and --year $year.")
}
Log "verified snapshot $stamp built ($snapManifest)"

# 5. commit + push the data repo
Log '== commit + push mb-parcel-history =='
& git -C $HistRepo add -A 2>&1 | ForEach-Object { Add-Content -Path $log -Value "$_" }
$dirty = & git -C $HistRepo status --porcelain
if ($dirty) {
  & git -C $HistRepo commit -m "Add $stamp snapshot" 2>&1 | ForEach-Object { Add-Content -Path $log -Value "$_" }
  Push-WithRetry $HistRepo 'mb-parcel-history'
} else {
  Log 'mb-parcel-history: nothing to commit (data unchanged) -- skipping push'
}
$sha = (& git -C $HistRepo rev-parse HEAD).Trim()
if (-not $sha) { Die 'no data SHA' 'could not read mb-parcel-history HEAD sha' }
Log "mb-parcel-history HEAD = $sha"

# 6. app-repo updates -> commit + push -> Vercel deploy
#    (a) refresh the Esri Wayback historical-imagery date list, (b) repoint
#    the historical CDN pin, then (c) push whichever of the two changed.

# Sync the app repo BEFORE editing it. Push-WithRetry also rebases, but by then
# the pin is committed: on 2027-01-01 this copy was 14 commits behind, one of
# them had added lines right under the pin, and the rebase conflicted. Editing
# an up-to-date file leaves nothing to conflict.
Log '== sync app repo with origin =='
$sync = Sync-GitBeforePush $AppRepo
$sync.Output | ForEach-Object { Add-Content -Path $log -Value $_ }
if (-not $sync.Ok) { Die 'app sync' $sync.Reason }
Log "app: $($sync.Reason)"

# 6a. Refresh the Manitoba Wayback list, one release per year (web/src/lib/wayback.js).
#     Best-effort: it hits Esri's live service, so a Wayback/service outage
#     must NOT abort the parcel-history publish (the critical path). A
#     failure warns via the alert channel and the pipeline continues.
Log '== refresh Esri Wayback MB dates =='
$WaybackScript = Join-Path $root 'web\scripts\refresh-wayback.mjs'
$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) {
  Log 'WARN: node.exe not found -- skipping Wayback refresh'
} elseif (-not (Test-Path $WaybackScript)) {
  Log "WARN: $WaybackScript not found -- skipping Wayback refresh"
} else {
  # The script resolves wayback.js via its own path, so cwd is irrelevant.
  $wbOut  = & $node.Source $WaybackScript 2>&1 | ForEach-Object { "$_" }
  $wbCode = $LASTEXITCODE
  $wbOut | ForEach-Object { Add-Content -Path $log -Value $_ }
  if ($wbCode -ne 0) {
    Log "WARN: Wayback refresh exited $wbCode (non-fatal -- continuing)"
    Send-FailureAlert $root $NtfyTopic 'WARN - MB Wayback date refresh failed' `
      (($wbOut | Select-Object -Last 20) -join "`n") | Out-Null
  }
}
$WaybackJsRel = 'web/src/lib/wayback.js'
$wbChanged = [bool](& git -C $AppRepo status --porcelain -- $WaybackJsRel)
if ($wbChanged) { Log 'Wayback date list changed -- will ship with this run' }

# 6b. repoint the app CDN pin.
Log '== repoint app HISTORICAL_CDN =='
# history-pin-lib.ps1 accepts both pin forms (@<sha> and /gh-data/.../<sha>);
# the old inline '@' regex stopped matching when shards moved to /gh-data, so
# this step reported "already at" and never re-pinned.
. (Join-Path $root 'history-pin-lib.ps1')
try { $pinChanged = Set-HistoryPin $ArcgisJs $sha }
catch { Die 'app pin' $_.Exception.Message }
if (-not $pinChanged) { Log "app pin already at $sha -- no pin change needed" }

# 6c. commit + push the app repo if EITHER the pin or the Wayback list changed.
if ($pinChanged -or $wbChanged) {
  Log '== commit + push app repo =='
  & git -C $AppRepo add 'web/src/arcgis.js' $WaybackJsRel 2>&1 | ForEach-Object { Add-Content -Path $log -Value "$_" }
  $parts = @()
  if ($pinChanged) { $parts += "repoint historical CDN to mb-parcel-history@$($sha.Substring(0,7)) ($stamp snapshot)" }
  if ($wbChanged)  { $parts += 'refresh Esri Wayback MB imagery dates' }
  & git -C $AppRepo commit -m ("Semiannual: " + ($parts -join '; ')) 2>&1 | ForEach-Object { Add-Content -Path $log -Value "$_" }
  Push-WithRetry $AppRepo 'app'
  Log "app changes pushed -- Vercel will redeploy"
} else {
  Log 'app: no pin or Wayback changes -- nothing to push'
}

Log "Publish pipeline complete -- $stamp live at mb-parcel-history@$sha"
Send-AlertPush $NtfyTopic 'OK - MB parcel semiannual publish' `
  "Published $stamp snapshot. mb-parcel-history@$($sha.Substring(0,7)); app repinned + redeploying. Host $env:COMPUTERNAME." | Out-Null
exit 0
