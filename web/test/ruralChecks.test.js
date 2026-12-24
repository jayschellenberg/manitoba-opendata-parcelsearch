// Run: node test/ruralChecks.test.js
import assert from 'node:assert/strict';
import * as C from '../src/lib/ruralChecks.js';

const D = 0.01;
const box = (x0, y0, x1, y1, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [[[-97 + x0 * D, 49 + y0 * D], [-97 + x1 * D, 49 + y0 * D], [-97 + x1 * D, 49 + y1 * D], [-97 + x0 * D, 49 + y1 * D], [-97 + x0 * D, 49 + y0 * D]]] } });
const line = (pts, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: pts.map(([x, y]) => [-97 + x * D, 49 + y * D]) } });
const point = (x, y, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [-97 + x * D, 49 + y * D] } });
const fc = (...features) => ({ type: 'FeatureCollection', features });
const parcel = box(0, 0, 1, 1);
const far = box(50, 50, 51, 51);

// Nothing that failed to load may read as clear or as "no record".
const nothing = [
  C.zoningChangeCheck(undefined), C.zoningChangeCheck(null), C.specialAreaCheck(parcel, undefined), C.newPlanFindings(parcel, undefined).check,
  ...C.floodChecks(parcel, '1.000', null, {}), ...C.floodChecks(parcel, '1.000', undefined, undefined),
  ...C.floodChecks(parcel, '1.000', {}, {}),
  C.waterCheck(null, '1.000'), C.tileCheck(parcel, undefined), C.tileCheck(parcel, { ...fc(), _failed: true }), C.tileCheck(parcel, fc()),
  C.irrigationCheck(parcel, { ...fc(), _failed: true }), C.irrigationCheck(parcel, undefined), C.highwayCheck(parcel, undefined), C.highwayCheck(parcel, fc()),
  C.contaminatedFindings(parcel, undefined).check, C.contaminatedFindings(parcel, fc()).check,
];
for (const c of nothing) assert.equal(c.state, 'unknown', c.label);

// Zoning
const z = (p) => [{ feature: { properties: p }, ratio: 1 }];
assert.equal(C.zoningChangeCheck([]).state, 'unknown', 'no zoning mapped is not clear');
assert.equal(C.zoningChangeCheck(z({ ZBL: '1/10' })).state, 'clear');
assert.match(C.zoningChangeCheck(z({ ZBL: '1/10', ZBL_A: '4/22', AMENDMENT_DESCRIPTION: 'AG to CH' })).text, /Amended by 4\/22 \(AG to CH\)/);

// Special planning area and new plans
const spa = box(-1, -1, 2, 2, { district: 'Inland Port Special Planning Area', regulation: '48/2016' });
assert.match(C.specialAreaCheck(parcel, fc(spa)).text, /48\/2016/);
assert.equal(C.specialAreaCheck(parcel, fc(far)).state, 'clear');
const plans = { ...fc(box(0, 0, 1, 1, { k: 'plan', plan: '70001', by: '2026-12-20' }), box(1.2, 0, 1.4, 1, { k: 'plan', plan: '70002', by: '2026-01-01' }), box(0, 0, 1, 1, { k: 'none', by: '2026-01-01' })), _meta: { first_snapshot: '2025-02-12' } };
const np = C.newPlanFindings(parcel, plans);
assert.equal(np.near.length, 2, 'only registered plans count');
assert.match(np.check.text, /^2 since 2025-02, including Plan 70001 on this parcel/);
assert.equal(C.newerThan(parcel, plans, '2026-12-15'), true);
assert.equal(C.newerThan(parcel, plans, '2026-12-20'), false);
assert.equal(C.newerThan(far, plans, '2026-01-01'), false);

// Flood
const outs = { dfa: fc({ ...far, properties: { code: 'RRVDFA' } }), f200: fc(far), hist: fc(far), sma: fc(far) };
const states = (list) => list.map((c) => c.state).join(' ');
assert.equal(states(C.floodChecks(parcel, '1.000', { '2.000': { z: { FL1997: 100 } } }, outs)), 'clear unknown clear clear');
assert.equal(states(C.floodChecks(parcel, '1.000', { '2.000': { z: { SMA: 100 } } }, outs)), 'clear unknown unknown clear', 'floods not mapped in the municipality');
assert.equal(states(C.floodChecks(parcel, '1.000', null, outs)), 'unknown unknown unknown unknown', 'outlines alone cannot clear a site');
assert.match(C.floodChecks(parcel, '1.000', { '1.000': { z: { RRVDFA: 40 } } }, outs)[0].text, /Designated Flood Area \(40% of the parcel\)/);
const inside = { ...outs, dfa: fc(box(0, 0, 0.5, 1, { code: 'RRVDFA' })) };
const recent = C.floodChecks(parcel, '1.000', { '2.000': { z: { RRVDFA: 100 } } }, inside)[0];
assert.equal(recent.state, 'applies', 'a roll newer than the table is caught by the outline');
assert.match(recent.text, /50% of the parcel.*simplified/);

assert.equal(C.floodChecks(parcel, '1.000', { '1.000': { z: { SMA: 40 } } }, outs)[3].text, 'Inside (40% of the parcel). A provincial planning overlay; ask how it affects subdivision.');

// Soils
assert.equal(C.capabilityText([{ cls: '2W', parcelPct: 97.6 }, { cls: '$ZZ', parcelPct: 2 }, { cls: 'Unrated', parcelPct: 0.4 }]), 'Class 2W 98% · Water 2% · Unrated <1%');
assert.equal(C.soilNamesText([{ soilName: 'Red River', parcelPct: 49 }, { soilName: 'Osborne', parcelPct: 45 }, { soilName: 'Osborne', parcelPct: 6 }]), 'Osborne 51% · Red River 49%');

// Water
const water = { a: { i: 'Yes', c: 'Direct', t: 'Watercourse', b: 'Red River', d: 0, f: 1200, m: 'S' }, b: { i: 'No', c: 'Road Separated', t: 'Lake', b: 'Lake Winnipeg', d: 79 }, c: { i: 'No', c: 'No Corroboration', t: 'Watercourse', d: 60 } };
assert.equal(C.waterCheck(water, 'a').text, 'Direct frontage: Red River, at the parcel edge. About 1,200 ft of frontage.');
assert.match(C.waterCheck(water, 'b').text, /Lake Winnipeg, 79 ft away\. Near water, but no frontage/);
assert.equal(C.waterCheck(water, 'c').state, 'unknown');
assert.equal(C.waterCheck(water, 'z').state, 'clear');
assert.equal(C.waterCheck(water, 'z', { isNew: true }).state, 'unknown');

// Water rights: none on file is "no record", never clear
const tile = box(0, 0, 0.5, 1, { LICENCE_NO: '17-WCW-0078', APPLICATION_STATUS: 'Licence Issued', CLIENT_NAME: 'A Person' });
assert.match(C.tileCheck(parcel, fc(tile, far)).text, /50% of the parcel\), 17-WCW-0078, Licence Issued/);
assert.doesNotMatch(C.tileCheck(parcel, fc(tile)).text, /Person/, 'the licensee is not printed');
assert.equal(C.tileCheck(parcel, fc(far)).state, 'norecord');
assert.equal(C.tileCheck(parcel, fc(box(1, 0, 2, 1))).state, 'norecord', 'a shared edge is not an overlap');
assert.equal(C.tileCheck(parcel, { ...fc(), _scoped: true }).state, 'norecord', 'empty is an answer from a query scoped to the parcel');
assert.equal(C.irrigationCheck(parcel, fc(box(0, 0, 1, 1, { _wallasKind: 'diversion' }))).state, 'norecord', 'an intake does not water the land');
assert.match(C.irrigationCheck(parcel, fc(box(0, 0, 1, 1, { _wallasKind: 'use', LICENCE_NO: 'L1' }))).text, /Licence L1/);

// Highways and contaminated sites
const hwy = line([[1.05, -2], [1.05, 3]], { ROAD_IDENT: 'Provincial Trunk Highway', ROAD_NO: 75, _aadt: 8600, _aadtYear: 2024 });
assert.match(C.highwayCheck(parcel, fc(hwy, hwy)).text, /^PTH 75, 8,600 vehicles a day \(2024\)\. /);
assert.equal(C.highwayCheck(parcel, fc(line([[3, -2], [3, 3]], {}))).state, 'clear');
const cs = C.contaminatedFindings(parcel, fc(point(0.5, 0.5), point(9, 9), point(1.5, 0.5)));
assert.equal(cs.near.length, 2);
assert.match(cs.check.text, /^2 sites, nearest on this parcel/);
assert.equal(C.contaminatedFindings(parcel, fc(point(9, 9))).check.state, 'clear');

// Wells, drains, wildlife and treaty land: only a scoped answer may be empty
const S = (...f) => ({ ...fc(...f), _scoped: true });
for (const bad of [undefined, null, fc(), { ...fc(), _failed: true }]) {
  for (const c of [C.wellFindings(parcel, bad).check, C.drainCheck(parcel, bad), C.wildlifeCheck(parcel, bad), C.treatyCheck(parcel, bad)]) assert.equal(c.state, 'unknown', c.label);
}
const well = (x, y, p) => point(x, y, { use: 'production', aquifer: 'sand and gravel', status: 'active', depth: 100, sealed: false, placed: true, ...p });
assert.equal(C.wellFindings(parcel, S()).check.state, 'norecord', 'no well on file is never clear');
assert.match(C.wellFindings(parcel, S(well(1.1, 0.5, { placed: false }))).check.text, /^None plotted here\..* 1 record within 800 m is only roughly located/);
const w = C.wellFindings(parcel, S(well(0.5, 0.5), well(0.4, 0.5, { depth: 60, placed: false }), well(0.3, 0.5, { depth: null, sealed: true }), well(1.2, 0.5, { depth: 200, aquifer: 'dry well' }), well(1.3, 0.5, { depth: 120 }), well(40, 40)));
assert.equal(w.check.text, '3 records, 60 to 100 ft deep, 1 sealed. 1 is only roughly located and may be on other land. See Nearby.');
assert.equal(w.near.length, 5);
assert.equal(w.stats, 'Production wells here run 60 to 120 ft deep, median 100 ft (3 records). 1 record is for a dry hole.');
assert.match(C.wellFindings(parcel, S(well(0.5, 0.5, { placed: false }))).check.text, /It is only roughly located/);
const drain = (x) => line([[x, -1], [x, 2]], { kind: 'drain', name: 'Codner Drain', type: 'Waterway' });
assert.match(C.drainCheck(parcel, S(drain(1.03), drain(1.03))).text, /^Codner Drain \(waterway\)\. /);
assert.match(C.drainCheck(parcel, S(drain(0.5))).text, /touches the parcel/);
assert.equal(C.drainCheck(parcel, S(drain(3))).state, 'clear');
const refuge = { kind: 'refuge', name: 'Goose Lake', type: 'Game Bird Refuge' };
assert.match(C.wildlifeCheck(parcel, S(box(0, 0, 0.5, 1, refuge), box(5, 5, 6, 6, refuge))).text, /^Goose Lake \(game bird refuge\), on the parcel \(50% of the parcel\)\. /);
assert.match(C.wildlifeCheck(parcel, S(box(1, 0, 2, 1, { kind: 'wma', name: 'Holmfield WMA' }))).text, /next to the parcel/, 'a shared edge is not an overlap');
assert.equal(C.wildlifeCheck(parcel, S()).state, 'clear');
assert.match(C.treatyCheck(parcel, S(box(1.5, 0, 2, 1, { kind: 'purchase', name: 'A First Nation' }))).text, /^A First Nation, purchased land, 3\d0 m away/);
assert.match(C.treatyCheck(parcel, S()).text, /Existing reserves are not in this layer/);

console.log('ruralChecks.test.js: all assertions passed');
