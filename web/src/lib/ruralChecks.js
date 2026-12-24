/**
 * The rural parcel report's site checks (Jason, 2026-12-23: "Create the
 * parcel report for rural properties as well"). Sister of the Winnipeg app's
 * lib/siteChecks.js. Every check is one of four states, never mixed up:
 *   applies    something was found
 *   clear      the data loaded, covers this place, and found nothing
 *   norecord   no licence on file, which does not prove there is none
 *   unknown    the data did not load, or does not map this place
 * undefined / null data always means "did not load" and must never read clear.
 *
 * Pure: text only, no HTML. Tested in test/ruralChecks.test.js.
 */
import { coveragePct, nearParcel } from './siteGeometry.js';
import { FLOOD_ZONES, floodZoneEntries } from './flood.js';
import { waterClass, waterDistance, formatWaterDistance, waterFrontage } from './water.js';
import { zoningBylawText } from './amendment.js';

export const UNKNOWN_TEXT = 'Could not be checked: the data did not load. Reload the report.';
export const STATE_WORD = { applies: 'Applies', clear: 'Clear', norecord: 'No record', unknown: 'Not checked' };
const make = (state) => (label, text) => ({ label, state, text });
const applies = make('applies');
const clear = make('clear');
const noRecord = make('norecord');
export const unknown = (label, text = UNKNOWN_TEXT) => ({ label, state: 'unknown', text });

/** Under 1% is two maps not quite lining up (main.js MIN_WATER_COVERAGE). */
const MIN_PCT = 1;
const NEAR_EDGE_M = 30;
/** Highway centreline to parcel edge. In the RM of Morris fronting parcels
 *  sit within about 60 m; 100 m allows for a divided highway. */
export const HIGHWAY_M = 100;
const part = (pct) => (pct >= 99 ? '' : ` (${pct < 1 ? '<1' : Math.round(pct)}% of the parcel)`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Zoning amendments recorded on the parcel's own polygons. */
export function zoningChangeCheck(matches) {
  const label = 'Zoning change on record';
  if (!matches) return unknown(label);
  if (!matches.length) return unknown(label, 'No zoning is mapped here. Ask the municipality or planning district.');
  const found = [...new Set(matches.map((m) => zoningBylawText(m.feature?.properties).amendment).filter(Boolean))];
  return found.length
    ? applies(label, `${found.join('; ')}. The layer gives no date.`)
    : clear(label, "None on the province's layer, which does not show open applications.");
}

export function specialAreaCheck(parcel, fc) {
  const label = 'Special planning area';
  if (!fc?.features) return unknown(label);
  const f = fc.features.map((x) => ({ x, pct: coveragePct(parcel, [x]) })).find((h) => h.pct >= MIN_PCT);
  return f
    ? applies(label, `${f.x.properties.district}${part(f.pct)}. Manitoba Regulation ${f.x.properties.regulation} sets the zoning, not the municipal by-law.`)
    : clear(label, 'Outside the Inland Port (CentrePort) area.');
}

export const PLAN_NEAR_M = 1000;
/** New registered plans on or near the parcel: { check, near }. */
export function newPlanFindings(parcel, fc) {
  const label = 'New survey plans within 1 km';
  if (!fc?.features) return { check: unknown(label), near: [] };
  const near = nearParcel(parcel, fc.features.filter((f) => f.properties?.k === 'plan'), PLAN_NEAR_M);
  const since = String(fc._meta?.first_snapshot || '').slice(0, 7);
  const span = since ? ` since ${since}` : '';
  if (!near.length) return { check: clear(label, `None${span}.`), near };
  const on = near.filter((f) => coveragePct(parcel, [f]) >= 50).map((f) => f.properties.plan);
  return {
    check: applies(label, `${near.length}${span}${on.length ? `, including Plan ${on.join(', ')} on this parcel` : ''}. See Nearby.`),
    near,
  };
}

/** Did this parcel's outline first appear after `date` (YYYY-MM-DD)? Then a
 *  roll-keyed table built on that date cannot know it. */
export function newerThan(parcel, plansFc, date) {
  return !!date && (plansFc?.features || []).some((f) => String(f.properties?.by || '') > date && coveragePct(parcel, [f]) >= 50);
}

/**
 * Flood. `table` is the municipality's roll-keyed table (full-resolution
 * percentages) or null; `outlines` is { dfa, f200, hist, sma }, the simplified
 * map outlines. A roll missing from the table is outside every zone OR newer
 * than the table (built a few times a year), so its outline is tested as well.
 */
export function floodChecks(parcel, roll, table, outlines) {
  const zones = FLOOD_ZONES;
  const one = (key, label, none) => {
    const listed = table ? floodZoneEntries(table[roll]).filter((e) => e.zone.group === key) : [];
    if (listed.length) return applies(label, `${listed.map((e) => `${e.zone.label}${part(e.pct)}`).join('; ')}.`);
    const fc = outlines?.[key];
    if (!fc?.features) return unknown(label);
    const drawn = zones.filter((z) => z.group === key)
      .map((z) => ({ z, pct: coveragePct(parcel, fc.features.filter((f) => f.properties?.code === z.code)) }))
      .filter((h) => h.pct >= MIN_PCT);
    if (drawn.length) return applies(label, `${drawn.map((h) => `${h.z.label}${part(h.pct)}`).join('; ')}. From the simplified map outline only, so confirm.`);
    if (!table) return unknown(label);
    return clear(label, nearParcel(parcel, fc.features, NEAR_EDGE_M).length ? `${none} The mapped edge is within ${NEAR_EDGE_M} m, so confirm.` : none);
  };
  const f200 = one('f200', '1-in-200-year flood', '');
  const hist = one('hist', 'Past flooding (1997, 2009, 2011)', 'Outside the mapped extents.');
  const sma = one('sma', 'Red River Valley Special Management Area', 'Outside.');
  if (sma.state === 'applies') sma.text = sma.text.replace('Red River Valley Special Management Area', 'Inside').replace(/\.$/, '. A provincial planning overlay; ask how it affects subdivision.');
  const histMapped = Object.values(table || {}).some((v) => floodZoneEntries(v).some((e) => e.zone.group === 'hist'));
  return [
    one('dfa', 'Designated flood area', 'Outside.'),
    f200.state === 'clear' ? unknown(f200.label, 'Not mapped at this location, which does not mean it is clear.') : f200,
    hist.state === 'clear' && !histMapped
      ? unknown(hist.label, 'These floods are not mapped in this municipality, which does not mean it stayed dry.') : hist,
    sma,
  ];
}

/** Water frontage. `isNew`: the parcel is newer than the water table. */
export function waterCheck(table, roll, { isNew = false } = {}) {
  const label = 'Water frontage';
  if (!table) return unknown(label);
  const w = table[roll];
  const c = waterClass(w);
  if (!c) {
    return isNew ? unknown(label, 'This parcel is newer than the water table.')
      : clear(label, 'No mapped water within 50 m.');
  }
  const body = String(w.b || '').trim() || String(w.t || '').trim() || 'Water';
  const d = waterDistance(w);
  const far = d == null ? '' : d < 1 ? ', at the parcel edge' : `, ${formatWaterDistance(d)} away`;
  const fr = waterFrontage(w);
  const len = fr && fr.method !== 'N' && fr.ft > 0 ? ` About ${fr.ft.toLocaleString('en-CA')} ft of frontage.` : '';
  if (c.key === 'No Corroboration') return unknown(label, `${body}${far}: unconfirmed, so check the air photo.`);
  return applies(label, `${c.label}: ${body}${far}.${c.frontage ? len : ' Near water, but no frontage.'}`);
}

const over = (parcel, features) => features.map((f) => ({ f, pct: coveragePct(parcel, [f]) }))
  .filter((h) => h.pct >= MIN_PCT).sort((a, b) => b.pct - a.pct);
/** Empty is an answer only from a query scoped to the parcel; an empty
 *  province-wide set means the service hiccuped. */
const loaded = (fc) => (!fc?._failed && (fc?._scoped || fc?.features?.length) ? fc.features : null);

/** Licensed tile drainage. Unlicensed and recent tile never appears. */
export function tileCheck(parcel, fc) {
  const label = 'Tile drainage licence';
  const list = loaded(fc);
  if (!list) return unknown(label);
  const hits = over(parcel, list);
  if (!hits.length) return noRecord(label, 'No licensed tile drainage. Older, recent or unlicensed tile would not show, so ask the owner.');
  const p = hits[0].f.properties || {};
  const no = p.LICENCE_NO || p.FILE_NO;
  return applies(label, `Licensed area${part(hits[0].pct)}${no ? `, ${no}` : ''}${p.APPLICATION_STATUS ? `, ${p.APPLICATION_STATUS}` : ''}. The outline is the area applied for, not proof of what was built.`);
}

/** Licensed irrigation: points of USE only. The polygon is the survey quarter
 *  the licence names, so a share of the parcel would mean nothing. */
export function irrigationCheck(parcel, fc) {
  const label = 'Irrigation licence';
  const list = loaded(fc);
  if (!list) return unknown(label);
  const hits = over(parcel, list.filter((f) => f.properties?._wallasKind === 'use'));
  if (!hits.length) return noRecord(label, 'No licensed irrigation use at this location.');
  const p = hits[0].f.properties || {};
  const src = p.WATER_SOURCE_NAME || p.ACQUIFER_NAME;
  return applies(label, `${p.LICENCE_NO ? `Licence ${p.LICENCE_NO}` : 'Licensed'}${src ? `, source ${src}` : ''}${p.APPLICATION_STATUS ? `, ${p.APPLICATION_STATUS}` : ''}. The licence names the quarter section, not the watered acres.`);
}

const ROAD = { 'Provincial Trunk Highway': 'PTH', 'Provincial Road': 'PR' };
/** Provincial highways beside the parcel, from flow segments joined to counts. */
export function highwayCheck(parcel, fc) {
  const label = 'Provincial highway alongside';
  if (!fc?.features?.length) return unknown(label);
  const byRoad = new Map();
  for (const f of nearParcel(parcel, fc.features, HIGHWAY_M)) {
    const p = f.properties || {};
    const name = `${ROAD[p.ROAD_IDENT] || p.ROAD_IDENT || 'Highway'} ${p.ROAD_NO ?? ''}`.trim();
    if (!byRoad.has(name)) byRoad.set(name, p);
  }
  if (!byRoad.size) return clear(label, `None within ${HIGHWAY_M} m.`);
  const list = [...byRoad].map(([name, p]) => (Number(p._aadt) > 0
    ? `${name}, ${Number(p._aadt).toLocaleString('en-CA')} vehicles a day${p._aadtYear ? ` (${p._aadtYear})` : ''}` : `${name}, no count`));
  return applies(label, `${list.join('; ')}. Access and building near it may need a provincial permit.`);
}

/** Soil Survey codes for ground it does not rate. */
const UNRATED = { $ML: 'Modified land', $UL: 'Unclassified land', $UR: 'Urban land', $ZZ: 'Water', $MH: 'Marsh complex' };
/** 'Class 2W 86% · Water 2%' from cliClassRollup rows. */
export function capabilityText(rows) {
  return (rows || []).map((r) => {
    const name = r.isOther || r.cls === 'Unrated' ? r.cls : UNRATED[r.cls] || (r.cls.startsWith('$') ? 'Unrated' : `Class ${r.cls}`);
    return `${name} ${pctText(r.parcelPct)}`;
  }).join(' · ');
}
/** Soils by name, largest first: one soil can appear under several classes. */
export function soilNamesText(rows, max = 4) {
  const by = new Map();
  for (const r of rows || []) { const n = r.soilName || 'Unnamed'; by.set(n, (by.get(n) || 0) + r.parcelPct); }
  const list = [...by].sort((a, b) => b[1] - a[1]);
  const rest = list.slice(max).reduce((s, x) => s + x[1], 0);
  return [...list.slice(0, max), ...(rest >= 0.5 ? [['other soils', rest]] : [])].map(([n, v]) => `${n} ${pctText(v)}`).join(' · ');
}
const pctText = (v) => (v < 1 ? '<1%' : `${Math.round(v)}%`);

/** Contaminated sites, measured from the parcel edge: { check, near }. */
export function contaminatedFindings(parcel, fc) {
  const label = 'Contaminated sites within 1 km';
  if (!fc?.features?.length) return { check: unknown(label), near: [] };
  const near = nearParcel(parcel, fc.features, 1000);
  const first = near[0]?._m;
  return {
    check: near.length
      ? applies(label, `${plural(near.length, 'site')}, ${near.length > 1 ? 'nearest ' : ''}${first < 1 ? 'on this parcel' : `${Math.max(10, Math.round(first / 10) * 10)} m from the parcel`}. See Nearby.`)
      : clear(label, 'None in the provincial registry.'),
    near,
  };
}

const metres = (m) => `${Math.max(10, Math.round(m / 10) * 10)} m`;
export const WELL_NEAR_M = 800;
/**
 * Well records: { check, near, stats }. Most are only roughly located, often
 * at the centre of the quarter section, so "none plotted here" is never "none",
 * and a rough record on the parcel may belong to a neighbour.
 */
export function wellFindings(parcel, fc) {
  const label = 'Water well records on the parcel';
  if (!fc?._scoped) return { check: unknown(label), near: [], stats: '' };
  const near = nearParcel(parcel, fc.features, WELL_NEAR_M);
  const on = near.filter((f) => f._m < 1);
  const depths = near.filter((f) => /^production/.test(f.properties.use) && f.properties.aquifer !== 'dry well' && f.properties.depth)
    .map((f) => f.properties.depth).sort((a, b) => a - b);
  const mid = depths.length ? Math.round((depths[(depths.length - 1) >> 1] + depths[depths.length >> 1]) / 2) : 0;
  const dry = near.filter((f) => f.properties.aquifer === 'dry well').length;
  const stats = [
    depths.length >= 3 ? `Production wells here run ${depths[0]} to ${depths[depths.length - 1]} ft deep, median ${mid} ft (${depths.length} records).` : '',
    dry ? `${plural(dry, 'record')} ${dry === 1 ? 'is' : 'are'} for a dry hole.` : '',
  ].filter(Boolean).join(' ');
  if (!on.length) {
    const rough = near.filter((f) => !f.properties.placed).length;
    return {
      check: noRecord(label, `None plotted here. Not every well is recorded${rough ? `, and ${plural(rough, 'record')} within ${WELL_NEAR_M} m ${rough === 1 ? 'is' : 'are'} only roughly located` : ''}. Ask the owner.`),
      near, stats,
    };
  }
  const ft = on.map((f) => f.properties.depth).filter(Boolean).sort((a, b) => a - b);
  const sealed = on.filter((f) => f.properties.sealed).length;
  const rough = on.filter((f) => !f.properties.placed).length;
  return {
    check: applies(label, `${plural(on.length, 'record')}${ft.length ? `, ${ft[0] === ft[ft.length - 1] ? ft[0] : `${ft[0]} to ${ft[ft.length - 1]}`} ft deep` : ''}${sealed ? `, ${sealed} sealed` : ''}.${
      rough ? ` ${rough === on.length ? (rough === 1 ? 'It is' : 'All are') : `${rough} ${rough === 1 ? 'is' : 'are'}`} only roughly located and may be on other land.` : ''} See Nearby.`),
    near, stats,
  };
}

/** Provincial drains and waterways: drain centreline to parcel edge. */
export const DRAIN_M = 60;
export function drainCheck(parcel, fc) {
  const label = 'Provincial drain or waterway alongside';
  if (!fc?._scoped) return unknown(label);
  // Nearest first, so a drain drawn in several pieces keeps its closest one.
  const by = new Map();
  for (const { properties: p, _m } of nearParcel(parcel, fc.features, DRAIN_M)) {
    const key = `${p.name || 'Unnamed'} (${p.type.toLowerCase()}`;
    if (!by.has(key)) by.set(key, `${key}${_m < 1 ? ', touches the parcel' : ''})`);
  }
  const names = [...by.values()];
  return names.length
    ? applies(label, `${names.join('; ')}. Work on or near it may need provincial approval.`)
    : clear(label, `None within ${DRAIN_M} m. Municipal drains are not mapped, so ask the municipality.`);
}

/** Up to three named areas within 1 km, nearest first, with the overlap. */
function areaFindings(label, parcel, fc, name, note, none) {
  if (!fc?._scoped) return unknown(label);
  const by = new Map();
  for (const f of nearParcel(parcel, fc.features, 1000)) {
    const pct = f._m < 1 ? coveragePct(parcel, [f]) : 0;
    const where = pct >= MIN_PCT ? `on the parcel${part(pct)}` : f._m < NEAR_EDGE_M ? 'next to the parcel' : `${metres(f._m)} away`;
    const key = name(f.properties);
    const had = by.get(key);
    if (!had || pct > had.pct) by.set(key, { pct, m: f._m, line: `${key}, ${where}` });
  }
  if (!by.size) return clear(label, none);
  const list = [...by.values()].sort((a, b) => b.pct - a.pct || a.m - b.m);
  return applies(label, `${list.slice(0, 3).map((h) => h.line).join('; ')}${list.length > 3 ? `; and ${list.length - 3} more` : ''}. ${note}`);
}
export const wildlifeCheck = (parcel, fc) => areaFindings('Wildlife lands within 1 km', parcel, fc,
  (p) => (p.kind === 'refuge' ? `${p.name} (${p.type.toLowerCase()})` : p.name || p.type),
  'Hunting and access rules can apply.', 'No wildlife management area, refuge or special conservation area.');
export const treatyCheck = (parcel, fc) => areaFindings('Treaty land claims within 1 km', parcel, fc,
  (p) => (p.kind === 'purchase' ? `${p.name}, purchased land` : `${p.name}, selected Crown land${p.status ? ` (${p.status})` : ''}`),
  'Confirm the current status with the province.', 'No treaty land entitlement selection or purchase. Existing reserves are not in this layer.');
