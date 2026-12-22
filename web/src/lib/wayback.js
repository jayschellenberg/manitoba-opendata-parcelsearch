/*
 * Esri Wayback historical World Imagery — the pure, node-testable bits
 * (release list + tile-URL builder). map.js imports these; keeping them
 * out of map.js means the test suite can exercise them without pulling
 * in maplibre-gl.
 *
 * Wayback is the archive of the same World Imagery basemap the app
 * already uses (server.arcgisonline.com). Each "release" is a permanent,
 * dated snapshot identified by an immutable release number. Releases are
 * cumulative, so we list one per calendar year: that year's last release,
 * which includes every Manitoba update made earlier in the year. (For the
 * current year it is the newest release so far.) Newest first.
 *
 * A release date is NOT a photo date: a 2026 release often still shows a
 * 2023 photo. `meta` names the release's Esri metadata service, which
 * gives the date the photo at a point was taken (waybackPhotoDateUrl).
 *
 * Refreshed by scripts/refresh-wayback.mjs on the semiannual job.
 */

export const WAYBACK_VERSIONS = [
  { date: '2026-12-17', release: 12718, meta: '2026_r12' },
  { date: '2025-12-18', release: 13192, meta: '2025_r12' },
  { date: '2024-12-12', release: 16453, meta: '2024_r13' },
  { date: '2023-12-07', release: 56102, meta: '2023_r11' },
  { date: '2022-12-14', release: 45134, meta: '2022_r15' },
  { date: '2021-12-21', release: 26120, meta: '2021_r17' },
  { date: '2020-12-16', release: 29260, meta: '2020_r16' },
  { date: '2019-12-12', release: 4756, meta: '2019_r16' },
  { date: '2018-12-14', release: 23448, meta: '2018_r17' },
  { date: '2017-11-16', release: 25521, meta: '2017_r19' },
  { date: '2016-12-20', release: 18966, meta: '2016_r22' },
  { date: '2015-12-16', release: 28163, meta: '2015_r23' },
  { date: '2014-12-30', release: 5844, meta: '2014_r21' },
];

/**
 * Wayback raster tile URL for a release number. The service's WMTS
 * template uses {level}/{row}/{col}; MapLibre's {z}/{y}/{x} maps 1:1
 * (same Web-Mercator default028mm scheme as the live Esri imagery, so no
 * reprojection). Tiles are CORS-enabled, so they survive the canvas
 * exports (Generate Map / snapshots).
 */
export function waybackTileUrl(release) {
  return `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${release}/{z}/{y}/{x}`;
}

/**
 * Query URL for the date the imagery at a point was taken, or null when
 * the map is zoomed out past the metadata (tile zoom < 10). Esri keeps one
 * metadata layer per tile zoom (layer = 23 - zoom) because each zoom can
 * show a different photo. `mapZoom` is MapLibre's zoom; the 256 px source
 * draws tiles one level deeper, capped at the source maxzoom of 19.
 */
export function waybackPhotoDateUrl(meta, lng, lat, mapZoom) {
  const tileZoom = Math.min(19, Math.round(mapZoom + 1));
  if (tileZoom < 10) return null;
  const params = new URLSearchParams({
    f: 'json',
    geometry: `${lng.toFixed(6)},${lat.toFixed(6)}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    outFields: 'SRC_DATE',
    returnGeometry: 'false',
  });
  return `https://metadata.maptiles.arcgis.com/arcgis/rest/services/World_Imagery_Metadata_${meta}/MapServer/${23 - tileZoom}/query?${params}`;
}

/** Newest photo date in a metadata response as "Apr 15, 2025", or null
 *  when Esri gives none (e.g. the coarse zoomed-out satellite mosaic). */
export function parseWaybackPhotoDate(json) {
  const dates = (json?.features || [])
    .map((f) => String(f?.attributes?.SRC_DATE ?? ''))
    .filter((d) => /^\d{4}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(d))
    .sort();
  const d = dates.at(-1);
  if (!d) return null;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[Number(d.slice(4, 6)) - 1]} ${Number(d.slice(6))}, ${d.slice(0, 4)}`;
}
