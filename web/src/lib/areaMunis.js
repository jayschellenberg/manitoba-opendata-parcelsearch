// areaMunis.js — which municipalities a drawn area touches (2026-12-17).
//
// The Sales Search form's third "where" (Jason, 2026-12-17): draw a radius,
// rectangle or polygon on the map, press Search, and get every sale inside
// it. The sales archive is sharded by municipality and carries no
// coordinates, so the search runs in two steps:
//
//   1. this file: the municipalities any INCLUDE shape touches, from the
//      province's boundary file (public/mb-municipalities.geojson);
//   2. those municipalities load through the ordinary database path, and the
//      drawn-shape filter already in the sales filter pass (shapeFilter.js,
//      parcel centroid inside) keeps only the sales in the area.
//
// So the area decides what is loaded AND what is shown, with no second
// membership rule to drift from the one the grid applies. Exclude shapes
// never add a municipality: they only cut sales out of what the include
// shapes brought in.
//
// Pure: no DOM, no network. Tested in test/areaMunis.test.js.

import booleanIntersects from '@turf/boolean-intersects';
import { circleRing } from './shapeFilter.js';

/** A committed shape as a GeoJSON Polygon, or null when it cannot be one. */
export function shapePolygon(shape) {
  if (!shape) return null;
  let ring = null;
  if (shape.kind === 'circle') {
    if (!shape.center || !Number.isFinite(shape.radiusKm) || shape.radiusKm <= 0) return null;
    ring = circleRing(shape.center, shape.radiusKm);
  } else if (Array.isArray(shape.ring) && shape.ring.length >= 3) {
    ring = shape.ring.map((p) => [Number(p[0]), Number(p[1])]);
    const [a, b] = [ring[0], ring[ring.length - 1]];
    if (a[0] !== b[0] || a[1] !== b[1]) ring.push([a[0], a[1]]);
  }
  if (!ring || ring.length < 4 || !ring.every((p) => p.every(Number.isFinite))) return null;
  return { type: 'Polygon', coordinates: [ring] };
}

/** The include shapes: the ones that bring sales in. */
export function includeShapes(shapes) {
  return (Array.isArray(shapes) ? shapes : []).filter((s) => s && s.mode !== 'exclude');
}

/** [w,s,e,n] of a geometry's coordinates. */
function bboxOf(geom) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      if (c[0] < w) w = c[0];
      if (c[0] > e) e = c[0];
      if (c[1] < s) s = c[1];
      if (c[1] > n) n = c[1];
      return;
    }
    for (const part of c) walk(part);
  };
  if (geom?.coordinates) walk(geom.coordinates);
  return [w, s, e, n];
}

const boxesOverlap = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/**
 * MUNI_NO (as strings, sorted numerically) of every municipality in
 * `boundaryFc` that an include shape touches. `only`, when given, limits the
 * answer to those numbers: the municipalities the archive holds a shard for.
 */
export function muniNosTouchingShapes(shapes, boundaryFc, { only = null } = {}) {
  const polys = includeShapes(shapes).map(shapePolygon).filter(Boolean)
    .map((g) => ({ g, box: bboxOf(g) }));
  if (!polys.length) return [];
  const keep = only ? new Set([...only].map(String)) : null;
  const out = new Set();
  for (const f of boundaryFc?.features || []) {
    const no = String(f?.properties?.MUNI_NO ?? '').trim();
    if (!no || out.has(no) || (keep && !keep.has(no)) || !f.geometry) continue;
    const box = bboxOf(f.geometry);
    for (const p of polys) {
      // The box test spares turf the 180-odd municipalities nowhere near.
      if (!boxesOverlap(box, p.box)) continue;
      if (booleanIntersects(f.geometry, p.g)) { out.add(no); break; }
    }
  }
  return [...out].sort((a, b) => Number(a) - Number(b));
}

/** "1 radius (2.00 km) + 1 polygon, 1 excluded area" — the count line's lead. */
export function describeShapes(shapes) {
  const inc = includeShapes(shapes);
  const exc = (Array.isArray(shapes) ? shapes : []).length - inc.length;
  const kinds = { circle: 'radius', rectangle: 'rectangle', polygon: 'polygon' };
  const counts = new Map();
  for (const s of inc) counts.set(kinds[s.kind] || 'shape', (counts.get(kinds[s.kind] || 'shape') || 0) + 1);
  const parts = [...counts].map(([k, n]) => `${n} ${k}${n > 1 ? (k === 'radius' ? 'es' : 's') : ''}`);
  if (inc.length === 1 && inc[0].kind === 'circle' && Number.isFinite(inc[0].radiusKm)) {
    parts[0] = `1 radius (${inc[0].radiusKm < 1 ? `${Math.round(inc[0].radiusKm * 1000)} m` : `${inc[0].radiusKm.toFixed(2)} km`})`;
  }
  const lead = parts.join(' + ');
  const cut = exc ? `${exc} excluded area${exc > 1 ? 's' : ''}` : '';
  return [lead, cut].filter(Boolean).join(', ');
}

const squashMuni = (v) => String(v || '').trim().toUpperCase().replace(/\s+/g, ' ');

/**
 * The sale records a Drawn area search still has to look up (Jason,
 * 2026-12-17: "make the drawn area search faster"). A record is a candidate
 * when its roll touches an include shape, or when the map cannot place it
 * yet (a roll Roll_Entry no longer or not yet has, in a municipality the area
 * reaches): those go on to the history and approximate-pin lookups exactly as
 * before. Every record of a sale with any candidate is kept, so a
 * multi-parcel sale keeps all its parcels and its deal totals. What is
 * dropped would have failed the drawn-area filter anyway: a current parcel
 * that does not even touch the area cannot have its centre inside it.
 *
 * @param {Array<{rec: object, munis: string[]}>} entries each record with the
 *   Roll Entry names its municipality stands for
 * @param {object} o
 * @param {Map<string, Set<string>>} o.inArea municipality → rolls touching the area
 * @param {Map<string, Set<string>|null>} o.current municipality → every current
 *   roll, for each municipality in inArea (null = unknown: keep its records)
 * @param {(roll: string) => string} o.canon roll → canonical roll
 * @returns {Set<object>} the records to keep
 */
export function recordsForArea(entries, { inArea, current, canon }) {
  const area = new Map([...(inArea || new Map())].map(([m, s]) => [squashMuni(m), s]));
  const cur = new Map([...(current || new Map())].map(([m, s]) => [squashMuni(m), s]));
  const isCandidate = ({ rec, munis }) => {
    const roll = canon(rec?.rollNumber);
    if (!roll) return true;
    const touched = (munis || []).map(squashMuni).filter((m) => area.has(m));
    if (!touched.length) return false;
    if (touched.some((m) => area.get(m).has(roll))) return true;
    // Not in the area: keep it only when the map does not know the roll.
    return touched.some((m) => !cur.get(m) || !cur.get(m).has(roll));
  };
  const keep = new Set();
  const groups = new Set();
  for (const e of entries || []) {
    if (!isCandidate(e)) continue;
    keep.add(e.rec);
    if (e.rec?.groupId != null) groups.add(e.rec.groupId);
  }
  for (const e of entries || []) {
    if (e.rec?.groupId != null && groups.has(e.rec.groupId)) keep.add(e.rec);
  }
  return keep;
}
