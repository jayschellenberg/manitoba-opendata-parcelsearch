// Unit tests for the tax-status split carried by the assessment index
// (9th field, present only on rolls with more than one tax status in the
// latest year: "STATUS=total;STATUS=total", largest first).
//
// Run: cd web && node test/assessmentStatusSplit.test.js

import assert from 'node:assert/strict';
import { parseStatusSplit, parseAssessmentIndex, lookupAssessment } from '../src/assessmentIndex.core.js';

// ---- parser ---------------------------------------------------------------
assert.deepEqual(parseStatusSplit(''), []);
assert.deepEqual(parseStatusSplit(undefined), []);
assert.deepEqual(parseStatusSplit(null), []);
assert.deepEqual(parseStatusSplit('TAXABLE=180000;EXEMPT=40000'), [
  { status: 'TAXABLE', total: 180000 },
  { status: 'EXEMPT', total: 40000 },
]);
// A status name with a hyphen or spaces survives; a malformed part drops.
assert.deepEqual(parseStatusSplit('GRANT-IN-LIEU=5000;SCHOOL TAX EXEMPT=12;junk'), [
  { status: 'GRANT-IN-LIEU', total: 5000 },
  { status: 'SCHOOL TAX EXEMPT', total: 12 },
]);

// ---- rows with and without the trailing field -------------------------------
const idx = parseAssessmentIndex({
  rows: [
    [101, '100.000', 2027, 324500, 0, 324500, 'FARM PROPERTY', 'TAXABLE'],
    [101, '200.000', 2027, 50000, 170000, 220000, 'RESIDENTIAL 1', 'TAXABLE', 'TAXABLE=180000;EXEMPT=40000'],
  ],
});
const single = lookupAssessment(idx, { muni_no: 101, roll_no_txt: '100.000' });
assert.equal(single.tax_status, 'TAXABLE');
assert.deepEqual(single.statusSplit, []);
const mixed = lookupAssessment(idx, { muni_no: 101, roll_no_txt: '200.000' });
assert.equal(mixed.statusSplit.length, 2);
assert.equal(mixed.statusSplit[1].status, 'EXEMPT');

console.log('assessmentStatusSplit.test.js: all assertions passed');
