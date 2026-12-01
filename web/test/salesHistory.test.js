// Unit tests for src/lib/salesHistory.js — one property's sales, read off
// one municipality's parsed MAO records with no comp-search filter.
//
// Run: cd web && node test/salesHistory.test.js

import assert from 'node:assert/strict';
import {
  considerationValue, looksLikeRoll, matchQuery, salesHistoryFor, saleDateSpan,
} from '../src/lib/salesHistory.js';
import { parseSalesCsv } from '../src/lib/salesCsvParse.js';
import { parseSaleDate } from '../src/lib/saleDate.js';

// arcgis.js's canonicalRoll (three decimals), restated: that module needs a browser.
const canonicalRoll = (input) => {
  const m = String(input ?? '').trim().match(/^(\d+)(?:\.(\d*))?$/);
  return m ? `${m[1]}.${(m[2] || '').padEnd(3, '0').slice(0, 3)}` : String(input ?? '').trim();
};

const helpers = { canonicalRoll, saleDateValue: parseSaleDate };

const csv = [
  'Sale Date,Consideration,Municipality,Roll Number,Street Address,Legal Description,Primary Property',
  '2019-05-01,"$250,000",RM OF TEST,100.000,12 MAIN ST,LOT 1,HOUSE',
  '2023-08-15,"$410,000",RM OF TEST,100.000,12 MAIN ST,LOT 1,HOUSE',
  // A two-parcel deal, listed once per member the way MAO repeats a block.
  '2021-02-10,"$900,000",RM OF TEST,100.000,12 MAIN ST,LOT 1,HOUSE',
  ',,RM OF TEST,200.000,14 MAIN ST,LOT 2,VACANT',
  '2021-02-10,"$900,000",RM OF TEST,200.000,14 MAIN ST,LOT 2,VACANT',
  ',,RM OF TEST,100.000,12 MAIN ST,LOT 1,HOUSE',
  '2015-01-05,$1,RM OF TEST,300.000,99 OTHER RD,LOT 9,FARM',
].join('\n');
const records = parseSalesCsv(csv);

// considerationValue
assert.equal(considerationValue('$1,250,000.00'), 1250000);
assert.equal(considerationValue(''), null);
assert.equal(considerationValue('$1'), 1);

// looksLikeRoll
assert.equal(looksLikeRoll('3600.01'), true);
assert.equal(looksLikeRoll('12 Main St'), false);

// History: newest first, the repeated portfolio block collapsed to one.
const hist = salesHistoryFor(records, ['100'], helpers);
assert.deepEqual(hist.map((e) => e.saleDate), ['2023-08-15', '2021-02-10', '2019-05-01']);
assert.deepEqual(hist.map((e) => e.consideration), [410000, 900000, 250000]);
const deal = hist[1];
assert.equal(deal.dealParcels, 2);
assert.deepEqual(deal.rolls, ['100.000', '200.000']);
assert.equal(deal.parcels.length, 2);
assert.deepEqual(deal.subject.map((m) => m.roll), ['100.000']);

// A roll with only a nominal transfer still shows it.
const nominal = salesHistoryFor(records, ['300.000'], helpers);
assert.equal(nominal.length, 1);
assert.equal(nominal[0].consideration, 1);

// Unknown roll, blank input.
assert.deepEqual(salesHistoryFor(records, ['999'], helpers), []);
assert.deepEqual(salesHistoryFor(records, [], helpers), []);
assert.deepEqual(salesHistoryFor([], ['100'], helpers), []);

// matchQuery: roll passes straight through; address matches by containment.
assert.deepEqual(matchQuery(records, '100', helpers), [{ roll: '100.000', address: '' }]);
assert.deepEqual(matchQuery(records, '12 main', helpers).map((m) => m.roll), ['100.000']);
assert.deepEqual(matchQuery(records, 'main st', helpers).map((m) => m.roll).sort(), ['100.000', '200.000']);
assert.deepEqual(matchQuery(records, 'nowhere', helpers), []);

// Date span.
const span = saleDateSpan(records, helpers);
assert.equal(new Date(span.min).getFullYear(), 2015);
assert.equal(new Date(span.max).getFullYear(), 2023);

console.log('salesHistory.test.js: all assertions passed');
