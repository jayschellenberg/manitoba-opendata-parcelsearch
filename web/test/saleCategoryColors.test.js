// Unit tests for src/lib/saleCategoryColors.js — the sale-category colours
// on the Sales Analysis map and the legend rows that explain them.
//
// Run: cd web && node test/saleCategoryColors.test.js

import assert from 'node:assert/strict';
import {
  CATEGORY_COLORS, OTHER_COLOR, saleCategoryOf, colorForCategory, categoryLegendRows,
} from '../src/lib/saleCategoryColors.js';

// The category is the family: Sale Type Group first, descriptor as fallback.
assert.equal(saleCategoryOf({ _saleTypeGroup: 'RESIDENTIAL LAND AND BUILDINGS' }), 'Residential');
assert.equal(saleCategoryOf({ _saleTypeGroup: 'ICI BARE LAND' }), 'ICI');
assert.equal(saleCategoryOf({ _saleTypeGroup: 'FARM LAND' }), 'Farm');
assert.equal(saleCategoryOf({ _saleTypeGroup: null, _primaryProperty: 'AVERAGE FRAME WAREHOUSE' }), 'ICI');
assert.equal(saleCategoryOf({}), 'Uncategorized');
assert.equal(saleCategoryOf(null), 'Uncategorized');

// Each real family owns a distinct colour; everything else is grey.
const colours = Object.values(CATEGORY_COLORS);
assert.equal(new Set(colours).size, colours.length);
assert.ok(!colours.includes(OTHER_COLOR));
assert.equal(colorForCategory('Farm'), CATEGORY_COLORS.Farm);
assert.equal(colorForCategory('Uncategorized'), OTHER_COLOR);
assert.equal(colorForCategory('Something new'), OTHER_COLOR);
// Not the subject's red, the result yellow or the starred dark red.
for (const c of colours) assert.ok(!['#d32f2f', '#ffea00', '#8b0000'].includes(c));

// Legend: present categories only, once each, family order, grey last.
assert.deepEqual(
  categoryLegendRows(['Farm', 'Uncategorized', 'Residential', 'Farm']).map((r) => r.label),
  ['Residential', 'Farm', 'Uncategorized'],
);
assert.deepEqual(categoryLegendRows([]), []);
assert.deepEqual(categoryLegendRows(['ICI']), [{ label: 'ICI', color: CATEGORY_COLORS.ICI }]);

console.log('saleCategoryColors.test.js: all assertions passed');
