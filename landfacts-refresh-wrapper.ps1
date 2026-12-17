# landfacts-refresh-wrapper.ps1 -- fetch any new crop-inventory year, rebuild
# the land-facts shards' crop fields (the Land Cover headline), then rebuild
# the soil-facts shards, under Task Scheduler, logging the run and surfacing a
# failure loudly.
#
# Registered by schedule_landfacts.ps1 (monthly, 14th 22:00). Safe to run by
# hand at any time.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File landfacts-refresh-wrapper.ps1
#   powershell -ExecutionPolicy Bypass -File landfacts-refresh-wrapper.ps1 -Muni BEAUSEJOUR   # one muni, a trial
#   powershell -ExecutionPolicy Bypass -File landfacts-refresh-wrapper.ps1 -SkipFetch         # rebuild only
#   powershell -ExecutionPolicy Bypass -File landfacts-refresh-wrapper.ps1 -SkipSoil          # land facts only
#   powershell -ExecutionPolicy Bypass -File landfacts-refresh-wrapper.ps1 -SoilOnly          # soil facts only
#
# WHAT IT IS FOR. Since 2026-09-15 the Land Cover / Cult % columns, popup and
# Dominant overlay lead with the crop inventory read per pixel over the last
# five years (`mix` on the landfacts shards, r/build_landfacts.R), with the
# 2020 Land Cover Register as the cross-check. The register shards rebuild
# inside mb-parcelsearch-monthly-refresh; the land mix did not rebuild
# anywhere, so the headline would have aged silently -- parcels new since the
# last build fell back to the register, and a new inventory year never entered
# the window until someone fetched it. This closes that loop.
#
# THREE STEPS, in order:
#   1. rural-report/fetch_aci.sh -- idempotent; skips cached years, so it is a
#      no-op eleven months a year and picks up the new inventory the month AAFC
#      publishes it (2024 landed 2025-07-31, 2025 landed by 2026-08). A failed
#      fetch is logged and does NOT stop step 2: the cached years still build a
#      correct window, just not a longer one.
#   2. r/build_landfacts.R --crop-only -- rebuilds cp/dom/mix/cc/cn/obs for
#      every municipality from the newest complete mao-assembly Parquet and
#      CARRIES relief, wetland and water from the existing shard. ~2 h for the
#      province. A shard is only ever replaced whole (temp-then-rename in the
#      builder), so a run killed midway leaves the previous shard in place.
#      Since 2026-12-17 the carry is per parcel shape, not per roll number: a
#      parcel whose coordinates changed since its figures were read, or that
#      is new, has them read again in the same run (about 300 parcels and a
#      few minutes in an ordinary month). Before that a reshaped parcel kept
#      its old figures and a new one stayed blank until a full build by hand.
#      A read that fails leaves that parcel blank and it is read again next
#      run; the count is logged and reported as a finding, not a failure.
#   3. r/build_soilfacts.R -- rebuilds the soil-facts shards (each parcel of 20
#      acres or more against the Soil Survey) from the same Parquet. ~30 min.
#      Added 2026-12-17: it was on no schedule, and the published set had sat
#      three months behind the parcels. The soil survey barely moves, but the
#      parcels do, and a reshaped or new parcel keeps its old soil shares (or
#      none) until this runs. It shares nothing with step 2 but the Parquet,
#      so it runs whether or not step 2 succeeded; a failure here fails the
#      task. Skipped on a -Muni trial and with -SkipSoil; -SoilOnly runs it
#      alone. A parcel the builder had to leave out of a shard is reported as
#      a finding, not a failure: the app uses its live lookup for it.
#
# WHY THE 14TH AT 22:00. The 15th 04:30 publish (mb-parcelsearch-publish-
# indexes -> update-cdn-pin.ps1) commits and pins whatever is in mb-parcel-data.
# Starting the night before leaves ~6 h for ~2.5 h of builds, so the rebuilt shards
# are what gets published rather than waiting a month. It also runs after the
# Sunday-13th-ish mao-assembly weekly, so the Parquet it reads is settled, and
# clear of the 14th 03:40 DU snapshot.
#
# WHAT A MISSED RUN COSTS. Nothing is lost: the shards on the CDN keep serving,
# the register keeps refreshing, and the next run rebuilds everything from the
# current Parquet. The cost is staleness -- new parcels show the register
# headline (with the "no crop-inventory mix" hover) until the next run.
# StartWhenAvailable is on, so a machine that was off on the 14th runs it when
# it wakes; if that is after 04:30 on the 15th the shards wait for the next
# publish, which is the auto-publish's business, not this script's.

param(
  [string]$Muni,
  [switch]$SkipFetch,
  [switch]$SkipSoil,
  [switch]$SoilOnly
)

$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RFile     = Join-Path $ScriptDir 'r\build_landfacts.R'
$SoilRFile = Join-Path $ScriptDir 'r\build_soilfacts.R'
$FetchSh   = Join-Path (Split-Path -Parent $ScriptDir) 'rural-report\fetch_aci.sh'
$IndexJson = Join-Path (Split-Path -Parent $ScriptDir) 'mb-parcel-data\landfacts\_index.json'
$LogDir    = Join-Path $ScriptDir 'logs'
$LogFile   = Join-Path $LogDir ('landfacts-refresh-{0}.log' -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
$BashExe   = 'C:\Program Files\Git\bin\bash.exe'

if (-not (Test-Path $RFile)) { Write-Error "Not found: $RFile"; exit 1 }
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir | Out-Null }

# The log lives under D:\Dropbox and something on this machine briefly opens a
# file it has just seen -- Dropbox's hasher, or Defender's real-time scan. Under
# $ErrorActionPreference = 'Stop' an unprotected Add-Content is not a lost log
# line, it is a dead run: that is how mb-parcelsearch-parcel-tiles was lost on
# 2026-09-16, four lines in, reporting nothing but exit 1. This wrapper had the
# identical hole and had simply never been unlucky -- it fires monthly and its
# first scheduled run is 2026-10-14. See MAINTENANCE.md, "Scheduled tasks: logs
# live inside Dropbox"; the com.dropbox.ignored flag on `logs\` was set and
# verified on the day it happened, so it is not a substitute for this.
function Write-LogLine([string]$line) {
    for ($i = 1; $i -le 10; $i++) {
        try { Add-Content -Path $LogFile -Value $line -ErrorAction Stop; return }
        catch { Start-Sleep -Milliseconds (100 * $i) }
    }
    Write-Warning ('could not write to log after 10 tries: {0}' -f $line)
}

function Write-Log([string]$msg) {
    $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
    Write-Host $line
    Write-LogLine $line
}

# Run a native command and hand back everything it printed, stderr included.
#
# fetch_aci.sh drives curl and gdal, and build_landfacts.R reports progress with
# message() -- all of which is STDERR. Under $ErrorActionPreference = 'Stop',
# Windows PowerShell turns the FIRST such line into a TERMINATING
# NativeCommandError, so `& tool ... 2>&1` ends the wrapper on a healthy run.
# rebuild-parcel-tiles.ps1 died exactly that way on 2026-09-16 (tippecanoe's
# first progress line); this wrapper had the same two calls and has simply
# never reached them unattended -- its first scheduled run is 2026-10-14.
#
# $LASTEXITCODE is what decides success, so drop the preference for the call and
# put it back. The call must happen INSIDE this function, not in a scriptblock
# passed to it: a scriptblock resolves $ErrorActionPreference in the scope it
# was DEFINED in, which would find 'Stop' again and quietly undo this.
function Invoke-Native([string]$Exe, [string[]]$Arguments = @()) {
    $prevEAP = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    # PS7's second route to the same failure; harmless no-op on 5.1, which is
    # what the scheduled task runs.
    $PSNativeCommandUseErrorActionPreference = $false
    try { & $Exe @Arguments 2>&1 }
    finally { $ErrorActionPreference = $prevEAP }
}

# ---- Rscript: version-sorted, never a hardcoded path ------------------------
# Same helper as the other wrappers. $RFile is the script and $RscriptExe the
# interpreter -- PowerShell variable names are case-insensitive, and $RScript /
# $rscript would be one variable.
function Find-Rscript {
    $onPath = (Get-Command Rscript -ErrorAction SilentlyContinue).Source
    if ($onPath) { return $onPath }
    $found = Get-ChildItem 'C:\Program Files\R\R-*\bin\Rscript.exe' -ErrorAction SilentlyContinue |
             Sort-Object { [version]($_.FullName -replace '.*\\R-([\d.]+)\\.*', '$1') } -Descending |
             Select-Object -First 1 -ExpandProperty FullName
    return $found
}
$RscriptExe = Find-Rscript
if (-not $RscriptExe) { Write-Error 'Rscript.exe not found on PATH or under C:\Program Files\R'; exit 1 }
# Prefer the real binary over the launcher stub: under a redirected-stream
# launch the stub reports ExitCode 1 on a successful run because the
# grandchild owns the handles (see du-snapshot-wrapper.ps1).
$rscriptDirect = $RscriptExe -replace '\\bin\\Rscript\.exe$', '\bin\x64\Rscript.exe'
if (Test-Path $rscriptDirect) { $RscriptExe = $rscriptDirect }

# ---- run an R builder, log every line, hand the lines back -------------------
# Returns a hashtable: Code (Rscript's exit code) and Out (every line it
# printed, stderr included). Each line also goes to the log through
# Write-LogLine and to the console. The parameter is not called $RArgs because
# the script below has an $rArgs of its own and PowerShell names ignore case.
#
# The summaries below are read from Out, in memory, never from the log file.
# Until 2026-12-17 the land-facts build was piped through Tee-Object, which
# writes UTF-16 into a log whose other lines are ANSI. The summary step then
# read the log back with Get-Content, matched nothing in the mixed file, and
# wrote "built: 0 municipalities; 0 with an incomplete land mix; 0
# window-stack failures" on all three scheduled runs (2026-10-14, 11-14 and
# 12-14), which built 155, 148 and 147 shards. An incomplete land mix or a
# failed window stack would have gone unreported. None did: the three logs
# were read back on 2026-12-17 and every shard had its full land mix.
function Invoke-RLogged([string[]]$ScriptAndArgs) {
    $out = New-Object 'System.Collections.Generic.List[string]'
    $exit = 1
    Push-Location $ScriptDir
    # Same stderr-is-terminating guard as Invoke-Native: R's message() progress
    # would otherwise kill the build on its first line.
    $prevEAP = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $PSNativeCommandUseErrorActionPreference = $false
    try {
        & $RscriptExe @ScriptAndArgs 2>&1 | ForEach-Object {
            $l = "$_"
            $out.Add($l)
            Write-LogLine ('    ' + $l)
            Write-Host $l
        }
        $exit = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $prevEAP
        Pop-Location
    }
    return @{ Code = $exit; Out = $out }
}

# ---- soil facts (step 3), as functions --------------------------------------
# One function, so -SoilOnly and the scheduled run go through the same code.
# Returns a hashtable: Code (the builder's exit code), Built (municipalities
# written), Retried / Recovered (soil polygons retried parcel by parcel and
# the overlaps that gave), LeftOut (parcels the whole shard set leaves to the
# live lookup), FetchFailed (municipalities whose soil download failed).
function Invoke-SoilFacts {
    $r = @{ Code = 0; Built = 0; Retried = 0; Recovered = 0; LeftOut = 0; FetchFailed = 0 }
    if (-not (Test-Path $SoilRFile)) {
        Write-Log ('soil: script not found: {0}' -f $SoilRFile)
        $r.Code = 1
        return $r
    }
    Write-Log ('soil: {0} {1}' -f $RscriptExe, $SoilRFile)
    $run = @(Invoke-RLogged @($SoilRFile))[-1]
    $out = $run.Out
    $r.Code = $run.Code

    $r.Built       = @($out | Where-Object { $_ -match '\d+ parcels\s+\d+ polygons\s+[\d.]+ KB' }).Count
    $r.FetchFailed = @($out | Where-Object { $_ -match 'soil fetch failed' }).Count
    $runLeftOut = 0
    # The builder always ends its overlap work with this line. Without it the
    # run did not get that far, whatever the exit code says.
    $sum = @($out | Where-Object { $_ -match '^Overlap errors: polygons retried \d+' }) | Select-Object -Last 1
    if ($sum -and $sum -match 'polygons retried (\d+) \| overlaps recovered (\d+) \(\d+ after repair\) \| parcels left out (\d+)') {
        $r.Retried = [int]$Matches[1]; $r.Recovered = [int]$Matches[2]; $runLeftOut = [int]$Matches[3]
    } elseif ($r.Code -eq 0) {
        Write-Log 'soil: the builder ended without its "Overlap errors:" line -- treating the run as failed'
        $r.Code = 1
    }
    # The whole-set count includes shards this run did not rewrite.
    $set = @($out | Where-Object { $_ -match '^Parcels left out across the whole set: (\d+)' }) | Select-Object -Last 1
    if ($set -and $set -match 'whole set: (\d+)') { $r.LeftOut = [int]$Matches[1] } else { $r.LeftOut = $runLeftOut }

    Write-Log ('soil: built {0} municipalities; {1} soil polygons retried, {2} overlaps recovered; {3} parcels left to the live lookup; {4} soil downloads failed; exit {5}' -f `
        $r.Built, $r.Retried, $r.Recovered, $r.LeftOut, $r.FetchFailed, $r.Code)
    return $r
}

function Write-SoilFailure([int]$ExitCode) {
    Write-Host ''
    Write-Host '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!'
    Write-Host ('!!  SOIL FACTS REBUILD FAILED (exit {0}).' -f $ExitCode)
    Write-Host '!!'
    Write-Host '!!  Each shard in mb-parcel-data\soilfacts is replaced whole or not at all,'
    Write-Host '!!  so the site keeps serving a working set; a mix of old and new shards'
    Write-Host '!!  is safe.'
    Write-Host '!!'
    Write-Host ('!!  Detail: {0}' -f $LogFile)
    Write-Host '!!  Usual causes: the mao-assembly Parquet or RollEntry_*.gpkg missing.'
    Write-Host '!!  Rerun this step alone: landfacts-refresh-wrapper.ps1 -SoilOnly'
    Write-Host '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!'
}

Write-Log ('landfacts refresh start; log {0}' -f $LogFile)

if ($SoilOnly) {
    $soil = @(Invoke-SoilFacts)[-1]
    if ($soil.Code -ne 0) { Write-SoilFailure $soil.Code; exit $soil.Code }
    Write-Host ''
    if ($soil.LeftOut -gt 0 -or $soil.FetchFailed -gt 0) {
        Write-Host ('[landfacts-refresh] soil facts done with findings: {0} parcels left to the live lookup, {1} soil downloads failed -- see {2}' -f $soil.LeftOut, $soil.FetchFailed, $LogFile)
    } else {
        Write-Host '[landfacts-refresh] soil facts done.'
    }
    exit 0
}

# ---- 1. new crop-inventory year, if AAFC has published one ------------------
if ($SkipFetch) {
    Write-Log 'fetch: skipped (-SkipFetch)'
} elseif (-not (Test-Path $FetchSh)) {
    Write-Log ('fetch: WARNING script not found, continuing with cached years: {0}' -f $FetchSh)
} elseif (-not (Test-Path $BashExe)) {
    Write-Log ('fetch: WARNING bash not found, continuing with cached years: {0}' -f $BashExe)
} else {
    Write-Log ('fetch: {0} {1}' -f $BashExe, $FetchSh)
    $fetchOut = Invoke-Native $BashExe @(($FetchSh -replace '\\', '/'))
    $fetchOut | ForEach-Object { Write-LogLine ('    ' + $_) }
    $new = @($fetchOut | Where-Object { $_ -match '^\d{4}: aci_' })
    if ($new.Count) { Write-Log ('fetch: NEW inventory year(s) cached: {0}' -f ($new -join '; ')) }
    elseif ($fetchOut -match 'CACHE COMPLETE') { Write-Log 'fetch: nothing new (all years cached)' }
    else { Write-Log 'fetch: WARNING did not report CACHE COMPLETE -- continuing with cached years' }
}

# ---- 2. rebuild the crop fields, carrying the slow layers --------------------
$rArgs = @($RFile, '--crop-only')
if ($Muni) { $rArgs += @('--muni', $Muni) }
Write-Log ('build: {0} {1}' -f $RscriptExe, ($rArgs -join ' '))

$land = @(Invoke-RLogged $rArgs)[-1]
$code = $land.Code

# ---- 3. what got built ---------------------------------------------------------
# The builder prints "(n/m with land mix)" per municipality and "[land mix
# failed: ...]" when the window stack could not be built for one. Both are
# findings worth a line here; neither is fatal on its own (the shard still
# carries cp/dom and the app falls back to the register for that muni).
$log = $land.Out
$built   = @($log | Where-Object { $_ -match '\(\d+/\d+ with land mix\)' })
$partial = @($built | Where-Object { $_ -match '\((\d+)/(\d+) with land mix\)' -and $Matches[1] -ne $Matches[2] })
$failed  = @($log | Where-Object { $_ -match 'land mix failed' })
$meta = $null
try { $meta = (Get-Content $IndexJson -Raw | ConvertFrom-Json)._meta } catch { }

Write-Log ('built: {0} municipalities; {1} with an incomplete land mix; {2} window-stack failures' -f $built.Count, $partial.Count, $failed.Count)

# Relief, wetland and water. The builder ends its shard work with one line:
# how many parcels kept their figures, how many were read again because the
# parcel is new or its shape changed, and how many were left blank because a
# read failed. A blank parcel is read again next run, so it is a finding. No
# line at all on a clean exit means the builder is not the one this wrapper
# was written for, and the run is failed rather than reported as fine.
$slowBlank = 0
$slow = @($log | Where-Object { $_ -match '^Relief, wetland and water: carried \d+' }) | Select-Object -Last 1
if ($slow -and $slow -match 'carried (\d+) \| read again (\d+) (\([^)]*\)) \| left blank (\d+)') {
    $slowBlank = [int]$Matches[4]
    Write-Log ('relief/wetland/water: carried {0} parcels; read again {1} {2}; left blank {3}' -f $Matches[1], $Matches[2], $Matches[3], $Matches[4])
} elseif ($code -eq 0) {
    Write-Log 'relief/wetland/water: the builder ended without its "Relief, wetland and water:" line -- treating the run as failed'
    $code = 1
}
if ($meta) {
    Write-Log ('index: generated {0}, source {1}, window {2}, rule >= {3} years{4}' -f $meta.generated_at, $meta.source,
        ($meta.window -join '-'), $meta.cult_rule.min_years, $(if ($meta.cult_rule.recent_override) { ' or latest year' } else { '' }))
} else {
    Write-Log ('index: WARNING could not read {0}' -f $IndexJson)
}

# ---- 4. soil facts ---------------------------------------------------------
# After the land-facts summary, and whatever $code says: the two builds share
# nothing but the Parquet.
$soil = $null
if ($SkipSoil) {
    Write-Log 'soil: skipped (-SkipSoil)'
} elseif ($Muni) {
    Write-Log 'soil: skipped (a -Muni run is a land-facts trial)'
} else {
    $soil = @(Invoke-SoilFacts)[-1]
}
$soilFailed   = ($null -ne $soil) -and ($soil.Code -ne 0)
$soilFindings = ($null -ne $soil) -and (-not $soilFailed) -and ($soil.LeftOut -gt 0 -or $soil.FetchFailed -gt 0)

# Prune logs older than 400 days -- a year of runs plus a margin.
Get-ChildItem $LogDir -Filter 'landfacts-refresh-*.log' -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-400) } |
    Remove-Item -Force -ErrorAction SilentlyContinue

if ($soilFailed) { Write-SoilFailure $soil.Code }
Write-Host ''
if ($code -ne 0) {
    Write-Host '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!'
    Write-Host ('!!  LAND FACTS REBUILD FAILED (exit {0}).' -f $code)
    Write-Host '!!'
    Write-Host '!!  The shards already in mb-parcel-data are untouched (each is replaced'
    Write-Host '!!  whole or not at all), so the site keeps serving the previous build.'
    Write-Host '!!  The 15th 04:30 publish will pin whatever is there -- a mix of old and'
    Write-Host '!!  new shards is safe; the app falls back per parcel.'
    Write-Host '!!'
    Write-Host ('!!  Detail: {0}' -f $LogFile)
    Write-Host '!!  Usual causes: the mao-assembly Parquet missing or partial, or a window'
    Write-Host '!!  year not cached (bash ../rural-report/fetch_aci.sh).'
    Write-Host '!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!'
    exit $code
}
if ($soilFailed) { exit $soil.Code }
if ($partial.Count -or $failed.Count -or $slowBlank -gt 0 -or $soilFindings) {
    $soilNote = ''
    if ($soilFindings) { $soilNote = '; soil: {0} parcels left to the live lookup, {1} soil downloads failed' -f $soil.LeftOut, $soil.FetchFailed }
    Write-Host ('[landfacts-refresh] done with findings: {0} municipalities with an incomplete mix, {1} window failures, {2} parcels with relief/wetland/water left blank{3} -- see {4}' -f $partial.Count, $failed.Count, $slowBlank, $soilNote, $LogFile)
    exit 0
}
Write-Host '[landfacts-refresh] done.'
exit 0
