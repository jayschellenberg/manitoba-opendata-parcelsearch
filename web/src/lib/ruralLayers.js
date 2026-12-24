/**
 * Rural map layers from Data MB (Jason, 2026-12-24): water wells, provincial
 * drains and waterways, wildlife lands, and treaty land claims. Fetching, map
 * layers and popups; the report's findings are in lib/ruralChecks.js.
 *
 * Limits worth repeating wherever this data is shown:
 *   - Wells (GWDrill) are drillers' logs, not a full list of wells. Only 28% are
 *     located to 50 m; most others sit at the centre of their quarter section.
 *     isPlaced() tells the two apart. Depths are feet. The service gives no
 *     unit; limestone wells around Winnipeg have a median of 120, which can
 *     only be feet.
 *   - Drains are the provincial ones only. Municipal drains are not mapped.
 *   - Treaty land covers selections and purchases, not existing reserves.
 * The drain layer's staff names, and the seller names inside the purchase
 * titles, are never requested.
 */
import { readCache, writeCache } from '../cache.js';

const BASE = 'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services';
export const RURAL_LAYER_URLS = {
  wells: `${BASE}/GWDRILL_DRILLER/FeatureServer/0`,
  drains: `${BASE}/Provincial_Waterways/FeatureServer/0`,
  waterworks: `${BASE}/Provincial_Waterways/FeatureServer/1`,
  refuges: `${BASE}/Manitoba_Wildlife_Lands/FeatureServer/0`,
  conservation: `${BASE}/Manitoba_Wildlife_Lands/FeatureServer/1`,
  wma: `${BASE}/Manitoba_Wildlife_Lands/FeatureServer/2`,
  tleSites: `${BASE}/TLE_Sites_MB/FeatureServer/0`,
  tlePurchases: `${BASE}/TLE_Acquisitions_MB/FeatureServer/0`,
};
const FIELDS = {
  wells: 'OBJECTID,WELL_PID,DRILL_DATE,CONTRACTOR_NAME,FULL_LOCATION,WELL_STATUS,WELL_USE,AQUIFER,WELL_DEPTH,SEALED_DATE,UTMXY_ACCURACY',
  drains: 'OBJECTID,Name,F_TYPE,Drain_OR',
  waterworks: 'OBJECTID,Name,F_TYPE',
  refuges: 'OBJECTID,NAME,TYPE,OWNERSHIP',
  conservation: 'OBJECTID,NAME',
  wma: 'OBJECTID,NAME_E',
  tleSites: 'OBJECTID,BAND_NAME,SELECTION,STATUS_DES,ACREAGE',
  tlePurchases: 'OBJECTID,BAND_NAME,SITE_NO,ACREAGE',
};
/** The parts that make up each map layer. */
const GROUPS = {
  drains: ['drains', 'waterworks'],
  wildlife: ['refuges', 'conservation', 'wma'],
  treaty: ['tleSites', 'tlePurchases'],
};
const DAY = 24 * 60 * 60 * 1000;
const TTL = { drains: 7 * DAY, wildlife: 7 * DAY, treaty: DAY };
const PAGE = 2000;
/** A map view's worth of wells. Past this the view is too wide to read. */
export const WELLS_MAX = 6000;
export const WELLS_MIN_ZOOM = 11;

const emptyFc = () => ({ type: 'FeatureCollection', features: [] });
const text = (v) => String(v ?? '').trim();
const lower = (v) => text(v).toLowerCase();
const sentence = (v) => { const s = lower(v); return s ? s[0].toUpperCase() + s.slice(1) : ''; };

// ---- Fetching ---------------------------------------------------------------

async function query(key, { bbox, simplify, cap = Infinity } = {}, fetchFn = globalThis.fetch) {
  const features = [];
  for (let offset = 0; offset < cap; offset += PAGE) {
    const body = new URLSearchParams({
      where: '1=1', outFields: FIELDS[key], returnGeometry: 'true', outSR: '4326', geometryPrecision: '6',
      orderByFields: 'OBJECTID ASC', resultOffset: String(offset), resultRecordCount: String(PAGE), f: 'geojson',
      ...(bbox ? { geometry: bbox.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects' } : {}),
      ...(simplify ? { maxAllowableOffset: String(simplify) } : {}),
    });
    const res = await fetchFn(`${RURAL_LAYER_URLS[key]}/query`, { method: 'POST', body });
    if (!res.ok) throw new Error(`${key} returned HTTP ${res.status}`);
    const json = await res.json();
    // ArcGIS reports a failed query as HTTP 200 with an error body.
    if (json.error || !Array.isArray(json.features)) throw new Error(`${key}: ${json.error?.message || 'no features in the answer'}`);
    features.push(...json.features);
    if (json.features.length < PAGE) return { features, more: false };
  }
  return { features, more: true };
}
const shape = (key, list) => list.filter((f) => f?.geometry).map((f) => ({ ...f, properties: SHAPE[key](f.properties || {}) }));

/** One name for each property the map and the report read. */
const SHAPE = {
  wells: (p) => ({
    kind: 'well', pid: p.WELL_PID, use: lower(p.WELL_USE), status: lower(p.WELL_STATUS), aquifer: lower(p.AQUIFER),
    depth: Number(p.WELL_DEPTH) > 0 ? Math.round(Number(p.WELL_DEPTH)) : null,
    year: wellYear(p.DRILL_DATE), sealed: lower(p.WELL_STATUS) === 'sealed' || Number.isFinite(p.SEALED_DATE),
    where: text(p.FULL_LOCATION), driller: text(p.CONTRACTOR_NAME), placed: isPlaced(p.UTMXY_ACCURACY),
  }),
  drains: (p) => ({ kind: 'drain', name: text(p.Name), type: text(p.F_TYPE).split(',')[0] || 'Waterway', order: Number(p.Drain_OR) || null }),
  waterworks: (p) => ({ kind: 'works', name: text(p.Name), type: text(p.F_TYPE) || 'Water control works' }),
  refuges: (p) => ({ kind: 'refuge', name: text(p.NAME), type: text(p.TYPE) || 'Refuge', owner: text(p.OWNERSHIP) }),
  conservation: (p) => ({ kind: 'conservation', name: text(p.NAME), type: 'Special Conservation Area' }),
  wma: (p) => ({ kind: 'wma', name: text(p.NAME_E), type: 'Wildlife Management Area' }),
  tleSites: (p) => ({ kind: 'selection', name: bandName(p.BAND_NAME), site: text(p.SELECTION), status: text(p.STATUS_DES), acres: Number(p.ACREAGE) || null }),
  tlePurchases: (p) => ({ kind: 'purchase', name: bandName(p.BAND_NAME), site: text(p.SITE_NO), acres: Number(p.ACREAGE) || null }),
};
const bandName = (v) => text(v).replace(/\s*\(Purchase\)$/i, '') || 'First Nation not named';

/** Located to 50 m or better. Anything else may be plotted at the centre of
 *  the quarter section or section, so it can be on a neighbour's land. */
export function isPlaced(accuracy) { return /^[12]\s/.test(text(accuracy)); }
/** Drilling year, or null. 1900 is the province's "not known". */
export function wellYear(ms) {
  const y = ms == null ? NaN : new Date(ms).getUTCFullYear();
  return y > 1900 && y < 2100 ? y : null;
}

/** Wells for one map view: { type, features, _more }. Throws on failure. */
export async function fetchWellsInView(bbox, fetchFn) {
  const { features, more } = await query('wells', { bbox, cap: WELLS_MAX }, fetchFn);
  return { type: 'FeatureCollection', features: shape('wells', features), _more: more };
}

/** A whole layer ('drains', 'wildlife' or 'treaty') for the map, simplified
 *  to about 10 m and cached. Throws when any part fails: half a layer would
 *  read as "nothing here". */
export async function fetchRuralLayer(group, fetchFn) {
  const key = `mb_rural_${group}_v1`;
  const cached = await readCache(key, TTL[group]);
  if (cached?.features?.length) return cached;
  const parts = await Promise.all(GROUPS[group].map(async (k) => shape(k, (await query(k, { simplify: 0.0001 }, fetchFn)).features)));
  const fc = { type: 'FeatureCollection', features: parts.flat() };
  if (fc.features.length) await writeCache(key, fc);
  return fc;
}

/** How far around the parcel the report looks, in metres. */
export const REPORT_REACH_M = { wells: 800, drains: 60, wildlife: 1000, treaty: 1000 };
/**
 * The named groups around one parcel, at full detail, for the report. The report
 * asks for wells and drains; wildlife and treaty are deferred (Jason, 2026-12-24). Each is a
 * FeatureCollection marked `_scoped` (an empty answer is a real one), or
 * undefined when it did not load.
 */
export async function fetchRuralLayersAt(bbox, fetchFn, groups = ['wells', 'drains']) {
  const near = (m) => {
    const y = (m + 50) / 110574; const x = y / Math.cos((bbox[1] * Math.PI) / 180);
    return [bbox[0] - x, bbox[1] - y, bbox[2] + x, bbox[3] + y];
  };
  const get = async (group, keys) => {
    try {
      if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(Number.isFinite)) throw new Error('no bbox');
      const parts = await Promise.all(keys.map(async (k) => shape(k, (await query(k, { bbox: near(REPORT_REACH_M[group]) }, fetchFn)).features)));
      return { type: 'FeatureCollection', features: parts.flat(), _scoped: true };
    } catch (err) {
      console.warn(`rural layer ${group} failed`, err);
      return undefined;
    }
  };
  const found = await Promise.all(groups.map((g) => get(g, GROUPS[g] || [g])));
  return Object.fromEntries(groups.map((g, i) => [g, found[i]]));
}

// ---- Map --------------------------------------------------------------------

const LAYERS = {
  wells: ['rural-wells-point'],
  drains: ['rural-drains-fill', 'rural-drains-line', 'rural-drains-label'],
  wildlife: ['rural-wildlife-fill', 'rural-wildlife-line', 'rural-wildlife-label'],
  treaty: ['rural-treaty-fill', 'rural-treaty-line', 'rural-treaty-label'],
};
/** Bottom to top. Wells last, so a well can be clicked inside any area. */
export const RURAL_LAYER_IDS = [...LAYERS.wildlife, ...LAYERS.treaty, ...LAYERS.drains, ...LAYERS.wells];
/** The layers a click can land on. */
export const RURAL_CLICK_IDS = ['rural-wildlife-fill', 'rural-treaty-fill', 'rural-drains-fill', 'rural-drains-line', 'rural-wells-point'];

const COLOR = {
  wildlife: '#15803d',
  treaty: ['match', ['get', 'kind'], 'purchase', '#9333ea', '#c2410c'],
  drains: ['match', ['get', 'type'], 'Dike', '#78350f', '#0369a1'],
};

/** Add the (empty, hidden) sources and layers. */
export function addRuralLayers(map, licenceLink = '') {
  const credit = (what) => `${what}: Government of Manitoba${licenceLink ? `, ${licenceLink}` : ''}`;
  const hidden = { visibility: 'none' };
  const label = (group, opts = {}) => map.addLayer({
    id: `rural-${group}-label`, type: 'symbol', source: `rural-${group}`, minzoom: opts.minzoom ?? 10,
    layout: { ...hidden, 'text-field': ['get', 'name'], 'text-font': ['Open Sans Semibold'], 'text-size': 11, 'text-max-width': 9, ...opts.layout },
    paint: { 'text-color': opts.color || COLOR[group], 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 },
  });
  for (const [group, what, opacity] of [
    ['wildlife', 'Wildlife lands', 0.2], ['treaty', 'Treaty land entitlement', 0.2], ['drains', 'Provincial waterways', 0.3],
  ]) {
    map.addSource(`rural-${group}`, { type: 'geojson', data: emptyFc(), attribution: credit(what) });
    map.addLayer({ id: `rural-${group}-fill`, type: 'fill', source: `rural-${group}`, filter: ['==', ['geometry-type'], 'Polygon'],
      layout: hidden, paint: { 'fill-color': COLOR[group], 'fill-opacity': opacity } });
    map.addLayer({ id: `rural-${group}-line`, type: 'line', source: `rural-${group}`, layout: { ...hidden, 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': COLOR[group], 'line-width': ['interpolate', ['linear'], ['zoom'], 7, group === 'drains' ? 1.2 : 0.8, 12, group === 'drains' ? 3.5 : 2] } });
    label(group, group === 'drains' ? { minzoom: 11, layout: { 'symbol-placement': 'line', 'text-max-width': 30, 'symbol-spacing': 400 } } : {});
  }
  map.addSource('rural-wells', { type: 'geojson', data: emptyFc(), attribution: credit('Well records (GWDrill)') });
  // Filled = located to 50 m; hollow = only roughly located. Grey = sealed.
  const ink = ['case', ['get', 'sealed'], '#6b7280', '#1d4ed8'];
  map.addLayer({ id: 'rural-wells-point', type: 'circle', source: 'rural-wells', minzoom: WELLS_MIN_ZOOM, layout: hidden,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 3, 14, 5.5, 17, 8],
      'circle-color': ['case', ['get', 'placed'], ink, '#ffffff'],
      'circle-stroke-color': ['case', ['get', 'placed'], '#ffffff', ink],
      'circle-stroke-width': ['case', ['get', 'placed'], 1, 2],
    } });
}
export function setRuralData(map, group, fc) { map.getSource(`rural-${group}`)?.setData(fc || emptyFc()); }
export function setRuralVisible(map, group, visible) {
  for (const id of LAYERS[group]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
}

// ---- Popups -----------------------------------------------------------------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const known = (v) => (v && v !== 'unknown' ? v : '');
const feet = (n) => `${Number(n).toLocaleString('en-CA')} ft`;
const acresText = (n) => (n ? `${Number(n).toLocaleString('en-CA', { maximumFractionDigits: n < 10 ? 2 : 0 })} acres` : '');
const wrap = (lines, note) => `<div style="max-width:280px;line-height:1.45;font-size:12px">${lines.filter(Boolean).join('<br>')}${
  note ? `<br><small style="color:#666">${note}</small>` : ''}</div>`;

/** "Production well, 120 ft, 1987" for one well record. */
export function wellLine(p) {
  const use = p.use === 'other' ? '' : known(p.use);
  const what = !use ? 'Well' : /well|hole/.test(use) ? sentence(use) : `${sentence(use)} well`;
  return [what, p.depth ? feet(p.depth) : 'depth not given', p.year ? `drilled ${p.year}` : 'date not given'].join(', ');
}
/** Aquifer in words: a dry hole is a finding, "unknown" is not. */
export function aquiferText(p) {
  return p.aquifer === 'dry well' ? 'Dry' : p.aquifer === 'no aquifer' ? 'No aquifer' : sentence(known(p.aquifer));
}

const PLOTTED = 'Hollow marker: only roughly located, often at the centre of the quarter section. The well may be elsewhere.';
/** Several records often share one point, so list the first few. */
export function wellsPopupHtml(list) {
  const wells = [...new Map(list.map((p) => [p.pid, p])).values()];
  const shown = wells.slice(0, 4).map((p) => `<strong>${esc(wellLine(p))}</strong><br>${[
    aquiferText(p), known(p.status) ? sentence(p.status) : '', p.where, p.driller ? `Driller: ${p.driller}` : '', `Record ${p.pid}`,
  ].filter(Boolean).map(esc).join(' · ')}`);
  if (wells.length > 4) shown.push(`<em>${wells.length - 4} more records here</em>`);
  return wrap(shown, `${wells.some((p) => !p.placed) ? `${PLOTTED} ` : ''}Drillers' records, not a full list of wells.`);
}
export function areaPopupHtml(p) {
  const title = `<strong>${esc(p.name || p.type)}</strong>`;
  switch (p.kind) {
    case 'drain': return wrap([title, `Provincial ${esc(lower(p.type))}${p.order ? `, order ${esc(p.order)}` : ''}`], 'Provincial system only. Municipal drains are not shown.');
    case 'works': return wrap([title, `Provincial ${esc(lower(p.type))}`]);
    case 'refuge': return wrap([title, esc(p.type), p.owner ? `Ownership: ${esc(p.owner)}` : ''], 'Hunting is restricted here. A refuge can include private land.');
    case 'selection': return wrap([title, `Treaty land selection (Crown land): ${esc(p.site)}`, acresText(p.acres), p.status ? `Status: ${esc(p.status)}` : ''], 'Selections change often. Confirm with the province.');
    case 'purchase': return wrap([title, `Land purchased for treaty land entitlement${p.site ? `, site ${esc(p.site)}` : ''}`, acresText(p.acres)], 'Confirm its current status with the province.');
    default: return wrap([title, esc(p.type)]);
  }
}
