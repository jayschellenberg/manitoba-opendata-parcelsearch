/*
 * Dwelling Units: the assessment roll's dwelling-unit count for every
 * parcel in the province, as map labels.
 *
 * Ported from the Winnipeg app's Dwelling Units layer on 2026-12-02. The
 * counts ride in the parcel vector tiles as their own source-layer,
 * `parcels-du`, written by scripts/build-parcel-tiles.js: one point per
 * LOCATION, not per roll. A condominium is one roll per unit on one
 * footprint, each reporting 1, so per-roll labels would stack fifty "1"s
 * where the answer is 50; rolls sharing a footprint are summed at build
 * time (`_du` total, `_n` rolls).
 *
 * Multi-unit locations draw as a filled circle with the count from zoom 12;
 * single units wait until zoom 15, where a lot is big enough to carry a "1".
 *
 * An archive built before this layer existed simply has no `parcels-du`, and
 * a layer over a missing source-layer draws nothing with no error. So the
 * toggle asks the archive first (parcelTilesHaveLayer) and says so, rather
 * than showing an empty map that reads as "no dwellings here".
 *
 * This is the count as of the tile build. Colonies and other farm
 * residences are included: it is the roll's number, not a multi-family
 * inventory (lib/mfInventory.js is that, with its own exclusions).
 */

import { PMTiles } from 'pmtiles';

export const DU_SOURCE_LAYER = 'parcels-du';
export const DU_LAYERS = ['dwelling-units-multi-circle', 'dwelling-units-multi-label', 'dwelling-units-single-label'];
export const DU_MULTI_MIN_ZOOM = 12;
export const DU_SINGLE_MIN_ZOOM = 15;

// ---- Build side (scripts/build-parcel-tiles.js) ----------------------------

/**
 * Add one parcel's dwelling units to the per-location tally.
 *
 * @param {Map} tally   key → { c, du, n, muni }
 * @param {number[]|null} c  the parcel's label point [lng, lat]
 * @param {*} units     Dwelling_Units off the roll
 * @param {string} muni Muni_Name_With_Typ
 * @returns {boolean} whether the parcel counted
 */
export function tallyDwellingUnits(tally, c, units, muni) {
  const du = Number(units);
  if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return false;
  if (units == null || units === '' || !Number.isFinite(du) || du < 1) return false;
  // About 0.1 m: rolls on one footprint share a key, neighbours never do.
  const key = `${c[0].toFixed(6)},${c[1].toFixed(6)}`;
  const at = tally.get(key);
  if (at) { at.du += du; at.n += 1; } else tally.set(key, { c: [c[0], c[1]], du, n: 1, muni: muni || '' });
  return true;
}

/** The tally as GeoJSON point features, one per location. */
export function dwellingUnitFeatures(tally) {
  return [...tally.values()].map((t) => ({
    type: 'Feature',
    properties: { _du: Math.round(t.du), _n: t.n, Muni_Name_With_Typ: t.muni },
    geometry: { type: 'Point', coordinates: t.c },
  }));
}

// ---- Map side ---------------------------------------------------------------

const DU = ['to-number', ['get', '_du'], 0];

/** Circle colour by unit count: light to dark blue. */
export const DU_COLOR_STEPS = [
  { min: 2, color: '#60a5fa', label: '2 to 4' },
  { min: 5, color: '#2563eb', label: '5 to 19' },
  { min: 20, color: '#1e40af', label: '20 to 99' },
  { min: 100, color: '#172554', label: '100+' },
];

function colorExpression() {
  const expr = ['step', DU, DU_COLOR_STEPS[0].color];
  for (const s of DU_COLOR_STEPS.slice(1)) expr.push(s.min, s.color);
  return expr;
}

/** Add the (hidden) layers over the parcel tiles' `parcels-du` source-layer. */
export function addDwellingUnitLayers(map, sourceId, { beforeId } = {}) {
  if (!map.getSource(sourceId) || map.getLayer(DU_LAYERS[0])) return;
  const before = beforeId && map.getLayer(beforeId) ? beforeId : undefined;
  const multi = ['>', DU, 1];
  map.addLayer({
    id: 'dwelling-units-multi-circle', type: 'circle', source: sourceId,
    'source-layer': DU_SOURCE_LAYER, minzoom: DU_MULTI_MIN_ZOOM, filter: multi,
    layout: { visibility: 'none' },
    paint: {
      'circle-radius': ['step', DU, 8, 10, 10, 100, 13, 1000, 16],
      'circle-color': colorExpression(),
      'circle-opacity': 0.88,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 1.5,
    },
  }, before);
  map.addLayer({
    id: 'dwelling-units-multi-label', type: 'symbol', source: sourceId,
    'source-layer': DU_SOURCE_LAYER, minzoom: DU_MULTI_MIN_ZOOM, filter: multi,
    layout: {
      visibility: 'none',
      'text-field': ['to-string', ['get', '_du']],
      'text-font': ['Open Sans Semibold'],
      'text-size': 11,
      // Biggest first, so a tower keeps its number where circles crowd.
      'symbol-sort-key': ['-', 0, DU],
      'text-allow-overlap': false,
      'text-ignore-placement': false,
    },
    paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.25)', 'text-halo-width': 0.5 },
  }, before);
  map.addLayer({
    id: 'dwelling-units-single-label', type: 'symbol', source: sourceId,
    'source-layer': DU_SOURCE_LAYER, minzoom: DU_SINGLE_MIN_ZOOM, filter: ['==', DU, 1],
    layout: {
      visibility: 'none',
      'text-field': '1',
      'text-font': ['Open Sans Semibold'],
      'text-size': 10,
      'text-allow-overlap': false,
      'text-ignore-placement': false,
    },
    paint: { 'text-color': '#1d4ed8', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
  }, before);
}

export function setDwellingUnitsVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of DU_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Plain-text popup lines (caller escapes). */
export function dwellingUnitPopupLines(p = {}, builtDate = null) {
  const du = Number(p._du) || 0;
  const n = Number(p._n) || 1;
  const texts = [
    p.Muni_Name_With_Typ || null,
    n > 1
      ? `Total of ${n.toLocaleString('en-CA')} rolls on this footprint (a condominium or other shared parcel)`
      : 'Assessment-reported count for this roll',
    `Parcel tiles as of ${builtDate || 'the last tile build'}. Search the parcel for the live record.`,
  ].filter(Boolean);
  return {
    heading: `${du.toLocaleString('en-CA')} dwelling unit${du === 1 ? '' : 's'}`,
    lines: texts.map((text, i) => ({ text, small: i === texts.length - 1 })),
  };
}

/** Popup body for a clicked count. */
export function dwellingUnitHtml(p = {}, builtDate = null) {
  const { heading, lines } = dwellingUnitPopupLines(p, builtDate);
  return `<div style="max-width:280px;line-height:1.45"><strong>${esc(heading)}</strong>`
    + lines.map((l) => (l.small ? `<br><small style="color:#666">${esc(l.text)}</small>` : `<br>${esc(l.text)}`)).join('')
    + '</div>';
}

const layerProbes = new Map();
/**
 * Does the archive at `url` carry `layer`? Reads the PMTiles metadata
 * (one small range request). A failed read is not cached.
 *
 * @returns {Promise<{ok: boolean, has: boolean, reason?: string}>}
 */
export function parcelTilesHaveLayer(url, layer = DU_SOURCE_LAYER, open = (u) => new PMTiles(u)) {
  const key = `${url}|${layer}`;
  if (layerProbes.has(key)) return layerProbes.get(key);
  const probe = (async () => {
    try {
      const meta = await open(url).getMetadata();
      const ids = (meta?.vector_layers || []).map((l) => l?.id);
      return { ok: true, has: ids.includes(layer) };
    } catch (err) {
      return { ok: false, has: false, reason: err?.message || 'could not read the archive' };
    }
  })().then((r) => { if (!r.ok) layerProbes.delete(key); return r; });
  layerProbes.set(key, probe);
  return probe;
}
