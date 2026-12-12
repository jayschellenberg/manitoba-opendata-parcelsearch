# schedule_basemap_na.ps1 - register the NORTH AMERICA streets-basemap refresh
# (rebuild-basemap.ps1 -Region NorthAmerica) as a recurring Windows Task
# Scheduler entry: 3rd of January and July at 01:00 local. Idempotent: re-run
# to update the schedule - the existing task is replaced.
#
# What it refreshes: basemap-north-america.pmtiles on mb-ortho, the Canada + US
# cut the appraisal R templates read since 2026-12-11. The websites use the
# Manitoba cut, which schedule_basemap.ps1 owns (Jan 2 / Jul 2 03:00).
#
# Why Jan 3 / Jul 3 01:00: a clear day behind the Manitoba refresh so the two
# never overlap or share a log window, and early enough that a ~2-3 hour run
# (1 h 40 min extract, ~35 GB upload, server-side swap) is done before the
# working day. -IfStale makes it a no-op when the published
# basemap-north-america.meta.json already records the newest daily build.
#
# It needs ~45 GB free under %LOCALAPPDATA%\Temp; rebuild-basemap.ps1 checks
# before it starts and alerts (ntfy mbps-basemap-jks + email) if not.
#
# Usage (run once from a PowerShell prompt - ELEVATED, for S4U; see below):
#   powershell -ExecutionPolicy Bypass -File schedule_basemap_na.ps1
#
# To verify / manage:
#   Get-ScheduledTask -TaskName mb-parcelsearch-basemap-na-refresh | Format-List *
#   Start-ScheduledTask  -TaskName mb-parcelsearch-basemap-na-refresh            # run immediately
#   Unregister-ScheduledTask -TaskName mb-parcelsearch-basemap-na-refresh -Confirm:$false
#
# Deliberately a copy of schedule_basemap.ps1 rather than a -Region switch on
# it: registrars are the bootstrap layer and standalone on purpose, and
# task-health-check.ps1 discovers one $TaskName literal per registrar.

$ErrorActionPreference = "Stop"
$TaskName  = "mb-parcelsearch-basemap-na-refresh"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Rebuild   = Join-Path $ScriptDir "rebuild-basemap.ps1"

if (-not (Test-Path $Rebuild)) {
    Write-Error "Rebuild script not found: $Rebuild"
    exit 1
}

# Fail early rather than at 01:00 on Jan 3: without rclone it cannot publish.
# (The pmtiles CLI self-installs, pinned by hash, so it is not checked here.)
if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) {
    Write-Warning "rclone is not on PATH. The scheduled run will fail at the publish step - see MAINTENANCE.md 7b."
}

# Capture the logon type BEFORE the teardown, so the verdict at the end can
# tell "never was S4U" from "this run just DOWNGRADED a working S4U task".
$PriorLogonType = [string](Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue).Principal.LogonType

$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "Existing task '$TaskName' found - replacing it."
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}

$taskCmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$Rebuild`" -Region NorthAmerica -IfStale -Publish"

$result = schtasks /Create `
    /SC MONTHLY `
    /M JAN,JUL `
    /D 3 `
    /ST 01:00 `
    /TN $TaskName `
    /TR $taskCmd `
    /RL LIMITED `
    /F

if ($LASTEXITCODE -ne 0) {
    Write-Error "schtasks /Create failed (exit code $LASTEXITCODE)"
    exit $LASTEXITCODE
}

# 8 hours: the extract alone took 1 h 40 min over HTTP/1.1 on 2026-12-11, and
# rebuild-basemap.ps1 retries it once; then a ~35 GB upload, a size check and
# a multipart server-side copy. Long enough for a retry on a slow day, short
# enough that a hung transfer is killed by mid-morning.
$settings = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 8)

Set-ScheduledTask -TaskName $TaskName -Settings $settings | Out-Null

# ---- own the task PRINCIPAL, don't leave it Interactive --------------------
# schtasks.exe can only create an INTERACTIVE task, which does not run unless
# Jason is logged on. A Windows Update reboot at 01:31 on 2026-08-12 left the
# machine at the logon screen and cost 9.3 h because every task was
# Interactive - even the watchdogs. See schedule_monthly.ps1 for the full
# account; this block is deliberately the same, pasted rather than factored
# out, because these registrars are the bootstrap layer and are standalone on
# purpose.
#
# This one fires at 01:00 twice a YEAR; a missed occurrence waits six months.
#
# Set-ScheduledTask -Principal requires ELEVATION; unelevated it throws
# "Access is denied." That is caught rather than fatal - the task is already
# registered above and stays usable - but it is reported loudly.
$S4UError = $null
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" `
    -LogonType S4U -RunLevel Limited
try {
    Set-ScheduledTask -TaskName $TaskName -Principal $principal -ErrorAction Stop | Out-Null
} catch {
    $S4UError = ([string]$_.Exception.Message).Trim()
}

# Ask Windows what it actually stored - do not assert it.
$ActualLogonType = "unknown"
try {
    $ActualLogonType = [string](Get-ScheduledTask -TaskName $TaskName).Principal.LogonType
} catch {
    $ActualLogonType = "unreadable"
}

Write-Host ""
Write-Host "Scheduled task '$TaskName' registered:"
Write-Host "  Runs:        $Rebuild -Region NorthAmerica -IfStale -Publish"
Write-Host "  Working dir: $ScriptDir"
Write-Host "  Recurrence:  3rd of January and July at 01:00 local (every 6 months)"
Write-Host "               (a clear day behind mb-parcelsearch-basemap-refresh on the 2nd)"
Write-Host "  Skips fast:  -IfStale exits when the published sidecar already records"
Write-Host "               the newest Protomaps daily build"
Write-Host "  Publishes:   basemap-north-america.pmtiles, staged upload + swap on mb-ortho only,"
Write-Host "               size-verified and range-probed on the public URL"
Write-Host "  Refuses:     any build whose tileset major != the deployed style's"
Write-Host "  LogonType:   $ActualLogonType  (S4U = runs while logged off; Interactive = does NOT)"
Write-Host "  Time limit:  8 hours (needs ~45 GB free in %LOCALAPPDATA%\Temp)"
Write-Host ""
Write-Host "Useful commands (PowerShell):"
Write-Host "  Show details:    Get-ScheduledTask -TaskName $TaskName | Format-List *"
Write-Host "  Run now:         Start-ScheduledTask  -TaskName $TaskName"
Write-Host "  Dry run by hand: powershell -ExecutionPolicy Bypass -File `"$Rebuild`" -Region NorthAmerica   (no -Publish)"
Write-Host "  Test alerts:     powershell -ExecutionPolicy Bypass -File `"$Rebuild`" -TestAlert"
Write-Host "  Cancel schedule: Unregister-ScheduledTask -TaskName $TaskName -Confirm:`$false"
Write-Host "  Dead-man check:  schedule_basemap_check.ps1 registers the daily staleness watchdog"

Write-Host ""
if ($ActualLogonType -eq "S4U") {
    Write-Host "Runs whether you are logged on or not - a logon screen no longer stalls it."
} else {
    Write-Host "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"
    Write-Host "!!  WARNING: '$TaskName' is LogonType=$ActualLogonType, NOT S4U."
    Write-Host "!!"
    Write-Host "!!  IT WILL NOT RUN WHILE YOU ARE LOGGED OFF - and this task fires at 01:00,"
    Write-Host "!!  so that is the normal case, not the exception. See the 2026-08-12"
    Write-Host "!!  incident in schedule_monthly.ps1 (9.3 h lost, no alert possible)."
    Write-Host "!!  This task only gets two chances a year (Jan 3 / Jul 3)."
    if ($PriorLogonType -eq "S4U") {
    Write-Host "!!"
    Write-Host "!!  THIS RUN JUST DOWNGRADED IT. The task was S4U a moment ago; re-registering"
    Write-Host "!!  it unelevated put it back to $ActualLogonType. Re-run elevated NOW."
    }
    if ($S4UError) {
    Write-Host "!!"
    Write-Host "!!  Reason: $S4UError"
    Write-Host "!!  ('Access is denied' just means this prompt is not elevated - expected.)"
    }
    Write-Host "!!"
    Write-Host "!!  FIX: re-run this registrar from an ELEVATED prompt (Run as administrator):"
    Write-Host "!!    powershell -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    Write-Host "!!  Re-running is idempotent and safe."
    Write-Host "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"
}
