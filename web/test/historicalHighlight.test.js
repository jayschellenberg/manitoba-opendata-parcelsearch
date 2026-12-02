// Unit tests for src/lib/historicalHighlight.js — as-of geometry for the
// search-result highlight under an active Historical (as-of-date) overlay.
//
// Run: cd web && node test/historicalHighlight.test.js

import assert from 'node:assert/strict';
import {
  muniRollKey,
  indexHistoricalGeometry,
  applyHistoricalGeometry,
  snapshotOnlyFeatures,
  existedAsOf,
  asOfLabelPoints,
  applySnapshotRecord,
} from '../src/lib/historicalHighlight.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push(1); console.log(`  ✓ ${name}`); }
  catch (err) { results.push(0); console.log(`  ✗ ${name}\n    ${err.message}`); }
}

// The real one lives in arcgis.js; injected here exactly as main.js injects it.
function canonicalRoll(input) {
  if (input == null) return '';
  const s = String(input).trim();
  if (s === '') return '';
  const m = s.match(/^(\d+)(?:\.(\d*))?$/);
  if (!m) return s;
  return `${m[1]}.${(m[2] || '').padEnd(3, '0').slice(0, 3)}`;
}

const sq = (x, y, size) => ({
  type: 'Polygon',
  coordinates: [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]],
});

const parcel = (muni, roll, geometry, extra = {}) => ({
  type: 'Feature',
  properties: { Muni_Name_With_Typ: muni, Roll_No_Txt: roll, ...extra },
  geometry,
});

console.log('historicalHighlight.js — muniRollKey');

test('folds case and whitespace, canonicalizes the roll', () => {
  assert.equal(
    muniRollKey('brandon  (city)', '562264', canonicalRoll),
    muniRollKey('BRANDON (CITY)', '562264.000', canonicalRoll),
  );
});

test('returns empty when either half is missing', () => {
  assert.equal(muniRollKey('', '562264', canonicalRoll), '');
  assert.equal(muniRollKey('BRANDON (CITY)', null, canonicalRoll), '');
});

console.log('historicalHighlight.js — indexHistoricalGeometry');

test('indexes by muni + roll', () => {
  const idx = indexHistoricalGeometry({
    features: [
      parcel('BRANDON (CITY)', '562264.000', sq(0, 0, 1)),
      parcel('HANOVER (RM)', '562264.000', sq(9, 9, 1)),
    ],
  }, { canonicalRoll });
  assert.equal(idx.size, 2);
  assert.deepEqual(
    idx.get(muniRollKey('BRANDON (CITY)', '562264', canonicalRoll)).coordinates,
    sq(0, 0, 1).coordinates,
  );
});

test('merges a multi-part roll into one MultiPolygon', () => {
  const idx = indexHistoricalGeometry({
    features: [
      parcel('BRANDON (CITY)', '100.000', sq(0, 0, 1)),
      parcel('BRANDON (CITY)', '100.000', sq(5, 5, 1)),
    ],
  }, { canonicalRoll });
  const g = idx.get(muniRollKey('BRANDON (CITY)', '100', canonicalRoll));
  assert.equal(g.type, 'MultiPolygon');
  assert.equal(g.coordinates.length, 2);
});

test('flattens an incoming MultiPolygon rather than nesting it', () => {
  const idx = indexHistoricalGeometry({
    features: [
      parcel('BRANDON (CITY)', '100.000', {
        type: 'MultiPolygon',
        coordinates: [sq(0, 0, 1).coordinates, sq(2, 2, 1).coordinates],
      }),
      parcel('BRANDON (CITY)', '100.000', sq(5, 5, 1)),
    ],
  }, { canonicalRoll });
  const g = idx.get(muniRollKey('BRANDON (CITY)', '100', canonicalRoll));
  assert.equal(g.type, 'MultiPolygon');
  assert.equal(g.coordinates.length, 3);
  assert.equal(typeof g.coordinates[0][0][0][0], 'number');   // ring → point → x
});

test('skips features with no roll, no muni, or no geometry', () => {
  const idx = indexHistoricalGeometry({
    features: [
      parcel('BRANDON (CITY)', '', sq(0, 0, 1)),
      parcel('', '100.000', sq(0, 0, 1)),
      parcel('BRANDON (CITY)', '200.000', null),
      { type: 'Feature' },
    ],
  }, { canonicalRoll });
  assert.equal(idx.size, 0);
});

console.log('historicalHighlight.js — applyHistoricalGeometry');

test('swaps in the as-of boundary and stamps the date', () => {
  // Brandon 562264: 12.23 ac on 2025-02-12, 3.78 ac today after 562314 came off it.
  const idx = indexHistoricalGeometry({
    features: [parcel('BRANDON (CITY)', '562264.000', sq(0, 0, 10))],
  }, { canonicalRoll });
  const today = { type: 'FeatureCollection', features: [
    parcel('BRANDON (CITY)', '562264.000', sq(0, 0, 1), { OBJECTID: 7, _seq: 1 }),
  ] };

  const r = applyHistoricalGeometry(today, idx, { snapshot: '2025-02-12', canonicalRoll });

  assert.equal(r.swapped, 1);
  assert.equal(r.missing, 0);
  assert.deepEqual(r.fc.features[0].geometry.coordinates, sq(0, 0, 10).coordinates);
  assert.equal(r.fc.features[0].properties._asOfGeom, true);
  assert.equal(r.fc.features[0].properties._asOfDate, '2025-02-12');
  // Everything the map and table key off must survive the swap.
  assert.equal(r.fc.features[0].properties.OBJECTID, 7);
  assert.equal(r.fc.features[0].properties._seq, 1);
  // Input untouched — the caller keeps today's geometry for the table/export.
  assert.deepEqual(today.features[0].geometry.coordinates, sq(0, 0, 1).coordinates);
  assert.equal(today.features[0].properties._asOfGeom, undefined);
});

test('a roll with no parcel at that date keeps today geometry and is counted', () => {
  const idx = indexHistoricalGeometry({
    features: [parcel('BRANDON (CITY)', '100.000', sq(0, 0, 10))],
  }, { canonicalRoll });
  const today = { type: 'FeatureCollection', features: [
    parcel('BRANDON (CITY)', '100.000', sq(0, 0, 1)),
    parcel('BRANDON (CITY)', '999.000', sq(3, 3, 1)),     // created since
  ] };

  const r = applyHistoricalGeometry(today, idx, { snapshot: '2025-02-12', canonicalRoll });

  assert.equal(r.swapped, 1);
  assert.equal(r.missing, 1);
  assert.deepEqual(r.missingRolls, ['999.000']);
  assert.deepEqual(r.fc.features[1].geometry.coordinates, sq(3, 3, 1).coordinates);
  assert.equal(r.fc.features[1].properties._asOfGeom, undefined);
});

test('never borrows another municipality parcel that shares a roll', () => {
  const idx = indexHistoricalGeometry({
    features: [parcel('BRANDON (CITY)', '562264.000', sq(0, 0, 10))],
  }, { canonicalRoll });
  const today = { type: 'FeatureCollection', features: [
    parcel('HANOVER (RM)', '562264.000', sq(50, 50, 1)),
  ] };

  const r = applyHistoricalGeometry(today, idx, { snapshot: '2025-02-12', canonicalRoll });

  assert.equal(r.swapped, 0);
  // Out of the overlay's scope, so not reported as a missing as-of parcel.
  assert.equal(r.missing, 0);
  assert.deepEqual(r.missingRolls, []);
  assert.equal(r.fc, today);          // untouched, same object
});

test('dedupes missingRolls across repeated features of one roll', () => {
  const idx = indexHistoricalGeometry({
    features: [parcel('BRANDON (CITY)', '100.000', sq(0, 0, 10))],
  }, { canonicalRoll });
  const today = { type: 'FeatureCollection', features: [
    parcel('BRANDON (CITY)', '999.000', sq(3, 3, 1), { _saleDate: '2026-01-01' }),
    parcel('BRANDON (CITY)', '999.000', sq(3, 3, 1), { _saleDate: '2024-05-05' }),
  ] };

  const r = applyHistoricalGeometry(today, idx, { snapshot: '2025-02-12', canonicalRoll });

  assert.equal(r.missing, 2);                    // features
  assert.deepEqual(r.missingRolls, ['999.000']); // distinct rolls
});

test('empty index or empty result set is a no-op returning the same object', () => {
  const today = { type: 'FeatureCollection', features: [parcel('BRANDON (CITY)', '1.000', sq(0, 0, 1))] };
  assert.equal(applyHistoricalGeometry(today, new Map(), { canonicalRoll }).fc, today);
  assert.equal(applyHistoricalGeometry(today, null, { canonicalRoll }).fc, today);
  const empty = { type: 'FeatureCollection', features: [] };
  assert.equal(applyHistoricalGeometry(empty, new Map([['k', sq(0, 0, 1)]]), { canonicalRoll }).fc, empty);
});

test('handles a null/undefined FeatureCollection', () => {
  const r = applyHistoricalGeometry(null, new Map(), { canonicalRoll });
  assert.deepEqual(r.fc.features, []);
  assert.equal(r.swapped, 0);
});

console.log('historicalHighlight.js — snapshotOnlyFeatures');

const shard = { type: 'FeatureCollection', features: [
  parcel('BRANDON (CITY)', '562264.000', sq(0, 0, 10), { Property_Address: '1501 BRAECREST DR' }),
  parcel('BRANDON (CITY)', '10652.000', sq(20, 20, 1), { Property_Address: '12 OLD ST' }),
  parcel('BRANDON (CITY)', '10652.000', sq(22, 22, 1), { Property_Address: '12 OLD ST' }),
  parcel('BRANDON (CITY)', '777.000', sq(30, 30, 1), { Property_Address: '14 OLD ST' }),
] };
const liveNow = { type: 'FeatureCollection', features: [
  parcel('BRANDON (CITY)', '562264.000', sq(0, 0, 1), { OBJECTID: 7 }),
] };
const changeRolls = {
  '10652.000': [{ fs: '2025-02-12', cna: '2026-07-01', c: 'retired', to: ['10686.000'] }],
  '562264.000': [{ fs: '2025-02-12', cna: '2026-07-01' }, { fs: '2026-07-01', cna: null }],
};
const onOldSt = (p) => /OLD ST/.test(p.Property_Address || '');

test('adds the rows only the snapshot has, one per roll, marked as such', () => {
  const idx = indexHistoricalGeometry(shard, { canonicalRoll });
  const got = snapshotOnlyFeatures(shard, liveNow, onOldSt,
    { snapshot: '2025-02-12', canonicalRoll, geomByKey: idx, changeRolls });
  assert.deepEqual(got.map((f) => f.properties.Roll_No_Txt), ['10652.000', '777.000']);
  const [retired, quiet] = got;
  assert.equal(retired.properties._asOfOnly, true);
  assert.equal(retired.properties._asOfSnapshot, '2025-02-12');
  assert.equal(retired.properties._asOfRetired, true);
  assert.equal(retired.properties._asOfSuccessors, '10686.000');
  assert.equal(retired.geometry.type, 'MultiPolygon');          // both parts of the roll
  assert.equal(retired.properties.Property_Address, '12 OLD ST');
  // The change history says nothing about 777: no retired claim.
  assert.equal(quiet.properties._asOfRetired, undefined);
  assert.ok(retired.properties.OBJECTID >= 2_050_000_000);
  assert.notEqual(retired.properties.OBJECTID, quiet.properties.OBJECTID);
  // The shard is not touched.
  assert.equal(shard.features[1].properties._asOfOnly, undefined);
});

test('a roll today\'s search already returned is not added again', () => {
  const got = snapshotOnlyFeatures(shard, liveNow, () => true, { snapshot: '2025-02-12', canonicalRoll });
  assert.deepEqual(got.map((f) => f.properties.Roll_No_Txt), ['10652.000', '777.000']);
});

test('a roll that still has a current version is not called retired', () => {
  const got = snapshotOnlyFeatures(shard, { features: [] }, (p) => p.Roll_No_Txt === '562264.000',
    { snapshot: '2025-02-12', canonicalRoll, changeRolls });
  assert.equal(got.length, 1);
  assert.equal(got[0].properties._asOfRetired, undefined);
});

test('the same roll number in another municipality does not hide it', () => {
  const elsewhere = { features: [parcel('HANOVER (RM)', '10652.000', sq(50, 50, 1))] };
  const got = snapshotOnlyFeatures(shard, elsewhere, (p) => p.Roll_No_Txt === '10652.000', { canonicalRoll });
  assert.equal(got.length, 1);
});

test('nothing matches, no test given, or no shard: nothing added', () => {
  assert.deepEqual(snapshotOnlyFeatures(shard, liveNow, () => false, { canonicalRoll }), []);
  assert.deepEqual(snapshotOnlyFeatures(shard, liveNow, null, { canonicalRoll }), []);
  assert.deepEqual(snapshotOnlyFeatures(null, liveNow, () => true, { canonicalRoll }), []);
});

console.log('historicalHighlight.js — existedAsOf');

test('a roll created since the as-of date is left out; the rest keep their order', () => {
  const idx = indexHistoricalGeometry({ features: [
    parcel('BRANDON (CITY)', '562264.000', sq(0, 0, 10)),
    parcel('BRANDON (CITY)', '100.000', sq(20, 20, 1)),
  ] }, { canonicalRoll });
  const fc = { features: [
    parcel('BRANDON (CITY)', '562264', sq(0, 0, 1)),
    parcel('BRANDON (CITY)', '562314.000', sq(5, 5, 1)),            // carved off since
    parcel('BRANDON (CITY)', '562314.000', sq(5, 5, 1)),            // same roll twice
    parcel('BRANDON (CITY)', '100.000', sq(20, 20, 1)),
  ] };
  const r = existedAsOf(fc, idx, { canonicalRoll });
  assert.deepEqual(r.features.map((f) => f.properties.Roll_No_Txt), ['562264', '100.000']);
  assert.deepEqual(r.dropped, ['562314.000']);
});

test('other municipalities and rows taken from the snapshot are never judged', () => {
  const idx = indexHistoricalGeometry({ features: [parcel('BRANDON (CITY)', '100.000', sq(0, 0, 1))] }, { canonicalRoll });
  const fc = { features: [
    parcel('HANOVER (RM)', '999.000', sq(50, 50, 1)),
    parcel('BRANDON (CITY)', '10652.000', sq(3, 3, 1), { _asOfOnly: true }),
    parcel('', '5.000', sq(1, 1, 1)),
  ] };
  const r = existedAsOf(fc, idx, { canonicalRoll });
  assert.equal(r.features.length, 3);
  assert.deepEqual(r.dropped, []);
});

test('no snapshot loaded: everything is kept', () => {
  const fc = { features: [parcel('BRANDON (CITY)', '1.000', sq(0, 0, 1))] };
  assert.equal(existedAsOf(fc, null, { canonicalRoll }).features.length, 1);
  assert.equal(existedAsOf(fc, new Map(), { canonicalRoll }).features.length, 1);
  assert.deepEqual(existedAsOf(null, new Map(), { canonicalRoll }).features, []);
});

console.log('historicalHighlight.js — asOfLabelPoints');

test('one point per roll, inside the lot, with the label fields', () => {
  const fc = { features: [
    parcel('BRANDON (CITY)', '10652.000', sq(0, 0, 2), { Property_Address: '338 10TH ST' }),
    parcel('BRANDON (CITY)', '10686.000', sq(0, 2, 1), { Property_Address: '332 10TH ST' }),
  ] };
  const out = asOfLabelPoints(fc, {
    rollDisplay: (r) => String(r).replace(/[.]000$/, ''),
    civicAddress: (a) => a,
    acres: () => 0.14,
  });
  assert.equal(out.features.length, 2);
  const a = out.features[0];
  assert.deepEqual(a.geometry, { type: 'Point', coordinates: [1, 1] });
  assert.deepEqual(a.properties, {
    Roll_No_Txt: '10652.000', Muni_Name_With_Typ: 'BRANDON (CITY)',
    _rollDisplay: '10652', _civicAddress: '338 10TH ST', _acres: 0.14,
  });
  assert.equal(out.features[1].properties._civicAddress, '332 10TH ST');
});

test('a roll in several parts is labelled once, on its largest part', () => {
  const fc = { features: [
    parcel('BRANDON (CITY)', '100.000', sq(0, 0, 1)),
    parcel('BRANDON (CITY)', '100.000', sq(10, 10, 4)),
  ] };
  const out = asOfLabelPoints(fc);
  assert.equal(out.features.length, 1);
  assert.deepEqual(out.features[0].geometry.coordinates, [12, 12]);
});

test('an L-shaped lot gets a point on its own land, not in the notch', () => {
  // L: 4 wide along the bottom, 1 wide up the left side. The bounding-box
  // centre (2, 2) is in the notch.
  const L = { type: 'Polygon', coordinates: [[[0, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4], [0, 0]]] };
  const out = asOfLabelPoints({ features: [parcel('X (RM)', '7.000', L)] });
  assert.deepEqual(out.features[0].geometry.coordinates, [0.5, 2]);
});

test('no address, no acreage, no geometry', () => {
  const out = asOfLabelPoints({ features: [
    parcel('X (RM)', '1.000', sq(0, 0, 2)),
    parcel('X (RM)', '2.000', null),
    parcel('X (RM)', '', sq(0, 0, 2)),
  ] });
  assert.equal(out.features.length, 1);
  assert.equal(out.features[0].properties._civicAddress, '');
  assert.equal(out.features[0].properties._acres, 0.1);
  assert.deepEqual(asOfLabelPoints(null).features, []);
});

// ---- applySnapshotRecord: the grid answers for the as-of date ----

test('a surviving roll takes the snapshot record and outline, link stays today’s', () => {
  const live = { type: 'FeatureCollection', features: [{
    type: 'Feature', geometry: sq(0, 0, 3),
    properties: { OBJECTID: 7, Muni_Name_With_Typ: 'BRANDON (CITY)', Roll_No_Txt: '10686.000',
      Property_Address: '338 10TH ST', Frontage_or_Area: '75 FEET', Dwelling_Units: 1,
      Total_Value: '$74,900', Asmt_Roll: '2026 Tax Assessment Roll', Asmt_Rpt_Url: 'https://x/today' },
  }] };
  const shard = { features: [{
    type: 'Feature', geometry: sq(0, 0, 1),
    properties: { Muni_Name_With_Typ: 'BRANDON (CITY)', Roll_No_Txt: '10686.000',
      Property_Address: '332 10TH ST', Frontage_or_Area: '25 FEET', Dwelling_Units: 1,
      Total_Value: '$155,900', Asmt_Roll: '2025 Tax Assessment Roll', Asmt_Rpt_Url: 'https://x/2025' },
  }] };
  const { fc, applied } = applySnapshotRecord(live, shard, { snapshot: '2025-02-12', canonicalRoll });
  assert.equal(applied, 1);
  const p = fc.features[0].properties;
  assert.equal(p.Property_Address, '332 10TH ST');
  assert.equal(p.Frontage_or_Area, '25 FEET');
  assert.equal(p.Total_Value, '$155,900');
  assert.equal(p.Asmt_Rpt_Url, 'https://x/today');
  assert.equal(p.OBJECTID, 7);
  assert.equal(p._asOfRow, true);
  assert.equal(p._asOfSnapshot, '2025-02-12');
  assert.equal(p._asOfGeom, true);
  assert.deepEqual(p._today, { Property_Address: '338 10TH ST', Frontage_or_Area: '75 FEET',
    Total_Value: '$74,900', Asmt_Roll: '2026 Tax Assessment Roll' });
  assert.deepEqual(fc.features[0].geometry, sq(0, 0, 1));
  // The search result itself is not touched (it can be a cached object).
  assert.equal(live.features[0].properties.Property_Address, '338 10TH ST');
  assert.deepEqual(live.features[0].geometry, sq(0, 0, 3));
});

test('rows the snapshot does not hold, and its own rows, pass through', () => {
  const other = parcel('WINKLER (CITY)', '5.000', sq(0, 0, 1));
  const own = parcel('BRANDON (CITY)', '9.000', sq(0, 0, 1));
  own.properties._asOfOnly = true;
  const live = { type: 'FeatureCollection', features: [other, own] };
  const shard = { features: [parcel('BRANDON (CITY)', '9.000', sq(5, 5, 1))] };
  const r = applySnapshotRecord(live, shard, { snapshot: '2025-02-12', canonicalRoll });
  assert.equal(r.applied, 0);
  assert.equal(r.fc, live);
  assert.equal(applySnapshotRecord(live, null).applied, 0);
});

test('a multi-part roll takes its merged outline from the index', () => {
  const live = { type: 'FeatureCollection', features: [parcel('X (RM)', '1.000', sq(0, 0, 9))] };
  const shard = { features: [parcel('X (RM)', '1.000', sq(0, 0, 1)), parcel('X (RM)', '1.000', sq(4, 4, 1))] };
  const geomByKey = indexHistoricalGeometry(shard, { canonicalRoll });
  const { fc } = applySnapshotRecord(live, shard, { canonicalRoll, geomByKey });
  assert.equal(fc.features[0].geometry.type, 'MultiPolygon');
  assert.equal(fc.features[0].properties._today, undefined);
});

const passed = results.reduce((a, b) => a + b, 0);
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);
