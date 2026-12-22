// Unit tests for the pure helpers in scripts/refresh-wayback.mjs — the
// auto-refresh detector. The networked detection is verified by running
// the script live; here we lock down the tile math, config parsing, and
// (critically) the one-per-year list that must never drop a year.
//
// Run: cd web && node test/waybackRefresh.test.js

import assert from 'node:assert/strict';
import {
  lngLatToTile,
  parseReleases,
  parseVersionsLiteral,
  formatVersionsLiteral,
  yearlyVersions,
  SAMPLE_ZOOMS,
} from '../scripts/refresh-wayback.mjs';

// ---- lngLatToTile (standard slippy-tile math) ----------------------
{
  // z0 = one tile.
  assert.deepEqual(lngLatToTile(-45, 45, 0), { z: 0, x: 0, y: 0 });
  // Null Island at z1 sits at the 4-tile seam -> x=1, y=1.
  assert.deepEqual(lngLatToTile(0, 0, 1), { z: 1, x: 1, y: 1 });
  // Winnipeg at z12.
  assert.deepEqual(lngLatToTile(-97.14, 49.9, 12), { z: 12, x: 942, y: 1390 });
}

// ---- parseReleases (config -> newest-first list) -------------------
{
  const config = {
    10: { itemTitle: 'World Imagery (Wayback 2014-02-20)' },
    7110: {
      itemTitle: 'World Imagery (Wayback 2022-11-02)',
      metadataLayerUrl: 'https://metadata.maptiles.arcgis.com/arcgis/rest/services/World_Imagery_Metadata_2022_r14/MapServer',
    },
    645: { itemTitle: 'World Imagery (Wayback 2019-06-26)' },
    999: { itemTitle: 'No date here' }, // ignored
  };
  const rel = parseReleases(config);
  assert.deepEqual(rel, [
    { release: 7110, date: '2022-11-02', meta: '2022_r14' },
    { release: 645, date: '2019-06-26' },
    { release: 10, date: '2014-02-20' },
  ]);
}

// ---- parseVersionsLiteral / formatVersionsLiteral round-trip -------
{
  const literal = formatVersionsLiteral([
    { date: '2022-11-02', release: 7110, meta: '2022_r14' },
    { date: '2014-02-20', release: 10 },
  ]);
  assert.ok(literal.startsWith('export const WAYBACK_VERSIONS = ['));
  assert.deepEqual(parseVersionsLiteral(literal), [
    { date: '2022-11-02', release: 7110, meta: '2022_r14' },
    { date: '2014-02-20', release: 10 },
  ]);
}

// ---- close-up imagery must be sampled --------------------------------
// Sampling only the zoomed-out mosaic hid every change after Nov 2022.
assert.ok(Math.max(...SAMPLE_ZOOMS) >= 16);

// ---- yearlyVersions: one per year, last release, never drop a year ---
{
  const releases = [
    { release: 6, date: '2026-12-17', meta: '2026_r12' },
    { release: 5, date: '2026-01-29', meta: '2026_r01' },
    { release: 4, date: '2025-12-18', meta: '2025_r12' },
    { release: 3, date: '2024-12-12', meta: '2024_r13' },
    { release: 2, date: '2022-12-14', meta: '2022_r15' },
    { release: 1, date: '2022-11-02', meta: '2022_r14' },
  ];
  const existing = [
    { date: '2022-11-02', release: 1 }, // not in detected: year kept, moved to its last release
    { date: '2013-05-01', release: 99 }, // unknown to Esri: kept as is
  ];
  const detected = [
    { date: '2026-01-29', release: 5 },
    { date: '2024-12-12', release: 3 },
  ];
  const out = yearlyVersions(existing, detected, releases);
  // 2025 had releases but no Manitoba change, so it is not listed.
  assert.deepEqual(out.map((v) => v.release), [6, 3, 2, 99]);
  // Running it again on its own output changes nothing.
  assert.deepEqual(yearlyVersions(out, detected, releases), out);
}

console.log('waybackRefresh.test.js: all assertions passed');
