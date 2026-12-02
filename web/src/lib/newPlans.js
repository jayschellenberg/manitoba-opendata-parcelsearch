/**
 * New Plans: registered plans whose parcels first reached the provincial
 * parcel map since the first archived snapshot, each dated to the window it
 * appeared in.
 *
 * Ported from the Winnipeg app (WpgOpenData/ParcelSearch, same file) on
 * 2026-12-01 and rebuilt on different data. Winnipeg diffs the plan numbers
 * in the City's Survey Parcels against archived copies. Manitoba publishes
 * no survey-parcel layer, so here:
 *
 *   - "new" comes from the weekly parcel change history
 *     (mb-parcel-history/changes/, lib/parcelHistory.js): a roll whose first
 *     outline was opened as `new`, with the snapshot window it appeared in;
 *   - the plan number comes from the MAO legal description in the legal
 *     index (LOT-BLOCK-PLAN, read by planFromLegal below).
 *
 * Three kinds of feature (`k`):
 *   'plan'  a plan with no roll unchanged since the first snapshot: every
 *           parcel on it is a new roll or a reshaped one. Coloured by age.
 *   'old'   new rolls on a plan that also has untouched rolls: an older
 *           plan that gained a roll (a title split along existing lots).
 *   'none'  new rolls whose legal description carries no plan number
 *           (a quarter-section split, a metes-and-bounds parcel).
 * 'old' and 'none' draw grey.
 *
 * Built offline by scripts/build-new-plans.mjs into public/new-plans.geojson;
 * the grouping and feature shape live here so they are unit-tested
 * (test/newPlans.test.js). The map layers are at the bottom.
 */

const round6 = (n) => Math.round(n * 1e6) / 1e6;

/**
 * The plan number in a MAO legal description, or ''.
 *
 * The legal index's own `plan` column is filled for the plain LOT-BLOCK-PLAN
 * shapes only; "1--75641", "J&K--75261", "DESC 2-15257" and the like leave
 * it blank, so the description is read here. The plan is the last
 * hyphen-separated part. A section legal ("NW1-13-28W", "RL46/47-22-2E")
 * ends in a range and meridian, which is not a plan.
 */
export function planFromLegal(planField, legalDescription) {
  const given = String(planField ?? '').trim();
  if (given) return given.toUpperCase();
  const s = String(legalDescription ?? '').trim().toUpperCase().replace(/^DESC\s+/, '');
  if (!s || /\s/.test(s)) return '';
  const parts = s.split('-');
  const last = parts[parts.length - 1];
  if (parts.length === 1) return /^\d{3,6}$/.test(last) ? last : '';
  if (/^\d{1,2}[EW]$/.test(last)) return '';          // range + meridian
  return /^\d{1,6}[A-Z]?$/.test(last) ? last : '';
}

/**
 * What the change history says about one roll that is on the map today:
 * 'new' (first outline opened as new, with its window), 'changed' (there at
 * the first snapshot, reshaped since) or 'realigned' (redrawn only). null for
 * a retired roll. A roll with no history entry is unchanged ('same'); the
 * caller supplies that.
 */
export function rollStatus(versions) {
  if (!versions?.length) return null;
  if (!versions.some((v) => v.cna == null)) return null;
  const first = versions.reduce((m, v) => (v.fs < m.fs ? v : m), versions[0]);
  if (first.o !== 'baseline') {
    return { st: 'new', after: first.onb || null, by: first.fs, from: first.from || [] };
  }
  const reshaped = versions.some((v) => v.o === 'reshaped' || v.o === 'reappeared_reshaped');
  return { st: reshaped ? 'changed' : 'realigned' };
}

/**
 * Group one municipality's rolls into New Plans entries.
 *
 * @param {Array<{roll: string, plan: string, st: string, after?: string,
 *   by?: string, from?: string[], legal?: string}>} rolls every roll of the
 *   municipality that has a plan number or is new; st is 'new', 'changed',
 *   'realigned' or 'same'
 * @returns {Array<{k: string, plan: string, rolls: string[], newRolls: string[],
 *   after: string|null, by: string, from: string[], legal: string}>}
 *   `rolls` are the parcels to draw; the window is the earliest new roll's
 */
export function groupNewPlans(rolls) {
  const byPlan = new Map();
  const unplanned = new Map();
  for (const r of rolls || []) {
    if (r.plan) {
      if (!byPlan.has(r.plan)) byPlan.set(r.plan, []);
      byPlan.get(r.plan).push(r);
    } else if (r.st === 'new') {
      // One entry per parent set: the lots split from one parcel together.
      const key = r.from?.length ? `from:${[...r.from].sort().join(',')}|${r.by}` : `roll:${r.roll}`;
      if (!unplanned.has(key)) unplanned.set(key, []);
      unplanned.get(key).push(r);
    }
  }
  const out = [];
  const entry = (k, plan, draw, fresh) => {
    const first = fresh.reduce((m, r) => (r.by < m.by ? r : m), fresh[0]);
    const from = [...new Set(fresh.flatMap((r) => r.from || []))]
      .filter((p) => !draw.some((d) => d.roll === p)).sort();
    return {
      k, plan,
      rolls: draw.map((r) => r.roll).sort(),
      newRolls: fresh.map((r) => r.roll).sort(),
      after: first.after || null,
      by: first.by,
      from,
      legal: k === 'none' ? String(first.legal || '').trim() : '',
    };
  };
  for (const [plan, members] of byPlan) {
    const fresh = members.filter((r) => r.st === 'new');
    if (!fresh.length) continue;
    const untouched = members.some((r) => r.st === 'same' || r.st === 'realigned');
    if (untouched) out.push(entry('old', plan, fresh, fresh));
    else out.push(entry('plan', plan, members, fresh));
  }
  for (const members of unplanned.values()) out.push(entry('none', '', members, members));
  return out;
}

// Douglas-Peucker on one ring, tolerance in degrees. Keeps the first and last
// points so the ring stays closed; never returns fewer than 4 points.
function simplifyRing(ring, tol) {
  if (ring.length <= 4) return ring;
  const keep = new Uint8Array(ring.length);
  keep[0] = 1; keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = ring[a]; const [bx, by] = ring[b];
    const dx = bx - ax; const dy = by - ay; const len2 = dx * dx + dy * dy;
    let best = -1; let bestD = t2;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = ring[i];
      let d;
      if (len2 === 0) d = (px - ax) ** 2 + (py - ay) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
        d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
      }
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 4 ? out : ring;
}

// About 1 m: invisible at the zooms the outlines draw at.
const SIMPLIFY_TOL_DEG = 0.00001;

function polygonsOf(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  return [];
}

const roundRing = (ring) => simplifyRing(ring.map(([x, y]) => [round6(x), round6(y)]), SIMPLIFY_TOL_DEG);

/** Rolls listed on a feature before the rest collapse into a count. */
export const MAX_LISTED_ROLLS = 12;

/**
 * One feature per entry: every parcel's polygon in one MultiPolygon, with
 * the counts, the window and a label point (centre of the bbox). null when
 * no parcel has geometry.
 *
 * @param {object} entry        from groupNewPlans
 * @param {object[]} geometries GeoJSON geometries of entry.rolls found on the map
 * @param {{muniNo: number|string, muni: string}} where
 */
export function newPlanFeature(entry, geometries, { muniNo, muni }) {
  const polys = [];
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const geom of geometries || []) {
    for (const poly of polygonsOf(geom)) {
      const rounded = poly.map(roundRing);
      for (const [x, y] of rounded[0] || []) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      polys.push(rounded);
    }
  }
  if (!polys.length) return null;
  const strip = (r) => String(r).replace(/\.000$/, '');
  return {
    type: 'Feature',
    geometry: { type: 'MultiPolygon', coordinates: polys },
    properties: {
      k: entry.k,
      plan: entry.plan,
      muni_no: Number(muniNo),
      muni: String(muni || ''),
      lots: entry.rolls.length,
      new_lots: entry.newRolls.length,
      rolls: entry.rolls.slice(0, MAX_LISTED_ROLLS).map(strip).join(', '),
      from: entry.from.slice(0, MAX_LISTED_ROLLS).map(strip).join(', '),
      legal: entry.legal || '',
      after: entry.after || null,
      by: entry.by || null,
      lon: round6((minX + maxX) / 2),
      lat: round6((minY + maxY) / 2),
    },
  };
}

// ---- Filters ---------------------------------------------------------------

/** Largest lot count the inputs accept. */
export const MAX_LOT_FILTER = 9999;

/** A lot-count bound from an input: a whole number 1..MAX_LOT_FILTER, else null (no limit). */
export function cleanLotBound(v) {
  const s = String(v ?? '').trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= MAX_LOT_FILTER ? n : null;
}

/**
 * Keep entries whose parcel count is within [min, max]; a null bound is
 * open. A min above the max is read as the range the other way round.
 */
export function filterByLots(fc, min, max) {
  let lo = cleanLotBound(min);
  let hi = cleanLotBound(max);
  if (lo != null && hi != null && lo > hi) [lo, hi] = [hi, lo];
  const features = (fc?.features || []).filter((f) => {
    const n = Number(f?.properties?.lots) || 0;
    return (lo == null || n >= lo) && (hi == null || n <= hi);
  });
  return { ...fc, features };
}

/**
 * Keep entries whose window reaches the cutoff (YYYY-MM-DD; null = no cut):
 * an entry is kept unless it had certainly appeared by the cutoff (its
 * window ended on or before it). Entries are dated to a window, not a day,
 * so a window that straddles the cutoff is kept whole; `straddling` counts them.
 */
export function filterByCutoff(fc, cutoff) {
  if (!cutoff) return { fc: { ...fc, features: [...(fc?.features || [])] }, straddling: 0 };
  let straddling = 0;
  const features = (fc?.features || []).filter((f) => {
    const { after, by } = f?.properties || {};
    if (!by || by <= cutoff) return false;
    if (after && after < cutoff) straddling++;
    return true;
  });
  return { fc: { ...fc, features }, straddling };
}

/** Kinds to draw: 'plan' always, 'old' and 'none' only when `others` is on. */
export function filterByKind(fc, others) {
  if (others) return { ...fc, features: [...(fc?.features || [])] };
  return { ...fc, features: (fc?.features || []).filter((f) => f?.properties?.k === 'plan') };
}

/** YYYY-MM-DD `days` before `today` (YYYY-MM-DD), by calendar day. */
export function daysBefore(today, days) {
  const [y, m, d] = String(today).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - days));
  return t.toISOString().slice(0, 10);
}

// ---- Age colours -----------------------------------------------------------

/**
 * Age bins by the date an entry was first seen (`by`), newest first. Weekly
 * snapshots make a new window every week, so colouring by window (as the
 * Winnipeg app does with its quarterly ones) would grow a legend row a week.
 */
export const AGE_BINS = [
  { key: 0, days: 30, label: 'Last 30 days', color: '#14532d' },
  { key: 1, days: 90, label: '31 to 90 days', color: '#15803d' },
  { key: 2, days: 365, label: '91 days to 1 year', color: '#22c55e' },
  { key: 3, days: Infinity, label: 'Over a year', color: '#86efac' },
];

/** Colour of new rolls on an older plan and of new rolls with no plan number. */
export const OTHER_PLAN_COLOR = '#9ca3af';

/** The AGE_BINS key for a first-seen date, relative to `today`. */
export function ageBin(by, today) {
  if (!by) return AGE_BINS[AGE_BINS.length - 1].key;
  for (const b of AGE_BINS) {
    if (b.days === Infinity || by > daysBefore(today, b.days)) return b.key;
  }
  return AGE_BINS[AGE_BINS.length - 1].key;
}

/** Stamp each feature with its age bin (`bin`); returns a new collection. */
export function withAgeBins(fc, today) {
  return {
    ...fc,
    features: (fc?.features || []).map((f) => ({
      ...f,
      properties: { ...f.properties, bin: ageBin(f.properties?.by, today) },
    })),
  };
}

/** MapLibre colour expression: 'plan' by age bin, the other kinds grey. */
export function ageColorExpression() {
  const byBin = ['match', ['get', 'bin']];
  for (const b of AGE_BINS) byBin.push(b.key, b.color);
  byBin.push(AGE_BINS[AGE_BINS.length - 1].color);
  return ['case', ['==', ['get', 'k'], 'plan'], byBin, OTHER_PLAN_COLOR];
}

/** Legend rows for what is drawn: [{ color, label, count }], empty bins left out. */
export function newPlanLegendRows(fc) {
  const counts = new Map();
  let other = 0;
  for (const f of fc?.features || []) {
    const p = f?.properties || {};
    if (p.k !== 'plan') { other++; continue; }
    counts.set(p.bin, (counts.get(p.bin) || 0) + 1);
  }
  const rows = AGE_BINS.filter((b) => counts.get(b.key))
    .map((b) => ({ color: b.color, label: b.label, count: counts.get(b.key) }));
  if (other) rows.push({ color: OTHER_PLAN_COLOR, label: 'New roll, older or no plan', count: other });
  return rows;
}

/** Label points for the low-zoom circle layer. */
export function newPlanPoints(fc) {
  return {
    type: 'FeatureCollection',
    features: (fc?.features || [])
      .filter((f) => Number.isFinite(f?.properties?.lon) && Number.isFinite(f?.properties?.lat))
      .map((f) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [f.properties.lon, f.properties.lat] },
        properties: { ...f.properties },
      })),
  };
}

// ---- Popup -----------------------------------------------------------------

/** Plain-text popup parts (caller escapes). */
export function newPlanPopupParts(p = {}) {
  const lots = Number(p.lots) || 0;
  const fresh = Number(p.new_lots) || 0;
  const listed = String(p.rolls || '').split(', ').filter(Boolean).length;
  const more = lots > listed ? ` and ${lots - listed} more` : '';
  const heading = p.k === 'none'
    ? `New parcel${lots === 1 ? '' : 's'}, no plan number`
    : `Plan ${p.plan || ''}`.trim();
  const count = p.k === 'plan' && fresh < lots
    ? `${lots} parcels, ${fresh} of them new roll${fresh === 1 ? '' : 's'}`
    : `${lots} new roll${lots === 1 ? '' : 's'}`;
  const lines = [
    p.muni || null,
    count,
    p.rolls ? `Roll${lots === 1 ? '' : 's'} ${p.rolls}${more}` : null,
    p.from ? `Split from roll${String(p.from).includes(',') ? 's' : ''} ${p.from}` : null,
    p.k === 'none' && p.legal ? `Legal: ${p.legal}` : null,
    p.by ? `First on the provincial parcel map between ${p.after || 'the first snapshot'} and ${p.by}` : null,
    p.k === 'old' ? 'Other parcels on this plan have not changed: a new roll on an older plan, not a new registration.' : null,
    p.k === 'none'
      ? 'A new roll can be mapped weeks after it is registered. Verify at Land Titles.'
      : 'Plan number read from the MAO legal description. Subdivision, consolidation or re-survey: the data does not say which, and a new roll can be mapped weeks after registration. Verify at Land Titles.',
  ].filter(Boolean);
  return { heading, lines };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Popup body for a clicked plan. */
export function newPlanPopupHtml(p = {}) {
  const { heading, lines } = newPlanPopupParts(p);
  const body = lines.slice(0, -1).map((l) => `<br>${esc(l)}`).join('');
  return `<div style="max-width:280px;line-height:1.4"><strong>${esc(heading)}</strong>${body}`
    + `<br><small style="color:#666">${esc(lines[lines.length - 1])}</small></div>`;
}

// ---- Map overlay -----------------------------------------------------------

export const NEW_PLANS_URL = '/new-plans.geojson';
export const NEW_PLANS_SOURCE = 'new-plans';
export const NEW_PLANS_POINTS_SOURCE = 'new-plans-points';
export const NEW_PLANS_LAYERS = ['new-plans-fill', 'new-plans-line', 'new-plans-point'];
/** Zoom at which the dots give way to the outlines. */
export const NEW_PLANS_OUTLINE_ZOOM = 11;

const emptyFc = () => ({ type: 'FeatureCollection', features: [] });

/** Add the (empty, hidden) sources and layers: dots when zoomed out, outlines when in. */
export function addNewPlanLayers(map, { beforeId } = {}) {
  if (map.getSource(NEW_PLANS_SOURCE)) return;
  map.addSource(NEW_PLANS_SOURCE, { type: 'geojson', data: emptyFc() });
  map.addSource(NEW_PLANS_POINTS_SOURCE, { type: 'geojson', data: emptyFc() });
  const before = beforeId && map.getLayer(beforeId) ? beforeId : undefined;
  const color = ageColorExpression();
  map.addLayer({
    id: 'new-plans-fill', type: 'fill', source: NEW_PLANS_SOURCE, minzoom: NEW_PLANS_OUTLINE_ZOOM,
    layout: { visibility: 'none' },
    paint: { 'fill-color': color, 'fill-opacity': 0.35 },
  }, before);
  map.addLayer({
    id: 'new-plans-line', type: 'line', source: NEW_PLANS_SOURCE, minzoom: NEW_PLANS_OUTLINE_ZOOM,
    layout: { visibility: 'none', 'line-join': 'round' },
    paint: { 'line-color': '#14532d', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 16, 2] },
  }, before);
  map.addLayer({
    id: 'new-plans-point', type: 'circle', source: NEW_PLANS_POINTS_SOURCE, maxzoom: NEW_PLANS_OUTLINE_ZOOM,
    layout: { visibility: 'none' },
    paint: {
      'circle-color': color,
      'circle-radius': ['interpolate', ['linear'], ['get', 'lots'], 1, 4, 10, 6, 50, 9, 200, 12],
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 1.2,
    },
  }, before);
}

/** Push the outlines and their label points. */
export function setNewPlansData(map, fc) {
  map.getSource(NEW_PLANS_SOURCE)?.setData(fc || emptyFc());
  map.getSource(NEW_PLANS_POINTS_SOURCE)?.setData(newPlanPoints(fc));
}

export function setNewPlansVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of NEW_PLANS_LAYERS) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

let cached = null;
/** Fetch the file once per page. */
export function fetchNewPlans(fetchFn = globalThis.fetch, url = NEW_PLANS_URL) {
  if (!cached) {
    cached = fetchFn(url, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`new plans ${r.status}`))))
      .catch((err) => { cached = null; throw err; });
  }
  return cached;
}
