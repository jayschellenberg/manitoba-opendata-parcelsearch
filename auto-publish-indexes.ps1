# auto-publish-indexes.ps1 -- Unattended: rebuild the GitHub-Release-hosted legal +
# assessment indexes from the CURRENT mao-scrape parquets, then publish + deploy so the
# live site's "Data refreshed" date tracks the data automatically.
#
# This is the missing "deploy" half of the refresh story. monthly-refresh.bat rebuilds
# the index JSONs LOCALLY and stops; release-indexes.ps1 publishes but is run by hand.
# This script chains rebuild -> validate -> release -> commit -> push so no human step
# is needed. It does NOT re-scrape -- the nightly mao-scrape delta keeps
# ../mao-scrape/results/*.parquet fresh; we just re-emit the indexes from them.
#
# Chain (aborts on the FIRST failure, so bad/partial data never reaches the live site):
#   1. Rscript r/build_legal_index.R + r/build_assessment_index.R   (from ../mao-scrape/results/*.parquet)
#   2. node web/scripts/build-manifest.js --validate                (regen manifest.json; GATE: row-collapse / vanished / truncated -> abort, nothing published)
#   3. release-indexes.ps1 -SkipBuild                               (size-check + GitHub Release + bump api/*.js RELEASE_URL)
#   4. update-cdn-pin.ps1                                           (publish mb-parcel-data shards + repin web/src/arcgis.js)
#   5. git add api/*.js web/src/arcgis.js web/public/data/{manifest,muni-vintage}.json; commit; push (Vercel auto-deploys)
#   6. prune-releases.ps1                                          (delete all but the newest 4 data-* Releases; non-fatal)
#
# WHY STEP 4 EXISTS: build_assessment_index.R writes per-muni shards straight into
# the mb-parcel-data clone as a side effect, but nothing here used to commit that repo.
# The shards piled up uncommitted while the app stayed pinned to an older SHA, so the
# live site served stale assessment data even though the rebuild had "succeeded" --
# found 2026-08-05 with 187 shards stranded and the pin 3 months behind. Publishing
# the data repo in the same chain that publishes the indexes keeps the two in step.
#
# Safe to run anytime. Logs to logs/auto-publish-YYYYMMDD-HHmm.log; on any failure sends
# an email + ntfy alert (alert-lib.ps1). If nothing actually changed, the commit is a
# no-op and the push is skipped. Scheduled by schedule_publish.ps1.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File auto-publish-indexes.ps1
#   powershell -ExecutionPolicy Bypass -File auto-publish-indexes.ps1 -DryRun   # rebuild+validate only; no release/commit/push
#   powershell -ExecutionPolicy Bypass -File auto-publish-indexes.ps1 -TestAlert

param([switch]$DryRun, [switch]$TestAlert)

$ErrorActionPreference = 'Stop'
# PowerShell 7 turns native-command stderr/nonzero-exit into a throw under -Stop; this
# chain calls native tools (Rscript/node/git) that write progress to stderr, and we gate
# on $LASTEXITCODE explicitly, so opt out of that behavior. No-op on Windows PowerShell 5.1.
$PSNativeCommandUseErrorActionPreference = $false
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root
. (Join-Path $root 'alert-lib.ps1')
. (Join-Path $root 'git-sync-lib.ps1')
$NtfyTopic = 'mbps-publish-indexes-jks'

if (-not (Test-Path logs)) { New-Item -ItemType Directory logs | Out-Null }
$ts  = Get-Date -Format 'yyyyMMdd-HHmm'
$log = Join-Path $root "logs\auto-publish-$ts.log"

# This log lives under D:\Dropbox, and Dropbox opens files it has just seen in
# order to hash and upload them. That is not hypothetical: on 2026-08-09
# mao-assembly's refresh-monthly-wrapper.ps1 died on its SECOND log line with
# "the process cannot access the file ... because it is being used by another
# process", and the scheduled task reported only a numeric failure code. With
# $ErrorActionPreference = 'Stop', an unprotected Add-Content here would abort
# the whole publish the same way.
#
# The dangerous moment is right after CREATION, so the file is created and its
# first line written inside the retry below. By the time the `*>> $log`
# redirections further down run, the file is established and the race has
# passed. Those redirections are still not individually retryable -- covering
# them properly would mean rewriting nine call sites in a script that git-pushes
# and fires unattended, which is not a change to make untested. If one of them
# ever does trip, mark the logs directory Dropbox-ignored (see MAINTENANCE.md)
# rather than papering over it here.
function Log($m) {
  $line = '[{0}] {1}' -f (Get-Date -Format 'HH:mm:ss'), $m
  Write-Host $line
  for ($i = 1; $i -le 10; $i++) {
    try { Add-Content -Path $log -Value $line -ErrorAction Stop; return }
    catch { Start-Sleep -Milliseconds (100 * $i) }
  }
  Write-Warning "could not write to log after 10 tries: $line"
}
Log "auto-publish starting (log warmed)"

if ($TestAlert) {
  $ok = Send-FailureAlert $root $NtfyTopic 'TEST - MB parcel index auto-publish alerts' `
        ("Test alert from auto-publish-indexes.ps1 on $env:COMPUTERNAME at $(Get-Date -Format s).`n" +
         'If this reached you, auto-publish failure alerts are wired up.')
  if ($ok) { exit 0 } else { exit 1 }
}

function Find-Rscript {
  $cmd = Get-Command Rscript -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $f = Get-ChildItem 'C:\Program Files\R\R-*\bin\Rscript.exe' -ErrorAction SilentlyContinue |
       Sort-Object { [version]($_.FullName -replace '.*\\R-([\d.]+)\\.*', '$1') } -Descending | Select-Object -First 1
  if ($f) { return $f.FullName }
  throw 'Rscript.exe not found on PATH or under C:\Program Files\R'
}

try {
  Log "=== auto-publish-indexes started on $env:COMPUTERNAME (DryRun=$DryRun) ==="
  $rscript = Find-Rscript

  # 1. Rebuild both indexes from the current mao-scrape parquets.
  foreach ($s in @('r\build_legal_index.R', 'r\build_assessment_index.R')) {
    Log "rebuild: $s"
    & $rscript $s *>> $log
    if ($LASTEXITCODE -ne 0) { throw "$s failed (exit $LASTEXITCODE)" }
  }

  # 2. Regenerate + VALIDATE the manifest. The --validate gate refuses to write when a
  #    rebuild looks broken (collapsed row counts / vanished datasets / truncated files),
  #    so a bad scrape can never propagate to a public Release or the live site.
  Log 'build-manifest.js --validate'
  & node web\scripts\build-manifest.js --validate *>> $log
  if ($LASTEXITCODE -ne 0) { throw 'build-manifest --validate failed -- NOT publishing (previous data stays live)' }

  # release-indexes.ps1 is called IN-PROCESS (not a child powershell) so it inherits the
  # native-error opt-out above and runs cleanly under both Windows PowerShell 5.1 and 7.
  if ($DryRun) {
    Log '[dry-run] validated OK; would now release-indexes.ps1 -SkipBuild, publish the CDN shards, then commit + push.'
    & (Join-Path $root 'release-indexes.ps1') -SkipBuild -DryRun *>> $log
    & (Join-Path $root 'update-cdn-pin.ps1') -DryRun *>> $log
    Log '=== dry-run complete (no changes made) ==='; exit 0
  }

  # 3. Publish the rebuilt JSONs to a new GitHub Release and bump the edge-fn RELEASE_URLs.
  Log 'release-indexes.ps1 -SkipBuild'
  & (Join-Path $root 'release-indexes.ps1') -SkipBuild *>> $log
  if ($LASTEXITCODE -ne 0) { throw "release-indexes.ps1 failed (exit $LASTEXITCODE)" }

  # 4. Publish the generated shards sitting in the mb-parcel-data clone and repin the
  #    app to the new immutable SHA. No-ops cleanly when that repo has no changes
  #    (the script falls back to current HEAD and leaves arcgis.js alone).
  Log 'update-cdn-pin.ps1'
  & (Join-Path $root 'update-cdn-pin.ps1') -Message "Refresh generated data shards ($ts)" *>> $log
  if ($LASTEXITCODE -ne 0) { throw "update-cdn-pin.ps1 failed (exit $LASTEXITCODE)" }

  # 5. Commit the edge-fn URL bumps + CDN pin + manifest and push -> Vercel auto-deploys.
  # muni-vintage.json is regenerated by build-manifest.js in step 2 but was never
  # staged, so every run left it modified in the working copy and the live site
  # served last month's assessment-vintage dates (found 2026-10-05).
  & git add api/legal-index.js api/assessment-index.js web/src/arcgis.js web/public/data/manifest.json web/public/data/muni-vintage.json *>> $log
  $staged = git diff --cached --name-only
  if (-not $staged) { Log 'nothing changed to commit -- already current; no deploy needed'; Log '=== complete ==='; exit 0 }
  Log "committing: $($staged -join ', ')"
  git commit -m "Auto-publish refreshed legal + assessment indexes ($ts)" `
             -m 'Rebuilt from the current mao-scrape parquets; new GitHub Release + manifest. Unattended via auto-publish-indexes.ps1.' `
             -m 'Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>' *>> $log
  if ($LASTEXITCODE -ne 0) { throw "git commit failed (exit $LASTEXITCODE)" }
  # Rebase onto origin first: PR merges leave main behind and the push is rejected (git-sync-lib.ps1).
  $sync = Sync-GitBeforePush $root
  $sync.Output | ForEach-Object { Log "  $_" }
  if (-not $sync.Ok) { throw "not pushed: $($sync.Reason)" }
  git push origin HEAD *>> $log   # explicit remote+ref: works even when the branch has no upstream set
  if ($LASTEXITCODE -ne 0) { throw "git push failed (exit $LASTEXITCODE)" }
  Log "pushed -- Vercel will redeploy; the Data Sources 'Data refreshed' date updates once the deploy is live."

  # 6. Prune superseded Releases (weekly runs add ~170 MB each). After the push,
  #    and non-fatal: the publish has already succeeded, so a failed prune only
  #    alerts and leaves the old Releases for next week's run to retry.
  Log 'prune-releases.ps1'
  try {
    & (Join-Path $root 'prune-releases.ps1') *>> $log
    if ($LASTEXITCODE -ne 0) { throw "exit $LASTEXITCODE" }
  } catch {
    Log "prune-releases FAILED (publish itself succeeded): $($_.Exception.Message)"
    Send-FailureAlert $root $NtfyTopic "WARNING - old index Releases not pruned on $env:COMPUTERNAME" `
      ("The index publish succeeded, but prune-releases.ps1 failed: $($_.Exception.Message)`nLog: $log") | Out-Null
  }
  Log '=== complete ==='
  exit 0
}
catch {
  Log "FAILED: $($_.Exception.Message)"
  $tail = if (Test-Path $log) { (Get-Content $log -Tail 40) -join "`n" } else { $_.Exception.Message }
  Send-FailureAlert $root $NtfyTopic "FAILED - MB parcel index auto-publish on $env:COMPUTERNAME" `
    ("auto-publish-indexes.ps1 failed at $(Get-Date -Format s).`n`nLast 40 log lines:`n$tail") | Out-Null
  exit 1
}
