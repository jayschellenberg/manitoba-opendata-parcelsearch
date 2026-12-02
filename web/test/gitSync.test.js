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
// A call (not the definition) of the sync helper or a script's wrapper of it.
const SYNC = /Sync-(?:Git)?BeforePush\s+\$/g;
// A call of Push-GitWithRetry (git-sync-lib.ps1) or a script's wrapper of it:
// a push that syncs first by itself, and syncs and retries if origin moves
// mid-push. Counts as a push that needs no separate sync.
const RETRY_PUSH = /Push-(?:Git)?WithRetry\s+\$/g;

for (const name of SCHEDULED) {
  const src = stripPsComments(fs.readFileSync(path.join(repo, name), 'utf8'));

  test(`${name} dot-sources git-sync-lib.ps1`, () => {
    assert.match(src, /\.\s+\(Join-Path\s+\$(root|ScriptDir)\s+'git-sync-lib\.ps1'\)/,
      `${name} must dot-source the shared sync helper`);
  });

  test(`${name}: every push is preceded by a sync`, () => {
    const pushes = [...src.matchAll(PUSH)].map((m) => m.index);
    const syncs = [...src.matchAll(SYNC)].map((m) => m.index);
    const retryPushes = [...src.matchAll(RETRY_PUSH)].length;
    assert.ok(pushes.length + retryPushes >= 1, `${name}: found no git push -- has the push moved?`);
    let prev = -1;
    for (const at of pushes) {
      const line = src.slice(0, at).split('\n').length;
      assert.ok(syncs.some((s) => s > prev && s < at),
        `${name}:${line} pushes with no Sync-GitBeforePush since the previous push`);
      prev = at;
    }
  });
}

test('publish-history-changes.ps1 pushes with retry (origin can move mid-push)', () => {
  const src = stripPsComments(fs.readFileSync(path.join(repo, 'publish-history-changes.ps1'), 'utf8'));
  assert.equal([...src.matchAll(/Push-WithRetry\s+\$/g)].length, 2,
    'both the history push and the app re-pin push should go through Push-WithRetry');
  assert.match(src, /Push-GitWithRetry\s+\$/, 'Push-WithRetry should wrap Push-GitWithRetry');
  assert.equal([...src.matchAll(PUSH)].length, 0, 'a bare git push here would skip the retry');
});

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
