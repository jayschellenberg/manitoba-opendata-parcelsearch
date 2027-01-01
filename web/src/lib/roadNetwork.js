// Manitoba Highways overlay: one shape for two provincial vintages.
//
// The 2024 road network dropped winter roads (all 50 segments) and renamed the
// signed-number field, so the overlay draws 2024 highways plus the 2023 winter
// roads. Everything downstream (map labels, popup, AADT lookup) reads the
// normalized fields below and never the province's own column names, so the
// next republish is a change here only.

/**
 * 2023 winter roads still worth drawing. Bloodvein to Berens River is left out
 * because the 2024 network carries it as an access road.
 */
export const WINTER_ROADS_WHERE =
  "RteType='-WR' AND RouteId<>'MB-Bloodvein to Berens River-WR'";

/**
 * Signed road number as a string, '' when there is none. The 2024 layer leaves
 * Road_Number_Signed blank on a few PTH/PR segments (PR 200, PR 280, PTH 6);
 * for those the number leads the route name ("200_H", "6_HB_10").
 */
export function roadNumber(p) {
  const signed = String(p?.Road_Number_Signed ?? '').trim();
  if (signed) return signed;
  if (p?.RteType !== '-PTH' && p?.RteType !== '-PR') return '';
  return /^0*(\d+[A-Z]?)(?=_|$)/.exec(String(p.RteName ?? '').trim())?.[1] ?? '';
}

/** Merge both vintages. Winter roads go first so highways draw on top. */
export function mergeRoadNetworks(highways, winterRoads) {
  const shape = (fc, year) => (fc?.features || []).map((f) => ({
    ...f,
    properties: {
      RteType: f.properties?.RteType ?? '',
      RoadNumber: roadNumber(f.properties),
      SourceYear: year,
    },
  }));
  return {
    type: 'FeatureCollection',
    features: [...shape(winterRoads, 2023), ...shape(highways, 2024)],
  };
}
