// Unit tests for src/lib/stickyPopupFit.js — where a sticky click popup
// goes when MapLibre's own placement would run it off the map.
//
// Run: cd web && node test/stickyPopupFit.test.js

import assert from 'node:assert/strict';
import { stickyPopupPlacement } from '../src/lib/stickyPopupFit.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push(1); console.log(`  ✓ ${name}`); }
  catch (err) { results.push(0); console.log(`  ✗ ${name}\n    ${err.message}`); }
}

// A 200%-zoom map: 700 x 320 CSS px.
const map = { W: 700, H: 320 };

test('point near the top: below, capped to the room below', () => {
  const r = stickyPopupPlacement({ x: 350, y: 60 }, map, 300);
  assert.equal(r.anchor, 'top');
  assert.equal(r.maxHeight, 320 - 60 - 20);
});

test('point near the bottom: above, capped to the room above', () => {
  const r = stickyPopupPlacement({ x: 350, y: 250 }, map, 300);
  assert.equal(r.anchor, 'bottom');
  assert.equal(r.maxHeight, 250 - 20);
});

test('near the left edge: hangs to the right of the point', () => {
  assert.equal(stickyPopupPlacement({ x: 40, y: 60 }, map, 300).anchor, 'top-left');
});

test('near the right edge: hangs to the left of the point', () => {
  assert.equal(stickyPopupPlacement({ x: 660, y: 250 }, map, 300).anchor, 'bottom-right');
});

test('under the place search, room above stops at the box', () => {
  const avoid = { left: 10, right: 260, bottom: 50 };
  // 200 above minus the box = 144 vs 120 below: still above, but shorter.
  const r = stickyPopupPlacement({ x: 100, y: 200 }, map, 200, avoid);
  assert.equal(r.anchor, 'bottom');
  assert.equal(r.maxHeight, 200 - 56 - 20);
});

test('never collapses below the minimum height', () => {
  const r = stickyPopupPlacement({ x: 350, y: 50 }, { W: 700, H: 90 }, 300);
  assert.equal(r.maxHeight, 96);
});

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
