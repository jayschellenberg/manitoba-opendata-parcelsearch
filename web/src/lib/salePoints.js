/*
 * Sale dots: the sales on the map as points, for zooms where a parcel
 * polygon is too small to see.
 *
 * Ported from the Winnipeg app (its paintSalesByCategory) on 2026-12-02. A
 * whole-province or multi-municipality sales search opens at a zoom where a
 * town lot is under a pixel wide, so the category colours added on
 * 2026-12-01 were invisible until you zoomed in. The same sales are drawn
 * as circles that do not shrink with the lot, and the circles fade out as
 * the polygons become large enough to read (map.js, 'sales-points-circle').
 *
 * Only features stamped with a sale category colour (`_catColor`) get a
 * dot, so a Property Search result draws none. A feature whose geometry is
 * already a point (an unmapped roll or a withheld boundary, drawn as a pin)
 * is skipped. Sales of one parcel, and same-footprint condo units, share
 * one dot.
 *
 * Pure: takes the centroid function so it runs without the map.
 */

/**
 * @param {object[]} features the result features pushed to the map
 * @param {(geometry: object) => (number[]|null)} midpoint polygon → [lng, lat]
 * @returns {{type: 'FeatureCollection', features: object[]}}
 */
export function salePointFeatures(features, midpoint) {
  const seen = new Set();
  const out = [];
  for (const f of features || []) {
    const colour = f?.properties?._catColor;
    const type = f?.geometry?.type;
    if (!colour || (type !== 'Polygon' && type !== 'MultiPolygon')) continue;
    const c = midpoint(f.geometry);
    if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
    // About 1 m: one dot per footprint, whatever the float drift between copies.
    const key = `${c[0].toFixed(5)},${c[1].toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [c[0], c[1]] },
      // Only what the circle paints with: the popup comes off the polygon.
      properties: { _catColor: colour },
    });
  }
  return { type: 'FeatureCollection', features: out };
}
