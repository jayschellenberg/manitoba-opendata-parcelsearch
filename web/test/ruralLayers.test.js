// Run: node test/ruralLayers.test.js
import assert from 'node:assert/strict';
import * as R from '../src/lib/ruralLayers.js';

// Only the two best accuracy classes count as located
for (const a of ['1 EXACT [<5M] [GPS]', '1 EXACT [<10M] [GPS]', '2 VERY ACCURATE [<50M]']) assert.equal(R.isPlaced(a), true, a);
for (const a of ['3 ACCURATE [50-350M] [WITHIN 1/4-SECTION]', 'UNKNOWN', 'NO COORDINATES', null, '']) assert.equal(R.isPlaced(a), false, String(a));
assert.equal(R.wellYear(-2208967200000), null, '1900 means not known');
assert.equal(R.wellYear(null), null);
assert.equal(R.wellYear(Date.UTC(1987, 5, 1)), 1987);

// Fetching: pages, null geometry, scoped answers, failures
const pt = (properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [-97, 50] }, properties });
const reply = (features) => ({ ok: true, json: async () => ({ features }) });
let calls = [];
const pages = async (url, { body }) => { calls.push(body); return reply(Number(body.get('resultOffset')) === 0 ? Array.from({ length: 2000 }, (_, i) => pt({ WELL_PID: i })) : [pt({ WELL_PID: 9999 }), { ...pt({}), geometry: null }]); };
const view = await R.fetchWellsInView([-97, 50, -96, 51], pages);
assert.equal(view.features.length, 2001, 'both pages, without the record that has no location');
assert.equal(view._more, false);
assert.equal(calls[0].get('orderByFields'), 'OBJECTID ASC');
assert.equal((await R.fetchWellsInView([-97, 50, -96, 51], async () => reply(Array.from({ length: 2000 }, () => pt({}))))) ._more, true);
await assert.rejects(R.fetchWellsInView([-97, 50, -96, 51], async () => ({ ok: true, json: async () => ({ error: { message: 'bad' } }) })), /bad/);

const ALL = ['wells', 'drains', 'wildlife', 'treaty'];
assert.deepEqual(Object.keys(await R.fetchRuralLayersAt([-97, 50, -96.99, 50.01], async () => reply([]))), ['wells', 'drains'], 'wildlife and treaty land are deferred');
const warn = console.warn; console.warn = () => {};
const at = await R.fetchRuralLayersAt([-97, 50, -96.99, 50.01], async (url) => (/FeatureServer\/1\/query/.test(url) ? { ok: false, status: 500 } : reply([])), ALL);
console.warn = warn;
assert.equal(at.wells._scoped, true);
assert.equal(at.treaty._scoped, true);
assert.equal(at.drains, undefined, 'half a layer is not an answer');
assert.equal(at.wildlife, undefined);

// Neither staff names nor seller names are asked for
const asked = [];
await R.fetchRuralLayersAt([-97, 50, -96.99, 50.01], async (url, { body }) => { asked.push([url, body.get('outFields')]); return reply([]); }, ALL);
assert.equal(asked.length, 8);
for (const [url, f] of asked) {
  assert.doesNotMatch(f, /Contact|Supervisor|\*/);
  if (/TLE_Acquisitions/.test(url)) assert.doesNotMatch(f, /SELECTION/);
}

// Popups
const w = { pid: 1, use: 'production', depth: 1040, year: 1987, aquifer: 'dry well', status: 'unknown', driller: '<b>', placed: false };
assert.equal(R.wellLine(w), 'Production well, 1,040 ft, drilled 1987');
assert.equal(R.wellLine({ use: 'test hole' }), 'Test hole, depth not given, date not given');
const html = R.wellsPopupHtml([w, w, ...[2, 3, 4, 5, 6].map((pid) => ({ ...w, pid }))]);
assert.match(html, /2 more records here/);
assert.match(html, /Hollow marker/);
assert.doesNotMatch(html, /<b>/);
assert.match(R.areaPopupHtml({ kind: 'selection', name: 'A First Nation', site: 'X Lake', status: 'BCR Received', acres: 100.02 }), /100 acres.*BCR Received/s);

console.log('ruralLayers.test.js: all assertions passed');
