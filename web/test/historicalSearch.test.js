// lib/historicalSearch.js — the Historical overlay's find-in-snapshot lookup:
// file naming, decoding, and roll / address matching across municipalities.
//
// Run: cd web && node test/historicalSearch.test.js

import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import {
  HISTORICAL_SEARCH_FILE, historicalSearchUrl, decodeHistoricalSearch,
  buildHistoricalSearchIndex, normalizeAddress, searchHistoricalIndex,
} from '../src/lib/historicalSearch.js';

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`  ✓ ${name}`); }
  catch (err) { failed++; console.log(`  ✗ ${name}\n    ${err.message}`); }
}

// Made-up parcels. Grouped by municipality number, sorted by roll (byte
// order) within each, as the builder writes it. Roll 2849.000 exists in two
// municipalities, which is the case Manitoba adds over Winnipeg.
const RAW = {
  schema: 1, snapshot: '2025-02-12', count: 11,
  munis: [
    { no: 101, name: 'ALPHA (RM)', start: 0, count: 5 },
    { no: 205, name: 'BRAVO (CITY)', start: 5, count: 4 },
    { no: 310, name: 'CHARLIE (TOWN)', start: 9, count: 2 },
  ],
  rolls: [
    '100.000', '2849.000', '284950.000', '284950.500', '99.000',
    '1200.000', '2849.000', '28495.000', '500100.000',
    '100.000', '7000.000',
  ],
  addresses: [
    'NE12-34-5W', 'SW 12-34-5W', '5 MAIN ST', '55 MAIN ST', '',
    '5 Main Street', '1501 BRAECREST DR', '2-74 FIRST AVE', '330 RIVER ROAD',
    'PTH 10', '330 RIVER RD',
  ],
  lon: [-101.1, -101.2, -101.3, -101.4, -101.5, -99.1, -99.2, -99.3, -99.4, -97.1, -97.2],
  lat: [50.1, 50.2, 50.3, 50.4, 50.5, 49.1, 49.2, 49.3, 49.4, 49.9, 49.8],
};
const index = buildHistoricalSearchIndex(RAW);
const ids = (res) => res.matches.map((m) => `${m.muniNo}:${m.roll}`);

console.log('historicalSearch');

await test('the lookup sits in the snapshot folder, beside its manifest', () => {
  assert.equal(HISTORICAL_SEARCH_FILE, 'search.json.gz');
  assert.equal(historicalSearchUrl('/gh-data/mb-parcel-history/abc123/', '2025-02-12'),
    '/gh-data/mb-parcel-history/abc123/2025-02-12/search.json.gz');
  assert.equal(historicalSearchUrl('/base', 'latest'), null);
  assert.equal(historicalSearchUrl('/base', ''), null);
});

await test('a gzipped lookup, a plain one, and a page that is not one', async () => {
  const json = Buffer.from(JSON.stringify(RAW));
  const fromGz = await decodeHistoricalSearch(gzipSync(json));
  assert.equal(fromGz.count, 11);
  assert.equal(fromGz.snapshot, '2025-02-12');
  const plain = await decodeHistoricalSearch(json);
  assert.equal(plain.rolls[0], '100.000');
  assert.equal(await decodeHistoricalSearch(Buffer.from('<!doctype html><html></html>')), null);
});

await test('columns of unequal length, or blocks that do not tile them, are refused', () => {
  assert.equal(buildHistoricalSearchIndex({ ...RAW, lat: [1] }), null);
  assert.equal(buildHistoricalSearchIndex({ ...RAW, munis: undefined }), null);
  assert.equal(buildHistoricalSearchIndex({ ...RAW, munis: RAW.munis.slice(0, 2) }), null);
  assert.equal(buildHistoricalSearchIndex({
    ...RAW, munis: [RAW.munis[0], { ...RAW.munis[1], start: 6 }, RAW.munis[2]],
  }), null);
  assert.equal(buildHistoricalSearchIndex({ rolls: [] }), null);
  assert.equal(buildHistoricalSearchIndex(null), null);
});

await test('a match carries its municipality and a point inside the parcel', () => {
  const res = searchHistoricalIndex(index, '500100');
  assert.equal(res.kind, 'roll');
  assert.deepEqual(res.matches, [{
    roll: '500100.000', address: '330 RIVER ROAD', muniNo: 205, muni: 'BRAVO (CITY)', lon: -99.4, lat: 49.4,
  }]);
});

await test('the same roll number in two municipalities lists both, by municipality', () => {
  const res = searchHistoricalIndex(index, '100');
  assert.equal(res.total, 2);
  assert.deepEqual(ids(res), ['101:100.000', '310:100.000']);
});

await test('the picked municipality comes first; the others are still listed', () => {
  assert.deepEqual(ids(searchHistoricalIndex(index, '100', { muniNo: 310 })), ['310:100.000', '101:100.000']);
  assert.deepEqual(ids(searchHistoricalIndex(index, '100', { muniNo: '310' })), ['310:100.000', '101:100.000']);
});

await test('four digits or more: the roll itself first, then rolls that start with it', () => {
  assert.deepEqual(ids(searchHistoricalIndex(index, '2849')),
    ['101:2849.000', '205:2849.000', '101:284950.000', '101:284950.500', '205:28495.000']);
  // A picked municipality outranks exactness.
  assert.deepEqual(ids(searchHistoricalIndex(index, '2849', { muniNo: 205 })),
    ['205:2849.000', '205:28495.000', '101:2849.000', '101:284950.000', '101:284950.500']);
});

await test('fewer than four digits never lists longer rolls', () => {
  assert.deepEqual(ids(searchHistoricalIndex(index, '99')), ['101:99.000']);
  assert.deepEqual(ids(searchHistoricalIndex(index, '120')), []);        // 1200.000 is not roll 120
});

await test('a sub-roll after the dot narrows it; spaces are ignored', () => {
  assert.deepEqual(ids(searchHistoricalIndex(index, '284950')), ['101:284950.000', '101:284950.500']);
  assert.deepEqual(ids(searchHistoricalIndex(index, '284950.5')), ['101:284950.500']);
  assert.deepEqual(ids(searchHistoricalIndex(index, '284 950.000')), ['101:284950.000']);
});

await test('the list is capped and the total says how many matched', () => {
  const res = searchHistoricalIndex(index, '2849', { limit: 2 });
  assert.equal(res.matches.length, 2);
  assert.equal(res.total, 5);
});

await test('a roll that is not in the snapshot matches nothing', () => {
  const res = searchHistoricalIndex(index, '424242');
  assert.equal(res.kind, 'none');
  assert.equal(res.total, 0);
});

await test('a number no roll matches is tried as a civic number', () => {
  const res = searchHistoricalIndex(index, '330');
  assert.equal(res.kind, 'address');
  assert.deepEqual(ids(res), ['205:500100.000', '310:7000.000']);     // same address: by municipality
});

await test('an address: the exact one first, a house number must match whole', () => {
  const res = searchHistoricalIndex(index, '5 main st');
  assert.equal(res.kind, 'address');
  assert.deepEqual(ids(res), ['101:284950.000', '205:1200.000']);        // not 55 Main St
  assert.deepEqual(ids(searchHistoricalIndex(index, 'main')),
    ['101:284950.000', '205:1200.000', '101:284950.500']);
});

await test('street types match whichever way the roll or the query spells them', () => {
  assert.deepEqual(ids(searchHistoricalIndex(index, '5 Main Street')), ['101:284950.000', '205:1200.000']);
  assert.deepEqual(ids(searchHistoricalIndex(index, '330 river rd')), ['205:500100.000', '310:7000.000']);
  assert.deepEqual(ids(searchHistoricalIndex(index, '330 River Road', { muniNo: 310 })), ['310:7000.000', '205:500100.000']);
  assert.deepEqual(ids(searchHistoricalIndex(index, '1501 braecrest drive')), ['205:2849.000']);
});

await test('a quarter section is found however it is spaced', () => {
  assert.equal(normalizeAddress('NE12-34-5W'), 'NE 12 34 5 W');
  assert.equal(normalizeAddress('ne 12-34-5 w'), 'NE 12 34 5 W');
  assert.deepEqual(ids(searchHistoricalIndex(index, 'NE 12-34-5W')), ['101:100.000']);
  assert.deepEqual(ids(searchHistoricalIndex(index, 'sw12 34 5w')), ['101:2849.000']);
  assert.deepEqual(ids(searchHistoricalIndex(index, '12-34-5W')), ['101:100.000', '101:2849.000']);
  assert.deepEqual(ids(searchHistoricalIndex(index, 'NE 1-34-5W')), []);  // section 1 is not section 12
  assert.deepEqual(ids(searchHistoricalIndex(index, 'NE 5-34-12W')), []); // nor is 5-34-12 the same land as 12-34-5
  assert.deepEqual(ids(searchHistoricalIndex(index, 'main 5')), []);      // words in the order typed
});

await test('a unit address is found by its civic number; words match by prefix', () => {
  assert.equal(normalizeAddress('2-74 First Ave.'), '2 74 FIRST AVE');
  assert.deepEqual(ids(searchHistoricalIndex(index, '74 first')), ['205:28495.000']);
  assert.deepEqual(ids(searchHistoricalIndex(index, 'braec')), ['205:2849.000']);
  assert.deepEqual(ids(searchHistoricalIndex(index, 'pth 10')), ['310:100.000']);
});

await test('too little to go on returns nothing', () => {
  assert.equal(searchHistoricalIndex(index, 'e').kind, 'none');
  assert.equal(searchHistoricalIndex(index, '').kind, 'none');
  assert.equal(searchHistoricalIndex(null, '5 main st').kind, 'none');
});

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
