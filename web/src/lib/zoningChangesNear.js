/*
 * Zoning changes near a parcel — the Preliminary Report's "Zoning changes
 * within 1 km" table (report/main.js).
 *
 * The Manitoba counterpart of the Winnipeg report's "Open rezoning and
 * subdivision notices within 1 km" (2026-12-01). Winnipeg has a public
 * notices feed; outside Winnipeg there is none, but the province's zoning
 * layer carries each change on the polygon itself: the by-law that amended
 * it into its current zone (ZBL_A) and usually a from-to description
 * (lib/amendment.js). So this lists the amended zoning polygons around the
 * parcel. No date is published, so it can say a block was rezoned and by
 * which by-law, not when.
 *
 * Kept out of lib/reportData.js on purpose: that file is shared
 * byte-for-byte with the Winnipeg app (its reportShared.test.js).
 *
 * Pure: no DOM, no network.
 */

import { zoningBylawText } from './amendment.js';
import { clean } from './reportData.js';

const M_PER_DEG_LAT = 111320;

/** Rings of a Polygon / MultiPolygon as arrays of [x, y] metres from `at`. */
function ringsInMetres(geom, at) {
  const kx = M_PER_DEG_LAT * Math.cos((at.lat * Math.PI) / 180);
  const polys = geom?.type === 'Polygon' ? [geom.coordinates]
    : geom?.type === 'MultiPolygon' ? geom.coordinates : [];
  return polys.map((poly) => poly.map((ring) => ring.map(([lon, lat]) => [
    (lon - at.lon) * kx, (lat - at.lat) * M_PER_DEG_LAT,
  ])));
}

/** Is the origin inside the ring? (even-odd ray cast) */
function originInRing(ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > 0) !== (yj > 0) && (xj - xi) * (0 - yi) / (yj - yi) + xi > 0) inside = !inside;
  }
  return inside;
}

/** Distance from the origin to segment a-b. */
function originToSegment([ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/**
 * Metres from `at` to the nearest point of a polygon geometry; 0 when `at`
 * is inside it (holes respected). Infinity for anything that is not a
 * polygon. A local flat projection, good to well under a metre at 1 km.
 */
export function distanceToPolygonM(geom, at) {
  if (!at || !Number.isFinite(at.lat) || !Number.isFinite(at.lon)) return Infinity;
  let best = Infinity;
  for (const poly of ringsInMetres(geom, at)) {
    if (!poly.length) continue;
    const inOuter = originInRing(poly[0]);
    const inHole = poly.slice(1).some(originInRing);
    if (inOuter && !inHole) return 0;
    for (const ring of poly) {
      for (let i = 1; i < ring.length; i += 1) {
        best = Math.min(best, originToSegment(ring[i - 1], ring[i]));
      }
    }
  }
  return best;
}

/** A square around `at` reaching `radiusM` each way, as a GeoJSON feature —
 *  what the zoning envelope query is run with. */
export function searchBox(at, radiusM) {
  const dLat = radiusM / M_PER_DEG_LAT;
  const dLon = radiusM / (M_PER_DEG_LAT * Math.cos((at.lat * Math.PI) / 180));
  const [w, e, s, n] = [at.lon - dLon, at.lon + dLon, at.lat - dLat, at.lat + dLat];
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
  };
}

/**
 * The amended zoning polygons within `radiusM` of `at`, nearest first.
 * Several polygons carrying the same change (same zone, amending by-law and
 * description, same municipality) collapse to the nearest one.
 *
 * @param {Array} features  zoning polygons (ZONE, ZONE_NAME, ZBL, ZBL_A,
 *   AMENDMENT_DESCRIPTION, MUNI_NAME)
 * @returns {Array<{zone: string, zoneName: string, change: string,
 *   municipality: string, m: number}>}
 */
export function zoningChangesNear(features, at, radiusM = 1000, limit = 10) {
  const byKey = new Map();
  for (const f of features || []) {
    const p = f?.properties || {};
    const change = zoningBylawText(p).amendment;
    if (!change) continue;
    const m = distanceToPolygonM(f.geometry, at);
    if (!(m <= radiusM)) continue;
    const row = {
      zone: clean(p.ZONE) || '',
      zoneName: clean(p.ZONE_NAME) || '',
      change,
      municipality: clean(p.MUNI_NAME) || '',
      m,
    };
    const key = [row.zone, change, row.municipality].join('|');
    const prev = byKey.get(key);
    if (!prev || m < prev.m) byKey.set(key, row);
  }
  return [...byKey.values()].sort((a, b) => a.m - b.m).slice(0, limit);
}
