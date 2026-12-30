// Path rules for the /gh-data edge proxy (api/gh-data.js). An encoded '..'
// once let it serve any public GitHub file from this domain; these cases keep
// that closed. fetch is stubbed, so nothing here touches the network.
//
// Run: cd web && node test/ghData.test.js

import assert from 'node:assert/strict';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import handler from '../../api/gh-data.js';
import { MB_PARCEL_DATA_CDN, MB_PARCEL_DATA_REVISION, MB_PARCEL_HISTORY_REVISION } from '../src/arcgis.js';

const REPO = 'mb-parcel-data';
const SHA = MB_PARCEL_DATA_REVISION;
const BASE = `/gh-data/${REPO}/${SHA}`;

const BAD = {
  'plain parent folder': `${BASE}/../../../octocat/x/main/a.json`,
  'encoded parent folder': `${BASE}/%2e%2e/%2e%2e/%2e%2e/octocat/x/main/a.json`,
  'upper-case encoding': `${BASE}/%2E%2E/a.json`,
  'half-encoded': `${BASE}/.%2e/a.json`,
  'double-encoded': `${BASE}/%252e%252e/a.json`,
  'encoded slash': `${BASE}/data%2fa.json`,
  'backslash': `${BASE}/..\\..\\a.json`,
  'single dot': `${BASE}/./a.json`,
  'empty segment': `${BASE}/data//a.json`,
  'dotfile': `${BASE}/.github/a.json`,
  'query string': `${BASE}/a.json?x=.json`,
  'fragment': `${BASE}/a.json#x.json`,
  'line break': `${BASE}/a.json\n`,
  'html': `${BASE}/a.html`,
  'svg': `${BASE}/a.svg`,
  'no extension': `${BASE}/README`,
  'inherited object key as extension': `${BASE}/a.constructor`,
  'short commit': `/gh-data/${REPO}/${SHA.slice(0, 7)}/a.json`,
  'branch name': `/gh-data/${REPO}/main/a.json`,
  'other repo': `/gh-data/some-other-repo/${SHA}/a.json`,
};

const realFetch = globalThis.fetch;
let calls = [];
let reply = () => new Response('{}', { status: 200 });
globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return reply(); };

const viaParam = (p) => handler(new Request(`https://site.test/api/gh-data?p=${encodeURIComponent(p)}`));

for (const [name, p] of Object.entries(BAD)) {
  calls = [];
  const res = await viaParam(p);
  assert.equal(res.status, 400, name);
  assert.equal(res.headers.get('cache-control'), 'no-store', name);
  assert.equal(calls.length, 0, `${name}: must not reach GitHub`);
}

// The exact form that worked on the live site: double-encoded in the raw query.
calls = [];
assert.equal((await handler(new Request(
  `https://site.test/api/gh-data?p=${BASE}/%252e%252e/%252e%252e/%252e%252e/octocat/x/main/a.json`,
))).status, 400);
assert.equal(calls.length, 0);

// Real paths still work, both ways the platform can hand them over.
for (const p of [
  `${MB_PARCEL_DATA_CDN}/data/index.json`,
  `/gh-data/mb-parcel-history/${MB_PARCEL_HISTORY_REVISION}/data/rolls_101.json`,
  `${BASE}/data/R.M.-of_X/a-b_c.1.csv`,
]) {
  for (const res of [await viaParam(p), await handler(new Request(`https://site.test${p}`))]) {
    assert.equal(res.status, 200, p);
    assert.match(res.headers.get('cache-control'), /immutable/);
  }
  const { url, init } = calls.at(-1);
  assert.equal(url, `https://raw.githubusercontent.com/jayschellenberg/${p.slice('/gh-data/'.length)}`);
  assert.equal(new URL(url).href, url, 'URL parsing must not change the path');
  assert.equal(init.redirect, 'manual');
}

// Any other commit, including one from a stranger's fork, never reaches GitHub:
// it goes to the same file at the pinned commit.
assert.match(MB_PARCEL_HISTORY_REVISION, /^[0-9a-f]{40}$/);
for (const [repo, pin, other] of [
  ['mb-parcel-data', MB_PARCEL_DATA_REVISION, 'a'.repeat(40)],
  ['mb-parcel-history', MB_PARCEL_HISTORY_REVISION, MB_PARCEL_DATA_REVISION],
]) {
  calls = [];
  const res = await viaParam(`/gh-data/${repo}/${other}/data/a.json`);
  assert.equal(res.status, 307);
  assert.equal(res.headers.get('location'), `/gh-data/${repo}/${pin}/data/a.json`);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(calls.length, 0);
  assert.equal((await viaParam(res.headers.get('location'))).status, 200, 'one hop, no loop');
}

// A redirect or an upstream error is never served or cached as data.
for (const [upstream, expected] of [[302, 502], [404, 404], [429, 429]]) {
  reply = () => new Response(null, { status: upstream, headers: { location: 'https://example.com/' } });
  const res = await viaParam(`${BASE}/a.json`);
  assert.equal(res.status, expected);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('location'), null);
}

globalThis.fetch = realFetch;

// The function imports its pins from src/arcgis.js, so that module and all it
// imports must load on Vercel's edge, which has no window, document or
// location. Load the bundle with only web-standard globals; a browser-only
// top-level statement added there fails here (and stops the deploy) instead
// of taking down every /gh-data file.
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../../api/gh-data.js', import.meta.url))],
  bundle: true, write: false, format: 'iife', globalName: 'edge', logLevel: 'error',
  logOverride: { 'empty-import-meta': 'silent' },
});
const context = vm.createContext({
  URL, Request, Response, Headers, TextEncoder, TextDecoder, AbortController, setTimeout, clearTimeout, console,
  fetch: async () => new Response('{}'),
});
vm.runInContext(`${outputFiles[0].text};globalThis.edge = edge;`, context);
assert.equal((await context.edge.default(new Request(`https://site.test${BASE}/a.json`))).status, 200);
console.log('ghData.test.js: all assertions passed');
