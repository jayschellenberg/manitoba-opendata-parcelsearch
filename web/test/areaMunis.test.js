// Unit tests for the Drawn area sales search (Jason, 2026-12-17):
// src/lib/areaMunis.js, the three-way Where pill, saved searches in area mode,
// and the wiring in index.html / main.js.
//
// Pins:
//   * Only INCLUDE shapes choose municipalities; an exclude shape never adds one.
//   * A shape touching two municipalities reads both; one far away reads none.
//   * `only` limits the answer to municipalities the archive holds.
//   * Circles, rectangles and polygons all become closed polygons.
//   * The pill's three modes map to the two backing boxes and back.
//   * Saved searches and Clear search know the area mode.
//   * The Sales history row is a form on the Sales panel, not a buried button.
//
// Run: cd web && node test/areaMunis.test.js

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  shapePolygon, includeShapes, muniNosTouchingShapes, describeShapes, recordsForArea,
} from '../src/lib/areaMunis.js';
import { PILL_SPECS, modeFromChecked, checkedFromMode } from '../src/lib/pillBinding.js';
import { savedMode, emptyCriteria, describeCriteria } from '../src/lib/provinceSearch.js';
import { isJobControl } from '../src/lib/jobFile.js';
import { salesFilterChips } from '../src/lib/salesFilterChips.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push([true, name]); } catch (err) { results.push([false, name, err]); }
}

// Two side-by-side unit squares (muni 1 west, muni 2 east) and one far away.
const sq = (x0, y0, x1, y1) => ({
  type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]],
});
const fc = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { MUNI_NO: 1 }, geometry: sq(-99, 49, -98, 50) },
    { type: 'Feature', properties: { MUNI_NO: 2 }, geometry: sq(-98, 49, -97, 50) },
    { type: 'Feature', properties: { MUNI_NO: 30 }, geometry: sq(-90, 55, -89, 56) },
  ],
};

test('a circle inside one municipality reads only that one', () => {
  const shapes = [{ kind: 'circle', mode: 'include', center: { lng: -98.5, lat: 49.5 }, radiusKm: 2 }];
  assert.deepEqual(muniNosTouchingShapes(shapes, fc), ['1']);
});

test('a shape across a boundary reads both municipalities', () => {
  const shapes = [{ kind: 'rectangle', mode: 'include', ring: [[-98.2, 49.4], [-97.8, 49.4], [-97.8, 49.6], [-98.2, 49.6], [-98.2, 49.4]] }];
  assert.deepEqual(muniNosTouchingShapes(shapes, fc), ['1', '2']);
});

test('an open polygon ring is closed, and far shapes read nothing', () => {
  const poly = { kind: 'polygon', mode: 'include', ring: [[-80, 40], [-79, 40], [-79, 41]] };
  const g = shapePolygon(poly);
  assert.deepEqual(g.coordinates[0][0], g.coordinates[0].at(-1));
  assert.deepEqual(muniNosTouchingShapes([poly], fc), []);
});

test('exclude shapes never add a municipality', () => {
  const shapes = [
    { kind: 'circle', mode: 'include', center: { lng: -98.5, lat: 49.5 }, radiusKm: 2 },
    { kind: 'circle', mode: 'exclude', center: { lng: -97.5, lat: 49.5 }, radiusKm: 2 },
  ];
  assert.equal(includeShapes(shapes).length, 1);
  assert.deepEqual(muniNosTouchingShapes(shapes, fc), ['1']);
  assert.deepEqual(muniNosTouchingShapes([shapes[1]], fc), []);
});

test('only limits the answer to municipalities the archive holds', () => {
  const shapes = [{ kind: 'rectangle', mode: 'include', ring: [[-98.2, 49.4], [-97.8, 49.4], [-97.8, 49.6], [-98.2, 49.6]] }];
  assert.deepEqual(muniNosTouchingShapes(shapes, fc, { only: ['2'] }), ['2']);
});

test('unusable shapes are skipped rather than thrown on', () => {
  assert.equal(shapePolygon({ kind: 'circle', center: null, radiusKm: 1 }), null);
  assert.equal(shapePolygon({ kind: 'polygon', ring: [[0, 0], [1, 1]] }), null);
  assert.deepEqual(muniNosTouchingShapes([], fc), []);
  assert.deepEqual(muniNosTouchingShapes(null, fc), []);
});

test('describeShapes names the area for the count line', () => {
  assert.equal(describeShapes([{ kind: 'circle', mode: 'include', center: { lng: 0, lat: 0 }, radiusKm: 2 }]), '1 radius (2.00 km)');
  assert.equal(describeShapes([{ kind: 'circle', mode: 'include', center: { lng: 0, lat: 0 }, radiusKm: 0.5 }]), '1 radius (500 m)');
  assert.equal(describeShapes([
    { kind: 'polygon', mode: 'include', ring: [] },
    { kind: 'polygon', mode: 'include', ring: [] },
    { kind: 'rectangle', mode: 'exclude', ring: [] },
  ]), '2 polygons, 1 excluded area');
});

test('the Where pill has three modes on two backing boxes', () => {
  const spec = PILL_SPECS.searchmode;
  assert.deepEqual(spec.inputs, ['sales-db-province', 'sales-db-area']);
  assert.equal(modeFromChecked(spec, [false, false]), 'muni');
  assert.equal(modeFromChecked(spec, [true, false]), 'province');
  assert.equal(modeFromChecked(spec, [false, true]), 'area');
  assert.deepEqual(checkedFromMode(spec, 'area'), [false, true]);
});

test('saved searches and Clear search know the area mode', () => {
  assert.equal(savedMode({ mode: 'area' }), 'area');
  assert.deepEqual(emptyCriteria('area'),
    { mode: 'area', from: '', to: '', min: '', max: '', types: [], shapes: [] });
  assert.match(describeCriteria({ mode: 'area', shapes: [{}, {}], from: '2024-01-01' }), /^Drawn area \(2 shapes\) · .*2024-01-01/);
});

test('job files leave the area and history controls alone', () => {
  assert.equal(isJobControl({ id: 'sales-area-search', type: 'button' }), false);
  assert.equal(isJobControl({ id: 'sales-history-quick-query', type: 'text' }), false);
  assert.equal(isJobControl({ id: 'sales-db-area', type: 'checkbox', className: 'pill-backing' }), false);
});

test('drawn shapes show as a Drawn area filter chip', () => {
  assert.equal(salesFilterChips({}).some((c) => c.key === 'area'), false);
  const chip = salesFilterChips({ areaInclude: 1, areaExclude: 1 }).find((c) => c.key === 'area');
  assert.equal(chip.label, 'Drawn area');
  assert.match(chip.detail, /inside 1 drawn shape and outside 1 excluded shape/);
});

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/(^|[^:])\/\/[^\r\n]*$/gm, '$1');
}
const here = path.dirname(fileURLToPath(import.meta.url));
const main = stripComments(fs.readFileSync(path.join(here, '..', 'src', 'main.js'), 'utf8'));
const html = fs.readFileSync(path.join(here, '..', 'index.html'), 'utf8');

test('index.html carries the area mode and the Sales history row', () => {
  for (const id of ['sales-db-area', 'sales-area-count', 'sales-area-search',
    'sales-history-quick', 'sales-history-quick-form', 'sales-history-quick-muni', 'sales-history-quick-query']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id}`);
  }
  assert.ok(html.includes('data-mode="area"'));
  for (const t of ['circle', 'rectangle', 'polygon', 'clear']) assert.ok(html.includes(`data-area-tool="${t}"`));
  // The history row sits above Search, where it is seen.
  assert.ok(html.indexOf('id="sales-history-quick"') < html.indexOf('id="sales-search"'));
  // The old buried button is gone.
  assert.ok(!html.includes('id="sales-history-open"'));
});

test('main.js wires the area panel into the shared load path', () => {
  assert.match(main, /initSalesAreaPanel\(\{[\s\S]*?onLoad:\s*loadSalesDbPayload/);
  assert.match(main, /initSalesSearchForm\(\{[\s\S]*?areaPanel:\s*salesAreaPanel/);
  assert.match(main, /scope === 'area'/);
  assert.match(main, /initSalesHistoryQuick\(\)/);
});

// The faster Drawn area load (2026-12-17): which records still get looked up.
{
  const canon = (r) => String(r || '').trim();
  const inArea = new Map([['BRANDON (CITY)', new Set(['100', '101'])]]);
  const current = new Map([['BRANDON (CITY)', new Set(['100', '101', '200', '300'])]]);
  const rec = (rollNumber, groupId) => ({ rollNumber, groupId });
  const B = ['BRANDON  (CITY)'];          // a doubled space still matches
  const inside = rec('100', 1);
  const outside = rec('200', 2);
  const retired = rec('999', 3);         // not a current roll: place it later
  const dealIn = rec('101', 4);
  const dealOut = rec('300', 4);         // same sale, outside: kept for the deal
  const farMuni = rec('100', 5);         // a muni the area never reaches
  const blank = rec('', 6);
  const keep = recordsForArea([
    { rec: inside, munis: B }, { rec: outside, munis: B }, { rec: retired, munis: B },
    { rec: dealIn, munis: B }, { rec: dealOut, munis: B },
    { rec: farMuni, munis: ['ELTON (RM)'] }, { rec: blank, munis: B },
  ], { inArea, current, canon });
  test('area pre-check keeps rolls touching the area', () => assert.ok(keep.has(inside)));
  test('area pre-check drops a current roll outside the area', () => assert.ok(!keep.has(outside)));
  test('area pre-check keeps a roll the map cannot place', () => assert.ok(keep.has(retired)));
  test('area pre-check keeps every parcel of a sale with one inside', () => {
    assert.ok(keep.has(dealIn)); assert.ok(keep.has(dealOut));
  });
  test('area pre-check drops sales in municipalities the area misses', () => assert.ok(!keep.has(farMuni)));
  test('area pre-check keeps a record it cannot judge', () => assert.ok(keep.has(blank)));
  test('area pre-check keeps a municipality whose roll list is unknown', () => {
    const k = recordsForArea([{ rec: outside, munis: B }],
      { inArea, current: new Map([['BRANDON (CITY)', null]]), canon });
    assert.ok(k.has(outside));
  });
  test('main.js runs the pre-check for a drawn-area load', () => {
    assert.match(main, /areaShapes: scope === 'area' \? getMapShapes\(\) : null/);
    assert.match(main, /recordsForArea\(entries/);
  });
}

let failed = 0;
for (const [ok, name, err] of results) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failed++; console.log(`  ✗ ${name}\n    ${err?.message}`); }
}
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
