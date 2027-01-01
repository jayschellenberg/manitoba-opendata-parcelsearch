// ArcGIS REST API client for Manitoba Open Data.
//
// Three FeatureServer layers, all hosted on the same Manitoba ArcGIS Online
// org and CORS-enabled (Access-Control-Allow-Origin: *):
//
//   ROLL_ENTRY                       parcels   geometry: polygon
//     Roll_No_Txt, Property_Address, Municipality, Muni_Name_With_Typ,
//     Asmt_Roll, Dwelling_Units, Frontage_or_Area, Total_Value,
//     Asmt_Rpt_Url, Shape__Area
//   Manitoba_Zoning_By_Laws          zoning    geometry: polygon
//     ZONE, ZONE_NAME, ZONE_CATEGORY, ZBL, ZBL_A, MUNI_NAME,
//     PLANNINGREGION, PLANNINGDISTRICT, AREA
//   Manitoba_Development_Plan_Designations  dev plan  geometry: polygon
//     DES_NAME, DES_CATEGORY, DP_BYLAW, DPA_BYLAW, PLANNINGDISTRICT,
//     PLANNINGREGION, MUNI_NAME, RES_MIN_ACRES_PER_LOT,
//     RES_MAX_ACRES_PER_LOT, ACRES, AU_LIMIT
//   MASC_Risk_Areas                 risk areas  geometry: polygon
//     Risk_Area
//
// Single search flow (Manitoba doesn't have a separate survey/legal-lots
// dataset — Roll_Entry IS the parcels):
//
//   1. searchParcels({ address, municipality, roll, zoneCategory,
//        devPlanCategory }) — attribute query against Roll_Entry. Filled
//        text fields use case-insensitive UPPER(...) LIKE; the muni and
//        category dropdowns use exact equality.
//   2. fetchZoningOverlap(parcelFc) and fetchDevPlanOverlap(parcelFc) —
//      per-parcel envelope query against Zoning + Dev Plan layers (true
//      esriSpatialRelIntersects, no padding needed). Run in parallel.
//   3. joinTopNByArea(parcelFc, overlayFc, n=2) — for each parcel, clip
//      overlay polygons to the parcel polygon, compute intersection area,
//      sort desc, return top N with coverage ratio. Mirrors the
//      get_multiple_by_area() helper in mao-assembly's Step 1 pipeline.
//
// Notes vs. the Winnipeg sister tool:
//   - Pagination uses resultOffset/resultRecordCount (not Socrata's
//     $offset/$limit).
//   - 'where' uses real SQL UPPER(col) LIKE '%X%' — not Socrata upper().
//   - spatialRel=esriSpatialRelIntersects is a true intersection test, so
//     there's no 150m bbox padding (Bug 10.2 in REPLICATION_GUIDE doesn't
//     apply). The client-side overlap re-check is dropped accordingly.
//   - There's no province-wide civic-addresses dataset in Manitoba, so
//     the multi-address xref pattern (Winnipeg's cam2-ii3u) is dropped.

import { featureAcres } from './lib/measuredShape.js';
import bbox from '@turf/bbox';
// @turf/intersect moved to lib/overlayJoinCore.js with the area join.
// Persistent cache lives in its own module so the storage backend
// (IndexedDB primary, localStorage fallback) can evolve without
// touching every call site. readCache + writeCache are async — every
// caller in this file already runs inside an async function.
import { readCache, readCacheEntry, writeCache } from './cache.js';
import { WINTER_ROADS_WHERE, mergeRoadNetworks } from './lib/roadNetwork.js';
// Owns the "MAO splits the rural grid number at the thousands mark"
// convention — see lib/civicRange.js. The street clause below and the
// snapshot filter both expand the search term through it so they agree.
import {
  addressSearchVariants,
  addressMatchesVariants,
  civicSearchMode,
  doubledSpaceForms,
} from './lib/civicRange.js';
// The area join's compute lives in its own module so this file and the
// Web Worker in overlayJoin.worker.js share one implementation.
import { computeTopNMatches } from './lib/overlayJoinCore.js';
// One acreage rule for the whole app: the Roll-Layer hover below and the
// results grid (main.js parcelAcres) both resolve through this, so the same
// parcel can't read differently depending on where you look at it.
import { resolveParcelAcres } from './lib/acres.js';
import { rollDisplay, civicAddressOrEmpty } from './lib/parcelLabelFields.js';
import { reconcileMuniSpelling } from './lib/muniIdentity.js';
import booleanIntersects from '@turf/boolean-intersects';
import { FLOOD_GROUPS } from './lib/flood.js';
import { parseLinc } from './lib/linc.js';
// Manitoba Water Rights Licensing (WALLAS) lives on a different host and
// a different ArcGIS flavour (a 10.51 MapServer, not an AGOL hosted
// FeatureServer), so its client is its own module. What this file needs
// from it is the licensed tile-drainage and irrigation footprints, which
// back the two water-rights search filters below.
import { fetchTileDrainageAreas, fetchIrrigationLicences } from './wallas.js';

const BASE = 'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services';
const ROLL_URL    = `${BASE}/ROLL_ENTRY/FeatureServer/0`;
const ZONING_URL  = `${BASE}/Manitoba_Zoning_By_Laws/FeatureServer/0`;
const DEVPLAN_URL = `${BASE}/Manitoba_Development_Plan_Designations/FeatureServer/0`;
// Exported for the Data Status tab's live-service list.
export const MASC_RISK_AREAS_URL = `${BASE}/MASC_Risk_Areas/FeatureServer/0`;

// Live provincial FeatureServers the results grid is sourced from, as a
// citable list for evidence-export provenance (lib/provenance.js). These are
// the authoritative live endpoints queried at search time — keep in lock-step
// with the consts above. `label` is the column family it feeds in the grid.
export const SERVICE_SOURCES = [
  { label: 'Parcels (Roll Entry)',          url: ROLL_URL },
  { label: 'Zoning By-Laws',                url: ZONING_URL },
  { label: 'Development Plan Designations', url: DEVPLAN_URL },
];

// How long to sit on the provincial roll layer's publish date. It moves a
// couple of times a month at most, and a stale reading here is harmless (it
// only ever understates freshness), so a day is plenty.
const ROLL_PUBLISHED_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * When the province last re-published the ROLL_ENTRY layer.
 *
 * This is NOT the same thing as "how current the roll data is", and the
 * difference is the whole reason this exists. The layer's editingInfo moves
 * whenever the province pushes a new extract, but the extract itself trails
 * Manitoba Assessment Online by an unknown margin: on 2026-08-05 the layer
 * reported an edit date of the previous day while still serving RM of Ste
 * Anne roll 126910 at its pre-subdivision 17.22 ac, against a matching
 * pre-subdivision polygon, when MAO's map already showed the ±2.3 ac child
 * parcel. Quoting this date alone would therefore raise confidence exactly
 * where it should fall — callers must pair it with the standing caveat that
 * an individual roll can be older than the publish date implies.
 *
 * @returns {string|null} ISO date (YYYY-MM-DD), or null if unavailable.
 */
export async function fetchRollLayerPublishedDate() {
  return fetchLayerEditDate(ROLL_URL, 'mb_roll_layer_published_v1');
}

/** The zoning layer's last data edit — the "Data Updated" date DataMB
 *  shows. Province-wide: it says when the layer last changed anywhere, not
 *  when a given municipality's zones did. ISO date or null. */
export async function fetchZoningLayerUpdatedDate() {
  return fetchLayerEditDate(ZONING_URL, 'mb_zoning_layer_updated_v1');
}

async function fetchLayerEditDate(url, cacheKey) {
  const cached = await readCache(cacheKey, ROLL_PUBLISHED_TTL_MS);
  if (cached?.date) return cached.date;
  try {
    const res = await fetch(`${url}?f=json`);
    if (!res.ok) return null;
    const meta = await res.json();
    const ms = meta?.editingInfo?.dataLastEditDate;
    if (!Number.isFinite(ms)) return null;
    const d = new Date(ms);
    if (!Number.isFinite(d.valueOf())) return null;
    const date = d.toISOString().slice(0, 10);
    await writeCache(cacheKey, { date });
    return date;
  } catch {
    return null;
  }
}

// ArcGIS Online hosted services cap any single page at 2000 features.
const PAGE_SIZE = 2000;
// Maximum total parcels we'll surface in one search. Beyond this the user
// needs to refine. Roll_Entry has ~437k features province-wide so a
// hard cap is essential for both server etiquette and browser sanity.
const MAX_RESULTS = 1000;
// Keep legal-index lookups as short POST bodies. Each chunk becomes one
// grouped (muni_no + roll IN (...)) clause against Roll_Entry.
const ROLL_KEY_CHUNK_SIZE = 80;
// Bulk roll-number searches (sales-CSV upload, paste-list) split the
// Roll_No_Txt IN-list into chunks before querying Roll_Entry. ArcGIS
// hosted services silently return incomplete results for large IN-lists
// without setting exceededTransferLimit — observed empirically: a single
// 192-roll IN-list returned 62 features instead of the expected ~149.
// Chunking sidesteps that, and the per-chunk queries run concurrently
// so total latency is roughly unchanged.
const ROLL_LIST_CHUNK_SIZE = 50;
// How many roll-list chunks we fire in parallel. ArcGIS hosted services
// rate-limit at 6000 request-units / minute; keep concurrency modest so
// a multi-muni upload doesn't trip the cap.
const ROLL_LIST_CONCURRENCY = 4;
// Ceiling for the roll-list path alone. MAX_RESULTS exists to stop an
// open-ended muni-wide query dragging back a third of the province; a roll list
// is the opposite situation — the caller has already named every record it
// wants, and the list is finite by construction. Sharing the 1,000 cap silently
// truncated any longer list: Niverville's residential sales span 1,720 rolls,
// so 42% of them resolved to nothing and were then reported as "not in
// Roll_Entry", blaming the source data for a client-side stop (Jason,
// 2026-08-17). Worse, the four workers race, so WHICH rolls survived varied
// between runs of the same load.
//
// This is a backstop against a pathological paste, not a result cap — the sales
// panel's own 25,000-sale big-load warning trips first on any realistic list.
const ROLL_LIST_MAX_RESULTS = 25000;
// How many per-feature spatial queries we run in parallel. ArcGIS hosted
// services tolerate this comfortably; staying conservative keeps us off
// any rate-limit radar.
const SPATIAL_CONCURRENCY = 16;
// Licensed WALLAS footprints per spatial query in the water-rights search
// filters. Each batch becomes one multi-ring polygon, so this is the
// divisor on request count: RM of Portage la Prairie's several hundred
// irrigation footprints drop from hundreds of requests to a handful.
// Kept at 25 so the POST body stays small (~15 KB worst case) and one
// slow batch can't stall the whole filter.
const WALLAS_FILTER_BATCH_SIZE = 25;
// Only the fields the table/map/popup actually use. Drops Shape__Area,
// Shape__Length, FID, and a couple of internal fields that older
// outFields:'*' requests pulled in unread.
const PARCEL_OUTFIELDS = 'OBJECTID,Roll_No_Txt,Property_Address,Municipality,Muni_Name_With_Typ,Asmt_Roll,Dwelling_Units,Frontage_or_Area,Total_Value,Asmt_Rpt_Url';

// ---------- Roll Entry snapshot fallback ----------
// When the upstream provincial ROLL_ENTRY FeatureServer is in a partial
// state (observed 2026-06-03 with only 18 of ~180 munis published mid-
// rebuild), main.js flips the webapp into snapshot mode via
// setRollEntrySnapshot(manifest). While that's set, parcel queries route
// to per-muni GeoJSON shards from the mb-parcel-data CDN repo
// produced by r/build_rollentry_snapshot.R. The shards mirror the live
// FeatureCollection shape (same 10 fields, EPSG:4326), so the rest of
// the app is none the wiser.
//
// Shard cache is in-memory only (per session) — each muni's shard is
// ~1-10 MB and gzipped on the wire; a quick reload to pick up live data
// after the upstream rebuild is the supported recovery path.
//
// Per-muni shards (rollentry-snapshot, parcel-masc, assessment, masc,
// landcover) and the small standalone files (river-lots, masc-riverlots)
// live in the mb-parcel-data repo, fetched per-file from raw.githubusercontent.com pinned to an
// IMMUTABLE commit. Pulling these out of web/public/data/ trimmed
// ~430 MB of generated assets from this repo/deploy. MAINTENANCE: after
// rebuilding any of these datasets (the r/build_*.R scripts write into
// the local mb-parcel-data clone), commit + push that repo and update
// this SHA — see MAINTENANCE.md.
//
// Host history: this served from cdn.jsdelivr.net until 2026-08-17,
// when the repo (~175 MB) turned out to be over jsDelivr's 50 MB
// PACKAGE limit — jsDelivr kept serving files already in its cache but
// refused every cold file ("Failed to fetch the requested commit" /
// "Package size exceeded"), so land cover and water quietly returned
// null for any muni nobody had fetched before, and new pins could never
// ingest at all. It moved to direct raw.githubusercontent.com fetches
// (no repo-size limit, no ingestion lag, CORS *), but raw rate-limits
// per client IP and the very first live check tripped a 429 — so the
// app now fetches same-origin /gh-data/<repo>/<sha>/<path>, which the
// api/gh-data.js edge function proxies to raw with Vercel's edge cache
// in front (immutable per-URL, so a repin never needs a purge). GitHub
// only sees Vercel egress traffic; client IPs stop mattering. In `npm
// run dev` the same path is proxied straight to raw by vite.config.js.
// The province-wide section grid is not here either: it renders from
// section-grid.pmtiles on R2 (map.js SECTION_GRID_TILES_URL).
export const MB_PARCEL_DATA_REVISION =
  '394153b90639cab6875eb875f34e9fff415dd885';
// Origin-absolute rather than a bare /gh-data/... path, so the URL is usable
// anywhere (it once fed a MapLibre tile template, which requires absolute
// URLs; the land-cover pyramid is now a PMTiles archive on R2). Node imports
// this module in unit tests, where location is absent — the fallback
// produces a relative URL that those tests never fetch.
const GH_DATA_ORIGIN = globalThis.location?.origin ?? '';
export const MB_PARCEL_DATA_CDN =
  `${GH_DATA_ORIGIN}/gh-data/mb-parcel-data/${MB_PARCEL_DATA_REVISION}`;
const SNAPSHOT_BASE_URL = `${MB_PARCEL_DATA_CDN}/rollentry-snapshot/`;
let rollEntrySnapshot = null;
const snapshotShardCache = new Map();

/** Set (or clear, with null) the active Roll Entry snapshot manifest.
 *  Once set, searchParcels and fetchAllParcelsInMunicipality route to
 *  the per-muni shards instead of hitting the live FeatureServer. */
export function setRollEntrySnapshot(manifest) {
  rollEntrySnapshot = manifest || null;
  // Drop the per-muni cache when toggling modes — otherwise switching
  // back to live mid-session would still serve stale snapshot data
  // until the cache evicted naturally.
  snapshotShardCache.clear();
}

/** Read the active snapshot manifest (or null). main.js reads this for
 *  the muni dropdown source and the banner's snapshot_date. */
export function getRollEntrySnapshot() {
  return rollEntrySnapshot;
}

async function fetchSnapshotShard(muniName) {
  if (!muniName) return makeEmptyFc({ truncated: false });
  if (snapshotShardCache.has(muniName)) return snapshotShardCache.get(muniName);
  const entry = rollEntrySnapshot?.munis?.[muniName];
  if (!entry?.file) return makeEmptyFc({ truncated: false });
  // A shard that fails to arrive THROWS, the same as a failed live query. It
  // used to come back as an empty muni, which a sales load cannot tell from
  // "none of these rolls is mapped" — every sale became an approximate pin.
  const res = await fetch(`${SNAPSHOT_BASE_URL}${entry.file}`);
  if (!res.ok) throw new Error(`Snapshot shard ${entry.file} returned ${res.status}`);
  const fc = await res.json();
  if (!fc || fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
    throw new Error(`Snapshot shard ${entry.file} is not a FeatureCollection`);
  }
  snapshotShardCache.set(muniName, fc);
  return fc;
}

/** Apply the same attribute filters searchParcels applies SQL-side,
 *  but to an in-memory FC. Skips zoning/dev-plan category filters
 *  (those depend on OBJECTID lists from the overlay services, and
 *  OBJECTIDs don't survive a server republish — so cross-mode
 *  filtering is unsafe). Also skips buildParcelClauses' civic-number
 *  clause: that one only exists to beat the live query's row cap, and a
 *  snapshot shard is already the whole muni — main.js's
 *  applyCivicNumberFilter decides the number either way.
 *  The remaining filters mirror buildParcelClauses. */
function filterSnapshotFeatures(features, args) {
  const { roll, addressStreet, duMode, duMin } = args || {};
  let out = features;
  const { rolls: rollList, keys: lincKeys } = rollSearchTargets(roll);
  if (rollList.length > 0 || lincKeys.length > 0) {
    const rollSet = new Set(rollList);
    // A LINC names its municipality as well as its roll, so it only matches
    // the feature that carries both.
    const keySet = new Set(lincKeys.map((k) => `${k.muni_no}|${k.roll_no_txt}`));
    out = out.filter((f) => rollSet.has(f.properties?.Roll_No_Txt)
      || (keySet.size > 0 && keySet.has(parcelMuniRollKey(f.properties))));
  }
  if (addressStreet) {
    const variants = addressSearchVariants(addressStreet);
    out = out.filter((f) => addressMatchesVariants(f.properties?.Property_Address, variants));
  }
  if (duMode === 'zero') {
    out = out.filter((f) => Number(f.properties?.Dwelling_Units) === 0);
  } else if (duMode === 'min') {
    const n = Math.max(1, Math.floor(Number(duMin) || 1));
    out = out.filter((f) => Number(f.properties?.Dwelling_Units) >= n);
  }
  return out;
}

async function searchParcelsFromSnapshot(args) {
  const { municipality, parcelKeys } = args || {};
  // List-import path: parcelKeys is [{muni_no, roll_no_txt}, ...].
  // Group by muni_no, resolve each muni_no to its shard via the manifest's
  // muni_no field, then filter each shard for the requested rolls.
  if (hasParcelKeys(parcelKeys)) {
    const all = await snapshotFeaturesForKeys(parcelKeys);
    // Apply the same attribute filters the live path ANDs onto a
    // parcelKeys query. searchParcels hands fetchRollEntryByKeyChunks the
    // buildParcelClauses output alongside the key clause, so address and
    // dwelling-units narrow an imported list in live mode; skipping them
    // here quietly broke that promise in snapshot mode. `roll` is left
    // out on purpose — buildParcelClauses excludes it too (the key match
    // above already identifies each row).
    const filtered = filterSnapshotFeatures(all, { ...args, roll: null });
    return { type: 'FeatureCollection', features: filtered, _truncated: false };
  }
  // Muni-scoped path: load that muni's shard, apply other filters.
  if (municipality) {
    const shard = await fetchSnapshotShard(municipality);
    const features = filterSnapshotFeatures(shard.features, args);
    return { type: 'FeatureCollection', features, _truncated: false };
  }
  // No muni picked, but a LINC in the Roll # input names its own — the same
  // per-municipality shard lookup the list import uses. Plain rolls typed
  // beside it still can't be searched here (see below).
  const { keys: lincKeys } = rollSearchTargets(args?.roll);
  if (lincKeys.length > 0) {
    const all = await snapshotFeaturesForKeys(lincKeys);
    const filtered = filterSnapshotFeatures(all, { ...args, roll: null });
    return { type: 'FeatureCollection', features: filtered, _truncated: false };
  }
  // Without a muni (or parcelKeys) the snapshot can't usefully search —
  // we'd have to load all 186 shards. Return empty rather than burn
  // hundreds of MB on what's almost certainly an unintended path.
  return makeEmptyFc({ truncated: false });
}

/** The snapshot features for [{muni_no, roll_no_txt}, ...]: group by
 *  muni_no, resolve each to its shard via the manifest's muni_no field, then
 *  pick the requested rolls out of each shard. */
async function snapshotFeaturesForKeys(parcelKeys) {
  const byMuni = new Map();
  for (const k of parcelKeys) {
    const code = Number(k.muni_no);
    if (!Number.isFinite(code)) continue;
    const roll = canonicalRoll(k.roll_no_txt);
    if (!roll) continue;
    if (!byMuni.has(code)) byMuni.set(code, new Set());
    byMuni.get(code).add(roll);
  }
  const codeToName = new Map();
  for (const [name, entry] of Object.entries(rollEntrySnapshot?.munis || {})) {
    if (entry?.muni_no != null) codeToName.set(Number(entry.muni_no), name);
  }
  const all = [];
  for (const [code, rolls] of byMuni) {
    const muniName = codeToName.get(code);
    if (!muniName) continue;
    const shard = await fetchSnapshotShard(muniName);
    for (const f of shard.features) {
      if (rolls.has(f.properties?.Roll_No_Txt)) all.push(f);
    }
  }
  return all;
}

async function fetchAllParcelsInMunicipalityFromSnapshot(municipality) {
  if (!municipality) return makeEmptyFc();
  const shard = await fetchSnapshotShard(municipality);
  return { type: 'FeatureCollection', features: shard.features.slice() };
}

// ---------- Public API ----------

/**
 * Search Roll Entry parcels by attribute. Each provided field becomes a
 * SQL clause ANDed with the others. Returns a GeoJSON FeatureCollection
 * (already paginated to MAX_RESULTS, with `_truncated` set true on the
 * collection if the cap was reached).
 */
export async function searchParcels(args) {
  // Snapshot fallback — see SNAPSHOT_BASE_URL section above. While the
  // snapshot manifest is set we route to the per-muni shards instead of
  // hitting the live FeatureServer; the returned FC has the same shape
  // so the rest of the search pipeline is unchanged. Zone/dev-plan
  // category filters are skipped in snapshot mode (the OBJECTID lists
  // those filters produce don't survive a server republish).
  if (rollEntrySnapshot) return searchParcelsFromSnapshot(args);

  const {
    zoneCategory,
    devPlanCategory,
    zoningChanged,
    devPlanChanged,
    tileDrainageOnly,
    irrigationOnly,
    municipality,
    parcelKeys,
  } = args || {};
  const clauses = buildParcelClauses(args || {});
  // Plain rolls go into a Roll_No_Txt IN-list; LINCs ("168R707400000") carry
  // their municipality and go in as (municipality number, roll) keys.
  const { rolls: rollList, keys: lincKeys } = rollSearchTargets(args?.roll);

  // Zone / Dev-Plan category aren't fields on Roll_Entry — they live on the
  // overlay layers. We resolve them to a list of parcel OBJECTIDs by spatial
  // query against the matching overlay first, then add an `OBJECTID IN (...)`
  // clause to the parcel query. Done up front so the result row cap respects
  // the category filter.
  let oidFilter = null;
  if (zoneCategory || devPlanCategory || zoningChanged || devPlanChanged
      || tileDrainageOnly || irrigationOnly) {
    oidFilter = await resolveOverlayFilter({
      zoneCategory, devPlanCategory, zoningChanged, devPlanChanged,
      tileDrainageOnly, irrigationOnly, municipality,
    });
    // Empty result set on the overlay side → empty parcel result.
    if (oidFilter !== null && oidFilter.length === 0) {
      return makeEmptyFc({ truncated: false });
    }
  }

  if (
    clauses.length === 0 &&
    !oidFilter &&
    !hasParcelKeys(parcelKeys) &&
    rollList.length === 0 &&
    lincKeys.length === 0
  ) {
    return makeEmptyFc({ truncated: false });
  }

  if (oidFilter && oidFilter.length > 0) {
    // Esri SQL `IN (a, b, c)` clause. ArcGIS Online services tolerate
    // very long IN-lists (we cap at MAX_RESULTS so worst-case ~12 KB).
    clauses.push(`OBJECTID IN (${oidFilter.join(',')})`);
  }

  if (hasParcelKeys(parcelKeys)) {
    return fetchRollEntryByKeyChunks(parcelKeys, clauses);
  }

  // LINC path: each LINC is one (municipality, roll) pair, which is exactly
  // what the parcel-key lookup takes, so it needs no municipality picked.
  // Every other clause still applies — with a municipality picked, a LINC in
  // another one simply does not come back. Plain rolls typed beside the LINCs
  // run as the roll list they always were, and the two answers are merged.
  if (lincKeys.length > 0) {
    if (rollList.length === 0) return fetchRollEntryByKeyChunks(lincKeys, clauses);
    const [byKey, byRoll] = await Promise.all([
      fetchRollEntryByKeyChunks(lincKeys, clauses),
      fetchRollEntryByRollList(clauses, rollList),
    ]);
    return mergeParcelFcs(byKey, byRoll);
  }

  if (rollList.length > 0) return fetchRollEntryByRollList(clauses, rollList);

  const where = clauses.join(' AND ');
  return fetchRollEntryWhere(where, MAX_RESULTS);
}

/**
 * Roll-list path: when the user supplied a roll list (single value, comma
 * paste, or bulk sales-CSV upload), split into chunks before joining the
 * IN-list into the WHERE clause. Large IN-lists silently truncate at the
 * service side — see ROLL_LIST_CHUNK_SIZE comment for the empirical case.
 */
function fetchRollEntryByRollList(clauses, rollList) {
  if (rollList.length <= ROLL_LIST_CHUNK_SIZE) {
    const inList = rollList.map((v) => `'${escapeSql(v)}'`).join(',');
    const where = [...clauses, `Roll_No_Txt IN (${inList})`].join(' AND ');
    // Cannot bind at today's 50-roll threshold, but the ceiling here is
    // coupled to ROLL_LIST_CHUNK_SIZE: raise that and MAX_RESULTS would start
    // silently truncating this branch while the chunked one below stayed
    // correct. Same ceiling on both keeps the two halves honest together.
    return fetchRollEntryWhere(where, ROLL_LIST_MAX_RESULTS);
  }
  return fetchRollListChunked(clauses, rollList);
}

/** Two parcel answers as one, each parcel once. A roll typed both plain and
 *  as a LINC comes back from both queries. */
function mergeParcelFcs(a, b) {
  const features = [];
  const seen = new Set();
  for (const f of [...(a?.features || []), ...(b?.features || [])]) {
    const oid = f.properties?.OBJECTID;
    const key = oid == null
      ? `${f.properties?.Municipality || ''}|${f.properties?.Roll_No_Txt || ''}`
      : `oid:${oid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    features.push(f);
  }
  return {
    type: 'FeatureCollection',
    features,
    _truncated: a?._truncated === true || b?._truncated === true,
  };
}

/**
 * OR a term's civic-number spacing variants into one LIKE clause, so
 * "1106" still reaches Rosser's "1 106 E ROAD 71 N" (and "1 106" reaches
 * a muni that writes it closed up). `anchored` drops the leading % for a
 * civic number, which an address always starts with.
 *
 * Single-variant terms — anything without a 4-digit run or an internal
 * digit space, i.e. nearly every street name — emit exactly the one
 * clause they always have. Multiple variants are parenthesized so the OR
 * can't leak past the AND joining it to the muni / DU clauses.
 *
 * `spacing` (the Street box only) also ORs in each variant with one gap
 * doubled — see doubledSpaceForms — because the column can't be
 * whitespace-collapsed in SQL and 1.2% of addresses carry a double space.
 */
function addressLikeClause(term, { anchored = false, spacing = false } = {}) {
  const lead = anchored ? '' : '%';
  const variants = addressSearchVariants(term);
  if (spacing) {
    for (const v of [...variants]) {
      for (const d of doubledSpaceForms(v)) if (!variants.includes(d)) variants.push(d);
    }
  }
  const likes = variants
    .map((v) => `UPPER(Property_Address) LIKE '${lead}${escapeSql(v)}%'`);
  if (likes.length === 0) return null;
  return likes.length === 1 ? likes[0] : `(${likes.join(' OR ')})`;
}

/**
 * Server-side narrowing for the From/To civic-number boxes. Mirrors
 * civicSearchMode: a lone box is a contains, From == To is an anchored
 * prefix, and a true range returns null — a prefix LIKE can't express
 * one, so ranges still lean on applyCivicNumberFilter's post-filter.
 *
 * Why it exists: From/To were otherwise pure post-filters, so the number
 * only ever saw the first MAX_RESULTS rows the muni query returned. 122
 * of Manitoba's 186 munis hold more parcels than that cap (Macdonald has
 * ~6200), which silently put most of a muni out of reach of a number
 * search.
 *
 * The exact form is deliberately a SUPERSET of the real predicate:
 * '100%' also drags in "1000 MAIN", and a prefix can't express the
 * letter-suffix span. That is fine — applyCivicNumberFilter still runs
 * client-side and makes the exact call. This clause exists to beat the
 * row cap, not to decide.
 */
// Range addresses ("1511 - 1519 26TH ST") answer for every number
// between their endpoints, and an anchored prefix on the searched number
// cannot reach them — 1515 does not start the string. Letting any range
// row on the street through, for applyCivicNumberFilter to decide, is
// what makes an interior number findable at all. See
// parseCivicAddressSpans: the SPACED hyphen is the discriminator, so
// this cannot drag in the legal descriptions that use a bare one.
const CIVIC_RANGE_ROW_CLAUSE = "Property_Address LIKE '% - %'";

/**
 * @param narrowed  true when another clause (street name or
 *   municipality) already bounds the query. The range-row OR widens the
 *   result set, and province-wide it would add ~9k rows and crowd the
 *   MAX_RESULTS cap, so it rides only on a query that is already
 *   bounded. A bare number search with no street and no muni is a coarse
 *   net already; it keeps the old behaviour.
 */
function civicNumberClause(addressFrom, addressTo, narrowed) {
  const { mode, term } = civicSearchMode(addressFrom, addressTo);
  if (mode === 'exact') {
    const exact = addressLikeClause(term, { anchored: true });
    if (!exact) return null;
    return narrowed ? `(${exact} OR ${CIVIC_RANGE_ROW_CLAUSE})` : exact;
  }
  if (mode === 'contains') return addressLikeClause(term);
  return null;  // 'range' | 'none'
}

function buildParcelClauses({ addressStreet, addressFrom, addressTo, municipality, duMode, duMin }) {
  const clauses = [];
  // Street-name substring match against Property_Address.
  if (addressStreet) {
    const streetClause = addressLikeClause(addressStreet, { spacing: true });
    if (streetClause) clauses.push(streetClause);
  }
  // From/To narrow server-side where they can, so the row cap can't hide
  // the match — see civicNumberClause. Deciding the number still happens
  // client-side in main.js's applyCivicNumberFilter (ArcGIS SQL can't
  // cleanly cast the leading digits), and a true range narrows there
  // alone.
  const civicClause = civicNumberClause(addressFrom, addressTo, clauses.length > 0 || !!municipality);
  if (civicClause) clauses.push(civicClause);
  // Muni dropdown delivers the exact stored form, e.g. "STONEWALL (TOWN)";
  // exact equality is faster than LIKE and avoids surprise partial-matches.
  if (municipality)    clauses.push(`Muni_Name_With_Typ = '${escapeSql(municipality)}'`);
  // Roll # handling moved into searchParcels() — large IN-lists need to
  // be chunked across multiple queries (see ROLL_LIST_CHUNK_SIZE).
  // rollSearchTargets() builds the deduped, normalized list searchParcels
  // then splits.

  // Dwelling-units filter. The source field is Dwelling_Units (smallInteger).
  // Most rural / commercial / vacant parcels store 0; the "0 DU only" option
  // is useful for finding vacant land. The "min" option treats null/missing
  // as not-matching, which is correct: a parcel with no DU value isn't
  // confirmed to have ≥N dwellings.
  if (duMode === 'zero') {
    clauses.push(`Dwelling_Units = 0`);
  } else if (duMode === 'min') {
    const n = Math.max(1, Math.floor(Number(duMin) || 1));
    clauses.push(`Dwelling_Units >= ${n}`);
  }
  return clauses;
}

function fetchRollEntryWhere(where, cap) {
  return fetchAllPages(ROLL_URL, {
    where,
    outFields: PARCEL_OUTFIELDS,
    returnGeometry: 'true',
    outSR: '4326',
    f: 'geojson',
  }, cap);
}

async function fetchRollEntryByKeyChunks(parcelKeys, clauses) {
  const chunks = chunkRollKeys(parcelKeys, ROLL_KEY_CHUNK_SIZE);
  if (chunks.length === 0) return makeEmptyFc({ truncated: false });

  const features = [];
  const seenOids = new Set();
  // ROLL_LIST_MAX_RESULTS, not MAX_RESULTS: a parcel-key list is an explicit
  // enumeration exactly like a roll list — the caller named every record it
  // wants — so it earns the same ceiling for the same reason. Sharing the
  // muni-wide 1,000 cap truncated any list-import or legal-index lookup past
  // that point, and this path declared `truncated` from the INPUT length, so a
  // 1,200-key import reported itself short before a single fetch had run.
  let truncated = parcelKeys.length > ROLL_LIST_MAX_RESULTS;

  for (const chunk of chunks) {
    const keyClause = rollKeyWhereClause(chunk);
    if (!keyClause) continue;
    const where = [...clauses, keyClause].join(' AND ');
    const remaining = ROLL_LIST_MAX_RESULTS - features.length;
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    // Per-chunk cap rather than this chunk's share of a running budget — see
    // the same change in fetchRollListChunked.
    const fc = await fetchRollEntryWhere(where, Math.min(PAGE_SIZE, remaining));
    truncated = truncated || fc._truncated === true;
    for (const f of fc.features || []) {
      const oid = f.properties?.OBJECTID;
      const dedupeKey = oid == null
        ? `${f.properties?.Municipality || ''}|${f.properties?.Roll_No_Txt || ''}`
        : `oid:${oid}`;
      if (seenOids.has(dedupeKey)) continue;
      seenOids.add(dedupeKey);
      features.push(f);
      if (features.length >= ROLL_LIST_MAX_RESULTS) {
        truncated = true;
        break;
      }
    }
    if (features.length >= ROLL_LIST_MAX_RESULTS) break;
  }

  return {
    type: 'FeatureCollection',
    features,
    _truncated: truncated,
  };
}

/**
 * Run a chunked Roll_No_Txt IN-list search. The user-supplied roll list
 * (parseRollList + canonicalRoll'd) is split into ROLL_LIST_CHUNK_SIZE
 * chunks; each chunk fires as an independent fetchRollEntryWhere with
 * the rest of the WHERE intact. Up to ROLL_LIST_CONCURRENCY chunks run
 * concurrently. Results merge into a single FeatureCollection with
 * OBJECTID-keyed dedupe (defensive — chunks don't overlap).
 *
 * Worker-pool concurrency rather than a fire-all Promise.all keeps the
 * rate-limit footprint bounded even for large lists (an 800-roll upload
 * is 16 chunks; we keep at most 4 in flight).
 */
async function fetchRollListChunked(baseClauses, canonicalRolls) {
  const chunks = [];
  for (let i = 0; i < canonicalRolls.length; i += ROLL_LIST_CHUNK_SIZE) {
    chunks.push(canonicalRolls.slice(i, i + ROLL_LIST_CHUNK_SIZE));
  }
  if (chunks.length === 0) return makeEmptyFc({ truncated: false });

  const features = [];
  const seen = new Set();
  let truncated = false;
  let firstErr = null;

  let next = 0;
  async function worker() {
    while (true) {
      const idx = next++;
      if (idx >= chunks.length) return;
      if (firstErr) return;
      const chunk = chunks[idx];
      const inList = chunk.map((v) => `'${escapeSql(v)}'`).join(',');
      const where = [...baseClauses, `Roll_No_Txt IN (${inList})`].join(' AND ');
      const remaining = ROLL_LIST_MAX_RESULTS - features.length;
      if (remaining <= 0) { truncated = true; return; }
      let fc;
      try {
        // Per-chunk cap, NOT this chunk's share of a global budget. A 50-roll
        // chunk cannot legitimately fill a page, and deducting the running
        // total here is what made late chunks ask for (and get) nothing.
        fc = await fetchRollEntryWhere(where, Math.min(PAGE_SIZE, remaining));
      } catch (e) {
        firstErr = e;
        return;
      }
      truncated = truncated || fc._truncated === true;
      for (const f of fc.features || []) {
        const oid = f.properties?.OBJECTID;
        const key = oid == null
          ? `${f.properties?.Municipality || ''}|${f.properties?.Roll_No_Txt || ''}`
          : `oid:${oid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        features.push(f);
        if (features.length >= ROLL_LIST_MAX_RESULTS) { truncated = true; return; }
      }
    }
  }

  const workerCount = Math.min(ROLL_LIST_CONCURRENCY, chunks.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  if (firstErr) throw firstErr;

  return {
    type: 'FeatureCollection',
    features,
    _truncated: truncated,
  };
}

/**
 * What a free-form Roll # input (single value, comma/whitespace/newline
 * separated, paste from a spreadsheet) asks the parcel query for:
 *
 *   rolls  plain rolls in the canonical form Roll_Entry stores,
 *          <digits>.<3 digits>, for a Roll_No_Txt IN-list
 *   keys   one {muni_no, roll_no_txt} per LINC ("168R707400000" is
 *          municipality 168, roll 707400.000 — see lib/linc.js), the shape
 *          the parcel-key lookup takes
 *
 * Both deduplicated. A token that is neither shape stays in `rolls` as
 * typed, matches nothing, and is reported back by the missing-rolls
 * diagnostic in main.js in the form it was typed.
 */
function rollSearchTargets(roll) {
  const rolls = new Set();
  const keys = new Map();
  for (const token of parseRollList(roll)) {
    const linc = parseLinc(token);
    if (linc) keys.set(`${linc.muniNo}|${linc.roll}`, { muni_no: linc.muniNo, roll_no_txt: linc.roll });
    else rolls.add(canonicalRoll(token));
  }
  return { rolls: [...rolls], keys: [...keys.values()] };
}

/** "<municipality number>|<canonical roll>" for a parcel's properties, or ''
 *  when its Municipality field carries no number. */
function parcelMuniRollKey(props) {
  const muni = String(props?.Municipality || '').match(/^\s*(\d+)\s*-/)?.[1];
  const roll = props?.Roll_No_Txt;
  if (!muni || roll == null) return '';
  return `${Number(muni)}|${canonicalRoll(roll)}`;
}

function hasParcelKeys(parcelKeys) {
  return Array.isArray(parcelKeys) && parcelKeys.length > 0;
}

function chunkRollKeys(parcelKeys, chunkSize) {
  const normalized = [];
  const seen = new Set();
  for (const key of parcelKeys || []) {
    const muniNo = Number(key.muni_no ?? key.muniNo);
    const roll = String(key.roll_no_txt ?? key.rollNoTxt ?? '').trim();
    if (!Number.isFinite(muniNo) || !roll) continue;
    const dedupe = `${muniNo}|${roll}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    normalized.push({ muniNo: Math.trunc(muniNo), roll });
  }

  const chunks = [];
  for (let i = 0; i < normalized.length; i += chunkSize) {
    chunks.push(normalized.slice(i, i + chunkSize));
  }
  return chunks;
}

function rollKeyWhereClause(keys) {
  const byMuni = new Map();
  for (const { muniNo, roll } of keys) {
    if (!byMuni.has(muniNo)) byMuni.set(muniNo, []);
    byMuni.get(muniNo).push(roll);
  }
  const parts = [];
  for (const [muniNo, rolls] of byMuni) {
    const rollList = [...new Set(rolls)]
      .map((r) => `'${escapeSql(r)}'`)
      .join(',');
    if (!rollList) continue;
    parts.push(`(Municipality LIKE '${escapeSql(String(muniNo))} - %' AND Roll_No_Txt IN (${rollList}))`);
  }
  return parts.length ? `(${parts.join(' OR ')})` : null;
}

/**
 * Per-parcel envelope query against the Zoning By-Laws layer. Returns a
 * deduplicated FeatureCollection of zoning polygons covering the parcel
 * set. esriSpatialRelIntersects is a true intersection — no bbox padding
 * needed, no client-side re-check needed for spatial correctness.
 */
const ZONING_OUTFIELDS  = 'OBJECTID,ZONE,ZONE_NAME,ZONE_CATEGORY,ZBL,ZBL_A,AMENDMENT_DESCRIPTION,MUNI_NAME,PLANNINGDISTRICT,PLANNINGREGION';
const DEVPLAN_OUTFIELDS = 'OBJECTID,DES_NAME,DES_CATEGORY,DP_BYLAW,DPA_BYLAW,PLANNINGDISTRICT,PLANNINGREGION,MUNI_NAME,RES_MIN_ACRES_PER_LOT,RES_MAX_ACRES_PER_LOT,AU_LIMIT';

export async function fetchZoningOverlap(parcelFc, { municipality, municipalities } = {}) {
  if (municipality) return fetchOverlayByMunicipality(ZONING_URL, municipality, ZONING_OUTFIELDS);
  if (Array.isArray(municipalities) && municipalities.length > 0) {
    return fetchOverlayByMunicipalities(ZONING_URL, municipalities, ZONING_OUTFIELDS);
  }
  return fetchSpatialOverlap(ZONING_URL, parcelFc, { outFields: ZONING_OUTFIELDS });
}

/**
 * Per-parcel envelope query against the Development Plan Designations layer.
 * Same shape as fetchZoningOverlap. When a municipality (or array of
 * municipalities) is set, takes the fast bulk path — one query for the
 * whole muni — instead of fanning out one envelope query per parcel.
 */
export async function fetchDevPlanOverlap(parcelFc, { municipality, municipalities } = {}) {
  if (municipality) return fetchOverlayByMunicipality(DEVPLAN_URL, municipality, DEVPLAN_OUTFIELDS);
  if (Array.isArray(municipalities) && municipalities.length > 0) {
    return fetchOverlayByMunicipalities(DEVPLAN_URL, municipalities, DEVPLAN_OUTFIELDS);
  }
  return fetchSpatialOverlap(DEVPLAN_URL, parcelFc, { outFields: DEVPLAN_OUTFIELDS });
}

/**
 * Multi-muni bulk fetch: fire one fetchOverlayByMunicipality per
 * muni in parallel, then merge the results into a single FC,
 * deduping by OBJECTID. Sales-CSV uploads matched against 10-30
 * munis used to fall into the per-parcel envelope path (1 fetch
 * per parcel × 2000+ parcels = 30+ seconds with concurrency cap);
 * this path collapses to one fetch per muni (~20 fetches
 * total) — generally under 5 seconds.
 */
async function fetchOverlayByMunicipalities(baseUrl, municipalities, outFields) {
  const unique = [...new Set(municipalities.filter(Boolean))];
  if (unique.length === 0) return { type: 'FeatureCollection', features: [] };
  const fcs = await Promise.all(
    unique.map((m) => fetchOverlayByMunicipality(baseUrl, m, outFields))
  );
  const seen = new Set();
  const merged = [];
  for (const fc of fcs) {
    for (const f of fc?.features || []) {
      const oid = f.properties?.OBJECTID;
      const key = oid != null ? `oid:${oid}` : `m:${f.properties?.MUNI_NAME || ''}|${merged.length}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(f);
    }
  }
  return { type: 'FeatureCollection', features: merged };
}

/**
 * Fast path for muni-scoped searches: pull every overlay polygon in the
 * municipality in a single paginated query, instead of firing N per-parcel
 * envelope queries. Avoids the transient-failure mode where one of the
 * 1000 per-parcel queries silently fails and leaves a parcel with empty
 * zoning or dev-plan in the table. Roll Entry's Muni_Name_With_Typ
 * ("NIVERVILLE (TOWN)") differs from the overlay layers' MUNI_NAME
 * ("Niverville") — strip the suffix and ignore case.
 */
async function fetchOverlayByMunicipality(baseUrl, municipality, outFields) {
  const cacheKey = overlayCacheKey(baseUrl, municipality);
  if (cacheKey) {
    const cached = await readCache(cacheKey, CACHE_TTL_MS);
    if (cached?.features?.length) return cached;
  }
  const fc = await fetchAllPages(baseUrl, {
    where: muniNameMatchClause(municipality),
    outFields,
    returnGeometry: 'true',
    outSR: '4326',
    f: 'geojson',
  }, 20000);
  // Only a non-empty result is worth remembering. An empty one is
  // ambiguous — a municipality with genuinely no coverage looks exactly
  // like a name that failed to match or a request that came back short —
  // and caching that for a week would pin a parcel set to blank zoning
  // with no obvious way for the user to tell why. Re-fetching the
  // genuinely-empty munis costs one request each.
  if (cacheKey && fc?.features?.length) {
    await writeCache(cacheKey, fc);
  }
  return fc;
}

/**
 * Cache key for one municipality's overlay polygons.
 *
 * Municipal zoning and development-plan layers change on a by-law
 * cadence — months to years — while a multi-municipality sales import
 * re-fetches all of them every single time. On a 15-muni upload that
 * was 46 paged requests before a single polygon could be clipped, and
 * it dominated the wall-clock the user actually waits through.
 *
 * Keyed by layer AND municipality so the two overlays never collide.
 * The `v1` suffix is tied to the outFields lists: widening those means
 * bumping it, or a cached entry would be silently missing a column.
 */
function overlayCacheKey(baseUrl, municipality) {
  const layer = baseUrl === ZONING_URL ? 'zoning'
    : baseUrl === DEVPLAN_URL ? 'devplan'
      : null;
  if (!layer) return null;
  const muni = String(municipality || '').trim().toUpperCase();
  if (!muni) return null;
  // Non-alphanumerics collapsed so "STE. ANNE (TOWN)" can't produce a
  // key that collides with a differently-punctuated spelling of itself.
  return `mb_overlay_${layer}_${muni.replace(/[^A-Z0-9]+/g, '_')}_v1`;
}

/**
 * Build a `MUNI_NAME` WHERE clause that copes with the Zoning +
 * Dev-Plan layers' wildly inconsistent muni naming. Roll_Entry stores
 * "WEST ST PAUL (RM)" / "STONEWALL (TOWN)" — but the overlay layers
 * use a half-dozen different conventions for the same muni:
 *
 *   "Stonewall"               (bare)
 *   "Town of Stonewall"       (type-prefixed)
 *   "City of Selkirk"         (type-prefixed)
 *   "West St. Paul"           (bare with St. dot)
 *   "Ste. Anne (Town)"        (dotted + parens-typed)
 *   "Portage la Prairie (RM)" (parens-typed)
 *
 * The previous single-equals comparison ("UPPER(MUNI_NAME) = bare")
 * only matched the bare form — so Stonewall, Selkirk, West St Paul,
 * Ste. Anne, Portage la Prairie, and any other muni whose overlay-
 * side spelling included a type prefix, parens-suffix, OR a period
 * on St/Ste all silently returned zero features. This builds the
 * full cross-product of (bare ± type-prefix ± parens-suffix) × (with
 * dot ± without dot), wraps it in a UPPER(MUNI_NAME) IN-list, and
 * lets the source pick whichever form it happens to use.
 */
function muniNameMatchClause(municipality) {
  const upper = municipality.trim().toUpperCase();
  const bareMatch = upper.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  const bare = (bareMatch ? bareMatch[1] : upper).trim();
  const type = (bareMatch ? bareMatch[2] : '').trim();

  // Type → list of prefix candidates (e.g. "TOWN" → "TOWN OF").
  // Multi-expansion for types that have both short + long forms in
  // open-data layers ("RM" appears as both "RM OF" and "RURAL
  // MUNICIPALITY OF" across different layers).
  const PREFIX_MAP = {
    'TOWN':               ['TOWN OF'],
    'CITY':               ['CITY OF'],
    'VILLAGE':            ['VILLAGE OF'],
    'RM':                 ['RM OF', 'RURAL MUNICIPALITY OF'],
    'MUNICIPALITY':       ['MUNICIPALITY OF'],
    'LGD':                ['LGD OF', 'LOCAL GOVERNMENT DISTRICT OF'],
    'NORTHERN COMMUNITY': ['NORTHERN COMMUNITY OF'],
  };
  const prefixes = PREFIX_MAP[type] || [];

  // Type → list of parens-suffix candidates (matches the Manitoba
  // Zoning layer's "Portage la Prairie (RM)" convention). Some munis
  // shorten the type (e.g. "Souris-Glenwood (M)" for Municipality).
  const SUFFIX_MAP = {
    'TOWN':               ['Town', 'TOWN'],
    'CITY':               ['City', 'CITY'],
    'VILLAGE':            ['Village', 'VILLAGE'],
    'RM':                 ['RM'],
    'MUNICIPALITY':       ['Municipality', 'M'],
    'LGD':                ['LGD'],
    'NORTHERN COMMUNITY': ['NC', 'Northern Community'],
  };
  const suffixes = SUFFIX_MAP[type] || [];

  // Build the bare/prefix/suffix cross-product first, then expand
  // each into its with-dot and without-dot variants. Set de-dupes
  // any overlaps (bare names without "St" produce identical dot
  // variants).
  // Per-muni accent + hyphenation overrides. The Manitoba Zoning and
  // Dev-Plan layers store a handful of names with diacritics that
  // Roll_Entry doesn't carry (its Muni_Name_With_Typ is uppercase + no
  // accents), or with hyphens between words that Roll_Entry separates
  // by space. Found via the audit-muni-names.js cross-reference: any
  // bare name in this map is replaced with (or augmented by) the
  // canonical layer-side spellings when building the variant set.
  // Add a new entry whenever the audit surfaces another mismatch.
  const ACCENT_HYPHEN_ALIASES = {
    'TACHE':                      ['TACHÉ'],
    'ST FRANCOIS XAVIER':         ['ST FRANÇOIS XAVIER'],
    'KILLARNEY TURTLE MOUNTAIN':  ['KILLARNEY-TURTLE MOUNTAIN'],
  };
  // Start with the bare name and any layer-side aliases for it. The
  // alias loop walks every stem we'd otherwise generate so the
  // accent/hyphen variant goes through the same prefix/suffix/dot
  // expansion as the canonical form.
  const baseForms = new Set([bare]);
  for (const alias of ACCENT_HYPHEN_ALIASES[bare] || []) baseForms.add(alias);

  const stems = new Set();
  for (const baseForm of baseForms) {
    stems.add(baseForm);
    for (const p of prefixes) stems.add(`${p} ${baseForm}`);
    for (const s of suffixes) stems.add(`${baseForm} (${s.toUpperCase()})`);
  }

  const variants = new Set();
  for (const stem of stems) {
    variants.add(stem);
    variants.add(stem.replace(/\bST\b/g, 'ST.'));
    variants.add(stem.replace(/\bSTE\b/g, 'STE.'));
    variants.add(stem.replace(/\bST\./g, 'ST'));
    variants.add(stem.replace(/\bSTE\./g, 'STE'));
  }
  const list = [...variants].map((v) => `'${escapeSql(v)}'`).join(',');
  return `UPPER(MUNI_NAME) IN (${list})`;
}

/**
 * Compute area-weighted top-N overlay matches for each parcel. Returns
 *   Map<parcelOid, Array<{ feature, ratio }>>
 * where `ratio = intersectionArea / parcelArea` (0-1) and the array is
 * sorted descending by ratio, length ≤ n.
 *
 * Mirrors `get_multiple_by_area()` in mao-assembly/scripts/pipeline_utils.R:
 * intersect(parcel, overlay), area(intersection), sort desc, take top N.
 *
 * Failures on individual parcels are logged and skipped — one bad geometry
 * never kills the whole join.
 */
/**
 * Overlay bboxes + grid, memoised per FeatureCollection object.
 *
 * enrichOverlays calls joinTopNByArea four times per search, and the
 * zoning FC it passes twice (full, then again inside the changed-polygon
 * pass when nothing was filtered out) is the same object. Computing
 * turf.bbox over tens of thousands of overlay polygons more than once
 * for the same collection is pure waste.
 *
 * Keyed weakly on the FC, so the entry disappears when the collection
 * does — no cache invalidation to get wrong, and no retention of a
 * province-worth of geometry after a new search replaces it. Mutating
 * an FC's features in place after a join would serve a stale index, but
 * nothing in this codebase does that: overlay FCs are built by a fetch
 * and then only read.
 */
const overlayIndexCache = new WeakMap();

/**
 * Turn the core's index-based result into the {feature, ratio} shape
 * every caller expects. The core deals in indices so its output can
 * cross a worker boundary cheaply; the features are re-attached here,
 * on whichever side holds the real objects.
 */
function attachOverlayFeatures(pairs, overlayFeatures) {
  const result = new Map();
  for (const [oid, matches] of pairs) {
    result.set(oid, matches.map((m) => ({
      feature: overlayFeatures[m.i],
      ratio: m.ratio,
    })));
  }
  return result;
}

/**
 * For each parcel, clip every candidate overlay polygon to it and keep
 * the top `n` by share of parcel area. Synchronous — blocks until done.
 *
 * The compute lives in lib/overlayJoinCore.js so this and the worker
 * path below run the exact same code. Prefer joinTopNByAreaAsync for
 * anything large enough to be felt; this remains for small joins and as
 * the fallback when a worker isn't available.
 */
export function joinTopNByArea(parcelFc, overlayFc, n = 2) {
  if (!parcelFc.features.length || !overlayFc.features.length) return new Map();
  const pairs = computeTopNMatches(parcelFc.features, overlayFc.features, n);
  return attachOverlayFeatures(pairs, overlayFc.features);
}

// ---- Worker-backed join -------------------------------------------
//
// The join is the app's heaviest synchronous block; on a multi-muni
// sales import it froze the tab for tens of seconds. Running it in a
// worker doesn't reduce total CPU — tiling did that — it just stops the
// UI from locking up while the work happens.

let joinWorker = null;
let joinWorkerBroken = false;
let joinSeq = 0;
const joinPending = new Map();

/** Lazily start the worker. Returns null when workers aren't usable, so
 *  every caller degrades to the synchronous path rather than failing. */
function getJoinWorker() {
  if (joinWorkerBroken) return null;
  if (joinWorker) return joinWorker;
  try {
    joinWorker = new Worker(
      new URL('./overlayJoin.worker.js', import.meta.url),
      { type: 'module' },
    );
    joinWorker.onmessage = (event) => {
      const { id, ok, result, error } = event.data || {};
      const entry = joinPending.get(id);
      if (!entry) return;
      joinPending.delete(id);
      if (ok) entry.resolve(result);
      else entry.reject(new Error(error || 'overlay join failed in worker'));
    };
    joinWorker.onerror = (err) => {
      // A worker-level failure (module load, out of memory) can't be
      // attributed to one request, so fail them all and stop using it.
      console.warn('overlay join worker failed; falling back to main thread', err);
      joinWorkerBroken = true;
      for (const [, entry] of joinPending) entry.reject(new Error('worker error'));
      joinPending.clear();
      try { joinWorker.terminate(); } catch { /* already gone */ }
      joinWorker = null;
    };
  } catch (err) {
    console.warn('overlay join worker unavailable; using main thread', err);
    joinWorkerBroken = true;
    joinWorker = null;
  }
  return joinWorker;
}

/**
 * Same contract as joinTopNByArea, computed off the main thread when a
 * worker is available. Falls back to the synchronous path — same code,
 * same results — if the worker can't start, errors, or the payload
 * can't be cloned.
 *
 * Only geometry is sent, and only indices come back, so the transfer
 * stays small relative to the work it displaces.
 */
export async function joinTopNByAreaAsync(parcelFc, overlayFc, n = 2) {
  if (!parcelFc.features.length || !overlayFc.features.length) return new Map();
  const worker = getJoinWorker();
  if (!worker) return joinTopNByArea(parcelFc, overlayFc, n);

  const id = ++joinSeq;
  try {
    const pairs = await new Promise((resolve, reject) => {
      joinPending.set(id, { resolve, reject });
      worker.postMessage({
        id,
        n,
        // Strip properties: the core only reads OBJECTID, and parcel
        // property bags carry the full enrichment payload by this point.
        parcels: parcelFc.features.map((f) => ({
          oid: f.properties?.OBJECTID,
          geometry: f.geometry,
        })),
        overlays: overlayFc.features.map((f) => f.geometry),
      });
    });
    return attachOverlayFeatures(pairs, overlayFc.features);
  } catch (err) {
    joinPending.delete(id);
    console.warn('overlay join worker failed; recomputing on main thread', err);
    return joinTopNByArea(parcelFc, overlayFc, n);
  }
}

/**
 * Touch-level fallback to joinTopNByArea. For each parcel, return overlay
 * features that genuinely intersect it — including the zero-area case
 * joinTopNByArea drops. Used by the "Changes" column when the
 * area-weighted join returned empty: ArcGIS server-side spatial intersect
 * counts edge-touching polygons as a match (so the parcel lands in the
 * Zoning-Changed result set), but @turf/intersect requires actual area
 * overlap and silently returns null. booleanIntersects mirrors the
 * server's looser semantics so the Changes cell shows the candidate
 * amendment that triggered the filter match.
 *
 * THIS USED TO BE A BBOX-ONLY TEST, and that is what put a neighbour's
 * amendment on an unamended parcel. Two bboxes can overlap with the
 * polygons hundreds of metres apart, and because the caller consults this
 * fallback whenever the real changed-join is empty — the normal state for
 * any parcel WITHOUT an amendment — every parcel in the vicinity of an
 * amendment inherited its text. Measured over ~12,000 parcels in three
 * municipalities: 408 parcels got an amendment they do not have (30-43% of
 * every amendment the column showed), the nearest one a median 7-39 m away
 * and one 313 m away; RM of Woodlands roll 15650 was reported as "RG to CG"
 * from a polygon 112 m off (Jason, 2026-09-07).
 *
 * The same measurement found ZERO parcels in the edge-touching case this
 * fallback exists for, so requiring a real intersection costs nothing that
 * was ever being caught. The bbox test survives only as the cheap prefilter
 * it should always have been.
 */
export function touchOverlapJoin(parcelFc, overlayFc, n = 3) {
  const result = new Map();
  if (!parcelFc.features.length || !overlayFc.features.length) return result;

  const overlayBboxes = overlayFc.features.map((f) => {
    try { return bbox(f); } catch { return null; }
  });

  for (const parcel of parcelFc.features) {
    const oid = parcel.properties?.OBJECTID;
    if (oid == null) continue;
    let pBbox;
    try { pBbox = bbox(parcel); } catch { continue; }

    const matches = [];
    for (let i = 0; i < overlayFc.features.length; i++) {
      const ob = overlayBboxes[i];
      if (!ob) continue;
      // Cheap reject first; the real test is the expensive one.
      if (!bboxesOverlap(pBbox, ob)) continue;
      let touches;
      try {
        touches = booleanIntersects(parcel, overlayFc.features[i]);
      } catch {
        // A malformed overlay polygon is not evidence of a match.
        continue;
      }
      if (!touches) continue;
      matches.push({ feature: overlayFc.features[i], ratio: null });
      if (matches.length >= n) break;
    }
    if (matches.length) result.set(oid, matches);
  }
  return result;
}

/**
 * One-shot fetch of every distinct Muni_Name_With_Typ value in Roll_Entry,
 * sorted alphabetically. Cached in sessionStorage for the life of the tab
 * — the list barely changes year to year and the request is ~50 KB.
 */
// Manitoba publishes ~180-190 munis. A distinct-values answer far below
// that is the province mid-republish (18 munis seen 2026-06-03) — it is
// still returned so the boot health check can see it, but it must not be
// persisted, or every load for the next week (and, with the stale-while-
// revalidate serving below, every load until the weekly refresh succeeds)
// would offer a fraction of the province.
const MUNI_LIST_MIN_CACHEABLE = 150;

export async function fetchMunicipalityList() {
  return fetchDistinctValues(ROLL_URL, 'Muni_Name_With_Typ', 'mb_munis_v1', null, {
    minCacheable: MUNI_LIST_MIN_CACHEABLE,
  });
}

export async function fetchZoneCategoryList(municipality = null) {
  const where = municipalityToWhere(municipality, 'ZONE_CATEGORY');
  // Cache key is per-muni (or 'all') so switching back to a previously-seen
  // muni is instant. Province-wide list is the default startup case.
  const cacheKey = `mb_zone_categories_v1_${municipality || 'all'}`;
  return fetchDistinctValues(ZONING_URL, 'ZONE_CATEGORY', cacheKey, where);
}

export async function fetchDevPlanCategoryList(municipality = null) {
  const where = municipalityToWhere(municipality, 'DES_CATEGORY');
  const cacheKey = `mb_devplan_categories_v1_${municipality || 'all'}`;
  return fetchDistinctValues(DEVPLAN_URL, 'DES_CATEGORY', cacheKey, where);
}

/**
 * Total live Roll_Entry record count via returnCountOnly — one cheap
 * request. Used by the boot health check to detect a partial upstream
 * state (record count far below the snapshot's total) even when the muni
 * list looks complete. ALWAYS hits the live FeatureServer (never the
 * snapshot route) since its whole purpose is judging live health.
 * Returns null on failure so the caller can fall back to the muni-count
 * signal alone. Not cached — it's a freshness probe.
 */
export async function fetchRollEntryCount() {
  rollEntryLiveLocked = false;
  try {
    const usp = new URLSearchParams({ where: '1=1', returnCountOnly: 'true', f: 'json' });
    const res = await fetch(`${ROLL_URL}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: usp.toString(),
      // A stalled upstream used to hold this open for the browser default
      // (~2 min) and, because it sat in the boot Promise.all, park every
      // dropdown with it. Null on timeout — it is only a health probe.
      signal: fetchTimeoutSignal(ROLL_ENTRY_COUNT_TIMEOUT_MS),
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) rollEntryLiveLocked = true;
      return null;
    }
    const json = await res.json();
    if (json.error) {
      if (isArcgisAuthError(json.error)) rollEntryLiveLocked = true;
      return null;
    }
    return Number.isFinite(json.count) ? json.count : null;
  } catch {
    return null;
  }
}

// Set by fetchRollEntryCount when the live service REFUSES the request for
// want of a token (ArcGIS 498/499, or HTTP 401/403) — observed 2026-11-17,
// when the province made ROLL_ENTRY non-public. Unlike a timeout or a 5xx,
// that answer is deterministic: every parcel query would fail the same way,
// so main.js treats it as "live unavailable" and routes to the snapshot.
let rollEntryLiveLocked = false;

/** True when the last fetchRollEntryCount saw an auth refusal. */
export function isRollEntryLiveLocked() {
  return rollEntryLiveLocked;
}

/** ArcGIS "Invalid Token" (498) / "Token Required" (499), or the GWM_0003
 *  message code the hosted services send with the latter. */
export function isArcgisAuthError(error) {
  if (!error) return false;
  return error.code === 498 || error.code === 499 || error.messageCode === 'GWM_0003';
}

// ---------- Auxiliary overlays (contaminated sites + traffic stations) ----------

// The upstream CSV at manitoba.ca returns 200 OK but does not send
// Access-Control-Allow-Origin, so a direct browser fetch is silently
// CORS-blocked. Both Vercel (vercel.json rewrites) and the Vite dev
// server (vite.config.js proxy) rewrite this same path to the upstream
// URL — same string here works in both environments.
const CONTAM_CSV_URL = '/proxy/contam-sites.csv';
const TRAFFIC_STATIONS_URL  = 'https://services6.arcgis.com/HQUud09zgy3Asw9X/arcgis/rest/services/All_Stations_C_Only/FeatureServer/0';
// MHTIS Traffic Flow. The service name is STAMPED (a year, and since
// 2026-09-23 a full date), so it never rolls forward on its own. The app sat
// on MHTIS_Traffic_Flow_2019 until 2026-08-05 while a 2023 layer existed; then
// on 2026-09-23 the province withdrew MHTIS_Traffic_Flow_2023_(new) outright
// (it now answers "Token Required", which blanked this overlay) in favour of
// the layer below, which MHTIS's own web app titles "MHTIS Traffic Flow 2025".
// upstream-vintage-check.ps1 watches for the next move.
//
// THE NEW SCHEMA IS SANE, AND THE OLD WORKAROUNDS WENT WITH THE OLD LAYER.
// That one grew an AADT_<year> column per republish, left the plainly-named
// `AADT` as the stalest value on the feature (alias "AADT 2019"), and split
// the year across DateOfEsti / EYear depending on which column answered. This
// one has a single current `AADT` and an explicit per-segment `AADT_YEAR`.
// Measured 2026-09-28 over 2,065 segments: 2025: 660, 2024: 695, 2023: 661,
// ~50 older back to 1995, 2 with no year. Still NOT one vintage — see
// updateFlowLegendTitle() in main.js. Station 1193 (PTH 68 at Arborg), which
// the old layer served as a carried-forward 2018 count of 1130, now reads the
// 2024 count of 1230, matching the report.
//
// Field names changed too (StationNum → STATION_NO, FlowDirect → FLOW_DIR,
// ROAD_IDENT → ROAD_TYPE with the same values). fetchTrafficFlow() maps them
// back to the app's names at the one place the layer enters, so the station
// join keeps a single key: the stations layer still says `StationNum`.
const TRAFFIC_FLOW_URL      = 'https://services6.arcgis.com/HQUud09zgy3Asw9X/arcgis/rest/services/E_MHTIS_LRS_20260923/FeatureServer/1';
// Service field → the app's property name. traffic-refresh-check.ps1 parses the
// keys and alerts when any of them vanishes from the live layer, so keep this a
// flat literal of 'KEY': 'value' pairs.
const TRAFFIC_FLOW_FIELDS = {
  'STATION_NO': 'StationNum',
  'ROAD_NO': 'ROAD_NO',
  'ROAD_NO_STR': 'ROAD_NO_STR',
  'ROAD_TYPE': 'ROAD_IDENT',
  'FLOW_DIR': 'FlowDirect',
  'AADT': 'AADT',
  'AADT_YEAR': 'AADT_YEAR',
  'START_KM': 'START_KM',
  'END_KM': 'END_KM',
  'LENGTH_KM': 'LENGTH_KM',
};

/**
 * One flow feature's service attributes under the app's names. Exported for
 * the tests; fetchTrafficFlow() is the only runtime caller.
 */
export function normalizeFlowProps(props) {
  const out = {};
  for (const [svc, app] of Object.entries(TRAFFIC_FLOW_FIELDS)) {
    if (props && svc in props) out[app] = props[svc];
  }
  return out;
}

/**
 * The service's own current AADT for a traffic-flow feature, or null.
 *
 * Only the fallback: joinFlowHistory() prefers the report history, and every
 * display path reads the `_aadt` it stamps first.
 */
export function currentAadt(props) {
  const v = Number(props?.AADT);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * The year of currentAadt()'s number, or null. Null rather than a guess, so a
 * caller with no year prints the count bare instead of asserting a vintage.
 */
export function currentAadtYear(props) {
  if (!props || currentAadt(props) == null) return null;
  const year = Number(props.AADT_YEAR);
  return Number.isFinite(year) && year > 1900 ? year : null;
}
// "Manioba" is the province's own spelling of the 2024 service, not a typo here.
const MB_ROAD_NETWORK_URL   = 'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/Manioba_Road_Network_2024/FeatureServer/0';
// Kept for winter roads only: the 2024 release has none.
const MB_WINTER_ROADS_URL   = 'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/Manitoba_Road_Network_2023/FeatureServer/0';
const MUNICIPALITY_URL      = 'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/MUNICIPALITY/FeatureServer/0';

/**
 * Province-wide municipal boundaries — a stable reference layer that's
 * shown by default. Pulled at simplified resolution to keep the payload
 * small without sacrificing visible accuracy:
 *
 *   - maxAllowableOffset=0.0005 — units match outSR (degrees here), so
 *     0.0005° ≈ 50 m at Manitoba latitude. Faithful to the boundary at
 *     every zoom where this layer is meant to be useful (province-wide
 *     to muni-overview); imperceptible drift only kicks in past zoom 16
 *     where the parcel-detail layers take over anyway.
 *
 *   - geometryPrecision=4 — 4 decimal places (~11 m) of coordinate
 *     precision per vertex, smaller wire payload without changing
 *     vertex count.
 *
 * Combined payload: ~298 KB vs ~7.1 MB at full resolution. (An earlier
 * attempt with maxAllowableOffset=100 returned a 58 KB payload but
 * collapsed polygons to absurd minimum shapes — the unit is degrees
 * with outSR=4326, not metres. Don't repeat that mistake.)
 *
 * Cached for 30 days — boundaries change on a multi-year cadence
 * (amalgamations) so a month is comfortable. Loaded async on page open
 * so it never blocks the first paint of the search controls or map.
 */
/**
 * MASC soil-rating shards. Built by r/build_masc_shards.R from the
 * province's masc_soil_ratings_with_latlon.csv into per-muni JSON
 * files at web/public/data/masc/<MUNI>.json plus an _index.json
 * manifest mapping normalized muni keys → { file, count }.
 *
 * The frontend fetches the manifest once (cached 30 days), then
 * fetches each muni's shard on demand when the MASC overlay is
 * toggled on. Each shard caches per-muni in localStorage with the
 * same 30-day TTL — they're build-time artifacts that only change
 * when MASC publishes new ratings.
 *
 * Returns null when no shard exists for the requested muni (the
 * registered manifest doesn't include it). Caller should treat that
 * as "no MASC data for this area" rather than an error.
 */
const MASC_INDEX_URL = `${MB_PARCEL_DATA_CDN}/masc/_index.json`;

export async function fetchMascIndex() {
  const cacheKey = `mb_masc_index_v4_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(MASC_INDEX_URL);
    if (!res.ok) return null;
    const idx = await res.json();
    await writeCache(cacheKey, idx);
    return idx;
  } catch {
    return null;
  }
}

export async function fetchMascRatingsForMuni(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  const idx = await fetchMascIndex();
  const entry = lookupMuniManifestEntry(idx, muniNameWithTyp, { stripType: true });
  if (!entry) return null;
  const file = entry.file;
  const cacheKey = `mb_masc_${file}_v4_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (Array.isArray(cached) && cached.length > 0) return cached;
  try {
    const res = await fetch(`${MB_PARCEL_DATA_CDN}/masc/${file}`);
    if (!res.ok) return null;
    const rows = await res.json();
    await writeCache(cacheKey, rows);
    return rows;
  } catch {
    return null;
  }
}

/**
 * Official MASC Risk Areas polygon layer. This is the authoritative
 * source for risk-area numbers; do not use the MASC soil-rating CSV's
 * compact `ra` field for map labels or parcel table risk areas.
 *
 * Source: Open Canada package 739cb8ed-b661-5a60-7a26-eb60cd06541f,
 * exposed by Manitoba Maps as MASC_Risk_Areas/FeatureServer/0.
 */
export async function fetchMascRiskAreas() {
  const cacheKey = 'mb_masc_risk_areas_v1';
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  const fc = await fetchAllPages(MASC_RISK_AREAS_URL, {
    where: "Risk_Area IS NOT NULL AND Risk_Area <> '' AND Risk_Area <> ' '",
    outFields: 'OBJECTID,Risk_Area',
    returnGeometry: 'true',
    outSR: '4326',
    f: 'geojson',
  }, PAGE_SIZE);
  await writeCache(cacheKey, fc);
  return fc;
}

/**
 * CLI Soil Capability for Agriculture — sourced from Manitoba's
 * provincial Soil_Survey_MB FeatureServer (the same layer Manitoba's
 * AgriMaps app draws on). The AGCAP_CLS{1-3} fields carry the
 * CLI-style 1-7 agricultural-capability class with organic
 * ("O3"-"O7") and special ("$ML"/"$UL"/"$UR"/"$ZZ") variants, plus
 * AGRI_CAP{1-3} which appends the subclass limitation letter (e.g.
 * "2W" = Class 2 with excess-water limitation).
 *
 * Source switch (2026-05): originally fetched from AAFC's federal
 * cli_agr_cap_250k service (open.canada.ca/data/en/dataset/
 * 0c113e2c-e20e-4b64-be6f-496b1be834ee) at 1:250,000 scale. The
 * provincial Soil_Survey_MB layer is what AgriMaps treats as the
 * authoritative capability source — finer 1:50,000-scale polygons,
 * Manitoba-curated, and three soils per polygon with extent
 * percentages so mixed-capability landscapes (Class 2 main soil +
 * Class 3 subordinate) read accurately.
 *
 * Class scale (1 = best, 7 = worst):
 *   1 — no significant limitations
 *   2 — minor limitations
 *   3 — moderate limitations
 *   4 — severe limitations, marginal for sustained cultivation
 *   5 — only suitable for hay/perennial crops
 *   6 — only suitable for native pasture
 *   7 — no agricultural capability
 *   O3-O7 — organic soils (capability class implied by the digit)
 *   $ML/$UL/$UR/$ZZ — mineral landscape / urban / urban-residential /
 *                     water (no agricultural rating)
 *
 * Subclass letters (suffix on AGRI_CAP, e.g. "2W"):
 *   C climate, T topography, W excess water, M moisture deficiency,
 *   F low fertility, N salinity, I inundation, E erosion, P stoniness,
 *   R shallowness over rock, D dense soil
 *
 * Live-fetched per-muni with the muni boundary polygon as the spatial
 * filter (same pattern as the Sec-Twp Grid). Cached 30 days because
 * the underlying dataset is essentially static. Returns a
 * FeatureCollection of polygons each carrying AGCAP_CLS1 as the
 * stable dominant-class field for map paint.
 */
// Exported for the Data Status tab's live-service list.
export const CLI_AGR_CAP_URL =
  'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/Soil_Survey_MB/FeatureServer/0';

// Parcel composition needs Manitoba's original survey boundaries. Keeping
// the geometry settings in one object prevents either soil fetch path from
// quietly reintroducing maxAllowableOffset server-side generalization.
export const SOIL_SURVEY_GEOMETRY_QUERY = Object.freeze({
  returnGeometry: 'true',
  outSR: '4326',
});

const CLI_AGR_CAP_OUTFIELDS = [
  'OBJECTID', 'MAPUNITNOM',
  // Same SOIL_{1-3} composition shape the Soil Survey overlay reads, so
  // the per-parcel `_soilComposition` stamp can use the CLI-fetched
  // polygons interchangeably with the Soil Survey ones (both source
  // from Soil_Survey_MB anyway). SURFTEXT included so the popup row's
  // surface-texture line renders when the CLI overlay is the one
  // driving the stamp.
  'SOILNAME1', 'SOIL_CODE1', 'EXTENT1', 'SURFTEXT1', 'AGCAP_CLS1', 'AGRI_CAP1',
  'SOILNAME2', 'SOIL_CODE2', 'EXTENT2', 'SURFTEXT2', 'AGCAP_CLS2', 'AGRI_CAP2',
  'SOILNAME3', 'SOIL_CODE3', 'EXTENT3', 'SURFTEXT3', 'AGCAP_CLS3', 'AGRI_CAP3',
  // Per-soil-component Manitoba Soil Survey descriptors. These power
  // the "Land features" lines in the hover/click popups (per slot,
  // decoded via map.js's TOPO_LABELS / STONE_LABELS / etc.) and the
  // dominant-soil descriptor columns in the CSV export.
  //
  //   TOPO       — slope class (a-j + level/marsh/urban/water specials)
  //   STONE      — stoniness (Non-stony … Excessively stony)
  //   SALINITY   — non-saline through strongly saline (mS/cm bands)
  //   EROSION    — non-eroded through severely eroded / overwash
  //   DRAINAGE   — rapid / well / imperfect / poor / very poor
  //   SURFTEXTM  — surface-texture modifier (gravelly, mucky, woody)
  //   MANCON     — rolled-up management-considerations code
  //   GEN_RATIN  — irrigation suitability rating
  //   SPUD_RTNG  — potato-irrigation suitability class
  'TOPO1', 'TOPO2', 'TOPO3',
  'STONE1', 'STONE2', 'STONE3',
  'SALINITY1', 'SALINITY2', 'SALINITY3',
  'EROSION1', 'EROSION2', 'EROSION3',
  'DRAINAGE1', 'DRAINAGE2', 'DRAINAGE3',
  'SURFTEXTM1', 'SURFTEXTM2', 'SURFTEXTM3',
  'MANCON1', 'MANCON2', 'MANCON3',
  'GEN_RATIN1', 'GEN_RATIN2', 'GEN_RATIN3',
  'SPUD_RTNG1', 'SPUD_RTNG2', 'SPUD_RTNG3',
  // Server-precomputed polygon area in metres² (Shape__Area is the
  // ArcGIS Online auto-field). Lets the Soil Type palette ranking and
  // the per-parcel composition stamp skip the per-feature turfArea
  // fallback that used to spin for several seconds on busy munis.
  'Shape__Area',
].join(',');




// Parcel bounding boxes per spatial query when fetching soil for a set of
// parcels rather than a whole municipality. Each batch goes out as ONE
// multi-ring polygon (see polygonsToEsriGeometry), so this is the divisor
// on request count: 1,000 sale parcels become 20 ID queries, not 1,000.
// A bbox ring is 5 points, so even 50 of them is a ~6 KB POST body —
// nothing like the WALLAS footprints that set that batch size at 25.
const SOIL_PARCEL_BATCH_SIZE = 50;

/**
 * Soil polygons covering a SET OF PARCELS instead of whole municipalities.
 *
 * The grid's CLI / Soil Type columns need soil only where the result
 * parcels are. Fetching every polygon in each municipality to fill them
 * is what made a multi-municipality sales analysis so heavy: RM of
 * Ritchot alone is 2,715 polygons / 55 MB, and a farm-sales search
 * touches a small fraction of that ground. The map overlay still loads
 * whole municipalities — it paints across the RM, so it has to.
 *
 * Each parcel contributes the GRID CELLS its bounding box touches, not its
 * outline and not the bbox itself. Any soil polygon that intersects the
 * parcel also intersects those cells, so the result is a superset of what
 * the join needs — and the join clips precisely anyway, so the extra
 * polygons cost nothing but a few bbox tests.
 *
 * The grid is not a tidiness measure, it is the correctness of the batch.
 * Batching sends many rings as ONE Esri polygon, and Esri resolves a
 * multi-ring polygon by winding/parity: where two same-direction outer
 * rings OVERLAP, the overlap reads as a hole. Raw parcel bboxes in a comp
 * set overlap constantly (measured: 69 overlapping pairs in a single batch
 * of 50), and a soil polygon reaching only into one of those holes was
 * never returned. That silently cost parcel 37865 a 6.35% share of
 * class-1 Fort Garry — a real component, missing, with nothing to show
 * for it. Snapping to a fixed grid makes the rings disjoint by
 * construction, so parity has nothing to resolve.
 *
 * (polygonsToEsriGeometry's own note records it was verified against WALLAS
 * irrigation footprints, which are disjoint. That verification did not
 * carry over to overlapping input, and this is where it broke.)
 *
 * Two phases, mirroring fetchCompleteFeatureSet: the spatial filter runs
 * ID-only (cheap, no geometry crosses the wire), then the features come
 * back by OBJECTID with no geometry filter attached. That keeps one
 * verified retrieval path for soil rather than two that can drift.
 *
 * Returns a FeatureCollection, or null when there are no usable parcels.
 */
// ~0.01 degrees: about 730 m of longitude and 1.1 km of latitude in
// southern Manitoba, so a quarter section lands in one to four cells. Small
// enough that the over-fetch stays slight, large enough that a scattered
// thousand-parcel comp set still collapses to a manageable number of rings.
const SOIL_CELL_DEG = 0.01;

export function soilCellRings(parcels) {
  const cells = new Set();
  for (const parcel of parcels) {
    let b;
    try { b = bbox(parcel); } catch { continue; }
    const [w, s, e, n] = b;
    if (![w, s, e, n].every(Number.isFinite)) continue;
    const ix0 = Math.floor(w / SOIL_CELL_DEG); const ix1 = Math.floor(e / SOIL_CELL_DEG);
    const iy0 = Math.floor(s / SOIL_CELL_DEG); const iy1 = Math.floor(n / SOIL_CELL_DEG);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iy = iy0; iy <= iy1; iy++) cells.add(`${ix},${iy}`);
    }
  }
  return [...cells].map((k) => {
    const [ix, iy] = k.split(',').map(Number);
    const w = ix * SOIL_CELL_DEG; const e = (ix + 1) * SOIL_CELL_DEG;
    const s = iy * SOIL_CELL_DEG; const n = (iy + 1) * SOIL_CELL_DEG;
    return {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
    };
  });
}

export async function fetchSoilSurveyForParcels(parcelFc, { onProgress } = {}) {
  const parcels = (parcelFc?.features || []).filter((f) => f?.geometry);
  if (parcels.length === 0) return null;

  const boxes = soilCellRings(parcels);
  if (boxes.length === 0) return null;

  const batches = [];
  for (let i = 0; i < boxes.length; i += SOIL_PARCEL_BATCH_SIZE) {
    batches.push(boxes.slice(i, i + SOIL_PARCEL_BATCH_SIZE));
  }
  if (onProgress) onProgress(`Locating soils for ${parcels.length} parcels…`);

  // Each batch reports ok/failed rather than just its IDs. An empty ID
  // list is a perfectly good answer — unsurveyed ground — so "[] came
  // back" cannot stand in for "the request failed". The sales export
  // gates on completeness, and a silently short soil set is exactly the
  // blank-column export that guard exists to prevent.
  const results = await runParallelBatched(batches, SPATIAL_CONCURRENCY, async (batch) => {
    const esriGeom = polygonsToEsriGeometry(batch);
    if (!esriGeom) return { ok: true, ids: [] };
    try {
      const res = await fetchPage(CLI_AGR_CAP_URL, {
        where: '1=1',
        geometry: JSON.stringify(esriGeom),
        geometryType: 'esriGeometryPolygon',
        inSR: '4326',
        spatialRel: 'esriSpatialRelIntersects',
        returnIdsOnly: 'true',
        returnGeometry: 'false',
        f: 'json',
      });
      if (!Array.isArray(res?.objectIds)) return { ok: false, ids: [] };
      return { ok: true, ids: res.objectIds };
    } catch (err) {
      console.warn('Soil ID batch failed', err);
      return { ok: false, ids: [] };
    }
  });
  // runParallelBatched substitutes [] for anything that threw past the
  // catch above, so a non-object slot counts as a failure too.
  const failedBatches = results.filter((r) => !r || r.ok !== true).length;

  const ids = [...new Set(results.flatMap((r) => r?.ids || []).filter((v) => v != null))]
    .sort((a, b) => (Number(a) - Number(b)) || String(a).localeCompare(String(b)));
  if (ids.length === 0) {
    return {
      type: 'FeatureCollection', features: [], _failedBatches: failedBatches, _batchCount: batches.length,
    };
  }

  const features = [];
  for (let i = 0; i < ids.length; i += PAGE_SIZE) {
    if (onProgress) onProgress(`Loading ${ids.length} soil polygons…`);
    const fc = await fetchPage(CLI_AGR_CAP_URL, {
      where: '1=1',
      objectIds: ids.slice(i, i + PAGE_SIZE).join(','),
      orderByFields: 'OBJECTID ASC',
      outFields: CLI_AGR_CAP_OUTFIELDS,
      ...SOIL_SURVEY_GEOMETRY_QUERY,
      f: 'geojson',
    });
    features.push(...(fc?.features || []));
  }
  return {
    type: 'FeatureCollection', features, _failedBatches: failedBatches, _batchCount: batches.length,
  };
}

/**
 * Manitoba Soil Survey (Soil_Survey_MB) — provincial soil-association
 * polygons published by Manitoba Open Data, hosted on the same Esri
 * org as ROLL_ENTRY. Each polygon stamps the dominant 3 soils with
 * SOILNAME{1-3}, SOIL_CODE{1-3}, CLASS{1-3} (CLI-style capability
 * class with subclass, e.g. "3w2x"), EXTENT{1-3} (percent), the map-
 * unit symbol MAPUNITNOM, and survey-report metadata (REPORT_NAME,
 * SCALE, DATE).
 *
 * Coloured on the map by the FIRST character of CLASS1 — that's the
 * agricultural-capability class (1=prime → 7=no capability, plus 'o'
 * organic and 'x' unclassified). Same scale as the CLI Soil overlay,
 * but at finer resolution and with the full soil-association record
 * attached.
 *
 * Source layer carries 149 fields; we only pull what the popup +
 * paint need so the GeoJSON payload stays small. Live-fetched per
 * muni via the muni-boundary polygon as the spatial filter (same
 * shape as fetchCliAgrForMuni). Cached 30 days; the soil survey is
 * essentially static between revisions.
 *
 * Source: Open Manitoba — Manitoba Soil Survey.
 */
const SOIL_SURVEY_URL =
  'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/Soil_Survey_MB/FeatureServer/0';
const SOIL_SURVEY_LABELS_URL =
  'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/Soil_Survey_Data_MB_Labels/FeatureServer/0';
// The Esri layer schema truncates several field names to 10 characters
// (a legacy of the Shapefile origin). The metadata lists each truncated
// name plus an `alias` like "REPORT_NAME" — but outFields= only accepts
// the truncated form. Using the alias returns HTTP 400 with no useful
// error body.
//
// CLASS{1-3} is the soil-survey internal code (e.g. "xxxx") — it is
// almost always unhelpful for agricultural rating; many fertile soils
// have CLASS = "xxxx" because the survey didn't carry the class
// inline. Painting + the popup rating chip both use AGCAP_CLS{1-3}
// (clean "1"-"7", "O3"-"O7", "$ML"/"$UL"/"$UR"/"$ZZ" special codes)
// and AGRI_CAP{1-3} (class + subclass like "2W") instead.
const SOIL_SURVEY_OUTFIELDS = [
  'OBJECTID', 'MAPUNITNOM',
  // Shape__Area is server-precomputed (source-SR square metres) and
  // travels with every feature for free. applySoilSurveyPalette uses
  // it for the area-ranking pass so we skip ~3000 turfArea() calls
  // on the main thread when the user opens Soil Survey for a busy
  // muni like St Clements (~3000 polygons). Property name is
  // case-sensitive — ArcGIS GeoJSON returns it as "Shape__Area".
  'Shape__Area',
  // CLASS{1-3} dropped 2026-05-20: the field is the soil-survey
  // INTERNAL code (e.g. "xxxx"), almost never useful, never read
  // by the popup or paint. Saves ~5% of the per-feature attribute
  // payload across ~3000 polygons.
  'SOILNAME1', 'SOIL_CODE1', 'EXTENT1', 'SURFTEXT1', 'AGCAP_CLS1', 'AGRI_CAP1',
  'SOILNAME2', 'SOIL_CODE2', 'EXTENT2', 'SURFTEXT2', 'AGCAP_CLS2', 'AGRI_CAP2',
  'SOILNAME3', 'SOIL_CODE3', 'EXTENT3', 'SURFTEXT3', 'AGCAP_CLS3', 'AGRI_CAP3',
  'REPORT_NAM', 'SCALE', 'DATE',
].join(',');

export async function fetchSoilSurveyForMuni(muniNameWithTyp, muniBoundaryFeature) {
  if (!muniNameWithTyp || !muniBoundaryFeature?.geometry) return null;
  // v7 (2026-07-20): complete OBJECTID-first retrieval. v6 restored full
  // source geometry; this bump also clears any legacy partial payload.
  const cacheKey = `mb_soil_survey_${muniNameWithTyp}_v7`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;

  const esriGeom = polygonToEsriGeometry(muniBoundaryFeature);
  if (!esriGeom) return null;

  const fc = await fetchCompleteFeatureSet(SOIL_SURVEY_URL, {
    where: '1=1',
    geometry: JSON.stringify(esriGeom),
    geometryType: 'esriGeometryPolygon',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: SOIL_SURVEY_OUTFIELDS,
    ...SOIL_SURVEY_GEOMETRY_QUERY,
    f: 'geojson',
  }, `Soil Survey for ${muniNameWithTyp}`);
  await writeCache(cacheKey, fc);
  return fc;
}

/**
 * Companion point layer carrying the soil map-unit symbols for label
 * placement on the map. Same field shape as Soil_Survey_MB but as
 * points at the polygon centroid. Used by map.js's soil-survey-label
 * symbol layer; rendered alongside the fill so the user can read
 * the unit symbol (e.g. "ALMv-S2") at zoom ≥ 11 without clicking.
 */
export async function fetchSoilSurveyLabelsForMuni(muniNameWithTyp, muniBoundaryFeature) {
  if (!muniNameWithTyp || !muniBoundaryFeature?.geometry) return null;
  // v3 (2026-07-20): complete OBJECTID-first retrieval. v2 raised the old
  // fixed cap, but could still have cached a partial future municipality.
  const cacheKey = `mb_soil_survey_labels_${muniNameWithTyp}_v3`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;

  const esriGeom = polygonToEsriGeometry(muniBoundaryFeature);
  if (!esriGeom) return null;

  const fc = await fetchCompleteFeatureSet(SOIL_SURVEY_LABELS_URL, {
    where: '1=1',
    geometry: JSON.stringify(esriGeom),
    geometryType: 'esriGeometryPolygon',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'OBJECTID,MAPUNITNOM,CLASS1',
    returnGeometry: 'true',
    outSR: '4326',
    f: 'geojson',
  }, `Soil Survey labels for ${muniNameWithTyp}`);
  await writeCache(cacheKey, fc);
  return fc;
}

/**
 * Manitoba Original Survey Legal Descriptions — point layer with
 * QUARTER, SECTION, TOWNSHIP, RANGE, MERIDIAN attributes at each
 * quarter-section centroid (and parish lots, river lots, etc; we
 * filter to D.L.S. quarter sections only). Used to render the
 * section-township grid as derived line/polygon features in
 * map.js.
 *
 * No muni name on this layer, so we scope spatially using the
 * municipal-boundary polygon as the geometry filter. Cached 30
 * days (the survey grid is stable).
 */
const SURVEY_GRID_URL = 'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/MB_LegalDesc/FeatureServer/0';

/**
 * Fetch the pre-baked dominant MASC soil rating for every parcel in a
 * single municipality. Built by r/build_parcel_masc.R from a spatial
 * intersection of ROLL_ENTRY parcels × MASC quarter-section polygons.
 *
 * Per-muni shards live in mb-parcel-data/parcel-masc/<MUNI_KEY>.json.
 * Shape: a flat dictionary keyed by Roll_No_Txt:
 *   { "3600.000": { rating: "C", ra: 32, q: "NE", s: 1, t: 12, r: 5, d: "E" }, ... }
 * Manifest at mb-parcel-data/parcel-masc/_index.json maps the original
 * Muni_Name_With_Typ values to shard filenames + counts.
 *
 * Returns a {rollNoTxt → ratingObj} map, or null when the muni isn't
 * in the index (urban munis with no farmland — Winnipeg, Brandon centre,
 * etc. — typically drop out of the build).
 *
 * Cached in localStorage with the same 30-day TTL as MASC overlay shards.
 */
const PARCEL_MASC_INDEX_URL = `${MB_PARCEL_DATA_CDN}/parcel-masc/_index.json`;

let parcelMascIndexPromise = null;

async function fetchParcelMascIndex() {
  if (parcelMascIndexPromise) return parcelMascIndexPromise;
  parcelMascIndexPromise = (async () => {
    const cacheKey = `mb_parcel_masc_index_v5_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(PARCEL_MASC_INDEX_URL);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch {
      return null;
    }
  })();
  return parcelMascIndexPromise;
}

export async function fetchParcelMascForMuni(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  const idx = await fetchParcelMascIndex();
  const entry = lookupMuniManifestEntry(idx, muniNameWithTyp, { stripType: false });
  if (!entry) return null;
  const file = entry.file;
  const cacheKey = `mb_parcel_masc_${file}_v5_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${MB_PARCEL_DATA_CDN}/parcel-masc/${file}`);
    if (!res.ok) return null;
    const dict = await res.json();
    await writeCache(cacheKey, dict);
    return dict;
  } catch {
    return null;
  }
}

/**
 * Fetch the pre-baked land-cover summary for every farmland parcel
 * (over LAND_COVER_MIN_ACRES acres) in a single municipality. Built by r/build_landcover.R,
 * which bridges the mao-assembly land-cover Parquet (per-parcel
 * percentages of the 12 LCR_RCT_2020 raster classes) into the same
 * per-muni shard format as parcel-masc.
 *
 * Per-muni shards live at web/public/data/landcover/<MUNI_KEY>.json.
 * Shape: a flat dictionary keyed by Roll_No_Txt, each value the five
 * farmland buckets as fractions (0-1) that sum to ~1:
 *   { "100.000": { cult: 0.78, past: 0.10, bush: 0.08, wet: 0.03, other: 0.01 }, ... }
 *     cult = cultivated/cropland · past = pasture/grass · bush = bush/treed
 *     wet  = wetland/water       · other = built-up/barren/etc.
 * Manifest at web/public/data/landcover/_index.json maps the original
 * Muni_Name_With_Typ values to shard filenames + counts.
 *
 * Returns a {rollNoTxt → bucketObj} map, or null when the muni isn't in
 * the index (urban munis with no farmland-scale parcels drop out of the
 * build). Cached in localStorage with the same 30-day TTL as the MASC
 * and parcel-masc shards.
 */
const LANDCOVER_INDEX_URL = `${MB_PARCEL_DATA_CDN}/landcover/_index.json`;

let landCoverIndexPromise = null;

async function fetchLandCoverIndex() {
  if (landCoverIndexPromise) return landCoverIndexPromise;
  landCoverIndexPromise = (async () => {
    // Revision in the key (same fix as the water keys): bumping the pinned
    // data commit must invalidate cached shards, or a browser keeps serving
    // old land cover for up to the 30-day TTL after a publish.
    const cacheKey = `mb_landcover_index_v1_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(LANDCOVER_INDEX_URL);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch {
      return null;
    }
  })();
  return landCoverIndexPromise;
}

export async function fetchLandCoverForMuni(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  const idx = await fetchLandCoverIndex();
  const entry = lookupMuniManifestEntry(idx, muniNameWithTyp, { stripType: false });
  if (!entry) return null;
  const file = entry.file;
  const cacheKey = `mb_landcover_${file}_v1_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${MB_PARCEL_DATA_CDN}/landcover/${file}`);
    if (!res.ok) return null;
    const dict = await res.json();
    await writeCache(cacheKey, dict);
    return dict;
  } catch {
    return null;
  }
}

/**
 * Fetch the pre-baked water-influence classification for every parcel in one
 * municipality. Built by r/build_water.R from the V6.1 waterfront detection.
 *
 * Per-muni shards live at mb-parcel-data/water/<MUNI_KEY>.json. Shape: a flat
 * dictionary keyed by Roll_No_Txt, each value a compact stamp:
 *   { "3600.000": { "i":"Yes", "c":"Direct", "t":"Lake", "b":"Lake Winnipeg" } }
 * Manifest at mb-parcel-data/water/_index.json maps Muni_Name_With_Typ to
 * shard filenames plus counts.
 *
 * ONLY parcels with a non-"None" classification are in the shards — 370k of
 * 437k parcels have no water within 50 m, and shipping them would inflate the
 * payload sixfold to say nothing. So a roll ABSENT from a shard that loaded
 * means "no water", which is a different state from "shard never loaded".
 * Callers must track which munis actually resolved (see `_waterLoaded` in
 * main.js) rather than treating a missing stamp as "No".
 *
 * Returns null when the muni isn't in the index. Cached in localStorage with
 * the same 30-day TTL as the MASC and land-cover shards.
 */
const WATER_INDEX_URL = `${MB_PARCEL_DATA_CDN}/water/_index.json`;

let waterIndexPromise = null;

// Exported for the Data Status dialog, same as fetchLandCoverIndex.
export async function fetchWaterIndex() {
  if (waterIndexPromise) return waterIndexPromise;
  waterIndexPromise = (async () => {
    // Revision in the key, matching the MASC pattern: bumping the pinned
    // data commit must invalidate cached shards, or a browser keeps serving
    // old verdicts for up to the 30-day TTL after a publish.
    const cacheKey = `mb_water_index_v1_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(WATER_INDEX_URL);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch {
      return null;
    }
  })();
  return waterIndexPromise;
}

export async function fetchWaterForMuni(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  const idx = await fetchWaterIndex();
  const entry = lookupMuniManifestEntry(idx, muniNameWithTyp, { stripType: false });
  if (!entry) return null;
  const file = entry.file;
  const cacheKey = `mb_water_${file}_v1_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${MB_PARCEL_DATA_CDN}/water/${file}`);
    if (!res.ok) return null;
    const dict = await res.json();
    await writeCache(cacheKey, dict);
    return dict;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Land facts — per-muni shards from r/build_landfacts.R: crop history
// 2009-2025, relief, mapped wetland and surface water for every parcel over
// LANDFACTS_MIN_ACRES with a MASC rating. Same family shape as flood/ and
// landcover/; see the header of src/lib/landfacts.js for the stamp.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Soil facts — the pre-baked parcel x soil-survey overlap (r/build_soilfacts.R,
// mb-parcel-data/soilfacts/). Same family shape as landfacts below; see the
// header of src/lib/soilfacts.js for what a shard holds and why it holds
// ratios rather than finished composition rows.
// ---------------------------------------------------------------------------

let soilPalettePromise = null;

/**
 * Per-municipality soil-association ranking for the tiled Soil Type overlay
 * (r/build_soil_palette.R). Muni -> [{ c: SOIL_CODE1, n: SOILNAME1 }, ...],
 * best first, capped at the palette length.
 *
 * Separate from the soilfacts shards on purpose: this is derived from the
 * soil survey, which is static between revisions, while the shards track the
 * parcel roll and move every refresh. Folding it in would mean republishing
 * tens of megabytes of shards to change a legend.
 */
export async function fetchSoilPalette() {
  if (soilPalettePromise) return soilPalettePromise;
  soilPalettePromise = (async () => {
    const cacheKey = `mb_soil_palette_v1_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(`${MB_PARCEL_DATA_CDN}/soilfacts/_palette.json`);
      if (!res.ok) return null;
      const pal = await res.json();
      await writeCache(cacheKey, pal);
      return pal;
    } catch {
      return null;
    }
  })();
  return soilPalettePromise;
}

let soilfactsIndexPromise = null;

/** Soil-facts shard manifest: Muni_Name_With_Typ -> { file, count }. */
export async function fetchSoilfactsIndex() {
  if (soilfactsIndexPromise) return soilfactsIndexPromise;
  soilfactsIndexPromise = (async () => {
    const cacheKey = `mb_soilfacts_index_v1_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(`${MB_PARCEL_DATA_CDN}/soilfacts/_index.json`);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch {
      return null;
    }
  })();
  return soilfactsIndexPromise;
}

/**
 * One municipality's soil-facts shard, or null.
 *
 * null is "no shard", never "no soil": the caller must fall back to the live
 * scoped fetch and join, because a municipality outside the builder's
 * coverage looks exactly like one whose parcels genuinely have no mapped
 * soil, and only one of those may be shown as an answer.
 */
export async function fetchSoilfactsForMuni(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  const idx = await fetchSoilfactsIndex();
  const entry = lookupMuniManifestEntry(idx, muniNameWithTyp, { stripType: false });
  if (!entry) return null;
  const cacheKey = `mb_soilfacts_${entry.file}_v1_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${MB_PARCEL_DATA_CDN}/soilfacts/${entry.file}`);
    if (!res.ok) return null;
    const shard = await res.json();
    await writeCache(cacheKey, shard);
    return shard;
  } catch {
    return null;
  }
}

let landfactsIndexPromise = null;

/** Land-facts shard manifest: muni -> { file, count }, plus `_meta` with the
 *  year range, thresholds and sources (read by the Data Status dialog). */
export async function fetchLandfactsIndex() {
  if (landfactsIndexPromise) return landfactsIndexPromise;
  landfactsIndexPromise = (async () => {
    const cacheKey = `mb_landfacts_index_v1_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(`${MB_PARCEL_DATA_CDN}/landfacts/_index.json`);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch {
      return null;
    }
  })();
  return landfactsIndexPromise;
}

/**
 * Land-facts dictionary for one municipality, keyed by Roll_No_Txt, or null
 * when the muni has no shard. null means "we do not know"; a muni WITH a
 * shard and a roll absent from it is a parcel below the farmland gate.
 */
export async function fetchLandfactsForMuni(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  const idx = await fetchLandfactsIndex();
  const entry = lookupMuniManifestEntry(idx, muniNameWithTyp, { stripType: false });
  if (!entry) return null;
  const file = entry.file;
  const cacheKey = `mb_landfacts_${file}_v1_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${MB_PARCEL_DATA_CDN}/landfacts/${file}`);
    if (!res.ok) return null;
    const dict = await res.json();
    await writeCache(cacheKey, dict);
    return dict;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Multi-family new construction — per-muni shards from r/build_mf_newbuild.R:
// the rolls where an apartment-scale building landed on the assessment roll,
// dated off 20 years of assessed building value. Same family shape as
// landfacts/; see the header of src/lib/mfNewbuild.js for the stamp.
//
// A far sparser layer than its siblings — roughly 600 rolls province-wide
// against landfacts' 173,000 — so most munis have no shard at all and the
// null return below is the common case, not the error case.
// ---------------------------------------------------------------------------

let mfNewbuildIndexPromise = null;

/** MF new-build shard manifest: muni -> { file, count }, plus `_meta` with the
 *  window, thresholds, exclusions and confidence rules (read by the Data
 *  Status dialog). */
// ---------- Assessed-value history (assessment-history/<muni_no>.json) ----------
//
// Every tax year from 2008 for every roll, stored at change points
// (r/build_assessment_history.R; expand with lib/assessmentHistory.js).
// Keyed by municipality NUMBER like the assessment family. Dev only:
// VITE_ASSESSMENT_HISTORY_BASE points at a local build before it is
// published to mb-parcel-data.
const ASSESSMENT_HISTORY_BASE = (typeof import.meta !== 'undefined' && String(import.meta.env?.VITE_ASSESSMENT_HISTORY_BASE ?? '').trim())
  || `${MB_PARCEL_DATA_CDN}/assessment-history`;
const assessmentHistoryMemo = new Map();

/** The muni's {version, muni_no, first_year, last_year, fields, rolls}, or
 *  null when the family or the muni is not published. Memoised per session;
 *  a failure drops the memo so a later call retries. */
export function fetchAssessmentHistoryForMuni(muniNo) {
  const n = Number(muniNo);
  if (!Number.isFinite(n)) return Promise.resolve(null);
  if (assessmentHistoryMemo.has(n)) return assessmentHistoryMemo.get(n);
  const p = (async () => {
    const cacheKey = `mb_asmt_history_${n}_v1_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    const res = await fetch(`${ASSESSMENT_HISTORY_BASE}/${n}.json`);
    if (!res.ok) return null;
    const shard = await res.json();
    await writeCache(cacheKey, shard);
    return shard;
  })();
  p.catch(() => assessmentHistoryMemo.delete(n));
  assessmentHistoryMemo.set(n, p);
  return p;
}

export async function fetchMfNewbuildIndex() {
  if (mfNewbuildIndexPromise) return mfNewbuildIndexPromise;
  mfNewbuildIndexPromise = (async () => {
    const cacheKey = `mb_mfnewbuild_index_v1_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(`${MB_PARCEL_DATA_CDN}/mf-newbuild/_index.json`);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch {
      return null;
    }
  })();
  return mfNewbuildIndexPromise;
}

/**
 * MF new-build dictionary for one municipality, keyed by Roll_No_Txt, or null
 * when the muni has no shard. null means "we do not know"; a muni WITH a shard
 * and a roll absent from it had no qualifying multi-family construction.
 */
export async function fetchMfNewbuildForMuni(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  const idx = await fetchMfNewbuildIndex();
  const entry = lookupMuniManifestEntry(idx, muniNameWithTyp, { stripType: false });
  if (!entry) return null;
  const file = entry.file;
  const cacheKey = `mb_mfnewbuild_${file}_v1_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${MB_PARCEL_DATA_CDN}/mf-newbuild/${file}`);
    if (!res.ok) return null;
    const dict = await res.json();
    await writeCache(cacheKey, dict);
    return dict;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The standing multi-family inventory — per-muni shards from the second half
// of r/build_mf_newbuild.R: every roll at or above its MIN_DU, colonies
// excluded, whether or not anything was built on it recently. See the header
// of src/lib/mfInventory.js for why this is a shard rather than a filter on
// the Dwelling_Units already riding on every parcel.
// ---------------------------------------------------------------------------

let mfInventoryIndexPromise = null;

/** MF-inventory shard manifest: muni -> { file, count }, plus `_meta`. */
export async function fetchMfInventoryIndex() {
  if (mfInventoryIndexPromise) return mfInventoryIndexPromise;
  mfInventoryIndexPromise = (async () => {
    const cacheKey = `mb_mfinv_index_v1_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(`${MB_PARCEL_DATA_CDN}/mf-inventory/_index.json`);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch {
      return null;
    }
  })();
  return mfInventoryIndexPromise;
}

/** MF-inventory dictionary for one municipality, keyed by Roll_No_Txt. */
export async function fetchMfInventoryForMuni(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  const idx = await fetchMfInventoryIndex();
  const entry = lookupMuniManifestEntry(idx, muniNameWithTyp, { stripType: false });
  if (!entry) return null;
  const file = entry.file;
  const cacheKey = `mb_mfinv_${file}_v1_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${MB_PARCEL_DATA_CDN}/mf-inventory/${file}`);
    if (!res.ok) return null;
    const dict = await res.json();
    await writeCache(cacheKey, dict);
    return dict;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// New condo developments — per-muni shards from r/build_condo_dev.R: the
// single-unit condo rolls of a new development, reassembled by their shared
// condo plan. Same family shape as mf-newbuild/; see the header of
// src/lib/condoDev.js for the stamp and for why row housing needs its own
// layer rather than a filter on the multi-family one.
// ---------------------------------------------------------------------------

let condoDevIndexPromise = null;

/** Condo-development shard manifest: muni -> { file, count }, plus `_meta`
 *  carrying the window, the type counts and the typing caveats (read by the
 *  Data Status dialog). */
export async function fetchCondoDevIndex() {
  if (condoDevIndexPromise) return condoDevIndexPromise;
  condoDevIndexPromise = (async () => {
    const cacheKey = `mb_condodev_index_v1_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(`${MB_PARCEL_DATA_CDN}/condo-dev/_index.json`);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch {
      return null;
    }
  })();
  return condoDevIndexPromise;
}

/**
 * Condo-development dictionary for one municipality, keyed by Roll_No_Txt, or
 * null when the muni has no shard. Only 22 municipalities have one at all, so
 * null is the ordinary case here rather than the error case.
 */
export async function fetchCondoDevForMuni(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  const idx = await fetchCondoDevIndex();
  const entry = lookupMuniManifestEntry(idx, muniNameWithTyp, { stripType: false });
  if (!entry) return null;
  const file = entry.file;
  const cacheKey = `mb_condodev_${file}_v1_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${MB_PARCEL_DATA_CDN}/condo-dev/${file}`);
    if (!res.ok) return null;
    const dict = await res.json();
    await writeCache(cacheKey, dict);
    return dict;
  } catch {
    return null;
  }
}

// Flood zone membership — per-muni shards from r/build_flood.R, served from
// the mb-parcel-data CDN like the water and land-cover shards.
//
// Separate from the overlay geometry below and NOT interchangeable with it:
// these are decided against the full-resolution layers, the overlay draws a
// simplification. See the header of src/lib/flood.js.
// ---------------------------------------------------------------------------

let floodIndexPromise = null;

/** Flood shard manifest: muni -> { file, count }, plus `_meta` carrying the
 *  build's vintage and each layer's fetch date (read by the Data Status
 *  dialog). Exported for that dialog the way fetchWaterIndex is. */
export async function fetchFloodIndex() {
  if (floodIndexPromise) return floodIndexPromise;
  floodIndexPromise = (async () => {
    const cacheKey = `mb_flood_index_v1_${MB_PARCEL_DATA_REVISION}`;
    const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(`${MB_PARCEL_DATA_CDN}/flood/_index.json`);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch {
      return null;
    }
  })();
  return floodIndexPromise;
}

/**
 * Flood-zone dictionary for one municipality, keyed by Roll_No_Txt, or null
 * when we do not know.
 *
 * null means "we do not know", not "no parcel here is in a flood zone" —
 * the caller must keep those apart (see `_floodLoaded` in main.js). Only
 * parcels intersecting at least one zone are shipped, so a roll absent from
 * a muni's dictionary is the "outside every zone" answer.
 *
 * A muni ABSENT from a loaded index gets an EMPTY dictionary — every parcel
 * outside every zone — not null (2026-10-07). r/build_flood.R intersects
 * every parcel in the province in one pass and writes a shard only for munis
 * with at least one hit, so absence from a built index means none of that
 * muni's parcels touches any of the nine layers: checked against the
 * 2026-10-04 snapshot, all 77 index names match the parcel fabric exactly and
 * the 109 absent munis are the northern, Interlake and western ones the
 * layers do not map. That is the same "None" an unlisted roll already gets —
 * outside every mapped screening layer, not "no flood risk". It used to read
 * "unknown" across those 109 munis. Still null when the index itself failed
 * to load (or lacks its `_meta`, i.e. is not a built index), or a shard fetch
 * fails.
 */
export async function fetchFloodForMuni(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  const idx = await fetchFloodIndex();
  if (!idx || !idx._meta) return null;
  const entry = lookupMuniManifestEntry(idx, muniNameWithTyp, { stripType: false });
  if (!entry) return {};
  const file = entry.file;
  const cacheKey = `mb_flood_${file}_v1_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${MB_PARCEL_DATA_CDN}/flood/${file}`);
    if (!res.ok) return null;
    const dict = await res.json();
    await writeCache(cacheKey, dict);
    return dict;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Flood overlay geometry — static assets under public/data/flood/, built by
// scripts/build-flood-overlay.js from the sister MBFloodMapping project.
//
// Same-origin, so no CSP allowlist entry and no CDN pin: these are dissolved
// provincial boundaries that move about once a year, shipped with the app
// the way public/mb-municipalities.geojson is.
//
// Deliberately NOT routed through readCache/writeCache. The five files run
// to ~500 KB, which is a meaningful slice of the localStorage budget the
// muni shards actually need, and Vercel already serves public/ with
// immutable-style caching — the browser's HTTP cache does this job for free.
// The in-flight promise memo below is what stops two toggles racing the
// same file; a second toggle in the same session hits the HTTP cache.
// ---------------------------------------------------------------------------

const floodOverlayPromises = new Map();

/**
 * Fetch one flood group's FeatureCollection by group key ('dfa', 'f200', …).
 * Rejects on a missing file rather than resolving empty: an empty overlay
 * that silently draws nothing is indistinguishable from "this parcel is in
 * no flood zone", which is the one wrong impression this layer must not
 * give. toggleAuxOverlay catches it and reverts the button.
 */
export function fetchFloodOverlay(key) {
  if (floodOverlayPromises.has(key)) return floodOverlayPromises.get(key);
  const group = FLOOD_GROUPS.find((g) => g.key === key);
  if (!group) return Promise.reject(new Error(`Unknown flood group: ${key}`));
  const p = (async () => {
    const res = await fetch(`/data/flood/${group.file}`);
    if (!res.ok) throw new Error(`flood/${group.file}: HTTP ${res.status}`);
    const fc = await res.json();
    if (!fc?.features?.length) throw new Error(`flood/${group.file}: no features`);
    return fc;
  })();
  // Drop a failed fetch from the memo so the next toggle retries instead of
  // replaying the rejection forever.
  p.catch(() => floodOverlayPromises.delete(key));
  floodOverlayPromises.set(key, p);
  return p;
}

/** Provenance for the Flood overlay groups — source URLs and the date each
 *  was last pulled. Written by the same build script; read by the Data
 *  Status dialog. Resolves null when absent so a missing file degrades to
 *  "no vintage shown" rather than breaking the dialog. */
let floodMetaPromise = null;
export function fetchFloodOverlayMeta() {
  if (floodMetaPromise) return floodMetaPromise;
  floodMetaPromise = (async () => {
    try {
      const res = await fetch('/data/flood/_meta.json');
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  })();
  return floodMetaPromise;
}

// ---------------------------------------------------------------------------
// Historical (as-of-year) snapshots — served from the separate
// mb-parcel-history repo, fetched per-file from raw.githubusercontent.com.
// Self-contained: the app discovers available years + each year's muni
// list/dates from the published manifests, so adding a year needs NO app
// code change. Generated by r/build_historical_shards.R; see
// DATA-ARCHIVE-PLAN.md for the original design rationale (superseded — for
// cadence read MAINTENANCE.md §2-4).
// ---------------------------------------------------------------------------
// Pinned to an IMMUTABLE commit, not a branch, so every client sees one
// coherent tree (a branch HEAD once served stale geometry for some munis —
// Steinbach showed 36% triangles while Hanover was clean).
// Moved off cdn.jsdelivr.net 2026-08-17 (repo ~177 MB, over jsDelivr's
// 50 MB package limit) and behind the same /gh-data edge proxy as
// MB_PARCEL_DATA_CDN above — see that comment for the full story.
// MAINTENANCE: when you republish mb-parcel-history (new snapshot or a data
// fix), update this SHA to the new commit — see MAINTENANCE.md.
const HISTORICAL_CDN =
  `${GH_DATA_ORIGIN}/gh-data/mb-parcel-history/2537321746d8c99247250d6159329c2dfa1a18e6`;
// The commit in that address, for api/gh-data.js. The repin scripts rewrite the
// address (history-pin-lib.ps1), so it is read from there, not repeated.
export const MB_PARCEL_HISTORY_REVISION = HISTORICAL_CDN.split('/').pop();
const HISTORICAL_INDEX_TTL_MS = 24 * 60 * 60 * 1000;        // 1 day — so new years surface
const HISTORICAL_MANIFEST_TTL_MS = 6 * 60 * 60 * 1000;     // 6 h — gates the shard version token, keep fresh
const HISTORICAL_SHARD_TTL_MS = 30 * 24 * 60 * 60 * 1000;   // 30 days — safe: the key is version-stamped, so a rebuild changes it

let historicalIndexPromise = null;

/** Root discovery index: { years: { "2026": { layers:{parcels:{date},...} } } }. */
export async function fetchHistoricalIndex() {
  if (historicalIndexPromise) return historicalIndexPromise;
  historicalIndexPromise = (async () => {
    // v3: bumped when 2026-06-05 was RETIRED (2026-08-13). The 1-day TTL is
    // sized for snapshots being ADDED, where a day's lag costs nothing. A
    // REMOVAL is the opposite case: a stale index keeps offering a date whose
    // shards now 404, so the picker lists an option that fails when chosen.
    // Bump this key on every retirement — it invalidates on the next load.
    const cacheKey = 'mb_historical_index_v3';
    const cached = await readCache(cacheKey, HISTORICAL_INDEX_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(`${HISTORICAL_CDN}/index.json`);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch { return null; }
  })();
  return historicalIndexPromise;
}

/** Per-year manifest: layer dates + munis { "<muni_no>": { name, parcels } }. */
export async function fetchHistoricalManifest(year) {
  if (!year) return null;
  // v3: short TTL + bumped so a republished snapshot's NEW `generated` stamp is
  // picked up promptly — that stamp version-keys the shard cache below.
  const cacheKey = `mb_historical_manifest_${year}_v3`;
  const cached = await readCache(cacheKey, HISTORICAL_MANIFEST_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${HISTORICAL_CDN}/${year}/manifest.json`);
    if (!res.ok) return null;
    const m = await res.json();
    await writeCache(cacheKey, m);
    return m;
  } catch { return null; }
}

// Build-version token from a manifest's `generated` timestamp (digits only).
// Used to version-key the shard cache so a republish auto-invalidates it.
function manifestVersionToken(manifest) {
  const g = manifest?.generated;
  return g ? String(g).replace(/\D/g, '').slice(0, 14) : 'v4';
}

/**
 * One layer's GeoJSON FeatureCollection for a year + muni number.
 * `layer` is 'parcels' | 'zoning' | 'devplan'. Returns null on a miss
 * (e.g. a muni with no zoning/dev-plan shard) — callers skip that layer.
 */
export async function fetchHistoricalShard(year, layer, muniNo) {
  if (!year || !layer || muniNo == null || muniNo === '') return null;
  // Self-invalidating cache: the key embeds the snapshot manifest's build
  // timestamp, so ANY republish (e.g. the geometry-fix rebuild that stopped
  // small lots collapsing into triangles) changes the key and the client
  // re-fetches — no manual version bumps, and a stale 30-day entry from an
  // earlier build is never served.
  const manifest = await fetchHistoricalManifest(year);
  const ver = manifestVersionToken(manifest);
  const cacheKey = `mb_historical_${year}_${layer}_${muniNo}_${ver}`;
  const cached = await readCache(cacheKey, HISTORICAL_SHARD_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${HISTORICAL_CDN}/${year}/${layer}/${muniNo}.json`);
    if (!res.ok) return null;
    const fc = await res.json();
    await writeCache(cacheKey, fc);
    return fc;
  } catch { return null; }
}

// ---------------------------------------------------------------------------
// Parcel change history (weekly) — mb-parcel-history/changes/, built by
// r/build_parcel_history.R + r/build_change_shards.R and published by
// publish-history-changes.ps1, which re-pins HISTORICAL_CDN each week. See
// lib/parcelHistory.js for the shard format and what it can (not) say.
//
// Cache keys carry the pinned commit, so a re-pin is a new key: the files at
// one commit never change, which makes a long TTL safe.
const HISTORY_PIN = HISTORICAL_CDN.split('/').pop().slice(0, 12);
const CHANGE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
let changeIndexPromise = null;

/** changes/_index.json: { first_snapshot, last_snapshot, snapshots, quarantined, munis }. */
export function fetchChangeIndex() {
  if (changeIndexPromise) return changeIndexPromise;
  changeIndexPromise = (async () => {
    const cacheKey = `mb_changes_index_${HISTORY_PIN}`;
    const cached = await readCache(cacheKey, CHANGE_TTL_MS);
    if (cached) return cached;
    try {
      const res = await fetch(`${HISTORICAL_CDN}/changes/_index.json`);
      if (!res.ok) return null;
      const idx = await res.json();
      await writeCache(cacheKey, idx);
      return idx;
    } catch { return null; }
  })();
  return changeIndexPromise;
}

/**
 * One muni's change shard: { rolls, outlines }. Null when the muni has no
 * recorded change (not in the index) or the fetch fails — callers treat that
 * as "no history", never as "unchanged".
 */
export async function fetchChangeShard(muniNo) {
  if (muniNo == null || muniNo === '') return null;
  const idx = await fetchChangeIndex();
  if (!idx?.munis?.[String(muniNo)]) return null;
  const cacheKey = `mb_changes_${muniNo}_${HISTORY_PIN}`;
  const cached = await readCache(cacheKey, CHANGE_TTL_MS);
  if (cached) return cached;
  try {
    const res = await fetch(`${HISTORICAL_CDN}/changes/${muniNo}.json`);
    if (!res.ok) return null;
    const data = await res.json();
    await writeCache(cacheKey, data);
    return data;
  } catch { return null; }
}

function lookupMuniManifestEntry(index, muniName, { stripType }) {
  if (!index || !muniName) return null;

  const direct = String(muniName).trim();
  if (index[direct]) return index[direct];

  const normalized = normalizeMuniLookupKey(muniName, { stripType });
  if (index[normalized]) return index[normalized];

  const requestedCompact = compactMuniLookupKey(muniName, { stripType });
  for (const [key, entry] of Object.entries(index)) {
    if (compactMuniLookupKey(key, { stripType: false }) === requestedCompact) {
      return entry;
    }
  }
  return null;
}

function normalizeMuniLookupKey(name, { stripType = false } = {}) {
  let s = String(name || '');
  if (stripType) s = s.replace(/\s*\([^)]*\)\s*$/, '');
  return s
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactMuniLookupKey(name, { stripType = false } = {}) {
  let type = '';
  let s = normalizeMuniLookupKey(name, { stripType: false });
  if (stripType) {
    s = s.replace(/\s*\([^)]*\)\s*$/, '');
  } else {
    const parenthetical = s.match(/\((RM|RURAL MUNICIPALITY|MUNICIPALITY|TOWN|CITY|VILLAGE)\)\s*$/);
    if (parenthetical) {
      type = normalizeMuniLookupType(parenthetical[1]);
      s = s.replace(/\s*\([^)]*\)\s*$/, '');
    }
    s = s.replace(
      /\b(RM|RURAL MUNICIPALITY|MUNICIPALITY|TOWN|CITY|VILLAGE)\s+OF\b/g,
      (_, t) => {
        type ||= normalizeMuniLookupType(t);
        return '';
      },
    );
    s = s.replace(/\s+(RM|RURAL MUNICIPALITY|MUNICIPALITY|TOWN|CITY|VILLAGE)$/g, (_, t) => {
      type ||= normalizeMuniLookupType(t);
      return '';
    });
  }
  // Same reconciliation list the identity matcher uses — imported rather than
  // repeated so a new alias lands in both. Only the final separator handling
  // differs: this builds a compact no-separator shard key.
  const compact = reconcileMuniSpelling(s.replace(/&/g, ' AND '))
    .replace(/[^A-Z0-9]+/g, '');
  return stripType ? compact : `${compact}${type}`;
}

function normalizeMuniLookupType(value) {
  const t = String(value || '').toUpperCase().trim();
  if (t === 'RURAL MUNICIPALITY') return 'RM';
  return t;
}

/**
 * Fetch the pre-baked Manitoba river-lots polygon overlay. Built by
 * r/build_river_lots.R from MB-RIVER-LOTS.kmz. Same load pattern as
 * the other static reference files — cached 30 days. Returns a FeatureCollection of polygons each with
 * properties.kind = 'riverlot' and properties.label = lot identifier.
 *
 * Returns null (not an error) if the static file is missing — river
 * lots are an optional reference layer; the section grid still works
 * without them.
 */
/**
 * Fetch the pre-baked rated MASC river-lot polygons. Built by
 * r/build_parcel_masc.R from the join of MB-RIVER-LOTS.kmz and
 * masc_soil_ratings_riverlots.csv. Single static file (~3-4 MB);
 * frontend filters to the active muni at render time.
 *
 * Each feature carries:
 *   geometry: Polygon (the actual river-lot shape, not a centroid square)
 *   properties.rating, properties.ra (risk_area), properties.label
 *     (e.g. "NO-RL-241"), properties.muni (Muni_Name_With_Typ).
 *
 * Returns null on missing file (returned by older builds) — caller
 * just renders the quarter-section overlay alone.
 */
export async function fetchMascRiverlots() {
  const cacheKey = `mb_masc_riverlots_v4_${MB_PARCEL_DATA_REVISION}`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  const url = `${MB_PARCEL_DATA_CDN}/masc-riverlots.json`;
  let res;
  try { res = await fetch(url); } catch { return null; }
  if (!res.ok) return null;
  const fc = await res.json();
  await writeCache(cacheKey, fc);
  return fc;
}

export async function fetchRiverLots() {
  // v3: labels now pretty-printed at build time by r/build_river_lots.R
  // (no JS-side transform needed). Bump invalidates v2 cache entries
  // that still carry the JS-prettified or raw-concatenated form.
  const cacheKey = 'mb_river_lots_v3';
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  const url = `${MB_PARCEL_DATA_CDN}/river-lots.json`;
  let res;
  try {
    res = await fetch(url);
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const fc = await res.json();
  await writeCache(cacheKey, fc);
  return fc;
}

export async function fetchSurveyGridForMuni(muniNameWithTyp, muniBoundaryFeature) {
  if (!muniNameWithTyp || !muniBoundaryFeature?.geometry) return null;
  // v3: matches the section-grid province-cache bump; pairs with the
  // sectionLinesFromRows meridian-normalization fix.
  const cacheKey = `mb_survey_grid_${muniNameWithTyp}_v3`;
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;

  const esriGeom = polygonToEsriGeometry(muniBoundaryFeature);
  if (!esriGeom) return null;

  const fc = await fetchAllPages(SURVEY_GRID_URL, {
    // MB_LegalDesc TYPE vocabulary: Lot, OT, PL, Quarter, RL, SL, WL.
    // Quarter rows (~970k province-wide) are the only ones that carry
    // SECTION+TOWNSHIP+RANGE values useful for the township grid;
    // everything else drops out. Match the exact literal — hosted
    // ArcGIS LIKE is case-sensitive, so '%QUARTER%' missed every row.
    where: "TYPE = 'Quarter'",
    geometry: JSON.stringify(esriGeom),
    geometryType: 'esriGeometryPolygon',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'OBJECTID_1,QUARTER,SECTION,TOWNSHIP,RANGE,MERIDIAN,TYPE',
    returnGeometry: 'true',
    outSR: '4326',
    f: 'geojson',
    // MB_LegalDesc's identity column is OBJECTID_1, not OBJECTID — the
    // default orderByFields fetchAllPages applies would 400 on this
    // service. Pass the correct field explicitly so pagination stays
    // ordered and the survey-grid fetch actually returns rows.
    orderByFields: 'OBJECTID_1 ASC',
  }, 50000);
  await writeCache(cacheKey, fc);
  return fc;
}

/**
 * The quarter-section points of one section from MB_LegalDesc, as a GeoJSON
 * FeatureCollection. Used to place a roll that exists in MAO but has no
 * ROLL_ENTRY polygon yet (lib/unmappedRolls.js). `where` comes from
 * sectionWhere(); a section has four quarters, so one small page is always
 * enough. Returns null on any failure — the caller falls back to the
 * municipality centre rather than fail the search.
 */
export async function fetchSectionSurveyPoints(where) {
  try {
    const fc = await fetchPage(SURVEY_GRID_URL, {
      where,
      outFields: 'QUARTER,SECTION,TOWNSHIP,RANGE,MERIDIAN',
      returnGeometry: 'true',
      outSR: '4326',
      f: 'geojson',
      resultRecordCount: '50',
    });
    return fc && Array.isArray(fc.features) ? fc : null;
  } catch (err) {
    console.warn('Section survey lookup failed:', err?.message || err);
    return null;
  }
}

export async function fetchMunicipalBoundaries() {
  const cacheKey = 'mb_muni_boundaries_v2';
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  const fc = await fetchAllPages(MUNICIPALITY_URL, {
    where: '1=1',
    outFields: 'OBJECTID,MUNI_NAME,MUNI_TYPE,MUNI_LIST_NAME_WITH_TYPE',
    returnGeometry: 'true',
    outSR: '4326',
    geometryPrecision: '4',
    maxAllowableOffset: '0.0005',
    f: 'geojson',
  }, 1000);
  await writeCache(cacheKey, fc);
  return fc;
}

/**
 * Fetch the Manitoba Contaminated Sites Registry. Source is a single CSV
 * maintained by Environment, Climate and Parks staff and read by the
 * official ArcGIS web map. Columns:
 *   ID, OPRID, Link, OPERATION NAME, ADDRESS, MUNICIPALITY,
 *   LATITUDE, LONGITUDE, CSGroup
 * CSGroup ∈ { 'Not Designated', 'Designated Impacted Site',
 *             'Designated Contaminated Site' }
 *
 * Returns a GeoJSON FeatureCollection of Points in WGS84. Cached in
 * sessionStorage so toggling on/off doesn't re-fetch.
 */
export async function fetchContaminatedSites() {
  const cacheKey = 'mb_contam_sites_v1';
  const cached = await readCache(cacheKey);
  if (cached) return cached;
  const res = await fetch(CONTAM_CSV_URL);
  if (!res.ok) throw new Error(`Contaminated-sites CSV ${res.status}`);
  const text = await res.text();
  const rows = parseCsv(text);
  if (rows.length < 2) return makeEmptyFc();
  const header = rows[0].map((h) => h.trim());
  const idx = (name) => header.indexOf(name);
  const iLat   = idx('LATITUDE');
  const iLon   = idx('LONGITUDE');
  const iName  = idx('OPERATION NAME');
  const iAddr  = idx('ADDRESS');
  const iMuni  = idx('MUNICIPALITY');
  const iGroup = idx('CSGroup');
  const iLink  = idx('Link');
  const iOprId = idx('OPRID');
  const features = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const lat = parseFloat(row[iLat]);
    const lon = parseFloat(row[iLon]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        OPRID:    row[iOprId],
        NAME:     (row[iName]  || '').trim(),
        ADDRESS:  (row[iAddr]  || '').trim(),
        MUNI:     (row[iMuni]  || '').trim(),
        CSGROUP:  (row[iGroup] || '').trim(),
        LINK:     (row[iLink]  || '').trim(),
      },
    });
  }
  const fc = { type: 'FeatureCollection', features };
  await writeCache(cacheKey, fc);
  return fc;
}

/**
 * Fetch the MHTIS traffic-counting station locations. The published
 * FeatureServer carries point geometry and station metadata only — no AADT.
 * The counts come from fetchTrafficHistory() and are joined on StationNum
 * by joinTrafficHistory().
 *
 * This layer holds 2,096 stations, ~291 of them TOWN stations (StationNum
 * >= 5000) which have no flow segment at all — for years they were the dots
 * on the map that could never answer a click.
 */
export async function fetchTrafficStations() {
  const cacheKey = 'mb_traffic_stations_v1';
  const cached = await readCache(cacheKey);
  if (cached) return cached;
  // This layer's OID field is `FID`, not OBJECTID, so fetchAllPages's
  // default `orderByFields: 'OBJECTID ASC'` returns HTTP 400 "'OBJECTID ASC'
  // parameter is invalid" — the same trap the Traffic Flow fetch documents.
  // It went unnoticed because nothing ever called this function: the station
  // overlay was exported but never wired into main.js, so the very first
  // real call was the one that lit the overlay up.
  const fc = await fetchAllPages(TRAFFIC_STATIONS_URL, {
    where: '1=1',
    outFields: 'StationNum,HighwayNum,HighwayAlt,LocationDe,Region,FlowDirect,StationTyp',
    returnGeometry: 'true',
    outSR: '4326',
    f: 'geojson',
    orderByFields: 'FID ASC',
  }, 5000);
  await writeCache(cacheKey, fc);
  return fc;
}

// ---------- Traffic-count history (per-station AADT series) ----------

/**
 * The per-station AADT series, built from MHTIS's annual report PDFs by
 * r/build_traffic_history.R. Shape:
 *
 *   { version, metadata, stations: { "1193": { t, hwy, loc, y: {"2018":1130} } } }
 *
 * `t` is 1 for a town/access-road station, 0 for a PTH/PR one. Memoised for
 * the session; a failure drops the memo so the next toggle retries rather
 * than replaying the rejection.
 */
let trafficHistoryPromise = null;
export function fetchTrafficHistory() {
  if (trafficHistoryPromise) return trafficHistoryPromise;
  trafficHistoryPromise = (async () => {
    const res = await fetch('/data/traffic-history.json');
    if (!res.ok) throw new Error(`traffic-history.json: HTTP ${res.status}`);
    const doc = await res.json();
    if (!doc?.stations || !Object.keys(doc.stations).length) {
      throw new Error('traffic-history.json: no stations');
    }
    return doc;
  })();
  trafficHistoryPromise.catch(() => { trafficHistoryPromise = null; });
  return trafficHistoryPromise;
}

/**
 * The station's series as [{year, aadt}], oldest first.
 *
 * Exported so the popup, the map paint and any future export all read the
 * same thing. Years arrive as object keys (strings) and must sort
 * numerically — lexicographic ordering is right for 4-digit years today but
 * silently wrong the moment anything else lands in there.
 */
export function stationSeries(entry) {
  const y = entry?.y;
  if (!y) return [];
  return Object.keys(y)
    .map((k) => ({ year: Number(k), aadt: Number(y[k]) }))
    .filter((r) => Number.isFinite(r.year) && Number.isFinite(r.aadt) && r.aadt > 0)
    .sort((a, b) => a.year - b.year);
}

/**
 * Annualized change between each published count and the one before it.
 *
 * WHY ANNUALIZED AND NOT A PLAIN PERCENTAGE. MHTIS counts a short-duration
 * station whenever it gets to it, so the gaps are irregular — station 1193
 * runs 2004, 2006, 2008, 2010, 2012, 2015, 2018, 2024. A raw "+8.8%" would
 * mean something different on the 2-year steps than on the 6-year one, and
 * the two would sit in the same column inviting comparison. Compounding it
 * to a per-year rate makes the column mean one thing throughout:
 *
 *     ((curr / prev) ** (1 / years)) - 1
 *
 * `pct` is null for the oldest row (nothing to compare against) and for any
 * pair that cannot produce a meaningful rate — a zero or negative prior, or
 * a non-positive gap. Callers print nothing rather than a fabricated 0%.
 *
 * @param {Array<[number, number]>} rows  [year, aadt] pairs, oldest first
 * @returns {Array<{year, aadt, pct: number|null, years: number|null}>}
 */
export function withAnnualizedChange(rows) {
  const out = [];
  let prev = null;
  for (const row of rows || []) {
    const year = Number(Array.isArray(row) ? row[0] : row?.year);
    const aadt = Number(Array.isArray(row) ? row[1] : row?.aadt);
    if (!Number.isFinite(year) || !Number.isFinite(aadt) || aadt <= 0) continue;
    let pct = null;
    let years = null;
    if (prev) {
      const span = year - prev.year;
      if (span > 0 && prev.aadt > 0) {
        years = span;
        pct = (Math.pow(aadt / prev.aadt, 1 / span) - 1) * 100;
        if (!Number.isFinite(pct)) pct = null;
      }
    }
    out.push({ year, aadt, pct, years });
    prev = { year, aadt };
  }
  return out;
}

/** The station's most recent published count, as `{year, aadt}` or null. */
export function latestStationCount(entry) {
  const series = stationSeries(entry);
  return series.length ? series[series.length - 1] : null;
}

/**
 * Map-label text for a count: "2,110" and "2,110 (2024)".
 *
 * Built here in JS rather than with MapLibre `number-format` expressions so
 * the two label layers and the popup can never drift apart on formatting,
 * and so the zoom-gated text-field stays a plain `['get']` of a precomputed
 * string. Returns nulls when there is nothing to label.
 */
export function countLabels(aadt, year) {
  if (!Number.isFinite(aadt) || aadt <= 0) return { label: '', labelYear: '' };
  const n = Number(aadt).toLocaleString('en-US');
  return {
    label: n,
    labelYear: Number.isFinite(year) && year > 1900 ? `${n} (${year})` : n,
  };
}

/**
 * Stamp the published count from the report history onto each TRAFFIC FLOW
 * segment, in place, and return the FC.
 *
 * WHY THE SEGMENTS READ THE HISTORY TOO. Each segment carries the StationNum
 * it was estimated from, so a segment and that station's dot describe the
 * same measurement — but they disagreed on 30% of stations (497 of 1,670),
 * because the ArcGIS service then stopped at 2024 while the reports carried
 * 2025 for 604 stations (measured 2026-09-10, on the layer since retired). Station 73 read 1,000 from the service and 1,040 from the
 * report. Two numbers for one road is worse than a slightly stale one, so
 * the history is the single source for every count the app displays and the
 * flow service supplies geometry.
 *
 * Falls back to the service's own columns for any segment whose station is
 * absent from the reports, so the overlay degrades rather than blanking.
 */
export function joinFlowHistory(fc, history) {
  const byStation = history?.stations || {};
  for (const f of fc?.features || []) {
    const p = f.properties;
    if (!p) continue;
    const latest = latestStationCount(byStation[String(p.StationNum)]);
    if (latest) {
      p._aadt = latest.aadt;
      p._aadtYear = latest.year;
      p._src = 'report';
    } else {
      p._aadt = currentAadt(p);
      p._aadtYear = currentAadtYear(p);
      p._src = 'service';
    }
    const { label, labelYear } = countLabels(p._aadt, p._aadtYear);
    p._label = label;
    p._labelYear = labelYear;
  }
  return fc;
}

/**
 * Stamp each station feature with its history, in place, and return the FC.
 *
 * MapLibre flattens feature properties through the style/query round-trip,
 * so the series rides as a JSON STRING in `_series` rather than an array —
 * an array comes back as "[object Object]" once it has been through a
 * GeoJSON source. `_aadt`/`_aadtYear` carry the latest point so the popup
 * and any label expression can read it without parsing.
 */
export function joinTrafficHistory(fc, history) {
  const byStation = history?.stations || {};
  for (const f of fc?.features || []) {
    const p = f.properties;
    if (!p) continue;
    const entry = byStation[String(p.StationNum)];
    const series = stationSeries(entry);
    // Town stations are identified by the report section they came from,
    // falling back to the >= 5000 numbering when a station has no history
    // at all — otherwise an unmatched town dot would render as a highway one.
    p._town = entry ? (entry.t === 1 ? 1 : 0) : (Number(p.StationNum) >= 5000 ? 1 : 0);
    p._count = series.length;
    if (series.length) {
      const latest = series[series.length - 1];
      p._aadt = latest.aadt;
      p._aadtYear = latest.year;
      p._series = JSON.stringify(series.map((r) => [r.year, r.aadt]));
    } else {
      p._aadt = null;
      p._aadtYear = null;
      p._series = '';
    }
    // Town stations are the only ones the map labels: they have no flow
    // segment, so nothing else on the map carries their number. Rural
    // stations would just restate the label already drawn along their
    // segment, from the same source, in the same place.
    const { label, labelYear } = countLabels(p._aadt, p._aadtYear);
    p._label = label;
    p._labelYear = labelYear;
  }
  return fc;
}

/**
 * Fetch the MHTIS Traffic Flow polylines. Each segment carries an AADT value,
 * the highway / road identifier, and the StationNum it was estimated from.
 * Used both as a toggleable map overlay and as the source for inlining AADT
 * into the station-click popup (joined on StationNum).
 */
export async function fetchTrafficFlow() {
  // v4: the 2026-09-23 republish — new URL, new field names, and AADT +
  // AADT_YEAR in place of the AADT_<year> columns. A v3 entry carries the old
  // schema, which currentAadtYear() no longer reads, so it must not be served:
  // every segment the reports don't cover would lose its year. Bump this
  // again whenever TRAFFIC_FLOW_FIELDS changes.
  const cacheKey = 'mb_traffic_flow_v4';
  const cached = await readCache(cacheKey);
  if (cached) return cached;
  // This layer's OID is OBJECTID again (the retired one used FID), so the
  // paginator's default ordering would work; stated anyway so the next
  // republish that renames it fails here, visibly, rather than in paging.
  const fc = await fetchAllPages(TRAFFIC_FLOW_URL, {
    where: '1=1',
    outFields: Object.keys(TRAFFIC_FLOW_FIELDS).join(','),
    returnGeometry: 'true',
    outSR: '4326',
    f: 'geojson',
    orderByFields: 'OBJECTID ASC',
  }, 20000);
  for (const f of fc?.features || []) f.properties = normalizeFlowProps(f.properties);
  await writeCache(cacheKey, fc);
  return fc;
}

/**
 * Fetch the Manitoba Road Network 2024 plus the 2023 winter roads, which the
 * 2024 release dropped. Each has fewer than 2,000 features, but this still
 * uses the shared paginator so a future republish can grow without silently
 * truncating the overlay. Either fetch failing fails the overlay, rather than
 * caching a map with one of the two missing.
 */
export async function fetchManitobaHighways() {
  const cacheKey = 'mb_road_network_2024_wr2023_v1';
  const cached = await readCache(cacheKey, MUNI_BOUNDARIES_TTL_MS);
  if (cached) return cached;
  const params = {
    returnGeometry: 'true',
    outSR: '4326',
    geometryPrecision: '5',
    returnZ: 'false',
    returnM: 'false',
    f: 'geojson',
  };
  const [highways, winterRoads] = await Promise.all([
    fetchAllPages(MB_ROAD_NETWORK_URL, {
      ...params, where: '1=1', outFields: 'RteType,RteName,Road_Number_Signed',
    }, 10000),
    fetchAllPages(MB_WINTER_ROADS_URL, {
      ...params, where: WINTER_ROADS_WHERE, outFields: 'RteType,RteName',
    }, 10000),
  ]);
  const fc = mergeRoadNetworks(highways, winterRoads);
  await writeCache(cacheKey, fc);
  return fc;
}

/**
 * Fetch every Roll_Entry parcel in a municipality. Used by the "Show All
 * Parcels in Muni" toggle so the user can see the muni's full parcel
 * fabric in grey behind their search results. No-op without a
 * municipality (would otherwise pull 437k+ province-wide).
 *
 * Returned features carry the same lightweight property set the table
 * uses, so a row-level lookup off this overlay is possible later.
 *
 * Cached per-muni in sessionStorage; the cap (50,000) is a defensive
 * upper bound — the largest single MB muni outside Winnipeg has ~30k
 * parcels.
 */
/**
 * Every row of a query, pages fetched several at a time: a count first, then
 * the pages by offset. fetchAllPages walks them one after another, which is
 * what made a big municipality's roll list slow. Same stable OBJECTID order.
 * Throws when the count exceeds `cap`.
 */
async function fetchAllPagesParallel(baseUrl, params, cap, concurrency = 4) {
  const ordered = { ...params, orderByFields: params.orderByFields || 'OBJECTID ASC' };
  const counted = await fetchPage(baseUrl, { ...params, returnCountOnly: 'true', f: 'json' });
  const total = Number(counted?.count);
  if (!Number.isFinite(total)) throw new Error('ArcGIS count query returned no count');
  if (total > cap) throw new Error(`query matched ${total} rows, over the ${cap} cap`);
  const offsets = [];
  for (let o = 0; o < total; o += PAGE_SIZE) offsets.push(o);
  const pages = new Array(offsets.length);
  let next = 0;
  async function worker() {
    while (next < offsets.length) {
      const i = next++;
      const fc = await fetchPage(baseUrl, {
        ...ordered,
        resultOffset: String(offsets[i]),
        resultRecordCount: String(PAGE_SIZE),
      });
      pages[i] = fc.features || [];
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, offsets.length) }, worker));
  const features = pages.flat();
  if (features.length < total) throw new Error(`query returned ${features.length} of ${total} rows`);
  return features;
}

/**
 * Drawn area search, step one (Jason, 2026-12-17: "make the drawn area search
 * faster"): the parcels that touch the drawn shapes, by municipality and
 * roll, with the same fields and geometry a roll lookup returns. The sales
 * load then looks up only the sales that can land inside, and takes these
 * parcels as they are instead of asking for them again — where a small
 * circle in Brandon used to look up 5,000+ rolls in 100 chunked queries.
 *
 * Returns null in snapshot mode: the per-muni shard lookup is already one
 * fetch, so there is nothing to save. Throws on a failed or over-large
 * query; the caller then loads the slow way.
 *
 * @param {object[]} polygons GeoJSON Polygon geometries, lng/lat
 * @returns {Promise<Map<string, Map<string, object[]>>|null>}
 *   Muni_Name_With_Typ → canonical roll → its features inside the area
 */
export async function parcelsTouchingPolygons(polygons) {
  if (rollEntrySnapshot) return null;
  const out = new Map();
  const seen = new Set();
  for (const poly of polygons || []) {
    const esri = polygonToEsriGeometry({ geometry: poly });
    if (!esri) continue;
    const features = await fetchAllPagesParallel(ROLL_URL, {
      where: '1=1',
      geometry: JSON.stringify(esri),
      geometryType: 'esriGeometryPolygon',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: PARCEL_OUTFIELDS,
      returnGeometry: 'true',
      outSR: '4326',
      f: 'geojson',
    }, 100000);
    for (const f of features) {
      const p = f.properties || {};
      const muni = p.Muni_Name_With_Typ;
      const roll = canonicalRoll(p.Roll_No_Txt);
      if (!muni || !roll) continue;
      const key = p.OBJECTID != null ? `oid:${p.OBJECTID}` : `${muni}|${roll}`;
      if (seen.has(key)) continue;   // two shapes can share a parcel
      seen.add(key);
      if (!out.has(muni)) out.set(muni, new Map());
      const byRoll = out.get(muni);
      if (!byRoll.has(roll)) byRoll.set(roll, []);
      byRoll.get(roll).push(f);
    }
  }
  return out;
}

/**
 * Every roll Roll_Entry has in one municipality and how many polygons it is
 * mapped as, rolls only (no geometry). The drawn area search uses it to tell
 * a roll outside the area from one the map has not got (retired, or not yet
 * mapped), which must still go through the history and approximate-pin
 * lookups — and to spot a roll only partly inside, whose other polygons the
 * area query did not return.
 *
 * @param {string} municipality Muni_Name_With_Typ
 * @returns {Promise<Map<string, number>>} canonical roll → polygon count
 */
export async function currentRollsInMunicipality(municipality) {
  const features = await fetchAllPagesParallel(ROLL_URL, {
    where: `Muni_Name_With_Typ = '${escapeSql(municipality)}'`,
    outFields: 'OBJECTID,Roll_No_Txt',
    returnGeometry: 'false',
    f: 'json',
  }, 200000);
  const out = new Map();
  for (const f of features) {
    const roll = canonicalRoll((f.attributes || f.properties || {}).Roll_No_Txt);
    if (roll) out.set(roll, (out.get(roll) || 0) + 1);
  }
  return out;
}

export async function fetchAllParcelsInMunicipality(municipality) {
  if (rollEntrySnapshot) return fetchAllParcelsInMunicipalityFromSnapshot(municipality);
  if (!municipality) return makeEmptyFc();
  // v5: dedupe pass by OBJECTID after pagination so the same Roll
  // Layer label can't render multiple times for the same feature when
  // an upstream cache (or transient ArcGIS pagination glitch) emitted
  // a duplicate row. Reported case: roll 187640 in DE SALABERRY (RM)
  // rendering its label 6× on a single polygon.
  // v6: polygon acreage on the ellipsoid (lib/measuredShape.js); v5 holds
  // figures about 0.34% small.
  // v4: per-feature _civicAddress stamping (civicAddressOrEmpty()
  // distills Property_Address down to actual addresses or '' for
  // the new muni-parcels-civic-label symbol layer). v3 entries
  // don't carry the field — so a cached v3 response would render
  // zero civic labels until a manual cache bust.
  // v3: _acres prefers Roll_Entry's Frontage_or_Area when the
  // assessor recorded an actual area (vs frontage feet); falls back
  // to turf-area on the polygon when the field is in feet or
  // missing.
  const cacheKey = `mb_muni_parcels_v6_${municipality}`;
  const cached = await readCache(cacheKey);
  if (cached) return cached;
  // Pull the same lightweight property set the table uses minus the
  // overlay-derived columns (zoning/dev-plan come from spatial joins, not
  // Roll_Entry). This keeps hover popups informative without ballooning
  // the wire size: a ~30k-parcel rural muni at this output is ~6-10 MB.
  const fc = await fetchAllPages(ROLL_URL, {
    where: `Muni_Name_With_Typ = '${escapeSql(municipality)}'`,
    outFields: 'OBJECTID,Roll_No_Txt,Property_Address,Muni_Name_With_Typ,Asmt_Roll,Dwelling_Units,Frontage_or_Area,Total_Value,Asmt_Rpt_Url',
    returnGeometry: 'true',
    outSR: '4326',
    f: 'geojson',
  }, 50000);
  // OBJECTID dedupe (defensive — see v5 comment above). Drops any
  // accidentally-paginated dups, falling back to a Roll_No_Txt+Address
  // composite key if OBJECTID is missing on a particular feature.
  const seenIds = new Set();
  fc.features = (fc.features || []).filter((f) => {
    const oid = f.properties?.OBJECTID;
    const key = oid != null
      ? `oid:${oid}`
      : `roll:${f.properties?.Roll_No_Txt || ''}|${f.properties?.Property_Address || ''}`;
    if (seenIds.has(key)) return false;
    seenIds.add(key);
    return true;
  });
  // Stamp acreage onto each feature so the hover popup can show Land Size
  // without recomputing. Resolution goes through the shared resolver so this
  // path applies the same nominal-roll guard and roll-vs-polygon cross-check
  // as the results grid — before, a crown parcel could read "0.01 ac" here
  // and "357 ac" in the grid because only the grid ran the guard.
  for (const f of fc.features || []) {
    const rollAcres = acresFromFrontageField(f.properties?.Frontage_or_Area);
    let geomAcres = null;
    try {
      const ac = featureAcres(f);
      if (Number.isFinite(ac) && ac > 0) geomAcres = ac;
    } catch { /* topology errors — leave geometry out of the decision */ }
    const resolved = resolveParcelAcres(rollAcres, geomAcres);
    if (resolved.acres != null) {
      f.properties._acres = resolved.acres;
      f.properties._acresSource = resolved.source;
      if (resolved.rollNominal) {
        f.properties._acresRollNominal = true;
        f.properties._rollNominalAcres = resolved.rollValue;
      }
      if (resolved.areaMismatch) {
        f.properties._acresMismatch = true;
        f.properties._acresVariancePct = resolved.variancePct;
        f.properties._acresGeomValue = resolved.geomValue;
      }
    }
    // Pre-strip the .000 sub from Roll_No_Txt for display contexts
    // (the muni-parcels-label paint expression in map.js reads
    // _rollDisplay). Keeps the raw Roll_No_Txt around for search
    // and join keys; this is purely cosmetic.
    const rd = rollDisplay(f.properties?.Roll_No_Txt);
    if (rd !== null) f.properties._rollDisplay = rd;
    // Civic-address pass: Property_Address is a hybrid field — for
    // urban / serviced parcels it holds an actual civic address
    // ("60 SILVERSIDE DR"); for rural / unimproved / legal-description-
    // only entries it holds non-address content like "DESC NE34-2-4W",
    // "1--24134", "NE34-2-4W", or "DESC 8-7-32457". The
    // muni-parcels-civic-label symbol layer reads _civicAddress and
    // skips any feature whose value is empty, so this lets non-address
    // entries silently drop out of the on-map civic labels while
    // staying available in the hover popup as Property_Address.
    f.properties._civicAddress = civicAddressOrEmpty(f.properties?.Property_Address);
  }
  // Don't cache the truncated flag; if a giant muni hit the cap, we want
  // the user to know each session.
  await writeCache(cacheKey, fc);
  return fc;
}

/**
 * Build a Map<StationNum, AADT> from a Traffic Flow FC. When a station has
 * multiple flow segments (different directions / sections of the same
 * highway), keep the maximum AADT — that's the most useful single number
 * for "how busy is the road this station counts." Used to inline AADT
 * into the station popup without needing a per-station network call.
 */
export function buildAadtIndex(trafficFlowFc) {
  const map = new Map();
  for (const f of trafficFlowFc.features || []) {
    const p = f.properties || {};
    const sn = p.StationNum;
    const aadt = currentAadt(p);
    if (sn == null || aadt == null) continue;
    const prev = map.get(sn);
    if (prev == null || aadt > prev) map.set(sn, aadt);
  }
  return map;
}

/**
 * Minimal RFC-4180 CSV parser. Handles quoted fields with embedded commas,
 * escaped double-quotes ("") inside quoted fields, and CRLF or LF line
 * endings. Sufficient for the cs-data.csv format; we don't need a general
 * dependency for one well-formed file.
 */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else { inQuotes = false; }
      } else {
        field += c;
      }
    } else {
      if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field); field = '';
      } else if (c === '\n') {
        row.push(field); field = '';
        rows.push(row); row = [];
      } else if (c === '\r') {
        // CR alone or CRLF — wait for LF; if next isn't LF, treat as line end.
        if (text[i + 1] !== '\n') {
          row.push(field); field = '';
          rows.push(row); row = [];
        }
      } else {
        field += c;
      }
    }
  }
  // Final field/row if file doesn't end with newline.
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Build a where clause that constrains an overlay-layer distinct-values
 * query to a particular municipality. Roll_Entry stores muni names as
 * "STONEWALL (TOWN)" (Muni_Name_With_Typ) but the overlay layers store
 * the bare name "STONEWALL" in MUNI_NAME — strip the trailing typed
 * suffix so the muni filter works across all three datasets.
 */
function municipalityToWhere(muni, valueField) {
  const baseValue = `${valueField} IS NOT NULL`;
  if (!muni) return baseValue;
  // Reuse the same dot-variant clause the layer fetcher uses so the
  // category dropdown and the per-muni overlay fetch agree on what
  // matches. Without this, the dropdown finds the right zones but
  // the layer query returns zero polygons for "St."-prefix munis.
  return `${baseValue} AND ${muniNameMatchClause(muni)}`;
}

// ---------- Internals ----------

/**
 * Resolve overlay-side filters (category, "changed") to a list of parcel
 * OBJECTIDs in Roll_Entry. Each matching overlay polygon's geometry is
 * sent back to Roll_Entry as a spatial query envelope — we union the
 * per-overlay parcel hits and dedupe by OBJECTID. Multiple filters AND
 * together: a parcel must intersect at least one polygon from each
 * active overlay query.
 *
 * The "changed" predicates capture amendment history:
 *   zoning-changed   : ZBL_A IS NOT NULL AND ZBL_A <> ZBL  OR
 *                      AMENDMENT_DESCRIPTION IS NOT NULL
 *   dev-plan-changed : DPA_BYLAW IS NOT NULL AND DPA_BYLAW <> DP_BYLAW
 *
 * `municipality`, when present, is also pushed into each overlay query
 * (UPPER(MUNI_NAME) = bare-name) so a province-wide "show changes" sweep
 * doesn't fan out to ~3K polygons across the whole map. Without that
 * bound the filter still works but pagination + spatial join time can
 * stretch to 30+ seconds.
 *
 * Returns null if no overlay filters are set; an array of OBJECTIDs
 * otherwise (which may be empty).
 */
async function resolveOverlayFilter({ zoneCategory, devPlanCategory, zoningChanged, devPlanChanged, tileDrainageOnly, irrigationOnly, municipality }) {
  const overlayQueries = [];
  // The water-rights filters resolve to their own OBJECTID sets rather
  // than joining `overlayQueries`: their polygons come from a different
  // service (WALLAS, see wallas.js) that shares no WHERE-clause
  // vocabulary with the zoning / dev-plan layers, and they're already in
  // hand as GeoJSON rather than fetched here.
  //
  // Run in parallel — with both ticked these are two independent walks of
  // Roll_Entry, and sequencing them would double the wait for no reason.
  const [tileOidSet, irrigationOidSet] = await Promise.all([
    tileDrainageOnly ? resolveTileDrainageOids(municipality) : null,
    irrigationOnly ? resolveIrrigationOids(municipality) : null,
  ]);
  // An explicit empty set is a real answer — "nothing licensed in scope" —
  // and must short-circuit to zero results rather than fall through to an
  // unfiltered query.
  if (tileOidSet !== null && tileOidSet.size === 0) return [];
  if (irrigationOidSet !== null && irrigationOidSet.size === 0) return [];

  // Zoning-side queries — category and "changed" can both fire and they
  // narrow the same overlay layer, so they AND together within one query.
  const zoningClauses = [];
  if (zoneCategory)   zoningClauses.push(`ZONE_CATEGORY = '${escapeSql(zoneCategory)}'`);
  // The source rows in this layer have several "this is really null"
  // representations: actual NULL, '' (empty), ' ' (single-space, ~385
  // rows), and the literal string '<Null>' (Esri's stringified-null).
  // ArcGIS Online's SQL92 dialect doesn't expose TRIM(), so we list the
  // known sentinels explicitly. Same exclusion applies to ZBL_A.
  const NOT_REAL_VALUE = (col) =>
    `(${col} IS NOT NULL AND ${col} <> '' AND ${col} <> ' ' AND ${col} <> '<Null>')`;
  if (zoningChanged)  zoningClauses.push(
    `((${NOT_REAL_VALUE('ZBL_A')} AND ZBL_A <> ZBL) OR ${NOT_REAL_VALUE('AMENDMENT_DESCRIPTION')})`
  );
  if (zoningClauses.length > 0) {
    overlayQueries.push({ url: ZONING_URL, clauses: zoningClauses });
  }

  // Dev-plan-side queries — same structure.
  const devClauses = [];
  if (devPlanCategory) devClauses.push(`DES_CATEGORY = '${escapeSql(devPlanCategory)}'`);
  // Same null-sentinel handling as the zoning side: '', ' ', '<Null>'
  // are all "really null" in this dataset.
  if (devPlanChanged)  devClauses.push(
    `(DPA_BYLAW IS NOT NULL AND DPA_BYLAW <> '' AND DPA_BYLAW <> ' ' AND DPA_BYLAW <> '<Null>' AND DPA_BYLAW <> DP_BYLAW)`
  );
  if (devClauses.length > 0) {
    overlayQueries.push({ url: DEVPLAN_URL, clauses: devClauses });
  }

  // Water-rights filters only, with no zoning / dev-plan narrowing
  // alongside them. Both ticked means both must hold.
  if (overlayQueries.length === 0) {
    const sets = [tileOidSet, irrigationOidSet].filter((s) => s !== null);
    if (sets.length === 0) return null;
    return [...intersectSets(sets)];
  }

  // Add the muni narrowing to each overlay query when set. Roll Entry's
  // Muni_Name_With_Typ ("STONEWALL (TOWN)") differs from the overlay
  // layers' MUNI_NAME ("Stonewall") — and some overlay-side names
  // carry inconsistent dots on "St"/"Ste" abbreviations. muniNameMatchClause
  // handles both differences via a UPPER(MUNI_NAME) IN-list.
  const muniClause = municipality ? muniNameMatchClause(municipality) : null;

  const overlayFcs = await Promise.all(
    overlayQueries.map(async ({ url, clauses }) => {
      const all = [...clauses];
      if (muniClause) all.push(muniClause);
      return fetchAllPages(url, {
        where: all.join(' AND '),
        outFields: 'OBJECTID',
        returnGeometry: 'true',
        outSR: '4326',
        f: 'geojson',
      }, 20000);
    })
  );

  // For each overlay set, find Roll_Entry OBJECTIDs that actually
  // intersect the overlay polygon (not just its envelope), via per-overlay
  // queries. Two important changes vs. the earlier version:
  //   1. We send the overlay polygon geometry itself (not its envelope)
  //      so ArcGIS's spatialRel=esriSpatialRelIntersects gives a true
  //      geometric intersection — no bbox false positives that previously
  //      pulled in parcels outside the polygon.
  //   2. We paginate via fetchAllPages instead of a single fetchPage,
  //      since a large polygon can match well past the 2000-row page cap
  //      and silently drop matches.
  const oidSets = await Promise.all(
    overlayFcs.map(async (fc) => {
      const results = await runParallelBatched(
        fc.features,
        SPATIAL_CONCURRENCY,
        async (overlay) => {
          const esriGeom = polygonToEsriGeometry(overlay);
          if (!esriGeom) return [];
          const oidFc = await fetchAllPages(ROLL_URL, {
            where: '1=1',
            geometry: JSON.stringify(esriGeom),
            geometryType: 'esriGeometryPolygon',
            inSR: '4326',
            spatialRel: 'esriSpatialRelIntersects',
            outFields: 'OBJECTID',
            returnGeometry: 'false',
            f: 'json',
          }, 100000);
          return (oidFc.features || [])
            .map((f) => f.attributes?.OBJECTID ?? f.properties?.OBJECTID)
            .filter((v) => v != null);
        }
      );
      return new Set(results.flat());
    })
  );

  // AND the sets together — a parcel only qualifies if it intersects every
  // category filter the user set. The water-rights filters join the same
  // AND: a parcel has to satisfy them *and* the zoning / dev-plan
  // narrowing.
  if (tileOidSet !== null) oidSets.push(tileOidSet);
  if (irrigationOidSet !== null) oidSets.push(irrigationOidSet);
  return [...intersectSets(oidSets)];
}

/** Intersection of an array of Sets. Empty array → empty Set, so callers
 *  never have to special-case "no filters resolved". */
function intersectSets(sets) {
  let out = null;
  for (const set of sets) {
    if (out === null) {
      out = set;
      continue;
    }
    const next = new Set();
    for (const v of out) if (set.has(v)) next.add(v);
    out = next;
  }
  return out ?? new Set();
}

/** Roll_Entry OBJECTIDs covered by a licensed tile-drainage area. */
async function resolveTileDrainageOids(municipality) {
  return resolveWallasOids(fetchTileDrainageAreas, municipality, 'tile-drainage');
}

/**
 * Roll_Entry OBJECTIDs covered by a licensed irrigation POINT OF USE.
 *
 * Points of diversion are excluded on purpose. A diversion is an intake
 * or a well — water is taken from there, not applied to it — so it says
 * nothing about whether a parcel is irrigated, and the Irrigation column
 * doesn't report it either. Including them here would hand back parcels
 * that the column then labels "No record", which is precisely the
 * filter/column disagreement worth avoiding.
 *
 * It also halves the work: ~2,500 points of use province-wide instead of
 * ~5,300 footprints across both kinds.
 */
async function resolveIrrigationOids(municipality) {
  return resolveWallasOids(fetchIrrigationPointsOfUse, municipality, 'irrigation');
}

/** The point-of-use half of the cached irrigation collection. Shares the
 *  single cached fetch — wallas.js tags each feature with `_wallasKind`
 *  precisely so the two can be separated without a second round-trip. */
async function fetchIrrigationPointsOfUse() {
  const fc = await fetchIrrigationLicences();
  if (!fc || fc._failed) return fc;
  return {
    type: 'FeatureCollection',
    features: (fc.features || []).filter((f) => f.properties?._wallasKind === 'use'),
  };
}

/**
 * Roll_Entry OBJECTIDs intersecting a set of WALLAS footprints, as a Set.
 *
 * Why this isn't a client-side post-filter: 122 of Manitoba's 186 munis
 * hold more parcels than MAX_RESULTS, so filtering the returned page
 * would hide matches behind the row cap — the same trap civicNumberClause
 * exists to avoid. Resolving to OBJECTIDs first means the cap applies to
 * the already-filtered set.
 *
 * The cost driver is one spatial query per footprint, so the polygon set
 * gets narrowed first. With a municipality selected we ask Roll_Entry for
 * that muni's extent (one cheap returnExtentOnly request) and drop every
 * footprint outside it — taking ~1,580 tile / ~6,000 irrigation polygons
 * province-wide down to tens or low hundreds. Without a municipality
 * there's nothing to narrow by and all of them run; that's slow but
 * correct, and both tips steer the user to pick a muni first.
 *
 * @param {Function} fetchFc   the wallas.js fetcher for this layer
 * @param {string} municipality  Muni_Name_With_Typ, or '' for province-wide
 * @param {string} label       used in the unreachable-service message
 */
async function resolveWallasOids(fetchFc, municipality, label) {
  const fc = await fetchFc();
  // A failed WALLAS fetch is not the same as "nothing licensed anywhere".
  // Returning an empty set would silently produce zero results and read as
  // a confident answer, so surface it instead.
  if (fc?._failed) {
    throw new Error(`Water Rights Licensing (WALLAS) is unreachable — ${label} filter unavailable.`);
  }
  let footprints = fc?.features || [];
  if (footprints.length === 0) return new Set();

  if (municipality) {
    const extent = await fetchMuniExtent(municipality);
    if (extent) {
      footprints = footprints.filter((f) => {
        let b;
        try { b = bbox(f); } catch { return false; }
        return bboxesOverlap(b, extent);
      });
    }
  }
  if (footprints.length === 0) return new Set();

  const muniClause = municipality
    ? `Muni_Name_With_Typ = '${escapeSql(municipality)}'`
    : '1=1';
  // Footprints go out in batches as one multi-ring polygon each — see
  // polygonsToEsriGeometry. One request per footprint is what made this
  // filter slow enough to feel broken on an irrigation-heavy muni.
  const batches = [];
  for (let i = 0; i < footprints.length; i += WALLAS_FILTER_BATCH_SIZE) {
    batches.push(footprints.slice(i, i + WALLAS_FILTER_BATCH_SIZE));
  }
  const results = await runParallelBatched(batches, SPATIAL_CONCURRENCY, async (batch) => {
    const esriGeom = polygonsToEsriGeometry(batch);
    if (!esriGeom) return [];
    const oidFc = await fetchAllPages(ROLL_URL, {
      where: muniClause,
      geometry: JSON.stringify(esriGeom),
      geometryType: 'esriGeometryPolygon',
      inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: 'OBJECTID',
      returnGeometry: 'false',
      f: 'json',
    }, 100000);
    return (oidFc.features || [])
      .map((f) => f.attributes?.OBJECTID ?? f.properties?.OBJECTID)
      .filter((v) => v != null);
  });
  return new Set(results.flat());
}

/**
 * Bounding box of every Roll_Entry parcel in one municipality, as
 * [minLon, minLat, maxLon, maxLat]. One returnExtentOnly request — the
 * service computes it server-side, so nothing but the box comes back.
 * Cached for a week: a municipality's footprint only changes on
 * amalgamation. Returns null on failure so callers degrade to "no
 * narrowing" rather than to "no results".
 */
async function fetchMuniExtent(municipality) {
  const cacheKey = `mb_muni_extent_${String(municipality).toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_v1`;
  const cached = await readCache(cacheKey, CACHE_TTL_MS);
  if (Array.isArray(cached) && cached.length === 4) return cached;
  try {
    const usp = new URLSearchParams({
      where: `Muni_Name_With_Typ = '${escapeSql(municipality)}'`,
      returnExtentOnly: 'true',
      outSR: '4326',
      f: 'json',
    });
    const res = await fetch(`${ROLL_URL}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: usp.toString(),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const e = json?.extent;
    if (!e) return null;
    const box = [e.xmin, e.ymin, e.xmax, e.ymax];
    if (!box.every(Number.isFinite)) return null;
    await writeCache(cacheKey, box);
    return box;
  } catch {
    return null;
  }
}

/**
 * Per-parcel envelope query against `baseUrl`. Concurrency-capped, deduped
 * by OBJECTID. Returns a single GeoJSON FeatureCollection.
 */
async function fetchSpatialOverlap(baseUrl, parcelFc, { outFields }) {
  if (!parcelFc.features.length) return makeEmptyFc({ truncated: false });

  // runParallelBatched turns a failed query into [], which reads as "no zoning
  // here". `_failed` lets a caller tell the two apart.
  let failed = 0;
  const batches = await runParallelBatched(
    parcelFc.features,
    SPATIAL_CONCURRENCY,
    async (parcel) => {
      const env = featureEnvelope(parcel);
      if (!env) return [];
      const fc = await fetchAllPages(baseUrl, {
        where: '1=1',
        geometry: JSON.stringify(env),
        geometryType: 'esriGeometryEnvelope',
        inSR: '4326',
        spatialRel: 'esriSpatialRelIntersects',
        outFields,
        returnGeometry: 'true',
        outSR: '4326',
        f: 'geojson',
      }, 5000).catch((err) => { failed += 1; throw err; });
      return fc.features;
    }
  );

  const seen = new Set();
  const features = [];
  for (const f of batches.flat()) {
    const oid = f.properties?.OBJECTID;
    if (oid != null && seen.has(oid)) continue;
    if (oid != null) seen.add(oid);
    features.push(f);
  }
  return { type: 'FeatureCollection', features, _failed: failed };
}

/**
 * Drive an async fn across `items` with a concurrency cap. Resolves to an
 * array of results in input order. A single failing item degrades to []
 * for that slot — a bad parcel never aborts the whole batch.
 */
async function runParallelBatched(items, concurrency, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  async function worker() {
    while (true) {
      const i = nextIdx++;
      if (i >= items.length) return;
      try {
        results[i] = await fn(items[i]);
      } catch (err) {
        console.warn('batched fn failed at index', i, err);
        results[i] = [];
      }
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Fetch a provably complete FeatureServer result set.
 *
 * ArcGIS caps normal feature responses at maxRecordCount, but its ID-only
 * query returns the full matching OBJECTID set. Capture that set first, fetch
 * those exact IDs in server-sized batches, then verify that every requested
 * ID arrived exactly once. Callers may safely cache the result only after this
 * function returns; any partial or inconsistent response throws instead of
 * becoming plausible-looking missing data.
 */
export async function fetchCompleteFeatureSet(baseUrl, params, label = 'ArcGIS dataset') {
  const idParams = {
    ...params,
    returnIdsOnly: 'true',
    returnGeometry: 'false',
    f: 'json',
  };
  delete idParams.outFields;
  delete idParams.outSR;
  delete idParams.orderByFields;
  delete idParams.resultOffset;
  delete idParams.resultRecordCount;
  delete idParams.objectIds;

  const idResponse = await fetchPage(baseUrl, idParams);
  if (!Array.isArray(idResponse?.objectIds)) {
    throw new Error(`${label} did not return an OBJECTID list; refusing an unverifiable load.`);
  }

  const objectIdFieldName = idResponse.objectIdFieldName || 'OBJECTID';
  const ids = idResponse.objectIds.slice().sort((a, b) => {
    const na = Number(a);
    const nb = Number(b);
    return Number.isFinite(na) && Number.isFinite(nb)
      ? na - nb
      : String(a).localeCompare(String(b));
  });
  const expected = new Set(ids.map((id) => String(id)));
  if (expected.size !== ids.length) {
    throw new Error(`${label} returned duplicate OBJECTIDs; refusing an unverifiable load.`);
  }
  if (ids.length === 0) {
    return {
      type: 'FeatureCollection',
      features: [],
      _truncated: false,
      _expectedCount: 0,
    };
  }

  const features = [];
  for (let i = 0; i < ids.length; i += PAGE_SIZE) {
    const chunk = ids.slice(i, i + PAGE_SIZE);
    const batchParams = {
      ...params,
      where: '1=1',
      objectIds: chunk.join(','),
      orderByFields: `${objectIdFieldName} ASC`,
    };
    // The ID snapshot already expresses the spatial filter. Omitting the
    // municipal boundary from each batch keeps POST bodies smaller and avoids
    // a layer edit between requests changing which features qualify.
    delete batchParams.geometry;
    delete batchParams.geometryType;
    delete batchParams.inSR;
    delete batchParams.spatialRel;
    delete batchParams.returnIdsOnly;
    delete batchParams.resultOffset;
    delete batchParams.resultRecordCount;
    const fc = await fetchPage(baseUrl, batchParams);
    features.push(...(fc?.features || []));
  }

  const received = new Set();
  const unexpected = [];
  for (const feature of features) {
    const properties = feature?.properties || feature?.attributes || {};
    let oid = properties[objectIdFieldName];
    if (oid == null) {
      const actualKey = Object.keys(properties).find(
        (key) => key.toLowerCase() === objectIdFieldName.toLowerCase(),
      );
      if (actualKey) oid = properties[actualKey];
    }
    const key = oid == null ? '' : String(oid);
    if (!key || !expected.has(key) || received.has(key)) unexpected.push(key || '(missing)');
    else received.add(key);
  }
  const missing = ids.filter((id) => !received.has(String(id)));
  if (missing.length > 0 || unexpected.length > 0 || features.length !== ids.length) {
    const detail = [
      missing.length ? `${missing.length} missing` : '',
      unexpected.length ? `${unexpected.length} unexpected/duplicate` : '',
    ].filter(Boolean).join(', ');
    throw new Error(
      `${label} was incomplete (${features.length}/${ids.length} polygons; ${detail || 'count mismatch'}). `
      + 'Nothing was cached; retry the load.',
    );
  }

  return {
    type: 'FeatureCollection',
    features,
    _truncated: false,
    _expectedCount: ids.length,
  };
}

/**
 * Whether the service says a response is not the full set. With f=geojson
 * ArcGIS Online puts the flag under `properties`; f=json has it at the top.
 */
function exceededTransferLimit(fc) {
  return fc?.exceededTransferLimit === true || fc?.properties?.exceededTransferLimit === true;
}

/**
 * Walk through `resultOffset`-paginated query results and concatenate. The
 * service caps each page at 2000 (we ask for the page size verbatim). We
 * stop early when the cumulative count hits `cap` or when a page returns
 * fewer features than requested without the service flagging more.
 *
 * Sets `_truncated: true` on the returned collection if `cap` was reached
 * (or the service stopped sending) before it ran out of features — UI
 * surfaces this so the user can refine.
 */
async function fetchAllPages(baseUrl, params, cap) {
  const all = [];
  let truncated = false;
  // ArcGIS REST best-practice: when paginating via resultOffset/
  // resultRecordCount the service does NOT guarantee a stable row
  // order across requests unless orderByFields is specified. Without
  // it, two consecutive page fetches can return overlapping or missing
  // rows — which surfaces as silent dups (e.g. the same parcel label
  // rendered multiple times on the Roll Layer) or silent gaps. Caller-
  // supplied orderByFields wins so query-specific ordering still works.
  const pagedParams = params.orderByFields
    ? params
    : { ...params, orderByFields: 'OBJECTID ASC' };
  let offset = 0;
  while (offset < cap) {
    const page = Math.min(PAGE_SIZE, cap - offset);
    const fc = await fetchPage(baseUrl, {
      ...pagedParams,
      resultOffset: String(offset),
      resultRecordCount: String(page),
    });
    const feats = fc.features || [];
    const serviceHasMore = exceededTransferLimit(fc);
    all.push(...feats);
    // Advance by what arrived, not by what was asked for: a layer whose
    // maxRecordCount is below PAGE_SIZE answers with a short page.
    offset += feats.length;
    if (feats.length === 0) {
      // Nothing more is coming. If the service still says there is more,
      // the result is incomplete and must say so.
      truncated = serviceHasMore;
      break;
    }
    // A short page is the last one, unless the service says otherwise.
    if (feats.length < page && !serviceHasMore) break;
    // At the cap, a full page also implies "probably more": the flag is
    // inconsistent across hosted services, and a dataset ending exactly at
    // the cap is rare. Mark it so the UI surfaces it.
    if (offset >= cap) truncated = true;
  }
  return {
    type: 'FeatureCollection',
    features: all,
    _truncated: truncated,
  };
}

async function fetchPage(baseUrl, params) {
  // ArcGIS REST expects POST for long queries (the geometry param can push
  // a URL past common 8 KB length limits). POST works for everything
  // including small queries, so we use it unconditionally.
  //
  // Rate-limit handling: Esri's hosted FeatureServer caps requests at
  // 6000 request-units / minute. A heavy session (multi-muni Roll
  // Layer + Zoning + DevPlan + MASC + assessment-index warm-up + the
  // bulk sales-CSV query) can blow past that and the server returns
  // either HTTP 429 OR a 200 OK with {error:{code:429}} body. Without
  // explicit handling, the caller's silent try/catch (in
  // handleSalesUpload's per-muni fetch loop) turned a transient
  // rate-limit into "all records unmatched" with no signal to the
  // user. We now retry up to 3 times with exponential backoff,
  // honouring the Retry-After header when present.
  const usp = new URLSearchParams(params);
  const body = usp.toString();
  const MAX_ATTEMPTS = 3;
  let lastErr = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let res;
    try {
      res = await fetch(`${baseUrl}/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        // Hard ceiling per attempt — without it a stalled upstream holds
        // the request open for the browser default (~2 min per attempt)
        // with no signal to the user. A timed-out attempt falls into the
        // catch below and retries like any other network error.
        signal: fetchTimeoutSignal(FETCH_TIMEOUT_MS),
      });
    } catch (e) {
      const timedOut = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
      lastErr = timedOut
        ? new Error(`ArcGIS request timed out after ${FETCH_TIMEOUT_MS / 1000}s`)
        : e;
      // Network/timeout error — short backoff then retry.
      if (attempt < MAX_ATTEMPTS - 1) { await sleep(500 * (attempt + 1)); continue; }
      throw lastErr;
    }
    // 429 on the HTTP layer — back off then retry.
    if (res.status === 429) {
      const retryAfter = parseInt(res.headers.get('Retry-After') || '', 10);
      // Honour Retry-After but cap it — a malformed or hostile header
      // shouldn't be able to park the UI for minutes between attempts.
      const waitMs = Number.isFinite(retryAfter)
        ? Math.min(Math.max(retryAfter, 0) * 1000, RETRY_AFTER_CAP_MS)
        : 2000 * (attempt + 1);
      lastErr = new Error(`ArcGIS rate-limited (429); retrying after ${waitMs}ms`);
      if (attempt < MAX_ATTEMPTS - 1) { await sleep(waitMs); continue; }
      throw new Error(`ArcGIS service is rate-limited (HTTP 429). Retried ${MAX_ATTEMPTS}× without success. Wait a minute and re-upload.`);
    }
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`ArcGIS ${res.status}: ${text.slice(0, 200)}`);
    }
    const json = await res.json();
    // ArcGIS REST sometimes returns 200 OK with an `error` body. Code
    // 429 here is the "request quota exceeded" form — same backoff.
    if (json && json.error) {
      if (json.error.code === 429) {
        const waitMs = 2000 * (attempt + 1);
        lastErr = new Error(`ArcGIS rate-limited (200/error 429); retrying after ${waitMs}ms`);
        if (attempt < MAX_ATTEMPTS - 1) { await sleep(waitMs); continue; }
        throw new Error(`ArcGIS service is rate-limited (quota exceeded). Retried ${MAX_ATTEMPTS}× without success. Wait a minute and re-upload.`);
      }
      throw new Error(`ArcGIS error ${json.error.code}: ${json.error.message}`);
    }
    return json;
  }
  // Unreachable in practice (every loop iteration either returns or
  // throws), but keeps the type checker / linter happy.
  throw lastErr || new Error('ArcGIS fetch failed after retries');
}

/** Tiny promise-based sleep helper for the retry/backoff path. */
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/** Per-attempt fetch timeout (ms) for ArcGIS queries. */
const FETCH_TIMEOUT_MS = 60_000;
/** Ceiling on a server-supplied Retry-After wait (ms). */
const RETRY_AFTER_CAP_MS = 5_000;

// AbortSignal.timeout exists in every browser we target and in Node 18+;
// guard anyway so an exotic embedder just loses the timeout instead of
// crashing the whole query path.
function fetchTimeoutSignal(ms) {
  try { return AbortSignal.timeout(ms); } catch { return undefined; }
}

/** Timeout for the boot record-count probe (ms). */
const ROLL_ENTRY_COUNT_TIMEOUT_MS = 15_000;

// Dropdown lists (municipalities, zone / dev-plan categories) change on a
// deployment cadence, not a session one, so they are served from cache
// stale-while-revalidate:
//   - younger than FRESH: served, nothing else happens (the common case);
//   - older than FRESH but younger than STALE: served INSTANTLY, and one
//     background refresh rewrites the entry for next time;
//   - older than STALE, or never cached: the caller waits on the live
//     query, as before.
// Before this, the weekly expiry made the entry vanish, and the very next
// load blocked the municipality picker on the live query — up to three
// 60 s attempts against a provincial service that sometimes just hangs.
// The list a visitor saw last week is worth far more than that wait.
const DROPDOWN_FRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;    // refresh weekly
const DROPDOWN_STALE_TTL_MS = 180 * 24 * 60 * 60 * 1000;  // ...but keep serving for 6 months
// One in-flight background refresh per key, so a burst of callers (the
// zone-category list is re-requested per muni change) doesn't fan out.
const distinctRefreshInflight = new Map();

/**
 * Fetch every distinct value of a categorical column. Used for the muni
 * and category dropdowns. Cached in IndexedDB / localStorage per the
 * stale-while-revalidate policy above.
 *
 * @param {{ minCacheable?: number }} [opts]  a result with fewer values
 *   than `minCacheable` is returned but NOT written to cache (partial
 *   upstream publish — see MUNI_LIST_MIN_CACHEABLE).
 */
async function fetchDistinctValues(baseUrl, field, cacheKey, where = null, opts = {}) {
  if (cacheKey) {
    const hit = await readCacheEntry(cacheKey, DROPDOWN_STALE_TTL_MS);
    if (hit && Array.isArray(hit.value)) {
      if (hit.ageMs > DROPDOWN_FRESH_TTL_MS) {
        refreshDistinctValuesInBackground(baseUrl, field, cacheKey, where, opts);
      }
      return hit.value;
    }
  }
  return fetchDistinctValuesLive(baseUrl, field, cacheKey, where, opts);
}

function refreshDistinctValuesInBackground(baseUrl, field, cacheKey, where, opts) {
  if (distinctRefreshInflight.has(cacheKey)) return;
  const p = fetchDistinctValuesLive(baseUrl, field, cacheKey, where, opts)
    .catch((err) => {
      // Stale entry stays in place; the next load past FRESH tries again.
      console.warn(`Background refresh of ${cacheKey} failed (serving the cached list)`, err);
    })
    .finally(() => distinctRefreshInflight.delete(cacheKey));
  distinctRefreshInflight.set(cacheKey, p);
}

async function fetchDistinctValuesLive(baseUrl, field, cacheKey, where, opts = {}) {
  // Routed through fetchPage so these inherit its retry / backoff / timeout
  // handling. This used to be a bare fetch that threw on the FIRST non-200,
  // which made it the most fragile request in the app despite being one of
  // the most important: the municipality and zone-category dropdowns both
  // come through here, they fire at boot against two different provincial
  // services, and there is no cache to fall back on for a first-time
  // visitor. A single transient 429 or 502 was enough to leave the
  // municipality picker reading "Failed to load" for the whole session.
  const json = await fetchPage(baseUrl, {
    where: where || `${field} IS NOT NULL`,
    returnDistinctValues: 'true',
    outFields: field,
    returnGeometry: 'false',
    orderByFields: field,
    f: 'json',
  });
  const values = (json.features || [])
    .map((f) => f.attributes?.[field])
    .filter((v) => v != null && String(v).trim() !== '');
  const minCacheable = Number(opts.minCacheable) || 0;
  if (cacheKey && values.length >= minCacheable) await writeCache(cacheKey, values);
  return values;
}

// Province-published data (Roll Entry, zoning, dev-plan) doesn't change
// hour-to-hour — overnight at most. Caching for a week keeps the typical
// "what changed in this muni" workflow snappy without ever serving data
// that's meaningfully out of sync. localStorage so the cache survives
// across browser tabs / sessions; sessionStorage was the old choice and
// re-fetched on every tab restart.
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// Municipal boundaries are a stable reference layer — amalgamations
// happen on a multi-year cadence — so they get a longer 30-day TTL.
const MUNI_BOUNDARIES_TTL_MS = 30 * 24 * 60 * 60 * 1000;
// readCache / writeCache moved to ./cache.js — they're now async,
// IDB-primary with a localStorage fallback. Every call site below
// already lives in an async function and awaits accordingly.

/**
 * Build an Esri envelope object from a GeoJSON feature's bbox in 4326.
 * Returns null on failure. We don't pad — ArcGIS's intersects test is true
 * intersection, not Socrata-style containment, so the exact bbox is fine.
 */
function featureEnvelope(feature) {
  try {
    const [minLon, minLat, maxLon, maxLat] = bbox(feature);
    if (![minLon, minLat, maxLon, maxLat].every(Number.isFinite)) return null;
    return {
      xmin: minLon,
      ymin: minLat,
      xmax: maxLon,
      ymax: maxLat,
      spatialReference: { wkid: 4326 },
    };
  } catch {
    return null;
  }
}

function bboxesOverlap(a, b) {
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
}

/**
 * Convert a GeoJSON Polygon or MultiPolygon Feature to an Esri-shaped
 * polygon for `geometry=...` query params: { rings: [[...]], spatialReference }.
 * ArcGIS Online's intersects test accepts rings in either winding order,
 * so we don't reverse them. Returns null for unsupported geometries.
 */
function polygonToEsriGeometry(feature) {
  const g = feature?.geometry;
  if (!g) return null;
  let rings;
  if (g.type === 'Polygon') {
    rings = g.coordinates;
  } else if (g.type === 'MultiPolygon') {
    // Flatten all polygons' rings into one rings list — Esri's polygon
    // type accepts arbitrary ring counts (interpreted via winding rules).
    rings = [];
    for (const poly of g.coordinates) for (const ring of poly) rings.push(ring);
  } else {
    return null;
  }
  if (!rings || rings.length === 0) return null;
  return { rings, spatialReference: { wkid: 4326 } };
}

/**
 * Merge many GeoJSON polygon Features into ONE Esri polygon whose rings
 * are all the inputs' rings. Lets a single spatialRel query stand in for
 * N separate ones — the water-rights filters would otherwise fire one
 * request per licensed footprint (RM of Portage la Prairie alone has
 * hundreds of irrigation footprints, which took ~48 s end to end).
 *
 * Winding order is the catch, and it's why this can't just concatenate
 * what polygonToEsriGeometry produces. A single-polygon query tolerates
 * either direction, but Esri disambiguates a MULTI-ring polygon by
 * winding: clockwise rings are outer, counter-clockwise are holes. Merge
 * naively and some footprints silently become holes punched in their
 * neighbours. So every exterior ring is forced clockwise and every
 * interior ring counter-clockwise before merging.
 *
 * Verified against the live service: batching 20 irrigation footprints
 * returned exactly the OBJECTID set that the 20 individual queries
 * produced between them — no misses, no extras.
 */
function polygonsToEsriGeometry(features) {
  const rings = [];
  for (const feature of features) {
    const g = feature?.geometry;
    if (!g) continue;
    const polygons = g.type === 'Polygon' ? [g.coordinates]
      : g.type === 'MultiPolygon' ? g.coordinates
        : null;
    if (!polygons) continue;
    for (const poly of polygons) {
      poly.forEach((ring, i) => {
        if (!Array.isArray(ring) || ring.length < 4) return;
        const wantClockwise = i === 0;      // ring 0 is the exterior in GeoJSON
        rings.push(orientRing(ring, wantClockwise));
      });
    }
  }
  if (rings.length === 0) return null;
  return { rings, spatialReference: { wkid: 4326 } };
}

/** Return `ring` wound the requested way, reversing only when needed.
 *  Shoelace sign in lon/lat order: positive is counter-clockwise. */
function orientRing(ring, clockwise) {
  let twiceArea = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    twiceArea += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  const isClockwise = twiceArea < 0;
  return isClockwise === clockwise ? ring : [...ring].reverse();
}

function makeEmptyFc({ truncated = false } = {}) {
  return { type: 'FeatureCollection', features: [], _truncated: truncated };
}

/**
 * Parse a Roll # input that may be a single value or a list. Every
 * punctuation form people put between rolls separates them — see
 * ROLL_SEPARATORS. Trims each entry, drops empties and pure-junk values,
 * dedupes, returns an array preserving first-seen order. Empty array for
 * empty input.
 *
 * Exported so the bulk-search "missing rolls" diagnostic in main.js
 * can reuse the same parser the SQL clause builds against — keeps
 * the user-facing list of "not found" rolls aligned with what
 * actually got queried.
 */
export function parseRollList(input) {
  if (!input) return [];
  const out = [];
  const seen = new Set();
  for (const raw of String(input).split(ROLL_SEPARATORS)) {
    const v = raw.trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

/**
 * Roll entries are SEPARATED — "these are different properties" — by
 * whitespace, comma, semicolon, `&`, `+` or `|`. Comma is the preferred form
 * in tooltips; whitespace covers a column pasted straight out of a
 * spreadsheet; `&`, `+` and `|` cover the "Roll A & Roll B" and "83100+83200"
 * listing styles people type from memory or paste out of a multi-parcel row.
 * None appears in a valid roll number (\d+(\.\d{3})?), so every form is
 * unambiguous, and spacing never matters — "284950&373300" and
 * "284950 & 373300" parse identically.
 *
 * There is deliberately NO joiner. `+`, `&` and `|` briefly merged their
 * rolls into a single subject that shared one map badge and produced one
 * combined Parcel Snapshot; collapsing typed rolls into one number is never
 * the wanted behaviour, so each roll highlights as its own parcel — its own
 * badge, its own snapshot — whichever separator was typed between them.
 *
 * (The parcel-list import is a separate path: a row there can still carry
 * several parcels for one comp — see lib/parcelListParser.js — because that
 * grouping comes from the imported data, not from punctuation typed here.)
 */
const ROLL_SEPARATORS = /[\s,;&+|]+/;

/**
 * Canonicalize a single roll-number input to the source's stored form
 * — `<digits>.<3 digits>`. Any dot-suffix the user types is padded
 * (or truncated, defensively) to exactly three digits; an input
 * without a dot gets `.000` appended. Pure-junk inputs that don't
 * match the digits[.digits] shape are returned unchanged, so the
 * missing-rolls diagnostic can flag them with the same text the user
 * typed.
 *
 * Examples:
 *   "3600"      → "3600.000"
 *   "3600.0"    → "3600.000"
 *   "3600.01"   → "3600.010"
 *   "3600.1"    → "3600.100"
 *   "3600.500"  → "3600.500"
 *   "3600.5000" → "3600.500"   (defensive truncation; won't normally fire)
 *   "abc"       → "abc"        (passthrough so it surfaces as missing)
 */
/**
 * Parse the assessor-supplied Frontage_or_Area string. ROLL_ENTRY
 * stores this as either a frontage measurement (e.g. "120.5 Feet")
 * or an area (e.g. "5.000 Acres"). When it's already an area in
 * acres we use that directly — it's the assessor's official value
 * and trumps a geometry-derived calculation. When it's a frontage
 * measurement we can't reverse-derive area, so callers fall back
 * to turf area on the polygon.
 *
 * Returns the acreage as a finite number when the input is in
 * acres or hectares, otherwise null. Unrecognised units / malformed
 * strings / null/empty all return null.
 */
export function acresFromFrontageField(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const m = s.match(/^([0-9]+(?:\.[0-9]+)?)\s*(acres?|ac|hectares?|ha)\b/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = m[2].toLowerCase();
  if (unit.startsWith('ac')) return n;
  if (unit.startsWith('ha')) return n * 2.471053814671653;  // hectares → acres
  return null;
}

export function canonicalRoll(input) {
  if (input == null) return '';
  const s = String(input).trim();
  if (s === '') return '';
  const m = s.match(/^(\d+)(?:\.(\d*))?$/);
  if (!m) return s;
  const whole = m[1];
  const frac  = (m[2] || '').padEnd(3, '0').slice(0, 3);
  return `${whole}.${frac}`;
}

/**
 * Given the Roll # input the user typed and the FeatureCollection of
 * matching parcels, return the list of input rolls that didn't match
 * any returned parcel. Both sides are normalized through canonicalRoll
 * so a user typing `3600.01` correctly matches a stored `3600.010`,
 * and any junk input that doesn't shape into a roll is reported back
 * exactly as the user typed it. Order preserves the user's input
 * order so the UI lists them in the same sequence they pasted.
 */
export function missingRollsFromResults(input, parcelFc) {
  const wanted = parseRollList(input);
  if (wanted.length === 0) return [];
  const have = new Set();
  // A LINC is found only by the parcel in ITS municipality: the same roll
  // number coming back from another one does not answer it.
  const haveKeys = new Set();
  for (const f of parcelFc?.features || []) {
    const r = f.properties?.Roll_No_Txt;
    if (r == null) continue;
    have.add(canonicalRoll(r));
    const key = parcelMuniRollKey(f.properties);
    if (key) haveKeys.add(key);
  }
  const missing = [];
  for (const r of wanted) {
    const linc = parseLinc(r);
    const found = linc
      ? haveKeys.has(`${linc.muniNo}|${linc.roll}`)
      : have.has(canonicalRoll(r));
    if (!found) missing.push(r);
  }
  return missing;
}

/**
 * Rewrite a Roll # input for a search scoped to one municipality.
 *
 * With a municipality picked, a LINC in that municipality is simply its roll,
 * so it is replaced by the plain roll and everything that reads the input
 * afterwards sees rolls only. A LINC in any other municipality cannot match
 * the search, so it is taken out and handed back in `elsewhere` for the
 * caller to name — searching it as a bare roll would find the wrong parcel.
 *
 * @param {string} input   the Roll # field as typed
 * @param {number} muniNo  the picked municipality's MAO number
 * @returns {{roll: string, elsewhere: Array<{token: string, muniNo: number}>}}
 */
export function scopeRollInputToMuni(input, muniNo) {
  const want = Number(muniNo);
  const kept = [];
  const seen = new Set();
  const elsewhere = [];
  for (const token of parseRollList(input)) {
    const linc = parseLinc(token);
    if (linc && linc.muniNo !== want) {
      elsewhere.push({ token, muniNo: linc.muniNo });
      continue;
    }
    const value = linc ? linc.roll : token;
    // "707400" and "168R707400000" are one roll here; keep the first.
    const canon = canonicalRoll(value);
    if (seen.has(canon)) continue;
    seen.add(canon);
    kept.push(value);
  }
  return { roll: kept.join(','), elsewhere };
}

// SQL string literal escape: double any single quotes per Esri SQL92 dialect.
function escapeSql(s) {
  return String(s).replace(/'/g, "''");
}

// ---------- Test-only exports ----------
// Internal query-builder helpers exposed for unit tests
// (web/test/whereClause.test.js). Not part of the public API surface —
// app code should keep calling searchParcels() and friends.
export const _internals = {
  escapeSql,
  buildParcelClauses,
  rollSearchTargets,
  rollKeyWhereClause,
  chunkRollKeys,
  overlayCacheKey,
  polygonsToEsriGeometry,
  orientRing,
  intersectSets,
  ZONING_URL,
  DEVPLAN_URL,
};
