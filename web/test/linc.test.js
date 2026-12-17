// LINC in the Roll # box — "<3-digit municipality number>R<9-digit roll>".
//
// A LINC names one parcel province-wide, so a search by LINC needs no
// municipality picked (Jason, 2026-12-17). This pins:
//
//   - the parser (lib/linc.js), against the form the offline pipelines build
//     (mao-assembly 1CombineMBFiles.R, r/parcel_history_lib.R make_linc);
//   - what a Roll # input sends to the parcel query: plain rolls as an
//     IN-list, LINCs as (municipality number, roll) keys;
//   - the query itself, live and snapshot, with fetch stubbed: a LINC must
//     reach the service scoped to its municipality, never as a bare roll
//     (which would return the same-numbered parcel in another municipality);
//   - the not-found diagnostic, and the rewrite used when a municipality IS
//     picked.
//
// Offline by design.
//
// Run: cd web && node test/linc.test.js

import assert from 'node:assert/strict';
import { parseLinc, hasLinc } from '../src/lib/linc.js';

// arcgis.js reaches for browser storage at import time.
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

const {
  _internals, searchParcels, setRollEntrySnapshot,
  missingRollsFromResults, scopeRollInputToMuni,
} = await import('../src/arcgis.js');
const { rollSearchTargets } = _internals;

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, status: 'pass' });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push({ name, status: 'fail', err });
    console.log(`  ✗ ${name}\n    ${err.message}`);
  }
}

// The R builders, restated: municipality number, "R", the roll with its dot
// removed, left-padded to nine digits.
const makeLinc = (muniNo, rollTxt) => `${muniNo}R${String(rollTxt).replace('.', '').padStart(9, '0')}`;

console.log('parseLinc');

await test('reads municipality and roll out of the documented example', () => {
  assert.deepEqual(parseLinc('168R707400000'), { linc: '168R707400000', muniNo: 168, roll: '707400.000' });
});

await test('strips the padding from a short roll and keeps the sub-roll', () => {
  assert.equal(parseLinc('101R000100000').roll, '100.000');
  assert.equal(parseLinc('135R012345010').roll, '12345.010');
  assert.equal(parseLinc('135R000012500').roll, '12.500');
});

await test('round-trips what the pipelines build, for every roll length in the data', () => {
  // Roll_No_Txt runs from 2 to 6 whole digits province-wide (legal index,
  // 2026-12-17), always with a 3-digit sub-roll.
  for (const [muni, roll] of [[101, '10.000'], [163, '707400.000'], [792, '4321.500'],
    [340, '98765.010'], [168, '100.001']]) {
    const linc = makeLinc(muni, roll);
    assert.equal(linc.length, 13, `${linc} should be 3 + R + 9`);
    assert.deepEqual(parseLinc(linc), { linc, muniNo: muni, roll });
  }
});

await test('accepts a lower-case r and surrounding space', () => {
  assert.equal(parseLinc(' 168r707400000 ').roll, '707400.000');
  assert.equal(parseLinc('168r707400000').linc, '168R707400000');
});

await test('a plain roll is not a LINC', () => {
  for (const v of ['707400', '707400.000', '3600.01', '', null, undefined, 'abc']) {
    assert.equal(parseLinc(v), null, `${v} should not parse as a LINC`);
  }
});

await test('a short roll part is refused rather than guessed', () => {
  // "168R7074" could be roll 7074 or roll 7.074.
  assert.equal(parseLinc('168R7074'), null);
  assert.equal(parseLinc('168R70740000'), null);     // 8 digits
  assert.equal(parseLinc('68R707400000'), null);     // 2-digit municipality
  assert.equal(parseLinc('1680R707400000'), null);   // 4-digit municipality
  assert.equal(parseLinc('168R707400.000'), null);   // the dot is not part of a LINC
  assert.equal(parseLinc('168-707400000'), null);
});

await test('hasLinc spots one among plain rolls', () => {
  assert.equal(hasLinc(['3600', '168R707400000']), true);
  assert.equal(hasLinc(['3600', '3700.010']), false);
  assert.equal(hasLinc([]), false);
  assert.equal(hasLinc(null), false);
});

console.log('\nrollSearchTargets');

await test('a LINC becomes a municipality + roll key, not a roll', () => {
  assert.deepEqual(rollSearchTargets('168R707400000'), {
    rolls: [],
    keys: [{ muni_no: 168, roll_no_txt: '707400.000' }],
  });
});

await test('plain rolls and LINCs split, each deduplicated', () => {
  const t = rollSearchTargets('3600, 168R707400000 163R707400000; 3600.000 & 168r707400000');
  assert.deepEqual(t.rolls, ['3600.000']);
  assert.deepEqual(t.keys, [
    { muni_no: 168, roll_no_txt: '707400.000' },
    { muni_no: 163, roll_no_txt: '707400.000' },
  ]);
});

await test('empty input asks for nothing', () => {
  assert.deepEqual(rollSearchTargets(''), { rolls: [], keys: [] });
  assert.deepEqual(rollSearchTargets(null), { rolls: [], keys: [] });
});

console.log('\nscopeRollInputToMuni');

await test('a LINC in the picked municipality becomes its plain roll', () => {
  assert.deepEqual(scopeRollInputToMuni('168R707400000', 168), { roll: '707400.000', elsewhere: [] });
});

await test('a LINC in another municipality is set aside, never searched as a bare roll', () => {
  const s = scopeRollInputToMuni('3600, 163R707400000, 168R012345010', 168);
  assert.equal(s.roll, '3600,12345.010');
  assert.deepEqual(s.elsewhere, [{ token: '163R707400000', muniNo: 163 }]);
});

await test('a roll typed both ways is kept once', () => {
  assert.equal(scopeRollInputToMuni('707400, 168R707400000', 168).roll, '707400');
});

await test('every LINC elsewhere leaves no roll at all', () => {
  const s = scopeRollInputToMuni('163R707400000 176R707400000', 168);
  assert.equal(s.roll, '');
  assert.equal(s.elsewhere.length, 2);
});

console.log('\nmissingRollsFromResults');

const parcel = (muniNo, roll, oid) => ({
  type: 'Feature',
  geometry: null,
  properties: { OBJECTID: oid, Roll_No_Txt: roll, Municipality: `${muniNo} - SOMEWHERE` },
});

await test('a LINC is found only by the parcel in its own municipality', () => {
  // Roll 707400 came back, but from 163 — that does not answer the 168 LINC.
  const fc = { features: [parcel(163, '707400.000', 1)] };
  assert.deepEqual(missingRollsFromResults('168R707400000', fc), ['168R707400000']);
  assert.deepEqual(missingRollsFromResults('163R707400000', fc), []);
  // The plain roll still matches whichever municipality returned it.
  assert.deepEqual(missingRollsFromResults('707400', fc), []);
});

await test('missing entries come back as typed, in order', () => {
  const fc = { features: [parcel(168, '100.000', 1)] };
  assert.deepEqual(
    missingRollsFromResults('163R000100000, 168R000100000, 9999, 100', fc),
    ['163R000100000', '9999'],
  );
});

console.log('\nsearchParcels (fetch stubbed)');

// Answers a Roll_Entry query from a tiny province: roll 707400.000 exists in
// municipalities 163 and 176 (as it does in the real data), 12345.010 in 168.
const PROVINCE = [parcel(163, '707400.000', 11), parcel(176, '707400.000', 12), parcel(168, '12345.010', 13)];
let wheres = [];
function stubLiveService() {
  wheres = [];
  globalThis.fetch = async (_url, opts) => {
    const where = new URLSearchParams(opts?.body || '').get('where') || '';
    wheres.push(where);
    // Each OR'd group is "(Municipality LIKE 'N - %' AND Roll_No_Txt IN (...))";
    // a bare IN-list has no municipality and matches province-wide.
    const groups = [...where.matchAll(/(?:Municipality LIKE '(\d+) - %' AND )?Roll_No_Txt IN \(([^)]*)\)/g)];
    const scopedTo = where.match(/Muni_Name_With_Typ = '(\d+)'/)?.[1];
    const features = PROVINCE.filter((f) => {
      const muni = f.properties.Municipality.split(' ')[0];
      if (scopedTo && muni !== scopedTo) return false;
      return groups.some(([, m, list]) => (!m || m === muni)
        && list.split(',').map((s) => s.trim().replace(/^'|'$/g, '')).includes(f.properties.Roll_No_Txt));
    });
    return {
      ok: true,
      status: 200,
      json: async () => ({ type: 'FeatureCollection', features, exceededTransferLimit: false }),
    };
  };
}
const munisOf = (fc) => fc.features.map((f) => f.properties.Municipality.split(' ')[0]).sort();

await test('a LINC with no municipality finds the one parcel it names', async () => {
  stubLiveService();
  const fc = await searchParcels({ roll: '163R707400000' });
  assert.deepEqual(munisOf(fc), ['163']);
  assert.equal(wheres.length, 1);
  assert.match(wheres[0], /Municipality LIKE '163 - %' AND Roll_No_Txt IN \('707400\.000'\)/);
  // The failure this guards: the LINC sent as a roll, or the roll sent bare.
  assert.ok(!wheres[0].includes('163R707400000'), 'the LINC itself must not reach the service as a roll');
});

await test('the same roll typed plain, with no municipality, still returns every municipality', async () => {
  stubLiveService();
  assert.deepEqual(munisOf(await searchParcels({ roll: '707400' })), ['163', '176']);
});

await test('LINCs in different municipalities resolve in one search', async () => {
  stubLiveService();
  const fc = await searchParcels({ roll: '163R707400000, 168R012345010' });
  assert.deepEqual(munisOf(fc), ['163', '168']);
});

await test('plain rolls and LINCs together: both answers, each parcel once', async () => {
  stubLiveService();
  // 707400 plain returns 163 and 176; the LINC returns 163 again.
  const fc = await searchParcels({ roll: '707400, 163R707400000, 168R012345010' });
  assert.deepEqual(munisOf(fc), ['163', '168', '176']);
  assert.equal(wheres.length, 2, 'one query for the keys, one for the roll list');
});

await test('with a municipality picked, a LINC in another one does not come back', async () => {
  stubLiveService();
  // The stub reads the picked municipality as its number, for brevity.
  const fc = await searchParcels({ municipality: '176', roll: '163R707400000' });
  assert.equal(fc.features.length, 0);
  assert.match(wheres[0], /Muni_Name_With_Typ = '176' AND \(\(Municipality LIKE '163 - %'/);
});

await test('a LINC alone is a search (no "enter a field" empty result)', async () => {
  stubLiveService();
  await searchParcels({ roll: '168R012345010' });
  assert.equal(wheres.length, 1);
});

console.log('\nsearchParcels, snapshot mode');

await test('a LINC with no municipality resolves through the snapshot manifest', async () => {
  const shards = {
    'rockwood.json': { type: 'FeatureCollection', features: [parcel(168, '12345.010', 1), parcel(168, '707400.000', 2)] },
    'hanover.json': { type: 'FeatureCollection', features: [parcel(163, '707400.000', 3)] },
  };
  const fetched = [];
  globalThis.fetch = async (url) => {
    const name = String(url).split('/').pop();
    fetched.push(name);
    return { ok: !!shards[name], status: shards[name] ? 200 : 404, json: async () => shards[name] };
  };
  setRollEntrySnapshot({ munis: {
    'ROCKWOOD (RM)': { file: 'rockwood.json', muni_no: 168 },
    'HANOVER (RM)': { file: 'hanover.json', muni_no: 163 },
  } });
  try {
    const fc = await searchParcels({ roll: '163R707400000' });
    assert.deepEqual(fc.features.map((f) => f.properties.OBJECTID), [3]);
    assert.deepEqual(fetched, ['hanover.json'], 'only the LINC\'s own municipality is loaded');

    // Picked municipality + LINC: the LINC's own municipality still decides.
    const inRockwood = await searchParcels({ municipality: 'ROCKWOOD (RM)', roll: '168R707400000' });
    assert.deepEqual(inRockwood.features.map((f) => f.properties.OBJECTID), [2]);
    const wrongMuni = await searchParcels({ municipality: 'ROCKWOOD (RM)', roll: '163R707400000' });
    assert.equal(wrongMuni.features.length, 0);
  } finally {
    setRollEntrySnapshot(null);
  }
});

const failed = results.filter((r) => r.status === 'fail');
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
