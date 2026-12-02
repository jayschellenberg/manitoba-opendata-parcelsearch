// Unit tests for src/lib/salePoints.js — the dots that stand in for sale
// parcels when zoomed out.
//
// Run: cd web && node test/salePoints.test.js

import assert from 'node:assert/strict';
import { salePointFeatures } from '../src/lib/salePoints.js';
import { polygonBboxMidpoint } from '../src/lib/polygonCentroid.js';

const square = (x, y, props) => ({
  type: 'Feature',
  properties: props,
  geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 0.002, y], [x + 0.002, y + 0.002], [x, y + 0.002], [x, y]]] },
});

const fc = salePointFeatures([
  square(-97, 50, { _catColor: '#2a78d6' }),
  square(-97, 50, { _catColor: '#2a78d6' }),            // a repeat sale of the same parcel
  square(-96, 50, { _catColor: '#eb6834' }),
  square(-95, 50, {}),                                  // a Property Search result: no category
  { type: 'Feature', properties: { _catColor: '#0d9488' }, geometry: { type: 'Point', coordinates: [-94, 50] } },
  { type: 'Feature', properties: { _catColor: '#0d9488' }, geometry: null },
], polygonBboxMidpoint);

assert.equal(fc.type, 'FeatureCollection');
assert.equal(fc.features.length, 2);
assert.deepEqual(fc.features.map((f) => f.properties._catColor), ['#2a78d6', '#eb6834']);
assert.equal(fc.features[0].geometry.type, 'Point');
assert.ok(Math.abs(fc.features[0].geometry.coordinates[0] - -96.999) < 1e-9);
assert.ok(Math.abs(fc.features[0].geometry.coordinates[1] - 50.001) < 1e-9);
// The dot carries the colour and nothing else.
assert.deepEqual(Object.keys(fc.features[0].properties), ['_catColor']);

assert.deepEqual(salePointFeatures([], polygonBboxMidpoint).features, []);
assert.deepEqual(salePointFeatures(null, polygonBboxMidpoint).features, []);
// A midpoint that cannot be computed is skipped, not drawn at 0,0.
assert.deepEqual(salePointFeatures([square(-97, 50, { _catColor: '#fff' })], () => null).features, []);

console.log('salePoints.test.js: all assertions passed');
