// Unit tests for src/lib/zoningChangesNear.js — the Preliminary Report's
// "Zoning changes within 1 km" rows.
//
// Run: cd web && node test/zoningChangesNear.test.js

import assert from 'node:assert/strict';
import { distanceToPolygonM, searchBox, zoningChangesNear } from '../src/lib/zoningChangesNear.js';

const at = { lat: 49.5, lon: -97.0 };
const M_LAT = 111320;
const M_LON = M_LAT * Math.cos((at.lat * Math.PI) / 180);
// A square `size` m on a side whose south-west corner is (east, north) m from `at`.
const square = (east, north, size) => {
  const x0 = at.lon + east / M_LON; const x1 = at.lon + (east + size) / M_LON;
  const y0 = at.lat + north / M_LAT; const y1 = at.lat + (north + size) / M_LAT;
  return { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] };
};
const zone = (geometry, props) => ({ type: 'Feature', geometry, properties: props });

// Distance: inside is 0, edge distance is to the nearest side (not a vertex).
assert.equal(distanceToPolygonM(square(-50, -50, 100), at), 0);
assert.ok(Math.abs(distanceToPolygonM(square(300, -500, 1000), at) - 300) < 1);
assert.ok(Math.abs(distanceToPolygonM(square(300, 400, 100), at) - 500) < 1);   // corner
assert.equal(distanceToPolygonM({ type: 'Point', coordinates: [0, 0] }, at), Infinity);
assert.equal(distanceToPolygonM(square(0, 0, 10), null), Infinity);
// A hole around the point: the point is not "inside".
const holed = square(-500, -500, 1000);
holed.coordinates.push(square(-100, -100, 200).coordinates[0]);
assert.ok(Math.abs(distanceToPolygonM(holed, at) - 100) < 1);

// Search box reaches the radius each way.
const box = searchBox(at, 1000).geometry.coordinates[0];
assert.ok(Math.abs((box[2][1] - box[0][1]) * M_LAT - 2000) < 1);
assert.ok(Math.abs((box[1][0] - box[0][0]) * M_LON - 2000) < 1);

const feats = [
  zone(square(200, 0, 100), { ZONE: 'CH', ZONE_NAME: 'Commercial Highway', ZBL: '10/2010', ZBL_A: '4/2022', AMENDMENT_DESCRIPTION: 'AG to CH', MUNI_NAME: 'TEST' }),
  // Same change on a second polygon, further away: collapses to the nearest.
  zone(square(600, 0, 100), { ZONE: 'CH', ZONE_NAME: 'Commercial Highway', ZBL: '10/2010', ZBL_A: '4/2022', AMENDMENT_DESCRIPTION: 'AG to CH', MUNI_NAME: 'TEST' }),
  // Not amended: amending by-law equals the parent, no description.
  zone(square(100, 0, 50), { ZONE: 'AG', ZBL: '10/2010', ZBL_A: '10/2010', MUNI_NAME: 'TEST' }),
  // Amended but beyond the radius.
  zone(square(1500, 0, 100), { ZONE: 'RR', ZBL: '10/2010', ZBL_A: '7/2023', MUNI_NAME: 'TEST' }),
  // Amended and covering the parcel.
  zone(square(-20, -20, 40), { ZONE: 'RM', ZBL: '10/2010', ZBL_A: '9/2024', MUNI_NAME: 'TEST' }),
];
const rows = zoningChangesNear(feats, at, 1000);
assert.deepEqual(rows.map((r) => r.zone), ['RM', 'CH']);
assert.equal(rows[0].m, 0);
assert.ok(Math.abs(rows[1].m - 200) < 1);
assert.equal(rows[1].change, 'Amended by 4/2022 (AG to CH)');
assert.equal(rows[1].zoneName, 'Commercial Highway');
assert.deepEqual(zoningChangesNear([], at), []);
assert.equal(zoningChangesNear(feats, at, 1000, 1).length, 1);

console.log('zoningChangesNear.test.js: all assertions passed');
