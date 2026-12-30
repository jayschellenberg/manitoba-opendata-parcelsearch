// Regression test for fetchAllPages (src/arcgis.js) and short pages.
//
// A page with fewer rows than requested normally means the end. The exception
// is a layer whose maxRecordCount is below our page size (or a page cut by the
// service's transfer limit): it sends a short page AND says more rows exist.
// The paginator used to stop there and report the result as complete.
//
// The second half of the bug: with f=geojson, ArcGIS Online puts
// exceededTransferLimit under `properties`, not at the top level where the
// paginator looked (checked against ROLL_ENTRY 2026-12-30). Both places are
// covered here.
//
// Offline: fetch is stubbed. Run: cd web && node test/pagingShortPage.test.js

import assert from 'node:assert/strict';

if (typeof globalThis.localStorage === 'undefined') {
  const map = new Map();
  globalThis.localStorage = {
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
}

// The stubbed layer: `total` rows, never more than `serverMax` a page.
let layer;
let offsets;
globalThis.fetch = async (_url, opts) => {
  const p = new URLSearchParams(opts?.body || '');
  const offset = Number(p.get('resultOffset') || 0);
  offsets.push(offset);
  const end = layer.stallAt != null && offset >= layer.stallAt
    ? offset
    : Math.min(offset + Number(p.get('resultRecordCount')), offset + layer.serverMax, layer.total);
  const features = [];
  for (let i = offset; i < end; i++) {
    features.push({ type: 'Feature', geometry: null, properties: { OBJECTID: i + 1, Roll_No_Txt: `${i + 1}.000` } });
  }
  const more = end < layer.total ? { exceededTransferLimit: true } : {};
  const body = layer.flagIn === 'properties'
    ? { type: 'FeatureCollection', properties: more, features }
    : { type: 'FeatureCollection', ...more, features };
  return { ok: true, status: 200, json: async () => body };
};

const { searchParcels } = await import('../src/arcgis.js');

async function search(spec) {
  layer = spec;
  offsets = [];
  return searchParcels({ municipality: 'NIVERVILLE (TOWN)' });
}

for (const flagIn of ['properties', 'top level']) {
  // 750 rows behind a 300-row server limit: three pages, all rows, no gaps.
  const all = await search({ total: 750, serverMax: 300, flagIn });
  assert.deepEqual(offsets, [0, 300, 600], `${flagIn}: each page starts where the last one ended`);
  assert.equal(new Set(all.features.map((f) => f.properties.OBJECTID)).size, 750, `${flagIn}: every row once`);
  assert.equal(all._truncated, false, `${flagIn}: a complete result is not marked cut off`);

  // More rows than the 1,000-row search cap: stops at the cap and says so.
  const capped = await search({ total: 5000, serverMax: 300, flagIn });
  assert.equal(capped.features.length, 1000, `${flagIn}: stops at the cap`);
  assert.equal(capped._truncated, true, `${flagIn}: reports the cap`);

  // The service says more exist but sends none: stop, and don't call it complete.
  const stalled = await search({ total: 750, serverMax: 300, stallAt: 300, flagIn });
  assert.deepEqual(offsets, [0, 300], `${flagIn}: an empty page ends the loop`);
  assert.equal(stalled._truncated, true, `${flagIn}: a stalled result is marked cut off`);
}

// An ordinary short last page still ends after one request.
const single = await search({ total: 40, serverMax: 2000, flagIn: 'properties' });
assert.deepEqual(offsets, [0]);
assert.equal(single.features.length, 40);
assert.equal(single._truncated, false);

console.log('short-page paging test passed');
