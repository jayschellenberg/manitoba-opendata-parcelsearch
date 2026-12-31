// The route page saves a Google API key only when "Remember key" is ticked,
// and the box starts unticked.
//
// Run: cd web && node test/routeKeyRemember.test.js

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const box = read('../route.html').match(/<input id="remember-key"[^>]*>/)?.[0];
assert.ok(box, 'the Remember key box was not found');
assert.doesNotMatch(box, /\bchecked\b/, 'Remember key must start unticked');

const main = read('../src/route/main.js');
assert.match(main, /\$\('remember-key'\)\.checked = s\.remember === true;/, 'only a saved yes ticks the box');
assert.match(main, /googleKey: remember && key \? key : undefined,/, 'an unticked box must not save the key');

console.log('routeKeyRemember.test.js: all assertions passed');
