// Unit tests for lib/wayback.js — the curated Esri Wayback release list
// and the tile-URL builder. Guards the URL shape (the {z}/{y}/{x} =
// {level}/{row}/{col} mapping the whole feature relies on) and the
// integrity of the curated MB date list.
//
// Run: cd web && node test/wayback.test.js

import assert from 'node:assert/strict';
import {
  WAYBACK_VERSIONS, waybackTileUrl, waybackPhotoDateUrl, parseWaybackPhotoDate,
} from '../src/lib/wayback.js';

// ---- tile URL shape ------------------------------------------------
{
  const url = waybackTileUrl(7110);
  assert.equal(
    url,
    'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/7110/{z}/{y}/{x}',
  );
  // Must carry MapLibre's XYZ placeholders (not the WMTS level/row/col).
  assert.ok(url.includes('/tile/7110/{z}/{y}/{x}'));
  assert.ok(!/\{level\}|\{row\}|\{col\}/.test(url));
}

// ---- curated list integrity ----------------------------------------
{
  assert.ok(WAYBACK_VERSIONS.length >= 1);
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const seenDates = new Set();
  const seenReleases = new Set();
  for (const v of WAYBACK_VERSIONS) {
    assert.match(v.date, dateRe, `bad date: ${v.date}`);
    assert.ok(Number.isInteger(v.release) && v.release > 0, `bad release: ${v.release}`);
    assert.match(v.meta, /^\d{4}_r\d{2}$/, `bad meta: ${v.meta}`);
    // One entry per year.
    assert.ok(!seenDates.has(v.date.slice(0, 4)), `duplicate year: ${v.date}`);
    assert.ok(!seenReleases.has(v.release), `duplicate release: ${v.release}`);
    seenDates.add(v.date.slice(0, 4));
    seenReleases.add(v.release);
  }
  // Newest-first ordering, so the default (index 0) is the most recent.
  for (let i = 1; i < WAYBACK_VERSIONS.length; i++) {
    assert.ok(
      WAYBACK_VERSIONS[i - 1].date > WAYBACK_VERSIONS[i].date,
      `not sorted newest-first at ${i}: ${WAYBACK_VERSIONS[i - 1].date} !> ${WAYBACK_VERSIONS[i].date}`,
    );
  }
}

// ---- photo date at the map centre ----------------------------------
{
  // MapLibre z15 draws z16 tiles from a 256 px source -> layer 7.
  const at = (z) => waybackPhotoDateUrl('2026_r12', -97.14, 49.9, z);
  const url = new URL(at(15));
  assert.equal(url.pathname, '/arcgis/rest/services/World_Imagery_Metadata_2026_r12/MapServer/7/query');
  assert.equal(url.searchParams.get('geometry'), '-97.140000,49.900000');
  assert.ok(at(21).includes('/MapServer/4/'), 'capped at tile zoom 19');
  assert.ok(at(9).includes('/MapServer/13/'), 'coarsest metadata layer');
  assert.equal(at(8), null, 'no metadata when zoomed out');

  const resp = (...d) => ({ features: d.map((SRC_DATE) => ({ attributes: { SRC_DATE } })) });
  assert.equal(parseWaybackPhotoDate(resp(20250415)), 'Apr 15, 2025');
  assert.equal(parseWaybackPhotoDate(resp(20230612, 20250805)), 'Aug 5, 2025');
  assert.equal(parseWaybackPhotoDate(resp(null)), null);
  assert.equal(parseWaybackPhotoDate(resp(99999999)), null);
  assert.equal(parseWaybackPhotoDate({ features: [] }), null);
  assert.equal(parseWaybackPhotoDate({}), null);
}

console.log('wayback.test.js: all assertions passed');
