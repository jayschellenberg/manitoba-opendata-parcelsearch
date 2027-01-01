// basemap-staleness-check.ps1 retries an unreadable sidecar before calling it
// stale, and logs what it did.
//
// WHY THIS EXISTS. On 2027-01-01 a network drop of about a minute failed both
// the sidecar reads and the alert email, so the task exited 1 over a basemap
// that was current -- and it kept no log to say so.
//
// Runs temp copies of the real script with the two public hosts pointed at a
// local server and a stub alert-lib.ps1, so no alert is ever sent. The copies
// (a few KB each) are left in the system temp folder.
//
// Run: cd web && node test/basemapStaleness.test.js

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = fs.readFileSync(path.join(repo, 'basemap-staleness-check.ps1'), 'utf8');

/** Serve sidecars of the given age, failing the first `failures` requests. */
async function runCheck({ failures, ageDays = 10, emailOk = true }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'basemap-check-'));
  let requests = 0;
  const server = http.createServer((req, res) => {
    requests++;
    if (requests <= failures) { res.writeHead(503); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      source_build: '20260901',
      osm_data_time: new Date(Date.now() - ageDays * 864e5).toISOString(),
    }));
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  try {
    const local = `http://127.0.0.1:${server.address().port}`;
    const script = source.replace(/https:\/\/(wpg)?maps\.jksmaps\.com/g, local);
    assert.ok(!script.includes('https://maps.') && !script.includes('https://wpgmaps.'),
      'the copy must not reach the real hosts');
    fs.writeFileSync(path.join(dir, 'check.ps1'), script);
    fs.writeFileSync(path.join(dir, 'alert-lib.ps1'), `
function Send-FailureAlert($r, $topic, $title, $body) { Write-Host 'STUB ALERT'; Write-Warning 'stub warning'; return $true }
function Test-AlertDelivered { return $${emailOk} }
`);
    const code = await new Promise((resolve, reject) => {
      const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
        path.join(dir, 'check.ps1'), '-RetrySeconds', '0'], { stdio: 'ignore' });
      p.on('error', reject);
      p.on('close', resolve);
    });
    const log = fs.readFileSync(path.join(dir, 'logs', 'watch-basemap-staleness.log'), 'utf8');
    return { code, log, requests, stamped: fs.existsSync(path.join(dir, 'logs', 'basemap-alert-stamp.txt')) };
  } finally {
    server.close();
  }
}

try {
  const [healthy, blip, down, stale, noEmail] = await Promise.all([
    runCheck({ failures: 0 }),
    runCheck({ failures: 4 }),                       // all 3 fail, then 1 more
    runCheck({ failures: Infinity }),
    runCheck({ failures: 0, ageDays: 500 }),
    runCheck({ failures: Infinity, emailOk: false }),
  ]);

  assert.equal(healthy.code, 0);
  assert.equal(healthy.requests, 3, 'a healthy run reads each sidecar once');
  assert.match(healthy.log, /All basemap sidecars current/);

  assert.equal(blip.code, 0, 'a short outage must not alert');
  assert.equal(blip.requests, 7, 'only unreadable sidecars are read again (3 + 3 + 1)');
  assert.match(blip.log, /retrying 3 unreadable[\s\S]*retrying 1 unreadable[\s\S]*All basemap sidecars current/);
  assert.doesNotMatch(blip.log, /ALERT/);

  assert.equal(down.requests, 12, '3 sidecars x 4 tries, then give up');
  assert.match(down.log, /ALERT: [\s\S]*STUB ALERT[\s\S]*stub warning[\s\S]*Reminder sent/);
  assert.ok(down.stamped && down.code === 0, 'a delivered alert stamps the month and exits 0');

  assert.equal(stale.requests, 3, 'readable but old data is not retried');
  assert.match(stale.log, /ALERT: .*500 days old/);

  assert.equal(noEmail.code, 1, 'an undelivered alert still turns the task red');
  assert.ok(!noEmail.stamped, 'an undelivered alert must not be suppressed next run');
  console.log('basemapStaleness.test.js: all assertions passed');
} catch (err) {
  if (err.code !== 'ENOENT' || err.path !== 'powershell.exe') throw err;
  console.log('basemapStaleness.test.js: powershell.exe not available -- skipped');
}
