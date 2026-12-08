// Tests for src/lib/keptParcels.js — the Kept parcels cart.
// What is worth locking: a parcel is municipality + roll (the same roll in
// two RMs is two parcels), no duplicates whatever spelling the roll
// arrives in, kept order preserved, a later Keep can fill in a missing
// outline, and only parcels with an outline reach the map layer.
//
// Run: cd web && node test/keptParcels.test.js

import assert from 'node:assert/strict';
import { createKeptParcels, keptKey, keptRoll, keptRollDisplay } from '../src/lib/keptParcels.js';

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

console.log('keptParcels: all tests passed');
