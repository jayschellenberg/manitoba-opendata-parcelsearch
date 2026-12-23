/*
 * Length and area on the WGS84 ellipsoid: shapes drawn with the Measure tool,
 * and every parcel acreage the app reads off a polygon (featureAcres).
 *
 * Turf works on a sphere of mean radius. At Manitoba's latitudes that reads
 * east-west distances about 0.3% short and areas about 0.34% small: roll
 * 61400 in Springfield measured 94.72 acres corner to corner against 95.02
 * on the ellipsoid (2026-12-23). Harmless on a hand-placed point, not once
 * points snap to the lot corners. Uses the same metres-per-degree as the
 * Dimensions labels, so the two agree on the same side.
 */

import turfArea from '@turf/area';
import { metresPerDegree } from './parcelDimensions.js';

export const SQM_PER_ACRE = 4046.8564224;

/** Turf's sphere, needed to undo it. */
const SPHERE_M_PER_DEG = (Math.PI / 180) * 6371008.8;

/** Length in metres along positions, each segment at its own mid-latitude. */
export function pathMetres(coords) {
  let sum = 0;
  for (let i = 1; i < coords.length; i++) {
    const [x1, y1] = coords[i - 1];
    const [x2, y2] = coords[i];
    const k = metresPerDegree((y1 + y2) / 2);
    sum += Math.hypot((x2 - x1) * k.lon, (y2 - y1) * k.lat);
  }
  return sum;
}

/** A spherical (turf) area in square metres, corrected to the ellipsoid at
 *  the ring's middle latitude. */
export function ellipsoidArea(sphericalSqM, ring) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of ring) { if (c[1] < lo) lo = c[1]; if (c[1] > hi) hi = c[1]; }
  const mid = (lo + hi) / 2;
  const k = metresPerDegree(mid);
  const sphere = SPHERE_M_PER_DEG ** 2 * Math.cos((mid * Math.PI) / 180);
  return sphericalSqM * ((k.lat * k.lon) / sphere);
}

/** Area in square metres of a Polygon / MultiPolygon feature or geometry,
 *  holes taken off. 0 for anything else, as turf has it. */
export function featureSqM(f) {
  const g = f?.geometry ?? f;
  const polys = g?.type === 'Polygon' ? [g.coordinates]
    : g?.type === 'MultiPolygon' ? g.coordinates : [];
  let sum = 0;
  for (const coordinates of polys) {
    if (!coordinates[0]?.length) continue;
    sum += ellipsoidArea(turfArea({ type: 'Polygon', coordinates }), coordinates[0]);
  }
  return sum;
}

/** The same in acres. Use this, not @turf/area, for any acreage shown. */
export const featureAcres = (f) => featureSqM(f) / SQM_PER_ACRE;
