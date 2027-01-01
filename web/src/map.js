// MapLibre GL JS map setup with a self-hosted Protomaps (OpenStreetMap)
// vector basemap. No API key, no per-tile vendor quota: the whole street
// map is one .pmtiles archive on the mb-ortho R2 bucket, styled in the
// browser by @protomaps/basemaps. (CARTO's raster Voyager tiles, used
// until 2026-09, started watermarking unkeyed requests and are being
// retired.)
//
// Three GeoJSON sources, three matched layer pairs (fill + outline):
//
//   devplan-fill / devplan-line   bottom layer; toggled off by default
//     paint coloured by DES_CATEGORY
//   zoning-fill  / zoning-line    above dev-plan; toggled off by default
//     paint coloured by ZONE_CATEGORY
//   parcel-fill  / parcel-line    primary highlight; always on
//     red fill, dark-red outline
//
// All three layers carry click handlers — clicking a parcel (always on
// top) scrolls the table to the matching row; clicking a zoning or dev-
// plan polygon while its overlay is visible pops up a small description.

import { addMlsAreaLayers, mlsAreaHtml } from './lib/mlsAreas.js';
import { loadMlsAreaLookup, mlsAreaAt } from './lib/mlsAreaLookup.js';
import { addUnitLabelLayers } from './lib/unitLabels.js';
import { addRuralLayers, RURAL_LAYER_IDS, RURAL_CLICK_IDS, wellsPopupHtml, areaPopupHtml } from './lib/ruralLayers.js';
import { addSpaLayers, spaPopupHtml, wpgCentrePortPopupHtml, specialPlanningArea, spaBylawLine } from './lib/specialPlanningAreas.js';
import { addNewPlanLayers, newPlanPopupHtml } from './lib/newPlans.js';
import { addDwellingUnitLayers, dwellingUnitHtml } from './lib/dwellingUnits.js';
import maplibregl from 'maplibre-gl';
import { addLocateControl } from './lib/locateControl.js';
import bbox from '@turf/bbox';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import turfArea from '@turf/area';
import MapboxDraw from '@mapbox/mapbox-gl-draw';
import '@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css';
import { landCoverBreakdown, headlineCover, LAND_COVER_SOURCES } from './lib/landcover.js';
import { isPhone } from './lib/phoneMode.js';
import {
  readLandfacts, yearRecords, croppedYears, observedYears, lastThree, lastObserved,
  wetlandClassNames, COVER_GROUPS,
} from './lib/landfacts.js';
import {
  readMfnb, primaryYear, bestConfidence, totalGain, MFNB_KINDS, MFNB_CONFIDENCE,
  mfnbFillColor, mfnbTopLine, mfnbUnitsBefore,
} from './lib/mfNewbuild.js';
import { FLOOD_GROUPS, floodColorStops, floodZone } from './lib/flood.js';
import { overlayGroupExpanded } from './lib/overlayToggle.js';
import { formatRollSizeField } from './lib/acres.js';
import {
  saleSizeState, saleAcres, saleFrontageFeet, sizeSourceLabel, shapeDerivedNote,
  showMeasuredArea,
} from './lib/saleSize.js';
import {
  addShapeLayers,
  initShapeDraw,
  shapeClickHandled,
  isShapeDrawing,
} from './drawShapes.js';
import { isMeasuring, setMeasuring } from './lib/measuring.js';
import { snapToFeatures, snappingModes, SNAP_VERTEX_PX } from './lib/parcelSnap.js';
import { ellipsoidArea, featureAcres, pathMetres } from './lib/measuredShape.js';
import {
  MUNI_PARCELS_LINE_STYLES,
  MUNI_PARCELS_FILL_STYLES,
  applyMuniParcelsBasemapStyle,
} from './lib/muniParcelsStyle.js';
import { polygonBboxMidpoint } from './lib/polygonCentroid.js';
import { salePointFeatures } from './lib/salePoints.js';
import { createReachableHover } from './lib/reachableHover.js';
import { fitStickyPopup } from './lib/stickyPopupFit.js';
import { createClickPopup, POPUP_RANK } from './lib/clickPopup.js';
import { approxFitMaxZoom, unmappedPlacementText, maoLinkTitle } from './lib/unmappedRolls.js';
import { yieldToOverlay, duLabelFilter, duLabelTextField } from './lib/overlayHighlight.js';
import { rollDisplay, civicAddressOrEmpty } from './lib/parcelLabelFields.js';
import { asOfLabelPoints } from './lib/historicalHighlight.js';
import { dimensionLabelFeatures, dimsSideFilter, DIMS_MIN_ZOOM } from './lib/parcelDimensions.js';
import { zoningBylawText, devPlanBylawText } from './lib/amendment.js';
import {
  WAYBACK_VERSIONS, waybackTileUrl, waybackPhotoDateUrl, parseWaybackPhotoDate,
} from './lib/wayback.js';
import {
  currentAadt, currentAadtYear, withAnnualizedChange,
} from './arcgis.js';
import { openSalesHistory, salesHistoryAvailable } from './salesHistoryDialog.js';
import { keptParcels } from './lib/keptParcels.js';

/** The subject parcel's colour: outline, marker, radius ring, popup tag. */
export const SUBJECT_RED = '#d32f2f';
// Kept parcels (sidebar cart) outline; matches .kept-tray in style.css.
export const KEPT_MAGENTA = '#c026d3';
import {
  MASC_PALETTE,
  MASC_RATING_LABEL_MIN_ZOOM,
  MASC_RISK_SOURCE_OPTIONS,
  masccolor,
  mascDisplayRating,
  mascShownForAcres,
  mascTextColor,
} from './masc.js';
import { SOIL_SURVEY_MAP_SOURCE_OPTIONS } from './soilSurvey.js';
import { safeExternalUrl } from './lib/safeUrl.js';
import { priorOutlineHtml, saleHistoryHtml } from './lib/parcelHistory.js';

// Report Writer's parcel-edit route. The N1 ID is appended verbatim, so only
// all-digit ids are ever put through it (see the N1 block in parcelHtml).
const N1_EDIT_URL_BASE = 'https://reportwriter.lightboxre.com/Parcel/Edit/General/';
import { createMuniPicker, muniBackdropInert, hoverDefersToContent } from './lib/muniPicker.js';
import { PlaceSearchControl, muniLabel } from './lib/placeSearch.js';
import {
  INLINE_SLOT,
  badgeRadius,
  calloutOffset,
  inlineBadgeFits,
  solveCalloutSlots,
} from './lib/calloutPlacement.js';
import { rollLabelSize, rollLabelSizeExpression } from './lib/rollLabelSize.js';
import { Protocol as PMTilesProtocol } from 'pmtiles';
import { layers as protomapsLayers, namedFlavor } from '@protomaps/basemaps';

// mapbox-gl-draw was written against the Mapbox GL `mapboxgl-*` DOM
// class names; MapLibre uses `maplibregl-*`. Patch the lookup table
// before construction so the control mounts cleanly into MapLibre's
// control container (and inherits our `.maplibregl-ctrl-group` styling).
MapboxDraw.constants.classes.CANVAS         = 'maplibregl-canvas';
MapboxDraw.constants.classes.CONTROL_BASE   = 'maplibregl-ctrl';
MapboxDraw.constants.classes.CONTROL_PREFIX = 'maplibregl-ctrl-';
MapboxDraw.constants.classes.CONTROL_GROUP  = 'maplibregl-ctrl-group';
MapboxDraw.constants.classes.ATTRIBUTION    = 'maplibregl-ctrl-attrib';

// Register the pmtiles:// protocol so MapLibre can read the optional aerial
// ortho basemap from a single .pmtiles archive on Cloudflare R2 (see
// ORTHO_PMTILES_URL below). Idempotent, and harmless when no ortho is pinned.
maplibregl.addProtocol('pmtiles', new PMTilesProtocol().tile);

// Initial view focuses on populated south-central Manitoba — from the
// US border up to ~Grahamdale and from RM of Pipestone east to the
// Ontario line. The vast majority of parcels and appraisal work
// happens in this band; the user can scroll/zoom out to reach the
// northern LGDs when needed.
const MB_CENTER = [-98.0, 50.3];
const MB_ZOOM = 7;

// Callout colour — RGB 149,18,30 (#95121e), a deep red. White number on a
// red badge, with the leader line + anchor dot in the same red so the
// whole callout reads as one mark.
const PARCEL_NUM_COLOR = '#95121e';

// Credits for provincial overlays (shown in the map's attribution while the
// layer is on). Most gov.mb.ca data is licensed under the OpenMB Information
// and Data Use Licence, per the province's copyright page.
const OPENMB_LINK = '<a href="https://www.gov.mb.ca/legal/copyright.html" target="_blank" rel="noreferrer">OpenMB licence</a>';
const MHTIS_CREDIT = `Traffic counts: Manitoba Highway Traffic Information System (Manitoba Transportation and Infrastructure / University of Manitoba), ${OPENMB_LINK}`;

/** Build a legend descriptor [{ label, color }] from a flat MapLibre
 *  match-expression palette ([key, color, key, color, ...]). De-dupes
 *  aliases (the source data has typos like "Residental"/"Residential"
 *  pointing at the same swatch — only show one entry per swatch). */
export function paletteLegendEntries(palette) {
  const seenColors = new Set();
  const entries = [];
  for (let i = 0; i < palette.length; i += 2) {
    const label = palette[i];
    const color = palette[i + 1];
    if (seenColors.has(color)) continue;
    seenColors.add(color);
    entries.push({ label, color });
  }
  return entries;
}

/** Stable HSL colour from a string. Same input always produces the same
 *  colour, so a zoning code (e.g. "C2") looks identical across sessions
 *  and across the paint expression / legend swatch. The hue spread is
 *  golden-ratio-derived so adjacent codes never collide. */
export function colorForZoneCode(code) {
  if (!code) return '#cccccc';
  let hash = 0;
  const s = String(code);
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
  // Golden-ratio hue spacing keeps distinct codes well-separated.
  const hue = ((hash >>> 0) * 0.61803398875) % 1;
  return hslToHex(hue, 0.55, 0.72);
}
function hslToHex(h, s, l) {
  const f = (n) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** Build the [match-key, color, ...] pair list MapLibre needs for a
 *  per-feature zoning paint, given the zoning-overlay FC currently on
 *  screen. Returns { matchPairs, legend } where each legend entry
 *  includes both the ZONE code and the ZONE_NAME label found alongside
 *  it in the source data, sorted by code for predictable rendering. If
 *  the same ZONE has multiple distinct ZONE_NAME values across polygons
 *  (rare but it happens — historical bylaw wording drift), the most
 *  common one wins. */
export function buildZoneCodePaint(zoningFc) {
  // codeToNames: code → Map<name, count> — pick the most-frequent name.
  const codeToNames = new Map();
  for (const f of zoningFc?.features || []) {
    const code = (f.properties?.ZONE || '').trim();
    if (!code) continue;
    const name = (f.properties?.ZONE_NAME || '').trim();
    if (!codeToNames.has(code)) codeToNames.set(code, new Map());
    if (name) {
      const counts = codeToNames.get(code);
      counts.set(name, (counts.get(name) || 0) + 1);
    } else {
      codeToNames.get(code); // ensure the code is registered even without a name
    }
  }
  const sorted = [...codeToNames.keys()].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );
  const matchPairs = [];
  const legend = [];
  for (const code of sorted) {
    const color = colorForZoneCode(code);
    const names = codeToNames.get(code);
    let bestName = '';
    let bestCount = 0;
    for (const [name, count] of names) {
      if (count > bestCount) { bestName = name; bestCount = count; }
    }
    matchPairs.push(code, color);
    legend.push({
      code,
      name: bestName,
      label: bestName ? `${code} – ${bestName}` : code,
      color,
    });
  }
  return { matchPairs, legend };
}

// Categorical fill colors keyed off ZONE_CATEGORY. The real Manitoba
// Zoning dataset uses a long-tailed vocabulary (~30 distinct values
// including a few obvious typos like "Residental" and "Settlement Center"
// alongside the official spellings, plus leading-space duplicates). All
// distinct values from a live distinct-values sweep are mapped here so
// nothing falls through to grey unless the source adds a brand-new
// category. Aliases are listed adjacent to the canonical key.
export const ZONING_PALETTE = [
  // Residential family — warm yellows.
  'Residential',          '#fff4a3',
  'Residental',           '#fff4a3', // typo in source data
  'Rural Residential',    '#d9c8a3',
  ' Rural Residential',   '#d9c8a3', // leading-space dup in source data
  'Rural/Agricultural',   '#dec99a',
  // Commercial — pinks/reds.
  'Commercial',           '#f08d8d',
  'Mixed',                '#c8a2c8',
  'Mixed Use',            '#c8a2c8',
  // Industrial — purples.
  'Industrial',           '#b5b0cc',
  // Agricultural — earthy greens/yellows.
  'Agricultural',         '#e0d596',
  'Agriculture',          '#e0d596',
  'Community Pasture',    '#d6e0a8',
  // Parks/Recreation/Open Space — greens.
  'Parks and Recreation', '#9ccc9c',
  'Recreation',           '#9ccc9c',
  'Recreational',         '#9ccc9c',
  'Open Space',           '#c8e0c8',
  'Public Reserve',       '#b8d8b8',
  'Reserve',              '#b8d8b8',
  'Provincial Park',      '#7bb37b',
  'Provincial Forest',    '#6fa86f',
  'National Park',        '#5e9d5e',
  'Wildlife Refuge',      '#8fbf8f',
  'WMA',                  '#8fbf8f',
  'Crown Land',           '#a8c8a8',
  // Institutional/Education — blues.
  'Institutional',        '#a3c4e8',
  'Education',            '#a3c4e8',
  // Settlement / Other — oranges/greys.
  'Settlement Centre',    '#ffab80',
  'Settlement Center',    '#ffab80',
  ' Settlement Centre',   '#ffab80',
  'Airport',              '#d0c0a8',
  'Development',          '#e8c8a0',
  'Dyke',                 '#c2bda3',
  'First Nations',        '#e0c8d4',
  'Other',                '#d3d3d3',
];

// Same idea for DES_CATEGORY. The dev-plan dataset's category vocabulary
// is shorter (~25 distinct values) but includes some unique-to-dev-plan
// labels like "Floodway" and "Overlay - Policy 3.6". Muted vs. zoning so
// when both overlays are toggled simultaneously the user can still tell
// them apart.
const DEVPLAN_PALETTE = [
  'Residential',                            '#ffe5b3',
  'Rural Residential',                      '#cdb89a',
  'Rural/Agricultural',                     '#c8c08a',
  'Commercial',                             '#e2a0a0',
  'Mixed Use',                              '#b69abe',
  'Urban',                                  '#dca490',
  'Industrial',                             '#a8a4c0',
  'Institutional',                          '#9bb3d2',
  'Parks, Recreation, and Open Space',      '#a3c8a3',
  'Provincial Park',                        '#7bb37b',
  'Provincial Forest',                      '#6fa86f',
  'Wildlife Management Area/Provincial Forest', '#8fbf8f',
  'WIldlife Management Area',               '#8fbf8f', // typo in source
  'Reserve Land',                           '#b8d8b8',
  'Reserve Lands',                          '#b8d8b8',
  'Community Pasture',                      '#d6e0a8',
  'First Nations',                          '#e0c8d4',
  'First Nations Land',                     '#e0c8d4',
  'Floodway',                               '#9fc8d6',
  'City of Winnipeg',                       '#cccccc',
  'Settlement Centre',                      '#ffba91',
  'Overlay',                                '#e8d8a0',
  'Overlay - Policy 3.6',                   '#e8d8a0',
  'Other',                                  '#d3d3d3',
];

// Streets basemap: the North America cut (Canada + US + 25 km) of the
// Protomaps daily OSM build (https://docs.protomaps.com/basemaps/downloads),
// extracted with `pmtiles extract --region` (rebuild-basemap.ps1 -Region
// NorthAmerica; ~35 GB, only the tiles in view are ever read) and uploaded to the mb-ortho R2 bucket next to
// the MLI ortho and the Assessment Parcels archive. Override for local
// work (e.g. the Protomaps demo planet archive) with
// VITE_BASEMAP_PMTILES_URL in web/.env.local.
const BASEMAP_PMTILES_URL =
  import.meta.env?.VITE_BASEMAP_PMTILES_URL
  || 'https://maps.jksmaps.com/basemap-north-america.pmtiles';

// Land Cover "Detailed" raster: the 2020 land-cover pyramid packed into one
// PMTiles archive on the same R2 bucket (r/pack_landcover_pmtiles.R). It used
// to be ~27k WebP files in mb-parcel-data, fetched per tile through the
// /gh-data proxy under that repo's pinned commit, so every monthly repin
// re-fetched every tile from GitHub. Exported for the availability probe.
export const LANDCOVER_TILES_URL =
  import.meta.env?.VITE_LANDCOVER_TILES_URL
  || 'https://maps.jksmaps.com/mb-landcover.pmtiles';

// The basemap's own layer stack, generated by @protomaps/basemaps for the
// "light" flavor: roads keep a real casing + colour hierarchy (the reason
// Voyager was chosen over Positron) on a pale ground the overlays read
// against. Two adjustments:
//   - ids are prefixed `pm-` so none can collide with an app layer
//     (Protomaps ships plain ids like `water` and `buildings`);
//   - "Noto Sans Medium" becomes "Open Sans Semibold", because the glyph
//     server the app already uses (demotiles.maplibre.org) has no Medium
//     stack and a missing stack silently drops every label that uses it.
//     text-font can be an expression, hence the JSON round-trip.
// Every layer starts visible; the basemap menu and setBasemapSatellite
// flip the whole set via STREETS_LAYER_IDS.
const STREETS_LAYERS = protomapsLayers('protomaps', namedFlavor('light'), { lang: 'en' })
  .map((layer) => {
    const remapped = JSON.parse(
      JSON.stringify(layer).replaceAll('"Noto Sans Medium"', '"Open Sans Semibold"'),
    );
    return {
      ...remapped,
      id: `pm-${layer.id}`,
      layout: { ...(remapped.layout || {}), visibility: 'visible' },
    };
  });
export const STREETS_LAYER_IDS = STREETS_LAYERS.map((l) => l.id);

// Two basemap sources stacked under one style — only one is visible at a
// time. Lets the user flip between the default light street map and an
// Esri-hosted aerial without re-creating the map. Esri World Imagery is
// free for non-commercial / appraisal-research use and requires no key.
const BASEMAP_STYLE = {
  version: 8,
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  // Road shields, one-way arrows and POI icons for the Protomaps streets
  // layers. Copied from protomaps/basemaps-assets (sprites/v4/light) into
  // web/public/basemap-sprites/ so the deploy is self-contained. MapLibre
  // wants an absolute sprite URL.
  sprite: `${window.location.origin}/basemap-sprites/light`,
  sources: {
    protomaps: {
      type: 'vector',
      url: `pmtiles://${BASEMAP_PMTILES_URL}`,
      attribution:
        '<a href="https://protomaps.com">Protomaps</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
    'esri-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      // Deepest tile level fetched; past it MapLibre stretches z19 tiles.
      // Esri serves z20 outside the big cities as grey "Map data not yet
      // available" placeholders, and with 256 px tiles on MapLibre's 512 px
      // grid a camera at z19 already asks for z20 — the Aerial Pack's small
      // town lots came out grey or blank (Stonewall, 2026-11-25).
      maxzoom: 19,
      attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    },
    // Esri Wayback historical imagery. Same imagery archive as
    // esri-imagery, but a specific dated snapshot. Tiles are swapped in
    // place (RasterTileSource.setTiles) when the user picks a year, so
    // the source stays put. Starts on the newest listed release.
    'wayback': {
      type: 'raster',
      tiles: [waybackTileUrl(WAYBACK_VERSIONS[0].release)],
      tileSize: 256,
      // Same archive as esri-imagery, same limit: past z19 stretch, rather
      // than fetch Esri's grey placeholder tiles.
      maxzoom: 19,
      attribution: 'Historical imagery &copy; Esri, Maxar, Earthstar Geographics (Esri Wayback)',
    },
    // Transparent reference overlay (place names, road names,
    // boundaries) designed by Esri to layer on top of aerial imagery.
    // Visible only when a labelled raster basemap is active; the basemap
    // menu flips it in lockstep. Keeps the Streets
    // basemap clean (the Protomaps streets layers carry their own labels).
    'esri-reference': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      attribution: 'Reference &copy; Esri',
    },
    'esri-transportation': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      attribution: 'Transportation &copy; Esri',
    },
    'nrcan-elevation': {
      type: 'raster',
      tiles: [
        '/proxy/nrcan-elevation?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=false&f=image',
      ],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 19,
      attribution:
        'Elevation basemap &copy; Natural Resources Canada, Open Government Licence - Canada',
    },
    'nrcan-transportation-geometry': {
      type: 'raster',
      tiles: [
        'https://maps-cartes.services.geo.ca/server2_serveur2/rest/services/BaseMaps/CBMT_CBCT_GEOM_3857/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 15,
      attribution:
        'Canada Base Map &copy; Natural Resources Canada, <a href="https://open.canada.ca/en/open-government-licence-canada">Open Government Licence - Canada</a>',
    },
    'nrcan-transportation-labels': {
      type: 'raster',
      tiles: [
        'https://maps-cartes.services.geo.ca/server2_serveur2/rest/services/BaseMaps/CBMT_TXT_3857/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 15,
    },
    // The 2020 Manitoba land-cover raster as lossless WebP tiles, from
    // r/build_landcover_tiles.R packed by r/pack_landcover_pmtiles.R.
    // Drives the Land Cover overlay's "Detailed" mode — pixel-level mosaic
    // vs the per-parcel "Dominant" fill from the JSON shards. The archive
    // holds z6-z12 (its header says so); MapLibre overzooms beyond by
    // upscaling the z12 tile, which is fine for the 30 m source raster
    // (z12 is already ~38 m/pixel). main.js probes the archive on init and
    // keeps the Detailed branch off when it isn't reachable.
    'landcover-raster': {
      type: 'raster',
      url: `pmtiles://${LANDCOVER_TILES_URL}`,
      tileSize: 256,
      attribution: 'Land cover &copy; Province of Manitoba (LCR_RCT_2020)',
    },
  },
  layers: [
    // Protomaps streets layers are the default basemap. Satellite (Esri
    // imagery + transportation/reference label overlays) starts
    // hidden; the basemap toggle in the top-right swaps them.
    // Explicit `visibility: 'visible' / 'none'` on every layer so
    // getLayoutProperty returns a real string on first click —
    // skipping the explicit default tripped a two-click toggle
    // bug because the initial undefined read inverted the swap.
    ...STREETS_LAYERS,
    // Both imagery layers stay on to the map's max zoom (22). At maxzoom 20
    // they switched off, so Satellite and Wayback went blank when zoomed
    // right in (2026-11-25); their sources stretch z19 tiles beyond z19.
    { id: 'esri-imagery',        type: 'raster', source: 'esri-imagery',        minzoom: 0, maxzoom: 22, layout: { visibility: 'none' } },
    // Wayback historical imagery — sits directly above esri-imagery and
    // below the reference/transportation overlays so place names + roads
    // still draw on top of the dated aerial.
    { id: 'wayback-imagery',     type: 'raster', source: 'wayback',            minzoom: 0, maxzoom: 22, layout: { visibility: 'none' } },
    { id: 'nrcan-transportation-geometry', type: 'raster', source: 'nrcan-transportation-geometry', minzoom: 0, maxzoom: 24, layout: { visibility: 'none' } },
    { id: 'nrcan-elevation',     type: 'raster', source: 'nrcan-elevation',     minzoom: 0, maxzoom: 19, layout: { visibility: 'none' } },
    { id: 'esri-transportation', type: 'raster', source: 'esri-transportation', minzoom: 0, maxzoom: 20, layout: { visibility: 'none' } },
    { id: 'esri-reference',      type: 'raster', source: 'esri-reference',      minzoom: 0, maxzoom: 20, layout: { visibility: 'none' } },
    { id: 'nrcan-transportation-labels', type: 'raster', source: 'nrcan-transportation-labels', minzoom: 0, maxzoom: 24, layout: { visibility: 'none' } },
    // Land-cover raster sits above the basemap tiles but below every
    // data overlay (zoning, MASC, parcels, etc.) added by initMap, so
    // those overlays still paint cleanly on top. Default opacity 0.65 —
    // tunable via setLandCoverRasterOpacity. Hidden until the Land
    // Cover overlay enters "Detailed" mode.
    { id: 'landcover-raster',    type: 'raster', source: 'landcover-raster',    minzoom: 0, maxzoom: 20, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.65 } },
  ],
};

// Optional MLI historical aerial basemap. r/build_mli_ortho.ps1 produces the
// full southern-Manitoba archive locally; set VITE_MLI_ORTHO_PMTILES_URL after
// that archive is hosted. Until then, the built app omits only this menu row.
// The committed year polygons remain available for provenance and future UI.
export const MLI_ORTHO_YEAR_RANGE = '2007-2013';
/**
 * The province-wide Assessment Parcels vector-tile archive
 * (scripts/build-parcel-tiles.js). Defaults to the static asset served
 * beside the app; VITE_PARCEL_TILES_URL moves it to an absolute origin —
 * a Cloudflare R2 bucket, the way the MLI ortho archive above already
 * works — without a code change. Any host must support HTTP Range
 * requests and CORS, and an absolute origin must also be added to
 * `connect-src` in vercel.json's CSP.
 */
// Shared with the Sales Charts maps (lib/parcelTilesUrl.js).
import { PARCEL_TILES_URL } from './lib/parcelTilesUrl.js';

/**
 * The province-wide Manitoba Soil Survey vector-tile archive
 * (rebuild-soil-tiles.ps1). Same arrangement as the parcel archive above.
 *
 * DISPLAY ONLY. The overlay paints from these tiles; nothing measured comes
 * from them. Parcel soil composition is joined against the full-resolution
 * parcel-scoped fetch or read from the pre-baked soilfacts shards, and these
 * tiles are simplified twice over (at export, then per zoom by tippecanoe).
 * A composition percentage must never be derived from a rendered tile
 * feature — see the split in web/src/arcgis.js.
 */
export const SOIL_TILES_URL =
  import.meta.env?.VITE_SOIL_TILES_URL
  || 'https://maps.jksmaps.com/soil.pmtiles';

/**
 * The province-wide Section/township grid archive
 * (rebuild-section-grid-tiles.ps1), drawn when the grid is toggled with no
 * municipality in scope. Display only, like the soil tiles: layers
 * `sections` (polygons) and `section-labels` (centroid points, z11+).
 * With a municipality selected the grid still comes from the live
 * MB_LegalDesc fetch through the `survey-grid` GeoJSON source.
 */
export const SECTION_GRID_TILES_URL =
  import.meta.env?.VITE_SECTION_GRID_TILES_URL
  || 'https://maps.jksmaps.com/section-grid.pmtiles';

/**
 * The archive holds every municipality, so each parcel layer carries a
 * filter narrowing it to the municipalities in scope. This is the
 * nothing-selected form: a filter that matches no feature, which is also
 * the correct boot state — the overlay is hidden until a muni is picked.
 *
 * Under the old GeoJSON source the scoping was done by only ever fetching
 * the selected muni's parcels; the fabric now arrives pre-loaded, so
 * scoping moves from the fetch to the filter. That is what makes changing
 * municipality instant instead of a multi-megabyte round trip.
 */
const MUNI_SCOPE_FILTER_NONE = ['in', ['get', 'Muni_Name_With_Typ'], ['literal', []]];

/**
 * Is the parcel-tile archive actually there?
 *
 * Without this check a missing or misconfigured archive fails silently:
 * MapLibre cannot fetch the tiles, the layer renders nothing, and the
 * toggle still reads as on — indistinguishable from a municipality that
 * genuinely has no parcels. That is the worst failure mode for an
 * appraisal tool, because "no parcels here" is a plausible answer.
 *
 * Reads the first 16 bytes and checks the PMTiles magic. A range request
 * is the cheapest possible probe, and it exercises the exact capability
 * the format depends on — a host that serves the file but ignores Range
 * would pass a HEAD check and then fail on every tile.
 *
 * Memoised on the promise, so concurrent toggles share one probe. A
 * failure is NOT cached: a transient network blip should not disable the
 * layer for the rest of the session.
 */
let parcelTilesProbe = null;
export function probeParcelTiles() {
  if (parcelTilesProbe) return parcelTilesProbe;
  parcelTilesProbe = (async () => {
    try {
      const res = await fetch(PARCEL_TILES_URL, { headers: { Range: 'bytes=0-15' } });
      if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
      const buf = await res.arrayBuffer();
      // PMTiles v3 archives begin with the ASCII magic "PMTiles".
      const magic = String.fromCharCode(...new Uint8Array(buf).slice(0, 7));
      if (magic !== 'PMTiles') {
        return { ok: false, reason: 'not a PMTiles archive (wrong file, or the host returned an error page)' };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err?.message || 'network error' };
    }
  })().then((r) => {
    if (!r.ok) parcelTilesProbe = null;   // let the next toggle retry
    return r;
  });
  return parcelTilesProbe;
}

/** Where the archive is expected, for error messages. */
export function parcelTilesUrl() { return PARCEL_TILES_URL; }

/**
 * Same probe for the soil archive. Mirrors probeParcelTiles deliberately:
 * this repo's pattern for a tiled layer is probe-and-fail-loudly, not fall
 * back to a GeoJSON path kept alive for the purpose. A blank overlay with no
 * explanation is the outcome worth spending a range request to avoid.
 */
let soilTilesProbe = null;
export function probeSoilTiles() {
  if (soilTilesProbe) return soilTilesProbe;
  soilTilesProbe = (async () => {
    try {
      const res = await fetch(SOIL_TILES_URL, { headers: { Range: 'bytes=0-15' } });
      if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
      const buf = await res.arrayBuffer();
      const magic = String.fromCharCode(...new Uint8Array(buf).slice(0, 7));
      if (magic !== 'PMTiles') {
        return { ok: false, reason: 'not a PMTiles archive (wrong file, or the host returned an error page)' };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err?.message || 'network error' };
    }
  })().then((r) => {
    if (!r.ok) soilTilesProbe = null;   // let the next toggle retry
    return r;
  });
  return soilTilesProbe;
}

/** Where the soil archive is expected, for error messages. */
export function soilTilesUrl() { return SOIL_TILES_URL; }

/**
 * Narrow every Assessment Parcels layer to `muniNames`. Pass an empty
 * list to show nothing. Accepts a list rather than a single name because
 * both import workflows (sales CSV, property list) resolve a multi-muni
 * scope — see scopedOverlayMunis in main.js.
 */
export function setMuniParcelsScope(map, muniNames) {
  const names = (muniNames || []).filter((n) => typeof n === 'string' && n);
  const scope = ['in', ['get', 'Muni_Name_With_Typ'], ['literal', names]];
  for (const id of ['muni-parcels-fill', 'muni-parcels-line', 'muni-parcels-label']) {
    if (map.getLayer(id)) map.setFilter(id, scope);
  }
  // The civic-label layer ANDs the scope with its own non-empty test.
  if (map.getLayer('muni-parcels-civic-label')) {
    map.setFilter('muni-parcels-civic-label',
      ['all', scope, ['!=', ['get', '_civicAddress'], '']]);
  }
}

const MLI_ORTHO_PMTILES_URL = import.meta.env?.VITE_MLI_ORTHO_PMTILES_URL || '';
const MLI_ORTHO_ATTRIBUTION =
  '&copy; 2001 Her Majesty the Queen in Right of Manitoba, as represented by the Minister of Conservation. All rights reserved. MLI imagery acquired 2007-2013.';
if (MLI_ORTHO_PMTILES_URL) {
  BASEMAP_STYLE.sources['ortho-mb'] = {
    type: 'raster',
    url: `pmtiles://${MLI_ORTHO_PMTILES_URL}`,
    tileSize: 256,
    attribution: MLI_ORTHO_ATTRIBUTION,
  };
  // Insert the ortho layer directly ABOVE the Esri imagery (which shows through
  // beyond the ortho's extent / when overzoomed) and BELOW the transparent Esri
  // label overlays, so place + road names stay legible over the ortho.
  const insertAt = BASEMAP_STYLE.layers.findIndex((l) => l.id === 'esri-transportation');
  BASEMAP_STYLE.layers.splice(insertAt < 0 ? BASEMAP_STYLE.layers.length : insertAt, 0, {
    id: 'ortho-mb', type: 'raster', source: 'ortho-mb', minzoom: 0, maxzoom: 22, layout: { visibility: 'none' },
  });
}

// Map hover on/off (the Hover pill left of Locator, Jason 2026-12-03; same
// control as the Winnipeg app). Off stands every hover popup down (parcels,
// municipal parcels, prior outlines, historical, traffic, highways) and the
// sale-group lift, exactly as the measure / draw tools do; clicks still open
// popups. The muni picker's tint is a click affordance and stays.
let hoverOff = false;
export function setMapHoverEnabled(on) { hoverOff = !on; }
export function isMapHoverEnabled() { return !hoverOff; }
const hoverStoodDown = () => hoverOff || isMeasuring() || isShapeDrawing();

/**
 * True when a map TOOL already owns this click, so the layer handlers —
 * every popup, and both click-a-municipality pickers — must stand down.
 *
 * Two owners, the same pair the hover handlers defer to through
 * isMeasuring()/isShapeDrawing():
 *
 *   - the measurement panel, where every click is placing a vertex;
 *   - the shape-draw tools, where every click is placing geometry or
 *     toggling a committed shape's Include/Exclude.
 *
 * MapLibre dispatches a click to EVERY layer handler under the point
 * independently — there is no propagation to stop — so without this gate
 * a vertex click also fires whatever sits beneath it. The visible damage
 * was the Property Search muni picker (armed until a search has run):
 * measuring across a municipality boundary re-scoped the search and then
 * flew the map out to the whole municipality mid-measurement.
 *
 * Register through onLayerClick() rather than calling this directly, so a
 * layer added later cannot forget the gate.
 */
function clickOwnedByTool(map, e) {
  if (isMeasuring()) return true;
  return shapeClickHandled(map, e);
}

/**
 * map.on('click', layer, fn) with the tool gate applied. Every layer
 * click in the app goes through here.
 */
function onLayerClick(map, layerId, handler) {
  map.on('click', layerId, (e) => {
    if (clickOwnedByTool(map, e)) return;
    handler(e);
  });
}

// mapbox-gl-draw style spec for the measurement tool. High-contrast orange
// (#ff4d00) reads cleanly on both the cream CARTO Voyager streets basemap
// and the dark Esri imagery; white halo around each vertex keeps the
// click-targets visible on busy basemaps. Filters intentionally do NOT
// split active/inactive — keeping a single style per geometry kind
// avoids the rendering gap we saw with the default theme on MapLibre 4.
const MEASURE_DRAW_COLOR = '#ff4d00';
const MEASURE_DRAW_STYLES = [
  // Polygon fill (translucent so the underlying basemap reads through).
  {
    id: 'gl-draw-polygon-fill',
    type: 'fill',
    filter: ['all', ['==', '$type', 'Polygon']],
    paint: {
      'fill-color': MEASURE_DRAW_COLOR,
      'fill-outline-color': MEASURE_DRAW_COLOR,
      'fill-opacity': 0.18,
    },
  },
  // Polygon outline (the in-progress closing edge).
  {
    id: 'gl-draw-polygon-stroke',
    type: 'line',
    filter: ['all', ['==', '$type', 'Polygon']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': MEASURE_DRAW_COLOR, 'line-width': 2 },
  },
  // Line (the polyline being measured).
  {
    id: 'gl-draw-line',
    type: 'line',
    filter: ['all', ['==', '$type', 'LineString']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': MEASURE_DRAW_COLOR, 'line-width': 2 },
  },
  // Vertex halo — white ring under the orange dot so the vertex stays
  // visible on dark satellite tiles.
  {
    id: 'gl-draw-vertex-halo',
    type: 'circle',
    filter: ['all', ['==', 'meta', 'vertex'], ['==', '$type', 'Point']],
    paint: {
      'circle-radius': 6,
      'circle-color': '#fff',
      'circle-stroke-width': 1,
      'circle-stroke-color': MEASURE_DRAW_COLOR,
    },
  },
  // Vertex dot — solid orange centre.
  {
    id: 'gl-draw-vertex',
    type: 'circle',
    filter: ['all', ['==', 'meta', 'vertex'], ['==', '$type', 'Point']],
    paint: { 'circle-radius': 3.5, 'circle-color': MEASURE_DRAW_COLOR },
  },
  // Midpoint (smaller faded dot at each segment midpoint — lets the user
  // drag-to-insert a new vertex on completed shapes).
  {
    id: 'gl-draw-midpoint',
    type: 'circle',
    filter: ['all', ['==', 'meta', 'midpoint'], ['==', '$type', 'Point']],
    paint: {
      'circle-radius': 3,
      'circle-color': MEASURE_DRAW_COLOR,
      'circle-opacity': 0.55,
    },
  },
];

/**
 * `parcel-fill`'s normal yellow opacity, hoisted so the water overlay can
 * suppress it and put it back byte-for-byte. Starred favourites 0.6, a
 * sale-group hover 0.5, otherwise 0.3.
 */
// The layers a search-result parcel can be hit on. Two, not one: a parcel whose
// boundary was withheld (lib/withheldGeometry.js) renders as a Point on
// 'parcel-pin' and would be invisible to a fill-only hit test — hover, click,
// the sibling-group highlight and the defer-to-parcel checks would all skip
// exactly the comps that most need explaining.
const PARCEL_HIT_LAYERS = ['parcel-fill', 'parcel-pin'];

/** PARCEL_HIT_LAYERS filtered to those actually added to this map. */
const parcelHitLayers = (map) => PARCEL_HIT_LAYERS.filter((id) => map.getLayer(id));

/** Is this queryRenderedFeatures hit a search-result parcel, pin or polygon? */
const isParcelHit = (h) => PARCEL_HIT_LAYERS.includes(h?.layer?.id);

/**
 * The municipality backdrop's own layers, on both tabs — Property Search's
 * `muni-boundaries-*` and the Sales picker's `mb-munis-*`. Neither counts as
 * content for the other: they are two views of the same backdrop, and when
 * both are on the map they would otherwise each read the other as something
 * on top and both stand down.
 */
const MUNI_BACKDROP_LAYERS = new Set([
  'muni-boundaries-fill', 'muni-boundaries-line', 'muni-boundaries-label',
  'mb-munis-fill', 'mb-munis-line', 'mb-munis-hover',
]);

/**
 * True when ANY layer above the municipality backdrop has a feature at this
 * point — a search result, zoning, dev plan, Assessment Parcels, a soil or
 * MASC polygon, a traffic point, anything.
 *
 * The municipality fill is the lowest VECTOR layer on the map (index 6 of
 * ~95; everything beneath it is raster basemap, which produces no click
 * hits at all). That makes it a backdrop in the literal sense, so the rule
 * is simply: it answers a click only when it is the only thing there.
 *
 * Stated that way rather than as a list of layers to defer to, because the
 * list is the part that goes stale. The picker used to gate on "no search
 * has run yet" as a proxy for "nothing is drawn over the boundaries", and
 * the proxy was the bug: Assessment Parcels puts a whole municipality's
 * fabric on screen with no search, so clicking a parcel silently re-scoped
 * the search and the next click flew the map out to the municipality's full
 * extent (measured on Altona: zoom 17.5 to 10.69). Enumerating parcel
 * layers instead would have fixed that case and left zoning, dev plan and
 * every future overlay to be remembered one at a time.
 *
 * Hidden layers never appear here — queryRenderedFeatures only returns what
 * is actually drawn — so toggling an overlay off restores the gesture.
 */
export function contentLayerOwnsPoint(map, point) {
  for (const hit of map.queryRenderedFeatures(point)) {
    if (!MUNI_BACKDROP_LAYERS.has(hit?.layer?.id)) return true;
  }
  return false;
}

/**
 * True when a PARCEL specifically sits under this point — a search result
 * (fill or withheld-boundary pin), the subject parcel, or the Assessment
 * Parcels fabric.
 *
 * Narrower than contentLayerOwnsPoint on purpose. This is the CLI popup's
 * priority rule: a soil polygon should still answer a click that also lands
 * on zoning, but must yield to the parcel drawn over it.
 *
 * Visibility is checked explicitly for the layers that get toggled, which
 * is belt-and-braces over queryRenderedFeatures already skipping hidden
 * layers — the intent is worth stating where the priority is decided.
 */
function parcelLayerOwnsPoint(map, point) {
  if (map.queryRenderedFeatures(point, { layers: parcelHitLayers(map) }).length > 0) return true;
  if (map.getLayer('subject-fill') &&
      map.queryRenderedFeatures(point, { layers: ['subject-fill'] }).length > 0) return true;
  if (map.getLayer('muni-parcels-fill') &&
      map.getLayoutProperty('muni-parcels-fill', 'visibility') === 'visible' &&
      map.queryRenderedFeatures(point, { layers: ['muni-parcels-fill'] }).length > 0) return true;
  return false;
}

/** The result fill: dark red when starred, a sale's category colour when it
 *  has one, else the selection yellow. */
const PARCEL_FILL_COLOR = [
  'case',
  ['boolean', ['feature-state', 'starred'], false],
  '#8b0000',
  ['coalesce', ['get', '_catColor'], '#ffea00'],
];

const PARCEL_FILL_OPACITY = [
  'case',
  ['boolean', ['feature-state', 'starred'], false],
  0.6,
  ['boolean', ['feature-state', 'groupHover'], false],
  0.5,
  0.3,
];

// ---- the result-selection highlight, and what makes it stand down ---------
//
// THREE THINGS WRITE `parcel-fill`'s opacity — the zone-colouring switch
// (0.55, zone fills carry meaning and need more body), the water overlay
// (0, its own colours were muddied by yellow underneath), and the themed
// overlays added later, which need it silenced only on the parcels THEY are
// painting. The first two rewrite the whole property on every render, so an
// overlay that simply called setPaintProperty once had its rule wiped by the
// next table render — which is exactly how this shipped broken the first
// time (Jason, 2026-09-15: pale multi-family bands rendering apricot).
//
// So the two pieces are held apart and re-combined on every write: `base` is
// what the selection itself wants, `owners` is which overlays are painting.
// Nothing sets the paint property directly any more.
let parcelFillBase = PARCEL_FILL_OPACITY;
let activeOverlays = [];

function applySelectionOpacity(map) {
  if (!map) return;
  const kit = [
    ['parcel-fill', 'fill-opacity', parcelFillBase],
    // The dashed black/yellow border, and its black under-stroke. Constant
    // bases: nothing else rewrites these.
    ['parcel-line', 'line-opacity', 0.75],
    ['parcel-line-underlay', 'line-opacity', 0.75],
  ];
  for (const [id, prop, base] of kit) {
    if (!map.getLayer(id)) continue;
    const v = yieldToOverlay(base, activeOverlays);
    // While the Locator pin stands in for the shapes they stay faded out:
    // the new value goes into what setResultPin puts back (it was being
    // painted straight over the fade on the next table render, so the
    // shapes came back under the pin — Jason, 2026-11-20).
    const saved = map._resultPinOn && map._resultPinSaved?.find(([sid, sprop]) => sid === id && sprop === prop);
    if (saved) saved[2] = v;
    else map.setPaintProperty(id, prop, v);
  }
}

/*
 * The disc a unit count is drawn on.
 *
 * WHY AN ICON AND NOT A CIRCLE LAYER. These counts ride the two POLYGON
 * sources the overlays paint, and a circle layer on a polygon draws one circle
 * per vertex — a parcel would wear a necklace, not a badge. A symbol layer
 * puts exactly one anchor on a polygon, and its icon draws under its own text,
 * so the disc and the number stay welded together at every zoom and through
 * every collision decision. (The condo total, which already rides a point
 * source, gets a real circle layer instead — see condoDuLabelLayer.)
 *
 * THREE IMAGES, NOT ONE STRETCHED ONE. `icon-text-fit` would stretch a circle
 * into a pill as soon as the count reached two digits, so there is one disc per
 * digit-width and `icon-image` picks by the length of the number — the same
 * step the result-number badges use for their radius (parcel-num-badge).
 *
 * Slate, not the ramp colour. The fill under the badge already carries the
 * data; a badge that repeated it would be a second scale to read, and over the
 * pale end of either ramp white digits on a pale disc would vanish. One dark
 * disc with a white ring reads on every band of both ramps and on satellite.
 */
const DU_BADGE_COLOR = '#1f2937';
/** The condo total keeps the purple it has always been drawn in: a project's
 *  total and a single parcel's own count have to stay distinguishable at a
 *  glance, and now that both are badges the colour is the only thing left to
 *  tell them apart. */
const CONDO_BADGE_COLOR = '#4a1486';
/** Radius in CSS px at icon-size 1, by digit-width. */
const DU_BADGE_PX = Object.freeze([13, 15.5, 18.5]);
/** Text size the discs above are drawn for; icon-size scales both together. */
const DU_BADGE_TEXT_PX = 16;

/**
 * Register the three discs. Canvas-drawn at 2x and handed over as ImageData,
 * so there is no image file to ship, 404, or wait on before the first badge
 * can draw. Idempotent — MapLibre throws on a duplicate image id, and this is
 * called from a style setup that can run again after a basemap switch.
 */
function addDuBadgeImages(map) {
  const families = [['du-badge', DU_BADGE_COLOR], ['condo-du-badge', CONDO_BADGE_COLOR]];
  for (const [prefix, color] of families) {
    DU_BADGE_PX.forEach((r, i) => {
      const id = `${prefix}-${i + 1}`;
      if (map.hasImage && map.hasImage(id)) return;
      const ratio = 2;
      const size = Math.ceil(r * 2 * ratio) + 4;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const mid = size / 2;
      ctx.beginPath();
      ctx.arc(mid, mid, r * ratio, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      // The white ring is what keeps the disc off the fill it sits on —
      // without it a slate badge on a dark-red 2024-25 parcel is a smudge.
      ctx.lineWidth = 1.6 * ratio;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      map.addImage(id, ctx.getImageData(0, 0, size, size), { pixelRatio: ratio });
    });
  }
}

/** `icon-image`: one disc per digit-width of the number being drawn. Takes the
 *  layer's own text-field expression, so the disc is sized from exactly the
 *  string that will be printed on it. */
function duBadgeImageExpr(textExpr, prefix = 'du-badge') {
  return ['step', ['length', textExpr],
    `${prefix}-1`,
    2, `${prefix}-2`,
    3, `${prefix}-3`];
}

/**
 * Keep the disc and the digits in step. Both scale off the same zoom ramp —
 * the text sizes are DU_BADGE_TEXT_PX × these factors — so the number never
 * grows out of its badge.
 */
const DU_BADGE_SIZE_EXPR = ['interpolate', ['linear'], ['zoom'], 12, 0.62, 15, 0.81, 18, 1];

/**
 * The dwelling-unit count drawn on each parcel a multi-family overlay has
 * highlighted. Two identical layers ride the two sources those overlays paint
 * (search results and the muni-wide fabric), so this builds the spec once
 * rather than restating forty lines twice and letting them drift.
 *
 * ONE LAYER FOR TWO OVERLAYS. The standing inventory and New Multi-Family can
 * be on together and largely paint the same rolls; a label layer each would
 * print the same number twice, on top of itself, since these labels never
 * yield (see below). So the two stamps are coalesced here: `_mfInvDu` first
 * because the inventory is the "what is standing" reading and the one the
 * "DU ≥" box filters, `_mfnbDu` where only New Multi-Family painted the roll.
 * Both are current unit counts off the same assessment record, so where both
 * exist they agree and the order is a formality.
 *
 * Each stamp is written and cleared in main.js next to its overlay's colour,
 * so the labelled set is exactly the highlighted set: raise the threshold and
 * the numbers that stop being painted stop being labelled in the same pass. No
 * separate filter here can disagree with the colouring.
 *
 * Condo developments are NOT here — their rolls are one dwelling unit each and
 * a "1" on every unit of a 122-unit project says nothing. That layer labels the
 * project instead; see condoDuLabelLayer().
 *
 * ALWAYS DRAWN, NEVER CULLED. `text-allow-overlap` is on because the whole
 * point of the layer is that every highlighted parcel states its count — a
 * label silently dropped for want of room reads as "no units here", which is
 * worse than two numbers sitting close together. `text-ignore-placement` stays
 * OFF, so these counts still push the roll-number and civic-address labels out
 * of the way instead of being overprinted by them.
 *
 * minzoom 12 is where a municipality's blocks separate enough for the counts to
 * mean anything; province-wide they would be a smear of digits over a map you
 * cannot read anyway.
 */
function duLabelLayer(id, source) {
  return {
    id,
    type: 'symbol',
    source,
    minzoom: 12,
    filter: ['any', ['has', '_mfInvDu'], ['has', '_mfnbDu']],
    layout: {
      visibility: 'none',
      'text-field': ['to-string', ['coalesce', ['get', '_mfInvDu'], ['get', '_mfnbDu']]],
      // The SAME stack the roll-number labels use, and not a heavier one: the
      // glyph endpoint in BASEMAP_STYLE serves 'Open Sans Semibold' and
      // 404s on 'Open Sans Bold'. A missing fontstack is not an error you can
      // see — MapLibre just draws no text, which looks exactly like an
      // overlay with no data behind it.
      'text-font': ['Open Sans Semibold'],
      'text-size': [
        'interpolate', ['linear'], ['zoom'],
        12, DU_BADGE_TEXT_PX * 0.62,
        15, DU_BADGE_TEXT_PX * 0.81,
        18, DU_BADGE_TEXT_PX,
      ],
      'text-allow-overlap': true,
      'text-ignore-placement': false,
      'symbol-placement': 'point',
      // The disc. Re-pointed with the text-field in applyDuLabels(), because
      // which stamp is being printed decides how wide the number is.
      'icon-image': duBadgeImageExpr(
        ['to-string', ['coalesce', ['get', '_mfInvDu'], ['get', '_mfnbDu']]]),
      'icon-size': DU_BADGE_SIZE_EXPR,
      // The badge goes wherever its number goes, always — the text is
      // allow-overlap, and an icon culled on its own would leave digits
      // floating off their disc.
      'icon-allow-overlap': true,
      'icon-ignore-placement': false,
      'icon-optional': false,
    },
    paint: {
      // White on the slate disc. No halo: the disc IS the contrast now, and a
      // white halo inside a dark badge reads as a printing error.
      'text-color': '#ffffff',
    },
  };
}

/**
 * The dwelling-unit count of a condo DEVELOPMENT, drawn once at the middle of
 * the development.
 *
 * GROUPED BY CONDO PLAN, because that is the only handle that reassembles a
 * project: row housing is condo-titled, one roll per unit, so 92% of the rolls
 * MAO labels row housing carry dwelling_units = 1. Labelling those parcels the
 * way the multi-family layers are labelled would print "1" forty times across
 * one development and call it a unit count. The number worth reading is the
 * plan's — 40 — and there is one place to put it.
 *
 * Fed from its own point source (`setCondoDuLabelData`) rather than the parcel
 * fabric: one feature per plan, positioned at the average of its parcels'
 * centroids, so the count renders exactly once no matter how many unit rolls
 * the development holds.
 *
 * Purple, not the near-black the parcel counts use — the same hue family as
 * the condo fills, so a project total and a parcel's own count are
 * distinguishable at a glance rather than by inference.
 */
function condoDuLabelLayer(id, source) {
  return {
    id,
    type: 'symbol',
    source,
    minzoom: 12,
    layout: {
      visibility: 'none',
      'text-field': ['to-string', ['get', 'du']],
      'text-font': ['Open Sans Semibold'],
      'text-size': [
        'interpolate', ['linear'], ['zoom'],
        12, DU_BADGE_TEXT_PX * 0.62,
        15, DU_BADGE_TEXT_PX * 0.81,
        18, DU_BADGE_TEXT_PX,
      ],
      'text-allow-overlap': true,
      'text-ignore-placement': false,
      'symbol-placement': 'point',
      // The same disc the parcel counts wear, in the condo purple. Fixed
      // field — this layer prints one thing and always has.
      'icon-image': duBadgeImageExpr(['to-string', ['get', 'du']], 'condo-du-badge'),
      'icon-size': DU_BADGE_SIZE_EXPR,
      'icon-allow-overlap': true,
      'icon-ignore-placement': false,
      'icon-optional': false,
    },
    paint: {
      'text-color': '#ffffff',
    },
  };
}

export function initMap(container, { onFeatureClick, onPlacePick, getMunis, onLocate } = {}) {
  const map = new maplibregl.Map({
    container,
    style: BASEMAP_STYLE,
    center: MB_CENTER,
    zoom: MB_ZOOM,
    attributionControl: { compact: true },
    // preserveDrawingBuffer keeps the WebGL framebuffer readable so
    // canvas.toDataURL() works for the "Generate Static Map" feature.
    // Small perf cost on continuous interaction; fine for our scale.
    canvasContextAttributes: { preserveDrawingBuffer: true },
  });
  // Expose for runtime debugging in any environment.
  window._map = map;

  map.on('error', (e) => console.error('[map error]', e?.error?.message || e, e));
  // Custom zoom buttons with a finer step than NavigationControl's fixed
  // ±1 (see FineZoomControl). Compass was already disabled, so nothing
  // from the stock control is lost by replacing it outright.
  map.addControl(new FineZoomControl(), 'top-right');
  // "Use my location": flies to the GPS fix, follows the user, and hands
  // the fix to main.js once so it can switch on the parcel fabric for
  // that municipality and tuck the phone sheet away.
  addLocateControl(map, { onLocated: onLocate });
  map.addControl(new BasemapMenuControl(), 'top-right');
  // Place / municipality search, top-LEFT — the only control on that side.
  // Everything else stacks top-right and the legends sit bottom-right, so
  // the box gets the empty corner and reads as a distinct kind of tool: it
  // moves the map to a named place rather than changing what the map shows.
  //
  // getMunis comes from the caller because the municipality half of the box
  // is answered from state main.js owns — the boundary FeatureCollection it
  // already fetched, and the Property Search dropdown.
  map.addControl(new PlaceSearchControl({ onPick: onPlacePick, getMunis }), 'top-left');
  // Distance / area measurement tool. mapbox-gl-draw owns the drawing
  // state and renders the in-progress line/polygon; MeasureControl wraps
  // it in a small panel that exposes the mode switch and live readout.
  // Explicit styles array: mapbox-gl-draw's default theme has gaps in
  // MapLibre 4.x — the active-vs-inactive filter splits silently fail to
  // render the in-progress vertex/line layers, so the geometry looks like
  // it disappears between clicks. A single set of unfiltered styles (one
  // per geometry kind) sidesteps the issue and keeps the visible shape
  // consistent across all draw modes.
  const measureSnap = new MeasureSnap(map);
  const measureDraw = new MapboxDraw({
    displayControlsDefault: false,
    controls: {},
    styles: MEASURE_DRAW_STYLES,
    modes: snappingModes(MapboxDraw.modes, {
      snap: (e) => measureSnap.at(e.point),
      project: (c) => map.project(c),
      show: (hit) => measureSnap.show(hit),
    }),
  });
  map.addControl(measureDraw);
  map.addControl(new MeasureControl(measureDraw, measureSnap), 'top-right');
  // Area-selection shape tools (radius / rectangle / polygon +
  // include/exclude). The buttons live in the TOPBAR next to
  // Hide/Expand Map; this binds them plus the map draw events.
  // Sales-mode only via CSS; see drawShapes.js.
  initShapeDraw(map);

  const ready = new Promise((resolve) => {
    // Setup runs once. Three triggers race: 'load', the first 'idle',
    // and a polled fallback that fires once the style reports loaded.
    // Some MapLibre 4.x builds + container-resize scenarios delay or
    // skip 'load' entirely; the multi-trigger guard keeps mapReady
    // from hanging the overlay toggles.
    let setupDone = false;
    // Last error setupMap threw, so a permanent failure can name itself
    // instead of looking like a slow network. See the catch below.
    let setupError = null;
    const setupMap = () => {
      if (setupDone) return;
      setupDone = true;
      try {
      // The unit-count discs, registered before any layer names one — a
      // symbol layer whose icon-image is missing draws its text with no badge
      // and says nothing about why.
      addDuBadgeImages(map);
      // Municipal boundaries — a stable reference layer that's on by
      // default. Drawn first so every other overlay (zoning, dev-plan,
      // muni parcels, search results) renders above. Light grey fill
      // with subtle dark-grey outline; readable on both Streets and
      // Satellite without competing with the data layers.
      map.addSource('muni-boundaries', { type: 'geojson', data: emptyFc() });
      // Hit-test surface for the Property Search muni picker. Fully
      // transparent by default — this is a click target, not a visible
      // layer — and lifts to a whisper of blue under the cursor so the
      // municipality about to be picked reads before the click lands.
      // Added BEFORE the outline so the outline always draws over it,
      // and it sits at the very bottom of the stack, so it never takes
      // a click away from a parcel or an overlay above it.
      map.addLayer({
        id: 'muni-boundaries-fill',
        type: 'fill',
        source: 'muni-boundaries',
        paint: {
          'fill-color': '#1d4ed8',
          'fill-opacity': [
            'case',
            ['boolean', ['feature-state', 'hover'], false], 0.06,
            0,
          ],
        },
      });
      map.addLayer({
        id: 'muni-boundaries-line',
        type: 'line',
        source: 'muni-boundaries',
        paint: {
          // The selected municipality carries a strong blue outline —
          // the same treatment the Sales Analysis picker uses, so the
          // two tabs say "selected" the same way. Outline only: a fill
          // tint would wash over the parcels being read.
          'line-color': [
            'case',
            ['boolean', ['feature-state', 'selected'], false], '#1d4ed8',
            '#555',
          ],
          // interpolate OUTSIDE, case inside each stop: a ['zoom']
          // expression may only be the input to a top-level interpolate /
          // step, so nesting the zoom ramp inside the case is a style
          // validation error rather than a fallback. The selected muni
          // keeps a ramp of its own so it stays findable zoomed out
          // without going clumsy at street level.
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            5,  ['case', ['boolean', ['feature-state', 'selected'], false], 1.8, 0.5],
            10, ['case', ['boolean', ['feature-state', 'selected'], false], 2.4, 1.0],
            14, ['case', ['boolean', ['feature-state', 'selected'], false], 3.0, 1.4],
          ],
          'line-opacity': [
            'case',
            ['boolean', ['feature-state', 'selected'], false], 1,
            0.55,
          ],
        },
      });
      map.addLayer({
        id: 'muni-boundaries-label',
        type: 'symbol',
        source: 'muni-boundaries',
        minzoom: 7,
        maxzoom: 12,
        layout: {
          'text-field': ['get', 'MUNI_NAME'],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            7, 9,
            10, 11,
            12, 12,
          ],
          'symbol-placement': 'point',
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#333',
          'text-halo-color': '#fff',
          'text-halo-width': 1.4,
        },
      });

      // Dev-plan overlay (bottom). Source starts empty; main.js populates it
      // after each search. Hidden until the user toggles it on.
      map.addSource('devplan', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'devplan-fill',
        type: 'fill',
        source: 'devplan',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['match', ['get', 'DES_CATEGORY'], ...DEVPLAN_PALETTE, '#cccccc'],
          'fill-opacity': 0.40,
          'fill-outline-color': '#555',
        },
      });
      map.addLayer({
        id: 'devplan-line',
        type: 'line',
        source: 'devplan',
        layout: { visibility: 'none' },
        paint: { 'line-color': '#444', 'line-width': 0.6, 'line-opacity': 0.6 },
      });
      // Dev-plan label — DES_NAME at each polygon centroid. Designation
      // names tend to be longer than zoning ZONE codes (e.g. "Park,
      // Institution, and Open Space Area") so we render slightly later
      // than the zoning-label layer to avoid clutter at province-wide
      // zooms, and use line-wrap so multi-word names break instead of
      // overflowing the polygon. Collision detection is OFF (allow-
      // overlap and ignore-placement both true, see below): designation
      // names always render, even where adjacent polygons' names or
      // parcel / zoning labels overlap them.
      map.addLayer({
        id: 'devplan-label',
        type: 'symbol',
        source: 'devplan',
        minzoom: 8,
        layout: {
          visibility: 'none',
          'text-field': ['coalesce', ['get', 'DES_NAME'], ['get', 'DES_CATEGORY'], ''],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            8, 10,
            12, 12,
            15, 13,
          ],
          'text-max-width': 9,
          // Always render — the muni-parcels roll-number label was
          // previously winning the collision and suppressing this one
          // when both layers were on. Pairs with the roll-number
          // label's semi-transparent paint above so designation names
          // visually dominate where they overlap.
          'text-allow-overlap': true,
          'text-ignore-placement': true,
          'symbol-placement': 'point',
        },
        paint: {
          'text-color': '#1a3a4a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.2,
        },
      });

      // Zoning overlay (above dev-plan, below parcels).
      map.addSource('zoning', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'zoning-fill',
        type: 'fill',
        source: 'zoning',
        layout: { visibility: 'none' },
        paint: {
          // Seed paint reads ZONE; the real per-search match-expression is
          // pushed in by main.js via setZoningPaint() once we know which
          // codes are on screen. Until then everything renders grey.
          'fill-color': '#cccccc',
          'fill-opacity': 0.45,
          'fill-outline-color': '#444',
        },
      });
      // Zone boundaries (Winnipeg's, Jason 2026-12-01). A thin grey line
      // used to sit UNDER the Assessment Parcels lines and looked just like
      // them, so where one zone met the next nothing on the map said so.
      // Now a heavier violet line, a colour no parcel, result or subject
      // layer uses, on a white casing so it also reads over the aerials.
      // setZoningVisible lifts both above the fabric's lot lines.
      map.addLayer({
        id: 'zoning-line-casing',
        type: 'line',
        source: 'zoning',
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 14, 4, 17, 6],
          'line-opacity': 0.7,
        },
      });
      map.addLayer({
        id: 'zoning-line',
        type: 'line',
        source: 'zoning',
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: {
          'line-color': '#6d28d9',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 14, 2.2, 17, 3.5],
          'line-opacity': 0.95,
        },
      });
      map.addLayer({
        id: 'zoning-label',
        type: 'symbol',
        source: 'zoning',
        layout: {
          visibility: 'none',
          'text-field': [
            'case',
            ['<=', ['length', ['coalesce', ['get', 'ZONE'], '']], 6],
            ['get', 'ZONE'],
            '',
          ],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            13, 12,
            14, 13,
            17, 14,
            19, 15,
          ],
          // Always render the zoning code — never suppress it because a
          // parcel roll-number label landed on the same pixel. Combined
          // with the upward text-offset below, this lets the code sit
          // visibly above the roll number rather than stacking on top
          // of it or being silently dropped by the collision system.
          'text-allow-overlap': true,
          'text-ignore-placement': true,
          // Anchor at the bottom of the text and shift it well above
          // the polygon centroid so the zoning code clears the roll-
          // number label below (which renders centered on each parcel
          // centroid in muni-parcels-label). Negative-y in em units;
          // -1.2 em ≈ 13 px gap above the centroid before the text.
          'text-anchor': 'bottom',
          'text-offset': [0, -1.2],
        },
        paint: { 'text-color': '#1a1a1a', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
      });

      // Contaminated-sites overlay — point layer above zoning/dev-plan but
      // below the parcel highlight so a search result still wins. Coloured
      // by CSGROUP: red = Designated Contaminated, orange = Designated
      // Impacted, grey = Not Designated. Hidden until the user toggles it.
      map.addSource('contam', {
        type: 'geojson', data: emptyFc(),
        attribution: `Contaminated Sites Registry: Government of Manitoba, ${OPENMB_LINK}`,
      });
      map.addLayer({
        id: 'contam-circle',
        type: 'circle',
        source: 'contam',
        layout: { visibility: 'none' },
        paint: {
          // Sized to be findable, not just present: these sites are the
          // point of turning the overlay on, and a fixed 6 px dot
          // vanished against satellite imagery at municipal zooms. Ramp
          // rather than a bigger constant so close-in the dot doesn't
          // swallow the parcel it flags.
          'circle-radius': [
            'interpolate', ['linear'], ['zoom'],
            8,  8,
            12, 11,
            16, 15,
          ],
          'circle-color': [
            'match', ['get', 'CSGROUP'],
            'Designated Contaminated Site', '#c0392b',
            'Designated Impacted Site',     '#e67e22',
            '#7f8c8d', // Not Designated / unknown
          ],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#fff',
          'circle-opacity': 0.9,
        },
      });

      // MHTIS Traffic Flow polylines coloured by AADT volume. Drawn under
      // the station points so the points still pop out when both are on.
      // The colour breaks roughly match MHTIS's own flow-map convention
      // (light → green → yellow → orange → red → dark red as AADT climbs).
      map.addSource('traffic-flow', { type: 'geojson', data: emptyFc(), attribution: MHTIS_CREDIT });
      map.addLayer({
        id: 'traffic-flow-line',
        type: 'line',
        source: 'traffic-flow',
        layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          // `_aadt` is stamped by joinFlowHistory(): the station's most
          // recent PUBLISHED count, which is fresher than anything the
          // service carried for 604 stations. The service's own `AADT`
          // behind it is the fallback for a segment whose station is absent
          // from the reports (see TRAFFIC_FLOW_URL in arcgis.js).
          // Coalesce picks the first non-null BEFORE to-number, so an absent
          // value falls through rather than being coerced to 0 and winning.
          'line-color': [
            'step', ['to-number', ['coalesce', ['get', '_aadt'], ['get', 'AADT'], 0]],
            '#cccccc',
            500,    '#a8d8a8',
            2000,   '#f4d35e',
            5000,   '#ee964b',
            10000,  '#d62828',
            25000,  '#6d191b',
          ],
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            6, 1.5,
            10, 3,
            14, 5,
          ],
          'line-opacity': 0.85,
        },
      });

      // AADT label rendered along each flow segment so the numbers are
      // legible without clicking. Symbol-along-line placement keeps the
      // text following the road; minzoom prevents the labels from
      // shotgunning the map at province-wide zoom levels (where most
      // segments would just stack on top of each other).
      map.addLayer({
        id: 'traffic-flow-label',
        type: 'symbol',
        source: 'traffic-flow',
        minzoom: 8,
        layout: {
          visibility: 'none',
          // Number alone when zoomed out, number + year from zoom 11 in.
          // "2,110 (2024)" is ~50% wider than "2,110", and with
          // text-allow-overlap false a wider label means FEWER labels
          // survive — so the year is spent where the reader is looking at
          // one property rather than the province. Both strings are
          // precomputed by countLabels() so this stays a plain get.
          'text-field': [
            'step', ['zoom'],
            ['coalesce', ['get', '_label'], ''],
            11, ['coalesce', ['get', '_labelYear'], ['get', '_label'], ''],
          ],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            8, 9,
            12, 11,
            14, 13,
          ],
          'symbol-placement': 'line',
          'symbol-spacing': 220,
          'text-allow-overlap': false,
          'text-ignore-placement': false,
          'text-pitch-alignment': 'viewport',
          'text-rotation-alignment': 'map',
        },
        paint: {
          'text-color': '#1a1a1a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.6,
        },
      });

      // Provincial road network, current to 2024, plus 2023 winter roads
      // (lib/roadNetwork.js). This remains a
      // separate overlay so Manitoba route geometry can be combined with
      // Satellite or MLI imagery as well as any other basemap.
      map.addSource('mb-highways', {
        type: 'geojson',
        data: emptyFc(),
        attribution: 'Road network &copy; Government of Manitoba (2024; winter roads 2023)',
      });
      map.addLayer({
        id: 'mb-highways-casing',
        type: 'line',
        source: 'mb-highways',
        layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': 'rgba(255,255,255,0.92)',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            5, ['match', ['get', 'RteType'], '-PTH', 2.4, '-PR', 1.9, 1.2],
            11, ['match', ['get', 'RteType'], '-PTH', 6.5, '-PR', 5, 3.2],
            15, ['match', ['get', 'RteType'], '-PTH', 10, '-PR', 8, 5],
          ],
          'line-opacity': 0.9,
        },
      });
      map.addLayer({
        id: 'mb-highways-line',
        type: 'line',
        source: 'mb-highways',
        layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': [
            'match', ['get', 'RteType'],
            '-PTH', '#c83e32',
            '-PR', '#d18a00',
            '-ACCESS', '#476b87',
            '-WR', '#1684a5',
            '-SVCRD', '#66737c',
            '-RAMP', '#8f5e42',
            '-LOOP', '#8f5e42',
            '-RTCO', '#8f5e42',
            '#7a858d',
          ],
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            5, ['match', ['get', 'RteType'], '-PTH', 1.4, '-PR', 1.1, 0.7],
            11, ['match', ['get', 'RteType'], '-PTH', 4.5, '-PR', 3.4, 2],
            15, ['match', ['get', 'RteType'], '-PTH', 7, '-PR', 5.5, 3.2],
          ],
          'line-opacity': 0.94,
        },
      });
      map.addLayer({
        id: 'mb-highways-label',
        type: 'symbol',
        source: 'mb-highways',
        minzoom: 7,
        filter: ['in', ['get', 'RteType'], ['literal', ['-PTH', '-PR']]],
        layout: {
          visibility: 'none',
          'symbol-placement': 'line',
          'symbol-spacing': 300,
          'text-field': [
            'concat',
            ['match', ['get', 'RteType'], '-PTH', 'PTH ', '-PR', 'PR ', ''],
            ['to-string', ['coalesce', ['get', 'RoadNumber'], '']],
          ],
          'text-font': ['Open Sans Semibold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 7, 10, 12, 12, 15, 14],
          'text-allow-overlap': false,
          'text-ignore-placement': false,
          'text-pitch-alignment': 'viewport',
          'text-rotation-alignment': 'map',
        },
        paint: {
          'text-color': '#23282c',
          'text-halo-color': 'rgba(255,255,255,0.96)',
          'text-halo-width': 1.8,
        },
      });

      // MHTIS traffic-count station locations. Small dark dot with a yellow
      // ring — distinct from the contam circles so both can be visible
      // simultaneously without confusion.
      map.addSource('traffic', { type: 'geojson', data: emptyFc(), attribution: MHTIS_CREDIT });
      // Town count stations get their own marker. They are a different
      // measurement in a different place — an in-town cross-section rather
      // than a rural highway one — and they routinely read 2-3x their
      // neighbouring highway segment (Arborg: 3,620 in town vs 1,230 on
      // PTH 68). Drawing both as one dot invites reading one as the other.
      // Drawn first so the smaller highway dots stay on top where they
      // overlap at a town's edge.
      map.addLayer({
        id: 'traffic-circle-town',
        type: 'circle',
        source: 'traffic',
        filter: ['==', ['get', '_town'], 1],
        layout: { visibility: 'none' },
        paint: {
          // Halved from 8/12/15 (Jason, 2026-09-11) — they read as blobs at
          // municipal zoom. Strokes scale with them, or a 2.5 px ring on a
          // 4 px dot is more outline than fill.
          'circle-radius': [
            'interpolate', ['linear'], ['zoom'],
            8,  4,
            12, 6,
            16, 7.5,
          ],
          'circle-color': '#ffd166',
          'circle-stroke-width': 1.25,
          'circle-stroke-color': '#1a3a4a',
          'circle-opacity': 0.95,
        },
      });
      map.addLayer({
        id: 'traffic-circle',
        type: 'circle',
        source: 'traffic',
        filter: ['!=', ['get', '_town'], 1],
        layout: { visibility: 'none' },
        paint: {
          // Halved from 7/10/13 (Jason, 2026-09-11). Still zoom-graduated
          // rather than fixed — a fixed-size station dot disappeared
          // against satellite imagery at municipal zooms — and still a
          // touch smaller than its town counterpart so the two stay
          // tellable-apart at a glance.
          'circle-radius': [
            'interpolate', ['linear'], ['zoom'],
            8,  3.5,
            12, 5,
            16, 6.5,
          ],
          'circle-color': '#1a3a4a',
          'circle-stroke-width': 1,
          'circle-stroke-color': '#ffd166',
          'circle-opacity': 0.95,
        },
      });

      // Town stations carry their count on the map; rural ones do not.
      // A town station has no flow segment, so nothing else on the map
      // shows its number — and it is the number an in-town commercial
      // property is actually valued against. A rural station's segment
      // already draws the identical figure from the same source along the
      // road beside it, so labelling those too would just double it.
      // minzoom 9 keeps 328 labels off the province-wide view.
      map.addLayer({
        id: 'traffic-town-label',
        type: 'symbol',
        source: 'traffic',
        minzoom: 9,
        filter: ['==', ['get', '_town'], 1],
        layout: {
          visibility: 'none',
          'text-field': [
            'step', ['zoom'],
            ['coalesce', ['get', '_label'], ''],
            11, ['coalesce', ['get', '_labelYear'], ['get', '_label'], ''],
          ],
          'text-font': ['Open Sans Semibold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 12, 12, 15, 13],
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-allow-overlap': false,
          'text-ignore-placement': false,
          'text-optional': true,
        },
        paint: {
          'text-color': '#1a1a1a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.6,
        },
      });

      // MASC soil-rating overlay — quarter-section polygons coloured by
      // rating (A → J). Polygons are constructed client-side from the
      // MASC CSV shard's lat/lon centroids (see masc.js). The fill
      // expression matches against the rating code; any unrecognized
      // value falls through to neutral grey. Hidden until the user
      // toggles it on with a muni selected.
      map.addSource('masc', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'masc-fill',
        type: 'fill',
        source: 'masc',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': [
            'match', ['get', 'rating'],
            // A→J palette — single source in masc.js (see mascPalette.test.js
            // which pins this exact spread byte-for-byte).
            ...MASC_PALETTE,
            '#cccccc',
          ],
          'fill-opacity': 0.35,
          'fill-outline-color': 'rgba(0, 0, 0, 0.3)',
        },
      });

      // MASC ratings on river-lot polygons. The quarter-section CSV
      // doesn't cover river lots, so we ship a separately-built
      // GeoJSON of rated KMZ polygons (built by build_parcel_masc.R
      // from the join of MB-RIVER-LOTS.kmz × masc_soil_ratings_
      // riverlots.csv). Same A→J palette as the quarter-section
      // squares so the two sources read as one overlay; visibility
      // toggles together via setMascVisible().
      map.addSource('masc-riverlots', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'masc-riverlots-fill',
        type: 'fill',
        source: 'masc-riverlots',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': [
            'match', ['get', 'rating'],
            // A→J palette — single source in masc.js (see mascPalette.test.js
            // which pins this exact spread byte-for-byte).
            ...MASC_PALETTE,
            '#cccccc',
          ],
          'fill-opacity': 0.35,
          'fill-outline-color': 'rgba(0, 0, 0, 0.3)',
        },
      });
      map.addLayer({
        id: 'masc-riverlots-label',
        type: 'symbol',
        source: 'masc-riverlots',
        minzoom: MASC_RATING_LABEL_MIN_ZOOM,
        layout: {
          visibility: 'none',
          'text-field': ['coalesce', ['get', 'ratings'], ['get', 'rating'], ''],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            13, 11, 16, 14, 18, 16,
          ],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
          'symbol-placement': 'point',
        },
        paint: {
          'text-color': '#1a1a1a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      });

      // Official MASC Risk Areas. Separate from the soil-rating quarters:
      // Risk_Area comes from the Manitoba Maps MASC_Risk_Areas polygon
      // layer, not from the compact `ra` field in the soil CSV shard.
      map.addSource('masc-risk-areas', {
        type: 'geojson',
        data: emptyFc(),
        ...MASC_RISK_SOURCE_OPTIONS,
      });
      map.addLayer({
        id: 'masc-risk-area-fill',
        type: 'fill',
        source: 'masc-risk-areas',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': [
            'match', ['get', 'Risk_Area'],
            '1', '#8dd3c7',
            '2', '#ffffb3',
            '3', '#bebada',
            '4', '#fb8072',
            '5', '#80b1d3',
            '6', '#fdb462',
            '7', '#b3de69',
            '8', '#fccde5',
            '9', '#d9d9d9',
            '10', '#bc80bd',
            '11', '#ccebc5',
            '12', '#ffed6f',
            '14', '#9ecae1',
            '15', '#fdae6b',
            '16', '#a1d99b',
            '#dddddd',
          ],
          'fill-opacity': 0.08,
        },
      });
      map.addLayer({
        id: 'masc-risk-area-line',
        type: 'line',
        source: 'masc-risk-areas',
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: {
          'line-color': '#111827',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            5, 0.8,
            9, 1.4,
            13, 2.2,
          ],
          'line-opacity': 0.75,
        },
      });

      // Unit labels + civic numbers + footprints from Esri Canada's
      // Community Map tiles (lib/unitLabels.js), as MAO's map shows them.
      // Footprints sit under the zoning fill; the labels go on top here.
      addUnitLabelLayers(map, { footprintBeforeId: 'zoning-fill' });
      // MLS area boundaries (lib/mlsAreas.js, shared with the Winnipeg app).
      addMlsAreaLayers(map);
      // Load the areas now, overlay on or off, so every parcel popup can
      // name its MLS area (lib/mlsAreaLookup.js).
      loadMlsAreaLookup();
      // Special Planning Area outlines — CentrePort's Inland Port SPA
      // (lib/specialPlanningAreas.js). Above the zoning fill, so the dashed
      // line reads over the zones it governs.
      addSpaLayers(map);
      // New Plans (lib/newPlans.js): dots when zoomed out, lot outlines in.
      addNewPlanLayers(map);

      // ---- Flood zones (see src/lib/flood.js) ----
      // Five independently-toggled groups, one GeoJSON source each, all
      // fetched from public/data/flood/ on first activation. Registered
      // HERE — below parcel-fill — because these are large background
      // extents: the Red River Valley DFA alone covers most of the valley,
      // and a search result drawn underneath it would be unfindable.
      //
      // Warm reds/oranges for the regulatory and statistical extents,
      // slate blue for observed inundation, teal for the by-law corridor.
      // Deliberately NOT the Water Influence blues — those colour the
      // result parcels themselves, and a background extent sharing their
      // ramp would read as a parcel classification.
      //
      // Colours come from FLOOD_ZONES so the legend, the grid cell and the
      // map cannot drift; each source is styled by the `code` property
      // stamped at build time.
      for (const group of FLOOD_GROUPS) {
        map.addSource(group.source, { type: 'geojson', data: emptyFc() });
        map.addLayer({
          id: group.fill,
          type: 'fill',
          source: group.source,
          layout: { visibility: 'none' },
          paint: {
            'fill-color': ['match', ['get', 'code'], ...floodColorStops(), '#999999'],
            'fill-opacity': group.opacity,
          },
        });
        map.addLayer({
          id: group.line,
          type: 'line',
          source: group.source,
          layout: { visibility: 'none', 'line-join': 'round' },
          paint: {
            'line-color': ['match', ['get', 'code'], ...floodColorStops(), '#999999'],
            // Heavier than the fill implies on purpose: at province zoom the
            // 20%-opacity fill of a single dissolved polygon is nearly
            // invisible, and the boundary is the part that matters — being
            // inside or outside a Designated Flood Area is a legal fact
            // about the parcel, not a gradient.
            'line-width': [
              'interpolate', ['linear'], ['zoom'],
              5, 0.9,
              9, 1.6,
              13, 2.4,
            ],
            'line-opacity': 0.85,
          },
        });
      }

      // ---- WALLAS water rights (see src/wallas.js) ----
      // Three independently-toggled layers, all licensed records only.
      // Cyan family throughout so they read as one group against the
      // greens/browns the agricultural overlays own.

      // Licensed tile-drainage areas — the field footprint applied for.
      // Fill sits low-opacity so the parcel fabric, MASC rating, and land
      // cover underneath all stay legible through it; the outline carries
      // the actual boundary.
      map.addSource('wallas-tile', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'wallas-tile-fill',
        type: 'fill',
        source: 'wallas-tile',
        layout: { visibility: 'none' },
        paint: { 'fill-color': '#06b6d4', 'fill-opacity': 0.22 },
      });
      map.addLayer({
        id: 'wallas-tile-line',
        type: 'line',
        source: 'wallas-tile',
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: {
          'line-color': '#0e7490',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            6, 0.8,
            11, 1.8,
            15, 2.6,
          ],
        },
      });
      map.addLayer({
        id: 'wallas-tile-label',
        type: 'symbol',
        source: 'wallas-tile',
        // Below this the footprints are too small to hang a licence
        // number off without the labels colliding into noise.
        minzoom: 11,
        layout: {
          visibility: 'none',
          'text-field': ['coalesce', ['get', 'LICENCE_NO'], 'Tile drainage'],
          'text-font': ['Open Sans Semibold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10, 15, 13],
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#155e75',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.8,
        },
      });

      // The tile network itself — lateral/header runs and their outlets.
      // Viewport-scoped (85k lines province-wide), so main.js refetches
      // these on map idle while the layer is on.
      map.addSource('wallas-tile-network', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'wallas-tile-network-line',
        type: 'line',
        source: 'wallas-tile-network',
        layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#0891b2',
          'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 14, 1.2, 17, 2],
          'line-opacity': 0.85,
        },
      });
      map.addSource('wallas-tile-outlets', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'wallas-tile-outlet-point',
        type: 'circle',
        source: 'wallas-tile-outlets',
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 15, 5],
          'circle-color': '#164e63',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1,
        },
      });

      // Licensed irrigation. Point of Diversion (where water is taken)
      // and Point of Use (where it's applied) share one source and split
      // on _wallasKind, stamped in wallas.js — they're two halves of the
      // same licence and the user reads them together.
      map.addSource('wallas-irrigation', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'wallas-irrigation-fill',
        type: 'fill',
        source: 'wallas-irrigation',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': [
            'match', ['get', '_wallasKind'],
            'diversion', '#2563eb',
            'use', '#7c3aed',
            '#2563eb',
          ],
          'fill-opacity': 0.25,
        },
      });
      map.addLayer({
        id: 'wallas-irrigation-line',
        type: 'line',
        source: 'wallas-irrigation',
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: {
          'line-color': [
            'match', ['get', '_wallasKind'],
            'diversion', '#1d4ed8',
            'use', '#6d28d9',
            '#1d4ed8',
          ],
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.6, 13, 1.6],
        },
      });

      // Wells, provincial drains, wildlife lands, treaty land claims
      // (lib/ruralLayers.js).
      addRuralLayers(map, OPENMB_LINK);

      // Canada Land Inventory — Soil Capability for Agriculture.
      // Federal AAFC dataset rated 1 (best) to 7 (worst). Painted by
      // CLASS_A (the dominant class for the polygon). Subclass codes
      // (W=excess water, T=topography, F=low fertility, etc.) come
      // along on the feature for popup/tooltip use. Hidden until the
      // user toggles it on with a muni selected.
      // CLI Soil Capability — painted by the first character of
      // AGCAP_CLS1 (Manitoba Soil_Survey_MB's agricultural-capability
      // class for the dominant soil). Distinct values: "1"-"7" (the
      // standard CLI scale), "O3"-"O7" (organic soils, class implied
      // by the digit), "$ML"/"$UL"/"$UR"/"$ZZ" (mineral landscape,
      // urban, urban-residential, water — no agricultural rating).
      //
      // Source switched from AAFC's federal cli_agr_cap_250k to
      // Manitoba's Soil_Survey_MB on 2026-05-20 (per AgriMaps'
      // authoritative source). See arcgis.js fetchCliAgrForMuni for
      // the source-switch context.
      // The soil overlay renders from the province-wide PMTiles archive
      // (rebuild-soil-tiles.ps1). MapLibre range-requests only the tiles on
      // screen, so there is no per-municipality fetch, nothing parsed on the
      // main thread, and no scope to get wrong — which is what the whole
      // soil-overlay effort of 2026-09-22 was chasing. Verified against the
      // published archive: a z12 tile over Macdonald carries AGCAP_CLS1 and
      // SOIL_CODE1 on 61 of 61 features, which is what both paints read.
      //
      map.addSource('soil-tiles', {
        type: 'vector',
        url: `pmtiles://${SOIL_TILES_URL}`,
        promoteId: { soil: 'OBJECTID' },
      });
      map.addLayer({
        id: 'cli-agr-fill',
        type: 'fill',
        source: 'soil-tiles',
        'source-layer': 'soil',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': [
            'match',
            ['slice', ['coalesce', ['get', 'AGCAP_CLS1'], '?'], 0, 1],
            '1', '#1a6b26',  // dark green   — prime
            '2', '#4fab57',  // medium green — minor limitations
            '3', '#a6e29f',  // light green  — moderate
            '4', '#f2d640',  // yellow       — severe / marginal
            '5', '#f4a040',  // orange       — perennial only
            '6', '#a8754f',  // brown        — native pasture only
            '7', '#9c27b0',  // purple       — no agricultural capability
            'O', '#5e3b1a',  // dark brown   — organic (O3-O7)
            '$', '#cfd6dd',  // pale slate   — urban / water specials
            '#cccccc',       // fallback — AGCAP_CLS1 missing
          ],
          'fill-opacity': 0.35,
          'fill-outline-color': 'rgba(0, 0, 0, 0.25)',
        },
      });
      map.addLayer({
        id: 'cli-agr-label',
        type: 'symbol',
        source: 'soil-tiles',
        'source-layer': 'soil',
        minzoom: 11,
        layout: {
          visibility: 'none',
          // AGRI_CAP1 already concatenates class + subclass (e.g.
          // "2W", "3MT", "O5") so we use it directly rather than
          // assembling pieces. Helps appraisers read the map without
          // clicking each polygon.
          'text-field': ['coalesce', ['get', 'AGRI_CAP1'], ''],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            11, 10, 14, 12, 17, 14,
          ],
          'text-allow-overlap': false,
          'text-ignore-placement': false,
          'symbol-placement': 'point',
        },
        paint: {
          'text-color': '#1a1a1a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.4,
        },
      });

      // Manitoba Soil Survey — provincial soil-association polygons.
      // Painted by `_paintColor`, which main.js's
      // applySoilSurveyPalette() stamps onto each polygon based on
      // its SOIL_CODE1's area-rank within the loaded muni. This makes
      // Soil Survey a soil-IDENTITY layer (Red River vs Osborne vs
      // Scanterbury at a glance) rather than a duplicate of the CLI
      // overlay's 1=prime → 7=no-capability scale. The capability
      // rating is still surfaced in the polygon-click popup as text
      // alongside each soil's name; the colour is just about identity.
      //
      // The initial expression below is a placeholder ('#bfbfbf' for
      // everything) — there's no data until the user toggles the
      // overlay on, at which point applySoilSurveyPalette overwrites
      // this via setPaintProperty.
      //
      // Companion 'soil-survey-labels' source carries point centroids
      // for the MAPUNITNOM symbol layer, rendered alongside the fill
      // so the user can read the soil-unit symbol without clicking.
      map.addSource('soil-survey', {
        type: 'geojson',
        data: emptyFc(),
        ...SOIL_SURVEY_MAP_SOURCE_OPTIONS,
      });
      map.addLayer({
        id: 'soil-survey-fill',
        type: 'fill',
        source: 'soil-survey',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_paintColor'], '#bfbfbf'],
          'fill-opacity': 0.5,
          'fill-outline-color': 'rgba(0, 0, 0, 0.3)',
        },
      });
      // Label source kept (unused now but the setSoilSurveyLabelsData
      // setter still pushes to it) so any external code that still
      // references this source ID doesn't break. The label LAYER now
      // reads directly from the polygon source — MapLibre auto-derives
      // a placement point per polygon, which saves the ~5K-feature
      // labels-FeatureServer fetch (parallel to the polygon fetch,
      // doubling network time on a busy muni like St Clements).
      map.addSource('soil-survey-labels', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'soil-survey-label',
        type: 'symbol',
        source: 'soil-survey',
        minzoom: 11,
        layout: {
          visibility: 'none',
          // MAPUNITNOM is the Manitoba Soil Survey unit symbol that
          // appears on the printed soil maps (e.g. "ALMv-S2").
          'text-field': ['coalesce', ['get', 'MAPUNITNOM'], ''],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            11, 9, 14, 11, 17, 13,
          ],
          'text-allow-overlap': false,
          'text-ignore-placement': false,
          'symbol-placement': 'point',
        },
        paint: {
          'text-color': '#1a1a1a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.4,
        },
      });

      // Section-township grid — line layer derived from the
      // MB_LegalDesc point centroids by aggregating quarters into
      // section bounding boxes (see masc.js sectionLinesFromRows).
      // Lines only; the grid sits visually above zoning/dev-plan
      // overlays but below the muni-parcels and search-result layers.
      map.addSource('survey-grid', { type: 'geojson', data: emptyFc() });
      // Separate Point source for the section-grid LABEL layer. The
      // line layer above stays on the polygon source (for outlines).
      // The label layer needs Point geometry because MapLibre's
      // symbol-placement:'point' on large Polygons clips per vector
      // tile and renders one label PER TILE the polygon spans —
      // sections at zoom 16+ span 2-4 tiles, producing 2-4 visible
      // labels for the same feature. Pre-computed centroid points
      // sidestep the clip entirely (a Point is in exactly one tile).
      map.addSource('survey-grid-points', { type: 'geojson', data: emptyFc() });
      // Section-grid lines (DLS): grey dashed. The MapLibre line-dasharray
      // paint property doesn't accept a per-feature `case` expression, so
      // sections and river lots must live on separate layers — same source,
      // different kind filter, different paint.
      map.addLayer({
        id: 'survey-grid-line',
        type: 'line',
        source: 'survey-grid',
        filter: ['!=', ['get', 'kind'], 'riverlot'],
        layout: { visibility: 'none', 'line-cap': 'square' },
        paint: {
          'line-color': '#444',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            8,  0.4,
            12, 0.9,
            16, 1.4,
          ],
          'line-opacity': 0.7,
          'line-dasharray': [4, 3],
        },
      });
      // River lots match the section grid paint exactly — same dark
      // grey dashed stroke, same zoom ramp, same opacity. Kept as a
      // separate filtered layer (filter on kind === 'riverlot') so
      // either lot type can diverge later without touching the other.
      map.addLayer({
        id: 'survey-grid-riverlot',
        type: 'line',
        source: 'survey-grid',
        filter: ['==', ['get', 'kind'], 'riverlot'],
        layout: { visibility: 'none', 'line-cap': 'square' },
        paint: {
          'line-color': '#444',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            8,  0.4,
            12, 0.9,
            16, 1.4,
          ],
          'line-opacity': 0.7,
          'line-dasharray': [4, 3],
        },
      });
      map.addLayer({
        id: 'survey-grid-label',
        type: 'symbol',
        // Read from the dedicated Point source — see survey-grid-points
        // comment above for why. River-lot features never enter that
        // source, so the kind!=riverlot filter from the previous setup
        // is no longer needed.
        source: 'survey-grid-points',
        minzoom: 11,
        layout: {
          visibility: 'none',
          'text-field': ['get', 'label'],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            11, 11,
            14, 13,
            17, 15,
          ],
          // ignore-placement:true means section labels never cull EACH
          // OTHER (none enters the collision index) — harmless: at
          // minzoom 11 a section is ~80 px across, wider further north,
          // so neighbours never meet. Kept true because false makes
          // every section label reserve space and knock out basemap
          // place names ("TOWN OF CARMAN") placed after it.
          'text-allow-overlap': false,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': '#333',
          'text-halo-color': '#fff',
          'text-halo-width': 1.2,
        },
      });

      // Province-wide section grid from PMTiles — the no-muni-selected
      // case, which used to load a 40 MB GeoJSON into `survey-grid`.
      // Paint and layout copied from survey-grid-line / survey-grid-label
      // so the two paths look identical; the tiles start at z8 (below
      // that a section is under 2 px). Visibility is driven through
      // setSurveyGridVisible + setSectionGridTilesActive.
      map.addSource('section-grid-tiles', {
        type: 'vector',
        url: `pmtiles://${SECTION_GRID_TILES_URL}`,
      });
      map.addLayer({
        id: 'section-grid-tiles-line',
        type: 'line',
        source: 'section-grid-tiles',
        'source-layer': 'sections',
        minzoom: 8,
        layout: { visibility: 'none', 'line-cap': 'square' },
        paint: {
          'line-color': '#444',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            8,  0.4,
            12, 0.9,
            16, 1.4,
          ],
          'line-opacity': 0.7,
          'line-dasharray': [4, 3],
        },
      }, 'survey-grid-label');
      map.addLayer({
        id: 'section-grid-tiles-label',
        type: 'symbol',
        source: 'section-grid-tiles',
        'source-layer': 'section-labels',
        minzoom: 11,
        layout: {
          visibility: 'none',
          'text-field': ['get', 'label'],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            11, 11,
            14, 13,
            17, 15,
          ],
          // Same collision settings as survey-grid-label, for the same
          // reason: the two paths must look identical.
          'text-allow-overlap': false,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': '#333',
          'text-halo-color': '#fff',
          'text-halo-width': 1.2,
        },
      });

      // Muni-wide parcel fabric — every Roll_Entry parcel in the selected
      // municipality, rendered in muted grey under the search-result
      // parcels. Toggleable; off by default since fetching can take a few
      // seconds for big RMs. Lets the user see the surrounding parcel
      // pattern without filtering every search to that level of detail.
      // Two ways to get that fabric onto the map, and both sources exist:
      //
      //  1. muni-parcels-tiles — the province-wide PMTiles archive built by
      //     scripts/build-parcel-tiles.js. This is what the fill, line and
      //     label layers render from. MapLibre range-requests only the tiles
      //     on screen, so switching municipality is a filter change rather
      //     than a fetch, and nothing is parsed on the main thread.
      //  2. muni-parcels — the GeoJSON source, still here and still fed the
      //     real FeatureCollection, but ONLY for the land-cover choropleth.
      //     That layer paints from `_lcColor`, a property stamped onto the
      //     features at runtime from the land-cover shard, which a static
      //     tile cannot carry. main.js only populates it when Land Cover is
      //     actually switched on.
      //
      // The archive covers all 438k provincial parcels, so every layer below
      // carries a municipality filter — see setMuniParcelsScope.
      map.addSource('muni-parcels-tiles', {
        type: 'vector',
        url: `pmtiles://${PARCEL_TILES_URL}`,
        // Feature ids for setFeatureState, keyed per source-layer. Nothing
        // reads them yet; they cost nothing and a tile source cannot have
        // them added later without a style reload.
        promoteId: { parcels: 'OBJECTID' },
      });
      map.addSource('muni-parcels', { type: 'geojson', data: emptyFc() });
      // Light shading so the muni's parcel fabric reads at a glance on
      // either basemap. Cool light-blue is neutral against the cream
      // CARTO streets and the dark Esri imagery, and the moderate alpha
      // lets the basemap show through without looking washed-out.
      // Outline does the precise per-parcel definition — royal blue
      // contrasts cleanly against both basemaps without competing with
      // the search-result red on top.
      map.addLayer({
        id: 'muni-parcels-fill',
        type: 'fill',
        source: 'muni-parcels-tiles',
        'source-layer': 'parcels',
        filter: MUNI_SCOPE_FILTER_NONE,
        layout: { visibility: 'none' },
        // Opacity = the Streets preset (Streets is the boot basemap);
        // re-painted per basemap alongside the lines — see
        // applyMuniParcelsBasemapStyle.
        paint: { 'fill-color': '#6b7280', ...MUNI_PARCELS_FILL_STYLES.light },
      });
      // Land-cover choropleth on the muni-wide fabric — colours every parcel
      // in the selected municipality by its dominant 2020 land-cover bucket
      // (driven by `_lcColor`, stamped in main.js from the land-cover shard;
      // parcels below the threshold or with no data draw nothing). Hidden until the Land
      // Cover overlay is on. Added before the lines/labels so boundaries and
      // roll numbers still read on top of the fill.
      map.addLayer({
        id: 'muni-parcels-landcover-fill',
        type: 'fill',
        source: 'muni-parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_lcColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_lcColor'], 0.6, 0],
        },
      });
      // Crop-history choropleth on the muni-wide fabric — colours every parcel
      // by the cover group of its last observed crop-inventory year (driven by
      // `_lfColor`, stamped in main.js from the land-facts shard). Same shape
      // and placement as the land-cover fill above; hidden until the Crop
      // History overlay is on.
      map.addLayer({
        id: 'muni-parcels-landfacts-fill',
        type: 'fill',
        source: 'muni-parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_lfColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_lfColor'], 0.6, 0],
        },
      });
      // Multi-family new construction on the muni-wide fabric. Unlike the two
      // choropleths above this paints a handful of parcels per municipality,
      // so it carries an outline of its own — see the mfnb-outline note on the
      // result layer.
      map.addLayer({
        id: 'muni-parcels-mfnb-fill',
        type: 'fill',
        source: 'muni-parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_mfnbColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_mfnbColor'], 0.7, 0],
        },
      });
      map.addLayer({
        id: 'muni-parcels-mfnb-outline',
        type: 'line',
        source: 'muni-parcels',
        layout: { visibility: 'none' },
        paint: {
          'line-color': ['coalesce', ['get', '_mfnbColor'], 'rgba(0,0,0,0)'],
          'line-width': ['case', ['has', '_mfnbColor'], 2, 0],
          'line-opacity': 0.95,
        },
      });
      // Standing multi-family inventory on the muni-wide fabric.
      map.addLayer({
        id: 'muni-parcels-mfinv-fill',
        type: 'fill',
        source: 'muni-parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_mfInvColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_mfInvColor'], 0.7, 0],
        },
      });
      map.addLayer({
        id: 'muni-parcels-mfinv-outline',
        type: 'line',
        source: 'muni-parcels',
        layout: { visibility: 'none' },
        paint: {
          'line-color': ['coalesce', ['get', '_mfInvColor'], 'rgba(0,0,0,0)'],
          'line-width': ['case', ['has', '_mfInvColor'], 2, 0],
          'line-opacity': 0.95,
        },
      });
      map.addLayer(duLabelLayer('muni-parcels-du-label', 'muni-parcels'));
      // New condo developments on the muni-wide fabric — same sparse-layer
      // treatment as the multi-family twin above.
      map.addLayer({
        id: 'muni-parcels-condodev-fill',
        type: 'fill',
        source: 'muni-parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_condoColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_condoColor'], 0.7, 0],
        },
      });
      map.addLayer({
        id: 'muni-parcels-condodev-outline',
        type: 'line',
        source: 'muni-parcels',
        layout: { visibility: 'none' },
        paint: {
          'line-color': ['coalesce', ['get', '_condoColor'], 'rgba(0,0,0,0)'],
          'line-width': ['case', ['has', '_condoColor'], 2, 0],
          'line-opacity': 0.95,
        },
      });
      map.addLayer({
        id: 'muni-parcels-line',
        type: 'line',
        source: 'muni-parcels-tiles',
        'source-layer': 'parcels',
        filter: MUNI_SCOPE_FILTER_NONE,
        layout: { visibility: 'none' },
        // Initial paint = the Streets preset (Streets is the boot
        // basemap). The basemap menu re-paints on every switch via
        // applyMuniParcelsBasemapStyle — see MUNI_PARCELS_LINE_STYLES.
        paint: { ...MUNI_PARCELS_LINE_STYLES.light },
      });

      // ----- HISTORICAL (as-of-year) compare overlay -----
      // Sources fed from the mb-parcel-history CDN shards (setHistoricalData).
      // Parcels render as DASHED amber boundaries over the current fabric so
      // you can see a pre-subdivision parcel against today's lots; zoning and
      // dev-plan render as translucent tinted fills you can click for the
      // historical zone/designation. All hidden until Historical mode is on.
      map.addSource('historical-parcels', { type: 'geojson', data: emptyFc() });
      map.addSource('historical-zoning',  { type: 'geojson', data: emptyFc() });
      map.addSource('historical-devplan', { type: 'geojson', data: emptyFc() });
      // Seed paint only — the real per-category match expression is pushed in
      // by setHistoricalData() once the shard is loaded and we know which
      // codes are present, exactly as the live zoning layer works.
      //
      // These used to be FLAT: one purple for all 1,554 of Brandon's zoning
      // polygons, one teal for all 92 dev-plan designations. A single colour
      // over the whole city says "this is all one zone" as plainly as a legend
      // would, and it was read that way — the subject clicked as RHD, the map
      // showed no variation, so the whole city looked RHD (Jason, 2026-08-13).
      // It was 47% RSD / 27% RLD / 11% RMD, with RHD at 1.2%.
      //
      // Opacity is up from 0.12 / 0.10 because these are opt-in now (see
      // HISTORICAL_LAYER_IDS): switching a zoning overlay on deliberately is a
      // good reason to be able to read it. Neutral outlines rather than
      // self-coloured ones so two adjacent zones always separate.
      map.addLayer({
        id: 'historical-zoning-fill', type: 'fill', source: 'historical-zoning',
        layout: { visibility: 'none' },
        paint: { 'fill-color': '#7c3aed', 'fill-opacity': 0.35, 'fill-outline-color': '#5b21b6' },
      });
      map.addLayer({
        id: 'historical-devplan-fill', type: 'fill', source: 'historical-devplan',
        layout: { visibility: 'none' },
        paint: { 'fill-color': '#0d9488', 'fill-opacity': 0.30, 'fill-outline-color': '#115e59' },
      });
      // _sizeBand is stamped in main.js (stampHistoricalSizeChanges) by matching
      // each historical parcel to today's parcel of the same roll: 'major'
      // (|Δ| > 25%) = red, 'minor' (> 5%) = orange, 'gone' (roll no longer
      // exists) = grey, everything else (incl. unmatched) = the default amber.
      const SIZE_LINE_COLOR = ['match', ['get', '_sizeBand'],
        'major', '#dc2626', 'minor', '#ea580c', 'gone', '#6b7280',
        /* same / unknown / absent */ '#b45309'];
      const SIZE_FILL_COLOR = SIZE_LINE_COLOR;
      map.addLayer({
        id: 'historical-parcels-fill', type: 'fill', source: 'historical-parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': SIZE_FILL_COLOR,
          // Tint changed parcels a touch more so they read at a glance.
          //
          // The baseline band covers EVERY parcel in the muni — 17,153 of them
          // in Brandon — so whatever it is set to is a wall-to-wall wash over
          // the whole town, not an accent. At 0.06 it read as "the map has been
          // shaded" rather than as context (Jason, 2026-08-13). Dropped to a
          // near-nothing 0.025 and the changed bands roughly halved with it,
          // which also widens the unchanged→major contrast (2.7× → 4×) so the
          // size-change signal carries better than it did when everything was
          // darker. The dashed amber outline is what marks a parcel historical;
          // this fill only needs to tint the changed ones and stay clickable.
          //
          // Must stay > 0: this layer is the click target behind the historical
          // parcel popup (wireHist below), so unchanged parcels cannot go
          // fill-less without losing their tooltip.
          'fill-opacity': ['match', ['get', '_sizeBand'], 'major', 0.10, 'minor', 0.06, 0.025],
        },
      });
      // Hover target for the as-of roll. Invisible, and on for as long as a
      // snapshot is loaded (setHistoricalData / setHistoricalVisible), not
      // only while the muni-wide Parcels context layer is drawing: with an
      // as-of date in force, hovering anywhere should say which roll that
      // land was THEN, since today's parcel tooltip names today's roll.
      map.addLayer({
        id: 'historical-parcels-hit', type: 'fill', source: 'historical-parcels',
        layout: { visibility: 'none' },
        paint: { 'fill-color': '#000', 'fill-opacity': 0.001 },
      });
      map.addLayer({
        id: 'historical-parcels-line', type: 'line', source: 'historical-parcels',
        layout: { visibility: 'none' },
        paint: {
          'line-color': SIZE_LINE_COLOR,    // amber = historical; red/orange = size-changed
          'line-width': ['match', ['get', '_sizeBand'], 'major', 2.6, 'minor', 2.2, 1.8],
          'line-opacity': 0.95,
          'line-dasharray': [3, 2],
        },
      });
      // ----- PRIOR OUTLINES (parcel change history, weekly) -----
      // Superseded outlines from mb-parcel-history/changes/ (see
      // lib/parcelHistory.js). Two sources, one look:
      //   prior-outlines       the "Prior outlines" overlay: every outline in
      //                        the result munis that was later reshaped or
      //                        retired. Toggle-driven, hidden by default.
      //   sale-prior-outlines  the outline(s) a SALE actually sold as, when
      //                        that is not today's — drawn whenever sales are
      //                        loaded, no toggle, because it is part of the
      //                        answer rather than context.
      // Dashed pink so they never read as the historical compare view's amber.
      map.addSource('prior-outlines', { type: 'geojson', data: emptyFc() });
      map.addSource('sale-prior-outlines', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'prior-outlines-line', type: 'line', source: 'prior-outlines',
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'c'], 'retired', '#7c3aed', '#be185d'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.2, 15, 2.4],
          'line-opacity': 0.9,
          'line-dasharray': [2, 1.5],
        },
      });
      // Invisible wide twins: the hover/click targets. A 1-3 px dashed line is
      // nearly impossible to land a cursor on, so the popups listen here.
      for (const src of ['prior-outlines', 'sale-prior-outlines']) {
        map.addLayer({
          id: `${src}-hit`, type: 'line', source: src,
          layout: { visibility: src === 'prior-outlines' ? 'none' : 'visible' },
          paint: { 'line-color': '#000', 'line-width': 12, 'line-opacity': 0 },
        });
      }
      map.addLayer({
        id: 'sale-prior-outlines-line', type: 'line', source: 'sale-prior-outlines',
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': '#be185d',
          // Ambiguous sales draw thinner: either shape may be the one that sold.
          'line-width': ['match', ['get', '_histState'], 'prior', 3, 2],
          'line-opacity': 0.95,
          'line-dasharray': [2, 1.2],
        },
      });
      // Roll-number labels at each parcel's centroid. Polygon symbol
      // placement uses the polygon's centroid by default (MapLibre falls
      // back to the largest interior anchor point if the centroid is
      // outside the geometry). minzoom 13 keeps the labels from piling
      // on each other at province-wide views while still surfacing roll
      // numbers one step further out than before — appraisers comparing
      // a few neighbouring parcels at zoom 13 can read the rolls without
      // needing to zoom in another step. White halo keeps it legible
      // against either basemap or the parcels' own light-blue fill.
      map.addLayer({
        id: 'muni-parcels-label',
        type: 'symbol',
        // Point source — see comment on the muni-parcels-tiles source above.
        source: 'muni-parcels-tiles',
        'source-layer': 'parcels-labels',
        filter: MUNI_SCOPE_FILTER_NONE,
        minzoom: 13,
        layout: {
          visibility: 'none',
          // _rollDisplay is the .000-stripped form stamped onto each
          // muni-parcels feature in arcgis.js's
          // fetchAllParcelsInMunicipality. Falls back to Roll_No_Txt if
          // the stamp didn't take (older cached responses, edge cases).
          'text-field': ['coalesce', ['get', '_rollDisplay'], ['get', 'Roll_No_Txt'], ''],
          'text-font': ['Open Sans Semibold'],
          // Two-dimensional interpolation: text-size scales by both
          // zoom AND parcel acreage (_acres is stamped on every
          // muni-parcels feature in arcgis.js's
          // fetchAllParcelsInMunicipality).
          // The outer interpolate is over zoom; at each zoom stop the
          // inner interpolate maps acreage to a px size. Net effect:
          //   - tiny urban lots (0.1 ac) get small labels at every
          //     zoom — easier on dense Carman / Steinbach / Selkirk
          //     core grids
          //   - quarter sections (160 ac) and full sections (640 ac)
          //     get larger labels — easier to read in rural townships
          //   - middle-ground rural lots (1-10 ac) sit between.
          // text-allow-overlap:false + text-padding still applies on
          // top, so anything that would still collide gets culled.
          // Acreage breakpoints: 0.1 (urban lot), 1, 10, 80
          // (half-quarter), 640 (section). Stops between zooms 13/14/
          // 17/19 mirror the existing zoom-only ramp's general shape
          // but with per-area variation at each level.
          // The table lives in lib/rollLabelSize.js: the numbered callouts
          // read the same sizes to sit a badge just above the roll number.
          'text-size': rollLabelSizeExpression(),
          // Auto-cull overlapping labels so dense urban grids
          // (Carman, Steinbach core, Selkirk Main St) stay readable
          // while rural townships still show every roll. The earlier
          // allow-overlap:true setting forced every label to render
          // and made dense areas a black soup of stacked numbers.
          //
          // - allow-overlap:false → MapLibre hides any roll-number
          //   that would collide with a label ALREADY IN the collision
          //   index.
          // - ignore-placement:false → each placed roll number puts its
          //   own box INTO that index. This half is what makes roll
          //   numbers cull each other: with ignore-placement:true (as
          //   this layer had until 2026-10-13) no roll number ever
          //   reserved space, so allow-overlap:false had nothing of its
          //   own to collide with and neighbouring narrow lots printed
          //   "115503.500115503" — on screen and in Capture Map alike.
          //   The cost: label layers BELOW this one (placed after it)
          //   that are themselves allow-overlap:false — section grid,
          //   CLI, soil, traffic — now lose to a roll number sitting on
          //   top of them, instead of being overprinted by it. Zoning
          //   and dev-plan labels are allow-overlap:true and unaffected.
          // - text-padding:2 gives a small breathing zone around each
          //   label so the cull triggers a touch earlier than the
          //   strict glyph-bbox would, which reads more pleasant in
          //   medium-density mid-zoom views.
          'text-allow-overlap': false,
          'text-ignore-placement': false,
          'text-padding': 2,
          'symbol-placement': 'point',
        },
        paint: {
          // 75% text opacity + 1.0 px solid white halo — softens the
          // roll number a touch so it reads as a label rather than
          // dominating the parcel cell, while the solid halo still
          // keeps it legible on top of the search-result red fill,
          // MASC/CLI fills, etc.
          'text-color': '#1a1a1a',
          'text-opacity': 0.75,
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.0,
        },
      });

      // Civic-address labels. Renders below the roll number on every
      // parcel that has a real civic address (Property_Address
      // distilled to non-empty via civicAddressOrEmpty in
      // lib/parcelLabelFields.js).
      //
      // History on the filter expression: tried ['all', ['has', key],
      // ['!=', value, '']] and then ['to-boolean', ['get', key]] —
      // both silently dropped every feature on the bundled MapLibre
      // build (no console error, just a non-rendering layer). The
      // legacy filter syntax ['!=', propName, ''] works reliably and
      // is parsed by both the legacy filter path AND the expression
      // path, so it's the safest form.
      //
      // Font matches the roll-number layer (Open Sans Semibold) so
      // the glyph atlas already has every needed character — Open
      // Sans Regular wasn't ALWAYS in the loaded fontstack which
      // would explain a silent non-render on some basemap glyph URLs.
      map.addLayer({
        id: 'muni-parcels-civic-label',
        type: 'symbol',
        // Point source — see comment on the muni-parcels-tiles source above.
        source: 'muni-parcels-tiles',
        'source-layer': 'parcels-labels',
        // Municipality scope AND a non-empty civic address. civicAddressOrEmpty
        // (lib/parcelLabelFields.js) blanks legal-reference entries at build
        // time, so this drops the parcels that have no real address.
        filter: ['all', MUNI_SCOPE_FILTER_NONE, ['!=', ['get', '_civicAddress'], '']],
        minzoom: 16.5,
        layout: {
          visibility: 'none',
          // House number on its own line, street below it ("25" /
          // "JEANNE DR"). A one-line address is wider than a typical
          // 40-50 ft town lot, so neighbours ran together into one
          // unreadable string; stacked, each label is about a third as
          // wide. The break is explicit rather than left to
          // text-max-width, whose line balancing is as happy to give
          // "25 JEANNE" / "DR". A number range stays together:
          // "21A - 21B" / "PROMENADE JEANNE DR", not "21A" / "- 21B ...".
          'text-field': [
            'let', 'a', ['to-string', ['get', '_civicAddress']],
            ['let', 'r', ['index-of', ' - ', ['var', 'a']],
              ['let', 'i', ['index-of', ' ', ['var', 'a'],
                ['case', ['>', ['var', 'r'], 0], ['+', ['var', 'r'], 3], 0]],
                ['case',
                  ['>', ['var', 'i'], 0],
                  ['concat',
                    ['slice', ['var', 'a'], 0, ['var', 'i']],
                    '\n',
                    ['slice', ['var', 'a'], ['+', ['var', 'i'], 1]]],
                  ['var', 'a']]]],
          ],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            16.5, 10,
            18,   12,
            20,   14,
          ],
          // Addresses cull each other: allow-overlap:false hides an
          // address that would collide with a label already placed, and
          // ignore-placement:false puts each placed address into the
          // collision index so the NEXT one can collide with it. Both
          // halves are needed — with ignore-placement:true nothing is
          // ever reserved and the cull never fires. A row of narrow
          // lots shows every second or third address and fills in as
          // you zoom. The text-offset keeps an address clear of its
          // own roll number (placed first, from the layer above), so it
          // only loses to a neighbour's.
          'text-allow-overlap': false,
          'text-ignore-placement': false,
          'text-padding': 2,
          'text-anchor': 'top',
          'text-offset': [0, 1.4],
          'symbol-placement': 'point',
          // Long street names ("PROMENADE JEANNE DR") still wrap.
          'text-max-width': 8,
        },
        paint: {
          'text-color': '#1f2937',
          'text-opacity': 0.92,
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.4,
        },
      });

      // As-of twins of the two label layers above, for the Historical
      // overlay: same placement and sizes, drawn from the loaded snapshot's
      // own parcels (lib/historicalHighlight.js asOfLabelPoints) in the
      // overlay's amber-brown. While a snapshot is loaded they stand in for
      // today's labels (applyParcelLabelVisibility), so a lot consolidated
      // or split since is named as it was on that date.
      map.addSource('historical-labels', { type: 'geojson', data: emptyFc() });
      for (const [from, id] of [['muni-parcels-label', 'historical-parcels-label'],
        ['muni-parcels-civic-label', 'historical-parcels-civic-label']]) {
        const spec = map.getStyle().layers.find((l) => l.id === from);
        if (!spec) continue;
        const { 'source-layer': _sourceLayer, filter: _filter, ...rest } = spec;
        map.addLayer({
          ...rest,
          id,
          source: 'historical-labels',
          ...(from === 'muni-parcels-civic-label' ? { filter: ['!=', ['get', '_civicAddress'], ''] } : {}),
          layout: { ...rest.layout, visibility: 'none' },
          paint: { ...rest.paint, 'text-color': '#92400e' },
        });
      }

      // Dwelling Units (lib/dwellingUnits.js): unit counts per location, from
      // the parcel tiles' own `parcels-du` source-layer. Must follow the
      // source above; an archive built before the layer existed draws nothing.
      addDwellingUnitLayers(map, 'muni-parcels-tiles');

      // Parcel highlight — primary layer, always on. Yellow fill (exact
      // colours/opacity in the parcel-fill / parcel-line paint blocks below)
      // so the selected parcel pops against both the cream street basemap
      // and the dark satellite imagery. Fill opacity is intentionally light
      // so the basemap and any underlying overlay (zoning category, muni
      // parcel fabric) remain readable beneath the highlight; the line
      // stroke does the heavy lifting for parcel boundary visibility.
      // promoteId tells MapLibre to use the OBJECTID property as the
      // feature id at the source level. setFeatureState({source, id})
      // can then key into each parcel by OBJECTID — required by the
      // multi-parcel-sale sibling-highlight which calls setFeatureState
      // for every OBJECTID in `_saleGroupRollIds`. Setting f.id at the
      // GeoJSON-Feature level alone wasn't reliably picked up after
      // tile re-generation, so promoteId is the canonical path.
      // Kept parcels (the sidebar cart, lib/keptParcels.js): magenta
      // outlines that stay on the map while later searches run, so the
      // set can be seen growing. Added BEFORE the search-result layers so
      // the current results draw on top; magenta because no result,
      // subject, category or overlay colour uses it. Fed by setKeptData
      // (main.js), which leaves out kept parcels in the current results.
      map.addSource('kept', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'kept-fill',
        type: 'fill',
        source: 'kept',
        paint: { 'fill-color': KEPT_MAGENTA, 'fill-opacity': 0.12 },
      });
      map.addLayer({
        id: 'kept-line',
        type: 'line',
        source: 'kept',
        layout: { 'line-join': 'round' },
        paint: { 'line-color': KEPT_MAGENTA, 'line-width': 2.5, 'line-dasharray': [2, 1] },
      });

      map.addSource('parcels', { type: 'geojson', data: emptyFc(), promoteId: 'OBJECTID' });
      map.addLayer({
        id: 'parcel-fill',
        type: 'fill',
        source: 'parcels',
        // Yellow highlight (Mat. yellow-A400). Jumps opacity when the
        // feature carries a `groupHover` state — used by the sales-
        // CSV multi-parcel sibling-highlight: hovering one parcel in
        // a group lights up every parcel in the same sale at the same
        // time. Default 0.40 reads cleanly against the dark Esri
        // imagery basemap (yellow blends toward khaki at lower
        // opacities); hover bumps to 0.50 so the lit-up group is
        // unmistakable.
        // Starred parcels (favourites) override the yellow fill with
        // dark-red so the user can spot their chosen comps on the
        // map at a glance, even when zoomed out. The `starred`
        // feature-state is set by main.js after each render (walks
        // favoriteKeys + setFeatureState per matched OBJECTID).
        paint: {
          // The fill does NOT distinguish sale groups — every selected
          // parcel gets the same yellow body. A 30% fill is the worst
          // possible carrier for a subtle colour cue: it dilutes toward
          // whatever is beneath it, so the same hex reads differently over
          // cream basemap, dark tree cover and bare soil, and the group
          // shift ended up looking like an artefact of the imagery rather
          // than a signal. The group cue lives entirely on the outline
          // below, which draws at 75% and stays true.
          //
          // Category colour on a sale, the yellow on everything else
          // (Winnipeg's, 2026-12-01). `coalesce` rather than a mode flag:
          // only sale features carry `_catColor`
          // (lib/saleCategoryColors.js), so a Property Search result keeps
          // the yellow it has always had with no state to keep in sync.
          // The note above still stands for sale GROUPS; the categories are
          // not a subtle cue: three hues measured to separate, with a
          // legend and the popup's Sale Type line naming them.
          'fill-color': PARCEL_FILL_COLOR,
          'fill-opacity': PARCEL_FILL_OPACITY,
        },
      });
      map.addLayer({
        id: 'parcel-line',
        type: 'line',
        source: 'parcels',
        // Bright yellow outline that matches the fill — reads as a
        // single, vivid highlight against both the cream CARTO Streets
        // basemap and the dark Esri Satellite imagery. Width jumps
        // 2.0 → 3.0 px on the groupHover feature-state so a hovered
        // sale-group's parcels still pop visually without changing
        // colour. Starred parcels (favourites) override the yellow
        // with dark-red so chosen comps still stand apart from the
        // rest of the result set.
        //
        // This outline is also the sole marker of a multi-parcel sale
        // group — see the line-color case below. The fill is deliberately
        // identical for grouped and single parcels.
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': [
            'case',
            ['boolean', ['feature-state', 'starred'], false],
            '#8b0000',
            // Multi-parcel sale group (imported sales list, a sales CSV, or
            // rolls joined with + & | in the Roll # field). The ONLY thing
            // that marks a group: same hue as the single-parcel yellow to
            // within 0.1°, just ~17% less bright. Not a second colour — the
            // same colour, a shade down.
            //
            // Darker rather than warmer because the fill above no longer
            // carries the cue, so this thin dashed line is the whole signal,
            // and brightness survives on a 2 px stroke where a small hue
            // shift does not. The border alternates with the black underlay,
            // which gives the eye a fixed reference to read the yellow
            // against — a dimmer yellow reads as dimmer there regardless of
            // what the parcel is sitting on.
            ['>', ['to-number', ['coalesce', ['get', '_saleGroupSize'], 1]], 1],
            '#e6d300',
            '#ffea00',
          ],
          'line-width': [
            'case',
            ['boolean', ['feature-state', 'groupHover'], false],
            3.0,
            2.0,
          ],
          // Dashed outline so the highlight reads as a "selection"
          // rather than competing visually with solid parcel-fabric
          // lines (Roll Layer, zoning boundaries, etc.). Equal dash/gap
          // ([3,3], in line-widths) so the solid black parcel-line-underlay
          // beneath shows through the gaps as equal-length black dashes —
          // an alternating black/yellow "caution-tape" border that stays
          // legible on the pale Voyager basemap where a plain yellow
          // outline washed out.
          'line-dasharray': [3, 3],
          // Border eased to 75% opacity (−25%) so the black/yellow dashes
          // read clearly without dominating the map. Matched on the
          // underlay below so the whole border softens together.
          'line-opacity': 0.75,
        },
      });
      // Solid black under-stroke for the selection outline. Sits directly
      // beneath parcel-line (same width) so the dashed colour on top
      // alternates with black in its gaps. Kept color-agnostic — it backs
      // the yellow result outline, the amber sale-group outline, and the
      // dark-red starred outline alike, giving every highlight a
      // high-contrast black component against washed-out basemap tiles.
      map.addLayer({
        id: 'parcel-line-underlay',
        type: 'line',
        source: 'parcels',
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': '#000000',
          // Match parcel-line's width (incl. the groupHover bump) exactly
          // so the black never peeks out as a casing around the colour.
          'line-width': [
            'case',
            ['boolean', ['feature-state', 'groupHover'], false],
            3.0,
            2.0,
          ],
          // Same 75% opacity as parcel-line so the black backing eases
          // in step with the colour on top.
          'line-opacity': 0.75,
        },
      }, 'parcel-line');
      // Land-cover overlay fill — colours each result parcel by its
      // dominant 2020 land-cover bucket (Cultivated / Pasture / Bush /
      // Wetland / Other). Driven by `_lcColor`, stamped per parcel in
      // main.js from the pre-baked land-cover shards; parcels without a
      // stamp (below the threshold or no land-cover data) draw nothing. Hidden until
      // the Land Cover overlay is turned on. Inserted before parcel-line
      // so the yellow selection outline still reads on top of the colour.
      // Pin for a parcel whose boundary has been withheld — the sale evidence
      // says it changed afterwards, so lib/withheldGeometry.js replaced its
      // polygon with a centroid rather than draw land that didn't sell. The
      // geometry-type filter is what selects them: nothing else in this source
      // is a Point, and the fill/line layers above ignore Points on their own.
      //
      // Amber rather than the result yellow, and solid rather than dashed: it
      // is deliberately NOT the selection idiom, because it is not a selected
      // extent — it is a location standing in for one. White casing keeps it
      // legible on both the pale Voyager basemap and dark satellite imagery.
      map.addLayer({
        id: 'parcel-pin',
        type: 'circle',
        source: 'parcels',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          // Grows with zoom so the pin stays findable when zoomed out over a
          // province-wide result set and precise when zoomed in on one sale.
          'circle-radius': [
            'interpolate', ['linear'], ['zoom'],
            6, 4,
            12, 7,
            16, 9,
          ],
          'circle-color': [
            'case',
            ['boolean', ['feature-state', 'starred'], false],
            '#8b0000',
            '#b45309',
          ],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
          // Matches the parcel outline's easing so the pin sits at the same
          // visual weight as the highlights around it.
          'circle-opacity': 0.9,
          'circle-stroke-opacity': 0.9,
        },
      });
      map.addLayer({
        id: 'landcover-fill',
        type: 'fill',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_lcColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_lcColor'], 0.6, 0],
        },
      }, 'parcel-line');
      // Crop-history fill for result parcels — `_lfColor` is stamped in
      // main.js's stampLandfacts pass alongside `_landfacts`.
      map.addLayer({
        id: 'landfacts-fill',
        type: 'fill',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_lfColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_lfColor'], 0.6, 0],
        },
      }, 'parcel-line');

      // Water-influence overlay fill — colours each result parcel by its
      // waterfront classification. Driven by `_waterColor`, stamped per parcel
      // in main.js from the pre-baked water shards (lib/water.js owns the
      // palette). One blue ramp, DARK = strongest influence: frontage takes the
      // dark half (Direct / Waterfront / Reserve separated), near-water the
      // light half (Road separated / Corridor blocked). A lot fronting the Red River and a lot across the
      // road from it are not comparable, and the map has to show that at a
      // glance — keep the two groups visibly apart if the palette is retuned.
      //
      // Higher opacity than the land-cover fill (0.7 vs 0.6): this paints a
      // sparse subset — 12% of parcels province-wide — rather than a
      // wall-to-wall choropleth, so individual parcels need to carry.
      map.addLayer({
        id: 'water-fill',
        type: 'fill',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_waterColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_waterColor'], 0.7, 0],
        },
      }, 'parcel-line');
      // Outline in the same colour. Added with NO beforeId, so it sits ABOVE
      // `parcel-line` rather than beneath it — deliberately, and this is what
      // makes the overlay legible.
      //
      // `parcel-line` is a bright yellow (#ffea00 at 0.75) selection outline.
      // On the narrow lakefront lots this feature is most useful for, that
      // outline covers nearly the whole parcel at town-wide zoom, so the water
      // fill underneath was invisible and the map still read as yellow. Drawing
      // the water colour on top means a waterfront parcel reads as waterfront
      // at the zoom people actually browse at; the yellow returns as soon as
      // the overlay is switched off. Still below the numbering callouts, which
      // are added after this point and must stay on top.
      map.addLayer({
        id: 'water-outline',
        type: 'line',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'line-color': ['coalesce', ['get', '_waterColor'], 'rgba(0,0,0,0)'],
          'line-width': ['case', ['has', '_waterColor'], 2.2, 0],
          'line-opacity': 0.95,
        },
      });

      // Changes-only highlight — amber fill + outline on each result parcel
      // that carries a zoning or dev-plan amendment. Driven by `_changesText`,
      // the per-parcel stamp main.js's enrichOverlays writes for the Changes
      // column (null when nothing is amended), so the map can never disagree
      // with the grid about which parcels changed. Same fill-below /
      // outline-above arrangement as the water overlay, for the same reason:
      // the yellow selection outline swallows narrow lots at browsing zoom.
      map.addLayer({
        id: 'changes-fill',
        type: 'fill',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': CHANGES_HIGHLIGHT_COLOR,
          'fill-opacity': ['case', ['to-boolean', ['get', '_changesText']], 0.55, 0],
        },
      }, 'parcel-line');
      map.addLayer({
        id: 'changes-outline',
        type: 'line',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'line-color': CHANGES_HIGHLIGHT_COLOR,
          'line-width': ['case', ['to-boolean', ['get', '_changesText']], 2.4, 0],
          'line-opacity': 0.95,
        },
      });

      // Multi-family new-construction overlay — colours each result parcel by
      // the year an apartment-scale building landed on the assessment roll (or
      // by its current unit count). Driven by `_mfnbColor`, stamped per parcel
      // in main.js from the mf-newbuild shards; lib/mfNewbuild.js owns the two
      // palettes.
      //
      // Sparser than the water overlay by an order of magnitude — about 600
      // rolls province-wide — so it gets the same fill-plus-outline treatment
      // and for a stronger version of the same reason: a single flagged
      // apartment block in a town of 4,000 parcels has to be findable without
      // knowing where to look. The outline is added with NO beforeId so it
      // sits above `parcel-line`, matching water-outline; see the note there
      // for why that ordering is deliberate.
      map.addLayer({
        id: 'mfnb-fill',
        type: 'fill',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_mfnbColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_mfnbColor'], 0.7, 0],
        },
      }, 'parcel-line');
      map.addLayer({
        id: 'mfnb-outline',
        type: 'line',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'line-color': ['coalesce', ['get', '_mfnbColor'], 'rgba(0,0,0,0)'],
          'line-width': ['case', ['has', '_mfnbColor'], 2.2, 0],
          'line-opacity': 0.95,
        },
      });

      // Standing multi-family inventory — every qualifying roll at or above
      // the user's dwelling-unit threshold, coloured on the same unit ramp the
      // New Multi-Family "Units" view uses. Driven by `_mfInvColor`.
      map.addLayer({
        id: 'mfinv-fill',
        type: 'fill',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_mfInvColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_mfInvColor'], 0.7, 0],
        },
      }, 'parcel-line');
      map.addLayer({
        id: 'mfinv-outline',
        type: 'line',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'line-color': ['coalesce', ['get', '_mfInvColor'], 'rgba(0,0,0,0)'],
          'line-width': ['case', ['has', '_mfInvColor'], 2.2, 0],
          'line-opacity': 0.95,
        },
      });
      map.addLayer(duLabelLayer('du-label', 'parcels'));

      // New condo developments — colours each result parcel by its
      // development's type (row housing / apartment / mixed / not typed) or by
      // when it first landed on the roll. Driven by `_condoColor`, stamped in
      // main.js from the condo-dev shards; lib/condoDev.js owns both palettes.
      //
      // Fill plus outline for the same reason as mfnb: a development is a
      // handful of small condo parcels and has to be findable at town-wide
      // zoom. Outline added with NO beforeId so it sits above `parcel-line`.
      map.addLayer({
        id: 'condodev-fill',
        type: 'fill',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['coalesce', ['get', '_condoColor'], 'rgba(0,0,0,0)'],
          'fill-opacity': ['case', ['has', '_condoColor'], 0.7, 0],
        },
      }, 'parcel-line');
      map.addLayer({
        id: 'condodev-outline',
        type: 'line',
        source: 'parcels',
        layout: { visibility: 'none' },
        paint: {
          'line-color': ['coalesce', ['get', '_condoColor'], 'rgba(0,0,0,0)'],
          'line-width': ['case', ['has', '_condoColor'], 2.2, 0],
          'line-opacity': 0.95,
        },
      });
      // One point per condo plan, carrying that development's unit count —
      // its own source rather than a filter over the parcels, because the
      // thing being labelled is the project and the project has no polygon.
      // Filled by setCondoDuLabelData() from main.js.
      map.addSource('condo-du-labels', { type: 'geojson', data: emptyFc() });
      map.addLayer(condoDuLabelLayer('condo-du-label', 'condo-du-labels'));

      // ---- Parcel dimensions (side lengths in feet) ------------------
      // One Point per side of each result parcel at the side's middle
      // (lib/parcelDimensions.js), rotated along it. Points rather than the
      // sides themselves because the GeoJSON source cuts lines at tile
      // edges and line placement labels every piece: a side crossing a
      // tile edge printed its length twice. Styled like the Winnipeg app's
      // dimensions (20 px blue, heavy halo). Below z16 a side is labelled
      // only when it is long enough on screen to hold its label, so a whole
      // quarter section on screen (z14) shows its sides while a town's 50 ft
      // lots wait for lot scale as before (Jason, 2026-10-29: Hanover 106425
      // showed nothing until zoomed past the whole parcel). minzoom still
      // keeps a muni-wide result set from placing labels at province zoom.
      // GL rather than DOM so Generate Map's canvas capture has it.
      map.addSource('parcel-dims', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'parcel-dims-text',
        type: 'symbol',
        source: 'parcel-dims',
        minzoom: DIMS_MIN_ZOOM,
        filter: dimsSideFilter(),
        layout: {
          visibility: 'none',
          'text-field': ['get', 'label'],
          'text-font': ['Open Sans Semibold'],
          // Grows with zoom so a block of lots at z16 is not a wall of text,
          // reaching the Winnipeg app's 20 px at lot scale.
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 12, 16, 13, 17, 17, 18, 20],
          'text-rotate': ['get', 'rot'],
          'text-rotation-alignment': 'map',
          'text-pitch-alignment': 'map',
          'text-padding': 1,
        },
        paint: {
          'text-color': '#1d4ed8',
          'text-halo-color': '#ffffff',
          'text-halo-width': 2.8,
        },
      });

      // ---- Parcel numbering (leader-line callouts) -------------------
      // When a multi-parcel result set is numbered (main.js stamps a
      // stable 1..N `_seq` per parcel, sorted by municipality then
      // Roll #), each parcel gets a numbered badge offset from its
      // centroid with a thin leader line pointing back to it. Result
      // parcels are often tiny shapes, so a number drawn INSIDE the
      // polygon would shrink below readable size — the callout keeps the
      // badge a constant screen size no matter the parcel or the zoom.
      //
      // Everything here is GL (not HTML markers) on purpose: the
      // "Generate Map" / snapshot exports read the WebGL canvas
      // (map.getCanvas()), and DOM markers wouldn't be captured — GL
      // layers are. The leader geometry is screen-space: the badge sits
      // a pixel offset from the centroid, re-projected on every camera
      // move (see the 'move' handler + repositionParcelNumbers) so the
      // offset stays constant in pixels rather than growing with zoom.
      // That offset is per-badge, not shared — parcels close together on
      // screen would otherwise stack their badges on the same spot, so
      // lib/calloutPlacement.js bumps the crowded ones outward to clear
      // space and the leader lines keep each number tied to its parcel.
      //
      //   parcel-num-anchors — Point at the centroid of each parcel drawn
      //                        as a callout (drives the on-parcel dot; an
      //                        inline badge has none, so recomputed on move).
      //   parcel-num-leaders — LineString centroid→badge (recomputed on move).
      //   parcel-num-labels  — Point at the badge position (recomputed on move).
      map.addSource('parcel-num-anchors', { type: 'geojson', data: emptyFc() });
      map.addSource('parcel-num-leaders', { type: 'geojson', data: emptyFc() });
      map.addSource('parcel-num-labels',  { type: 'geojson', data: emptyFc() });
      // Per-map numbering state so the visible map and the offscreen
      // export map (initMap runs for both) never share anchors. The
      // export map never calls setParcelNumberData, so its state stays
      // empty and the 'move' handler no-ops there.
      map._parcelNumbers = {
        anchors: [],       // [{ key, lng, lat, seq, seqStr, radius }]
        visible: false,
        rafPending: false,
        // key -> candidate slot chosen by the last de-confliction pass.
        // Carried across frames so a bumped badge stays put while its
        // slot holds up, instead of re-shuffling on every camera nudge.
        slots: new Map(),
      };
      // Leader casing (white, wider) under a dark hairline so the line
      // reads on both the cream streets basemap and the dark satellite
      // imagery.
      map.addLayer({
        id: 'parcel-num-leader-casing',
        type: 'line',
        source: 'parcel-num-leaders',
        layout: { visibility: 'none', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 3, 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: 'parcel-num-leader',
        type: 'line',
        source: 'parcel-num-leaders',
        layout: { visibility: 'none', 'line-cap': 'round' },
        paint: { 'line-color': PARCEL_NUM_COLOR, 'line-width': 1.4 },
      });
      // Small dot on the parcel itself — the leader's anchor end, so a
      // tiny parcel is unmistakably tagged even when its badge is offset
      // away from it.
      map.addLayer({
        id: 'parcel-num-anchor-dot',
        type: 'circle',
        source: 'parcel-num-anchors',
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': 3,
          'circle-color': PARCEL_NUM_COLOR,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.25,
        },
      });
      // Numbered badge — a filled red disc (RGB 149,18,30) with a white
      // number, ringed white so it reads on both the light streets
      // basemap and the dark satellite imagery. Grows a little for 2-
      // and 3-digit numbers.
      //
      // These radii and the stroke width are mirrored by badgeRadius() in
      // lib/calloutPlacement.js, which decides whether two callouts are
      // judged to collide — resize the badge here and you MUST resize it
      // there, or the de-confliction pass will measure the wrong disc.
      map.addLayer({
        id: 'parcel-num-badge',
        type: 'circle',
        source: 'parcel-num-labels',
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': ['step', ['length', ['to-string', ['get', '_seq']]], 11, 2, 12.65, 3, 14.85],
          'circle-color': PARCEL_NUM_COLOR,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.2,
        },
      });
      map.addLayer({
        id: 'parcel-num-text',
        type: 'symbol',
        source: 'parcel-num-labels',
        layout: {
          visibility: 'none',
          'text-field': ['get', '_seqStr'],
          'text-font': ['Open Sans Semibold'],
          'text-size': 14.3,
          // Numbers must always draw — never cull a callout as a
          // colliding label. The leader lines disambiguate any overlap.
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': PARCEL_NUM_COLOR,
          'text-halo-width': 0.6,
        },
      });
      // Keep the badge offset in pixels constant across zoom levels by
      // re-projecting the leader + label positions whenever the camera
      // moves. rAF-throttled and gated on visibility so it costs nothing
      // when numbering is off (the common case).
      map.on('move', () => {
        const st = map._parcelNumbers;
        if (!st || !st.visible || st.anchors.length === 0 || st.rafPending) return;
        st.rafPending = true;
        requestAnimationFrame(() => {
          st.rafPending = false;
          repositionParcelNumbers(map);
        });
      });

      // Subject parcel — separate source/layers from the result set so
      // the highlight stands out against the yellow sale parcels.
      // Stacked AFTER parcel-line so the outline reads on top
      // even when the subject is also one of the sales (rare but
      // possible — the subject may legitimately be a recent comp).
      // RED, not blue (Winnipeg's, Jason 2026-12-01): red is the usual
      // subject colour in an appraisal exhibit and the Addenda Pack already
      // draws the subject's perimeter in it. A light wash, a white halo
      // under the line so it holds on the aerials, and a marker
      // (subject-point, below) because at regional zoom the outline is a
      // sliver.
      // Sale dots (lib/salePoints.js). At province or region zoom a sale's
      // parcel is under a pixel wide, so the same sales are also drawn as
      // circles in their category colour. Dots and shapes are the same
      // sales, so the dots fade out over z12-14 as the polygons become
      // readable: opacity, not a zoom cut-off, so it is a crossfade. Under
      // the subject layers, so the subject marker stays on top.
      map.addSource('sales-points', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'sales-points-circle',
        type: 'circle',
        source: 'sales-points',
        paint: {
          'circle-color': ['coalesce', ['get', '_catColor'], '#8c8c8c'],
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 3, 9, 4, 12, 5.5, 14, 6.5],
          'circle-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.9, 14, 0],
          // The white ring keeps two adjacent dots readable as two.
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 12, 1.2],
          'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.9, 14, 0],
        },
      });

      map.addSource('subject', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'subject-fill',
        type: 'fill',
        source: 'subject',
        paint: {
          'fill-color': SUBJECT_RED,
          'fill-opacity': 0.14,
        },
      });
      map.addLayer({
        id: 'subject-line-halo',
        type: 'line',
        source: 'subject',
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': 6.5,
          'line-opacity': 0.9,
        },
      });
      map.addLayer({
        id: 'subject-line',
        type: 'line',
        source: 'subject',
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': SUBJECT_RED,
          'line-width': 3.5,
        },
      });
      // Subject marker: a red dot and a "Subject" tag at the parcel's
      // middle, visible at every zoom. Fed by setSubjectData, which also
      // lifts it to the top of the stack so sale pins never cover it.
      map.addSource('subject-point', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'subject-point-circle',
        type: 'circle',
        source: 'subject-point',
        paint: {
          'circle-radius': 7,
          'circle-color': SUBJECT_RED,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });
      map.addLayer({
        id: 'subject-point-label',
        type: 'symbol',
        source: 'subject-point',
        layout: {
          'text-field': 'Subject',
          'text-font': ['Open Sans Semibold'],
          'text-size': 13,
          'text-anchor': 'bottom',
          'text-offset': [0, -0.9],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': SUBJECT_RED,
          'text-halo-color': '#ffffff',
          'text-halo-width': 2,
        },
      });
      // Subject-distance ring — a dashed red circle of the user-typed
      // Max Distance value, centered on the subject's centroid. Gives
      // the radius filter a visual reference so it's obvious why a
      // sale near the edge of the filter passed or failed. The fill is
      // very translucent so it doesn't obscure parcels or basemap
      // detail; the dashed line carries the visual weight.
      map.addSource('subject-radius', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'subject-radius-fill',
        type: 'fill',
        source: 'subject-radius',
        paint: { 'fill-color': SUBJECT_RED, 'fill-opacity': 0.04 },
      });
      map.addLayer({
        id: 'subject-radius-line',
        type: 'line',
        source: 'subject-radius',
        paint: {
          'line-color': SUBJECT_RED,
          'line-width': 2,
          'line-dasharray': [4, 3],
          'line-opacity': 0.75,
        },
      });
      // Route planner overlays — start-point marker, ordered-stop
      // pins (with rank label), and the driving-route polyline. All
      // hidden until the route panel populates them.
      map.addSource('route-start', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'route-start-pt',
        type: 'circle',
        source: 'route-start',
        paint: {
          'circle-radius': 8,
          'circle-color': '#16a34a',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      });
      map.addLayer({
        id: 'route-start-label',
        type: 'symbol',
        source: 'route-start',
        layout: {
          'text-field': 'Start',
          'text-font': ['Open Sans Semibold'],
          'text-size': 12,
          'text-offset': [0, 1.2],
          'text-anchor': 'top',
          'text-allow-overlap': true,
        },
        paint: {
          'text-color': '#0f172a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.6,
        },
      });
      map.addSource('route-line', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'route-line-stroke',
        type: 'line',
        source: 'route-line',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#1d4ed8',
          'line-width': 4,
          'line-opacity': 0.85,
        },
      });
      map.addSource('route-stops', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'route-stop-pt',
        type: 'circle',
        source: 'route-stops',
        paint: {
          'circle-radius': 11,
          'circle-color': '#1d4ed8',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      });
      map.addLayer({
        id: 'route-stop-rank',
        type: 'symbol',
        source: 'route-stops',
        layout: {
          // `rank` is the 1-based visit order stamped by setRouteData().
          'text-field': ['to-string', ['get', 'rank']],
          // Same stack as muni-parcels-label, and for the same reason: the
          // glyph endpoint in BASEMAP_STYLE 404s on "Open Sans Bold". That
          // 404 fails the whole route-stops tile in the worker, so the badge
          // AND the circle under it vanish — see fontStacks.test.js.
          'text-font': ['Open Sans Semibold'],
          'text-size': 12,
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: { 'text-color': '#ffffff' },
      });
      // The locator pins (setResultPin): a Google-style pin standing in
      // for the parcel found, or for each group of them, so it still reads at muni or
      // province zoom. A GL symbol rather than a maplibregl.Marker so
      // Generate Map (a canvas copy) captures it, as it does the callouts.
      // The subject's perimeter on the Addenda Pack zoning map
      // (setSubjectPerimeter): red over a white halo so it reads on every
      // zone colour, with the Locator pin above it (Jason, 2026-11-17).
      // Inserted under the number callouts, so a numbered parcel's badge
      // and leader sit on top of the red line (Winnipeg's, 2026-11-30).
      const perimeterBefore = map.getLayer('parcel-num-leader-casing') ? 'parcel-num-leader-casing' : undefined;
      map.addSource('subject-perimeter', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'subject-perimeter-halo', type: 'line', source: 'subject-perimeter',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 3.5, 'line-opacity': 0.95 },
      }, perimeterBefore);
      map.addLayer({
        id: 'subject-perimeter-line', type: 'line', source: 'subject-perimeter',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': SUBJECT_RED, 'line-width': 1.5 },
      }, perimeterBefore);
      map.addImage('result-pin', resultPinImage(), { pixelRatio: 2 });
      map.addSource('result-pin', { type: 'geojson', data: emptyFc() });
      map.addLayer({
        id: 'result-pin', type: 'symbol', source: 'result-pin',
        layout: {
          'icon-image': 'result-pin',
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
      // Area-selection shapes draw above everything a filter can act
      // on — the user just drew them, they must never hide under a
      // fill. Sources + fill/line/label + dashed preview.
      addShapeLayers(map);
      // MASC label overlay is intentionally above the parcel/roll-fabric
      // layers so the rating letter stays visible when the user turns
      // MASC on after a parcel search.
      map.addLayer({
        id: 'masc-label',
        type: 'symbol',
        source: 'masc',
        minzoom: MASC_RATING_LABEL_MIN_ZOOM,
        layout: {
          visibility: 'none',
          'text-field': ['coalesce', ['get', 'ratings'], ['get', 'rating'], ''],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            13, 12,
            16, 15,
            18, 17,
          ],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
          'symbol-placement': 'point',
        },
        paint: {
          'text-color': '#1a1a1a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      });
      map.addLayer({
        id: 'masc-risk-area-label',
        type: 'symbol',
        source: 'masc-risk-areas',
        minzoom: 6,
        layout: {
          visibility: 'none',
          'text-field': ['concat', 'Risk ', ['to-string', ['get', 'Risk_Area']]],
          'text-font': ['Open Sans Semibold'],
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            6, 11,
            10, 14,
            14, 18,
          ],
          // ignore-placement:true means these labels never cull EACH
          // OTHER (none enters the collision index) — harmless here: 15
          // province-sized areas whose labels never meet. Kept true so
          // a risk label doesn't knock out basemap place names placed
          // after it.
          'text-allow-overlap': false,
          'text-ignore-placement': true,
          'symbol-placement': 'point',
        },
        paint: {
          'text-color': '#111827',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.8,
        },
      });

      // Section-township grid labels and Roll Layer roll-number
      // labels always render on top of every other overlay (parcels,
      // MASC, CLI, etc). Layers in MapLibre stack in addLayer() order,
      // so we re-anchor both to the top once every other layer has
      // been registered. moveLayer() with no `before` arg moves to
      // the very top — the LAST call wins, so muni-parcels-label
      // ends up above survey-grid-label. Both are text-only with
      // halos, so where they coincide the roll number reads on top
      // without occluding the section grid significantly.
      // Esri reference overlays (road / place names) added in
      // BASEMAP_STYLE sit at the bottom of the layer stack by default
      // — which means every data overlay (zoning, MASC, CLI, Roll
      // Layer fill) would paint over them. Move them above the data
      // fills so road names stay visible in Satellite mode, then the
      // subject-radius and label layers below land on top of them
      // (with their halos / dashed strokes, those still read cleanly).
      // WALLAS water-rights layers were registered next to the MASC
      // overlays, which put them underneath the Roll Layer fabric, the
      // soil/CLI fills and the search-result parcels — everything added
      // after them. Since a muni-scoped search auto-enables the parcel
      // fabric, the layer you just switched on could end up buried under
      // things you didn't. Re-anchor them directly beneath 'parcel-fill'
      // so they sit above every other overlay but still below the yellow
      // search highlight and the parcel-number callouts, which have to
      // stay readable. Moving each one before the same reference layer
      // preserves the order they're listed in here.
      for (const id of [
        'wallas-irrigation-fill', 'wallas-irrigation-line',
        'wallas-tile-fill', 'wallas-tile-line',
        'wallas-tile-network-line', 'wallas-tile-outlet-point',
        'wallas-tile-label', ...RURAL_LAYER_IDS,
      ]) {
        if (map.getLayer(id) && map.getLayer('parcel-fill')) {
          map.moveLayer(id, 'parcel-fill');
        }
      }

      if (map.getLayer('esri-transportation'))       map.moveLayer('esri-transportation');
      if (map.getLayer('esri-reference'))            map.moveLayer('esri-reference');
      if (map.getLayer('nrcan-transportation-labels')) map.moveLayer('nrcan-transportation-labels');
      if (map.getLayer('subject-radius-fill'))       map.moveLayer('subject-radius-fill');
      if (map.getLayer('subject-radius-line'))       map.moveLayer('subject-radius-line');
      if (map.getLayer('survey-grid-label'))         map.moveLayer('survey-grid-label');
      if (map.getLayer('section-grid-tiles-label'))  map.moveLayer('section-grid-tiles-label');
      if (map.getLayer('muni-parcels-civic-label'))  map.moveLayer('muni-parcels-civic-label');
      if (map.getLayer('muni-parcels-label'))        map.moveLayer('muni-parcels-label');
      if (map.getLayer('historical-parcels-civic-label')) map.moveLayer('historical-parcels-civic-label');
      if (map.getLayer('historical-parcels-label'))  map.moveLayer('historical-parcels-label');
      // Multi-family unit counts go above the roll numbers: while that overlay
      // is on, "how many units" is the question being asked of the map, and a
      // count hidden behind a roll number would be the one number you turned
      // the layer on to read.
      if (map.getLayer('muni-parcels-du-label')) map.moveLayer('muni-parcels-du-label');
      if (map.getLayer('du-label'))             map.moveLayer('du-label');
      if (map.getLayer('condo-du-label'))       map.moveLayer('condo-du-label');
      // Side dimensions ride above the roll-number labels (they were asked
      // for) and below the number callouts, which must always read.
      if (map.getLayer('parcel-dims-text')) map.moveLayer('parcel-dims-text');
      // Parcel-number callouts ride ABOVE the roll-number labels — the
      // whole point is that the number is the thing you can always read.
      // Order within the group: casing → leader → dot → badge → text,
      // so the badge disc covers the leader's far end and the number
      // reads on top of the badge.
      for (const id of [
        'parcel-num-leader-casing', 'parcel-num-leader', 'parcel-num-anchor-dot',
        'parcel-num-badge', 'parcel-num-text',
      ]) {
        if (map.getLayer(id)) map.moveLayer(id);
      }

      // Hover popup — works on every layer that's currently visible. Text
      // composed from whichever layer was hit (parcels take priority).
      // maxWidth 760 px keeps the 2-column parcel popup layout from
      // wrapping the per-soil "Land features" sub-lines (slope / stones
      // / salinity / etc.) — see parcelHtml + .parcel-popup-2col CSS.
      // Single-column popups still constrain via CSS.
      // offset: a little clear of the pointer, so the pointer is not already
      // inside the reach margin the moment the popup appears (which is what
      // let it cling to the wrong parcel; see reachHold).
      const popup = new maplibregl.Popup({ className: 'hover-popup', closeButton: false, closeOnClick: false, maxWidth: '760px', offset: 12 });
      // Soil-under-cursor hover popup, anchored to open BELOW the
      // cursor (anchor='top' = top edge of the popup at lngLat). The
      // main hover popup above (for parcels / subject / zoning /
      // devplan) opens ABOVE the cursor with the default anchor —
      // splitting the two means hovering a muni-parcel with the CLI
      // overlay on shows muni info above the cursor and the soil
      // breakdown below, stacked instead of overlapping. The popup
      // is kept narrow (340 px) so the descriptor block reads as a
      // single column. Offset 14 px keeps the popup's tip clear of
      // the cursor icon itself.
      const cliHoverPopup = new maplibregl.Popup({ className: 'hover-popup',
        closeButton: false,
        closeOnClick: false,
        maxWidth: '340px',
        anchor: 'top',
        offset: 14,
      });
      // Sales-CSV multi-parcel sibling highlight. When the cursor sits
      // on a parcel that's part of a multi-parcel sale (its
      // _saleGroupRollIds property carries the OBJECTIDs of every
      // sibling), set feature-state groupHover:true on every sibling
      // so the paint expression bumps the fill opacity + outline
      // width on all of them at once. Cleared as the cursor moves
      // off the layer.
      let activeGroupOids = [];
      const clearGroupHover = () => {
        for (const oid of activeGroupOids) {
          map.setFeatureState({ source: 'parcels', id: oid }, { groupHover: false });
        }
        activeGroupOids = [];
      };
      const setGroupHover = (oids) => {
        if (!Array.isArray(oids) || oids.length === 0) {
          clearGroupHover();
          return;
        }
        // No-op if the same group is already lit.
        if (activeGroupOids.length === oids.length
            && activeGroupOids.every((v, i) => v === oids[i])) return;
        clearGroupHover();
        for (const oid of oids) {
          if (oid == null) continue;
          map.setFeatureState({ source: 'parcels', id: oid }, { groupHover: true });
          activeGroupOids.push(oid);
        }
      };
      // Expose for runtime debugging — call window.__setGroupHover([oid1, oid2])
      // to manually verify the feature-state path independent of the hover handler.
      window.__setGroupHover = setGroupHover;
      window.__clearGroupHover = clearGroupHover;

      // Single funnel for the hover cursor, used by every layer that
      // turns the pointer into a hand. While the measurement panel is
      // open the request is dropped: mapbox-gl-draw sets its crosshair
      // through a CSS class on the canvas, and an inline style — which
      // is what these handlers write — beats a class every time, so a
      // hover over any clickable overlay would otherwise steal the
      // crosshair mid-measurement.
      const setHoverCursor = (cursor) => {
        map.getCanvas().style.cursor = isMeasuring() ? '' : cursor;
      };

      // The parcel hover popups are reachable (lib/reachableHover.js,
      // Jason 2026-11-05, ported from Winnipeg): they hold still while the
      // pointer heads for them and linger 1 s after it leaves, so the
      // links in them (MAO roll link, Copy Roll, GPS, N1, Jump to list)
      // can be clicked. muniHover is the Assessment Parcels layer's popup,
      // created below; the two hand over to each other further down.
      const mainHover = createReachableHover(map, popup);
      // Search-result (and subject) parcels within RESULT_SNAP_PX of a
      // canvas point — "under the pointer" for hover purposes.
      const RESULT_SNAP_PX = 6;
      const NON_RESULT_DWELL_MS = 300;
      const resultHitsNear = (pt) => {
        const layers = parcelHitLayers(map);
        if (map.getLayer('subject-fill')) layers.push('subject-fill');
        if (!layers.length) return [];
        return map.queryRenderedFeatures(
          [[pt.x - RESULT_SNAP_PX, pt.y - RESULT_SNAP_PX], [pt.x + RESULT_SNAP_PX, pt.y + RESULT_SNAP_PX]],
          { layers },
        );
      };
      // Results first (Winnipeg's, Jason 2026-12-01): while a search
      // result's popup is up, whatever else the pointer lands on (a fabric
      // parcel, a bare zoning polygon) has to stay under it for
      // NON_RESULT_DWELL_MS before it takes the popup's place, so brushing
      // a neighbour's edge no longer swaps the parcel you were reading.
      // Result-to-result and anything-to-result stay instant. One slot per
      // handler ('main' = this popup's zoning / dev-plan block, 'muni' =
      // the Assessment Parcels popup): both see every move, with different
      // keys, and must not restart each other's clock. When a dwell runs
      // out the result's popup goes and the move is replayed, so both
      // handlers then take their ordinary path.
      const dwell = { main: { timer: null, key: null }, muni: { timer: null, key: null } };
      const clearDwell = (slot) => {
        const d = dwell[slot];
        if (d.timer) clearTimeout(d.timer);
        d.timer = null;
        d.key = null;
      };
      /** True while `key` still has to wait out the dwell. */
      const awaitDwell = (slot, key, e) => {
        if (!mainHover.current()?.fit) { clearDwell(slot); return false; }
        const d = dwell[slot];
        if (d.key !== key) {
          clearDwell(slot);
          d.key = key;
          d.timer = setTimeout(() => {
            clearDwell('main');
            clearDwell('muni');
            mainHover.hide();
            map.fire('mousemove', { point: e.point, lngLat: e.lngLat, originalEvent: e.originalEvent });
          }, NON_RESULT_DWELL_MS);
        }
        return true;
      };
      // Everything a hover leaves behind, undone in one place: the
      // tooltips, the pointer cursor and the sale-group highlight. For
      // the measurement / drawing tools taking over the pointer.
      const clearHover = () => {
        mainHover.hide();
        cliHoverPopup.remove();
        setHoverCursor('');
        clearGroupHover();
      };
      // An empty hit-test: the cursor and highlight go at once, the
      // parcel popup lingers (or holds, if the pointer is on its way).
      const releaseHover = (pt) => {
        clearDwell('main');
        mainHover.hoverTo(null, pt);
        cliHoverPopup.remove();
        setHoverCursor('');
        clearGroupHover();
      };

      // The as-of parcel under a point while a Historical snapshot is loaded,
      // or null. With an as-of date in force the hover is ONE box, the
      // historical parcel's (wired further down): today's parcel tooltips
      // stand down over it rather than stacking a second box naming today's
      // roll beside it (Jason, 2026-12-02).
      const asOfParcelAt = (point) => {
        if (!map.getLayer('historical-parcels-hit')
            || map.getLayoutProperty('historical-parcels-hit', 'visibility') !== 'visible') return null;
        return map.queryRenderedFeatures(point, { layers: ['historical-parcels-hit'] })[0] || null;
      };

      map.on('mousemove', (e) => {
        if (!map.isStyleLoaded()) return;
        if (asOfParcelAt(e.point)) {
          clearDwell('main');
          clearHover();
          clearGroupHover();
          return;
        }
        // The measurement tool owns the pointer while its panel is open:
        // every click is placing a vertex, and a tooltip tracking the
        // cursor sits over the very point being aimed at. Stand the hover
        // down for the duration — this also clears a popup left showing
        // when the panel opened, on the first move after it opens, and
        // keeps the pointer cursor out of draw's crosshair.
        if (hoverStoodDown()) {
          clearHover();
          return;
        }
        const visibleLayers = parcelHitLayers(map);
        // Subject parcel is on a separate source/layer — include its
        // fill in the hit-test so hovering the subject also pops a
        // tooltip (with the "Subject parcel" header via _isSubject).
        if (map.getLayer('subject-fill')) visibleLayers.push('subject-fill');
        if (map.getLayoutProperty('zoning-fill', 'visibility') === 'visible') visibleLayers.push('zoning-fill');
        if (map.getLayoutProperty('devplan-fill', 'visibility') === 'visible') visibleLayers.push('devplan-fill');
        // CLI overlay (cli-agr-fill) gets queried too so the bare-CLI
        // hover branch can fire from this same handler without a
        // second popup instance competing. Only added when the layer
        // is visible — same gating as the other conditional layers.
        if (map.getLayer('cli-agr-fill') &&
            map.getLayoutProperty('cli-agr-fill', 'visibility') === 'visible') {
          visibleLayers.push('cli-agr-fill');
        }
        let hits = map.queryRenderedFeatures(e.point, { layers: visibleLayers });
        // Snap: no search result right under the pointer, but one within
        // RESULT_SNAP_PX: that one wins over whatever background parcel the
        // pointer has just strayed onto.
        if (!hits.some((h) => isParcelHit(h) || h.layer.id === 'subject-fill')) {
          const near = resultHitsNear(e.point);
          if (near.length) hits = [near[0], ...hits];
        }
        if (!hits.length) {
          releaseHover(e.point);
          return;
        }
        // Light up parcels that are part of a sale group on hover —
        // single-parcel sales get their one parcel highlighted, multi-
        // parcel sales get every sibling lit at once. Non-sales searches
        // skip this (no _saleGroupRollIds stamped).
        const parcelHit = hits.find(isParcelHit);
        const oids = readSaleGroupOids(parcelHit?.properties);
        // Always-on diagnostic snapshot — readable as window.__lastHover
        // from the devtools console without flipping a flag. Lets the
        // user verify the multi-parcel-sale sibling-highlight pipeline
        // is wired up correctly even when the visual state change isn't
        // obvious (e.g. small-area parcels where the opacity bump is
        // hard to see). Set window.__hoverDebug = true to also stream
        // each hover to the console.
        window.__lastHover = {
          featureId: parcelHit?.id,
          featureIdType: typeof parcelHit?.id,
          roll: parcelHit?.properties?.Roll_No_Txt,
          groupSize: parcelHit?.properties?._saleGroupSize,
          groupOidsRaw: parcelHit?.properties?._saleGroupRollIds,
          groupOidsRawType: typeof parcelHit?.properties?._saleGroupRollIds,
          parsedOids: oids,
          wouldHighlight: !!(oids && oids.length > 1),
        };
        if (window.__hoverDebug) console.log('[hover]', window.__lastHover);
        if (oids && oids.length >= 1) setGroupHover(oids);
        else clearGroupHover();
        setHoverCursor('pointer');
        // Parcel info, then a separator line per overlay hit (deduped by layer).
        // Subject takes precedence over parcel-fill — when the subject
        // overlaps a sale parcel (legitimate when the subject is also
        // a comp), the red subject header should win the header.
        const blocks = [];
        const subject = hits.find((h) => h.layer.id === 'subject-fill');
        const parcel = hits.find(isParcelHit);
        // The one search-result block (subject wins), whose links the
        // reachable popup wires: Jump to list needs the row key, GPS the
        // parcel's own geometry (a withheld parcel's pin IS its centroid).
        const resultHit = subject || parcel || null;
        const rowKey = resultHit?.properties?._rowKey;
        const canJump = rowKey != null && typeof onFeatureClick === 'function';
        // The parcel's own midpoint (a withheld parcel's pin IS its
        // centroid): the GPS link copies it and the MLS Area line is looked
        // up there, not at the pointer, so the html (the popup's key) stays
        // the same while the pointer moves within one parcel.
        const resultGeom = resultHit?.geometry;
        const center = (resultGeom?.type === 'Point' ? resultGeom.coordinates : polygonBboxMidpoint(resultGeom))
          ?? [e.lngLat.lng, e.lngLat.lat];
        const hoverOpts = { hoverSoil: true, showJumpToList: canJump, point: center };
        if (subject) {
          blocks.push(`<div><strong style="color:${SUBJECT_RED}">Subject</strong><br>${parcelHtml(subject.properties, hoverOpts)}</div>`);
        }
        if (parcel && !subject) blocks.push(`<div><strong style="color:#7a5c00">Parcel</strong><br>${parcelHtml(parcel.properties, hoverOpts)}</div>`);
        const zone = hits.find((h) => h.layer.id === 'zoning-fill');
        if (zone) blocks.push(`<div><strong style="color:#1a2a4a">Zoning</strong><br>${zoningHtml(zone.properties)}</div>`);
        const dev = hits.find((h) => h.layer.id === 'devplan-fill');
        if (dev) blocks.push(`<div><strong style="color:#1a2a4a">Dev Plan</strong><br>${devPlanHtml(dev.properties)}</div>`);
        // ABOVE-CURSOR popup: parcel / subject / zoning / dev-plan info.
        // Remove when no content blocks remain so we don't render an
        // empty popup over a bare CLI hover (in that case only the
        // BELOW-CURSOR cliHoverPopup will be visible).
        // A search result hands over to the Assessment Parcels popup while
        // the pointer is on its way to that one (crossing a result to
        // reach it), and closes it otherwise: the two never showed a
        // parcel each at once. A zoning / dev-plan-only popup leaves it be.
        if (resultHit || !blocks.length) clearDwell('main');
        const html = blocks.join('<hr style="margin:6px 0;border:none;border-top:1px solid #ddd">');
        if (blocks.length && !resultHit && !mainHover.holds(e.point) && awaitDwell('main', html, e)) {
          // A zoning / dev-plan block waiting out the dwell: the result's
          // popup stays as it is meanwhile.
        } else if (blocks.length && !(resultHit && muniHover.holds(e.point))) {
          mainHover.hoverTo({
            key: html,
            html,
            lngLat: e.lngLat,
            fit: !!resultHit,
            wire: resultHit ? (pp) => {
              wireCoordsCopy(pp, center);
              wireRollCopy(pp);
              wireN1Copy(pp);
              if (canJump) wireJumpToList(pp, rowKey, onFeatureClick);
            } : null,
          }, e.point);
          if (resultHit && mainHover.current()?.key === html) muniHover.hide();
        } else {
          mainHover.hoverTo(null, e.point);
        }
        // BELOW-CURSOR popup: soil-under-cursor breakdown for the CLI
        // polygon under the cursor. Lives in its own popup instance so
        // it stacks under the above-cursor popup instead of overlapping
        // it (anchor='top' on construction). Suppressed when hovering
        // a search-result parcel-fill / subject-fill polygon — those
        // popups already carry a rolled-up `Soil composition` right
        // column from parcelHtml, so showing the polygon-under-cursor
        // breakdown again below would just duplicate the same info.
        // Also suppressed while the Assessment Parcels layer is ON: its
        // hover tooltip now carries the parcel's own top-3 soil
        // composition, so the polygon-under-cursor breakdown stacked
        // beneath it was the same duplication (the user asked for it to
        // go). With that layer off there is no parcel tooltip, so the
        // breakdown is the only soil readout and stays.
        const muniParcelsOn = map.getLayer('muni-parcels-fill')
          && map.getLayoutProperty('muni-parcels-fill', 'visibility') === 'visible';
        const cli = hits.find((h) => h.layer.id === 'cli-agr-fill');
        // Not while a held search-result popup is waiting for the pointer:
        // the soil readout would open under the cursor, across its path.
        const resultHeld = !!mainHover.current()?.fit && mainHover.holds(e.point);
        if (cli && !subject && !parcel && !muniParcelsOn && !resultHeld) {
          const soil = soilSurveyHoverHtml(cli.properties);
          if (soil) {
            cliHoverPopup
              .setLngLat(e.lngLat)
              .setHTML(`<div style="line-height:1.4;font-size:12px">${soil}</div>`)
              .addTo(map);
          } else {
            cliHoverPopup.remove();
          }
        } else {
          cliHoverPopup.remove();
        }
      });
      // Leaving the canvas: the cursor, highlight and soil readout go at
      // once; the parcel popups linger, or stay put when the pointer went
      // onto one of them (their own mouseenter takes over).
      map.on('mouseout', (e) => {
        const to = e.originalEvent?.relatedTarget;
        setHoverCursor('');
        clearGroupHover();
        cliHoverPopup.remove();
        mainHover.leave(to);
        muniHover.leave(to);
      });

      // Click on a search-result parcel → open a sticky popup with the
      // parcel detail. The popup includes an explicit action for scrolling
      // the results table to this parcel; opening the popup itself must not
      // move the page away from the map.
      //
      // The sticky popup is needed because
      // the global hover popup disappears on mouseout, so the user could
      // never reach the Assessment-report link sitting at the bottom of
      // it. Reuses parcelHtml so hover and click show identical content.
      // focusAfterOpen:false also prevents MapLibre from changing the page's
      // scroll position while it focuses the newly opened popup.
      const parcelClickPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.parcel, focusAfterOpen: false, maxWidth: '760px' });
      // Fits on open and on map resize (browser zoom): a tall popup scrolls
      // inside the map instead of losing its Assessment / MLS Area lines
      // past the bottom edge (lib/stickyPopupFit.js).
      fitStickyPopup(map, parcelClickPopup);
      // Registered per layer rather than once: MapLibre 4's layer-scoped
      // Map#on takes a single layer id, and a withheld-boundary parcel is a
      // Point on 'parcel-pin' — without the second registration, clicking a
      // pin would do nothing at all.
      const onParcelClick = (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const key = f.properties?._rowKey;
        // Phone: a 760px popup has no room on a 375px map, and the parcel's
        // card in the sheet is the detail surface. onFeatureClick answers
        // true when it found and revealed the card; otherwise (another
        // page, a parcel outside the results) the popup below still opens.
        if (isPhone() && key != null && typeof onFeatureClick === 'function' && onFeatureClick(key) === true) {
          mainHover.hide();
          return;
        }
        // Hide the hover popup so the sticky popup doesn't render on top
        // of itself when the user hovers back over the same parcel.
        mainHover.hide();
        // The parcel's midpoint, for the Coordinates copy link and the MLS
        // Area line. e.features only carries properties from the symbol/fill
        // layer hit; for the geometry we need the rendered feature. Fall
        // back to the click point when no polygon geometry is available.
        const rendered = map.queryRenderedFeatures(e.point, { layers: parcelHitLayers(map) })[0];
        // polygonBboxMidpoint returns null for a Point, so a withheld parcel
        // falls through to the click point — which IS its centroid, since the
        // pin is drawn there. Same answer, no special case.
        const center = polygonBboxMidpoint(rendered?.geometry)
          ?? [e.lngLat.lng, e.lngLat.lat];
        parcelClickPopup
          .setLngLat(e.lngLat)
          .setHTML(parcelHtml(f.properties, {
            showJumpToList: key != null && typeof onFeatureClick === 'function',
            point: center,
          }))
          .addTo(map);
        wireJumpToList(parcelClickPopup, key, onFeatureClick);
        wireCoordsCopy(parcelClickPopup, center);
        wireRollCopy(parcelClickPopup);
        wireN1Copy(parcelClickPopup);
      };
      for (const layerId of PARCEL_HIT_LAYERS) onLayerClick(map, layerId, onParcelClick);

      // Muni-parcels hover popup. The muni-parcels source carries a richer
      // property set than the parcel hover (Roll #, Address, DU, area,
      // value), so a quick mouseover surfaces enough info to triage which
      // parcel the user is looking at. Reuses the same combined-popup
      // instance to avoid stacking a second popup over the search-result
      // hover. Only attaches when the muni-parcels layer is visible — when
      // search-result parcels also sit at the cursor those win (queried
      // first in the layer list).
      const muniHoverPopup = new maplibregl.Popup({ className: 'hover-popup',
        maxWidth: '760px',
        closeButton: false,
        closeOnClick: false,
        offset: 12,
      });
      const clearMuniDwell = () => clearDwell('muni');
      const muniHover = createReachableHover(map, muniHoverPopup);
      // Rest-triggered soil composition for the hover tooltip. One timer and
      // one key: moving to another parcel cancels the pending timer, and a
      // result that lands after the cursor has moved on is dropped (the
      // resolver still caches it, so coming back shows it instantly). The
      // re-render re-uses the props + overlay captured by the last mousemove
      // so the tooltip keeps the same content the cursor position produced.
      let hoverSoilTimer = null;
      let hoverSoilKey = null;
      let lastHoverProps = null;
      let lastHoverOverlay = null;
      let lastHoverCenter = null;
      const hoverSoilKeyOf = (p) => `${p?.Muni_Name_With_Typ || ''}|${p?.Roll_No_Txt || ''}`;
      const cancelHoverSoil = () => {
        if (hoverSoilTimer) clearTimeout(hoverSoilTimer);
        hoverSoilTimer = null;
        hoverSoilKey = null;
      };
      const scheduleHoverSoil = (p) => {
        const key = hoverSoilKeyOf(p);
        if (hoverSoilKey === key) return;   // already scheduled or in flight for this parcel
        cancelHoverSoil();
        hoverSoilKey = key;
        hoverSoilTimer = setTimeout(() => {
          hoverSoilTimer = null;
          if (!muniParcelResolver?.resolveSoilComposition) { hoverSoilKey = null; return; }
          Promise.resolve(muniParcelResolver.resolveSoilComposition(p))
            .then((composition) => {
              if (hoverSoilKey !== key || !muniHoverPopup.isOpen() || !lastHoverProps) return;
              if (hoverSoilKeyOf(lastHoverProps) !== key) return;
              // refresh() re-wires the links and no-ops if the popup has
              // since moved on to another parcel.
              muniHover.refresh(key, muniParcelHtml(muniParcelPropsNow(lastHoverProps), {
                withReportLink: true,
                overlay: lastHoverOverlay,
                point: lastHoverCenter,
                soil: composition === undefined ? undefined : (composition || { composition: null, cliRollup: null }),
              }));
            })
            .catch((err) => { console.warn('Assessment Parcels hover soil composition failed', err); })
            .finally(() => { if (hoverSoilKey === key) hoverSoilKey = null; });
        }, 180);
      };
      map.on('mousemove', 'muni-parcels-fill', (e) => {
        if (map.getLayoutProperty('muni-parcels-fill', 'visibility') !== 'visible') return;
        // Stands down with the rest of the hover while measuring — this
        // popup has its own handler, so the global guard doesn't cover it.
        if (hoverStoodDown()) {
          muniHover.hide();
          setHoverCursor('');
          return;
        }
        // An as-of parcel owns the hover while a snapshot is loaded.
        if (asOfParcelAt(e.point)) { clearMuniDwell(); muniHover.hide(); return; }
        // If a search-result parcel is also under the cursor, defer to its
        // popup (handled by the global mousemove above): ours holds if the
        // pointer is on its way to it, and the result's popup closes it
        // otherwise.
        const overSearchResult = resultHitsNear(e.point).length > 0;
        if (overSearchResult) { clearMuniDwell(); muniHover.hoverTo(null, e.point); return; }
        // While the search-result popup is held for the pointer, don't
        // open this one across its path.
        if (mainHover.current()?.fit && mainHover.holds(e.point)) { clearMuniDwell(); muniHover.hoverTo(null, e.point); return; }
        const feature = e.features?.[0];
        const p = feature?.properties;
        if (!p) return;
        // A search result's popup is up: this parcel waits out the dwell.
        // The timer replays this move, by which time the dwell has passed.
        if (awaitDwell('muni', hoverSoilKeyOf(p), e)) return;
        // Pull zoning + dev-plan info from whatever overlay layers are
        // currently visible at the cursor so the muni-parcel popup is
        // as informative as the search-result popup. Without this, hover
        // on a non-result parcel showed only the Roll Entry attributes.
        const overlay = readOverlaysAt(map, e.point);
        // peek only — never await on hover. A parcel whose muni has already
        // been resolved (by an earlier click, or because an overlay loaded
        // the fabric) shows the full detail; otherwise this is roll +
        // municipality until the user clicks.
        // Zoning: read off the rendered layer when the overlay is on, else
        // fall back to whatever a previous click already resolved for this
        // parcel. Never fetched on hover — crossing a fabric would fire one
        // spatial query per parcel passed over.
        const hoverOverlay = overlay.zoning
          ? overlay
          : { ...overlay, zoning: muniParcelResolver?.peekZoning?.(p) || null };
        // Soil composition (top 3) while the CLI / Soil Type overlay is on.
        // A parcel already composed (by a click, or an earlier rest of the
        // cursor) shows at once from the cache; otherwise the tooltip says
        // "Computing…" and the join is scheduled only once the cursor has
        // RESTED on this parcel (see scheduleHoverSoil) — sweeping across a
        // fabric must not fan out one worker join per parcel crossed.
        const soilPeek = muniParcelResolver?.peekSoilComposition?.(p);
        const hoverSoil = soilPeek === undefined ? undefined
          : soilPeek ? soilPeek
          : 'pending';
        lastHoverProps = p;
        lastHoverOverlay = hoverOverlay;
        const g = feature.geometry;
        const center = polygonBboxMidpoint(g) ?? [e.lngLat.lng, e.lngLat.lat];
        lastHoverCenter = center;
        muniHover.hoverTo({
          key: hoverSoilKeyOf(p),
          html: muniParcelHtml(muniParcelPropsNow(p), { withReportLink: true, overlay: hoverOverlay, soil: hoverSoil, point: center }),
          lngLat: e.lngLat,
          fit: true,
          wire: (pp) => {
            wireCoordsCopy(pp, center);
            wireRollCopy(pp);
          },
        }, e.point);
        // Swapping onto a fabric parcel from a search result is a swap,
        // not a linger: the result's popup goes as this one opens (it was
        // not held, or this handler would have returned above).
        if (muniHover.current()?.key === hoverSoilKeyOf(p) && mainHover.current()?.fit) mainHover.hide();
        setHoverCursor('pointer');
        if (hoverSoil === 'pending') scheduleHoverSoil(p);
        else cancelHoverSoil();
        // Warm this municipality in the background on first hover. Nothing
        // awaits it and this popup does not re-render, but a moment later
        // every parcel in the muni is peekable, so hovering across the
        // fabric shows full detail without ever having clicked. Deduped
        // per-muni inside the resolver, so firing on every mousemove is a
        // Map lookup, not a fetch.
        if (muniParcelResolver?.resolve && !muniParcelResolver.peek?.(p)) {
          Promise.resolve(muniParcelResolver.resolve(p)).catch(() => {});
        }
      });
      map.on('mouseleave', 'muni-parcels-fill', (e) => {
        // Off the canvas is the map-wide mouseout's (leave(), above);
        // onto bare map or another layer lingers / holds like any other
        // empty hit.
        clearMuniDwell();
        if (e.originalEvent?.type === 'mouseout') muniHover.leave(e.originalEvent.relatedTarget);
        else muniHover.hoverTo(null, e.point);
        setHoverCursor('');
        cancelHoverSoil();
      });

      // Click on a muni-parcel polygon → sticky popup (so the user can
      // copy the roll number, click the assessment-report link, etc).
      // Same content as the hover popup but with a close button.
      const muniClickPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.parcel, maxWidth: '760px' });
      // Refit after each render too: the record / zoning / soil lookups
      // landing make the popup taller after it has opened.
      const fitMuniClickPopup = fitStickyPopup(map, muniClickPopup);
      onLayerClick(map, 'muni-parcels-fill', (e) => {
        if (map.getLayoutProperty('muni-parcels-fill', 'visibility') !== 'visible') return;
        // Defer to the search-result click handler when both layers
        // overlap — keeps the table-scroll behaviour intact.
        const overSearchResult = map.queryRenderedFeatures(e.point, { layers: parcelHitLayers(map) }).length > 0;
        if (overSearchResult) return;
        const p = e.features?.[0]?.properties;
        if (!p) return;
        // The click popup replaces the (now lingering) hover one.
        muniHover.hide();
        const overlay = readOverlaysAt(map, e.point);
        // Same Coordinates-copy wiring as the parcel-fill click
        // handler: pull the full geometry via queryRenderedFeatures,
        // compute the bbox-midpoint centroid, attach the listener.
        const rendered = map.queryRenderedFeatures(e.point, { layers: ['muni-parcels-fill'] })[0];
        const center = polygonBboxMidpoint(rendered?.geometry)
          ?? [e.lngLat.lng, e.lngLat.lat];
        // Render whatever is available immediately, so the popup opens on
        // the click rather than after a round trip, then fill in the rest
        // when the OBJECTID lookup lands. setHTML replaces the popup's DOM,
        // so the coords-copy listener has to be re-attached each time.
        // `overlay` is re-read from these two as each resolves, so a slow
        // zoning lookup landing after the record lookup does not wipe it.
        let shownProps = muniParcelPropsNow(p);
        let shownZoning = overlay.zoning || muniParcelResolver?.peekZoning?.(p) || null;
        // Soil composition (top 3 soils by share of the parcel), computed on
        // demand while the CLI / Soil Type overlay is on. `undefined` = not
        // wanted (overlay off), 'pending' = computing, null = no soil data,
        // array = rows.
        let shownSoil = muniParcelResolver?.soilWanted?.() ? 'pending' : undefined;
        const render = () => {
          muniClickPopup.setHTML(muniParcelHtml(shownProps, {
            withReportLink: true,
            overlay: overlay.zoning ? overlay : { ...overlay, zoning: shownZoning },
            soil: shownSoil,
            point: center,
          }));
          wireCoordsCopy(muniClickPopup, center);
          wireRollCopy(muniClickPopup);
          fitMuniClickPopup();
        };
        // addTo BEFORE the first render: getElement() is null until the
        // popup is on the map, so wiring a not-yet-added popup silently did
        // nothing, and a parcel whose record was already cached (no second
        // render) kept dead Copy Roll / GPS / Keep links.
        muniClickPopup.setLngLat(e.lngLat);
        muniClickPopup.addTo(map);
        render();

        // ONE token for this click, taken before either async path starts.
        // Both compare against it, so neither invalidates the other — an
        // earlier version bumped it inside the record path and silently
        // killed every zoning re-render that was already in flight.
        const token = ++muniPopupToken;

        if (shownSoil === 'pending' && muniParcelResolver?.resolveSoilComposition) {
          Promise.resolve(muniParcelResolver.resolveSoilComposition(p))
            .then((composition) => {
              if (token !== muniPopupToken || !muniClickPopup.isOpen()) return;
              shownSoil = composition === undefined ? undefined : (composition || { composition: null, cliRollup: null });
              render();
            })
            .catch((err) => {
              // Non-fatal: drop the placeholder rather than leave "Computing…"
              // on screen forever.
              console.warn('Assessment Parcels soil composition failed', err);
              if (token !== muniPopupToken || !muniClickPopup.isOpen()) return;
              shownSoil = undefined;
              render();
            });
        }

        // Zoning, when the overlay is off so the popup has nothing to read.
        if (!overlay.zoning && muniParcelResolver?.resolveZoning && !shownZoning) {
          Promise.resolve(muniParcelResolver.resolveZoning(p, e.features[0], [e.lngLat.lng, e.lngLat.lat]))
            .then((z) => {
              if (!z || token !== muniPopupToken || !muniClickPopup.isOpen()) return;
              shownZoning = z;
              render();
            })
            .catch(() => {});
        }

        if (muniParcelResolver?.resolve && !muniParcelResolver.peek?.(p)) {
          Promise.resolve(muniParcelResolver.resolve(p)).then((full) => {
            // Stale guard: the user may have clicked a different parcel, or
            // closed this popup, while the fabric was in flight.
            if (!full || token !== muniPopupToken || !muniClickPopup.isOpen()) return;
            shownProps = full;
            render();
          }).catch((err) => {
            // Non-fatal: the popup keeps the roll + municipality it already
            // has. A failed lookup must not blank content the user can see.
            console.warn('Assessment Parcels popup lookup failed', err);
          });
        }
      });

      // Historical (as-of-date) overlay click popups — one per layer, each
      // gated on its own visibility so they only fire in Historical mode.
      // PRIORITY: the zoning + dev-plan context fills blanket the whole muni,
      // so a click on a parcel also lands on them. Each layer defers to the
      // higher-priority historical layers under the same point (parcel > zoning
      // > dev-plan), so clicking a parcel shows the PARCEL — not the dev-plan
      // designation that happens to sit beneath it. Without this, the three
      // handlers raced on one shared popup and dev-plan (wired last) won.
      const histClickPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.parcel, maxWidth: '320px' });
      // The as-of zoning and dev-plan fills are backdrops: a parcel wins.
      const histAreaPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.area, maxWidth: '320px' });
      const wireHist = (layerId, htmlFn, deferTo = []) => {
        onLayerClick(map, layerId, (e) => {
          if (map.getLayoutProperty(layerId, 'visibility') !== 'visible') return;
          for (const other of deferTo) {
            if (map.getLayer(other) &&
                map.getLayoutProperty(other, 'visibility') === 'visible' &&
                map.queryRenderedFeatures(e.point, { layers: [other] }).length > 0) {
              return;   // a higher-priority historical feature owns this click
            }
          }
          const p = e.features?.[0]?.properties;
          if (!p) return;
          (layerId === 'historical-parcels-fill' ? histClickPopup : histAreaPopup)
            .setLngLat(e.lngLat).setHTML(htmlFn(p, historicalYear ?? '', [e.lngLat.lng, e.lngLat.lat])).addTo(map);
        });
        map.on('mouseenter', layerId, () => { setHoverCursor('pointer'); });
        map.on('mouseleave', layerId, () => { setHoverCursor(''); });
      };
      // Prior outlines (both sources): hover reads, click pins. Lines only,
      // so the parcel underneath keeps its own popup everywhere but the edge.
      const priorClickPopup = createClickPopup(maplibregl.Popup, map, { maxWidth: '320px' });
      const priorHoverPopup = new maplibregl.Popup({ className: 'hover-popup',
        closeButton: false, closeOnClick: false, offset: 10, maxWidth: '320px' });
      for (const layerId of ['prior-outlines-hit', 'sale-prior-outlines-hit']) {
        onLayerClick(map, layerId, (e) => {
          const p = e.features?.[0]?.properties;
          if (!p) return;
          priorHoverPopup.remove();
          priorClickPopup.setLngLat(e.lngLat).setHTML(priorOutlineHtml(p, priorOutlineIndex)).addTo(map);
        });
        map.on('mousemove', layerId, (e) => {
          if (map.getLayoutProperty(layerId, 'visibility') === 'none') return;
          if (hoverStoodDown()) { priorHoverPopup.remove(); return; }
          if (priorClickPopup.isOpen()) return;
          const p = e.features?.[0]?.properties;
          if (!p) return;
          setHoverCursor('pointer');
          // Over an as-of parcel the one hover box is that parcel's, and it
          // carries this outline's lines itself (see the as-of hover below).
          if (asOfParcelAt(e.point)) { priorHoverPopup.remove(); return; }
          priorHoverPopup.setLngLat(e.lngLat).setHTML(priorOutlineHtml(p, priorOutlineIndex)).addTo(map);
        });
        map.on('mouseleave', layerId, () => { priorHoverPopup.remove(); setHoverCursor(''); });
      }

      wireHist('historical-parcels-fill', historicalParcelHtml);
      wireHist('historical-zoning-fill',  historicalZoningHtml,  ['historical-parcels-fill']);
      wireHist('historical-devplan-fill', historicalDevplanHtml, ['historical-parcels-fill', 'historical-zoning-fill']);

      // Hover tooltips for the historical zoning / dev-plan fills, so the
      // as-of by-law and any amendment read on hover the way the live
      // layers do, not only on click. Anchored BELOW the cursor: every
      // parcel tooltip (search result, subject, fabric) and the live zoning
      // block sit above it, so hovering a parcel with an as-of layer on
      // reads as "the parcel, and what it was zoned then" rather than one
      // popup hiding the other. Only the two historical fills defer to each
      // other (zoning over dev-plan), matching the click priority above.
      const histHoverPopup = new maplibregl.Popup({ className: 'hover-popup',
        closeButton: false, closeOnClick: false, anchor: 'top', maxWidth: '320px',
      });
      const wireHistHover = (layerId, htmlFn, deferTo = []) => {
        map.on('mousemove', layerId, (e) => {
          if (map.getLayoutProperty(layerId, 'visibility') !== 'visible' || hoverStoodDown()) {
            histHoverPopup.remove();
            return;
          }
          for (const other of deferTo) {
            if (map.getLayer(other) &&
                map.getLayoutProperty(other, 'visibility') === 'visible' &&
                map.queryRenderedFeatures(e.point, { layers: [other] }).length > 0) {
              histHoverPopup.remove();
              return;
            }
          }
          const p = e.features?.[0]?.properties;
          if (!p) { histHoverPopup.remove(); return; }
          histHoverPopup.setLngLat(e.lngLat).setHTML(htmlFn(p, historicalYear ?? '')).addTo(map);
        });
        map.on('mouseleave', layerId, () => { histHoverPopup.remove(); });
      };
      wireHistHover('historical-zoning-fill',  historicalZoningHtml, ['historical-parcels-hit']);
      wireHistHover('historical-devplan-fill', historicalDevplanHtml, ['historical-parcels-hit', 'historical-zoning-fill']);
      // The as-of parcel under the cursor: the one hover box while a snapshot
      // is loaded (today's parcel tooltips stand down, see asOfParcelAt).
      // Same content as the click popup, so the roll then, its area, the
      // assessment and size change since, and the lineage all read on hover;
      // the as-of zone / designation sits beneath when those layers are on
      // (they defer to it above). Reachable, so its links can be clicked.
      const asOfHoverPopup = new maplibregl.Popup({ className: 'hover-popup',
        closeButton: false, closeOnClick: false, maxWidth: '320px', offset: 12 });
      const asOfHover = createReachableHover(map, asOfHoverPopup);
      hideAsOfHover = () => asOfHover.hide();
      map.on('mousemove', 'historical-parcels-hit', (e) => {
        const p = e.features?.[0]?.properties;
        if (!p || hoverStoodDown()) { asOfHover.hide(); return; }
        histHoverPopup.remove();
        // A pinned popup for this same parcel already says all of it.
        if (histClickPopup.isOpen() || histAreaPopup.isOpen()) {
          asOfHover.hide();
          return;
        }
        let html = historicalParcelHtml(p, historicalYear ?? '', [e.lngLat.lng, e.lngLat.lat]);
        let key = `${historicalYear}|${p.Roll_No_Txt}`;
        for (const [layerId, htmlFn] of [['historical-zoning-fill', historicalZoningHtml],
          ['historical-devplan-fill', historicalDevplanHtml]]) {
          if (!map.getLayer(layerId) || map.getLayoutProperty(layerId, 'visibility') !== 'visible') continue;
          const f = map.queryRenderedFeatures(e.point, { layers: [layerId] })[0];
          if (!f) continue;
          const block = htmlFn(f.properties, historicalYear ?? '');
          html += `<div class="parcel-popup" style="margin-top:5px;border-top:1px solid #eee;padding-top:4px">${block}</div>`;
          key += `|${block.length}|${f.properties?.ZONE ?? f.properties?.DES_NAME ?? ''}`;
          break;
        }
        // A prior outline under the pointer (Prior outlines overlay, or a
        // sale's outline) reads in this same box rather than in a second one.
        const priorLayers = ['prior-outlines-hit', 'sale-prior-outlines-hit'].filter((id) =>
          map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none');
        const seenPrior = new Set();
        // A line is hit a few pixels either side, so on a shared boundary the
        // neighbour's outline is in reach too: this parcel's own outlines
        // win, and a neighbour's shows only when this parcel has none.
        let priorHits = priorLayers.length ? map.queryRenderedFeatures(e.point, { layers: priorLayers }) : [];
        const ownPrior = priorHits.filter((f) => f.properties?.roll === p.Roll_No_Txt);
        if (ownPrior.length) priorHits = ownPrior;
        for (const f of priorHits) {
          const q = f.properties || {};
          const id = `${q.roll}|${q.fs}`;
          if (seenPrior.has(id) || seenPrior.size >= 3) continue;
          seenPrior.add(id);
          html += `<div class="parcel-popup" style="margin-top:5px;border-top:1px solid #eee;padding-top:4px">${priorOutlineHtml(q, priorOutlineIndex)}</div>`;
          key += `|prior:${id}`;
        }
        if (seenPrior.size) priorHoverPopup.remove();
        asOfHover.hoverTo({ key, html, lngLat: e.lngLat, fit: true }, e.point);
      });
      map.on('mouseleave', 'historical-parcels-hit', (e) => {
        if (e.originalEvent?.type === 'mouseout') asOfHover.leave(e.originalEvent.relatedTarget);
        else asOfHover.hoverTo(null, e.point);
      });

      // Bare CLI-polygon click — sticky popup for "Parcel Boundaries
      // off, CLI on" workflows where the user wants to click a polygon
      // and keep its soil info on screen. Hover for bare CLI polygons
      // is folded into the global mousemove handler above so there's
      // only ONE popup instance racing on each mouse event; the
      // previous standalone cli-agr-fill mousemove + its own popup
      // instance ended up competing with the global popup and the
      // muni-parcels popup, making hover inconsistent when CLI was
      // on over search-result parcels. Click defers to parcel-fill
      // / muni-parcels-fill / subject-fill the same way the hover
      // path does.
      const shouldDeferToParcelLayer = (point) => parcelLayerOwnsPoint(map, point);
      const cliClickPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.area, maxWidth: '340px' });
      onLayerClick(map, 'cli-agr-fill', (e) => {
        if (map.getLayoutProperty('cli-agr-fill', 'visibility') !== 'visible') return;
        if (shouldDeferToParcelLayer(e.point)) return;
        const p = e.features?.[0]?.properties;
        if (!p) return;
        const body = soilSurveyHoverHtml(p);
        if (!body) return;
        cliClickPopup
          .setLngLat(e.lngLat)
          .setHTML(`<div style="line-height:1.4;font-size:12px">${body}</div>`)
          .addTo(map);
      });

      // Click a contaminated-site point → small popup with the registry
      // designation + a link out to the official page for that site.
      const contamPopup = createClickPopup(maplibregl.Popup, map);
      onLayerClick(map, 'contam-circle', (e) => {
        const p = e.features?.[0]?.properties;
        if (!p) return;
        contamPopup.setLngLat(e.lngLat).setHTML(contamHtml(p)).addTo(map);
      });
      map.on('mouseenter', 'contam-circle', () => {
        if (map.getLayoutProperty('contam-circle', 'visibility') === 'visible') {
          setHoverCursor('pointer');
        }
      });
      map.on('mouseleave', 'contam-circle', () => { setHoverCursor(''); });

      // Click a flood extent → which zone, and under what authority.
      //
      // One popup shared by all five groups: where extents overlap (most of
      // the valley is in both a DFA and the 1997 extent) the click returns
      // whichever layer is on top, so the popup names the layer rather than
      // claiming to be the parcel's full flood picture. The Flood Zone
      // column is where the complete per-parcel answer lives.
      const floodPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.area });
      for (const group of FLOOD_GROUPS) {
        onLayerClick(map, group.fill, (e) => {
          const p = e.features?.[0]?.properties;
          if (!p) return;
          floodPopup.setLngLat(e.lngLat).setHTML(floodHtml(p)).addTo(map);
        });
        map.on('mouseenter', group.fill, () => {
          if (map.getLayoutProperty(group.fill, 'visibility') === 'visible') {
            setHoverCursor('pointer');
          }
        });
        map.on('mouseleave', group.fill, () => { setHoverCursor(''); });
      }

      // Click an official MASC risk-area polygon → small popup with the
      // Risk_Area number from Manitoba Maps.
      const riskAreaPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.district });
      onLayerClick(map, 'masc-risk-area-fill', (e) => {
        const p = e.features?.[0]?.properties;
        if (!p) return;
        riskAreaPopup.setLngLat(e.lngLat).setHTML(riskAreaHtml(p)).addTo(map);
      });
      map.on('mouseenter', 'masc-risk-area-fill', () => {
        if (map.getLayoutProperty('masc-risk-area-fill', 'visibility') === 'visible') {
          setHoverCursor('pointer');
        }
      });

      // WALLAS water-rights popups. Only one shows across all four
      // clickable layers: opening a second closes the first — these
      // overlap constantly (an outlet sits inside its own tile area,
      // which can sit inside an irrigation footprint) and stacking
      // popups would bury the map.
      // The two area fills have their own popup, which gives way to a parcel.
      const wallasPopup = createClickPopup(maplibregl.Popup, map, { maxWidth: '320px' });
      const wallasAreaPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.area, maxWidth: '320px' });
      const wireWallas = (layerId, htmlFn) => {
        onLayerClick(map, layerId, (e) => {
          if (map.getLayoutProperty(layerId, 'visibility') !== 'visible') return;
          const p = e.features?.[0]?.properties;
          if (!p) return;
          (layerId.endsWith('-fill') ? wallasAreaPopup : wallasPopup)
            .setLngLat(e.lngLat).setHTML(htmlFn(p)).addTo(map);
        });
        map.on('mouseenter', layerId, () => {
          if (map.getLayoutProperty(layerId, 'visibility') === 'visible') {
            setHoverCursor('pointer');
          }
        });
        map.on('mouseleave', layerId, () => { setHoverCursor(''); });
      };
      // Outlets and network lines wire before the area fill so a click on
      // the small features wins over the large polygon beneath them —
      // MapLibre dispatches to the most recently added handler last, and
      // the popup is shared, so the last writer wins.
      wireWallas('wallas-tile-fill', tileDrainageHtml);
      wireWallas('wallas-irrigation-fill', irrigationHtml);
      wireWallas('wallas-tile-network-line', tileNetworkHtml);
      wireWallas('wallas-tile-outlet-point', tileOutletHtml);
      map.on('mouseleave', 'masc-risk-area-fill', () => { setHoverCursor(''); });

      // Rural layers (lib/ruralLayers.js). One popup: when areas overlap, the
      // handler added last wins, which is the smallest target (wells).
      // Wildlife lands and treaty claims are areas, and give way to a parcel.
      const ruralPopup = createClickPopup(maplibregl.Popup, map, { maxWidth: '320px' });
      const ruralAreaPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.area, maxWidth: '320px' });
      const RURAL_AREA_IDS = ['rural-wildlife-fill', 'rural-treaty-fill'];
      for (const id of RURAL_CLICK_IDS) {
        onLayerClick(map, id, (e) => {
          const hits = (e.features || []).map((f) => f.properties);
          if (!hits.length) return;
          (RURAL_AREA_IDS.includes(id) ? ruralAreaPopup : ruralPopup).setLngLat(e.lngLat)
            .setHTML(id === 'rural-wells-point' ? wellsPopupHtml(hits) : areaPopupHtml(hits[0])).addTo(map);
        });
        map.on('mouseenter', id, () => { setHoverCursor('pointer'); });
        map.on('mouseleave', id, () => { setHoverCursor(''); });
      }

      // Click an MLS area -> its code and board.
      const mlsPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.district });
      onLayerClick(map, 'mls-area-fill', (e) => {
        if (map.getLayoutProperty('mls-area-fill', 'visibility') !== 'visible') return;
        const p = e.features?.[0]?.properties;
        if (!p) return;
        mlsPopup.setLngLat(e.lngLat).setHTML(mlsAreaHtml(p)).addTo(map);
      });
      map.on('mouseenter', 'mls-area-fill', () => {
        if (map.getLayoutProperty('mls-area-fill', 'visibility') === 'visible') setHoverCursor('pointer');
      });
      map.on('mouseleave', 'mls-area-fill', () => { setHoverCursor(''); });

      // Click inside a Special Planning Area -> its name and regulation.
      const spaPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.area });
      onLayerClick(map, 'spa-fill', (e) => {
        if (map.getLayoutProperty('spa-fill', 'visibility') !== 'visible') return;
        const p = e.features?.[0]?.properties;
        if (!p) return;
        spaPopup.setLngLat(e.lngLat).setHTML(spaPopupHtml(p)).addTo(map);
      });
      onLayerClick(map, 'centreport-wpg-fill', (e) => {
        if (map.getLayoutProperty('centreport-wpg-fill', 'visibility') !== 'visible') return;
        spaPopup.setLngLat(e.lngLat).setHTML(wpgCentrePortPopupHtml()).addTo(map);
      });

      // Click a dwelling-unit count -> the total and how it was reached.
      const duPopup = createClickPopup(maplibregl.Popup, map);
      for (const id of ['dwelling-units-multi-circle', 'dwelling-units-single-label']) {
        onLayerClick(map, id, (e) => {
          const p = e.features?.[0]?.properties;
          if (!p) return;
          duPopup.setLngLat(e.features[0].geometry.coordinates.slice(0, 2))
            .setHTML(dwellingUnitHtml(p)).addTo(map);
        });
        map.on('mouseenter', id, () => { setHoverCursor('pointer'); });
        map.on('mouseleave', id, () => { setHoverCursor(''); });
      }

      // Click a new plan (outline or dot) -> plan number, rolls and window.
      const newPlanPopup = createClickPopup(maplibregl.Popup, map);
      for (const id of ['new-plans-fill', 'new-plans-point']) {
        onLayerClick(map, id, (e) => {
          if (map.getLayoutProperty(id, 'visibility') !== 'visible') return;
          const p = e.features?.[0]?.properties;
          if (!p) return;
          newPlanPopup.setLngLat(e.lngLat).setHTML(newPlanPopupHtml(p)).addTo(map);
        });
        map.on('mouseenter', id, () => {
          if (map.getLayoutProperty(id, 'visibility') === 'visible') setHoverCursor('pointer');
        });
        map.on('mouseleave', id, () => { setHoverCursor(''); });
      }

      // Click a CLI polygon → popup listing every class slot the
      // polygon carries (A through F) with class number, percentage,
      // and subclass codes. Most polygons have a single dominant
      // class but transition zones can carry mixed ratings like
      // "60% 3W, 40% 4T" — the popup makes that visible without
      // having to dig through the raw FeatureServer attributes.
      // The CLI overlay no longer has a polygon-click popup. With the
      // per-parcel composition section now in the main parcel popup
      // (top-3 soils with capability chips), the polygon popup was
      // redundant — a click on a search-result parcel that lay over
      // a CLI polygon would fire two popups stacked on top of each
      // other. Removed at the user's request.
      //
      // If we ever want the polygon-click behaviour back, the cliHtml
      // builder lower in this file is still here.

      // Manitoba Soil Survey popup. Walks SOIL_{1,2,3} slots showing
      // soil name + extent percent + capability-class chip + surface
      // texture. Closes with the map-unit symbol (MAPUNITNOM) and
      // the source-report citation so the user can trace the data
      // back to the printed soil survey.
      const soilSurveyPopup = createClickPopup(maplibregl.Popup, map, { rank: POPUP_RANK.area, maxWidth: '340px' });
      onLayerClick(map, 'soil-survey-fill', (e) => {
        const p = e.features?.[0]?.properties;
        if (!p) return;
        soilSurveyPopup.setLngLat(e.lngLat).setHTML(soilSurveyHtml(p)).addTo(map);
      });
      map.on('mouseenter', 'soil-survey-fill', () => {
        if (map.getLayoutProperty('soil-survey-fill', 'visibility') === 'visible') {
          setHoverCursor('pointer');
        }
      });
      map.on('mouseleave', 'soil-survey-fill', () => { setHoverCursor(''); });

      // Click a traffic-count station → popup with station / highway /
      // location and the AADT (when the Traffic Flow layer has been loaded
      // and indexed; main.js stamps the matched AADT onto each station
      // feature's properties before pushing them to the source).
      // Hover reads, click pins — the same split the muni-parcels layer
      // uses. Reading a station's history is a scanning task (which of
      // these dots is the busy one?), and making that cost a click and a
      // dismiss per dot is the wrong trade. But the popup ends in a link
      // to the MHTIS web app, and you cannot reach a link inside a popup
      // that disappears when the cursor leaves the dot — so the pinned
      // version carries it and the hover version leaves it off rather
      // than showing an affordance that cannot be used.
      const trafficPopup = createClickPopup(maplibregl.Popup, map);
      const trafficHoverPopup = new maplibregl.Popup({ className: 'hover-popup',
        closeButton: false,
        closeOnClick: false,
        offset: 10,
      });
      for (const layerId of ['traffic-circle', 'traffic-circle-town']) {
        onLayerClick(map, layerId, (e) => {
          const p = e.features?.[0]?.properties;
          if (!p) return;
          // Hand off cleanly: the pinned popup is about to say the same
          // thing, and two copies of it stacked at the cursor is noise.
          trafficHoverPopup.remove();
          trafficPopup.setLngLat(e.lngLat).setHTML(trafficHtml(p)).addTo(map);
        });
        // mousemove, not mouseenter: these dots cluster, and mouseenter
        // does not re-fire when the cursor crosses from one feature to
        // another within the same layer — the popup would keep showing
        // the first station you touched.
        map.on('mousemove', layerId, (e) => {
          if (map.getLayoutProperty(layerId, 'visibility') !== 'visible') return;
          // Stand down while the measuring tool owns the cursor, same as
          // the other hover popups.
          if (hoverStoodDown()) {
            trafficHoverPopup.remove();
            setHoverCursor('');
            return;
          }
          if (trafficPopup.isOpen()) { trafficHoverPopup.remove(); return; }
          const p = e.features?.[0]?.properties;
          if (!p) return;
          setHoverCursor('pointer');
          trafficHoverPopup
            .setLngLat(e.lngLat)
            .setHTML(trafficHtml(p, { link: false }))
            .addTo(map);
        });
        map.on('mouseleave', layerId, () => {
          trafficHoverPopup.remove();
          setHoverCursor('');
        });
      }

      // Click an AADT flow segment → popup with the road / highway, the
      // segment kilometre range, and the AADT estimate for that segment.
      const flowPopup = createClickPopup(maplibregl.Popup, map);
      onLayerClick(map, 'traffic-flow-line', (e) => {
        const p = e.features?.[0]?.properties;
        if (!p) return;
        flowPopup.setLngLat(e.lngLat).setHTML(trafficFlowHtml(p)).addTo(map);
      });
      map.on('mouseenter', 'traffic-flow-line', () => {
        if (map.getLayoutProperty('traffic-flow-line', 'visibility') === 'visible') {
          setHoverCursor('pointer');
        }
      });
      map.on('mouseleave', 'traffic-flow-line', () => { setHoverCursor(''); });

      // Clicking a highway used to answer only "what road is this?" — road
      // name, class, "current to 2024" — which reads as an answer about
      // traffic when it is nothing of the kind, and sent people looking for
      // counts that were one toggle away on a differently-named layer.
      // It now resolves the road's AADT too, whether or not Traffic Flow is
      // switched on. Resolution is async (main.js may have to fetch the flow
      // layer first), so the popup opens immediately with the road identity
      // and fills the count in when it arrives.
      const highwaysPopup = createClickPopup(maplibregl.Popup, map);
      let highwayPopupToken = 0;
      onLayerClick(map, 'mb-highways-line', (e) => {
        const p = e.features?.[0]?.properties;
        if (!p) return;
        const token = ++highwayPopupToken;
        const pending = Boolean(mbHighwayAadtProvider);
        highwaysHoverPopup.remove();   // hand off; don't stack two copies
        // Open on whatever hover already knows, so a road whose count is
        // loaded pins instantly instead of flashing "Traffic count…" and
        // then settling on the number it was already showing.
        const known = mbHighwayAadtPeek ? mbHighwayAadtPeek(p, e.lngLat) : undefined;
        const initial = known === undefined ? (pending ? 'pending' : null) : known;
        highwaysPopup.setLngLat(e.lngLat)
          .setHTML(mbHighwayHtml(p, { traffic: initial }))
          .addTo(map);
        if (known !== undefined) return;   // already resolved; nothing to await
        if (!pending) return;
        // A later click supersedes this one; so does closing the popup.
        // Without the token an in-flight fetch could overwrite the popup
        // belonging to a road the user has since clicked away from.
        Promise.resolve(mbHighwayAadtProvider(p, e.lngLat))
          .catch(() => null)
          .then((hit) => {
            if (token !== highwayPopupToken || !highwaysPopup.isOpen()) return;
            highwaysPopup.setHTML(mbHighwayHtml(p, { traffic: hit || null }));
          });
      });
      // Hover reads the road and, when the flow data is already in hand,
      // its count too — same split as the station dots. This one cannot
      // await: the popup's count is resolved asynchronously on click, and a
      // "Traffic count…" line flickering under a moving cursor is worse
      // than no line, so hover peeks instead. mbHighwayAadtPeek returning
      // undefined (not loaded) leaves the traffic line off entirely, which
      // is honest — "we have not looked" is not "there is no count".
      const highwaysHoverPopup = new maplibregl.Popup({ className: 'hover-popup',
        closeButton: false,
        closeOnClick: false,
        offset: 10,
      });
      map.on('mousemove', 'mb-highways-line', (e) => {
        if (map.getLayoutProperty('mb-highways-line', 'visibility') !== 'visible') return;
        if (hoverStoodDown()) {
          highwaysHoverPopup.remove();
          setHoverCursor('');
          return;
        }
        if (highwaysPopup.isOpen()) { highwaysHoverPopup.remove(); return; }
        const p = e.features?.[0]?.properties;
        if (!p) return;
        setHoverCursor('pointer');
        const traffic = mbHighwayAadtPeek ? mbHighwayAadtPeek(p, e.lngLat) : undefined;
        highwaysHoverPopup
          .setLngLat(e.lngLat)
          .setHTML(mbHighwayHtml(p, { traffic }))
          .addTo(map);
      });
      map.on('mouseleave', 'mb-highways-line', () => {
        highwaysHoverPopup.remove();
        setHoverCursor('');
      });

      } catch (err) {
        // Usually "Style is not done loading" — setup ran ahead of the
        // style, so back off and let the next trigger retry. We re-arm
        // setupDone here.
        //
        // But this also swallows a GENUINE error in a layer definition,
        // which is indistinguishable from the benign case at this point
        // and now retries forever rather than being papered over at 30s.
        // Keep the last one so the timeout below can name it: a bad paint
        // expression fails every attempt identically, and without this the
        // only symptom is a map that never finishes loading. (An invalid
        // `line-width` did exactly that on 2026-08-12 and took a
        // style-spec validator to find.)
        setupError = err;
        setupDone = false;
        return;
      }
      resolve();
    };

    // Three triggers race to call setupMap. addSource throws "Style
    // is not done loading" if fired too early; the catch above
    // re-arms setupDone so the next trigger retries.
    map.on('load', setupMap);
    map.on('idle', setupMap);
    map.on('styledata', (e) => {
      // The 'data' event with `dataType: 'style'` is MapLibre's
      // own signal that the style finished loading. Without
      // filtering, styledata also fires for tile data.
      if (!e || e.dataType === 'style' || e.dataType === 'sourcedata') {
        setupMap();
      }
    });
    // Poll fallback. Some builds deliver none of the events in
    // time; the poll runs setupMap, which guards via setupDone +
    // catch-on-throw.
    //
    // This poll NEVER gives up, which is what lets the promise below stay
    // honest. It used to be cleared by a 30s failsafe that then resolved
    // `ready` regardless, so a slow style load produced a permanently
    // half-dead map: every mapReady consumer did its one-time wiring
    // against a map with no sources and no layers, and nothing was left
    // running that could have recovered when the style finally arrived.
    //
    // After the warning threshold it backs off to 1s. Retrying forever at
    // 120ms would spin a dead tab hot for no benefit; at 1s a late load
    // still recovers within a second of becoming possible.
    const poll = (ms) => setInterval(() => {
      if (setupDone) { clearInterval(pollId); return; }
      setupMap();
    }, ms);
    let pollId = poll(120);

    // Diagnostic only — it does NOT resolve `ready` (Jason, 2026-08-12).
    //
    // Resolving here was the bug: `ready` is the promise 40-odd callers
    // use to mean "the layers exist now", and firing it when setupMap had
    // never run made every one of them operate on an empty map. The
    // symptom was invisible because the failures are all silent —
    // setPaintProperty and setLayoutProperty on a missing layer are
    // no-ops, and map.on() against a missing layer registers a handler
    // that can never fire. It cost a debugging session chasing a
    // "zero delegated listeners" reading that was really just this.
    //
    // The original concern behind resolving — don't leave the UI waiting
    // forever — is now handled by the poll never stopping: `ready`
    // resolves whenever the style loads, however late. The only case it
    // never resolves is a style that never loads at all, and there the
    // map is blank and unusable regardless, so a button that stays
    // un-actioned is a truthful signal rather than a hang to paper over.
    setTimeout(() => {
      if (setupDone) return;
      console.warn(
        'Map setup has not completed after 30s — still retrying. '
        + 'Overlays and map-dependent actions stay inert until the basemap style loads.',
        setupError
          ? `\nLast setup error (repeats every attempt if it is a layer-definition bug): ${setupError.message}`
          : '\nNo error was thrown — the basemap style simply has not finished loading.',
      );
      clearInterval(pollId);
      pollId = poll(1000);
    }, 30000);
  });

  return { map, ready };
}

/**
 * Push the parcel results onto the map and fit to them. Empty FC resets
 * the viewport to the province-wide default so the user sees something
 * familiar after Clear. Pass `{ fit: false }` to push the same set of
 * features again without re-fitting the viewport — used after sales-CSV
 * upload to refresh the source with computeSaleGroupTotals stamps so
 * the hover-highlight feature-state can find _saleGroupRollIds.
 */
export function showResults(map, parcelFc, { fit = true } = {}) {
  const src = map.getSource('parcels');
  if (src) src.setData(parcelFc);
  // The sale dots follow whatever is pushed here, so a set with no sales
  // (a Property Search, a cleared map) empties them: there is no separate
  // call to forget, and no previous search's dots to reappear.
  map.getSource('sales-points')?.setData(salePointFeatures(parcelFc?.features, polygonBboxMidpoint));
  if (!fit) return;
  if (!parcelFc.features.length) {
    map.flyTo({ center: MB_CENTER, zoom: MB_ZOOM });
    return;
  }
  try {
    const [minLon, minLat, maxLon, maxLat] = bbox(parcelFc);
    // A result made only of approximate pins (rolls not yet mapped) must not
    // zoom to street level — that would read as an address-accurate match.
    const approxZoom = approxFitMaxZoom(parcelFc.features);
    map.fitBounds(
      [[minLon, minLat], [maxLon, maxLat]],
      { padding: 60, maxZoom: approxZoom ?? 18, duration: 800 }
    );
  } catch (err) {
    console.warn('fit bounds failed', err);
  }
}

// ---- Parcel dimensions --------------------------------------------

/**
 * Load the side-length labels for the result parcels. Pass the same
 * features the highlight draws, so the labels sit on the outline actually
 * on screen (an as-of boundary, or nothing for a withheld pin). Measuring is
 * cached per geometry, so re-pushing an unchanged set is cheap.
 */
export function setParcelDimensionData(map, features) {
  const src = map.getSource('parcel-dims');
  if (src) src.setData({ type: 'FeatureCollection', features: dimensionLabelFeatures(features) });
}

/** Show or hide the side-length labels. */
export function setParcelDimensionsVisible(map, on) {
  if (map.getLayer('parcel-dims-text')) {
    map.setLayoutProperty('parcel-dims-text', 'visibility', on ? 'visible' : 'none');
  }
}

// ---- Parcel numbering (leader-line callouts) -----------------------

/**
 * Load the anchor set for the numbered callouts. `features` are the
 * result parcels; those carrying a stamped `_seq` (assigned by main.js
 * via lib/parcelNumbering.js) get a callout. Computes each parcel's
 * centroid once (the leader's fixed anchor end) and stashes it on the
 * per-map state; the leader + badge positions are derived from these on
 * every camera move. Call whenever the result set changes — pushing an
 * empty / _seq-less set clears the callouts.
 */
export function setParcelNumberData(map, features) {
  const st = map._parcelNumbers;
  if (!st) return;
  const anchors = [];
  for (const f of features || []) {
    const seq = f?.properties?._seq;
    if (seq == null) continue;
    const c = polygonBboxMidpoint(f.geometry);
    if (!c) continue;
    const seqStr = String(seq);
    // The parcel's rings and bbox, for the inline test (does the badge fit
    // inside the parcel on screen?), and its acreage, which sizes the roll
    // label the badge sits above.
    const rings = f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat();
    anchors.push({
      lng: c[0], lat: c[1], seq, seqStr, radius: badgeRadius(seqStr),
      rings, bbox: ringsBbox(rings), acres: f.properties._acres,
    });
  }
  // Placement order low→high: the de-confliction pass hands out slots
  // first-come, so the lowest numbers keep the canonical up-right
  // position and later ones give way.
  anchors.sort((a, b) => a.seq - b.seq);
  // Key by position in that order — stable for the life of a result set,
  // and unique even when two parcels share a Site # override.
  anchors.forEach((a, i) => { a.key = String(i); });
  st.anchors = anchors;
  // A new result set is a new placement problem; don't carry slots over.
  st.slots = new Map();
  repositionParcelNumbers(map);
}

function ringsBbox(rings) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return [minX, minY, maxX, maxY];
}

// Inline badges (inside their own parcel, no leader): clearance in px
// between the disc and the parcel's edge, to take the inline spot and to
// keep it — the gap stops a badge flicking between inline and callout as
// the zoom crosses the threshold. ROLL_BADGE_GAP is the space between the
// badge and the top of the roll number below it.
const INLINE_TAKE_MARGIN = 4;
const INLINE_KEEP_MARGIN = 1;
const ROLL_BADGE_GAP = 3;

/** True while the Assessment Parcels roll numbers are drawing — the layer
 *  is on and the camera is past its minzoom. */
function rollLabelsShown(map) {
  // Today's roll numbers, or their as-of twins under the Historical overlay.
  return ['muni-parcels-label', 'historical-parcels-label'].some((id) => {
    const layer = map.getLayer(id);
    return !!layer && map.getLayoutProperty(id, 'visibility') === 'visible' &&
      map.getZoom() >= (layer.minzoom ?? 0);
  });
}

// The callout's anchor dot: circle-radius 3 + 1.25 stroke on
// parcel-num-anchor-dot.
const ANCHOR_DOT_PX = 4.25;

/**
 * One parcel on screen, projected lazily: the bbox's four corners give
 * its screen size, a cheap reject for the many parcels too small to hold
 * a mark, so the rings are only projected for parcels big on screen.
 */
function parcelOnScreen(map, a) {
  let size = null;
  let ringsPx = null;
  return {
    size() {
      if (!size) {
        const [minX, minY, maxX, maxY] = a.bbox;
        const pts = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]].map((c) => map.project(c));
        const xs = pts.map((c) => c.x);
        const ys = pts.map((c) => c.y);
        size = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
      }
      return size;
    },
    rings() {
      ringsPx ??= a.rings.map((ring) => ring.map((c) => {
        const q = map.project(c);
        return [q.x, q.y];
      }));
      return ringsPx;
    },
  };
}

/** True when a disc of radius r at (p.x, p.y + dy) sits inside the parcel. */
function discFitsParcel(view, p, dy, r, margin) {
  const [w, h] = view.size();
  if (w < 2 * (r + margin) || h < 2 * (r + margin)) return false;
  return inlineBadgeFits(view.rings(), p.x, p.y + dy, r, margin);
}

/** How far (px, negative = up) to lift something of radius r so it sits
 *  just above the roll number, which is centred on the anchor. */
function aboveRollLabel(a, zoom, r) {
  return -(rollLabelSize(zoom, a.acres) / 2 + ROLL_BADGE_GAP + r);
}

/**
 * The inline offset for one anchor, or null when its badge does not fit
 * inside the parcel on screen. Centred just above the roll number while
 * the roll numbers draw (the label sits on the same bbox midpoint), else
 * centred on the parcel.
 */
function inlineOffset(a, p, view, { rollShown, zoom, margin, width, height }) {
  if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) return null;
  const dy = rollShown ? aboveRollLabel(a, zoom, a.radius) : 0;
  return discFitsParcel(view, p, dy, a.radius, margin) ? [0, dy] : null;
}

/**
 * A callout's anchor dot sits on the roll number unless moved: lift it
 * just above the label when that spot is still inside the parcel, so the
 * roll number reads under the leader (a narrow town lot). Where it is
 * not — a parcel tiny on screen — the dot stays centred, since a dot off
 * its parcel would point at the neighbour.
 */
function calloutDotLift(a, p, view, { rollShown, zoom, width, height }) {
  if (!rollShown || p.x < 0 || p.y < 0 || p.x > width || p.y > height) return 0;
  const dy = aboveRollLabel(a, zoom, ANCHOR_DOT_PX);
  return discFitsParcel(view, p, dy, ANCHOR_DOT_PX, 1) ? dy : 0;
}

/** Show or hide the numbered callouts (all five layers). Re-projects the
 *  leader/badge positions on show so they're correct immediately, before
 *  the next camera move. */
export function setParcelNumbersVisible(map, on) {
  const st = map._parcelNumbers;
  if (!st) return;
  st.visible = !!on;
  const vis = on ? 'visible' : 'none';
  for (const id of [
    'parcel-num-leader-casing', 'parcel-num-leader', 'parcel-num-anchor-dot',
    'parcel-num-badge', 'parcel-num-text',
  ]) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
  placeZoningLabel(map);
  repositionParcelNumbers(map);
}

/**
 * Recompute the leader lines and badge points from the stored anchors.
 * Each badge sits a pixel offset from its centroid IN SCREEN SPACE:
 * project the centroid to pixels, add the offset, un-project back to a
 * lng/lat for the badge, and draw the leader between the two. Doing this
 * per-move keeps the callout a constant size/offset at every zoom.
 *
 * The offset is per-badge, not shared: since the whole set is in pixel
 * space here, this is where the callouts get de-conflicted. Badges that
 * fit at the canonical up-right offset keep it; the rest are bumped
 * outward to a clear slot by lib/calloutPlacement.js. Feeding the last
 * pass's slots back in gives the solve hysteresis, so a bumped badge
 * holds position through a pan rather than hopping every frame. No-op
 * (and clears the sources) when hidden or empty.
 *
 * A parcel big enough on screen to hold its badge gets it INSIDE, just
 * above the roll number, with no leader or dot (Jason, 2026-10-22: the
 * callouts sat on the roll numbers in printed maps); the solver places
 * those first. Small parcels (a zoomed-out farm view) keep callouts,
 * since there the leader is what says which parcel is which; a callout's
 * dot moves above the roll number too wherever that is still inside the
 * parcel (calloutDotLift).
 */
function repositionParcelNumbers(map) {
  const st = map._parcelNumbers;
  if (!st) return;
  const leaderSrc = map.getSource('parcel-num-leaders');
  const labelSrc = map.getSource('parcel-num-labels');
  const anchorSrc = map.getSource('parcel-num-anchors');
  if (!leaderSrc || !labelSrc || !anchorSrc) return;
  if (!st.visible || st.anchors.length === 0) {
    leaderSrc.setData(emptyFc());
    labelSrc.setData(emptyFc());
    anchorSrc.setData(emptyFc());
    return;
  }
  const canvas = map.getCanvas();
  const viewport = {
    width: canvas.clientWidth || canvas.width,
    height: canvas.clientHeight || canvas.height,
  };
  const rollShown = rollLabelsShown(map);
  const zoom = map.getZoom();
  const projected = st.anchors.map((a) => {
    const pt = map.project([a.lng, a.lat]);
    const item = { key: a.key, x: pt.x, y: pt.y, r: a.radius };
    const view = parcelOnScreen(map, a);
    const margin = st.slots.get(a.key) === INLINE_SLOT ? INLINE_KEEP_MARGIN : INLINE_TAKE_MARGIN;
    const inline = inlineOffset(a, pt, view, { rollShown, zoom, margin, ...viewport });
    if (inline) item.inline = inline;
    // A callout's dot (and so its leader) starts above the roll number.
    else item.y += calloutDotLift(a, pt, view, { rollShown, zoom, ...viewport });
    return item;
  });
  st.slots = solveCalloutSlots(projected, st.slots, viewport);
  const leaders = [];
  const labels = [];
  const dots = [];
  st.anchors.forEach((a, i) => {
    const p = projected[i];
    const isInline = st.slots.get(a.key) === INLINE_SLOT;
    const [dx, dy] = isInline ? p.inline : calloutOffset(st.slots.get(a.key));
    const lp = map.unproject([p.x + dx, p.y + dy]);
    // An inline badge sits inside its parcel: no leader, no dot.
    if (!isInline) {
      const dp = map.unproject([p.x, p.y]);
      leaders.push({
        type: 'Feature',
        properties: { _seq: a.seq },
        geometry: { type: 'LineString', coordinates: [[dp.lng, dp.lat], [lp.lng, lp.lat]] },
      });
      dots.push({
        type: 'Feature',
        properties: { _seq: a.seq },
        geometry: { type: 'Point', coordinates: [dp.lng, dp.lat] },
      });
    }
    labels.push({
      type: 'Feature',
      properties: { _seq: a.seq, _seqStr: a.seqStr },
      geometry: { type: 'Point', coordinates: [lp.lng, lp.lat] },
    });
  });
  leaderSrc.setData({ type: 'FeatureCollection', features: leaders });
  anchorSrc.setData({ type: 'FeatureCollection', features: dots });
  labelSrc.setData({ type: 'FeatureCollection', features: labels });
}

export function flyToFeature(map, feature) {
  if (!feature?.geometry) return;
  try {
    const [minLon, minLat, maxLon, maxLat] = bbox(feature);
    map.fitBounds(
      [[minLon, minLat], [maxLon, maxLat]],
      { padding: 80, maxZoom: 19, duration: 700 }
    );
  } catch (err) {
    console.warn('flyToFeature: bbox failed', err);
  }
}

// The pin dropped by the place search. One at a time — searching a second
// town replaces the first, because the pin marks "the place you just looked
// up", not an accumulating set.
let placePin = null;

/**
 * Fly to a place-search hit and pin it, with a popup naming the place, its
 * type, and the municipality it falls in.
 *
 * A DOM Marker rather than a style layer, deliberately: this is a
 * navigation aid, not map content, and Generate Map reads the WebGL
 * canvas — so the pin guides the eye on screen without printing itself
 * into an exported report image.
 */
export function showPlacePin(map, hit, { zoom = 12.5 } = {}) {
  clearPlacePin();
  if (!hit || !Number.isFinite(hit.lat) || !Number.isFinite(hit.lon)) return;

  const popup = new maplibregl.Popup({ offset: 26, closeButton: true, closeOnClick: false })
    .setHTML(
      `<div class="place-pin-popup">
         <strong>${escapeHtml(hit.name)}</strong>
         <span class="place-pin-type">${escapeHtml(hit.type)}</span>
         <span class="place-pin-muni${hit.muni ? '' : ' is-none'}">${escapeHtml(muniLabel(hit))}</span>
       </div>`,
    );

  placePin = new maplibregl.Marker({ color: '#8f3530' })
    .setLngLat([hit.lon, hit.lat])
    .setPopup(popup)
    .addTo(map);
  placePin.togglePopup();   // open immediately — the muni name IS the answer

  map.flyTo({ center: [hit.lon, hit.lat], zoom, duration: 900 });
}

/** Remove the place pin, if one is up. */
export function clearPlacePin() {
  placePin?.remove();
  placePin = null;
}

export function setZoningData(map, fc) {
  const src = map.getSource('zoning');
  if (src) src.setData(stampAmended(fc, zoningBylawText));
}

/**
 * Colour the PARCELS by their zoning code instead of the normal yellow.
 *
 * This is what the zoning toggle's "selection" state uses. Drawing the
 * zoning polygons that intersect the parcels does not answer "what are
 * these parcels zoned" — a zoning polygon covers a whole block, so the
 * colour bleeds across everything around the parcels and the selection is
 * no easier to read than the full overlay. Painting the parcels
 * themselves puts the colour exactly on the subject and nowhere else.
 *
 * `pairs` is the flat [code, colour, …] list from buildZoneCodePaint, so
 * parcel colours and the zoning legend come from one assignment and cannot
 * drift. Pass null to restore the ordinary selection fill.
 *
 * The starred override stays on top either way — a chosen comparable must
 * stay findable whatever the fill is showing.
 */
export function setParcelZoneColoring(map, pairs) {
  if (!map.getLayer('parcel-fill')) return;
  const starred = ['boolean', ['feature-state', 'starred'], false];
  map.setPaintProperty('parcel-fill', 'fill-color',
    (pairs && pairs.length)
      ? ['case', starred, '#8b0000',
         ['match', ['coalesce', ['get', '_zoneCode'], ''], ...pairs, '#cccccc']]
      : PARCEL_FILL_COLOR);
  // Zone fills need more body than the highlight yellow: they carry meaning
  // rather than just marking a selection. Written through the applier so a
  // themed overlay's stand-down survives this call.
  parcelFillBase = (pairs && pairs.length) ? 0.55 : PARCEL_FILL_OPACITY;
  applySelectionOpacity(map);
}

/**
 * Swap the zoning-fill paint to a `match` expression keyed on ZONE code.
 * `pairs` is the flat [code, color, code, color, ...] list returned from
 * buildZoneCodePaint(). Falls back to grey for any unmatched codes (which
 * shouldn't happen since pairs are derived from the same FC) and clears
 * to a flat grey when there are no pairs.
 */
export function setZoningPaint(map, pairs) {
  if (!map.getLayer('zoning-fill')) return;
  if (!pairs || pairs.length === 0) {
    map.setPaintProperty('zoning-fill', 'fill-color', '#cccccc');
    return;
  }
  map.setPaintProperty('zoning-fill', 'fill-color',
    ['match', ['get', 'ZONE'], ...pairs, '#cccccc']);
}
export function setDevPlanData(map, fc) {
  const src = map.getSource('devplan');
  if (src) src.setData(stampAmended(fc, devPlanBylawText));
}

// Amber used for every "this changed" mark on the map — the changes-only
// parcel highlight and the amendment line in the popups (amendmentHtml).
const CHANGES_HIGHLIGHT_COLOR = '#b45309';

/**
 * Stamp `_amended` (true / false) on every polygon of a zoning or dev-plan
 * FeatureCollection, using the same by-law reading the popups show, so the
 * changes-only filter below can select amended polygons with one cheap
 * expression instead of re-deriving the null-sentinel rules in style JSON.
 * Mutates and returns the FC — these collections are built per search and
 * pushed straight to the map, so there is nothing else to preserve.
 */
function stampAmended(fc, bylawText) {
  for (const f of fc?.features || []) {
    if (!f.properties) f.properties = {};
    f.properties._amended = bylawText(f.properties).amendment != null;
  }
  return fc;
}

const CHANGES_ONLY_OVERLAY_LAYERS = [
  'zoning-fill', 'zoning-line-casing', 'zoning-line', 'zoning-label',
  'devplan-fill', 'devplan-line', 'devplan-label',
  'historical-zoning-fill', 'historical-devplan-fill',
];

/**
 * Changes-only mode for the zoning / dev-plan overlays: while on, only the
 * polygons stamped `_amended` draw, so a rezoned block stands out against an
 * otherwise empty overlay instead of being one colour among many. A filter,
 * not a data swap — it survives every setData and every visibility flip, so
 * turning an overlay on later still comes up narrowed.
 */
export function setOverlayChangesOnly(map, on) {
  for (const id of CHANGES_ONLY_OVERLAY_LAYERS) {
    if (map.getLayer(id)) map.setFilter(id, on ? ['==', ['get', '_amended'], true] : null);
  }
}

/** Show / hide the amber changes-only highlight on the result parcels. */
export function setChangesHighlightVisible(map, on) {
  const vis = on ? 'visible' : 'none';
  for (const id of ['changes-fill', 'changes-outline']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
}

/** `labelsOnly` keeps the zone lines and codes and drops the colour wash
 *  (the Zoning button's fourth state). */
export function setZoningVisible(map, visible, { labelsOnly = false } = {}) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['zoning-fill', 'zoning-line-casing', 'zoning-line', 'zoning-label']) {
    if (!map.getLayer(id)) continue;
    map.setLayoutProperty(id, 'visibility', id === 'zoning-fill' && labelsOnly ? 'none' : v);
  }
  // Above the Assessment Parcels lot lines (which would otherwise hide the
  // zone edge under every lot line), below the results and the subject.
  if (visible && map.getLayer('parcel-fill')) {
    for (const id of ['zoning-line-casing', 'zoning-line']) {
      if (map.getLayer(id)) map.moveLayer(id, 'parcel-fill');
    }
  }
}
export function setDevPlanVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['devplan-fill', 'devplan-line', 'devplan-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

export function setContamData(map, fc) {
  const src = map.getSource('contam');
  if (src) src.setData(fc);
}
export function setContamVisible(map, visible) {
  if (map.getLayer('contam-circle')) {
    map.setLayoutProperty('contam-circle', 'visibility', visible ? 'visible' : 'none');
  }
}

export function setTrafficData(map, fc) {
  const src = map.getSource('traffic');
  if (src) src.setData(fc);
}
export function setTrafficVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['traffic-circle', 'traffic-circle-town', 'traffic-town-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

export function setTrafficFlowData(map, fc) {
  const src = map.getSource('traffic-flow');
  if (src) src.setData(fc);
}
export function setTrafficFlowVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['traffic-flow-line', 'traffic-flow-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

// Change-history index (first/last snapshot) for the prior-outline popups;
// set by main.js once fetched. Null just drops the window's date words.
let priorOutlineIndex = null;
export function setPriorOutlineIndex(idx) { priorOutlineIndex = idx || null; }

export function setPriorOutlinesData(map, fc) {
  const src = map.getSource('prior-outlines');
  if (src) src.setData(fc || emptyFc());
}
export function setPriorOutlinesVisible(map, visible) {
  for (const id of ['prior-outlines-line', 'prior-outlines-hit']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
  }
}
/** The outlines that loaded sales actually sold as (empty FC clears). */
export function setSalePriorOutlinesData(map, fc) {
  const src = map.getSource('sale-prior-outlines');
  if (src) src.setData(fc || emptyFc());
}

export function setMbHighwaysData(map, fc) {
  const src = map.getSource('mb-highways');
  if (src) src.setData(fc);
}
export function setMbHighwaysVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['mb-highways-casing', 'mb-highways-line', 'mb-highways-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

/** Push the subject parcel onto its dedicated map layer. Pass an
 *  empty FC (or null) to clear the highlight. */
/** Kept parcels' outlines (lib/keptParcels.js toFeatureCollection). */
export function setKeptData(map, fc) {
  map.getSource('kept')?.setData(fc || emptyFc());
}

/**
 * The kept parcel last clicked in the tray (Jason, 2026-12-15): a solid
 * dark-magenta outline on a white casing over a stronger fill, so it
 * reads apart from the dashed kept outlines, the yellow results and the
 * red subject. Pass null to clear it. Its layers are made on first use
 * and lifted to the top on every call, so whatever was drawn since
 * (results, overlays) cannot hide it.
 *
 * `lines` (optional) open a small popup just above the parcel: the first
 * line bold (the address), the rest muted (roll, municipality). A click
 * on the map, or its ×, closes the popup but leaves the highlight;
 * clearing the highlight closes it.
 */
export const KEPT_FOCUS_IDS = ['kept-focus-fill', 'kept-focus-casing', 'kept-focus-line'];
let keptFocusPopup = null;
function keptFocusBox(lines) {
  const box = document.createElement('div');
  box.className = 'kept-focus-popup';
  lines.filter(Boolean).forEach((text, i) => {
    const el = document.createElement(i ? 'div' : 'strong');
    el.textContent = text;
    box.appendChild(el);
  });
  return box;
}
/**
 * Rewrite the open tray popup's lines (the subject was tagged, changed or
 * cleared, or a distance arrived) without moving the map. No-op when the
 * popup is closed: it then shows the new lines on the next tray click.
 */
export function updateKeptFocusLines(lines) {
  if (keptFocusPopup?.isOpen() && lines?.length) keptFocusPopup.setDOMContent(keptFocusBox(lines));
}
export function setKeptFocus(map, geometry, lines) {
  keptFocusPopup?.remove();
  keptFocusPopup = null;
  if (geometry && lines?.length) {
    try {
      const [minLon, , maxLon, maxLat] = bbox({ type: 'Feature', properties: {}, geometry });
      const box = keptFocusBox(lines);
      keptFocusPopup = new maplibregl.Popup({
        closeButton: true, closeOnClick: true, focusAfterOpen: false, anchor: 'bottom', offset: 6,
      })
        .setLngLat([(minLon + maxLon) / 2, maxLat])
        .setDOMContent(box)
        .addTo(map);
    } catch (err) {
      console.warn('setKeptFocus: popup failed', err);
    }
  }
  const data = {
    type: 'FeatureCollection',
    features: geometry ? [{ type: 'Feature', properties: {}, geometry }] : [],
  };
  const src = map.getSource('kept-focus');
  if (src) {
    src.setData(data);
  } else {
    if (!geometry) return;
    map.addSource('kept-focus', { type: 'geojson', data });
    map.addLayer({
      id: 'kept-focus-fill', type: 'fill', source: 'kept-focus',
      paint: { 'fill-color': KEPT_MAGENTA, 'fill-opacity': 0.28 },
    });
    map.addLayer({
      id: 'kept-focus-casing', type: 'line', source: 'kept-focus',
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 },
    });
    map.addLayer({
      id: 'kept-focus-line', type: 'line', source: 'kept-focus',
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#86198f', 'line-width': 4 },
    });
  }
  if (geometry) for (const id of KEPT_FOCUS_IDS) if (map.getLayer(id)) map.moveLayer(id);
}

export function setSubjectData(map, fc) {
  const empty = { type: 'FeatureCollection', features: [] };
  const src = map.getSource('subject');
  if (src) src.setData(fc || empty);
  // The marker at each subject polygon's middle (bbox midpoint, as the
  // popups use), so the subject is findable at a zoom where its outline
  // is a sliver.
  const pts = (fc?.features || [])
    .map((f) => polygonBboxMidpoint(f.geometry))
    .filter(Boolean)
    .map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } }));
  const ptSrc = map.getSource('subject-point');
  if (ptSrc) ptSrc.setData(pts.length ? { type: 'FeatureCollection', features: pts } : empty);
  if (pts.length) {
    for (const id of ['subject-point-circle', 'subject-point-label']) {
      if (map.getLayer(id)) map.moveLayer(id);
    }
  }
}

/**
 * Draw a circle of the supplied radius (km) around the centroid on the
 * subject-radius layer. Pass null/zero/no centroid to clear the ring.
 * The geometry is a 96-vertex polygon ring built with an equirectangular
 * approximation — accurate to <0.5 % at any latitude Manitoba covers,
 * which is well below the precision of the visual indicator anyway.
 */
export function setSubjectRadius(map, centroid, radiusKm) {
  const src = map.getSource('subject-radius');
  if (!src) return;
  if (!centroid || !Number.isFinite(radiusKm) || radiusKm <= 0) {
    src.setData({ type: 'FeatureCollection', features: [] });
    return;
  }
  const lng = centroid.lng ?? centroid[0];
  const lat = centroid.lat ?? centroid[1];
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    src.setData({ type: 'FeatureCollection', features: [] });
    return;
  }
  const STEPS = 96;
  const R = 6371; // mean earth radius in km
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const coords = [];
  for (let i = 0; i <= STEPS; i++) {
    const theta = (i / STEPS) * 2 * Math.PI;
    const dx = radiusKm * Math.cos(theta);
    const dy = radiusKm * Math.sin(theta);
    const dLat = (dy / R) * (180 / Math.PI);
    const dLng = (dx / R) * (180 / Math.PI) / cosLat;
    coords.push([lng + dLng, lat + dLat]);
  }
  src.setData({
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: { radiusKm },
      geometry: { type: 'Polygon', coordinates: [coords] },
    }],
  });
}

export function setMascData(map, fc) {
  const src = map.getSource('masc');
  if (src) src.setData(fc);
}
export function setMascRiverlotsData(map, fc) {
  const src = map.getSource('masc-riverlots');
  if (src) src.setData(fc);
}
export function setMascVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of [
    'masc-fill', 'masc-label',
    'masc-riverlots-fill', 'masc-riverlots-label',
  ]) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

export function setMascRiskAreasData(map, fc) {
  const src = map.getSource('masc-risk-areas');
  if (src) src.setData(fc);
}
export function setMascRiskAreasVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['masc-risk-area-fill', 'masc-risk-area-line', 'masc-risk-area-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

// ---- Flood zones ----
// One pair of setters for all five groups, keyed by group.key — the layers
// differ only in their data and their palette, both of which come from
// lib/flood.js, so five near-identical function pairs would be five places
// for them to drift.

const FLOOD_GROUP_BY_KEY = new Map(FLOOD_GROUPS.map((g) => [g.key, g]));

export function setFloodData(map, key, fc) {
  const group = FLOOD_GROUP_BY_KEY.get(key);
  if (!group) return;
  const src = map.getSource(group.source);
  if (src) src.setData(fc);
}

export function setFloodVisible(map, key, visible) {
  const group = FLOOD_GROUP_BY_KEY.get(key);
  if (!group) return;
  const v = visible ? 'visible' : 'none';
  for (const id of [group.fill, group.line]) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

// ---- WALLAS water rights ----

export function setTileDrainageData(map, fc) {
  const src = map.getSource('wallas-tile');
  if (src) src.setData(fc);
}
export function setTileDrainageVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['wallas-tile-fill', 'wallas-tile-line', 'wallas-tile-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

/** Lines and outlets arrive together from one viewport fetch, so they
 *  set and hide together — a tile run with no outlet (or the reverse)
 *  would just look like missing data. */
export function setTileNetworkData(map, { lines, outlets }) {
  const lineSrc = map.getSource('wallas-tile-network');
  if (lineSrc) lineSrc.setData(lines || { type: 'FeatureCollection', features: [] });
  const outletSrc = map.getSource('wallas-tile-outlets');
  if (outletSrc) outletSrc.setData(outlets || { type: 'FeatureCollection', features: [] });
}
export function setTileNetworkVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['wallas-tile-network-line', 'wallas-tile-outlet-point']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

export function setIrrigationData(map, fc) {
  const src = map.getSource('wallas-irrigation');
  if (src) src.setData(fc);
}
export function setIrrigationVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['wallas-irrigation-fill', 'wallas-irrigation-line']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

export function setCliAgrVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['cli-agr-fill', 'cli-agr-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

// CLI tri-state mode mirror. main.js's toggleCliOverlay owns the cycle
// (null → 'capability' → 'identity' → null); it broadcasts each change
// in here so readOverlaysAt can stamp the right label onto muniParcelHtml
// hover/click popups without main.js having to leak into map.js. Stays
// null when the CLI layer is off — readOverlaysAt skips the CLI block
// in that case, same as it does for any hidden overlay.
let currentCliPaintMode = null;
export function setCliPaintMode(mode) {
  currentCliPaintMode = mode || null;
}

export function setSoilSurveyData(map, fc) {
  const src = map.getSource('soil-survey');
  if (src) src.setData(fc);
}
export function setSoilSurveyLabelsData(map, fc) {
  const src = map.getSource('soil-survey-labels');
  if (src) src.setData(fc);
}
export function setSoilSurveyVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['soil-survey-fill', 'soil-survey-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

export function setSurveyGridData(map, fc) {
  const src = map.getSource('survey-grid');
  if (src) src.setData(fc);
  // Push a parallel Point FC into the dedicated label source. Each
  // input polygon (DLS section) becomes one Point at its centroid —
  // labels rendered from a Point can't be tile-clipped into multiple
  // copies the way a Polygon can. River-lot features (kind='riverlot')
  // are filtered out so they don't get section-style labels.
  const ptSrc = map.getSource('survey-grid-points');
  if (ptSrc) ptSrc.setData(sectionLabelPointsFc(fc));
}

function sectionLabelPointsFc(fc) {
  const out = [];
  for (const f of fc?.features || []) {
    if (f?.properties?.kind === 'riverlot') continue;
    const c = polygonCentroid(f);
    if (!c) continue;
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: c },
      properties: { ...(f.properties || {}) },
    });
  }
  return { type: 'FeatureCollection', features: out };
}

function polygonCentroid(f) {
  const coords = f?.geometry?.coordinates?.[0];
  if (!Array.isArray(coords) || coords.length === 0) return null;
  let cx = 0, cy = 0, n = 0;
  // Skip the closing duplicate point (last == first in a GeoJSON
  // ring) so the average isn't biased.
  const last = coords.length - 1;
  const ringEnd = (
    coords[last] && coords[0]
    && coords[last][0] === coords[0][0]
    && coords[last][1] === coords[0][1]
  ) ? last : coords.length;
  for (let i = 0; i < ringEnd; i++) {
    const p = coords[i];
    if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
      cx += p[0]; cy += p[1]; n++;
    }
  }
  return n > 0 ? [cx / n, cy / n] : null;
}
export function setSurveyGridVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of ['survey-grid-line', 'survey-grid-riverlot', 'survey-grid-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
  map._surveyGridVisible = !!visible;
  applySectionGridTilesVisibility(map);
}

/**
 * Switch the grid between the province-wide PMTiles sections (no muni in
 * scope) and the per-muni GeoJSON in `survey-grid`. River lots stay on the
 * GeoJSON source either way. Stored on the map rather than the module so the
 * off-screen snapshot-export map (snapshotExport.js) never inherits it.
 */
export function setSectionGridTilesActive(map, active) {
  map._sectionGridTilesActive = !!active;
  applySectionGridTilesVisibility(map);
}

function applySectionGridTilesVisibility(map) {
  const v = map._surveyGridVisible && map._sectionGridTilesActive ? 'visible' : 'none';
  for (const id of ['section-grid-tiles-line', 'section-grid-tiles-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

/**
 * Feature id for each municipality, keyed by MUNI_LIST_NAME_WITH_TYPE —
 * the field the Property Search dropdown's values match against. Built
 * when the boundaries FC lands, and needed because setFeatureState
 * addresses features by id, not by a property value.
 */
let muniBoundaryIdByName = new Map();

/** The id currently carrying the `selected` state, so clearing it is one
 *  write rather than a sweep across all ~190 municipalities. */
let muniBoundarySelectedId = null;

/** [w,s,e,n] per feature id, so the hover rule can ask whether the whole
 *  municipality is on screen. Computed once with the ids, not per event —
 *  turf's bbox walks every ring of a 190-feature FC. */
let muniBoundaryBboxById = new Map();

/**
 * The current viewport as [w,s,e,n], to compare against a municipality's
 * own extent. getBounds() already accounts for rotation and pitch — it
 * returns the box around what is actually visible.
 */
function viewBboxOf(map) {
  const b = map.getBounds?.();
  if (!b) return null;
  return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
}

export function setMuniBoundariesData(map, fc) {
  // Positional ids: MUNI_LIST_NAME_WITH_TYPE is the natural key but is a
  // string, and MapLibre feature ids must be numeric to be addressable
  // by setFeatureState. Stamp the index and keep the name lookup beside it.
  muniBoundaryIdByName = new Map();
  // New data means every feature-state is gone; forget which id held the
  // selection so the next clear doesn't write to a stale one.
  muniBoundarySelectedId = null;
  muniBoundaryBboxById = new Map();
  (fc?.features || []).forEach((f, i) => {
    f.id = i;
    const name = f.properties?.MUNI_LIST_NAME_WITH_TYPE;
    if (name) muniBoundaryIdByName.set(String(name), i);
    try {
      const bb = bbox(f);
      if (bb.every(Number.isFinite)) muniBoundaryBboxById.set(i, bb);
    } catch { /* a malformed geometry just loses the whole-muni exception */ }
  });
  const src = map.getSource('muni-boundaries');
  if (src) src.setData(fc);
}

/**
 * Paint the blue "selected" outline on one municipality, clearing any
 * previous one. Pass a falsy name to clear the selection outright.
 *
 * The name is matched against MUNI_LIST_NAME_WITH_TYPE; callers holding a
 * Roll-Entry `Muni_Name_With_Typ` value that differs in punctuation should
 * resolve it first (main.js owns that tolerant match). An unmatched name
 * clears rather than throwing — the outline is a cue, not state.
 */
export function setMuniBoundarySelected(map, muniName) {
  if (!map.getSource('muni-boundaries')) return;
  if (muniBoundarySelectedId != null) {
    map.setFeatureState(
      { source: 'muni-boundaries', id: muniBoundarySelectedId },
      { selected: false },
    );
    muniBoundarySelectedId = null;
  }
  const id = muniName ? muniBoundaryIdByName.get(String(muniName)) : undefined;
  if (id == null) return;
  map.setFeatureState({ source: 'muni-boundaries', id }, { selected: true });
  muniBoundarySelectedId = id;
}

/**
 * Click a municipality on the map to drive the Property Search dropdown —
 * the same "point at it rather than find it in a list of 180" affordance
 * the Sales Analysis tab has.
 *
 * `isEnabled()` is consulted on every event rather than the handlers being
 * attached and detached, so the caller can gate it on live state (which tab
 * is showing, whether a search has already run) without re-wiring. While it
 * returns false the layer is inert: no pointer cursor, no hover tint, no
 * click — it must not look clickable when it isn't.
 *
 * `onPick(muniName)` receives the MUNI_LIST_NAME_WITH_TYPE value.
 */
export function wireMuniBoundaryPicker(map, { onPick, isEnabled } = {}) {
  // The gating logic lives in lib/muniPicker.js so it can be tested under
  // node — this file can't be, and the map needs a compositing canvas to
  // initialise at all. Everything here is the MapLibre plumbing.
  const picker = createMuniPicker({
    isEnabled,
    // Nothing on this backdrop answers while you are zoomed inside a loaded
    // municipality — the rule is muniBackdropInert(), tested under node. It
    // reads the state, not the feature, so it takes no id: the neighbours
    // have to go quiet too. The loaded id is the same one the blue selected
    // outline uses, so the two can never disagree.
    isInert: () => muniBackdropInert({
      loadedId: muniBoundarySelectedId,
      loadedBbox: muniBoundaryBboxById.get(muniBoundarySelectedId),
      viewBbox: viewBboxOf(map),
    }),
    onPick,
    setHover: (id, on) => {
      if (id == null) return;
      map.setFeatureState({ source: 'muni-boundaries', id }, { hover: on });
    },
    setCursor: (cursor) => { map.getCanvas().style.cursor = cursor; },
  });

  // Two ways this backdrop has to stand down, and they are different.
  //
  // A tool owning the pointer (measure, shape draw) disarms it everywhere:
  // every click is placing geometry. The hover is spelled out here rather
  // than left to onLayerClick because this picker writes the cursor itself
  // rather than through setHoverCursor(), so its pointer would otherwise
  // overwrite the draw tool's crosshair.
  //
  // ANYTHING drawn over the boundaries disarms it at that point — search
  // results, zoning, dev plan, Assessment Parcels, a soil polygon. This is
  // the lowest vector layer on the map, so it answers only where it is the
  // only thing there. isEnabled()'s !searchHasRun was meant to cover this
  // but only knows about search results.
  //
  // ...with one exception, hoverDefersToContent(): the loaded municipality
  // answers on the cursor being inside it and nothing else. See that
  // function — deferring is what made it flash across every road.
  const evaluateHover = (point, featureId) => {
    if (isMeasuring() || isShapeDrawing()) { picker.mouseLeave(); return; }
    if (hoverDefersToContent({ featureId, loadedId: muniBoundarySelectedId })
        && contentLayerOwnsPoint(map, point)) {
      picker.mouseLeave();
      return;
    }
    // Whether the loaded muni tints at this zoom is isInert's call.
    picker.mouseMove(featureId);
  };

  map.on('mousemove', 'muni-boundaries-fill', (e) => {
    evaluateHover(e.point, e.features?.[0]?.id);
  });
  map.on('mouseleave', 'muni-boundaries-fill', () => picker.mouseLeave());

  // Zooming changes the answer without the mouse moving: zoom in past the
  // loaded muni's extent and the tint under a parked cursor has to go, zoom
  // back out and it comes back. The hover handlers only fire on movement,
  // so re-run the rule at the last known pointer position when the view
  // settles. Tracked map-wide rather than off the layer's own mousemove so
  // the point is still right after the cursor has crossed onto something
  // drawn over the boundaries.
  let lastPoint = null;
  map.on('mousemove', (e) => { lastPoint = e.point; });
  map.on('mouseout', () => { lastPoint = null; });
  map.on('moveend', () => {
    if (!lastPoint || !map.getLayer('muni-boundaries-fill')) return;
    const f = map.queryRenderedFeatures(lastPoint, { layers: ['muni-boundaries-fill'] })[0];
    if (!f) { picker.mouseLeave(); return; }
    evaluateHover(lastPoint, f.id);
  });

  onLayerClick(map, 'muni-boundaries-fill', (e) => {
    if (contentLayerOwnsPoint(map, e.point)) return;
    // The id goes with the name so the picker can refuse a click on an
    // inert municipality — the loaded one, zoomed in past its own extent.
    const f = e.features?.[0];
    picker.click(f?.properties?.MUNI_LIST_NAME_WITH_TYPE, f?.id);
  });

  // Gating is state the caller changes at will; expose the nudge so a
  // freshly-disabled layer drops its stale hover tint immediately rather
  // than at the next mouse move.
  return { refresh: () => picker.refresh() };
}

/**
 * Feed the GeoJSON fabric source. Since the fill, line and label layers
 * moved to the PMTiles archive this drives ONE layer —
 * muni-parcels-landcover-fill — because that layer paints from `_lcColor`,
 * stamped onto the features at runtime from the land-cover shard, which a
 * static tile cannot carry. main.js only calls this when Land Cover (or a
 * path that stamps onto the same FC) is actually in use; toggling
 * Assessment Parcels on its own no longer fetches anything.
 */
export function setMuniParcelsData(map, fc) {
  const src = map.getSource('muni-parcels');
  if (src) src.setData(fc);
}

/**
 * Wire up a `.parcel-coords-copy` anchor inside the supplied popup so
 * clicking it copies the centroid as "lat, lng" (six-decimal precision)
 * to the clipboard. Briefly flips the link text to "Copied!" to confirm.
 * The popup's getElement() is the rendered DOM container; querying for
 * the anchor from there scopes the listener to THIS popup instance
 * (multiple popups stacked from different layers each get their own).
 */
/**
 * Turn a popup anchor into a copy-to-clipboard button.
 *
 * Shared by the GPS Coordinates and N1 ID links so the clipboard fallback
 * below is written once. Anchors rendered into a HOVER popup are never wired
 * — that popup is gone by the time the pointer reaches the link — so the
 * markup appears in both and only the sticky click popup acts on it.
 *
 * Exported for the results grid's N1 ID cell, which is the same affordance
 * in a different container. The fallback is the reason to share rather than
 * reimplement: it is the part that is easy to get wrong and never notice,
 * since navigator.clipboard works on every host a developer tests on.
 */
export function wireCopyAnchor(anchor, text) {
  if (!anchor || !text) return;
  anchor.addEventListener('click', (ev) => {
    ev.preventDefault();
    const onSuccess = () => {
      const original = anchor.textContent;
      anchor.textContent = 'Copied!';
      setTimeout(() => { anchor.textContent = original; }, 1500);
    };
    const onFailure = () => { anchor.textContent = 'Copy failed'; };
    const legacyCopy = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) onSuccess(); else onFailure();
      } catch { onFailure(); }
    };
    // navigator.clipboard requires a secure context (HTTPS / localhost);
    // fall back to the legacy execCommand path on http://0.0.0.0-style
    // dev hosts where it's missing, AND when it rejects: an embedded
    // webview can deny clipboard-write even on localhost (Winnipeg's
    // wireCopyAnchor does the same).
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(onSuccess, legacyCopy);
    } else {
      legacyCopy();
    }
  });
}

function wireCoordsCopy(popup, lngLat) {
  if (!popup || !Array.isArray(lngLat)) return;
  const [lng, lat] = lngLat;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return;
  wireCopyAnchor(
    popup.getElement?.()?.querySelector('.parcel-coords-copy'),
    `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
  );
}

/**
 * Wire every `.parcel-roll-copy` anchor in a mounted popup. The roll comes
 * off the anchor's own data-roll (same pattern as wireN1Copy and the
 * Winnipeg sister app's wireRollCopy), so the call site never has to be
 * told which parcel the popup drew.
 */
function wireRollCopy(popup) {
  for (const anchor of popup?.getElement?.()?.querySelectorAll('.parcel-roll-copy') || []) {
    wireCopyAnchor(anchor, anchor.dataset.roll || '');
    addKeepLink(anchor);
  }
  // Rides along here because every popup that wires Copy Roll draws the
  // Sales history link under it.
  wireSalesHistory(popup);
}

/**
 * A "Keep" link beside each Copy Roll in a popup: adds the parcel to Kept
 * parcels (the sidebar cart), so a neighbour or a sale can join the set
 * without a search of its own. Every popup with Copy Roll gets one: a
 * search result, a sale in Sales Analysis, an All Assessment Parcels
 * parcel. Municipality + roll + address only; main.js fetches the outline.
 * Skipped when the popup's record carries no municipality number, since a
 * Manitoba roll alone does not name a parcel.
 */
function addKeepLink(copyAnchor) {
  const { muniNo, rollTxt, muni, address } = copyAnchor.dataset;
  if (!muniNo || !rollTxt) return;
  if (copyAnchor.parentElement?.querySelector('.parcel-keep')) return;
  const keep = document.createElement('a');
  keep.href = '#';
  keep.className = 'parcel-keep';
  keep.setAttribute('role', 'button');
  const label = copyAnchor.dataset.roll || rollTxt;
  const paint = () => {
    const kept = keptParcels.has(muniNo, rollTxt);
    keep.textContent = kept ? 'Kept ✓' : 'Keep';
    keep.classList.toggle('parcel-keep-done', kept);
    keep.title = kept
      ? `Roll ${label} is in Kept parcels (sidebar). Click to take it out.`
      : `Add roll ${label} to Kept parcels (sidebar), to map it together with other searches`;
  };
  paint();
  keep.addEventListener('click', (e) => {
    e.preventDefault();
    if (keptParcels.has(muniNo, rollTxt)) keptParcels.remove(muniNo, rollTxt);
    else keptParcels.add([{ muniNo, roll: rollTxt, muni, address }]);
    paint();
  });
  copyAnchor.after(document.createTextNode('  ·  '), keep);
}

/** Show and wire the popup's Sales history link where there are sales. */
function wireSalesHistory(popup) {
  for (const anchor of popup?.getElement?.()?.querySelectorAll('.parcel-sales-history') || []) {
    anchor.addEventListener('click', (e) => {
      e.preventDefault();
      const { roll, muni, address, mao } = anchor.dataset;
      if (!roll || !muni) return;
      openSalesHistory({
        municipality: muni,
        roll,
        label: address || `Roll ${roll}`,
        maoUrl: mao || null,
      });
    });
    salesHistoryAvailable().then((ok) => {
      const wrap = anchor.closest('.parcel-sales-history-wrap');
      if (wrap && anchor.isConnected) wrap.classList.toggle('is-on', !!ok);
    });
  }
}

/**
 * The Sales history link for a parcel (Winnipeg's, 2026-12-01): its own
 * line under Copy Roll / GPS, ruled off above and below. Drawn hidden —
 * wireSalesHistory shows it only where this browser has sales to read (an
 * imported MAO sales database or loaded sales), so the rules hide with it
 * for everyone else. Appended to the Copy Roll line rather than pushed as
 * its own, so no <br> lands between them (style.css drops the one after).
 */
function salesHistoryHtml(p) {
  const roll = rollDisplayFor(p);
  const muni = p?.Muni_Name_With_Typ;
  if (!roll || !muni) return '';
  const mao = currentMaoUrl(p.Roll_No_Txt) || safeExternalUrl(p.Asmt_Rpt_Url) || '';
  const address = p.Property_Address || p._address || '';
  return '<span class="parcel-sales-history-wrap"><a href="#" class="parcel-sales-history" role="button"'
    + ` data-roll="${escapeHtml(roll)}" data-muni="${escapeHtml(muni)}"`
    + ` data-address="${escapeHtml(String(address))}" data-mao="${escapeHtml(mao)}"`
    + ' title="Every sale of this property in your MAO sales database, unfiltered (read locally)">Sales history</a></span>';
}

/**
 * The Copy Roll anchor. Copies the roll exactly as the popup displays it
 * (rollDisplayFor — the trailing ".000" dropped), so what lands on the
 * clipboard is what the user just read. Mirrors Winnipeg's rollCopyLink.
 */
function rollCopyLink(p) {
  const roll = rollDisplayFor(p);
  if (!roll) return null;
  const safe = escapeHtml(roll);
  // Municipality number + the raw roll ride along for the Keep link
  // (addKeepLink): a Manitoba roll alone does not name a parcel.
  const m = String(p?.Municipality || '').match(/^\s*(\d+)\s*-/);
  const keep = m && p?.Roll_No_Txt != null
    ? ` data-muni-no="${m[1]}" data-roll-txt="${escapeHtml(String(p.Roll_No_Txt))}"`
      + ` data-muni="${escapeHtml(String(p.Muni_Name_With_Typ || ''))}"`
      + ` data-address="${escapeHtml(String(p.Property_Address || p._address || ''))}"`
    : '';
  return `<a href="#" class="parcel-roll-copy" role="button" data-roll="${safe}"${keep}`
    + ` title="Copy roll number ${safe} to the clipboard">Copy Roll</a>`;
}

/** Copy Roll + GPS Coordinates on one action row, Winnipeg's layout.
 *  nowrap on GPS so a narrow popup breaks between the links, not inside one. */
function copyActionsLine(p) {
  const gps = '<a href="#" class="parcel-coords-copy" role="button" style="white-space:nowrap" title="Copy parcel centroid (lat, lng) to clipboard">GPS Coordinates</a>';
  const roll = rollCopyLink(p);
  return (roll ? `${roll} &nbsp;·&nbsp; ${gps}` : gps) + salesHistoryHtml(p);
}

/**
 * Wire the N1 ID copy link(s) in a click popup. The value comes off the
 * anchor's own data-n1 rather than being threaded through the call site,
 * because the popup HTML is the only thing that knows which sale it drew.
 */
function wireN1Copy(popup) {
  for (const anchor of popup?.getElement?.()?.querySelectorAll('.parcel-n1-copy') || []) {
    wireCopyAnchor(anchor, anchor.dataset.n1 || '');
  }
}

/** Wire the click-popup action that reveals this parcel's results-table row. */
function wireJumpToList(popup, rowKey, onFeatureClick) {
  if (rowKey == null || typeof onFeatureClick !== 'function') return;
  const anchor = popup.getElement?.()?.querySelector('.parcel-jump-to-list');
  if (!anchor) return;
  anchor.addEventListener('click', (ev) => {
    ev.preventDefault();
    // Keep this popup-only action from bubbling back through the map's
    // parcel click handlers. The table callback must have exactly one
    // invocation path: this explicit link.
    ev.stopPropagation();
    onFeatureClick(rowKey);
  });
}

export function setMuniParcelsVisible(map, visible) {
  muniLabelsWanted = !!visible;
  applyParcelLabelVisibility(map);
}

// Which lot lines and roll / address labels draw. Today's (the Assessment
// Parcels layer's) and the as-of ones never show together: while a snapshot
// is loaded the as-of parcels take over, lines and labels alike, whenever
// today's would show or the snapshot's own Parcels layer is switched on.
// Assessment Parcels under an as-of date therefore draws that date's lot
// lines, not today's grey ones under as-of labels.
let muniLabelsWanted = false;      // Assessment Parcels is on
let asOfLabelsLoaded = false;      // a snapshot's parcels are loaded
let asOfParcelsLayerOn = false;    // Historical > Layers > Parcels is on
function applyParcelLabelVisibility(map) {
  const today = muniLabelsWanted && !asOfLabelsLoaded;
  const asOf = asOfLabelsLoaded && (muniLabelsWanted || asOfParcelsLayerOn);
  for (const [ids, on] of [
    [['muni-parcels-fill', 'muni-parcels-line', 'muni-parcels-label', 'muni-parcels-civic-label'], today],
    [['historical-parcels-fill', 'historical-parcels-line', 'historical-parcels-label', 'historical-parcels-civic-label'], asOf],
  ]) {
    for (const id of ids) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    }
  }
  // The badges sit above the roll numbers only while those draw.
  repositionParcelNumbers(map);
}

/**
 * Force the basemap to satellite (Esri imagery + reference/transportation
 * overlays) or back to streets (Protomaps). Same layer-visibility swap
 * the top-right basemap menu performs, exposed as a function so the
 * offscreen snapshot-export map can switch to satellite without a UI control.
 */
export function setBasemapSatellite(map, on) {
  const imgVis = on ? 'visible' : 'none';
  const streetsVis = on ? 'none' : 'visible';
  for (const id of ['esri-imagery', 'esri-transportation', 'esri-reference']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', imgVis);
  }
  for (const id of STREETS_LAYER_IDS) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', streetsVis);
  }
  if (map.getLayer('nrcan-elevation')) {
    map.setLayoutProperty('nrcan-elevation', 'visibility', 'none');
  }
  for (const id of ['nrcan-transportation-geometry', 'nrcan-transportation-labels']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
  }
  // The optional aerial ortho (present only when configured) underlays Esri
  // outside MLI coverage. Force it off here so callers that request satellite,
  // notably snapshot export, get deterministic Esri imagery. The menu re-shows
  // it only for the explicit MLI state.
  if (map.getLayer('ortho-mb')) map.setLayoutProperty('ortho-mb', 'visibility', 'none');
  applyMuniParcelsBasemapStyle(map);
}

/** Show / hide the Wayback historical-imagery basemap layer. */
export function setWaybackVisible(map, on) {
  if (map.getLayer('wayback-imagery')) {
    map.setLayoutProperty('wayback-imagery', 'visibility', on ? 'visible' : 'none');
  }
  applyMuniParcelsBasemapStyle(map);
}

/** Swap the Wayback source to a specific release's tiles in place. Uses
 *  RasterTileSource.setTiles so the source (and its place in the layer
 *  stack) stays put — no remove/re-add flicker. */
export function setWaybackRelease(map, release) {
  const src = map.getSource('wayback');
  if (src && typeof src.setTiles === 'function') {
    src.setTiles([waybackTileUrl(release)]);
  }
}

/**
 * Show / hide the land-cover overlay fill (result parcels coloured by
 * dominant 2020 land-cover bucket). The colour comes from each parcel's
 * `_lcColor`, stamped in main.js; this only flips the layer's visibility.
 */
export function setLandCoverVisible(map, on) {
  const vis = on ? 'visible' : 'none';
  for (const id of ['landcover-fill', 'muni-parcels-landcover-fill']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
}

/** Show / hide the Crop History overlay (parcels coloured by the cover group
 *  of their last observed crop-inventory year). Colour comes from `_lfColor`,
 *  stamped in main.js; this only flips visibility. */
export function setLandfactsVisible(map, on) {
  const vis = on ? 'visible' : 'none';
  for (const id of ['landfacts-fill', 'muni-parcels-landfacts-fill']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
}

/**
 * Show / hide the multi-family new-construction overlay — result parcels and
 * the muni fabric coloured by the year an apartment-scale building landed on
 * the roll, each with a same-colour outline so a lone flagged block still
 * reads at town-wide zoom. Colour comes from `_mfnbColor`, stamped in main.js
 * from the mf-newbuild shards; this only flips visibility.
 */
export function setMfNewbuildVisible(map, on) {
  const vis = on ? 'visible' : 'none';
  for (const id of ['mfnb-fill', 'mfnb-outline',
                    'muni-parcels-mfnb-fill', 'muni-parcels-mfnb-outline']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
}

/**
 * Show / hide the standing multi-family inventory overlay. Colour comes from
 * `_mfInvColor`, stamped in main.js and re-stamped whenever the dwelling-unit
 * threshold changes; this only flips visibility.
 */
export function setMfInventoryVisible(map, on) {
  const vis = on ? 'visible' : 'none';
  for (const id of ['mfinv-fill', 'mfinv-outline',
                    'muni-parcels-mfinv-fill', 'muni-parcels-mfinv-outline']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
}

/**
 * Which themed overlays currently own the result highlight.
 *
 * Re-writes the selection kit's three opacities so a parcel an overlay is
 * painting stops also wearing the yellow — see lib/overlayHighlight.js for
 * why (the pale end of a ramp over 40% yellow renders apricot, and the layer
 * ends up looking like two different things). Called from main.js every time
 * one of those overlays goes on or off; `keys` is whichever are painting now.
 */
export function setActiveOverlays(map, keys) {
  activeOverlays = [...(keys || [])];
  applySelectionOpacity(map);
  applyDuLabels(map);
}

/**
 * Point the per-parcel unit-count layers at the overlays currently painting,
 * and switch them off when none is.
 *
 * Filter AND text-field, not just visibility: the stamps outlive their
 * overlay on purpose (a re-toggle is a repaint, not a refetch), so a layer
 * asking only "has a DU stamp" labels parcels whose overlay was switched off
 * — 13 bare numbers over unpainted parcels in Niverville, some of them stale,
 * since nothing re-stamps a roll while its overlay is off.
 */
function applyDuLabels(map) {
  const on = duLabelFilter(activeOverlays);
  const field = duLabelTextField(activeOverlays);
  const vis = field === '' ? 'none' : 'visible';
  for (const id of ['du-label', 'muni-parcels-du-label']) {
    if (!map.getLayer(id)) continue;
    map.setFilter(id, on);
    map.setLayoutProperty(id, 'text-field', field);
    // The disc is sized from the string being printed, so it moves with the
    // field — point it at the old stamp and a two-digit count from the other
    // overlay would sit on a one-digit badge. Nothing to re-point when no
    // overlay is painting; the layer is going dark in the same pass.
    if (field !== '') map.setLayoutProperty(id, 'icon-image', duBadgeImageExpr(field));
    map.setLayoutProperty(id, 'visibility', vis);
  }
}

/**
 * Show / hide the new-condo-development overlay — result parcels and the muni
 * fabric coloured by development type or year, each with a same-colour
 * outline. Colour comes from `_condoColor`, stamped in main.js from the
 * condo-dev shards; this only flips visibility.
 */
export function setCondoDevVisible(map, on) {
  const vis = on ? 'visible' : 'none';
  for (const id of ['condodev-fill', 'condodev-outline',
                    'muni-parcels-condodev-fill', 'muni-parcels-condodev-outline',
                    'condo-du-label']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
}

/**
 * Feed the condo plan-total labels — one point per condo plan, `du` carrying
 * the development's unit count. main.js groups the painted unit rolls by plan
 * and hands the result here; see condoDuLabelLayer() for why the count is
 * drawn per development rather than per roll.
 */
export function setCondoDuLabelData(map, fc) {
  const src = map.getSource('condo-du-labels');
  if (src) src.setData(fc || emptyFc());
}

/**
 * Show / hide the water-influence overlay (result parcels coloured by
 * waterfront classification, plus a same-colour outline so the parcel still
 * reads under a zoning or dev-plan fill). Colour comes from each parcel's
 * `_waterColor`, stamped in main.js from the water shards; this only flips
 * visibility.
 *
 * Unlike the land-cover toggle there is no muni-wide fabric twin — the water
 * shards are stamped onto the RESULT SET only, so painting the whole fabric
 * would show a mostly-empty layer that silently disagrees with the grid.
 */
export function setWaterInfluenceVisible(map, on) {
  const vis = on ? 'visible' : 'none';
  for (const id of ['water-fill', 'water-outline']) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
  // Suppress the generic yellow result fill while water colouring is on.
  // `water-fill` paints at 0.7 OVER `parcel-fill`'s #ffea00, so the yellow
  // tinted through every water colour — blues came out muddied and greenish,
  // and the paler the class the worse it got. Silencing the yellow is what
  // lets a genuinely light near-water blue read as blue.
  //
  // Opacity, NOT visibility: `parcel-fill` is the hit-test layer for parcel
  // hover and click (queryRenderedFeatures against 'parcel-fill' in several
  // handlers below), and `visibility: none` would drop it out of those
  // queries and kill the popups. A zero-opacity layer still hit-tests.
  parcelFillBase = on ? 0 : PARCEL_FILL_OPACITY;
  applySelectionOpacity(map);
}

// Year the historical layers are currently showing — read by the historical
// click popups so each tooltip can state its as-of year.
let historicalYear = null;
// by_roll lineage map for the loaded muni (predecessors/successors per roll).
let historicalLineage = null;
// roll → today's MAO assessment-report URL (Map), stamped from the current
// muni fetch in main.js. Lets popups link a historical roll (and its lineage
// "→ became" rolls) to the CURRENT MAO page.
let historicalCurrentUrls = null;

/**
 * Feed the historical (as-of-date) compare layers. `data` carries any of
 * { parcels, zoning, devplan } GeoJSON FeatureCollections (or null to clear
 * that layer) plus the `year` they're from, the `lineage` by_roll map, and
 * `currentUrls` (roll → today's MAO URL). main.js fetches these for the muni.
 */
export function setHistoricalData(map, data = {}) {
  hideAsOfHover?.();
  historicalYear = data.year ?? historicalYear;
  if ('lineage' in data) historicalLineage = data.lineage;
  if ('currentUrls' in data) historicalCurrentUrls = data.currentUrls;
  const set = (srcId, fc) => { const s = map.getSource(srcId); if (s) s.setData(fc || emptyFc()); };
  set('historical-parcels', data.parcels);
  set('historical-labels', data.parcels ? asOfLabelPoints(data.parcels, {
    rollDisplay, civicAddress: civicAddressOrEmpty, acres: featureAcres,
  }) : null);
  asOfLabelsLoaded = !!data.parcels;
  applyParcelLabelVisibility(map);
  if (map.getLayer('historical-parcels-hit')) {
    map.setLayoutProperty('historical-parcels-hit', 'visibility', data.parcels ? 'visible' : 'none');
  }
  // Same `_amended` stamp as the live overlays, so Changes only narrows the
  // as-of layers too (the shards carry ZBL_A / AMENDMENT_DESCRIPTION / DPA_BYLAW).
  set('historical-zoning',  stampAmended(data.zoning,  zoningBylawText));
  set('historical-devplan', stampAmended(data.devplan, devPlanBylawText));
  // Colour each polygon by its own category, so the layer shows the muni's
  // actual mix instead of one flat wash. Returned for the legend.
  historicalZoningLegend  = setHistoricalCategoryPaint(map, 'historical-zoning-fill',  data.zoning,  'ZONE',     '#7c3aed');
  historicalDevplanLegend = setHistoricalCategoryPaint(map, 'historical-devplan-fill', data.devplan, 'DES_NAME', '#0d9488');
}

// Legend rows for whatever the last setHistoricalData() loaded — [{code, color}],
// read by main.js to render the swatch list beside the map.
let historicalZoningLegend = [];
let historicalDevplanLegend = [];
export function getHistoricalLegend(which) {
  return which === 'zoning' ? historicalZoningLegend : historicalDevplanLegend;
}

/**
 * Paint one historical fill layer by a categorical property.
 *
 * Colours come from `colorForZoneCode`, the SAME hash palette the live zoning
 * overlay uses, so a given zone code is the identical colour in the historical
 * and current views. That is the point: comparing eras means comparing
 * colours, and a per-layer palette would have made RSD-then and RSD-now look
 * like different zones.
 *
 * @returns {Array<{code:string,color:string}>} legend rows, sorted by code.
 */
function setHistoricalCategoryPaint(map, layerId, fc, field, fallback) {
  if (!map.getLayer(layerId)) return [];
  const codes = new Set();
  for (const f of fc?.features || []) {
    const v = String(f?.properties?.[field] ?? '').trim();
    if (v && v !== 'null') codes.add(v);
  }
  const sorted = [...codes].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const legend = sorted.map((code) => ({ code, color: colorForZoneCode(code) }));
  // `match` needs at least one pair; with none, fall back to the flat colour.
  if (legend.length === 0) {
    map.setPaintProperty(layerId, 'fill-color', fallback);
    return [];
  }
  const pairs = [];
  for (const { code, color } of legend) pairs.push(code, color);
  map.setPaintProperty(layerId, 'fill-color',
    ['match', ['coalesce', ['get', field], ''], ...pairs, fallback]);
  return legend;
}

// Today's MAO URL for a roll, if that roll still exists in current data.
function currentMaoUrl(roll) {
  if (!roll || !historicalCurrentUrls) return null;
  const u = historicalCurrentUrls.get ? historicalCurrentUrls.get(roll) : historicalCurrentUrls[roll];
  return safeExternalUrl(u);
}

// Render a roll as a link to its CURRENT MAO page when one exists, else plain.
function rollMaoLink(roll, title) {
  const txt = escapeHtml(String(roll));
  const safe = currentMaoUrl(roll);
  return safe
    ? `<a href="${safe}" target="_blank" rel="noreferrer" title="${escapeHtml(title)}">${txt}</a>`
    : txt;
}

// Inferred lineage block for a historical parcel popup (from the by_roll map).
function lineageHtml(roll) {
  const rec = historicalLineage ? historicalLineage[roll] : null;
  if (!rec) return '';
  // Successors ("→ became") are TODAY's parcels — link each to its current MAO
  // page. Predecessors ("← from") are older rolls that usually no longer exist,
  // so they stay plain text.
  const list = (arr, max = 6, linked = false) => {
    const rolls = (arr || []).map((x) => x.roll);
    const shown = rolls.slice(0, max).map((r) =>
      linked ? rollMaoLink(r, `Open roll ${r} on Manitoba Assessment Online (current)`) : escapeHtml(String(r)));
    const extra = rolls.length > max ? ` +${rolls.length - max} more` : '';
    return shown.join(', ') + extra;
  };
  const rows = [];
  if (rec.predecessors?.length) rows.push(`<strong>← from</strong> ${list(rec.predecessors)}`);
  if (rec.successors?.length)   rows.push(`<strong>→ became</strong> ${list(rec.successors, 6, true)} (${rec.successors.length})`);
  if (!rows.length) return '';
  // rec.type is the weekly change history's relation (lib/parcelHistory.js
  // lineageByRoll), e.g. subdivision_retained_parent.
  const type = rec.type ? escapeHtml(String(rec.type).replace(/_/g, ' ')) : 'inferred';
  return `<div style="margin-top:5px;border-top:1px solid #eee;padding-top:4px">`
    + `<strong style="color:#b45309">Lineage</strong> <span style="color:#888">(${type})</span><br>`
    + rows.join('<br>')
    + `<br><small style="color:#888">Inferred from geometry — verify against the registered plan / title.</small></div>`;
}

/**
 * The three historical context layers, each independently switchable.
 *
 * They are separate controls because each one blankets the WHOLE
 * municipality: the zoning and dev-plan fills were ~90% of the translucent
 * wash between them, over a parcel fabric that outlines every lot in the muni
 * in dashed amber. Switching all three on together buried the parcel the user
 * had just searched for (Jason, 2026-08-13). None is on by default now — see
 * main.js `historicalLayersOn`.
 *
 * Note the searched parcel's own as-of boundary does NOT live here. That is
 * the yellow result highlight, driven by lib/historicalHighlight.js, and it
 * shows whenever an as-of date is active regardless of these toggles.
 */
export const HISTORICAL_LAYER_IDS = {
  parcels: ['historical-parcels-fill', 'historical-parcels-line'],
  zoning:  ['historical-zoning-fill'],
  devplan: ['historical-devplan-fill'],
};

/** Show/hide ONE historical context layer. `key` indexes HISTORICAL_LAYER_IDS. */
export function setHistoricalLayerVisible(map, key, on) {
  // The parcels layers also draw for Assessment Parcels under an as-of date,
  // so their visibility is decided in one place.
  if (key === 'parcels') { asOfParcelsLayerOn = !!on; applyParcelLabelVisibility(map); return; }
  const vis = on ? 'visible' : 'none';
  for (const id of HISTORICAL_LAYER_IDS[key] || []) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis);
  }
}

/**
 * Master switch — hides every historical context layer at once.
 *
 * Only ever called with `false` now (deactivating Historical). Turning the
 * overlay ON applies the per-layer state instead, so the caller decides what
 * comes back rather than everything doing so unbidden.
 */
export function setHistoricalVisible(map, on) {
  for (const key of Object.keys(HISTORICAL_LAYER_IDS)) {
    setHistoricalLayerVisible(map, key, on);
  }
  if (!on) {
    hideAsOfHover?.();
    asOfLabelsLoaded = false;
    applyParcelLabelVisibility(map);
    if (map.getLayer('historical-parcels-hit')) map.setLayoutProperty('historical-parcels-hit', 'visibility', 'none');
  }
}

// Closes the as-of hover box; set where that hover is wired (map load).
let hideAsOfHover = null;

function historicalParcelHtml(p, year, point = null) {
  const lines = [`<strong style="color:#b45309">Historical parcel${year ? ` (${escapeHtml(year)})` : ''}</strong>`];
  if (p.Roll_No_Txt) {
    // Link the roll to TODAY's MAO page when the parcel still exists (current
    // URL harvested in main.js); else fall back to the archived report URL the
    // snapshot carried; else plain text.
    const safe = currentMaoUrl(p.Roll_No_Txt) || safeExternalUrl(p.Asmt_Rpt_Url);
    const rollTxt = escapeHtml(p.Roll_No_Txt);
    lines.push(`<strong>Roll #</strong> ` + (safe
      ? `<a href="${safe}" target="_blank" rel="noreferrer" title="Open this roll on Manitoba Assessment Online${currentMaoUrl(p.Roll_No_Txt) ? ' (current)' : ' (as-of snapshot)'}">${rollTxt}</a>`
      : rollTxt));
  }
  if (p.Property_Address)   lines.push(escapeHtml(p.Property_Address));
  if (p.Muni_Name_With_Typ) lines.push(`<em>${escapeHtml(p.Muni_Name_With_Typ)}</em>`);
  if (p.Frontage_or_Area)   lines.push(`<strong>Area</strong> ${escapeHtml(p.Frontage_or_Area)}`);
  if (p.Total_Value)        lines.push(`<strong>Assessed</strong> ${escapeHtml(p.Total_Value)}`);
  if (p.Asmt_Roll)          lines.push(`<small style="color:#777">${escapeHtml(p.Asmt_Roll)}</small>`);
  const mlsLine = mlsAreaLineHtml(point);
  if (mlsLine) lines.push(mlsLine);
  lines.push('<small style="color:#888">Display geometry simplified — verify boundary/area against the archived source-of-record.</small>');
  return `<div class="parcel-popup">${lines.join('<br>')}${assessmentChangeHtml(p)}${sizeChangeHtml(p)}${lineageHtml(p.Roll_No_Txt || '')}</div>`;
}

// Assessed value then vs now (stamped by main.js stampHistoricalAssessment
// from the assessment-history shard). Assessed values, not taxes.
function assessmentChangeHtml(p) {
  const a = Number(p._asmtThen);
  const b = Number(p._asmtNow);
  if (!(a > 0) || !(b > 0) || p._asmtThenYear === p._asmtNowYear) return '';
  const pct = (100 * (b - a)) / a;
  const fmt = (v) => `$${Math.round(v).toLocaleString('en-CA')}`;
  const color = pct > 0 ? '#047857' : pct < 0 ? '#b91c1c' : '#6b7280';
  return `<div style="margin-top:6px;padding-top:6px;border-top:1px solid #eee">`
    + `<strong>Assessed</strong> ${escapeHtml(String(p._asmtThenYear))} ${fmt(a)} → ${escapeHtml(String(p._asmtNowYear))} ${fmt(b)} `
    + `(<strong style="color:${color}">${pct > 0 ? '+' : ''}${pct.toFixed(0)}%</strong>)</div>`;
}

// Size-change block: this snapshot's acreage vs today's for the same roll
// (stamped in main.js). Pointer to investigate, NOT proof — a change can be a
// real subdivision/consolidation, a re-survey/geometry correction, or (for
// frontage-only parcels) a simplification artifact.
function sizeChangeHtml(p) {
  const band = p._sizeBand;
  if (!band || band === 'same' || band === 'unknown') return '';
  const color = band === 'major' ? '#dc2626' : band === 'minor' ? '#ea580c' : '#6b7280';
  const ac = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
  let body;
  if (band === 'gone') {
    body = `roll not present in current data (removed / merged away)`;
  } else {
    const d = Number(p._deltaPct);
    const sign = d > 0 ? '+' : '';
    body = `${ac(Number(p._histAcres))} ac → ${ac(Number(p._curAcres))} ac `
      + `(<strong>${sign}${Number.isFinite(d) ? d.toFixed(0) : '?'}%</strong>)`;
  }
  return `<div style="margin-top:5px;border-top:1px solid #eee;padding-top:4px">`
    + `<strong style="color:${color}">Size change</strong> ${body}`
    + `<br><small style="color:#888">Could be subdivision/consolidation, re-survey, or (frontage-only) a simplification artifact — verify against the registered plan / title.</small></div>`;
}

function historicalZoningHtml(p, year) {
  const lines = [`<strong style="color:#7c3aed">Historical zoning${year ? ` (${escapeHtml(year)})` : ''}</strong>`];
  if (p.ZONE || p.ZONE_NAME) lines.push(`<strong>${escapeHtml(p.ZONE || '')}</strong>${p.ZONE_NAME ? ' — ' + escapeHtml(p.ZONE_NAME) : ''}`);
  if (p.ZONE_CATEGORY)       lines.push(`<em>${escapeHtml(p.ZONE_CATEGORY)}</em>`);
  // Same by-law + amendment reading as the live layer: the shards carry
  // ZBL / ZBL_A / AMENDMENT_DESCRIPTION as of the snapshot date, so this
  // says which by-law had rezoned the polygon by then.
  const zb = zoningBylawText(p);
  const zSpa = spaBylawLine(specialPlanningArea(p));
  if (zb.base)      lines.push(zSpa ? `<strong>Regulation</strong> ${escapeHtml(zSpa)}` : `<strong>By-law</strong> ${escapeHtml(zb.base)}`);
  if (zb.amendment) lines.push(amendmentHtml(zb.amendment));
  lines.push('<small style="color:#888">Pointer only — verify the by-law as of this date with the municipality / planning district.</small>');
  return `<div class="parcel-popup">${lines.join('<br>')}</div>`;
}

function historicalDevplanHtml(p, year) {
  const lines = [`<strong style="color:#0d9488">Historical dev-plan${year ? ` (${escapeHtml(year)})` : ''}</strong>`];
  if (p.DES_NAME)     lines.push(`<strong>${escapeHtml(p.DES_NAME)}</strong>`);
  if (p.DES_CATEGORY) lines.push(`<em>${escapeHtml(p.DES_CATEGORY)}</em>`);
  const db = devPlanBylawText(p);
  const dSpa = spaBylawLine(specialPlanningArea(p));
  if (db.base)      lines.push(dSpa ? `<strong>Regulation</strong> ${escapeHtml(dSpa)}` : `<strong>By-law</strong> ${escapeHtml(db.base)}`);
  if (db.amendment) lines.push(amendmentHtml(db.amendment));
  lines.push('<small style="color:#888">Pointer only — verify the designation as of this date with the planning district.</small>');
  return `<div class="parcel-popup">${lines.join('<br>')}</div>`;
}

/**
 * Show / hide the pixel-level land-cover raster overlay (Detailed mode).
 * Source is the local XYZ pyramid produced by r/build_landcover_tiles.R;
 * MapLibre silently 404s missing tiles, so the webapp gates the Detailed
 * tri-state branch behind the manifest probe in main.js — once the
 * pyramid is built and the manifest lands, this setter is fed by the
 * Land Cover toggle's Detailed state.
 */
export function setLandCoverRasterVisible(map, on) {
  if (map.getLayer('landcover-raster')) {
    map.setLayoutProperty('landcover-raster', 'visibility', on ? 'visible' : 'none');
  }
}

/** Set the land-cover raster opacity (0-1). Drives the legend's opacity
 *  slider so the user can dial in how strongly the cover paints against
 *  the basemap underneath. */
export function setLandCoverRasterOpacity(map, opacity) {
  if (map.getLayer('landcover-raster')) {
    map.setPaintProperty('landcover-raster', 'raster-opacity', opacity);
  }
}

// ---------- popup builders ----------

/** One "MLS Area 1A" line for the parcel at [lng, lat] (the board's name
 *  on hover); '' until the areas have loaded, for a point outside every
 *  board's areas, or with no point given. Goes last in the parcel's own
 *  lines, as in the Winnipeg app. */
function mlsAreaLineHtml(point) {
  const a = point ? mlsAreaAt(point) : null;
  if (!a?.area) return '';
  return `<span title="${escapeHtml(a.board || '')}"><strong>MLS Area</strong> ${escapeHtml(a.area)}</span>`;
}

export function parcelHtml(p, { showJumpToList = false, hoverSoil = false, point = null } = {}) {
  const lines = [];
  // Subject parcel gets a distinctive red header above the standard
  // identity block. _isSubject is stamped onto the subject feature by
  // main.js's applySubjectFromInput so subjectHtml() (the dedicated
  // builder for the subject popup) and this fallback share a single
  // signal for "render this as the subject."
  if (p._isSubject) {
    lines.push(`<strong style="color:${SUBJECT_RED}">Subject parcel</strong>`);
  }
  if (p.Roll_No_Txt) {
    // Roll # is hyperlinked to the Manitoba Assessment Online report
    // for this parcel — the natural single-click destination for
    // "open the assessment report" instead of stashing the link at
    // the bottom of the popup. Falls back to plain text when there's
    // no report URL on the parcel feature.
    const display = escapeHtml(rollDisplayFor(p));
    const safeReport = safeExternalUrl(p.Asmt_Rpt_Url);
    const rollLine = safeReport
      ? `<a href="${escapeHtml(safeReport)}" target="_blank" rel="noreferrer" title="${escapeHtml(p._maoSearchLink ? maoLinkTitle(p) : 'Open Manitoba Assessment report')}">${display}</a>`
      : display;
    lines.push(`<strong>Roll #</strong> ${rollLine}`);
  }
  if (p.Property_Address)   lines.push(escapeHtml(p.Property_Address));
  if (p.Muni_Name_With_Typ) lines.push(`<em>${escapeHtml(p.Muni_Name_With_Typ)}</em>`);
  // A roll MAO has but ROLL_ENTRY hasn't mapped yet (lib/unmappedRolls.js).
  // Said right under the identity block: the pin is a stand-in placed from
  // the legal description or the municipality, not a surveyed position.
  if (p._unmapped) {
    lines.push('<strong style="color:#b45309">\u26a0 Not on the parcel map yet</strong>'
      + '<br><small style="color:#888">'
      + (p._unconfirmed
        ? 'This roll is not in Roll Entry or the app\u2019s copy of MAO, so the app cannot'
          + ' confirm it exists \u2014 check the roll number on MAO. '
        : 'This roll is in the assessment roll but Roll Entry has no boundary for it. ')
      + escapeHtml(unmappedPlacementText(p))
      + ' Location is approximate \u2014 confirm on the MAO report or the title.</small>');
  }
  // As-of boundary. With the Historical overlay on, the highlight traces this
  // parcel as it stood at the snapshot date while every attribute below it —
  // address, value, area, legal, land cover — is still TODAY's record. Say so
  // right under the identity block: on a parcel that has been subdivided since,
  // the shape and the numbers describe two different things.
  if (p._asOfOnly) {
    // The whole row is the snapshot's: Search found it there and not in
    // today's roll, so nothing below is a current record.
    const now = p._asOfSuccessors
      ? ` Its land is now roll ${escapeHtml(String(p._asOfSuccessors).split(', ').map(rollDisplay).join(', '))}.`
      : '';
    lines.push(
      `<strong style="color:#b45309">Parcel as of ${escapeHtml(p._asOfSnapshot || 'the selected snapshot')}</strong>`
      + `<br><small style="color:#888">${p._asOfRetired ? `Roll since retired.${now}` : 'Not in today\u2019s roll under this search.'}`
      + ' Address, value and area below are that date\u2019s record. Display geometry simplified —'
      + ' verify against the archived source-of-record.</small>',
    );
  } else if (p._asOfRow) {
    // A roll that still exists, shown as the snapshot recorded it.
    lines.push(
      `<strong style="color:#b45309">Parcel as of ${escapeHtml(p._asOfSnapshot || 'the selected snapshot')}</strong>`
      + '<br><small style="color:#888">Address, value, area and boundary are that date’s record;'
      + ' the roll link opens today’s assessment, and legal and title are today’s.'
      + ' Display geometry simplified — verify against the archived source-of-record.</small>',
    );
  } else if (p._asOfGeom) {
    lines.push(
      `<strong style="color:#b45309">Boundary as of ${escapeHtml(p._asOfDate || 'the selected snapshot')}</strong>`
      + '<br><small style="color:#888">Details below are current. Display geometry simplified —'
      + ' verify boundary/area against the archived source-of-record.</small>',
    );
  }
  // What the boundary on screen is worth, for this sale. Sits directly under
  // the identity block and above the sale figures, because it qualifies both:
  // a withheld boundary also means the size and every rate derived from it
  // came from somewhere other than this polygon.
  //
  // Silent on 'unknown' (a pasted comp set makes no claim either way) so the
  // regular-search popup is unchanged.
  if (p._geomTrust === 'withheld') {
    lines.push('<strong style="color:#b45309">\u26a0 Boundary withheld</strong>'
      + '<br><small style="color:#888">This parcel changed after the sale, so its current'
      + ' outline is not what sold. Shown as a pin at the parcel centre \u2014 the location'
      + ' is right, the extent is not available. Confirm against the registered plan'
      + ' or the LIST OF PROPERTY SALES report.</small>');
  } else if (p._geomTrust === 'provisional') {
    lines.push('<small style="color:#888"><strong>Boundary not confirmed</strong> \u2014 the legal'
      + ' description still matches, but no at-sale size existed to check it against.'
      + ' A matching legal misses roughly 43% of size changes, so treat the outline'
      + ' as likely rather than verified.</small>');
  } else if (p._geomTrust === 'confirmed') {
    lines.push('<small style="color:#888"><strong>Boundary verified</strong> \u2014 the parcel'
      + ' measures the same today as it did at the sale.</small>');
  }
  // Sale Date / Sale Price / Primary Property — populated only when
  // this parcel was surfaced via a sales-CSV upload
  // (handleSalesUpload in main.js stamps these onto each matched
  // feature). Sale info reads first because it's the appraisal-
  // relevant payload of the upload. Sold and Price get their own
  // lines so the price reads cleanly when it's a long figure.
  if (p._saleDate)  lines.push(`<strong>Sold</strong> ${escapeHtml(p._saleDate)}`);
  if (p._salePrice) lines.push(`<strong>Price</strong> ${escapeHtml(p._salePrice)}`);
  // Sale Type — MAO's own classification of the transaction, the same value
  // the sidebar's Sale type dropdown loads against. Reads beside Sold/Price
  // because it decides which searches this sale can appear in at all, and
  // nothing else on the parcel reveals it: a farm bare-land sale is invisible
  // to an ICI search and the popup gave no hint why (Macdonald roll 83500,
  // Jason 2026-08-19).
  //
  // The blank case is called out rather than skipped, because "no value" and
  // MAO's literal UNCATEGORIZED category are different answers to the same
  // question. Blank means the SOURCE carried no Sale Type Group column — a
  // hand-pasted MAO block is the seven-column grid — not that MAO declined to
  // classify the sale. Only stated when there is a sale to classify.
  if (p._saleDate || p._salePrice) {
    lines.push(`<strong>Sale Type</strong> ${p._saleTypeGroup
      ? escapeHtml(p._saleTypeGroup)
      : '<span style="color:#888">not carried by this data source</span>'}`);
  }
  // N1 comp-database ID from the MAO<->N1 crosswalk. Shown only when the sale
  // HAS one: absence is the normal state (most sales are not entered yet), so
  // an "unmatched" line on every popup would be noise on the map, where the
  // grid's N1 ID column and its Unmatched filter already work that queue.
  // Present, it means "this comp is already in N1" — worth knowing before
  // spending time on it.
  //
  // Two affordances, because there are two things you do with an ID you just
  // found: paste it somewhere, or go edit the record. The ID itself copies to
  // the clipboard (wired by wireN1Copy on the CLICK popup only — the hover
  // popup dies on mouseout, so its link is inert, exactly as the GPS
  // Coordinates link already is), and an edit link opens the Report Writer
  // record.
  //
  // A cell can hold MORE than one ID: the crosswalk records "19035; 19036"
  // where one sale matched two N1 records. Copy takes the cell verbatim —
  // that is what you meant to paste — while each id gets its own edit link,
  // since a URL can only address one record. Non-numeric fragments are
  // dropped from the links rather than guessed at, so a malformed cell
  // degrades to a copyable string instead of a broken URL.
  if (p._n1Id) {
    const rawN1 = String(p._n1Id).trim();
    const n1Ids = rawN1.split(/[;,]/).map((t) => t.trim()).filter((t) => /^\d+$/.test(t));
    const copy = `<a href="#" class="parcel-n1-copy" role="button"`
      + ` data-n1="${escapeHtml(rawN1)}"`
      + ` title="Copy N1 ID ${escapeHtml(rawN1)} to the clipboard">${escapeHtml(rawN1)}</a>`;
    const edits = n1Ids.map((id) => {
      const url = safeExternalUrl(N1_EDIT_URL_BASE + id);
      if (!url) return '';
      // Name the id in the link text only when there is more than one, so the
      // ordinary single-match case stays a short "edit" and the rare double
      // says which record each link goes to.
      const label = n1Ids.length > 1 ? `edit ${escapeHtml(id)} →` : 'edit →';
      return ` · <a href="${escapeHtml(url)}" target="_blank" rel="noreferrer"`
        + ` title="Open N1 record ${escapeHtml(id)} in Report Writer">${label}</a>`;
    }).join('');
    lines.push(`<strong>N1 ID</strong> ${copy}${edits}`);
  }
  // Repeat sale — the upload holds more than one transaction for this
  // parcel, but only the most recent one's feature is drawn (the map
  // shows each parcel once). Listing the full history here keeps the
  // popup from implying the parcel sold only once; every sale also has
  // its own row in the results table.
  const saleCount = Number(p._saleCount);
  if (Number.isFinite(saleCount) && saleCount > 1 && p._saleHistoryText) {
    lines.push(
      `<strong>${saleCount} sales in this upload</strong> ${escapeHtml(p._saleHistoryText)}`,
    );
  }
  // Parcel history: whether the parcel that SOLD is today's outline, from the
  // weekly change history (lib/parcelHistory.js). main.js stamps the match as
  // a JSON string because MapLibre stringifies object properties anyway.
  if (p._histMatch) {
    let m = null;
    try { m = typeof p._histMatch === 'string' ? JSON.parse(p._histMatch) : p._histMatch; } catch { m = null; }
    const html = saleHistoryHtml(m, priorOutlineIndex);
    if (html) lines.push(html);
  }
  // Far-flung warning. main.js stamps `_farFlungReason` at render time
  // (it depends on the user's current threshold, not on anything
  // intrinsic to the parcel), so the popup shows exactly what the grid
  // badge shows. Absent when the sale isn't flagged.
  if (p._farFlungReason) {
    lines.push(`<strong>⚠ ${escapeHtml(p._farFlungReason)}</strong>`);
  }
  if (p._primaryProperty) {
    lines.push(`<strong>Primary Property</strong> ${escapeHtml(p._primaryProperty)}`);
  }
  // Multi-parcel sale: list every roll # in the sale on a single line
  // formatted as `Parcels: (N) — roll1, roll2, …`. Only shown when the
  // group has more than one parcel — for a single-parcel sale the
  // existing Roll # line at the top already covers it. The per-rate
  // breakdown (Price/SF · Price/Acre · Price/Lot) is appended at the
  // very bottom of the popup below, after the parcel-detail lines, so
  // those summary rates are easy to find regardless of group size.
  const groupSize = Number(p._saleGroupSize);
  if (Number.isFinite(groupSize) && groupSize > 1) {
    const rolls = readSaleGroupRolls(p);
    if (rolls && rolls.length > 0) {
      lines.push(`<strong>Parcels:</strong> (${escapeHtml(groupSize)}) — ${escapeHtml(rolls.join(', '))}`);
    } else {
      // Fallback when the rolls list didn't survive tile encoding — keeps
      // the user informed of the group size at least.
      lines.push(`<strong>Parcels:</strong> (${escapeHtml(groupSize)})`);
    }
  }
  if (p._legalDescription)  lines.push(`<strong>Legal</strong> ${escapeHtml(p._legalDescription)}`);
  if (p._certificatesOfTitle) lines.push(`<strong>Title</strong> ${escapeHtml(p._certificatesOfTitle)}`);
  // Land Size. On a regular search this is _acres, stamped onto each parcel
  // feature by main.js after the search lands (same shape as the
  // muni-parcels-fill popup), and the format mirrors muniParcelHtml so both
  // popups read the same on the same parcel.
  //
  // On a SALES row it must instead be the size the pipeline resolved for that
  // sale (lib/saleSize.js). Two reasons, and the second is the load-bearing
  // one: today's acreage on a parcel subdivided since the sale describes
  // different land, and this figure is the denominator of the Price/Acre
  // printed at the bottom of this same popup. Showing today's area above a
  // rate computed from the at-sale area would put two incompatible numbers on
  // one card with nothing to say which fed which.
  //
  // A withheld size says so outright. The alternative — quietly falling back
  // to today's figure — is the failure this whole path exists to prevent, and
  // it would read as an answer rather than as a gap.
  const sizeState = saleSizeState(p);
  if (sizeState === 'withheld') {
    lines.push('<strong>Land Size</strong> &mdash;'
      + '<br><small style="color:#b45309">No at-sale size available &mdash; this parcel changed'
      + ' after the sale and no at-sale figure could be recovered. Price/Acre and Price/SF'
      + ' below are suppressed; verify against the LIST OF PROPERTY SALES report'
      + ' before using this comp.</small>');
  } else if (sizeState === 'resolved') {
    // Acres XOR frontage — saleSize never converts between them, so whichever
    // the roll/PDF stated is the one that prints.
    const acAtSale = saleAcres(p);
    const ffAtSale = saleFrontageFeet(p);
    const asSold = acAtSale != null
      ? formatLandSize(acAtSale)
      : (ffAtSale != null ? `${ffAtSale.toLocaleString('en-US')} ft frontage` : null);
    if (asSold) {
      // Name the source. "160 acres" from the property-sales report and "160
      // acres" from today's roll are different claims — the first is what
      // sold, the second is what is there now and happens to match — and a
      // figure going into a report has to be able to say which.
      const src = sizeSourceLabel(p);
      lines.push(`<strong>Land Size (as sold)</strong> ${asSold}`
        + (src ? `<br><small style="color:#888">Source: ${escapeHtml(src)}</small>` : ''));
    }
    // A frontage-stated parcel has no area anywhere in the record — the roll
    // states a width, and saleSize refuses to convert one into the other — so
    // the line above prints "66 ft frontage" and the popup carries no acreage
    // or square footage at all. That is the right refusal in general, but not
    // when the boundary came back VERIFIED UNCHANGED: there the polygon on
    // screen IS the parcel that sold, so measuring it is not substituting
    // today's land for the sale's, it is measuring the sale's land. Reported
    // as a separate line, named as measured-from-shape, so it can never be
    // mistaken for something the assessor or the sales report stated.
    if (showMeasuredArea(p)) {
      const measured = formatLandSize(p._acres);
      if (measured) {
        lines.push(`<strong>Land Size (measured)</strong> ${measured}`
          + '<br><small style="color:#888">Measured from the parcel shape, which this'
          + ' sale’s evidence verifies as unchanged since the sale. The roll states'
          + ' a frontage, not an area.</small>');
      }
    }
  } else {
    const landSize = formatLandSize(p._acres);
    if (landSize) lines.push(`<strong>Land Size</strong> ${landSize}`);
  }
  // What the roll itself states. Worth its own line rather than folding into
  // Land Size above: on a frontage-feet parcel the two say different KINDS of
  // thing (a width vs a computed area), and on an acres parcel showing them
  // together is how a disputed figure becomes visible.
  const rollSize = formatRollSizeField(p.Frontage_or_Area);
  if (rollSize) lines.push(`<strong>Roll States</strong> ${escapeHtml(rollSize)}`);
  // Flag the nominal-roll guard: the assessor area looked like a placeholder
  // (e.g. "0.01 Acres" on a large polygon), so the figure above is the
  // geometry area, not the roll. Surfaced so the appraiser doesn't mistake it.
  if (p._acresRollNominal) {
    const rv = Number(p._rollNominalAcres);
    lines.push(`<small style="color:#b45309">⚠ roll area looks nominal`
      + `${Number.isFinite(rv) ? ` (states ${rv} ac)` : ''} — showing geometry area; verify against plan/title.</small>`);
  }
  // Roll and polygon disagree by more than the tolerance. Show both figures:
  // which one is right isn't knowable from here, and a subdivision that has
  // reached only one half of the provincial record looks exactly like this.
  else if (p._acresMismatch) {
    const gv = Number(p._acresGeomValue);
    const pct = Number(p._acresVariancePct);
    lines.push(`<small style="color:#b45309">⚠ roll area disagrees with parcel shape`
      + `${Number.isFinite(gv) ? ` (shape measures ${gv.toFixed(1)} ac` : ''}`
      + `${Number.isFinite(pct) ? `, ${(pct * 100).toFixed(0)}% apart)` : ')'}`
      + ` — verify on MAO.</small>`);
  }
  // Current zoning and DU get separate lines so both regular-search and
  // Sales Analysis popups present zoning immediately before DU. Zoning is
  // stamped by main.js after its area-weighted join; Sales Analysis runs
  // the same full enrichment before enabling export.
  if (p._zoneCode) {
    lines.push(`<strong>Zoning</strong> ${escapeHtml(p._zoneCode)}`);
  }
  if (p.Dwelling_Units != null) {
    lines.push(`<strong>DU</strong> ${escapeHtml(p.Dwelling_Units)}`);
  }
  // GPS Coordinates link sits right under Zoning/DU so
  // it's discoverable without scrolling to the bottom of the popup.
  // .parcel-coords-copy is wired by the click handler in initMap to
  // copy the parcel centroid to the clipboard; the hover popup
  // renders the same line but mouse-out closes the popup before the
  // user can click, so it's effectively click-only — same UX as the
  // previous bottom-of-popup placement. Copy Roll shares the row
  // (.parcel-roll-copy, wired by the same click handler).
  lines.push(copyActionsLine(p));
  if (showJumpToList) {
    lines.push(`<a href="#" class="parcel-jump-to-list" role="button" title="Scroll to this parcel in the results table">Jump to parcel in list</a>`);
  }
  // Pending amendment text — same shape as the Changes column in the
  // table (stamped onto the parcel feature by enrichOverlays via
  // formatChanges(row)). Only emit when there's actually a change to
  // report; null/empty parcels skip the line entirely.
  if (p._changesText) {
    // Same amber badge as the grid's Changes column (Jason, 2026-10-10), so
    // an amended parcel reads as amended whether you hover it, click it or
    // find it in the table.
    lines.push(`<strong style="color:#1a3a4a">Changes</strong> <span class="badge badge-amend">${escapeHtml(p._changesText)}</span>`);
  }
  // Per-parcel assessment block — surfaces the latest-year Land /
  // Buildings / Total / Class so the user can sanity-check whether
  // each comp (or the subject) is actually vacant land vs partially
  // improved. Only shown when the parcel has an assessment record
  // attached (_asmtTotal set). Class line is suppressed when empty
  // so urban parcels missing the dominant-class field don't carry
  // a `Class: ` line with nothing after it.
  lines.push(...assessmentLines(p));
  // Bottom-anchored sale rate breakdown. Appears whenever a sale
  // price is present (single-parcel and multi-parcel sales alike) —
  // the lot count in parentheses behind Price/Lot makes single-vs-
  // multi-parcel sales visually distinguishable. Price/SF and
  // Price/Acre suppress to em-dash when group acres are incomplete
  // (one or more sibling parcels missing _acres) so a misleading
  // partial-acreage rate doesn't slip through.
  if (p._salePrice && Number.isFinite(groupSize) && groupSize > 0) {
    const ppsf = Number(p._saleGroupPpsf);
    const ppa  = Number(p._saleGroupPpa);
    const ppl  = Number(p._saleGroupPpl);
    const ppsfFmt = (Number.isFinite(ppsf) && ppsf > 0)
      ? '$' + ppsf.toFixed(2)
      : (p._saleGroupAcresIncomplete ? '—' : null);
    const ppaFmt  = (Number.isFinite(ppa) && ppa > 0)
      ? '$' + Math.round(ppa).toLocaleString('en-US')
      : (p._saleGroupAcresIncomplete ? '—' : null);
    const pplFmt  = (Number.isFinite(ppl) && ppl > 0)
      ? '$' + Math.round(ppl).toLocaleString('en-US')
      : null;
    // The land the price bought, stated before the rates derived from it.
    // On a multi-parcel sale this is NOT the Land Size shown above — that is
    // this parcel alone — and Price/Acre divides by this one, so leaving it
    // out meant the popup asserted a rate whose denominator appeared nowhere.
    // Labelled "Total land" rather than "Acres" so the two can't be confused,
    // and suppressed to an em-dash on an incomplete group for the same reason
    // the rates are: a partial total reads as a whole one.
    // formatLandSize already returns null for a non-positive total.
    const gAcresFmt = p._saleGroupAcresIncomplete
      ? '—'
      : formatLandSize(p._saleGroupTotalAcres);
    if (gAcresFmt && groupSize > 1) {
      lines.push(`<strong>Total land (${escapeHtml(groupSize)} parcels)</strong> ${gAcresFmt}`);
    }
    if (ppsfFmt) lines.push(`<strong>Price/SF</strong> ${escapeHtml(ppsfFmt)}`);
    if (ppaFmt)  lines.push(`<strong>Price/Acre</strong> ${escapeHtml(ppaFmt)}`);
    if (pplFmt)  lines.push(`<strong>Price/Lot</strong> ${escapeHtml(pplFmt)} (${escapeHtml(groupSize)})`);
  }
  const mlsLine = mlsAreaLineHtml(point);
  if (mlsLine) lines.push(mlsLine);
  // (Assessment Report + GPS Coordinates links now live inline in
  // the `lines` array above — the Roll # is hyperlinked to the
  // assessment report, and the GPS Coordinates link sits under the
  // Zoning/DU summary. No bottom actions row needed.)

  // Soil composition — top-3 soils by area overlap, stamped by
  // main.js's stampSoilCompositionOnParcels after the Soil Survey
  // overlay loads. Only renders when the parcel actually intersects
  // soil-survey polygons (rural/agricultural areas); urban parcels
  // outside the soil-survey extent get null and the section is hidden.
  //
  // Layout: when composition is present, render the popup as TWO
  // COLUMNS — parcel identity/sale/assessment in the left column,
  // soil composition in the right. Actions row spans both at the
  // bottom. When composition is absent, fall back to the legacy
  // single-column layout to keep the popup narrow.
  // Soil composition is gated on the Map-layers "Agricultural" group
  // being expanded; MASC and Land cover are not.
  //
  // The split is by how much the section costs to read past, not by
  // whether it is farmland data. Soil composition is a multi-row table
  // of soil associations and CLI classes — the section that actually
  // made the popup unwieldy on a rural-residential run. MASC is a single
  // rating chip and Land cover is a short breakdown whose bush/wetland
  // split is genuinely useful on a residential parcel, so both earn
  // their place whether or not the panel is open. Land cover also gates
  // itself on LAND_COVER_MIN_ACRES.
  //
  // The gate covers the sticky click popup as well as hover, since
  // "don't show it while collapsed" isn't much of a rule if a click
  // brings it straight back. The consequence is that expanding the
  // group won't refresh a popup already on screen — re-click the parcel.
  //
  // HOVER with the CLI / Soil Type overlay on (`hoverSoil`, set by the
  // global mousemove) shows the compact top-3 table whatever the panel
  // state — the same block the Assessment Parcels tooltip carries, so the
  // two fabrics read alike under the cursor. The stamp is what
  // scheduleSoilCompositionStamp left on the feature: an array → rows,
  // null → "no soil data", missing → the join has not landed yet (or was
  // skipped above the enrichment cap), so the block is simply omitted.
  let soilTable = null;
  let soilTitle = 'Soil composition';
  if (hoverSoil && currentCliPaintMode != null) {
    soilTitle = 'Soil composition (top 3)';
    soilTable = (p._soilComposition === null || p._soilComposition === 'null')
      ? '<div style="color:#888;font-size:12px;margin-top:4px"><em>No soil-survey data on this parcel.</em></div>'
      : soilCompositionCompactHtml(p._soilComposition);
    if (soilTable) soilTable += cliRollupHtml(p._cliRollup) || '';
  } else if (overlayGroupExpanded('agricultural')) {
    soilTable = soilSurveyParcelHtml(p._soilComposition);
    if (soilTable) soilTable += cliRollupHtml(p._cliRollup) || '';
  }
  const landCoverTable = landCoverParcelHtml(p);
  const mascBox = mascRatingParcelHtml(p);
  const landfactsBox = landfactsParcelHtml(p);
  const mfnbBox = mfnbParcelHtml(p);

  // Right column stacks Land cover (farmland parcels over the threshold),
  // then the MASC rating, then Soil composition (when the Soil Survey
  // overlay is loaded) — coarsest to finest. ANY one section alone triggers
  // the 2-column layout; with none, fall back to the narrow single-column
  // popup.
  const rightSections = [];
  if (landCoverTable) rightSections.push(`<strong>Land cover</strong>${landCoverTable}`);
  if (mascBox)        rightSections.push(`<strong>MASC rating</strong>${mascBox}`);
  if (landfactsBox)   rightSections.push(`<strong>Land facts</strong>${landfactsBox}`);
  if (mfnbBox)        rightSections.push(`<strong>New multi-family</strong>${mfnbBox}`);
  if (soilTable)      rightSections.push(`<strong>${soilTitle}</strong>${soilTable}`);
  // Everything in this column is sampled against the parcel's CURRENT polygon.
  // When that boundary has been withheld because the parcel was reconfigured
  // after the sale (lib/withheldGeometry.js), these describe a different piece
  // of land than the one the price bought — the same error the acreage used to
  // make, but quieter, since nothing about a soil percentage looks like a size.
  //
  // Named rather than removed: there is no at-sale soil survey to substitute,
  // and the figures stay true of the land that is there now. One heading
  // covers all three sections, which is why it goes here and not into each.
  const shapeNote = shapeDerivedNote(p);
  if (shapeNote && rightSections.length) {
    rightSections.unshift(
      `<div style="color:#b45309;font-size:11px;line-height:1.35;margin-bottom:6px">`
      + `<strong>\u26a0 Below describes the ${escapeHtml(shapeNote)}</strong>`
      + `<br>Not the parcel as it sold. Read as current conditions, not as evidence about the sale.`
      + `</div>`,
    );
  }

  if (rightSections.length) {
    return `<div class="parcel-popup parcel-popup-2col">
  <div class="parcel-popup-cols">
    <div class="parcel-popup-main">${lines.join('<br>')}</div>
    <div class="parcel-popup-soil">${rightSections.join('<br>')}</div>
  </div>
</div>`;
  }
  return `<div class="parcel-popup">${lines.join('<br>')}</div>`;
}

/** Shared 'Land Size' formatter for both popup builders. Returns
 *  '12.34 ac · 537,402 sf' style or null when the input isn't a
 *  finite positive acres value. */
function formatLandSize(rawAcres) {
  const ac = Number(rawAcres);
  if (!Number.isFinite(ac) || ac <= 0) return null;
  const sf = Math.round(ac * 43560).toLocaleString('en-US');
  const acFmt = ac < 0.1 ? ac.toFixed(3)
              : ac < 10  ? ac.toFixed(2)
              : ac < 1000 ? ac.toFixed(1)
              : Math.round(ac).toLocaleString('en-US');
  return `${acFmt} ac · ${sf} sf`;
}

// Amendment line for a zoning / dev-plan polygon ("Amended by 19-2023
// (AG to CH)"). Amber so a rezoned polygon stands out from an unamended
// one whose tooltip otherwise reads the same. The province publishes no
// amendment date, so the by-law number is the pointer to follow up.
function amendmentHtml(text) {
  return `<strong style="color:#b45309">${escapeHtml(text)}</strong>`;
}

function zoningHtml(p) {
  const lines = [];
  if (p.ZONE)          lines.push(`<strong>${escapeHtml(p.ZONE)}</strong>`);
  if (p.ZONE_NAME && p.ZONE_NAME !== p.ZONE) lines.push(escapeHtml(p.ZONE_NAME));
  if (p.ZONE_CATEGORY) lines.push(`<em>${escapeHtml(p.ZONE_CATEGORY)}</em>`);
  const { bylaw, amendment } = zoningBylawText(p);
  if (bylaw)     lines.push(escapeHtml(bylaw));
  if (amendment) lines.push(amendmentHtml(amendment));
  return lines.join('<br>');
}

function devPlanHtml(p) {
  const lines = [];
  if (p.DES_NAME)     lines.push(`<strong>${escapeHtml(p.DES_NAME)}</strong>`);
  if (p.DES_CATEGORY) lines.push(`<em>${escapeHtml(p.DES_CATEGORY)}</em>`);
  const { bylaw, amendment } = devPlanBylawText(p);
  if (bylaw)     lines.push(escapeHtml(bylaw));
  if (amendment) lines.push(amendmentHtml(amendment));
  if (p.PLANNINGDISTRICT) lines.push(escapeHtml(p.PLANNINGDISTRICT));
  return lines.join('<br>');
}

function contamHtml(p) {
  const lines = [];
  if (p.NAME)     lines.push(`<strong>${escapeHtml(p.NAME)}</strong>`);
  const where = [p.ADDRESS, p.MUNI].filter(Boolean).join(', ');
  if (where)      lines.push(escapeHtml(where));
  if (p.CSGROUP) {
    const colour = p.CSGROUP === 'Designated Contaminated Site' ? '#c0392b'
                 : p.CSGROUP === 'Designated Impacted Site'     ? '#e67e22'
                 : '#7f8c8d';
    lines.push(`<em style="color:${colour}">${escapeHtml(p.CSGROUP)}</em>`);
  }
  const safeLink = safeExternalUrl(p.LINK);
  if (safeLink) {
    lines.push(`<a href="${escapeHtml(safeLink)}" target="_blank" rel="noreferrer">Registry page →</a>`);
  }
  return `<div style="max-width:260px;line-height:1.4">${lines.join('<br>')}</div>`;
}

/** Flood-extent popup: zone, its legal character, and the instrument it
 *  comes from. The authority line is the point — "1-in-200 Year Flood" and
 *  "Designated Flood Area" look alike on a map and are not alike at all,
 *  one being a statistical extent and the other a statutory boundary that
 *  governs what may be built. */
function floodHtml(p) {
  const zone = floodZone(p.code);
  if (!zone) return '';
  const reach = String(p.Name ?? '').trim();
  const lines = [
    `<strong>${escapeHtml(zone.label)}</strong>`,
    reach ? `${escapeHtml(reach)}` : '',
    `<em>${escapeHtml(zone.kind)} — ${escapeHtml(zone.authority)}</em>`,
    '<span style="color:#666">Screening layer, simplified for display. Not a survey or flood determination.</span>',
  ];
  return `<div style="max-width:260px;line-height:1.45;font-size:12px">${lines.filter(Boolean).join('<br>')}</div>`;
}

function riskAreaHtml(p) {
  const risk = String(p.Risk_Area ?? '').trim();
  return `<div style="max-width:220px;line-height:1.4"><strong>MASC Risk Area ${escapeHtml(risk || 'N/A')}</strong><br><em>Official Manitoba Maps boundary</em></div>`;
}

// ---- WALLAS water-rights popups ----
// Attribute names come straight off the MapServer; wallas.js has already
// trimmed the fixed-width padding and turned epoch dates into YYYY-MM-DD.

function wallasWrap(lines) {
  return `<div style="max-width:300px;line-height:1.45;font-size:12px">${lines.filter(Boolean).join('<br>')}</div>`;
}

/** Label a WALLAS licence line, falling back when LICENCE_NO is absent
 *  (a handful of licensed rows carry only a FILE_NO). */
function licenceLine(p, label) {
  const id = p.LICENCE_NO || p.FILE_NO;
  return `<strong>${escapeHtml(label)}${id ? ` — ${escapeHtml(id)}` : ''}</strong>`;
}

function tileDrainageHtml(p) {
  const lines = [licenceLine(p, 'Licensed tile drainage')];
  if (p.CLIENT_NAME)        lines.push(escapeHtml(p.CLIENT_NAME));
  if (p.APPLICATION_STATUS) lines.push(`<em>${escapeHtml(p.APPLICATION_STATUS)}</em>`);
  if (p.APPLICATION_DATE)   lines.push(`Applied ${escapeHtml(p.APPLICATION_DATE)}`);
  // The TILE_* detail fields are populated on well under 10% of rows, so
  // every one of these is conditional rather than a dash-filled table.
  const specs = [];
  if (p.TILE_AREA)  specs.push(`${escapeHtml(p.TILE_AREA)} ac`);
  if (p.TILE_DEPTH) specs.push(`${escapeHtml(p.TILE_DEPTH)}″ deep`);
  if (p.TILE_SPACING_OF_LATERAL_PIPE) specs.push(`${escapeHtml(p.TILE_SPACING_OF_LATERAL_PIPE)}′ spacing`);
  if (p.TILE_OUTLET_TYPE) specs.push(`${escapeHtml(p.TILE_OUTLET_TYPE)} outlet`);
  if (specs.length) lines.push(specs.join(' · '));
  if (p.ENGINEERING_CONSULTANT_NAME) lines.push(`Consultant: ${escapeHtml(p.ENGINEERING_CONSULTANT_NAME)}`);
  // LEGACY_LABEL is how the province distinguishes a proposed network
  // from an installed one. Surfaced verbatim — it's the only signal in
  // the layer for that difference, and it's frequently null.
  if (p.LEGACY_LABEL) lines.push(`<em style="color:#64748b">${escapeHtml(p.LEGACY_LABEL)}</em>`);
  return wallasWrap(lines);
}

function tileNetworkHtml(p) {
  return wallasWrap([
    licenceLine(p, 'Tile line'),
    p.CLIENT_NAME ? escapeHtml(p.CLIENT_NAME) : null,
    p.APPLICATION_STATUS ? `<em>${escapeHtml(p.APPLICATION_STATUS)}</em>` : null,
  ]);
}

function tileOutletHtml(p) {
  return wallasWrap([
    licenceLine(p, 'Tile outlet / structure'),
    p.CLIENT_NAME ? escapeHtml(p.CLIENT_NAME) : null,
    p.APPLICATION_STATUS ? `<em>${escapeHtml(p.APPLICATION_STATUS)}</em>` : null,
  ]);
}

function irrigationHtml(p) {
  const kind = p._wallasKind === 'use' ? 'Irrigation — point of use'
    : 'Irrigation — point of diversion';
  const lines = [licenceLine(p, kind)];
  if (p.CLIENT_NAME)        lines.push(escapeHtml(p.CLIENT_NAME));
  if (p.APPLICATION_STATUS) lines.push(`<em>${escapeHtml(p.APPLICATION_STATUS)}</em>`);
  // SUB_PROGRAM is the groundwater-vs-surface split; PROJECT_TYPE is the
  // works (Withdrawal, In Channel Dugout, ...). Both matter for judging
  // how secure the water supply behind an irrigated valuation is.
  const source = [p.SUB_PROGRAM, p.PROJECT_TYPE].filter(Boolean).map(escapeHtml).join(' · ');
  if (source) lines.push(source);
  if (p.WATER_SOURCE_NAME) lines.push(`Source: ${escapeHtml(p.WATER_SOURCE_NAME)}`);
  if (p.ACQUIFER_NAME)     lines.push(`Aquifer: ${escapeHtml(p.ACQUIFER_NAME)}`);
  if (p.FULL_LOCATION)     lines.push(escapeHtml(p.FULL_LOCATION));
  if (p.APPLICATION_DATE)  lines.push(`Applied ${escapeHtml(p.APPLICATION_DATE)}`);
  return wallasWrap(lines);
}

// CLI subclass codes — surface the human-readable limitation so the
// popup explains *why* a parcel is rated lower without having to look
// up the AAFC manual.
const CLI_SUBCLASS_LABELS = {
  C: 'climate',
  T: 'topography',
  W: 'excess water',
  M: 'moisture deficiency',
  F: 'low fertility',
  N: 'salinity',
  I: 'inundation',
  E: 'erosion',
  P: 'stoniness',
  R: 'shallowness over rock',
  D: 'undesirable soil structure',
};

function cliSubclassDescription(rawSubclass) {
  if (!rawSubclass) return '';
  const codes = String(rawSubclass).toUpperCase().replace(/[^A-Z]/g, '').split('');
  const seen = new Set();
  const labels = [];
  for (const c of codes) {
    if (seen.has(c)) continue;
    seen.add(c);
    if (CLI_SUBCLASS_LABELS[c]) labels.push(CLI_SUBCLASS_LABELS[c]);
  }
  return labels.join(', ');
}

// Capability-class swatches for the CLI popup chip. Keyed on the FIRST
// character of AGCAP_CLS (so "1"-"7", "O" for organic, "$" for the
// urban/water specials). Mirrors the fill-paint match expression on
// the cli-agr-fill layer so the chip in the popup matches what the
// user sees on the map. White text on the visually-dark swatches
// (1, 6, 7, O) for legibility.
const CLI_CLASS_COLORS = {
  '1': '#1a6b26', '2': '#4fab57', '3': '#a6e29f',
  '4': '#f2d640', '5': '#f4a040', '6': '#a8754f',
  '7': '#9c27b0', 'O': '#5e3b1a', '$': '#cfd6dd',
};
const CLI_WHITE_TEXT_CLASSES = new Set(['1', '6', '7', 'O']);

function cliHtml(p) {
  // Walk SOIL_{1,2,3} slots from Manitoba's Soil_Survey_MB schema. Each
  // slot carries an AGCAP_CLS (clean class digit) + AGRI_CAP (class +
  // subclass) + EXTENT percent + dominant soil name/code. Skip empty
  // slots so a single-soil polygon shows one row, a mixed-association
  // polygon shows two or three.
  const slots = ['1', '2', '3'];
  const rows = [];
  for (const slot of slots) {
    const agcapCls = String(p[`AGCAP_CLS${slot}`] || '').trim();
    if (!agcapCls) continue;
    const agriCap  = String(p[`AGRI_CAP${slot}`]  || '').trim();   // e.g. "2W"
    const ext      = p[`EXTENT${slot}`];
    const soilName = p[`SOILNAME${slot}`];
    const soilCode = p[`SOIL_CODE${slot}`];
    // AGRI_CAP already concatenates class + subclass letter(s). If
    // it's missing fall back to the bare class.
    const chipLabel = agriCap || agcapCls;
    const firstChar = agcapCls[0];
    const color = CLI_CLASS_COLORS[firstChar] || '#cccccc';
    const textColor = CLI_WHITE_TEXT_CLASSES.has(firstChar) ? '#fff' : '#1a1a1a';
    const chip = `<span style="display:inline-block;min-width:1.6em;padding:1px 6px;border-radius:4px;background:${color};color:${textColor};font-weight:600;text-align:center">${escapeHtml(chipLabel)}</span>`;
    // The subclass letters live in agriCap AFTER the class digit/letter,
    // e.g. "2W" → subclass "W". Slice it off so cliSubclassDescription
    // can translate it into the friendly limitation phrase.
    const subRaw = agriCap.replace(/^[1-7O$][A-Z0-9$]*?(?=[A-Z]*$)/, '').replace(/^[1-7O$]/, '');
    const subDesc = cliSubclassDescription(subRaw);
    const pctTxt = (ext != null && String(ext).trim() !== '') ? `<strong>${escapeHtml(ext)}%</strong>` : '';
    const desc   = subDesc ? `<em style="color:#555">${escapeHtml(subDesc)}</em>` : '';
    const soilLine = soilName
      ? `<div style="color:#777;font-size:11px">${escapeHtml(soilName)}${soilCode ? ` (${escapeHtml(soilCode)})` : ''}</div>`
      : '';
    rows.push(`<tr>
      <td style="padding:2px 6px 2px 0;vertical-align:top">${chip}</td>
      <td style="padding:2px 6px;vertical-align:top">${pctTxt}</td>
      <td style="padding:2px 0;vertical-align:top">${desc}${soilLine}</td>
    </tr>`);
  }

  if (rows.length === 0) {
    return `<div style="max-width:260px;line-height:1.4"><strong>CLI Soil Capability</strong><br><em>No capability data on this polygon.</em></div>`;
  }

  return `
    <div style="max-width:320px;line-height:1.4">
      <strong>CLI Soil Capability for Agriculture</strong>
      <table style="margin-top:6px;font-size:12px;border-collapse:collapse">${rows.join('')}</table>
      <div style="margin-top:6px;color:#666;font-size:11px">
        Class 1 = prime · 7 = no agricultural capability · O = organic · $ = urban/water
      </div>
    </div>
  `;
}

/**
 * Render a soil row for a popup table. Soil identity is shown as a
 * coloured swatch (matching the polygon's map fill, when present) +
 * the soil name + code. Capability rating is rendered as a coloured
 * chip ("2W", "3MT", "O5", "$ZZ") to the right of the name — the
 * user specifically asked for the capability colour-chip back when
 * we collapsed the polygon-click popup into the parcel popup, since
 * the chip is the fastest way to scan capability at a glance.
 */
function soilSurveyPopupRow({ paintColor, name, code, agriCap, agcapCls, ext, surfaceTexture, mapUnit, descriptors }) {
  const swatch = `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${paintColor || '#bfbfbf'};border:1px solid rgba(0,0,0,0.2);margin-right:6px;vertical-align:middle"></span>`;
  const nameLine = code
    ? `<strong>${escapeHtml(name)}</strong> <span style="color:#888">(${escapeHtml(code)})</span>`
    : `<strong>${escapeHtml(name)}</strong>`;
  // Capability chip. Background colour is keyed on the FIRST character
  // of AGCAP_CLS (mirrors the cli-agr-fill paint expression). agriCap
  // carries the class + subclass letter (e.g. "2W"); if it's missing
  // fall back to the bare class so the chip still has something to show.
  const firstChar = agcapCls?.[0] || agriCap?.[0] || '?';
  const chipLabel = agriCap || agcapCls || '';
  const chip = chipLabel
    ? (() => {
        const bg = CLI_CLASS_COLORS[firstChar] || '#bfbfbf';
        const fg = CLI_WHITE_TEXT_CLASSES.has(firstChar) ? '#fff' : '#1a1a1a';
        return `<span style="display:inline-block;min-width:1.6em;padding:1px 6px;border-radius:4px;background:${bg};color:${fg};font-weight:600;text-align:center;font-size:11px;margin-left:6px;vertical-align:middle">${escapeHtml(chipLabel)}</span>`;
      })()
    : '';
  const texLine = surfaceTexture && String(surfaceTexture).trim()
    ? `<div style="color:#777;font-size:11px">Surface: ${escapeHtml(surfaceTexture)}</div>` : '';
  const muText = formatMapUnits(mapUnit);
  const muLine = muText
    ? `<div style="color:#777;font-size:11px">Map unit: ${escapeHtml(muText)}</div>` : '';
  // Per-slot land-feature descriptors (slope, stoniness, salinity,
  // erosion, drainage, surface modifier, management considerations,
  // irrigation rating, potato suitability). Each is its own short
  // line under the surface-texture / map-unit lines, so the popup
  // stays scannable even when all nine descriptors are populated.
  const descriptorLines = descriptors ? soilDescriptorLines(descriptors) : [];
  const descLines = descriptorLines.length
    ? `<div style="color:#777;font-size:11px;margin-top:2px">${descriptorLines.map(escapeHtml).join('<br>')}</div>`
    : '';
  const extText = formatSoilExtent(ext);
  const extCell = extText
    ? `<td style="padding:2px 6px;vertical-align:top;text-align:right;white-space:nowrap"><strong>${escapeHtml(extText)}</strong></td>`
    : '<td></td>';
  return `<tr>
    <td style="padding:4px 6px 4px 0;vertical-align:top">${swatch}${nameLine}${chip}${texLine}${muLine}${descLines}</td>
    ${extCell}
  </tr>`;
}

function soilSurveyHtml(p) {
  // Walk the three soil slots. SOIL_1 is the dominant soil and is
  // almost always populated; SOIL_2 / SOIL_3 may be blank on small
  // homogeneous polygons. Skip blank slots so single-soil polygons
  // render a one-row table.
  //
  // Only the dominant soil gets the polygon's `_paintColor` swatch
  // (that's what's actually on the map). Soils 2 / 3 are subordinate
  // composition; they get a neutral swatch to keep the row shape
  // consistent without implying they drive the map colour.
  const slots = ['1', '2', '3'];
  const rows = [];
  for (const slot of slots) {
    const name = p[`SOILNAME${slot}`];
    if (name == null || String(name).trim() === '') continue;
    rows.push(soilSurveyPopupRow({
      paintColor:     slot === '1' ? p._paintColor : null,
      name,
      code:           p[`SOIL_CODE${slot}`],
      agriCap:        p[`AGRI_CAP${slot}`],
      agcapCls:       p[`AGCAP_CLS${slot}`],
      ext:            p[`EXTENT${slot}`],
      surfaceTexture: p[`SURFTEXT${slot}`],
      descriptors:    descriptorsFromPolygonSlot(p, slot),
    }));
  }

  const mapUnit = p.MAPUNITNOM ? `<div style="margin-top:6px"><strong>Map unit</strong>: <code>${escapeHtml(p.MAPUNITNOM)}</code></div>` : '';
  // The Shapefile-origin schema truncates REPORT_NAME to REPORT_NAM —
  // see SOIL_SURVEY_OUTFIELDS in arcgis.js.
  const reportBits = [];
  if (p.REPORT_NAM) reportBits.push(escapeHtml(p.REPORT_NAM));
  if (p.SCALE) reportBits.push(escapeHtml(p.SCALE));
  const versionDate = formatSoilSurveyDate(p.DATE);
  if (versionDate) reportBits.push(`Version ${escapeHtml(versionDate)}`);
  const report = reportBits.length
    ? `<div style="margin-top:6px;color:#666;font-size:11px">${reportBits.join(' · ')}</div>`
    : '';

  if (rows.length === 0) {
    return `<div style="max-width:280px;line-height:1.4"><strong>Manitoba Soil Survey</strong><br><em>No soil data on this polygon.</em>${mapUnit}${report}</div>`;
  }

  return `
    <div style="max-width:340px;line-height:1.4">
      <strong>Manitoba Soil Survey</strong>
      <table style="margin-top:4px;font-size:12px;border-collapse:collapse;width:100%">${rows.join('')}</table>
      ${mapUnit}
      ${report}
    </div>
  `;
}

/**
 * Build the soil-composition rows for a parcel popup. Reads the
 * `_soilComposition` array stamped by main.js after the per-parcel
 * soil-survey join lands. Each row carries the SAME shape as the
 * polygon-click popup (soil name + code, capability text, surface
 * texture, map unit) plus the parcel-percent overlap. Returns null
 * when the parcel hasn't been joined.
 */
export function soilSurveyParcelHtml(composition) {
  const rows = readSoilComposition(composition);
  if (!rows.length) return null;
  // Render every row stampSoilCompositionOnParcels left for us — the
  // stamp already caps at maxRows: 3 + an "Other" rollup, so no
  // further slicing here. (Earlier this function .slice(0,2)'d on top
  // of the stamp cap, hiding the third soil even after we bumped the
  // stamp limit to 3 — the user spotted that.)
  // Land-feature descriptor sub-blocks (slope, stones, salinity,
  // erosion, drainage, surface mod, mgmt, irrigation, potato) are
  // multi-line and visually heavy. Cap them to the TOP-2 soils by
  // parcel share so the popup stays compact — the user's feedback
  // was that with 3 soils + 9 descriptors each, the popup got too
  // tall and the descriptor lines wrapped across two rows. Soils
  // ranked 3rd or lower still render their name, capability chip,
  // surface texture, map unit, and area / percentage — just without
  // the descriptor wall. (The full picture is in the CSV export
  // for users who need every descriptor on every soil.)
  const DETAIL_LIMIT = 2;
  const html = rows.map((c, i) => {
    // Swatch colour mirrors the map polygon's paint:
    //   - identity ("Soil Type") mode: applyIdentityPalette stamps
    //     `_paintColor` on each soil polygon, the rollup propagates
    //     it onto this row's `paintColor`, so the swatch matches the
    //     muni-specific top-20 legend.
    //   - capability ("Soil Productivity") mode: no `_paintColor` is
    //     stamped (the map uses a static `match` expression on
    //     AGCAP_CLS1); fall through to cliCapabilitySwatchColor so
    //     the swatch picks up the capability-class colour instead of
    //     bleeding the generic fallback grey.
    const swatchColor = c.paintColor || cliCapabilitySwatchColor(c.agcapCls);
    const swatch = `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${escapeHtml(swatchColor)};border:1px solid rgba(0,0,0,0.2);margin-right:6px;vertical-align:middle"></span>`;
    const name = c.soilName || 'Mapped soil';
    const nameLine = c.soilCode
      ? `${swatch}<strong>${escapeHtml(name)}</strong> <span style="color:#888">(${escapeHtml(c.soilCode)})</span>`
      : `${swatch}<strong>${escapeHtml(name)}</strong>`;
    // Capability chip — coloured by the first character of AGCAP_CLS
    // (same paint as the CLI overlay's fill, so "2W" reads green,
    // "3W" reads light green, etc.). Inline with the soil name so
    // the row scans capability + identity at a glance.
    const firstChar = c.agcapCls?.[0] || c.agriCap?.[0] || '?';
    const chipLabel = c.agriCap || c.agcapCls || '';
    const chip = chipLabel
      ? (() => {
          const bg = CLI_CLASS_COLORS[firstChar] || '#bfbfbf';
          const fg = CLI_WHITE_TEXT_CLASSES.has(firstChar) ? '#fff' : '#1a1a1a';
          return `<span style="display:inline-block;min-width:1.6em;padding:1px 6px;border-radius:4px;background:${bg};color:${fg};font-weight:600;text-align:center;font-size:11px;margin-left:6px;vertical-align:middle">${escapeHtml(chipLabel)}</span>`;
        })()
      : '';
    const textureLine = c.surfaceText
      ? `<div style="color:#666;font-size:11px">Surface: ${escapeHtml(c.surfaceText)}</div>`
      : '';
    const unitText = formatMapUnits(c.mapUnits || c.mapUnit);
    const unitLine = unitText
      ? `<div style="color:#777;font-size:11px">Map unit: ${escapeHtml(unitText)}</div>`
      : '';
    // Per-soil land-feature descriptors only for the top-2 soils. The
    // values were attributed to this composition row by
    // soilSurveyComponentsFromMatches from whichever polygon contributed
    // the largest share of this soil to the parcel.
    const descBlock = (i < DETAIL_LIMIT)
      ? (() => {
          const descriptorLines = soilDescriptorLines(c);
          if (!descriptorLines.length) return '';
          return `<div style="color:#777;font-size:11px;margin-top:2px">${descriptorLines.map(escapeHtml).join('<br>')}</div>`;
        })()
      : '';
    const areaText = Number.isFinite(c.areaAcres)
      ? formatSoilAcres(c.areaAcres)
      : null;
    const pctText = Number.isFinite(c.parcelPct)
      ? formatSoilExtent(c.parcelPct)
      : '';
    const areaLine = [areaText, pctText ? `${pctText} of parcel` : ''].filter(Boolean).join(' · ');
    return `<tr>
      <td style="padding:4px 8px 4px 0;vertical-align:top">${nameLine}${chip}${textureLine}${unitLine}${descBlock}</td>
      <td style="padding:4px 0;vertical-align:top;text-align:right;white-space:nowrap"><strong>${escapeHtml(areaLine)}</strong></td>
    </tr>`;
  }).join('');
  return `<table style="margin-top:4px;font-size:12px;border-collapse:collapse;width:100%">${html}</table>`;
}

/**
 * Compact soil-composition table for the Assessment Parcels click popup:
 * one line per soil — swatch, name (code), CLI chip — with acres and
 * percent of the parcel on the right, plus the "Other mapped soils"
 * remainder row the stamp appends past its top-3 cap. No texture, map
 * unit or land-feature descriptors: the full form (soilSurveyParcelHtml)
 * is for search results, where the user asked for the detail; here the
 * question is "what is this parcel, mostly". Null when nothing to show.
 */
function soilCompositionCompactHtml(composition) {
  const rows = readSoilComposition(composition);
  if (!rows.length) return null;
  const html = rows.map((c) => {
    const swatchColor = c.isOther ? '#bfbfbf' : (c.paintColor || cliCapabilitySwatchColor(c.agcapCls));
    const swatch = `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${escapeHtml(swatchColor)};border:1px solid rgba(0,0,0,0.2);margin-right:6px;vertical-align:middle"></span>`;
    const name = c.soilName || 'Mapped soil';
    const nameHtml = c.soilCode
      ? `<strong>${escapeHtml(name)}</strong> <span style="color:#888">(${escapeHtml(c.soilCode)})</span>`
      : `<strong>${escapeHtml(name)}</strong>`;
    const firstChar = c.agcapCls?.[0] || c.agriCap?.[0] || '?';
    const chipLabel = c.agriCap || c.agcapCls || '';
    const chip = chipLabel
      ? `<span style="display:inline-block;min-width:1.6em;padding:1px 6px;border-radius:4px;background:${CLI_CLASS_COLORS[firstChar] || '#bfbfbf'};color:${CLI_WHITE_TEXT_CLASSES.has(firstChar) ? '#fff' : '#1a1a1a'};font-weight:600;text-align:center;font-size:11px;margin-left:6px;vertical-align:middle">${escapeHtml(chipLabel)}</span>`
      : '';
    const areaText = Number.isFinite(c.areaAcres) ? formatSoilAcres(c.areaAcres) : null;
    const pctText = Number.isFinite(c.parcelPct) ? formatSoilExtent(c.parcelPct) : '';
    const right = [areaText, pctText].filter(Boolean).join(' · ');
    return `<tr>
      <td style="padding:3px 8px 3px 0;vertical-align:top;white-space:nowrap">${swatch}${nameHtml}${chip}</td>
      <td style="padding:3px 0;vertical-align:top;text-align:right;white-space:nowrap"><strong>${escapeHtml(right)}</strong></td>
    </tr>`;
  }).join('');
  return `<table style="margin-top:4px;font-size:12px;border-collapse:collapse;width:100%">${html}</table>`;
}

/**
 * "By CLI class" rollup under a soil table: one line per capability class
 * (chip in the CLI palette) with acres and percent of the parcel, from the
 * `_cliRollup` stamp (lib/cliRollup.js — summed across soils on the
 * uncapped composition, so it can differ from adding up the visible top-3
 * rows). Accepts the array or its JSON-string form off a rendered feature.
 * Null when there is nothing to show.
 */
function cliRollupHtml(raw) {
  const rows = readSoilComposition(raw);
  if (!rows.length) return null;
  const html = rows.map((c) => {
    const firstChar = String(c.agcapCls || c.cls || '?')[0];
    // "$ZZ" is the survey's urban / water placeholder — the legend calls
    // the $ class "urban / water", so the chip does too.
    const label = /^\$/.test(String(c.cls)) ? 'Urban / water' : c.cls;
    const chip = c.isOther
      ? `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#bfbfbf;border:1px solid rgba(0,0,0,0.2);margin-right:6px;vertical-align:middle"></span>${escapeHtml(c.cls)}`
      : `<span style="display:inline-block;min-width:1.6em;padding:1px 6px;border-radius:4px;background:${CLI_CLASS_COLORS[firstChar] || '#bfbfbf'};color:${CLI_WHITE_TEXT_CLASSES.has(firstChar) ? '#fff' : '#1a1a1a'};font-weight:600;text-align:center;font-size:11px;vertical-align:middle">${escapeHtml(label)}</span>`;
    const areaText = Number.isFinite(c.areaAcres) ? formatSoilAcres(c.areaAcres) : null;
    const pctText = Number.isFinite(c.parcelPct) ? formatSoilExtent(c.parcelPct) : '';
    const right = [areaText, pctText].filter(Boolean).join(' · ');
    return `<tr>
      <td style="padding:2px 8px 2px 0;vertical-align:top;white-space:nowrap">${chip}</td>
      <td style="padding:2px 0;vertical-align:top;text-align:right;white-space:nowrap"><strong>${escapeHtml(right)}</strong></td>
    </tr>`;
  }).join('');
  return `<div style="margin-top:6px"><strong style="font-size:12px">By CLI class</strong>`
    + `<table style="margin-top:2px;font-size:12px;border-collapse:collapse;width:100%">${html}</table></div>`;
}

/**
 * Land-cover breakdown box for the parcel popup. Renders the farmland
 * buckets (Cultivated / Pasture-Grass / Bush-Treed / Wetland-Water /
 * Other) from the headline source — the crop-inventory mix on
 * `_landfacts` where the parcel has one, else the register on `_landCover`
 * (headlineCover) — each with a colour swatch, its share of the parcel, and
 * the implied acreage (parcel acres × share, so the numbers reconcile with
 * the Land Size line above). Names the source underneath, gives the
 * register's cultivated share as the cross-check, and warns in amber when
 * the two disagree past COVER_DISAGREE_MIN. Returns null when neither
 * source has anything for the parcel.
 */
export function landCoverParcelHtml(p) {
  const hc = headlineCover(p?._landfacts, p?._landCover, p?._acres);
  if (!hc) return null;
  const rows = landCoverBreakdown(hc.lc);
  if (!rows) return null;
  const acres = Number(p._acres);
  const html = rows.map((b) => {
    const swatch = `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${escapeHtml(b.color)};border:1px solid rgba(0,0,0,0.2);margin-right:6px;vertical-align:middle"></span>`;
    const pctLabel = b.pct < 0.005 ? '<1%' : `${Math.round(b.pct * 100)}%`;
    const acLabel = Number.isFinite(acres)
      ? `${(acres * b.pct).toLocaleString('en-US', { maximumFractionDigits: 1 })} ac · `
      : '';
    return `<tr>
      <td style="padding:3px 8px 3px 0;vertical-align:top">${swatch}${escapeHtml(b.label)}</td>
      <td style="padding:3px 0;vertical-align:top;text-align:right;white-space:nowrap"><strong>${escapeHtml(acLabel + pctLabel)}</strong></td>
    </tr>`;
  }).join('');
  const lines = [`<span style="color:#555">${escapeHtml(LAND_COVER_SOURCES[hc.source].label)}</span>`];
  if (hc.other) {
    const oc = Math.round(Number(hc.other.cult) * 100);
    const d = hc.disagreement;
    const gap = d ? `, largest gap ${escapeHtml(d.label)} ${Math.round(d.diff * 100)} pp` : '';
    lines.push(`<span style="color:#555">Cross-check, ${escapeHtml(LAND_COVER_SOURCES.lcr.label)}:</span> cultivated ${oc}%${gap}`);
    if (hc.flagged) {
      lines.push(`<span style="color:#b45309;font-weight:600">⚠ Sources disagree by ${Math.round(d.diff * 100)} pp on ${escapeHtml(d.label)} — verify on imagery</span>`);
    }
  }
  return `<table style="margin-top:4px;font-size:12px;border-collapse:collapse;width:100%">${html}</table>`
    + `<div style="margin-top:2px;font-size:11px;line-height:1.6">${lines.join('<br>')}</div>`;
}

/**
 * Land-facts box for the parcel popup: the last three observed crop-inventory
 * years, a 17-year cover strip (one coloured tick per year, grey = not
 * observed), cropped/observed years, then relief, wetland and open water.
 * Returns null when the parcel carries no `_landfacts` stamp — below the
 * farmland gate, no MASC rating, or the muni shard never loaded.
 */
export function landfactsParcelHtml(p) {
  const lf = readLandfacts(p?._landfacts);
  if (!lf) return null;
  const recs = yearRecords(lf);
  const strip = recs.map((r) => {
    const g = COVER_GROUPS[r.group];
    const color = g ? g.color : '#d0d0d0';
    const tip = r.crop == null ? `${r.year}: not observed` : `${r.year}: ${r.label}, crop ${r.crop}%`;
    return `<span title="${escapeHtml(tip)}" style="display:inline-block;width:9px;height:14px;margin-right:1px;background:${escapeHtml(color)};border-radius:2px"></span>`;
  }).join('');
  const last3 = lastThree(lf).map((r) => `${r.year} ${escapeHtml(r.label)} <span style="color:#555">${r.crop}%</span>`).join('<br>');
  const lines = [];
  if (last3) lines.push(last3);
  lines.push(`${strip}<br><span style="color:#555">${croppedYears(lf)} of ${observedYears(lf)} observed years at least half cropped, 2009\u20132025</span>`);
  if (lf.rel != null) lines.push(`<span style="color:#555">Relief</span> ${escapeHtml(String(lf.rel))} m \u00b7 slope ${escapeHtml(String(lf.slp))}\u00b0`);
  if (lf.wet != null) {
    const cls = wetlandClassNames(lf.wc);
    lines.push(`<span style="color:#555">Wetland</span> ${escapeHtml(String(lf.wet))}%${cls ? ' (' + escapeHtml(cls) + ')' : ''}`);
  }
  if (lf.gsw != null) lines.push(`<span style="color:#555">Open water</span> ${escapeHtml(String(lf.gsw))}% permanent \u00b7 ${escapeHtml(String(lf.gsi))}% intermittent`);
  return `<div style="margin-top:4px;font-size:12px;line-height:1.7">${lines.join('<br>')}</div>`;
}

/**
 * Multi-family new-construction box for the parcel popup: one row per event,
 * each with the year, what happened, the building value before and after, and
 * a colour dot carrying the confidence. Returns null when the parcel carries
 * no `_mfnb` stamp — no qualifying construction, or the muni shard never
 * loaded.
 *
 * The unit count is labelled "today" and the years "on roll" on purpose. This
 * layer is inferred from assessed value, so the popup has to keep saying what
 * it actually knows: MAO publishes no dwelling-unit history, and an assessment
 * year trails completion by about a year.
 */
export function mfnbParcelHtml(p) {
  const m = readMfnb(p?._mfnb);
  if (!m) return null;
  const money = (n) => {
    if (!Number.isFinite(n)) return '—';
    if (n >= 1e6) return `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
    if (n >= 1e3) return `$${Math.round(n / 1e3)}k`;
    return `$${Math.round(n)}`;
  };
  const rows = m.e.map((e) => {
    const color = mfnbFillColor({ ...m, p: e.y }, 'year');
    const dot = `<span title="${escapeHtml(MFNB_CONFIDENCE[e.c] || e.c)}" style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${escapeHtml(color || '#d0d0d0')};border:1px solid rgba(0,0,0,0.2);margin-right:6px;vertical-align:middle"></span>`;
    return `<tr>
      <td style="padding:3px 8px 3px 0;vertical-align:top">${dot}<strong>${escapeHtml(String(e.y))}</strong> <span style="color:#555" title="${escapeHtml(MFNB_KINDS[e.k] || '')}">${escapeHtml(e.k.replace('_', ' '))}</span></td>
      <td style="padding:3px 0;vertical-align:top;text-align:right;white-space:nowrap"><strong>${escapeHtml(money(e.bp))} → ${escapeHtml(money(e.b))}</strong></td>
    </tr>`
      + (mfnbUnitsBefore(e, m.du)
        ? `<tr><td colspan="2" style="padding:0 0 3px 16px;color:#555">${escapeHtml(mfnbUnitsBefore(e, m.du))}</td></tr>`
        : '');
  }).join('');
  const lines = [];
  lines.push(`<span style="color:#555">Units today</span> ${escapeHtml(String(m.du))}${m.cl ? ' · class ' + escapeHtml(m.cl) : ''}`);
  if (Array.isArray(m.sdu) && m.sdu.length) {
    lines.push(`<span style="color:#555">At sale</span> ${escapeHtml(m.sdu.map(([yy, dd]) => `${yy}: ${dd} DU`).join(', '))}`);
  }
  lines.push(`<span style="color:#777;font-style:italic">Value created ${escapeHtml(money(totalGain(m)))} · assessment years, which trail completion by about a year</span>`);
  return `<table style="margin-top:4px;font-size:12px;border-collapse:collapse;width:100%">${rows}</table>`
    + `<div style="margin-top:4px;font-size:12px;line-height:1.7">${lines.join('<br>')}</div>`;
}

/**
 * One-line crop-history summary for the muni-fabric (Roll Layer) popup:
 * last observed class and year, years cropped of years observed, and the
 * mapped wetland share. Null when the parcel carries no `_landfacts` stamp.
 */
export function landfactsTopLine(p) {
  const lf = readLandfacts(p?._landfacts);
  if (!lf) return null;
  const last = lastObserved(lf);
  if (!last) return null;
  const wet = lf.wet != null ? ` &middot; wetland ${escapeHtml(String(lf.wet))}%` : '';
  return `<strong>Crop history</strong> ${escapeHtml(last.label)} ${last.year} &middot; `
    + `${croppedYears(lf)}/${observedYears(lf)} yrs cropped${wet}`;
}

/**
 * MASC soil-rating box for the parcel popup — the dominant crop-insurance
 * rating for this parcel, the quarter section it was read from, and the
 * MASC risk area. All three are stamped onto the parcel during search
 * enrichment (see main.js's parcel-MASC pass), so this is display only.
 *
 * The source quarter is worth showing rather than just the letter: a parcel
 * can span more than one rated quarter, and `_soilRating` is the dominant
 * one by area overlap — being able to see WHICH quarter produced it is the
 * difference between a number you can cite and a number you have to go
 * check. A parcel carrying more than one official rating renders the full
 * label ("C/F") with the chip coloured by the conservative code.
 *
 * Returns null when the parcel has no rating — urban parcels, and munis
 * with no MASC shard, simply don't get the section. So do parcels under
 * MASC_PARCEL_MIN_ACRES: the quarter's rating says little about a 2-acre lot.
 */
export function mascRatingParcelHtml(p) {
  const rating = p?._soilRating;
  if (!mascShownForAcres(p?._acres)) return null;
  if (!rating) return null;
  const code = p?._soilRatingCode || mascDisplayRating({ ratings: rating });
  const chipTitle = String(rating).includes('/')
    ? ` title="Multiple MASC ratings: ${escapeHtml(rating)}"`
    : '';
  const chip = `<span${chipTitle} style="display:inline-block;min-width:1.6em;padding:1px 6px;`
    + `border-radius:4px;font-weight:600;text-align:center;`
    + `background:${escapeHtml(masccolor(code))};color:${escapeHtml(mascTextColor(code))};`
    + `border:1px solid rgba(0,0,0,0.2)">${escapeHtml(rating)}</span>`;

  const lines = [];
  const source = p._soilQuarter
    ? ` <span style="color:#555">from ${escapeHtml(p._soilQuarter)}</span>`
    : '';
  lines.push(`${chip}${source}`);
  const risk = p._soilRiskArea;
  if (risk != null && String(risk).trim() !== '') {
    lines.push(`<span style="color:#555">Risk Area ${escapeHtml(risk)}</span>`);
  }
  return `<div style="margin-top:4px;font-size:12px;line-height:1.7">${lines.join('<br>')}</div>`;
}

/**
 * One-line top-2 land-cover summary for the muni-fabric (Roll Layer) popup
 * — the two largest buckets with their share (e.g. "Cultivated 61% ·
 * Wetland 16%"), each with its colour swatch, from the same headline source
 * as landCoverParcelHtml, with a ⚠ when the two sources disagree. Null when
 * neither source has anything for the parcel. The full breakdown lives on
 * the search-result popup; this is the concise inline version.
 */
export function landCoverTopTwoLine(p) {
  const hc = headlineCover(p?._landfacts, p?._landCover, p?._acres);
  if (!hc) return null;
  const rows = landCoverBreakdown(hc.lc);
  if (!rows) return null;
  const parts = rows.slice(0, 2).map((b) => {
    const swatch = `<span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${escapeHtml(b.color)};border:1px solid rgba(0,0,0,0.2);margin-right:4px;vertical-align:middle"></span>`;
    const pctLabel = b.pct < 0.005 ? '<1%' : `${Math.round(b.pct * 100)}%`;
    return `${swatch}${escapeHtml(b.label)} ${pctLabel}`;
  });
  const flag = hc.flagged
    ? ` <span title="Crop inventory and Land Cover Register disagree by ${Math.round(hc.disagreement.diff * 100)} pp on ${escapeHtml(hc.disagreement.label)}" style="color:#b45309">⚠</span>`
    : '';
  return `<strong>Land cover</strong> ${parts.join(' &middot; ')}${flag}`;
}

function readSoilComposition(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

// `_landCover` coercion (object-or-JSON-string, the same dual shape
// readSoilComposition handles) now lives in lib/landcover.js as
// readLandCover, inside headlineCover — both popups go through that.

function formatSoilExtent(value) {
  if (value == null || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return `${value}%`;
  const decimals = n > 0 && n < 10 ? 1 : 0;
  return `${n.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

function formatMapUnits(value) {
  const units = Array.isArray(value) ? value.filter(Boolean) : (value ? [value] : []);
  if (!units.length) return '';
  const shown = units.slice(0, 3);
  const suffix = units.length > 3 ? ` +${units.length - 3} more` : '';
  return `${shown.join(', ')}${suffix}`;
}

function formatSoilAcres(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 0.1) return `${n.toFixed(3)} ac`;
  if (n < 10) return `${n.toFixed(2)} ac`;
  if (n < 1000) return `${n.toFixed(1)} ac`;
  return `${Math.round(n).toLocaleString('en-US')} ac`;
}

function formatSoilSurveyDate(value) {
  if (value == null || value === '') return '';
  const n = Number(value);
  const d = Number.isFinite(n) ? new Date(n) : new Date(value);
  if (!Number.isFinite(d.valueOf())) return '';
  return d.toISOString().slice(0, 10);
}

/** " (2024)" for a known year, "" for an unknown one. Never invents a year —
 *  an unlabelled count is honest, a wrongly-labelled one is not. */
function aadtYearSuffix(year) {
  return Number.isFinite(Number(year)) && Number(year) > 1900
    ? ` (${Number(year)})`
    : '';
}

/** Parse the `_series` JSON string stamped on by joinTrafficHistory().
 *  Feature properties survive the GeoJSON round-trip only as scalars, so
 *  the series travels as a string. Returns [] on anything unexpected. */
function readStationSeries(raw) {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const rows = JSON.parse(raw);
    return Array.isArray(rows)
      ? rows.filter((r) => Array.isArray(r) && r.length === 2)
      : [];
  } catch {
    return [];
  }
}

/**
 * How many years the popup lists before collapsing the rest into a count.
 * Continuous counters carry 23 years, which is a popup taller than most of
 * the map; the recent ones are what an appraisal argues from.
 */
const STATION_SERIES_SHOWN = 6;

/** "+1.5%" / "−2.3%" / "" for the oldest row, which has nothing to compare
 *  against. A true minus sign rather than a hyphen, since these sit in a
 *  right-aligned numeric column. Sub-0.05% rounds to "0.0%" rather than
 *  showing a sign that implies a direction the data does not support. */
function formatAnnualized(pct) {
  if (pct == null || !Number.isFinite(pct)) return '';
  const rounded = Math.round(pct * 10) / 10;
  if (rounded === 0) return '0.0%';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(1)}%`;
}

/**
 * @param {Object} p                station feature properties
 * @param {Object} [opts]
 * @param {boolean} [opts.link]     include the MHTIS web-app link. False for
 *   the hover popup, which vanishes the moment the cursor leaves the dot, so
 *   the link could never be reached from it.
 */
function trafficHtml(p, { link = true } = {}) {
  const lines = [];
  const isTown = Number(p._town) === 1;
  if (p.StationNum != null) {
    lines.push(`<strong>Station #${escapeHtml(p.StationNum)}</strong>` +
               (isTown ? ' <em>(town count)</em>' : ''));
  }
  const hwy = [p.HighwayNum, p.HighwayAlt].filter(Boolean).join(' / ');
  if (hwy)               lines.push(`Hwy ${escapeHtml(hwy)}`);
  if (p.LocationDe)      lines.push(escapeHtml(p.LocationDe));
  if (p.StationTyp)      lines.push(`<em>Type: ${escapeHtml(p.StationTyp)}</em>`);

  // The full published series, newest first. This used to read
  // "Toggle Show Traffic Flow for AADT" -- a prompt pointing at a layer that
  // could never answer for a town station, since town stations have no flow
  // segment at all.
  const series = readStationSeries(p._series);
  if (series.length) {
    // Growth is computed over the WHOLE series, then sliced — so the oldest
    // visible row still shows its rate against the count before it, even
    // when that count is one of the earlier years collapsed below.
    const growth = withAnnualizedChange(series);
    const recent = growth.slice(-STATION_SERIES_SHOWN).reverse();
    const rows = recent.map(({ year, aadt, pct, years }, i) => {
      const val = Number(aadt).toLocaleString('en-US');
      const cell = i === 0
        ? ['<strong>', '</strong>']   // newest year is the headline
        : ['<span style="color:#555">', '</span>'];
      return `<tr><td style="padding-right:10px">${cell[0]}${escapeHtml(year)}${cell[1]}</td>` +
             `<td style="text-align:right;padding-right:10px">${cell[0]}${val}${cell[1]}</td>` +
             `<td style="text-align:right;color:#777;font-size:11px" ` +
             `title="${pct == null ? '' : `compounded over ${years} year${years === 1 ? '' : 's'} since the previous count`}">` +
             `${formatAnnualized(pct)}</td></tr>`;
    }).join('');
    lines.push(
      `<strong>AADT</strong> <span style="color:#777;font-size:11px">(change is %/yr)</span>` +
      `<table style="border-collapse:collapse;margin-top:2px">${rows}</table>`
    );
    const hidden = series.length - recent.length;
    if (hidden > 0) {
      lines.push(`<em style="color:#666">+${hidden} earlier year${hidden === 1 ? '' : 's'} ` +
                 `back to ${escapeHtml(series[0][0])}</em>`);
    }
  } else {
    lines.push('<em style="color:#666">No published counts for this station</em>');
  }
  if (link) {
    lines.push(`<a href="https://www.gov.mb.ca/mti/traffic/counts.html" target="_blank" rel="noreferrer">MHTIS web app →</a>`);
  }
  return `<div style="max-width:280px;line-height:1.4">${lines.join('<br>')}</div>`;
}

function trafficFlowHtml(p) {
  const lines = [];
  const road = p.ROAD_IDENT || (p.ROAD_NO != null ? `Hwy ${p.ROAD_NO}` : null);
  if (road) lines.push(`<strong>${escapeHtml(road)}</strong>`);
  // Prefer the count joinFlowHistory() stamped from the published reports;
  // fall back to the service's own columns when that station isn't in them.
  // Reading currentAadt() first would put a different number in this popup
  // than the station dot on the same road shows — they disagreed on 30% of
  // stations before the segments started reading the same source.
  const aadt = Number.isFinite(Number(p._aadt)) && Number(p._aadt) > 0
    ? Number(p._aadt) : currentAadt(p);
  const year = p._aadt != null ? Number(p._aadtYear) : currentAadtYear(p);
  if (aadt != null) {
    lines.push(`<strong>AADT${aadtYearSuffix(year)}</strong> ${aadt.toLocaleString('en-US')}`);
  }
  if (p.FlowDirect) lines.push(`Flow: ${escapeHtml(p.FlowDirect)}`);
  if (p.START_KM != null && p.END_KM != null) {
    lines.push(`km ${Number(p.START_KM).toFixed(1)} → ${Number(p.END_KM).toFixed(1)}`);
  }
  if (p.StationNum != null) lines.push(`<em>Source station #${escapeHtml(p.StationNum)}</em>`);
  return `<div style="max-width:260px;line-height:1.4">${lines.join('<br>')}</div>`;
}

// Resolves a clicked highway feature to the AADT of the nearest matching
// flow segment. Registered by main.js, which owns fetching and caching the
// Traffic Flow layer; map.js only knows how to ask. Null until then, in
// which case the highways popup simply omits the traffic line.
let mbHighwayAadtProvider = null;

/**
 * Teach the Manitoba Highways popup how to look up a road's traffic count.
 *
 * `fn(props, lngLat)` returns (or resolves to) `{ aadt, year, stationNum }`
 * for the nearest flow segment on the same road, or null when there is none.
 */
export function setMbHighwayAadtProvider(fn) {
  mbHighwayAadtProvider = typeof fn === 'function' ? fn : null;
}

// The synchronous counterpart, for hover. Returns undefined when the data
// isn't loaded (so the popup says nothing about traffic rather than claiming
// there is none), null when there genuinely is no published count.
let mbHighwayAadtPeek = null;

/** Teach the hover popup how to look up a count WITHOUT awaiting. */
export function setMbHighwayAadtPeek(fn) {
  mbHighwayAadtPeek = typeof fn === 'function' ? fn : null;
}

function mbHighwayHtml(p, { traffic } = {}) {
  const typeNames = {
    '-PTH': 'Provincial Trunk Highway',
    '-PR': 'Provincial Road',
    '-ACCESS': 'Access Road',
    '-WR': 'Winter Road',
    '-SVCRD': 'Service Road',
    '-RAMP': 'Ramp',
    '-LOOP': 'Loop',
    '-RTCO': 'Route Connector',
  };
  const type = typeNames[p.RteType] || 'Manitoba Road';
  const number = String(p.RoadNumber ?? '').trim();
  const title = number ? `${type} ${number}` : type;
  const lines = [`<strong>${escapeHtml(title)}</strong>`];
  if (traffic === 'pending') {
    lines.push('<em style="color:#666">Traffic count…</em>');
  } else if (traffic && traffic.aadt != null) {
    lines.push(
      `<strong>AADT${aadtYearSuffix(traffic.year)}</strong> ` +
      `${Number(traffic.aadt).toLocaleString('en-US')}`
    );
    if (traffic.stationNum != null) {
      lines.push(`<em>Source station #${escapeHtml(traffic.stationNum)}</em>`);
    }
  } else if (traffic === null) {
    // Distinguish "MHTIS publishes no volume for this road" from "we didn't
    // look" — an access road or service road genuinely has no count, and
    // silence there reads like the old no-traffic-info popup.
    lines.push('<em style="color:#666">No published traffic count</em>');
  }
  lines.push(p.RteType === '-WR'
    ? '<em>Government of Manitoba winter roads, 2023 (not included in the 2024 road network)</em>'
    : '<em>Government of Manitoba road network, current to 2024</em>');
  return `<div style="max-width:280px;line-height:1.4">${lines.join('<br>')}</div>`;
}

/** Read whichever overlay polygons sit under a screen point, restricted
 *  to layers that are currently visible. Used by the parcel/muni-parcels
 *  hover/click popups so they can show zoning, dev-plan, and soil info
 *  on the parcel under the cursor. Returns the first hit's properties for
 *  each layer, or null if the layer is hidden / nothing's there. */
function readOverlaysAt(map, point) {
  const out = { zoning: null, devplan: null, cli: null, cliMode: null, masc: null };
  // MASC rating polygon under the cursor (quarter-section grid, or a rated
  // river lot) while the MASC Rating overlay is on. Read so the Assessment
  // Parcels tooltip can print the rating ahead of the CLI line.
  for (const id of ['masc-riverlots-fill', 'masc-fill']) {
    if (map.getLayer(id) && map.getLayoutProperty(id, 'visibility') === 'visible') {
      const hit = map.queryRenderedFeatures(point, { layers: [id] })[0];
      if (hit) { out.masc = hit.properties; break; }
    }
  }
  if (map.getLayer('zoning-fill') &&
      map.getLayoutProperty('zoning-fill', 'visibility') === 'visible') {
    const hit = map.queryRenderedFeatures(point, { layers: ['zoning-fill'] })[0];
    if (hit) out.zoning = hit.properties;
  }
  if (map.getLayer('devplan-fill') &&
      map.getLayoutProperty('devplan-fill', 'visibility') === 'visible') {
    const hit = map.queryRenderedFeatures(point, { layers: ['devplan-fill'] })[0];
    if (hit) out.devplan = hit.properties;
  }
  // CLI overlay sits behind parcel polygons, so its capability/soil-name
  // info should follow the cursor into the parcel popup whenever the
  // user has the layer on. currentCliPaintMode tells the popup builder
  // whether the active mode wants the capability code ("2W") or the
  // soil-association name ("Red River").
  if (map.getLayer('cli-agr-fill') &&
      map.getLayoutProperty('cli-agr-fill', 'visibility') === 'visible') {
    const hit = map.queryRenderedFeatures(point, { layers: ['cli-agr-fill'] })[0];
    if (hit) {
      out.cli = hit.properties;
      out.cliMode = currentCliPaintMode;
    }
  }
  return out;
}

// Capability-mode swatch palette — mirrors main.js's CLI_CAPABILITY_FILL_COLOR
// match expression so the popup line under "Total Value" carries the same
// colour the user sees on the map polygon. Keyed on the first char of
// AGCAP_CLS1 (1-7 for capability classes; O for organic; $ for urban /
// water). Any unmatched first char falls through to the same grey the
// map uses for unclassified polygons.
const CLI_CAPABILITY_SWATCH_BY_CLASS = {
  '1': '#1a6b26',
  '2': '#4fab57',
  '3': '#a6e29f',
  '4': '#f2d640',
  '5': '#f4a040',
  '6': '#a8754f',
  '7': '#9c27b0',
  'O': '#5e3b1a',
  '$': '#cfd6dd',
};
function cliCapabilitySwatchColor(agcapCls1) {
  if (!agcapCls1) return '#cccccc';
  const first = String(agcapCls1).slice(0, 1);
  return CLI_CAPABILITY_SWATCH_BY_CLASS[first] || '#cccccc';
}

/**
 * Code → label tables for the per-soil-component Manitoba Soil Survey
 * descriptors fetched via CLI_AGR_CAP_OUTFIELDS. Codes are pulled
 * directly from the Soil_Survey_MB layer's coded-value domains so the
 * labels stay authoritative. Special "$XX" codes (Modified land,
 * Unclassified, Urban, Water, Marsh, Eroded slope complex) appear in
 * several domains and are kept in each so unusual polygons read
 * sensibly instead of falling to the raw code.
 *
 * Each domain has a small `decode${X}(code)` companion that returns
 * the label or the raw code when unmapped, so renderers can stay
 * one-liners.
 */
const SOIL_TOPO_LABELS = {
  x: '0 – 0.5% (level to nearly level)',
  b: '>0.5 – 2% (nearly level)',
  c: '>2 – 5% (very gently rolling)',
  d: '>5 – 9% (gently sloping)',
  e: '>9 – 15% (moderately sloping)',
  f: '>15 – 30% (strongly sloping)',
  g: '>30 – 45% (very strongly sloping)',
  h: '>45 – 70% (extremely sloping)',
  i: '>70 – 100% (steeply sloping)',
  j: '>100% (very steep)',
  $ML: 'Modified land',
  $UL: 'Unclassified land',
  $UR: 'Urban land',
  $ZZ: 'Water',
  $MH: 'Marsh complex',
};
const SOIL_STONE_LABELS = {
  x: 'Non-stony (<0.01%)',
  1: 'Slightly stony (0.01% – <0.1%)',
  2: 'Moderately stony (0.1 – <3%)',
  3: 'Very stony (3 – <15%)',
  4: 'Exceedingly stony (15 – 50%)',
  5: 'Excessively stony (>50%)',
  ORG: 'Organic soil',
  $ER: 'Eroded slope complex',
  $ML: 'Modified land',
  $UL: 'Unclassified land',
  $UR: 'Urban land',
  $ZZ: 'Water',
};
const SOIL_SALINITY_LABELS = {
  x: 'Non-saline (0 – 4 mS/cm)',
  s: 'Weakly saline (>4 – 8 mS/cm)',
  t: 'Moderately saline (>8 – 16 mS/cm)',
  u: 'Strongly saline (>16 mS/cm)',
  ORG: 'Organic soil',
  $ML: 'Modified land',
  $UL: 'Unclassified land',
  $UR: 'Urban land',
  $ZZ: 'Water',
};
const SOIL_EROSION_LABELS = {
  x: 'Non-eroded or minimal',
  1: 'Slightly eroded',
  2: 'Moderately eroded',
  3: 'Severely eroded',
  o: 'Overwash / overblown',
  ORG: 'Organic soil',
  $ML: 'Modified land',
  $UL: 'Unclassified land',
  $UR: 'Urban land',
  $ZZ: 'Water',
};
const SOIL_DRAINAGE_LABELS = {
  R: 'Rapid',
  W: 'Well',
  I: 'Imperfect',
  P: 'Poor',
  VP: 'Very poor',
  $ML: 'Modified land',
  $UL: 'Unclassified land',
  $UR: 'Urban land',
  $ZZ: 'Water',
};
const SOIL_SURFTEXTM_LABELS = {
  GR: 'Gravelly',
  MU: 'Mucky',
  VR: 'Very gravelly',
  WY: 'Woody',
};
const SOIL_MANCON_LABELS = {
  'No Constraints': 'No constraints',
  C:    'Coarse texture',
  'C T':'Coarse texture + topography',
  CW:   'Coarse texture + wetness',
  CWT:  'Coarse texture, wetness + topography',
  F:    'Fine texture',
  'F T':'Fine texture + topography',
  FW:   'Fine texture + wetness',
  FWT:  'Fine texture, wetness + topography',
  T:    'Topography (slopes >5%)',
  W:    'Wetness (poor / very-poor drainage)',
  WT:   'Wetness + topography',
  B:    'Bedrock',
  TB:   'Topography + bedrock',
  'W B':'Wetness + bedrock',
  'Eroded slopes': 'Eroded slopes',
  Marsh:        'Marsh',
  Organic:      'Organic',
  Rock:         'Rock',
  Unclassified: 'Unclassified',
  Water:        'Water',
};
const SOIL_SPUD_LABELS = {
  1: 'Class 1 (most suitable for potatoes)',
  2: 'Class 2 (potato suitability)',
  3: 'Class 3 (potato suitability)',
  4: 'Class 4 (potato suitability)',
  5: 'Class 5 (least suitable for potatoes)',
  $ML: 'Modified land',
  $UL: 'Unclassified land',
  $UR: 'Urban land',
  $ZZ: 'Water',
};

function lookupSoilLabel(table, code) {
  if (code == null) return null;
  const raw = String(code).trim();
  if (!raw) return null;
  return table[raw] ?? table[raw.toLowerCase()] ?? table[raw.toUpperCase()] ?? raw;
}

// Dispatcher keyed on composition-row field name so CSV / table helpers
// in main.js can decode a descriptor code without importing every domain
// table individually. Returns an empty string for missing or unmappable
// codes (so CSV cells stay blank instead of carrying raw "x" / "$ML"
// strings). GEN_RATIN codes are already human-readable so the dispatcher
// passes them through.
const SOIL_DESCRIPTOR_DOMAINS = {
  topo:      SOIL_TOPO_LABELS,
  stone:     SOIL_STONE_LABELS,
  salinity:  SOIL_SALINITY_LABELS,
  erosion:   SOIL_EROSION_LABELS,
  drainage:  SOIL_DRAINAGE_LABELS,
  surftextm: SOIL_SURFTEXTM_LABELS,
  mancon:    SOIL_MANCON_LABELS,
  spudRtng:  SOIL_SPUD_LABELS,
};
export function decodeSoilDescriptor(domain, code) {
  if (code == null || code === '') return '';
  if (domain === 'genRatin') {
    // Pass-through with cleanup of "$XX" specials.
    const specials = { ORG: 'Organic', $ML: 'Modified land', $UL: 'Unclassified land', $UR: 'Urban land', $ZZ: 'Water' };
    return specials[String(code).trim()] ?? String(code).trim();
  }
  const table = SOIL_DESCRIPTOR_DOMAINS[domain];
  if (!table) return String(code);
  return lookupSoilLabel(table, code) ?? '';
}

/**
 * Build the per-slot "Land features" descriptor lines from either a
 * polygon-properties object (slot suffix supplied) or a composition
 * row (per-slot codes already pulled). Returns an array of "Label:
 * value" strings, skipping any descriptor whose code is missing. The
 * caller decides how to join (middle-dot for hover; <br> for the rich
 * popup row).
 *
 *   forPolygonSlot(p, '1') → reads p.TOPO1, p.STONE1, …
 *   forCompositionRow(row)  → reads row.topo, row.stone, … (the
 *                             largest-contributor descriptors that
 *                             soilSurveyComponentsFromMatches stamps)
 */
function soilDescriptorLines({ topo, stone, salinity, erosion, drainage, surftextm, mancon, genRatin, spudRtng }) {
  const lines = [];
  const push = (label, code, table) => {
    const value = lookupSoilLabel(table, code);
    if (value) lines.push(`${label}: ${value}`);
  };
  push('Slope',       topo,      SOIL_TOPO_LABELS);
  push('Stones',      stone,     SOIL_STONE_LABELS);
  push('Salinity',    salinity,  SOIL_SALINITY_LABELS);
  push('Erosion',     erosion,   SOIL_EROSION_LABELS);
  push('Drainage',    drainage,  SOIL_DRAINAGE_LABELS);
  push('Surface mod', surftextm, SOIL_SURFTEXTM_LABELS);
  push('Mgmt',        mancon,    SOIL_MANCON_LABELS);
  // GEN_RATIN codes are already human readable (Excellent / Good / …)
  // — pass through unless the polygon carries a "$XX" special.
  if (genRatin) {
    const value = lookupSoilLabel({ ORG: 'Organic', $ML: 'Modified land', $UL: 'Unclassified land', $UR: 'Urban land', $ZZ: 'Water' }, genRatin) ?? genRatin;
    lines.push(`Irrigation: ${value}`);
  }
  push('Potato',      spudRtng,  SOIL_SPUD_LABELS);
  return lines;
}

function descriptorsFromPolygonSlot(p, slot) {
  return {
    topo:      p?.[`TOPO${slot}`],
    stone:     p?.[`STONE${slot}`],
    salinity:  p?.[`SALINITY${slot}`],
    erosion:   p?.[`EROSION${slot}`],
    drainage:  p?.[`DRAINAGE${slot}`],
    surftextm: p?.[`SURFTEXTM${slot}`],
    mancon:    p?.[`MANCON${slot}`],
    genRatin:  p?.[`GEN_RATIN${slot}`],
    spudRtng:  p?.[`SPUD_RTNG${slot}`],
  };
}

/**
 * Single-line CLI overlay info for muniParcelHtml — shows either the
 * capability code or the soil-association name from the polygon under
 * the cursor, depending on which mode the user has the CLI overlay in.
 * Returns null when the CLI overlay is off or there's no polygon under
 * the cursor.
 *
 *   capability mode → "<strong>CLI</strong> 2W"            (AGRI_CAP1)
 *   identity mode   → "<strong>Soil Type</strong> Red River" (SOILNAME1)
 *
 * Includes the SAME paint-colour swatch the map polygon uses, so the
 * popup line visually ties back to the legend. In capability mode the
 * swatch is derived from AGCAP_CLS1's first character (the same key
 * the map's `match` expression uses); in identity mode it reads the
 * per-feature `_paintColor` that applyIdentityPalette stamps on every
 * polygon.
 */
/**
 * One-line MASC rating for the polygon under the cursor — chip coloured by
 * the rating code (the overlay's own palette), the full label when the
 * quarter carries more than one rating ("C/F"), and the quarter it comes
 * from. Null when the overlay is off or the cursor is over an unrated area.
 */
function mascOverlayLine(mascProps) {
  if (!mascProps) return null;
  const code = mascProps.rating;
  if (code == null || String(code).trim() === '') return null;
  const label = mascProps.ratings || code;
  const chip = `<span style="display:inline-block;min-width:1.6em;padding:1px 6px;border-radius:4px;font-weight:600;text-align:center;font-size:11px;`
    + `background:${escapeHtml(masccolor(code))};color:${escapeHtml(mascTextColor(code))};border:1px solid rgba(0,0,0,0.2);margin-right:6px;vertical-align:middle">${escapeHtml(String(label))}</span>`;
  const from = mascProps.label ? ` <span style="color:#777">${escapeHtml(mascProps.label)}</span>` : '';
  return `${chip}<strong>MASC</strong>${from}`;
}

function cliOverlayLine(cliProps, cliMode) {
  if (!cliProps || !cliMode) return null;
  if (cliMode === 'capability') {
    const cap = cliProps.AGRI_CAP1 || cliProps.AGCAP_CLS1;
    if (!cap) return null;
    const swatchColor = cliCapabilitySwatchColor(cliProps.AGCAP_CLS1);
    const swatch = `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${escapeHtml(swatchColor)};border:1px solid rgba(0,0,0,0.2);margin-right:6px;vertical-align:middle"></span>`;
    return `${swatch}<strong>CLI</strong> ${escapeHtml(cap)}`;
  }
  if (cliMode === 'identity') {
    const name = cliProps.SOILNAME1 || cliProps.SOIL_CODE1;
    if (!name) return null;
    const swatchColor = cliProps._paintColor || '#bfbfbf';
    const swatch = `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${escapeHtml(swatchColor)};border:1px solid rgba(0,0,0,0.2);margin-right:6px;vertical-align:middle"></span>`;
    const code = cliProps.SOIL_CODE1;
    const codePart = code && code !== name
      ? ` <span style="color:#777">(${escapeHtml(code)})</span>`
      : '';
    return `${swatch}<strong>Soil Type</strong> ${escapeHtml(name)}${codePart}`;
  }
  return null;
}

function soilSurveyHoverHtml(p) {
  if (!p) return null;
  const rows = [];
  for (const slot of ['1', '2', '3']) {
    const name = p[`SOILNAME${slot}`];
    if (name == null || String(name).trim() === '') continue;
    const code = p[`SOIL_CODE${slot}`];
    const ext = formatSoilExtent(p[`EXTENT${slot}`]);
    const soil = code
      ? `${escapeHtml(name)} <span style="color:#777">(${escapeHtml(code)})</span>`
      : escapeHtml(name);
    const head = `${soil}${ext ? ` <strong>${escapeHtml(ext)}</strong>` : ''}`;
    // Compact one-line "Land features" beneath each soil — joined with
    // middle-dots and clamped to a shorter font so the hover stays
    // scannable when all nine descriptors are populated.
    const descriptors = soilDescriptorLines(descriptorsFromPolygonSlot(p, slot));
    const descSuffix = descriptors.length
      ? `<div style="color:#666;font-size:11px;margin:1px 0 4px 0">${escapeHtml(descriptors.join(' · '))}</div>`
      : '';
    rows.push(`<div style="margin-top:4px">${head}${descSuffix}</div>`);
  }
  if (!rows.length) return null;
  // Swatch colour falls back through the same paths cliOverlayLine uses:
  //   identity mode stamps `_paintColor` on every feature, so we read it.
  //   capability mode never stamps anything — derive from AGCAP_CLS1's
  //   first char so the swatch matches the map's `match` paint expression
  //   instead of bleeding the generic fallback grey when CLI is in
  //   "Soil Productivity" mode.
  const swatchColor = p._paintColor || cliCapabilitySwatchColor(p.AGCAP_CLS1);
  const swatch = `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${escapeHtml(swatchColor)};border:1px solid rgba(0,0,0,0.2);margin-right:6px;vertical-align:middle"></span>`;
  const detail = [];
  if (p.MAPUNITNOM) detail.push(`Map unit ${escapeHtml(p.MAPUNITNOM)}`);
  const cap = p.AGRI_CAP1 || p.AGCAP_CLS1;
  if (cap) detail.push(`Capability ${escapeHtml(cap)}`);
  if (p.SURFTEXT1) detail.push(`Surface ${escapeHtml(p.SURFTEXT1)}`);
  const detailLine = detail.length
    ? `<div style="color:#666;font-size:11px;margin-top:2px">${detail.join(' &middot; ')}</div>`
    : '';
  // Each row already wraps in its own block (with a per-slot land-features
  // sub-line); join with empty string so they stack vertically instead of
  // running together on one line.
  return `<strong>Soil under cursor</strong> ${swatch}${rows.join('')}${detailLine}`;
}

/**
 * How the Assessment Parcels popup gets more than the three properties
 * its vector tiles carry.
 *
 * The tiles hold OBJECTID, Muni_Name_With_Typ and Roll_No_Txt and nothing
 * else — see TILE_POLYGON_PROPS in scripts/build-parcel-tiles.js for why
 * (baking the rest made the archive 1.07 GB, and the baked MAO report URL
 * goes stale on every Spring/Fall rollover regardless). Everything else
 * the popup shows — address, dwelling units, land size, legal description,
 * soil composition, the live report link — is resolved by OBJECTID when a
 * parcel is actually clicked.
 *
 * main.js installs the resolver, because it owns the data access this
 * needs (the per-muni fabric fetch, the legal index, the soil stamp).
 * Shape:
 *   peek(props)    -> enriched props, or null when not resolved yet.
 *                     Synchronous: the hover popup uses this and never
 *                     waits, so hovering stays instant.
 *   resolve(props) -> Promise<enriched props | null>. The click popup
 *                     awaits this and re-renders when it lands.
 */
let muniParcelResolver = null;
export function setMuniParcelResolver(resolver) {
  muniParcelResolver = resolver || null;
}

/** Best properties available right now, without waiting. */
// Tax status as MAO spells it -> how the popup says it. Grant-in-lieu stays
// its own label (government-owned, pays a grant instead of tax): Jason,
// 2026-12-03, because it says who owns the land.
const TAX_STATUS_LABEL = {
  'TAXABLE': 'Taxable',
  'EXEMPT': 'Exempt',
  'GRANT-IN-LIEU': 'Grant-in-lieu',
  'SCHOOL TAX EXEMPT': 'School tax exempt',
  'PRE-DESIGNATED ASSMT': 'Pre-designated',
};
function taxStatusLabel(s) {
  const k = String(s || '').trim().toUpperCase();
  return TAX_STATUS_LABEL[k] || (k ? k.charAt(0) + k.slice(1).toLowerCase() : '');
}

/**
 * Latest-year assessment lines for any parcel popup: Land / Bldg / Total,
 * then class and tax status. A roll with more than one status shows the
 * split ("Taxable $180,000 · Exempt $40,000") instead of one word, so a
 * partly exempt parcel doesn't read as wholly one or the other. Empty when
 * the parcel carries no stamped assessment.
 */
function assessmentLines(p) {
  if (!(p && p._asmtTotal != null && Number(p._asmtTotal) > 0)) return [];
  const out = [];
  const land = Number(p._asmtLand);
  const bldg = Number(p._asmtBuildings);
  const tot  = Number(p._asmtTotal);
  const pct  = Number(p._asmtPctBldg);
  const yr   = Number(p._asmtYear);
  const money = (n) => Number.isFinite(n) && n > 0 ? '$' + Math.round(n).toLocaleString('en-US') : '$0';
  const yrLabel = Number.isFinite(yr) ? ` (${yr})` : '';
  out.push(`<strong>Assessment${yrLabel}</strong>`);
  const pctLabel = Number.isFinite(pct) ? ` · ${(pct * 100).toFixed(1)}% bldg` : '';
  out.push(`Land ${escapeHtml(money(land))} &nbsp;·&nbsp; Bldg ${escapeHtml(money(bldg))} &nbsp;·&nbsp; Total ${escapeHtml(money(tot))}${escapeHtml(pctLabel)}`);
  const split = String(p._asmtStatusSplit || '').split(';').filter(Boolean).map((part) => {
    const i = part.lastIndexOf('=');
    return `${taxStatusLabel(part.slice(0, i))} ${money(Number(part.slice(i + 1)))}`;
  });
  const status = split.length > 1 ? split.join(' · ') : taxStatusLabel(p._asmtStatus);
  const bits = [p._asmtClass, status].filter(Boolean).map(escapeHtml);
  if (bits.length) out.push(`<em>${bits.join(' · ')}</em>`);
  return out;
}

function muniParcelPropsNow(p) {
  if (!muniParcelResolver?.peek) return p;
  try { return muniParcelResolver.peek(p) || p; } catch { return p; }
}

// Guards against a slow resolve landing after the user has clicked a
// different parcel and overwriting the newer popup with older content.
let muniPopupToken = 0;

/**
 * Build the popup body for a muni-parcels feature. Hover variant shows
 * just the lightweight info; click variant adds an assessment-report
 * link if Asmt_Rpt_Url is present. When the zoning or dev-plan overlay
 * is currently active, the matching info from those layers is appended
 * — same behaviour as the search-result hover, but for arbitrary muni
 * parcels.
 */
function muniParcelHtml(p, { withReportLink = false, overlay = null, soil = undefined, point = null } = {}) {
  const lines = [];
  if (p.Roll_No_Txt) {
    // Roll # is hyperlinked to the Manitoba Assessment Online report
    // (same treatment as parcelHtml on search-result parcels) — the
    // natural single-click destination for "open the assessment
    // report". Falls back to plain text when no report URL is
    // present on the feature.
    const display = escapeHtml(rollDisplayFor(p));
    const safeReport = safeExternalUrl(p.Asmt_Rpt_Url);
    const rollLine = safeReport
      ? `<a href="${escapeHtml(safeReport)}" target="_blank" rel="noreferrer" title="Open Manitoba Assessment report">${display}</a>`
      : display;
    lines.push(`<strong>Roll #</strong> ${rollLine}`);
  }
  if (p.Property_Address) lines.push(escapeHtml(p.Property_Address));
  if (p.Muni_Name_With_Typ) lines.push(`<em>${escapeHtml(p.Muni_Name_With_Typ)}</em>`);
  // Legal description from the MAO scrape index. Stamped onto every
  // muni-parcels feature by main.js's enrichFcWithLegals() right after
  // the muni-parcels fetch lands, so the popup renders it without any
  // per-popup async lookup. Falls back to the longer legal_detail when
  // the short legal_description is empty.
  const legal = p._legalDescription || p._legalDetail;
  if (legal) lines.push(`<strong>Legal</strong> ${escapeHtml(legal)}`);
  if (p._certificatesOfTitle) {
    lines.push(`<strong>Title</strong> ${escapeHtml(p._certificatesOfTitle)}`);
  }
  if (p.Dwelling_Units != null && p.Dwelling_Units !== '') {
    lines.push(`<strong>DU</strong> ${escapeHtml(p.Dwelling_Units)}`);
  }
  // Top-2 land cover (dominant + runner-up, each with its share) right
  // after DU, once the Land Cover overlay has stamped this fabric parcel.
  // The full per-bucket breakdown lives on the search-result popup.
  const lcLine = landCoverTopTwoLine(p);
  if (lcLine) lines.push(lcLine);
  // One-line crop history once the Crop History overlay has stamped this
  // fabric parcel; the full series lives on the search-result popup.
  const lfLine = landfactsTopLine(p);
  if (lfLine) lines.push(lfLine);
  // When the building landed on the roll, once New Multi-Family has stamped
  // this fabric parcel — the year is the whole point of that layer, and the
  // map colour alone only says which two-year band it fell in.
  const mfnbLine = mfnbTopLine(p._mfnb);
  if (mfnbLine) lines.push(`<strong>New multi-family</strong> ${escapeHtml(mfnbLine)}`);
  // MASC rating, stamped onto the fabric by the same pass.
  const mascLine = mascRatingParcelHtml(p);
  if (mascLine) lines.push(`<strong>MASC rating</strong>${mascLine}`);
  // GPS Coordinates link sits right after DU so it's a single click
  // away. Rendered on the click popup and, since the hover popup became
  // reachable (lib/reachableHover.js, 2026-11-05), on the hover too;
  // both wire it (wireCoordsCopy / wireRollCopy).
  if (withReportLink) {
    lines.push(copyActionsLine(p));
  }
  // Land size — _acres is computed and stamped onto each feature in
  // arcgis.js when the muni-parcels FC is fetched. Show both ac and sf.
  const landSize = formatLandSize(p._acres);
  if (landSize) lines.push(`<strong>Land Size</strong> ${landSize}`);
  const muniRollSize = formatRollSizeField(p.Frontage_or_Area);
  if (muniRollSize) lines.push(`<strong>Roll States</strong> ${escapeHtml(muniRollSize)}`);
  const asmt = assessmentLines(p);
  if (asmt.length) {
    lines.push(...asmt);
  } else if (p.Total_Value) {
    // Not stamped yet (fabric not resolved) or no assessment record: Roll
    // Entry's own total, as before.
    const cleaned = String(p.Total_Value).replace(/[^0-9.]/g, '');
    const n = Number(cleaned);
    if (Number.isFinite(n) && n > 0) {
      lines.push(`<strong>Total Value</strong> $${Math.round(n).toLocaleString('en-US')}`);
    }
  }
  // CLI overlay info for the polygon under the cursor — capability code
  // when CLI is in "Soil Productivity" mode, soil-association name when
  // it's in "Soil Type" mode. Sits right after Total Value so the user
  // sees the agriculture context inline with the parcel's headline
  // numbers. Skipped when the CLI overlay is off.
  // MASC rating under the cursor comes FIRST — the coarser, citable
  // crop-insurance rating ahead of the finer soil-survey line — while the
  // MASC Rating overlay is on.
  // Skipped when the fabric parcel already carries a stamped rating line
  // above (mascRatingParcelHtml) — one MASC line, not two.
  const mascUnderCursor = mascLine ? null : mascOverlayLine(overlay?.masc);
  if (mascUnderCursor) lines.push(mascUnderCursor);
  const cliLine = cliOverlayLine(overlay?.cli, overlay?.cliMode);
  if (cliLine) lines.push(cliLine);
  if (overlay?.zoning) {
    const z = overlay.zoning;
    const code = z.ZONE || z.ZONE_NAME;
    const name = z.ZONE_NAME && z.ZONE_NAME !== z.ZONE ? z.ZONE_NAME : null;
    const bits = [];
    if (code) bits.push(`<strong>${escapeHtml(code)}</strong>`);
    if (name) bits.push(escapeHtml(name));
    const zb = zoningBylawText(z);
    if (zb.bylaw)     bits.push(escapeHtml(zb.bylaw));
    if (zb.amendment) bits.push(amendmentHtml(zb.amendment));
    if (bits.length) lines.push(`<strong style="color:#1a3a4a">Zoning</strong>: ${bits.join(' &middot; ')}`);
  }
  if (overlay?.devplan) {
    const d = overlay.devplan;
    const bits = [];
    if (d.DES_NAME)     bits.push(`<strong>${escapeHtml(d.DES_NAME)}</strong>`);
    if (d.DES_CATEGORY) bits.push(escapeHtml(d.DES_CATEGORY));
    const db = devPlanBylawText(d);
    if (db.bylaw)     bits.push(escapeHtml(db.bylaw));
    if (db.amendment) bits.push(amendmentHtml(db.amendment));
    if (bits.length) lines.push(`<strong style="color:#1a3a4a">Dev Plan</strong>: ${bits.join(' &middot; ')}`);
  }
  const mlsLine = mlsAreaLineHtml(point);
  if (mlsLine) lines.push(mlsLine);
  // (Assessment Report + GPS Coordinates links now live inline in the
  // `lines` array above — the Roll # is hyperlinked to the assessment
  // report, and the GPS Coordinates link sits right after DU. No
  // bottom actions row needed.)
  //
  // Same 2-column treatment parcelHtml uses — soil composition on the
  // right, parcel info on the left. Falls back to single-column when
  // composition isn't loaded for this parcel, and gated on the same
  // Agricultural panel: the same parcel showing soil from the muni-parcels
  // layer but not from a search result would read as a bug.
  //
  // The CLICK popup goes further while the CLI / Soil Type overlay is on:
  // `soil` carries a composition computed on demand for this one parcel
  // (see resolveSoilComposition in main.js) — the top 3 soils by share of
  // the parcel, each with its CLI chip, acres and percent, in the compact
  // form. 'pending' shows a placeholder so the block appears at once and
  // fills in; null says the survey has nothing here.
  // `soil` is undefined (not wanted), 'pending', or { composition, cliRollup }.
  let soilTable = null;
  let soilTitle = 'Soil composition';
  if (soil !== undefined) {
    soilTitle = 'Soil composition (top 3)';
    soilTable = soil === 'pending'
      ? '<div style="color:#888;font-size:12px;margin-top:4px"><em>Computing…</em></div>'
      : ((soilCompositionCompactHtml(soil?.composition)
        || '<div style="color:#888;font-size:12px;margin-top:4px"><em>No soil-survey data on this parcel.</em></div>')
        + (cliRollupHtml(soil?.cliRollup) || ''));
  } else if (overlayGroupExpanded('agricultural')) {
    soilTable = soilSurveyParcelHtml(p._soilComposition);
    if (soilTable) soilTable += cliRollupHtml(p._cliRollup) || '';
  }
  if (soilTable) {
    return `<div class="parcel-popup parcel-popup-2col">
  <div class="parcel-popup-cols">
    <div class="parcel-popup-main">${lines.join('<br>')}</div>
    <div class="parcel-popup-soil"><strong>${soilTitle}</strong>${soilTable}</div>
  </div>
</div>`;
  }
  return `<div class="parcel-popup">${lines.join('<br>')}</div>`;
}

function emptyFc() { return { type: 'FeatureCollection', features: [] }; }

// Zoom applied per click of the fine-zoom + / - buttons. A MapLibre zoom
// level doubles or halves the map scale, so the stock NavigationControl's
// hardcoded ±1 step is a big jump; 0.5 (~41% scale change) gives finer
// framing while still moving meaningfully in a click or two.
const FINE_ZOOM_STEP = 0.5;

/**
 * Zoom + / - buttons with a configurable step, replacing MapLibre's
 * NavigationControl (whose zoom step is fixed at ±1 and not exposed as
 * an option). Reuses the stock control's class names so it inherits the
 * native +/- icon styling and sits identically in the control stack;
 * only the per-click increment differs.
 *
 * Buttons disable at the map's min / max zoom, mirroring NavigationControl,
 * so a click at the limit isn't a silent no-op.
 */
class FineZoomControl {
  constructor({ step = FINE_ZOOM_STEP } = {}) {
    this._step = step;
    this._onZoom = () => this._updateDisabled();
  }

  onAdd(map) {
    this._map = map;
    this._container = document.createElement('div');
    this._container.className = 'maplibregl-ctrl maplibregl-ctrl-group';

    this._zoomIn = this._button('maplibregl-ctrl-zoom-in', 'Zoom in', () => this._zoomBy(this._step));
    this._zoomOut = this._button('maplibregl-ctrl-zoom-out', 'Zoom out', () => this._zoomBy(-this._step));
    this._container.appendChild(this._zoomIn);
    this._container.appendChild(this._zoomOut);

    map.on('zoom', this._onZoom);
    this._updateDisabled();
    return this._container;
  }

  onRemove() {
    this._map?.off('zoom', this._onZoom);
    this._container?.remove();
    this._map = undefined;
  }

  _button(cls, label, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    // Stock control class name (maplibregl-ctrl-zoom-in / -zoom-out) so
    // the glyph and hover styling come from MapLibre's own stylesheet.
    btn.className = cls;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    // The stock control renders its glyph via this inner span's
    // background-image; reusing the class gives us the same + / - icon.
    const icon = document.createElement('span');
    icon.className = 'maplibregl-ctrl-icon';
    icon.setAttribute('aria-hidden', 'true');
    btn.appendChild(icon);
    btn.addEventListener('click', onClick);
    return btn;
  }

  _zoomBy(delta) {
    if (!this._map) return;
    // easeTo clamps to the map's min/max zoom on its own; the short
    // duration keeps the step feeling like a button press, not a fly-to.
    this._map.easeTo({ zoom: this._map.getZoom() + delta, duration: 200 });
  }

  _updateDisabled() {
    if (!this._map) return;
    const z = this._map.getZoom();
    // A tiny epsilon so floating-point drift at the exact limit doesn't
    // leave a button enabled that can't actually move.
    this._zoomIn.disabled = z >= this._map.getMaxZoom() - 1e-6;
    this._zoomOut.disabled = z <= this._map.getMinZoom() + 1e-6;
  }
}

/**
 * Basemap menu ported from the Winnipeg parcel app. The trigger shows the
 * current view; hover, focus, or tap opens all available basemaps. The MLI row
 * appears once VITE_MLI_ORTHO_PMTILES_URL is configured. While MLI is active,
 * the trigger adds the acquisition year at the map centre from the committed
 * MLI coverage polygons.
 */
class BasemapMenuControl {
  onAdd(map) {
    this._map = map;
    this._container = document.createElement('div');
    this._container.className = 'maplibregl-ctrl maplibregl-ctrl-group basemap-toggle basemap-menu';
    this._views = [
      { key: 'streets', label: 'Streets' },
      { key: 'satellite', label: 'Satellite' },
      { key: 'wayback', label: 'Historical (Esri Wayback)' },
      ...(MLI_ORTHO_PMTILES_URL
        ? [{ key: 'mli', label: `MLI Aerial ${MLI_ORTHO_YEAR_RANGE}` }]
        : []),
      { key: 'transportation', label: 'NRCan Transportation' },
      { key: 'elevation', label: 'NRCan Elevation' },
    ];
    // Default Wayback release = newest listed year. Swapped by the year
    // dropdown built below.
    this._waybackRelease = WAYBACK_VERSIONS[0].release;

    this._btn = document.createElement('button');
    this._btn.type = 'button';
    this._btn.className = 'basemap-menu-trigger';
    this._btn.setAttribute('aria-haspopup', 'true');
    this._btn.setAttribute('aria-expanded', 'false');
    this._labelEl = document.createElement('span');
    this._labelEl.className = 'basemap-menu-label';
    this._btn.appendChild(this._labelEl);
    this._btn.addEventListener('click', (event) => { event.stopPropagation(); this._toggle(); });
    this._container.appendChild(this._btn);

    this._list = document.createElement('div');
    this._list.className = 'basemap-menu-list';
    this._list.setAttribute('role', 'menu');
    for (const view of this._views) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'basemap-menu-item';
      item.setAttribute('role', 'menuitem');
      item.textContent = view.label;
      item.dataset.key = view.key;
      item.addEventListener('click', (event) => {
        event.stopPropagation();
        this._set(view.key);
        this._close();
      });
      this._list.appendChild(item);
    }
    this._container.appendChild(this._list);

    // Wayback year picker — shown only while the Historical (Wayback)
    // basemap is active. Picking a year swaps the imagery tiles in place;
    // the line under it says when the photo at the map centre was taken,
    // which is often a year or more before the release.
    this._waybackWrap = document.createElement('div');
    this._waybackWrap.className = 'basemap-wayback';
    this._waybackWrap.hidden = true;
    const wbLabel = document.createElement('span');
    wbLabel.className = 'basemap-wayback-label';
    wbLabel.textContent = 'Imagery year';
    this._waybackSelect = document.createElement('select');
    this._waybackSelect.className = 'basemap-wayback-select';
    this._waybackSelect.setAttribute('aria-label', 'Wayback imagery year');
    for (const v of WAYBACK_VERSIONS) {
      const opt = document.createElement('option');
      opt.value = String(v.release);
      opt.textContent = v.date.slice(0, 4);
      this._waybackSelect.appendChild(opt);
    }
    this._waybackSelect.value = String(this._waybackRelease);
    this._waybackSelect.addEventListener('click', (event) => event.stopPropagation());
    this._waybackSelect.addEventListener('change', (event) => {
      event.stopPropagation();
      this._waybackRelease = Number(this._waybackSelect.value);
      setWaybackRelease(this._map, this._waybackRelease);
      this._render();
    });
    this._waybackWrap.appendChild(wbLabel);
    this._waybackWrap.appendChild(this._waybackSelect);
    this._waybackPhoto = document.createElement('span');
    this._waybackPhoto.className = 'basemap-wayback-photo';
    this._waybackPhoto.setAttribute('aria-live', 'polite');
    this._waybackWrap.appendChild(this._waybackPhoto);
    // Lives inside the menu popup (which opens on hover) so it can't be
    // covered by the menu. The active year is always visible on the
    // trigger label; changing it happens here.
    this._list.appendChild(this._waybackWrap);

    this._container.addEventListener('mouseenter', () => this._open());
    this._container.addEventListener('mouseleave', () => this._scheduleClose());
    this._container.addEventListener('focusout', (event) => {
      if (!this._container.contains(event.relatedTarget)) this._close();
    });
    this._container.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { this._close(); this._btn.focus(); }
    });
    this._onDocClick = (event) => { if (!this._container.contains(event.target)) this._close(); };
    document.addEventListener('click', this._onDocClick);

    this._yearFeatures = [];
    fetch('/mli-imagery-years.geojson')
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { this._yearFeatures = data?.features || []; this._render(); })
      .catch(() => {});
    this._onMoveEnd = () => this._render();
    map.on('moveend', this._onMoveEnd);
    this._render();
    return this._container;
  }
  _open() { clearTimeout(this._closeTimer); this._container.classList.add('open'); this._btn.setAttribute('aria-expanded', 'true'); }
  _close() { clearTimeout(this._closeTimer); this._container.classList.remove('open'); this._btn.setAttribute('aria-expanded', 'false'); }
  _scheduleClose() { clearTimeout(this._closeTimer); this._closeTimer = setTimeout(() => this._close(), 140); }
  _toggle() { this._container.classList.contains('open') ? this._close() : this._open(); }
  _currentKey() {
    const m = this._map;
    if (m.getLayer('wayback-imagery') && m.getLayoutProperty('wayback-imagery', 'visibility') === 'visible') return 'wayback';
    if (m.getLayer('ortho-mb') && m.getLayoutProperty('ortho-mb', 'visibility') === 'visible') return 'mli';
    if (m.getLayer('nrcan-transportation-geometry') && m.getLayoutProperty('nrcan-transportation-geometry', 'visibility') === 'visible') return 'transportation';
    if (m.getLayer('nrcan-elevation') && m.getLayoutProperty('nrcan-elevation', 'visibility') === 'visible') return 'elevation';
    if (m.getLayer('esri-imagery') && m.getLayoutProperty('esri-imagery', 'visibility') === 'visible') return 'satellite';
    return 'streets';
  }
  _set(state) {
    const m = this._map;
    // Wayback and the elevation/MLI aerials all want Esri's place-name +
    // road overlays on top; only Streets (Protomaps carries its own) and
    // the NRCan Transportation map opt out.
    const esriLabels = state !== 'streets' && state !== 'transportation';
    for (const id of STREETS_LAYER_IDS) m.setLayoutProperty(id, 'visibility', state === 'streets' ? 'visible' : 'none');
    m.setLayoutProperty('esri-imagery', 'visibility', (state === 'satellite' || state === 'mli') ? 'visible' : 'none');
    m.setLayoutProperty('wayback-imagery', 'visibility', state === 'wayback' ? 'visible' : 'none');
    m.setLayoutProperty('nrcan-transportation-geometry', 'visibility', state === 'transportation' ? 'visible' : 'none');
    m.setLayoutProperty('nrcan-transportation-labels', 'visibility', state === 'transportation' ? 'visible' : 'none');
    m.setLayoutProperty('nrcan-elevation', 'visibility', state === 'elevation' ? 'visible' : 'none');
    m.setLayoutProperty('esri-transportation', 'visibility', esriLabels ? 'visible' : 'none');
    m.setLayoutProperty('esri-reference', 'visibility', esriLabels ? 'visible' : 'none');
    if (m.getLayer('ortho-mb')) m.setLayoutProperty('ortho-mb', 'visibility', state === 'mli' ? 'visible' : 'none');
    // Apply the selected Wayback release when entering that mode so the
    // tiles match the dropdown (the source defaults to the newest date).
    if (state === 'wayback') setWaybackRelease(m, this._waybackRelease);
    // Assessment Parcels boundary lines re-calibrate to the new ground:
    // light + thin over the light rasters, dark + thick over imagery.
    applyMuniParcelsBasemapStyle(m);
    this._render();
  }
  _yearAtCenter() {
    if (!this._yearFeatures.length) return null;
    const center = this._map.getCenter();
    const point = { type: 'Point', coordinates: [center.lng, center.lat] };
    const feature = this._yearFeatures.find((candidate) => booleanPointInPolygon(point, candidate));
    return feature?.properties?.year || null;
  }
  _waybackVersion() {
    return WAYBACK_VERSIONS.find((x) => x.release === this._waybackRelease) || WAYBACK_VERSIONS[0];
  }
  /** Look up when the photo at the map centre was taken, then re-render.
   *  Keyed by the query URL: a render for the same view does not ask again,
   *  and an answer for a view the user has left is dropped. */
  _loadWaybackPhotoDate() {
    const { lng, lat } = this._map.getCenter();
    const url = waybackPhotoDateUrl(this._waybackVersion().meta, lng, lat, this._map.getZoom());
    if (url === this._waybackPhotoUrl) return;
    this._waybackPhotoUrl = url;
    this._waybackPhotoAbort?.abort();
    this._waybackPhotoDate = null;
    if (!url) { this._waybackPhotoState = 'zoom'; return; }
    this._waybackPhotoState = 'loading';
    const abort = new AbortController();
    this._waybackPhotoAbort = abort;
    fetch(url, { signal: abort.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((json) => {
        // ArcGIS reports failures as HTTP 200 with an error body.
        if (json.error) throw new Error(json.error.message);
        if (abort.signal.aborted) return;
        this._waybackPhotoDate = parseWaybackPhotoDate(json);
        this._waybackPhotoState = this._waybackPhotoDate ? 'ok' : 'none';
        this._render();
      })
      .catch(() => {
        if (abort.signal.aborted) return;
        this._waybackPhotoState = 'error';
        this._render();
        // Forget the view so the next map move or menu change retries.
        this._waybackPhotoUrl = undefined;
      });
  }
  _render() {
    if (!this._map || !this._labelEl) return;
    const key = this._currentKey();
    const view = this._views.find((candidate) => candidate.key === key) || this._views[0];
    const localYear = key === 'mli' ? this._yearAtCenter() : null;
    let label = localYear ? `MLI Aerial - ${localYear}` : view.label;
    let waybackTitle = '';
    if (key === 'wayback') {
      this._loadWaybackPhotoDate();
      const { date } = this._waybackVersion();
      const photo = this._waybackPhotoDate;
      label = `Wayback ${date.slice(0, 4)}${photo ? ` · photo ${photo}` : ''}`;
      const photoText = {
        ok: `Photo at map centre taken ${photo}`,
        loading: 'Checking the photo date…',
        zoom: 'Zoom in to see the photo date',
        none: 'No photo date here at this zoom',
        error: 'Photo date unavailable right now',
      }[this._waybackPhotoState];
      this._waybackPhoto.textContent = photoText;
      waybackTitle = `Basemap: Esri Wayback historical imagery, released ${date}. ${photoText}.`;
    }
    this._labelEl.textContent = label;
    this._btn.classList.toggle('active', key !== 'streets');
    this._btn.title = localYear
      ? `Basemap: MLI Aerial. Imagery at map centre was acquired in ${localYear}.`
      : key === 'wayback'
        ? waybackTitle
        : `Basemap: ${view.label}`;
    this._btn.setAttribute('aria-label', `${this._btn.title} Open to choose another basemap.`);
    // Reveal the Wayback date picker only while that basemap is active.
    if (this._waybackWrap) this._waybackWrap.hidden = key !== 'wayback';
    for (const item of this._list.querySelectorAll('.basemap-menu-item')) {
      const active = item.dataset.key === key;
      item.classList.toggle('active', active);
      item.setAttribute('aria-current', active ? 'true' : 'false');
    }
  }
  onRemove() {
    clearTimeout(this._closeTimer);
    this._waybackPhotoAbort?.abort();
    if (this._onDocClick) document.removeEventListener('click', this._onDocClick);
    if (this._onMoveEnd) this._map?.off('moveend', this._onMoveEnd);
    this._container.parentNode?.removeChild(this._container);
    this._map = null;
  }
}

/** The outlines Measure snaps to: every layer that draws a parcel boundary.
 *  Zoning, section and municipal lines are left out, or the pointer would
 *  jump between a lot line and a district line running beside it. */
const SNAP_LINE_LAYERS = [
  'parcel-line', 'muni-parcels-line', 'kept-line', 'subject-line',
  'historical-parcels-line', 'prior-outlines-line', 'sale-prior-outlines-line',
];

/** Finds the parcel corner or line under the pointer (lib/parcelSnap.js) and
 *  marks it on the map before the click commits to it. Reads only what is
 *  drawn, so it can never snap to a line the user cannot see. */
class MeasureSnap {
  constructor(map) {
    this._map = map;
    this.enabled = true;
    this._shown = false;
    const el = document.createElement('div');
    el.className = 'measure-snap-marker';
    this._el = el;
    this._marker = new maplibregl.Marker({ element: el });
  }
  at(point) {
    if (!this.enabled) return null;
    const map = this._map;
    const layers = SNAP_LINE_LAYERS.filter((id) => map.getLayer(id));
    if (!layers.length) return null;
    const r = SNAP_VERTEX_PX;
    const hits = map.queryRenderedFeatures(
      [[point.x - r, point.y - r], [point.x + r, point.y + r]], { layers },
    );
    return snapToFeatures(point, hits.map((f) => {
      const t = f._vectorTileFeature;
      return { geometry: f.geometry, tile: t && { z: t._z, x: t._x, y: t._y } };
    }), { project: (c) => map.project(c), unproject: (p) => map.unproject(p) });
  }
  show(hit) {
    if (!hit) {
      if (this._shown) this._marker.remove();
      this._shown = false;
      return;
    }
    this._el.classList.toggle('is-corner', hit.kind === 'corner');
    this._marker.setLngLat([hit.lng, hit.lat]);
    if (!this._shown) this._marker.addTo(this._map);
    this._shown = true;
  }
}

/**
 * Distance / area measurement control. Sits in the top-right gutter and
 * opens a small panel with two mode buttons and a live readout. Drawing
 * itself is delegated to mapbox-gl-draw (compatible with MapLibre after
 * the class-name patch at the top of this file); we just listen for its
 * events and recompute length or area (lib/measuredShape.js).
 *
 * UX:
 *   - Click "Measure" → panel opens.
 *   - Click "Distance" → cursor becomes crosshair, each map click adds a
 *     vertex, double-click finishes the line.
 *   - Click "Area" → same flow but draws a closed polygon; clicking the
 *     first point also closes it.
 *   - Points snap to the parcel corners and lines on screen (MeasureSnap),
 *     with a marker on the spot before the click. "Snap to parcel lines"
 *     turns it off.
 *   - Switching modes or clicking "Clear" wipes the current shape.
 *   - Hover tooltips stand down for as long as the panel is open (see
 *     isMeasuring) — they otherwise track the cursor straight over the
 *     point being clicked, and their pointer cursor fights the crosshair.
 *   - Closing the panel deletes the in-progress shape and returns the map
 *     to its normal click handlers.
 *
 * Readout shows both metric and imperial: m / km / ft / mi for distance,
 * m² / hectares / sf / acres for area.
 */
class MeasureControl {
  constructor(draw, snap) {
    this._draw = draw;
    this._snap = snap;
    this._mode = null;
  }
  onAdd(map) {
    this._map = map;
    this._container = document.createElement('div');
    this._container.className = 'maplibregl-ctrl maplibregl-ctrl-group measure-control';

    this._btn = document.createElement('button');
    this._btn.type = 'button';
    this._btn.title = 'Measure distance or area';
    this._btn.setAttribute('aria-label', 'Measure distance or area');
    this._btn.textContent = 'Measure';
    this._btn.addEventListener('click', () => this._togglePanel());
    this._container.appendChild(this._btn);

    this._panel = document.createElement('div');
    this._panel.className = 'measure-panel';
    this._panel.style.display = 'none';
    this._panel.innerHTML = `
      <div class="measure-modes">
        <button type="button" data-mode="distance">Distance</button>
        <button type="button" data-mode="area">Area</button>
      </div>
      <div class="measure-readout" aria-live="polite">Pick a mode to start.</div>
      <div class="measure-actions">
      <label class="measure-snap" title="Pulls each point onto the nearest parcel corner or line shown on the map. Turn on Assessment Parcels to snap to every lot in the municipality.">
        <input type="checkbox" checked> Snap to parcel lines
      </label>
        <button type="button" class="measure-clear">Clear</button>
        <button type="button" class="measure-done">Done</button>
      </div>
    `;
    this._container.appendChild(this._panel);

    this._panel.querySelectorAll('.measure-modes button').forEach((btn) => {
      btn.addEventListener('click', () => this._setMode(btn.dataset.mode));
    });
    this._panel.querySelector('.measure-clear').addEventListener('click', () => {
      // Re-running _setMode with the same mode is the cleanest reset:
      // it deletes everything, re-enters the draw mode, and refreshes
      // the readout instructions. Without the changeMode call, the
      // user would still be in simple_select after the previous
      // measurement finished and clicking the map wouldn't do anything.
      if (this._mode) {
        this._setMode(this._mode);
      } else {
        this._draw.deleteAll();
        this._setReadout('Pick a mode to start.');
      }
    });
    this._panel.querySelector('.measure-snap input').addEventListener('change', (e) => {
      this._snap.enabled = e.target.checked;
      this._snap.show(null);
    });
    this._panel.querySelector('.measure-done').addEventListener('click', () => this._close());

    const onChange = () => this._update();
    map.on('draw.create', onChange);
    map.on('draw.update', onChange);
    map.on('draw.render', onChange);
    map.on('draw.delete', onChange);

    return this._container;
  }
  _togglePanel() {
    const open = this._panel.style.display === 'none';
    if (open) {
      this._panel.style.display = 'block';
      this._btn.classList.add('active');
      // While the measurement panel is open the bottom-right map
      // legends (Zoning, MASC, CLI, Soil Survey, AADT) would visually
      // collide with the Distance/Area readout that drops down from
      // the Measure button. Adding `body.measuring` lets a CSS rule
      // hide every `.map-legend` until the user closes the panel.
      //
      // The same flag is what every hover and click handler reads
      // through isMeasuring() to stand down while the measurement owns
      // the pointer — keep this call and the one in _close() paired, or
      // the map stays inert after the panel closes.
      setMeasuring(true);
    } else {
      this._close();
    }
  }
  _close() {
    this._draw.deleteAll();
    try { this._draw.changeMode('simple_select'); } catch { /* mode may already be simple_select */ }
    this._panel.style.display = 'none';
    this._btn.classList.remove('active');
    setMeasuring(false);
    this._setMode(null, { skipModeChange: true });
    this._setReadout('Pick a mode to start.');
  }
  _setMode(mode, { skipModeChange = false } = {}) {
    this._mode = mode;
    this._panel.querySelectorAll('.measure-modes button').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    if (skipModeChange) return;
    this._draw.deleteAll();
    if (mode === 'distance') {
      this._draw.changeMode('draw_line_string');
      this._setReadout('Click to add points. Double-click to finish.');
    } else if (mode === 'area') {
      this._draw.changeMode('draw_polygon');
      this._setReadout('Click to add points. Double-click, or click the first point, to close.');
    }
  }
  _setReadout(html) {
    this._panel.querySelector('.measure-readout').innerHTML = html;
  }
  _update() {
    if (!this._mode) return;
    const data = this._draw.getAll();
    const f = data.features[0];
    if (!f) return;
    const g = f.geometry;
    if (this._mode === 'distance' && (g.type === 'LineString' || g.type === 'MultiLineString')) {
      // Need at least 2 coordinates for a meaningful length.
      const coords = g.type === 'LineString' ? g.coordinates : (g.coordinates[0] || []);
      if (!coords || coords.length < 2) return;
      const m  = pathMetres(coords);
      const km = m / 1000;
      const mi = km / 1.609344;
      const ft = m * 3.28084;
      this._setReadout(
        `<strong>Distance</strong><br>` +
        `${fmtNum(m, m < 10 ? 2 : 1)} m &nbsp;(${fmtNum(km, 3)} km)<br>` +
        `${fmtNum(ft, 0)} ft &nbsp;(${fmtNum(mi, 3)} mi)`
      );
    } else if (this._mode === 'area' && (g.type === 'Polygon' || g.type === 'MultiPolygon')) {
      // Polygon ring needs ≥3 vertices (4 with closure) to have non-zero area.
      const ring = g.type === 'Polygon' ? g.coordinates[0] : (g.coordinates[0]?.[0] || []);
      if (!ring || ring.length < 4) return;
      const sqm   = ellipsoidArea(turfArea(f), ring);
      const ha    = sqm / 10000;
      const acres = sqm / 4046.8564224;
      const sqft  = sqm / 0.09290304;
      const perimM = pathMetres(ring);
      this._setReadout(
        `<strong>Area</strong><br>` +
        `${fmtNum(sqm, 0)} m² &nbsp;(${fmtNum(ha, 4)} ha)<br>` +
        `${fmtNum(sqft, 0)} sf &nbsp;(${fmtNum(acres, 3)} acres)<br>` +
        `Perimeter: ${fmtNum(perimM * 3.28084, 0)} ft &nbsp;(${fmtNum(perimM, 1)} m)`
      );
    }
  }
  onRemove() {
    this._container.parentNode?.removeChild(this._container);
    this._map = null;
  }
}

function fmtNum(n, decimals) {
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}


/** Read the sale-group sibling OBJECTID array off a parcel feature's
 *  properties. queryRenderedFeatures returns properties as a plain
 *  object with non-primitive values JSON-stringified, so an array
 *  written by main.js arrives as a string here and needs parsing. */
function readSaleGroupOids(props) {
  return readJsonArrayProp(props?._saleGroupRollIds);
}

/** Read the displayable roll-number array off a parcel feature's
 *  properties. Same encoding caveat as readSaleGroupOids — properties
 *  ferried through the geojson tile pipeline get JSON-stringified. */
function readSaleGroupRolls(props) {
  return readJsonArrayProp(props?._saleGroupRolls);
}

function readJsonArrayProp(raw) {
  if (raw == null) return null;
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch { return null; }
  }
  return null;
}

/** Display form of a parcel feature's roll number. Prefers the
 *  _rollDisplay stamp set by arcgis.js (already strips a trailing
 *  .000); falls back to a runtime strip when the stamp isn't there
 *  (search-result features that weren't routed through the muni-
 *  parcels enrichment). Mirrors the displayRoll() helper in main.js. */
function rollDisplayFor(p) {
  if (p?._rollDisplay) return p._rollDisplay;
  return rollDisplay(p?.Roll_No_Txt) ?? '';
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ---- Route planner: setters + click-to-pick start helper -------

/**
 * Stamp the start-point marker (single green dot + "Start" label).
 * Pass null to clear.
 */
export function setRouteStart(map, lngLat) {
  const src = map.getSource('route-start');
  if (!src) return;
  if (!lngLat || !Number.isFinite(lngLat.lng) || !Number.isFinite(lngLat.lat)) {
    src.setData({ type: 'FeatureCollection', features: [] });
    return;
  }
  src.setData({
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: { kind: 'start' },
      geometry: { type: 'Point', coordinates: [lngLat.lng, lngLat.lat] },
    }],
  });
}

/**
 * Stamp the ordered route stops + the driving polyline.
 *
 * @param {Array<{lng:number, lat:number, label?:string}>} stops — in
 *   visit order, EXCLUDING the start (the start is rendered by
 *   setRouteStart). Each gets a numbered pin (rank = i+1).
 * @param {{type:'LineString', coordinates:[lng,lat][]}|null} geometry
 *   The driving polyline. Pass null to clear the line without
 *   clearing the stops.
 */
export function setRouteData(map, stops, geometry) {
  const stopsSrc = map.getSource('route-stops');
  const lineSrc  = map.getSource('route-line');
  if (stopsSrc) {
    const features = (stops || []).map((p, i) => ({
      type: 'Feature',
      properties: { rank: i + 1, label: p.label || String(i + 1) },
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
    }));
    stopsSrc.setData({ type: 'FeatureCollection', features });
  }
  if (lineSrc) {
    if (geometry?.coordinates?.length > 1) {
      lineSrc.setData({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: {}, geometry }],
      });
    } else {
      lineSrc.setData({ type: 'FeatureCollection', features: [] });
    }
  }
}

/** Hide the route + stops + start without clearing the data. */
export function setRouteVisible(map, visible) {
  const v = visible ? 'visible' : 'none';
  for (const id of [
    'route-start-pt', 'route-start-label',
    'route-line-stroke',
    'route-stop-pt', 'route-stop-rank',
  ]) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v);
  }
}

// Internal state for the start-pick mode. The handler is one-shot —
// the next click resolves the promise and the picker auto-disables.
const _startPickState = new WeakMap();

/**
 * Enter start-picker mode: the next click on the map captures its
 * lng/lat as the route start, then resolves. The map cursor turns
 * to a crosshair while in the mode, and a Esc keypress cancels.
 *
 * @returns {Promise<{lng:number, lat:number}|null>} the picked point,
 *   or null if cancelled.
 */
export function pickStartFromMap(map) {
  // If a previous picker is still pending, cancel it first so the
  // promises don't pile up.
  const prior = _startPickState.get(map);
  if (prior?.cancel) prior.cancel();

  return new Promise((resolve) => {
    const canvas = map.getCanvas();
    const prevCursor = canvas.style.cursor;
    canvas.style.cursor = 'crosshair';

    const onClick = (e) => {
      cleanup();
      resolve({ lng: e.lngLat.lng, lat: e.lngLat.lat });
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        cleanup();
        resolve(null);
      }
    };
    const cleanup = () => {
      canvas.style.cursor = prevCursor;
      map.off('click', onClick);
      window.removeEventListener('keydown', onKey);
      _startPickState.delete(map);
    };

    _startPickState.set(map, { cancel: () => { cleanup(); resolve(null); } });
    map.on('click', onClick);
    window.addEventListener('keydown', onKey);
  });
}

// ---- Single-result locator pin -------------------------------------
// The Winnipeg app's setResultPin, carried over with Manitoba's layer ids.

/** The result layers the pin stands in for, and the opacity properties
 *  each carries. parcel-pin is the withheld-boundary circle — the locator
 *  pin replaces that too, rather than stacking on it. */
const PIN_HIDDEN_PAINT = [
  ['parcel-fill', 'fill-opacity'],
  ['parcel-line-underlay', 'line-opacity'],
  ['parcel-line', 'line-opacity'],
  ['parcel-pin', 'circle-opacity'],
  ['parcel-pin', 'circle-stroke-opacity'],
];

/**
 * A Google-Maps-style map pin (red teardrop, dark red dot), drawn on a
 * canvas at 2x: 32 x 44 CSS px, the tip at bottom centre. Drawn in code so
 * it is ready synchronously inside the style load and needs no asset.
 */
function resultPinImage() {
  const W = 32, H = 44, R = 2;
  const c = document.createElement('canvas');
  c.width = W * R;
  c.height = H * R;
  const g = c.getContext('2d');
  g.scale(R, R);
  const body = new Path2D('M16 1.5C8 1.5 1.5 7.9 1.5 15.8c0 10.6 12.6 24.4 14.5 26.5 1.9-2.1 14.5-15.9 14.5-26.5C30.5 7.9 24 1.5 16 1.5z');
  g.fillStyle = '#ea4335';
  g.fill(body);
  g.lineWidth = 1.5;
  g.strokeStyle = '#a52714';
  g.stroke(body);
  g.beginPath();
  g.arc(16, 15.5, 5.5, 0, 2 * Math.PI);
  g.fillStyle = '#7a0c0c';
  g.fill();
  const img = g.getImageData(0, 0, c.width, c.height);
  return { width: c.width, height: c.height, data: new Uint8Array(img.data.buffer) };
}

// ---- Community limits for the Addenda Pack neighbourhood map ------------

const COMMUNITY_MASK_LAYERS = ['community-mask', 'community-limits-halo', 'community-limits-dash'];

/**
 * Grey back everything OUTSIDE `feature` (the subject's municipality) and
 * redraw its limits as a dashed blue line on top of every other layer, or
 * pass null to take it all away. Used only while the Addenda Pack captures
 * its neighbourhood map: the municipal outline is drawn under the Manitoba
 * Highways layer, and limits often run along a highway (Brandon's follow
 * PTH 1, PR 459 and PR 457), so with highways on they vanished (Jason,
 * 2026-10-08). The dash lets the road show through its gaps; the grey says
 * which side is the community even where the line sits on a road.
 * Added on demand, just under the number callouts and the locator pin.
 */
export function setCommunityMask(map, feature) {
  for (const id of COMMUNITY_MASK_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of ['community-mask', 'community-limits']) if (map.getSource(id)) map.removeSource(id);
  const g = feature?.geometry;
  if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) return;
  // The world with the community's outer rings cut out as holes.
  const holes = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((poly) => poly[0]);
  const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  map.addSource('community-mask', {
    type: 'geojson',
    data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world, ...holes] } },
  });
  map.addSource('community-limits', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: g } });
  // Under the number callouts and the locator pin, so the subject's marker
  // stays the top layer; above the roads, parcels and everything else.
  const before = ['parcel-num-leader-casing', 'result-pin'].find((id) => map.getLayer(id));
  // Lightened from 0.22 (Jason, 2026-10-08).
  map.addLayer({
    id: 'community-mask', type: 'fill', source: 'community-mask',
    paint: { 'fill-color': '#5b6470', 'fill-opacity': 0.12 },
  }, before);
  map.addLayer({
    id: 'community-limits-halo', type: 'line', source: 'community-limits',
    paint: { 'line-color': '#ffffff', 'line-width': 3.5, 'line-opacity': 0.8 },
  }, before);
  // Thinned from 3 px (halo 5 px at 0.9) on Jason's ask, 2026-10-08. The
  // dash array counts in line widths, so it grows to keep the same 9 px dash
  // and 4.5 px gap.
  map.addLayer({
    id: 'community-limits-dash', type: 'line', source: 'community-limits',
    paint: { 'line-color': '#1d4ed8', 'line-width': 2, 'line-dasharray': [4.5, 2.25] },
  }, before);
}

/**
 * Show the locator pin at `point` ({lng, lat}) in place of the result
 * parcel's shape, or pass null to take it away and bring the shape back.
 * The shapes are faded to 0 rather than hidden, so a click on the parcel
 * still opens it; their own opacities are saved and put back as they were.
 */
/** Draw (or, with null/empty, clear) a red perimeter round the subject
 *  parcels — used by the Addenda Pack zoning map, where the Locator pin
 *  alone left a split-zoned lot's extent unclear. */
export function setSubjectPerimeter(map, feats) {
  const src = map.getSource('subject-perimeter');
  if (!src) return;
  const features = (feats || []).filter((f) => f?.geometry)
    .map((f) => ({ type: 'Feature', properties: {}, geometry: f.geometry }));
  src.setData(features.length ? { type: 'FeatureCollection', features } : emptyFc());
}

/** `points` is one {lng, lat}, an array of them (one pin per cluster of a
 *  multi-parcel result, lib/pinClusters.js), or null / [] for none. */
export function setResultPin(map, points) {
  const src = map.getSource('result-pin');
  if (!src) return;
  const list = (Array.isArray(points) ? points : points ? [points] : [])
    .filter((p) => Number.isFinite(p?.lng) && Number.isFinite(p?.lat));
  const on = list.length > 0;
  src.setData(on ? {
    type: 'FeatureCollection',
    features: list.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } })),
  } : emptyFc());
  if (on === !!map._resultPinOn) return;
  if (on) {
    map._resultPinSaved = PIN_HIDDEN_PAINT
      .filter(([id]) => map.getLayer(id))
      .map(([id, prop]) => [id, prop, map.getPaintProperty(id, prop)]);
    for (const [id, prop] of map._resultPinSaved) map.setPaintProperty(id, prop, 0);
  } else {
    for (const [id, prop, v] of map._resultPinSaved || []) map.setPaintProperty(id, prop, v ?? 1);
    map._resultPinSaved = null;
  }
  map._resultPinOn = on;
  placeZoningLabel(map);
}

/**
 * The zoning code normally sits just above the centroid. That is where the
 * Locator pin's body stands, and where a parcel number's badge goes inside
 * its parcel (Thompson zoning map, Jason 2026-11-11: badge 1 hid R-MD), so
 * while either is shown the code hangs below the centroid instead, clear
 * of the roll number.
 */
function placeZoningLabel(map) {
  if (!map.getLayer('zoning-label')) return;
  const below = !!map._resultPinOn || !!map._parcelNumbers?.visible;
  map.setLayoutProperty('zoning-label', 'text-anchor', below ? 'top' : 'bottom');
  map.setLayoutProperty('zoning-label', 'text-offset', below ? [0, 1.2] : [0, -1.2]);
}
