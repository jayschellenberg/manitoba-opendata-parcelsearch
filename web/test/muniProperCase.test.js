// Unit tests for proper-case municipality lists and the Sales panel tidy-up
// (Jason, 2026-12-17).
//
// Pins:
//   * Every municipality list reads "Niverville (Town) - 307": proper case,
//     MUNICIPALITY shortened to Mun, RM and LGD kept, the number last.
//   * Typing a number into the Property Search picker finds its municipality.
//   * Sales history and Search fold; every sales Search button is green;
//     Sales history has a Clear button.
//
// Run: cd web && node test/muniProperCase.test.js

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { properMuniName, formatMuniWithNumber } from '../src/lib/muniLabel.js';
import { optionValueForNumber } from '../src/lib/muniNumberTypeAhead.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push([true, name]); } catch (err) { results.push([false, name, err]); }
}

test('properMuniName reads in proper case', () => {
  const cases = [
    ['NIVERVILLE (TOWN)', 'Niverville (Town)'],
    ['TACHE (RM)', 'Tache (RM)'],
    ['RHINELAND (MUNICIPALITY)', 'Rhineland (Mun)'],
    ['PORTAGE LA PRAIRIE (CITY)', 'Portage la Prairie (City)'],
    ['LA BROQUERIE (RM)', 'La Broquerie (RM)'],
    ['MCCREARY (MUNICIPALITY)', 'McCreary (Mun)'],
    ['ELLICE-ARCHIE (RM)', 'Ellice-Archie (RM)'],
    ['ST. ANDREWS (RM)', 'St. Andrews (RM)'],
    ['DALLAS/RED ROSE (NORTHERN COMMUNITY)', 'Dallas/Red Rose (Northern Community)'],
    ['PINAWA (LGD)', 'Pinawa (LGD)'],
    ['CHURCHILL (NORTHERN COMMUNITY)', 'Churchill (Northern Community)'],
    ['Arborg (Town)', 'Arborg (Town)'],
    ['', ''],
  ];
  for (const [raw, want] of cases) assert.equal(properMuniName(raw), want, raw);
});

test('the number stays last', () => {
  assert.equal(formatMuniWithNumber('NIVERVILLE (TOWN)', '307'), 'Niverville (Town) - 307');
  assert.equal(formatMuniWithNumber('TACHE (RM)', null), 'Tache (RM)');
});

const opts = [
  { value: '', label: 'Any municipality' },
  { value: 'ARBORG (TOWN)', label: 'Arborg (Town) - 300' },
  { value: 'X', label: 'X (RM) - 30' },
  { value: 'Y', label: 'Y (RM) - 301' },
];
test('a typed number prefers the exact match', () => assert.equal(optionValueForNumber(opts, '30'), 'X'));
test('a typed number falls back to the lowest prefix match', () => assert.equal(optionValueForNumber(opts, '3'), 'X'));
test('a full number matches', () => assert.equal(optionValueForNumber(opts, '301'), 'Y'));
test('non-digits and misses find nothing', () => {
  assert.equal(optionValueForNumber(opts, 'a'), null);
  assert.equal(optionValueForNumber(opts, '999'), null);
});

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, '..', p), 'utf8');
const html = read('index.html');
const css = read('src/style.css');
const main = read('src/main.js');

test('Sales history and Search fold', () => {
  assert.match(html, /sales-group-toggle" id="sales-history-quick-title"/);
  assert.match(html, /sales-group-toggle" id="sales-search-title"/);
  assert.match(main, /initSalesGroupCollapse\(\);/);
  assert.match(css, /\.sales-group\.is-collapsed > :not\(\.sales-group-title\)/);
});
test('every sales Search button is green', () => {
  for (const id of ['sales-db-load', 'sales-prov-search', 'sales-area-search', 'sales-history-quick-go']) {
    assert.ok(css.includes(`.controls button#${id}`), id);
  }
});
test('Sales history has a Clear button', () => assert.ok(html.includes('id="sales-history-quick-clear"')));
test('the Property Search picker takes a typed number', () => {
  assert.match(main, /attachMuniNumberTypeAhead\(\$municipality\)/);
});

let failed = 0;
for (const [ok, name, err] of results) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failed++; console.log(`  ✗ ${name}\n    ${err?.message}`); }
}
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
