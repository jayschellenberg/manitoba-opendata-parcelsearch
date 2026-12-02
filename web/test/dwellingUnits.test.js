// Unit tests for src/lib/dwellingUnits.js — the per-location dwelling-unit
// tally written into the parcel tiles, the popup text and the layer probe.
//
// Run: cd web && node test/dwellingUnits.test.js

import assert from 'node:assert/strict';
import {
  tallyDwellingUnits, dwellingUnitFeatures, dwellingUnitPopupLines, dwellingUnitHtml,
  parcelTilesHaveLayer, DU_SOURCE_LAYER, DU_COLOR_STEPS,
} from '../src/lib/dwellingUnits.js';

// ---- tally: one point per location, condo units summed ----
const tally = new Map();
assert.equal(tallyDwellingUnits(tally, [-97.1, 49.9], 1, 'STEINBACH (CITY)'), true);
// Three condo units on one footprint, one roll each.
for (let i = 0; i < 3; i++) assert.equal(tallyDwellingUnits(tally, [-97.2, 49.8], '1', 'STEINBACH (CITY)'), true);
assert.equal(tallyDwellingUnits(tally, [-97.3, 49.7], 24, 'BRANDON (CITY)'), true);
// Nothing to count: no units, blank, not a number, no label point.
assert.equal(tallyDwellingUnits(tally, [-97.4, 49.6], 0, 'X'), false);
assert.equal(tallyDwellingUnits(tally, [-97.4, 49.6], null, 'X'), false);
assert.equal(tallyDwellingUnits(tally, [-97.4, 49.6], '', 'X'), false);
assert.equal(tallyDwellingUnits(tally, [-97.4, 49.6], 'n/a', 'X'), false);
assert.equal(tallyDwellingUnits(tally, null, 2, 'X'), false);

const feats = dwellingUnitFeatures(tally);
assert.equal(feats.length, 3);
assert.deepEqual(feats.map((f) => [f.properties._du, f.properties._n]), [[1, 1], [3, 3], [24, 1]]);
assert.equal(feats[1].geometry.type, 'Point');
assert.deepEqual(feats[1].geometry.coordinates, [-97.2, 49.8]);
assert.equal(feats[2].properties.Muni_Name_With_Typ, 'BRANDON (CITY)');
assert.deepEqual(Object.keys(feats[0].properties), ['_du', '_n', 'Muni_Name_With_Typ']);
// Neighbours a metre apart stay separate.
const near = new Map();
tallyDwellingUnits(near, [-97.10000, 49.9], 1, 'X');
tallyDwellingUnits(near, [-97.10002, 49.9], 1, 'X');
assert.equal(near.size, 2);

// ---- popup ----
const one = dwellingUnitPopupLines({ _du: 1, _n: 1, Muni_Name_With_Typ: 'STEINBACH (CITY)' }, '2026-12-16');
assert.equal(one.heading, '1 dwelling unit');
assert.equal(one.lines[0].text, 'STEINBACH (CITY)');
assert.equal(one.lines[1].text, 'Assessment-reported count for this roll');
assert.ok(one.lines[2].text.includes('2026-12-16'));
assert.equal(one.lines[2].small, true);
const condo = dwellingUnitPopupLines({ _du: 52, _n: 52 });
assert.equal(condo.heading, '52 dwelling units');
assert.ok(condo.lines[0].text.startsWith('Total of 52 rolls'));
assert.ok(condo.lines[1].text.includes('the last tile build'));
const html = dwellingUnitHtml({ _du: 2, _n: 1, Muni_Name_With_Typ: '<b>X' });
assert.ok(html.includes('&lt;b&gt;X'));
assert.ok(!html.includes('<b>X'));

// ---- colour steps ascend ----
assert.deepEqual(DU_COLOR_STEPS.map((s) => s.min), [2, 5, 20, 100]);

// ---- archive probe ----
const archive = (layers) => () => ({ getMetadata: async () => ({ vector_layers: layers.map((id) => ({ id })) }) });
assert.deepEqual(await parcelTilesHaveLayer('a', DU_SOURCE_LAYER, archive(['parcels', 'parcels-labels', 'parcels-du'])), { ok: true, has: true });
assert.deepEqual(await parcelTilesHaveLayer('b', DU_SOURCE_LAYER, archive(['parcels', 'parcels-labels'])), { ok: true, has: false });
// The answer is cached per archive...
assert.deepEqual(await parcelTilesHaveLayer('b', DU_SOURCE_LAYER, archive(['parcels-du'])), { ok: true, has: false });
// ...but a failed read is not, so the next toggle can retry.
const broken = () => ({ getMetadata: async () => { throw new Error('offline'); } });
const failed = await parcelTilesHaveLayer('c', DU_SOURCE_LAYER, broken);
assert.equal(failed.ok, false);
assert.equal(failed.reason, 'offline');
assert.deepEqual(await parcelTilesHaveLayer('c', DU_SOURCE_LAYER, archive(['parcels-du'])), { ok: true, has: true });

console.log('dwellingUnits.test.js: all assertions passed');
