// Unit tests for src/lib/newPlans.js — plan numbers out of MAO legal
// descriptions, the new-plan grouping, the feature shape and the filters.
//
// Run: cd web && node test/newPlans.test.js

import assert from 'node:assert/strict';
import {
  planFromLegal, rollStatus, groupNewPlans, newPlanFeature, cleanLotBound,
  filterByLots, filterByCutoff, filterByKind, daysBefore, ageBin, withAgeBins,
  ageColorExpression, newPlanLegendRows, newPlanPoints, newPlanPopupParts,
  newPlanPopupHtml, AGE_BINS, OTHER_PLAN_COLOR, MAX_LISTED_ROLLS,
} from '../src/lib/newPlans.js';

// ---- planFromLegal ----
assert.equal(planFromLegal('438', '21-5-438'), '438');          // the index's own column wins
assert.equal(planFromLegal('', '1--75641'), '75641');
assert.equal(planFromLegal('', 'J&K--75261'), '75261');
assert.equal(planFromLegal('', 'DESC 2-15257'), '15257');
assert.equal(planFromLegal('', 'DESC 1/2-5-438'), '438');
assert.equal(planFromLegal('', 'DESC OT8-FX-5066'), '5066');
assert.equal(planFromLegal('', 'DESC 15-2-13740L'), '13740L');
assert.equal(planFromLegal('', '1-D-18'), '18');
assert.equal(planFromLegal('', 'DESC 5445'), '5445');
// Section legals end in a range and meridian, not a plan.
assert.equal(planFromLegal('', 'NW1-13-28W'), '');
assert.equal(planFromLegal('', 'DESC NE3-13-28W'), '');
assert.equal(planFromLegal('', 'DESC RL46/47-22-2E'), '');
assert.equal(planFromLegal('', 'DESC NE23&SE23-16-28W'), '');
assert.equal(planFromLegal('', 'DESC OT63-PA'), '');
assert.equal(planFromLegal('', '13-41-A'), '');
assert.equal(planFromLegal('', ''), '');
assert.equal(planFromLegal(null, null), '');

// ---- rollStatus ----
assert.deepEqual(
  rollStatus([{ fs: '2026-07-01', onb: '2025-02-12', cna: null, o: 'new', from: ['100.000'] }]),
  { st: 'new', after: '2025-02-12', by: '2026-07-01', from: ['100.000'] },
);
assert.deepEqual(rollStatus([
  { fs: '2025-02-12', onb: null, cna: '2026-07-01', o: 'baseline', c: 'reshaped' },
  { fs: '2026-07-01', onb: '2025-02-12', cna: null, o: 'reshaped' },
]), { st: 'changed' });
assert.deepEqual(rollStatus([
  { fs: '2025-02-12', onb: null, cna: '2026-11-29', o: 'baseline', c: 'realigned' },
  { fs: '2026-11-29', onb: '2026-11-22', cna: null, o: 'realigned' },
]), { st: 'realigned' });
// Retired: nothing on the map today.
assert.equal(rollStatus([{ fs: '2025-02-12', onb: null, cna: '2026-07-01', o: 'baseline', c: 'retired' }]), null);
assert.equal(rollStatus([]), null);
// A new roll reshaped since keeps the window it first appeared in.
assert.equal(rollStatus([
  { fs: '2026-08-04', onb: '2026-07-01', cna: '2026-09-06', o: 'new', c: 'reshaped' },
  { fs: '2026-09-06', onb: '2026-08-11', cna: null, o: 'reshaped' },
]).by, '2026-08-04');

// ---- groupNewPlans ----
const fresh = (roll, plan, by = '2026-07-01', from = []) => ({ roll, plan, st: 'new', after: '2025-02-12', by, from });
const groups = groupNewPlans([
  // A new plan: three new lots and the reshaped remainder of the parent.
  fresh('10.000', '76000', '2026-08-04', ['5.000']),
  fresh('11.000', '76000', '2026-07-01', ['5.000']),
  fresh('12.000', '76000', '2026-08-04', ['5.000']),
  { roll: '5.000', plan: '76000', st: 'changed' },
  // An older plan that gained a roll.
  fresh('20.000', '164', '2026-09-06', ['21.000']),
  { roll: '21.000', plan: '164', st: 'changed' },
  { roll: '22.000', plan: '164', st: 'same' },
  // A plan nothing new landed on.
  { roll: '30.000', plan: '900', st: 'same' },
  { roll: '31.000', plan: '900', st: 'changed' },
  // No plan number: two lots off one parent, and a lone one.
  { ...fresh('40.000', '', '2026-10-25', ['39.000']), legal: 'DESC NW35-6-13W' },
  { ...fresh('41.000', '', '2026-10-25', ['39.000']), legal: 'DESC NW35-6-13W' },
  fresh('50.000', ''),
  // An unchanged roll with no plan is nothing at all.
  { roll: '60.000', plan: '', st: 'same' },
]);
const byKey = Object.fromEntries(groups.map((g) => [`${g.k}:${g.plan}:${g.rolls[0]}`, g]));
assert.equal(groups.length, 4);
const plan = byKey['plan:76000:10.000'];
assert.deepEqual(plan.rolls, ['10.000', '11.000', '12.000', '5.000']);
assert.deepEqual(plan.newRolls, ['10.000', '11.000', '12.000']);
assert.equal(plan.by, '2026-07-01');           // the earliest new roll's window
assert.deepEqual(plan.from, []);               // the parent is drawn, so not listed as a parent
const old = byKey['old:164:20.000'];
assert.deepEqual(old.rolls, ['20.000']);       // only the new roll is drawn
assert.deepEqual(old.from, ['21.000']);
const pair = byKey['none::40.000'];
assert.deepEqual(pair.rolls, ['40.000', '41.000']);
assert.equal(pair.legal, 'DESC NW35-6-13W');
assert.deepEqual(byKey['none::50.000'].rolls, ['50.000']);
assert.deepEqual(groupNewPlans([]), []);
assert.deepEqual(groupNewPlans(null), []);

// ---- newPlanFeature ----
const square = (x, y) => ({ type: 'Polygon', coordinates: [[[x, y], [x + 0.01, y], [x + 0.01, y + 0.01], [x, y + 0.01], [x, y]]] });
const feat = newPlanFeature(plan, [square(-97, 50), square(-96.98, 50)], { muniNo: '165', muni: 'RITCHOT (RM)' });
assert.equal(feat.geometry.type, 'MultiPolygon');
assert.equal(feat.geometry.coordinates.length, 2);
assert.equal(feat.properties.k, 'plan');
assert.equal(feat.properties.plan, '76000');
assert.equal(feat.properties.muni_no, 165);
assert.equal(feat.properties.lots, 4);
assert.equal(feat.properties.new_lots, 3);
assert.equal(feat.properties.rolls, '10, 11, 12, 5');
assert.equal(feat.properties.by, '2026-07-01');
assert.equal(feat.properties.lon, -96.985);
assert.equal(feat.properties.lat, 50.005);
assert.equal(newPlanFeature(plan, [], { muniNo: 1, muni: '' }), null);
// A long roll list is cut; the count is not.
const many = { ...plan, rolls: Array.from({ length: 30 }, (_, i) => `${i + 1}.000`) };
const manyFeat = newPlanFeature(many, [square(0, 0)], { muniNo: 1, muni: '' });
assert.equal(manyFeat.properties.lots, 30);
assert.equal(manyFeat.properties.rolls.split(', ').length, MAX_LISTED_ROLLS);

// ---- filters ----
const f = (k, lots, after, by) => ({ type: 'Feature', geometry: null, properties: { k, lots, after, by, lon: -97, lat: 50 } });
const fc = {
  type: 'FeatureCollection',
  _meta: { last_snapshot: '2026-11-29' },
  features: [
    f('plan', 2, '2025-02-12', '2026-07-01'),
    f('plan', 40, '2026-11-22', '2026-11-29'),
    f('old', 1, '2026-10-18', '2026-10-25'),
    f('none', 1, '2026-09-20', '2026-09-27'),
  ],
};
assert.equal(cleanLotBound('3'), 3);
assert.equal(cleanLotBound(''), null);
assert.equal(cleanLotBound('0'), null);
assert.equal(cleanLotBound('2.5'), null);
assert.equal(filterByLots(fc, '2', '2').features.length, 1);
assert.equal(filterByLots(fc, '10', '').features.length, 1);
assert.equal(filterByLots(fc, '40', '2').features.length, 2);   // reversed range
assert.equal(filterByLots(fc, '', '').features.length, 4);
assert.equal(filterByLots(fc, '', '')._meta.last_snapshot, '2026-11-29');
assert.equal(filterByKind(fc, false).features.length, 2);
assert.equal(filterByKind(fc, true).features.length, 4);
assert.equal(filterByCutoff(fc, null).fc.features.length, 4);
const cut = filterByCutoff(fc, '2026-10-20');
assert.deepEqual(cut.fc.features.map((x) => x.properties.by), ['2026-11-29', '2026-10-25']);
assert.equal(cut.straddling, 1);               // the 10-18 → 10-25 window crosses the cutoff

// ---- age bins ----
assert.equal(daysBefore('2026-12-01', 30), '2026-11-01');
assert.equal(daysBefore('2026-03-01', 1), '2026-02-28');
assert.equal(ageBin('2026-11-29', '2026-12-01'), 0);
assert.equal(ageBin('2026-11-01', '2026-12-01'), 1);   // exactly 30 days back is not "last 30 days"
assert.equal(ageBin('2026-09-27', '2026-12-01'), 1);
assert.equal(ageBin('2026-07-01', '2026-12-01'), 2);
assert.equal(ageBin('2025-06-01', '2026-12-01'), 3);
assert.equal(ageBin(null, '2026-12-01'), 3);
const binned = withAgeBins(fc, '2026-12-01');
assert.deepEqual(binned.features.map((x) => x.properties.bin), [2, 0, 1, 1]);
assert.equal(fc.features[0].properties.bin, undefined);   // input untouched
const rows = newPlanLegendRows(binned);
assert.deepEqual(rows.map((r) => [r.label, r.count]), [
  ['Last 30 days', 1], ['91 days to 1 year', 1], ['New roll, older or no plan', 2],
]);
assert.equal(rows[rows.length - 1].color, OTHER_PLAN_COLOR);
assert.deepEqual(newPlanLegendRows({ features: [] }), []);
const expr = ageColorExpression();
assert.equal(expr[0], 'case');
assert.equal(expr[expr.length - 1], OTHER_PLAN_COLOR);
assert.equal(expr[2].filter((x) => typeof x === 'string' && x.startsWith('#')).length, AGE_BINS.length + 1);

// ---- points ----
assert.equal(newPlanPoints(binned).features.length, 4);
assert.equal(newPlanPoints(binned).features[0].geometry.type, 'Point');
assert.equal(newPlanPoints(null).features.length, 0);

// ---- popup ----
const parts = newPlanPopupParts(feat.properties);
assert.equal(parts.heading, 'Plan 76000');
assert.ok(parts.lines.includes('RITCHOT (RM)'));
assert.ok(parts.lines.includes('4 parcels, 3 of them new rolls'));
assert.ok(parts.lines.includes('Rolls 10, 11, 12, 5'));
assert.ok(parts.lines.some((l) => l.includes('between 2025-02-12 and 2026-07-01')));
assert.ok(parts.lines[parts.lines.length - 1].includes('Verify at Land Titles'));
const manyParts = newPlanPopupParts(manyFeat.properties);
assert.ok(manyParts.lines.some((l) => l.endsWith('and 18 more')));
const oldParts = newPlanPopupParts({ k: 'old', plan: '164', lots: 1, new_lots: 1, rolls: '20', from: '21', by: '2026-09-06', after: '2026-08-11' });
assert.ok(oldParts.lines.includes('1 new roll'));
assert.ok(oldParts.lines.includes('Split from roll 21'));
assert.ok(oldParts.lines.some((l) => l.includes('older plan')));
const noneParts = newPlanPopupParts({ k: 'none', plan: '', lots: 2, new_lots: 2, rolls: '40, 41', from: '39', legal: 'DESC NW35-6-13W', by: '2026-10-25', after: '2026-10-18' });
assert.equal(noneParts.heading, 'New parcels, no plan number');
assert.ok(noneParts.lines.includes('Legal: DESC NW35-6-13W'));
const html = newPlanPopupHtml({ k: 'plan', plan: '<b>1', lots: 1, new_lots: 1, rolls: '1', by: '2026-07-01' });
assert.ok(html.includes('Plan &lt;b&gt;1'));
assert.ok(!html.includes('<b>1'));

console.log('newPlans.test.js: all assertions passed');
