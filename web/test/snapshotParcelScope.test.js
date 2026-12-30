// The Aerial Pack's photos show the neighbouring parcel lines and roll
// numbers. Those layers draw nothing until setMuniParcelsScope names the
// municipalities: the export missed that when they moved to vector tiles
// (2026-08-23), and every photo since came out without them.
//
// Run: cd web && node test/snapshotParcelScope.test.js

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/snapshotExport.js', import.meta.url), 'utf8');
const loop = src.slice(src.indexOf('for (const group of groups)'), src.indexOf('captureSnapshotWithRetry({'));
assert.ok(loop.length > 0, 'the per-group loop was not found');
assert.match(loop, /setMuniParcelsScope\(map, group\.muniNames\)/, 'the export must scope the parcel layers to each group');

console.log('snapshotParcelScope.test.js: all assertions passed');
