/*
 * As-of-date geometry for the search-result highlight (Historical compare view).
 *
 * The Historical overlay paints a whole municipality's as-of parcels in dashed
 * amber. This module answers the neighbouring question: while an as-of date is
 * active, whose boundary should the YELLOW search-result highlight trace?
 *
 * It has to be the parcel as it stood at the snapshot date. Brandon roll 562264
 * (1501 BRAECREST DR) is the reported case — 12.23 acres on 2025-02-12, 3.78
 * acres today after roll 562314 was carved off it. Highlighting today's remnant
 * under a banner reading "HISTORICAL as of 2025-02-12" asserts the wrong
 * boundary for the date on screen, and the camera fits to the wrong extent on
 * top of it.
 *
 * Roll numbers are unique only WITHIN a municipality, so every lookup is keyed
 * by (muni, roll): a result set spanning several munis — an imported parcel
 * list, a sales upload — must never pick up another muni's parcel that happens
 * to share a roll number.
 *
 * The as-of geometry comes from the CDN display shards, which are simplified to
 * ~2-3 m for visualization. It answers "where was the lot line", not "what does
 * it measure" — callers surface that caveat (DOCUMENTATION.md §5).
 *
 * Pure + dependency-free (GeoJSON in, GeoJSON out) so it unit-tests without
 * MapLibre or the DOM. Roll canonicalization is injected — arcgis.js owns it.
 */

const identityRoll = (v) => String(v ?? '').trim();

/**
 * Comparable (muni, roll) key. Both sides of every lookup carry Roll Entry's
 * own `Muni_Name_With_Typ` — the historical shards are built from the archived
 * Roll Entry download — so case/whitespace folding is all the reconciliation
 * this needs. Returns '' when either half is missing, which callers treat as
 * "not matchable" rather than as a key.
 */
export function muniRollKey(muni, roll, canonicalRoll = identityRoll) {
  const m = String(muni ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
  const r = canonicalRoll(roll);
  return m && r ? `${m}|${r}` : '';
}

/**
 * Index a historical parcels shard by (muni, roll) → geometry.
 *
 * A roll can arrive as several features (a parcel split across the shard, or a
 * genuine multi-part lot); they are merged into one MultiPolygon so the whole
 * as-of parcel highlights rather than an arbitrary first part.
 *
 * @param {object} fc  historical parcels FeatureCollection for one muni
 * @param {{canonicalRoll?: Function}} opts
 * @returns {Map<string, object>}  key → GeoJSON Polygon | MultiPolygon
 */
export function indexHistoricalGeometry(fc, { canonicalRoll = identityRoll } = {}) {
  const parts = new Map();
  for (const f of fc?.features || []) {
    const p = f?.properties;
    const g = f?.geometry;
    if (!p || !g || !Array.isArray(g.coordinates)) continue;
    const key = muniRollKey(p.Muni_Name_With_Typ, p.Roll_No_Txt, canonicalRoll);
    if (!key) continue;
    let list = parts.get(key);
    if (!list) { list = []; parts.set(key, list); }
    if (g.type === 'Polygon') list.push(g.coordinates);
    else if (g.type === 'MultiPolygon') for (const poly of g.coordinates) list.push(poly);
  }
  const out = new Map();
  for (const [key, list] of parts) {
    if (!list.length) continue;
    out.set(key, list.length === 1
      ? { type: 'Polygon', coordinates: list[0] }
      : { type: 'MultiPolygon', coordinates: list });
  }
  return out;
}

/**
 * Swap each result parcel's geometry for its as-of geometry.
 *
 * Properties are carried through untouched apart from two stamps, so the popup,
 * the results table, feature-state (starred / group hover, promoted from
 * OBJECTID) and the numbering `_seq` all keep working:
 *   `_asOfGeom`  true  — this outline is the snapshot's, not today's
 *   `_asOfDate`  the snapshot_id, for the popup's "boundary as of" line
 *
 * Features whose roll had no parcel at that date (created since, or in a muni
 * the overlay isn't holding) are returned UNCHANGED — today's boundary is the
 * only one there is — and counted in `missing` so the caller can say so rather
 * than let the user assume every outline moved.
 *
 * Never mutates the input: unmatched features are passed through by reference,
 * matched ones are shallow copies. When nothing matches, the original
 * FeatureCollection object comes straight back.
 *
 * @param {object} fc            result parcels (today's geometry)
 * @param {Map<string,object>} geomByKey  from indexHistoricalGeometry
 * @param {{snapshot?: string|null, canonicalRoll?: Function}} opts
 * @returns {{fc: object, swapped: number, missing: number, missingRolls: string[]}}
 *   `swapped`/`missing` count FEATURES; `missingRolls` lists the distinct rolls
 *   behind `missing` (display form, muni prefix stripped) for the status line.
 */
export function applyHistoricalGeometry(fc, geomByKey, { snapshot = null, canonicalRoll = identityRoll } = {}) {
  const features = fc?.features || [];
  const empty = { fc: fc || { type: 'FeatureCollection', features: [] }, swapped: 0, missing: 0, missingRolls: [] };
  if (!features.length || !geomByKey || geomByKey.size === 0) return empty;

  let swapped = 0;
  let missing = 0;
  const missingRolls = [];
  const seenMissing = new Set();

  const out = features.map((f) => {
    const p = f?.properties;
    const key = p ? muniRollKey(p.Muni_Name_With_Typ, p.Roll_No_Txt, canonicalRoll) : '';
    const geometry = key ? geomByKey.get(key) : null;
    if (!geometry) {
      // Only parcels in the muni the overlay is holding are candidates; a
      // result from any other muni is out of scope, not "missing".
      if (key && hasMuniOf(geomByKey, key)) {
        missing++;
        if (!seenMissing.has(key)) {
          seenMissing.add(key);
          missingRolls.push(key.slice(key.indexOf('|') + 1));
        }
      }
      return f;
    }
    swapped++;
    return { ...f, geometry, properties: { ...p, _asOfGeom: true, _asOfDate: snapshot || null } };
  });

  if (swapped === 0) return { ...empty, missing, missingRolls };
  return { fc: { ...fc, features: out }, swapped, missing, missingRolls };
}

/**
 * Does the index hold ANY parcel for this key's municipality? Distinguishes
 * "this roll did not exist at the snapshot date" (report it) from "this parcel
 * belongs to a muni the overlay isn't loaded for" (silently out of scope).
 * Computed once per index and cached on it — result sets can run to hundreds of
 * features and the index to tens of thousands.
 */
function hasMuniOf(geomByKey, key) {
  let munis = geomByKey._muniSet;
  if (!munis) {
    munis = new Set();
    for (const k of geomByKey.keys()) munis.add(k.slice(0, k.indexOf('|')));
    Object.defineProperty(geomByKey, '_muniSet', { value: munis, enumerable: false });
  }
  return munis.has(key.slice(0, key.indexOf('|')));
}

// OBJECTIDs for result rows taken from a snapshot. Clear of ROLL_ENTRY's
// (about 450k), the change-history parcels' (2,000,000,000+) and the sale
// pins' (2,100,000,000+).
const AS_OF_OID_BASE = 2_050_000_000;
let asOfOidSeq = 0;

/**
 * Parcels a search matches in the snapshot but that today's search did not
 * return: the roll has been retired, or its address read differently then.
 *
 * With the Historical overlay on, the main Search covers the as-of date as
 * well as today. Today's rows come from Roll Entry as always (and are redrawn
 * with their as-of boundary by applyHistoricalGeometry); this adds the rows
 * only the snapshot has, so a roll that no longer exists is found by the
 * same roll and address boxes instead of reporting "no parcels found".
 *
 * `matches(properties)` is the search's own roll / address test, injected so
 * this stays free of the address parser. One feature per roll: a roll the
 * shard holds in several parts takes its merged outline from `geomByKey`.
 *
 * Each returned feature is a copy with Roll Entry-shaped properties (the
 * shards are built from the archived Roll Entry download) plus:
 *   `_asOfOnly`       true — this row is the snapshot's record, not today's
 *   `_asOfSnapshot`   the snapshot_id
 *   `_asOfRetired`    true when the change history says the roll has no
 *                     current version (omitted when the history is silent)
 *   `_asOfSuccessors` rolls the change history says took its land, "a, b"
 *
 * @param {object} shardFc   historical parcels FeatureCollection, one muni
 * @param {object} liveFc    what today's search returned
 * @param {(p: object) => boolean} matches
 * @param {{snapshot?: string|null, canonicalRoll?: Function,
 *          geomByKey?: Map<string,object>|null, changeRolls?: object|null}} opts
 *   `changeRolls` is changes/<muni_no>.json's `rolls`.
 * @returns {object[]}
 */
export function snapshotOnlyFeatures(shardFc, liveFc, matches, {
  snapshot = null, canonicalRoll = identityRoll, geomByKey = null, changeRolls = null,
} = {}) {
  if (typeof matches !== 'function') return [];
  const have = new Set();
  for (const f of liveFc?.features || []) {
    const p = f?.properties;
    const key = p ? muniRollKey(p.Muni_Name_With_Typ, p.Roll_No_Txt, canonicalRoll) : '';
    if (key) have.add(key);
  }
  const out = [];
  for (const f of shardFc?.features || []) {
    const p = f?.properties;
    if (!p || !f.geometry) continue;
    const key = muniRollKey(p.Muni_Name_With_Typ, p.Roll_No_Txt, canonicalRoll);
    if (!key || have.has(key) || !matches(p)) continue;
    have.add(key);                       // one row per roll
    const props = {
      ...p,
      OBJECTID: AS_OF_OID_BASE + (++asOfOidSeq),
      _asOfOnly: true,
      _asOfSnapshot: snapshot || null,
    };
    const versions = changeRolls?.[p.Roll_No_Txt];
    if (versions?.length && versions.every((v) => v.cna != null)) {
      props._asOfRetired = true;
      const to = versions.at(-1)?.to;
      if (Array.isArray(to) && to.length) props._asOfSuccessors = to.join(', ');
    }
    out.push({ type: 'Feature', geometry: geomByKey?.get(key) || f.geometry, properties: props });
  }
  return out;
}

/**
 * Split a result set by whether each parcel existed on the as-of date.
 *
 * With the Historical overlay on, a search answers for the snapshot date:
 * a roll created since (the lot a subdivision added) is not part of that
 * answer, so it is left out of the results rather than drawn with today's
 * boundary beside the as-of ones.
 *
 * Only parcels of a municipality the index holds are judged. A parcel of
 * any other municipality is out of the snapshot's scope and is kept, as is
 * a row that is itself the snapshot's (`_asOfOnly`) or has no key.
 *
 * @param {object} fc  result parcels
 * @param {Map<string,object>} geomByKey  from indexHistoricalGeometry
 * @returns {{features: object[], dropped: string[]}}
 *   `features` in their original order; `dropped` the distinct rolls left
 *   out, as Roll_No_Txt.
 */
export function existedAsOf(fc, geomByKey, { canonicalRoll = identityRoll } = {}) {
  const features = fc?.features || [];
  if (!features.length || !geomByKey || geomByKey.size === 0) return { features, dropped: [] };
  const kept = [];
  const dropped = [];
  const seen = new Set();
  for (const f of features) {
    const p = f?.properties;
    const key = p && !p._asOfOnly ? muniRollKey(p.Muni_Name_With_Typ, p.Roll_No_Txt, canonicalRoll) : '';
    if (!key || geomByKey.has(key) || !hasMuniOf(geomByKey, key)) { kept.push(f); continue; }
    if (!seen.has(key)) { seen.add(key); dropped.push(String(p.Roll_No_Txt)); }
  }
  return { features: kept, dropped };
}

// What a snapshot row says about a parcel on its date. The roll's link
// (Asmt_Rpt_Url) is deliberately not here: it stays today's, because the
// snapshot's own URL points at a report year MAO may no longer serve.
const SNAPSHOT_RECORD_FIELDS = ['Property_Address', 'Frontage_or_Area', 'Dwelling_Units', 'Total_Value', 'Asmt_Roll'];

/**
 * Give each result parcel the snapshot's record in place of today's.
 *
 * With the Historical overlay on, the grid answers for the as-of date: a
 * roll that still exists shows the address, frontage or area, dwelling units
 * and assessed value the snapshot recorded, and its as-of outline, so the
 * row, the map and every figure derived from the outline agree on one date.
 *
 * Matched features are copies (a search result can be a cached object), with:
 *   `_asOfRow`       true: the record fields are the snapshot's
 *   `_asOfSnapshot`  the snapshot_id
 *   `_asOfGeom` / `_asOfDate`  as applyHistoricalGeometry stamps them
 *   `_today`         today's values of the fields that differ, for the hover
 * Rows the snapshot does not hold, rows of another municipality and rows
 * that are already the snapshot's own (`_asOfOnly`) pass through untouched.
 *
 * @param {object} fc        result parcels (today's record)
 * @param {object} shardFc   historical parcels FeatureCollection, one muni
 * @param {{snapshot?: string|null, canonicalRoll?: Function,
 *          geomByKey?: Map<string,object>|null}} opts
 * @returns {{fc: object, applied: number}}
 */
export function applySnapshotRecord(fc, shardFc, {
  snapshot = null, canonicalRoll = identityRoll, geomByKey = null,
} = {}) {
  const features = fc?.features || [];
  if (!features.length || !(shardFc?.features?.length)) return { fc, applied: 0 };
  const recByKey = new Map();
  for (const f of shardFc.features) {
    const p = f?.properties;
    const key = p ? muniRollKey(p.Muni_Name_With_Typ, p.Roll_No_Txt, canonicalRoll) : '';
    if (key && !recByKey.has(key)) recByKey.set(key, f);
  }
  let applied = 0;
  const out = features.map((f) => {
    const p = f?.properties;
    if (!p || p._asOfOnly) return f;
    const key = muniRollKey(p.Muni_Name_With_Typ, p.Roll_No_Txt, canonicalRoll);
    const rec = key ? recByKey.get(key) : null;
    if (!rec) return f;
    applied++;
    const props = { ...p, _asOfRow: true, _asOfSnapshot: snapshot || null, _asOfGeom: true, _asOfDate: snapshot || null };
    const today = {};
    for (const field of SNAPSHOT_RECORD_FIELDS) {
      const then = rec.properties[field];
      if (String(then ?? '') !== String(p[field] ?? '')) today[field] = p[field] ?? null;
      props[field] = then ?? null;
    }
    if (Object.keys(today).length) props._today = today;
    return { ...f, geometry: geomByKey?.get(key) || rec.geometry || f.geometry, properties: props };
  });
  return applied ? { fc: { ...fc, features: out }, applied } : { fc, applied: 0 };
}

/** [minX, minY, maxX, maxY] of one polygon's outer ring. */
function ringBox(ring) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of ring) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a, b, c, d];
}

/**
 * A point inside a polygon (rings as GeoJSON coordinates): the middle of the
 * widest stretch of interior along the horizontal line through the middle of
 * its bounding box. Holes count as exterior (even-odd across every ring), so
 * an L-shaped lot or one with a hole still gets a point on its own land.
 */
function innerPoint(rings) {
  const [, minY, , maxY] = ringBox(rings[0]);
  const y = (minY + maxY) / 2;
  const xs = [];
  for (const ring of rings) {
    for (let i = 0; i + 1 < ring.length; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[i + 1];
      if ((y1 > y) !== (y2 > y)) xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
    }
  }
  xs.sort((p, q) => p - q);
  let best = null;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (!best || xs[i + 1] - xs[i] > best[1] - best[0]) best = [xs[i], xs[i + 1]];
  }
  return best ? [(best[0] + best[1]) / 2, y] : null;
}

/**
 * Label points for a snapshot's parcels: one per roll, inside the largest
 * part of the roll's outline, carrying the fields the Assessment Parcels
 * label layers read (`_rollDisplay`, `_civicAddress`, `_acres`). With the
 * Historical overlay on, these replace today's roll and address labels, so
 * a lot that has since been consolidated or split is named as it was.
 *
 * The three field builders are injected (the app's own rollDisplay,
 * civicAddressOrEmpty and area function) to keep this dependency-free.
 *
 * @param {object} fc  historical parcels FeatureCollection, one muni
 * @returns {object}   FeatureCollection of Points
 */
export function asOfLabelPoints(fc, { rollDisplay = identityRoll, civicAddress = (a) => a || '', acres = () => null } = {}) {
  const byRoll = new Map();       // roll -> { feature, rings, size }
  for (const f of fc?.features || []) {
    const p = f?.properties;
    const g = f?.geometry;
    const roll = p?.Roll_No_Txt;
    if (!roll || !g || !Array.isArray(g.coordinates)) continue;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const rings of polys) {
      if (!rings?.[0]?.length) continue;
      const [a, b, c, d] = ringBox(rings[0]);
      const size = (c - a) * (d - b);
      const have = byRoll.get(roll);
      if (!have || size > have.size) byRoll.set(roll, { feature: have?.feature || f, rings, size });
    }
  }
  const features = [];
  for (const [roll, { feature, rings }] of byRoll) {
    const pt = innerPoint(rings);
    if (!pt) continue;
    const p = feature.properties;
    const ac = Number(acres(feature));
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: pt },
      properties: {
        Roll_No_Txt: roll,
        Muni_Name_With_Typ: p.Muni_Name_With_Typ ?? null,
        _rollDisplay: rollDisplay(roll) ?? String(roll),
        _civicAddress: civicAddress(p.Property_Address) || '',
        _acres: Number.isFinite(ac) && ac > 0 ? ac : 0.1,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}
