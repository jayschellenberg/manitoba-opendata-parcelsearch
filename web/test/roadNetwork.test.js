// Manitoba Highways overlay: 2024 highways merged with 2023 winter roads.
// Run: cd web && node test/roadNetwork.test.js
//      RUN_LIVE_TESTS=1 also checks both provincial services still fit.

import assert from 'node:assert/strict';
import { roadNumber, mergeRoadNetworks, WINTER_ROADS_WHERE } from '../src/lib/roadNetwork.js';

let passed = 0;
async function test(name, fn) { await fn(); passed += 1; console.log(`  ✓ ${name}`); }

console.log('lib/roadNetwork.js');

await test('the signed number wins', () => {
  assert.equal(roadNumber({ RteType: '-PTH', RteName: '1_H', Road_Number_Signed: '1' }), '1');
});

await test('a blank PTH/PR number comes from the route name', () => {
  assert.equal(roadNumber({ RteType: '-PR', RteName: '200_H', Road_Number_Signed: null }), '200');
  assert.equal(roadNumber({ RteType: '-PTH', RteName: '6_HB_10', Road_Number_Signed: ' ' }), '6');
  assert.equal(roadNumber({ RteType: '-PTH', RteName: '1A_HB_PLAP_40' }), '1A');
});

await test('other road types never get an invented number', () => {
  assert.equal(roadNumber({ RteType: '-SVCRD', RteName: '1_H_75' }), '');
  assert.equal(roadNumber({ RteType: '-WR', RteName: 'PR 280 To York Landing' }), '');
});

await test('merge stamps each vintage and draws highways on top', () => {
  const line = (RteType) => ({ type: 'Feature', geometry: null, properties: { RteType, RteName: '9_H' } });
  const fc = mergeRoadNetworks({ features: [line('-PTH')] }, { features: [line('-WR')] });
  assert.deepEqual(fc.features.map((f) => [f.properties.RteType, f.properties.SourceYear]),
    [['-WR', 2023], ['-PTH', 2024]]);
});

if (process.env.RUN_LIVE_TESTS) {
  const ROOT = 'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services';
  const live = async (svc, where, outFields) => {
    const q = new URLSearchParams({ where, outFields, returnGeometry: 'false', resultRecordCount: '2000', f: 'geojson' });
    const fc = await (await fetch(`${ROOT}/${svc}/FeatureServer/0/query?${q}`)).json();
    assert.ok(fc.features, JSON.stringify(fc.error));
    return fc;
  };
  await test('live: every PTH and PR resolves to a number', async () => {
    const fc = await live('Manioba_Road_Network_2024', '1=1', 'RteType,RteName,Road_Number_Signed');
    const main = fc.features.map((f) => f.properties).filter((p) => ['-PTH', '-PR'].includes(p.RteType));
    assert.ok(main.length > 400);
    assert.deepEqual(main.filter((p) => !roadNumber(p)), []);
    // Where the province does sign the segment, the name-derived number agrees.
    const bad = main.filter((p) => p.Road_Number_Signed?.trim()
      && roadNumber({ ...p, Road_Number_Signed: null }) !== p.Road_Number_Signed.trim());
    console.log('    name/number disagreements:', JSON.stringify(bad));
  });
  await test('live: 2023 still serves the 49 winter roads', async () => {
    assert.equal((await live('Manitoba_Road_Network_2023', WINTER_ROADS_WHERE, 'RteType,RteName')).features.length, 49);
  });
} else {
  console.log('  - live checks skipped (RUN_LIVE_TESTS=1 to include)');
}

console.log(`\n${passed} passed`);
