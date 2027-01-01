// Scheduled git pushes: run git-sync-lib.tests.ps1 as part of `npm test`, and
// pin that every unattended push in the repo rebases onto origin first.
//
// WHY THIS EXISTS. On 2026-11-29 the weekly change-history job's push was
// rejected ("fetch first"): two PRs had been merged on GitHub since this PC
// last pulled, and the script pushed without pulling. Five other scheduled
// scripts pushed the same way. They now all call Sync-GitBeforePush
// (git-sync-lib.ps1) before each push. The PowerShell suite pins what that
// function does; the source checks below pin that it is actually called before
// every push -- a new push added without it is the bug coming back.
//
// Run: cd web && node test/gitSync.test.js

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..', '..');

const results = [];
function test(name, fn) {
  try { fn(); results.push(1); console.log(`  ✓ ${name}`); }
  catch (err) { results.push(0); console.log(`  ✗ ${name}\n    ${err.message}`); }
}

/** Same comment stripper as hpiParsing.test.js: prose about a push is not a push. */
function stripPsComments(text) {
  return text.split('\n').map((line) => {
    let quote = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quote) {
        if (c === '`') { i++; continue; }
        if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'") { quote = c; continue; }
      if (c === '#') return line.slice(0, i);
    }
    return line;
  }).join('\n');
}

// The scripts that push without a person watching.
const SCHEDULED = [
  'publish-history-changes.ps1',
  'auto-publish-indexes.ps1',
  'update-cdn-pin.ps1',
  'traffic-refresh-check.ps1',
  'semiannual-publish-wrapper.ps1',
  'du-snapshot-wrapper.ps1',
];

// A git push, in each of the forms these scripts use.
const PUSH = /(&\s*git\b[^\n]*\spush\b|^\s*git\s+push\b|Invoke-HistGit\s+push\b|@\('push')/gm;
// Push-GitWithRetry (git-sync-lib.ps1) syncs first, pushes, and syncs and
// retries if origin moves mid-push. Pushes each script makes through the retry helper: every unattended push
// site. A count that drops means a push went back to a bare `git push`.
const EXPECTED_RETRY_PUSHES = {
  'publish-history-changes.ps1': 2,      // history repo + app re-pin
  'auto-publish-indexes.ps1': 1,
  'update-cdn-pin.ps1': 1,
  'traffic-refresh-check.ps1': 1,
  'semiannual-publish-wrapper.ps1': 2,   // history repo + app pin/Wayback
  'du-snapshot-wrapper.ps1': 1,
};

for (const name of SCHEDULED) {
  const src = stripPsComments(fs.readFileSync(path.join(repo, name), 'utf8'));

  test(`${name} dot-sources git-sync-lib.ps1`, () => {
    assert.match(src, /\.\s+\(Join-Path\s+\$(root|ScriptDir)\s+'git-sync-lib\.ps1'\)/,
      `${name} must dot-source the shared sync helper`);
  });

  test(`${name}: every push goes through Push-GitWithRetry`, () => {
    for (const m of src.matchAll(PUSH)) {
      const line = src.slice(0, m.index).split('\n').length;
      assert.fail(`${name}:${line} is a bare git push -- use Push-GitWithRetry so it syncs and retries`);
    }
    // A script-local wrapper (Push-WithRetry) adds one Push-GitWithRetry call
    // of its own; count call sites of whichever the script uses.
    const wrapperCalls = [...src.matchAll(/Push-WithRetry\s+\$/g)].length;
    const libCalls = [...src.matchAll(/Push-GitWithRetry\s+\$/g)].length;
    const sites = wrapperCalls || libCalls;
    assert.equal(sites, EXPECTED_RETRY_PUSHES[name],
      `${name}: expected ${EXPECTED_RETRY_PUSHES[name]} retry push site(s), found ${sites} -- has a push moved?`);
  });
}

// 2027-01-01: the semiannual job edited the pin in a copy 14 commits behind, so
// the rebase at push time conflicted with lines added right under it.
// The weekly job had the same order.
const APP_EDITS = {
  'semiannual-publish-wrapper.ps1': ['& $node.Source $WaybackScript', 'Set-HistoryPin $ArcgisJs'],
  'publish-history-changes.ps1': ['run refresh:new-plans', 'Set-HistoryPin $ArcgisJs'],
};
for (const [name, edits] of Object.entries(APP_EDITS)) {
  test(`${name} syncs the app repo before editing it`, () => {
    const src = stripPsComments(fs.readFileSync(path.join(repo, name), 'utf8'));
    const sync = src.search(/Sync-GitBeforePush\s+\$AppRepo/);
    assert.ok(sync >= 0, 'must call Sync-GitBeforePush $AppRepo');
    for (const edit of edits) {
      assert.ok(src.indexOf(edit) > sync, `the sync must come before: ${edit}`);
    }
  });
}

test('the lib checks for conflicted autostash (git exits 0 there)', () => {
  const lib = stripPsComments(fs.readFileSync(path.join(repo, 'git-sync-lib.ps1'), 'utf8'));
  assert.match(lib, /--diff-filter=U/,
    'without the unmerged-files check, edits that fail to come back leave conflict markers silently');
  assert.match(lib, /rebase', '--abort'/, 'a conflicted rebase must be aborted, not left half-done');
});

test('git-sync-lib.tests.ps1 passes', () => {
  const res = spawnSync('powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(repo, 'git-sync-lib.tests.ps1')],
    { encoding: 'utf8' });
  if (res.error && res.error.code === 'ENOENT') {
    console.log('    (powershell.exe not available -- PowerShell suite not run)');
    return;
  }
  assert.equal(res.status, 0, `git-sync-lib.tests.ps1 failed:\n${res.stdout}\n${res.stderr}`);
});

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
