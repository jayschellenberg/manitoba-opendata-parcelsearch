// Tests for src/lib/keptParcels.js — the Kept parcels cart.
// What is worth locking: a parcel is municipality + roll (the same roll in
// two RMs is two parcels), no duplicates whatever spelling the roll
// arrives in, kept order preserved, a later Keep can fill in a missing
// outline, and only parcels with an outline reach the map layer.
//
// Run: cd web && node test/keptParcels.test.js

import assert from 'node:assert/strict';
import { createKeptParcels, keptKey, keptRoll, keptRollDisplay, keptBboxMid, keptDistKm } from '../src/lib/keptParcels.js';

const sq = (x) => ({ type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] });

assert.equal(keptRoll('38800'), '38800.000');
assert.equal(keptRoll('3600.01'), '3600.010');
assert.equal(keptRoll(38800), '38800.000');
assert.equal(keptRollDisplay('38800.000'), '38800');
assert.equal(keptRollDisplay('3600.010'), '3600.010');
assert.equal(keptKey(600, '38800'), '600|38800.000');
assert.equal(keptKey('', '38800'), '');
assert.equal(keptKey(600, ''), '');

const cart = createKeptParcels();
let changes = 0;
cart.onChange(() => { changes += 1; });

assert.equal(cart.size, 0);
assert.equal(cart.add([{ muniNo: 600, roll: '38800.000', muni: 'HEADINGLEY (RM)', address: '1 MAIN ST', geometry: sq(0) }]), 1);
// The same parcel in other spellings: not new.
assert.equal(cart.add([{ muniNo: '600', roll: '38800' }, { muniNo: 600, roll: 38800 }]), 0);
assert.equal(cart.size, 1);
// The same roll number in another municipality IS another parcel.
assert.equal(cart.add([{ muniNo: 244, roll: '38800' }]), 1);
assert.equal(cart.size, 2);
// Unusable rows are skipped.
assert.equal(cart.add([{ muniNo: null, roll: '1' }, { muniNo: 600, roll: '' }, null]), 0);

// A popup Keep: key and address first, no outline yet.
assert.equal(cart.add([{ muniNo: 244, roll: '5000.010', address: '2 RIVER RD' }]), 1);
assert.deepEqual(cart.missingGeometry().map((p) => p.key), ['244|38800.000', '244|5000.010']);
assert.equal(cart.toFeatureCollection().features.length, 1);

// The outline arrives: filled in, still one item, a change is emitted.
const before = changes;
assert.equal(cart.add([{ muniNo: 244, roll: '5000.01', geometry: sq(2), muni: 'ST. CLEMENTS (RM)' }]), 0);
assert.ok(changes > before);
assert.equal(cart.size, 3);
assert.equal(cart.list()[2].muni, 'ST. CLEMENTS (RM)');
assert.equal(cart.toFeatureCollection().features.length, 2);

// Order kept; the Import list keys and Copy rolls text follow it.
assert.deepEqual(cart.parcelKeys(), [
  { muni_no: 600, roll_no_txt: '38800.000' },
  { muni_no: 244, roll_no_txt: '38800.000' },
  { muni_no: 244, roll_no_txt: '5000.010' },
]);
assert.equal(cart.rollsText(), '38800|38800|5000.010');

assert.equal(cart.has(600, '38800'), true);
assert.equal(cart.remove(600, '38800'), true);
assert.equal(cart.remove(600, '38800'), false);
assert.equal(cart.has(600, '38800'), false);
assert.equal(cart.has(244, '38800'), true);

cart.clear();
assert.equal(cart.size, 0);
const after = changes;
cart.clear();
assert.equal(changes, after, 'clearing an empty cart emits nothing');

// ---------- Subject and distances ----------
const at = (x, y) => ({ type: 'Polygon', coordinates: [[[x, y], [x + 0.002, y], [x + 0.002, y + 0.002], [x, y + 0.002], [x, y]]] });
assert.deepEqual(keptBboxMid(at(-97, 49.9)).map((n) => +n.toFixed(3)), [-96.999, 49.901]);
assert.equal(keptBboxMid(null), null);
// One degree of latitude is about 111 km.
assert.ok(Math.abs(keptDistKm([-97, 49], [-97, 50]) - 111.19) < 0.1);
assert.equal(keptDistKm(null, [-97, 50]), null);

const mk = (roll, x, y) => ({ muniNo: 600, roll, address: `${roll} ST`, geometry: at(x, y) });
const s = createKeptParcels();
s.add([mk('100', -97.0, 49.9), mk('200', -97.3, 49.9), mk('300', -97.1, 49.9)]);
const order = () => s.ordered().map((o) => o.item.roll.replace('.000', ''));
assert.deepEqual(order(), ['100', '200', '300'], 'no subject: the order kept');
assert.ok(s.ordered().every((o) => o.distKm === null && !o.isSubject));

let n = 0;
s.onChange(() => { n += 1; });
assert.equal(s.setSubject(600, '100'), true);
assert.equal(s.setSubject(600, '100'), false, 'tagging the subject again changes nothing');
assert.equal(n, 1);
assert.deepEqual(order(), ['100', '300', '200'], 'subject first, then nearest to farthest');
const [subj, near, far] = s.ordered();
assert.equal(subj.isSubject, true);
assert.equal(subj.distKm, null);
assert.ok(near.distKm > 6 && near.distKm < 8, `0.1 degree of longitude at 49.9 N is about 7 km, got ${near.distKm}`);
assert.ok(far.distKm > near.distKm * 2.9);
assert.equal(s.isSubject(600, '100'), true);
assert.equal(s.isSubject(600, '200'), false);

// A parcel with no outline yet has no distance and sorts last.
s.add([{ ...mk('400', 0, 0), geometry: null }]);
assert.equal(s.ordered().at(-1).distKm, null);
assert.equal(s.ordered().at(-1).item.roll.replace('.000', ''), '400');

// A parcel that is not kept cannot be the subject.
assert.equal(s.setSubject(600, '99999'), true, 'clears the tag');
assert.equal(s.subject(), null);
s.setSubject(600, '300');
assert.equal(s.subject().roll.replace('.000', ''), '300');
// Removing the subject, or clearing the list, drops the tag.
s.remove(600, '300');
assert.equal(s.subject(), null);
assert.deepEqual(order(), ['100', '200', '400'], 'back to the order kept');
s.setSubject(600, '200');
assert.equal(s.setSubject(600, null), true);
s.setSubject(600, '200');
s.clear();
assert.equal(s.subject(), null);

// The same roll in another municipality is not the subject.
assert.equal(s.isSubject(601, '100'), false);

console.log('keptParcels: all tests passed');
