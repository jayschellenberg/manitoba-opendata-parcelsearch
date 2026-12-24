// report.html: one-page preliminary property report for a single parcel.
//
//   report.html?muni=<Muni_Name_With_Typ>&roll=<Roll_No_Txt>
//
// Opened from the parcel summary card ("Preliminary Report"). It fetches
// everything itself through the same arcgis.js loaders the app uses, so a
// figure here can never disagree with the grid, and the URL is shareable.
// Public data only: no sales, no subscriber data. What it prints is decided
// in lib/reportData.js (unit-tested); this module fetches and lays out.

import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  MB_PARCEL_DATA_CDN, setRollEntrySnapshot, fetchAllParcelsInMunicipality, canonicalRoll,
  acresFromFrontageField, fetchZoningOverlap, fetchDevPlanOverlap, joinTopNByArea,
  fetchFloodForMuni, fetchWaterForMuni, fetchParcelMascForMuni, fetchLandfactsForMuni,
  fetchMfNewbuildForMuni, fetchContaminatedSites, fetchTrafficStations, fetchTrafficHistory,
  fetchTrafficFlow, joinFlowHistory, fetchFloodOverlay, fetchWaterIndex,
  fetchSoilfactsForMuni, fetchSoilSurveyForParcels,
} from '../arcgis.js';
import { lookupAssessment } from '../assessmentIndex.js';
import { fetchWaterRightsAt } from '../wallas.js';
import { soilSurveyComponentsFromMatches } from '../soilSurvey.js';
import { soilMatchesFromShard, soilRollKey } from '../lib/soilfacts.js';
import { cliClassRollup } from '../lib/cliRollup.js';
import { fetchSpecialPlanningAreas } from '../lib/specialPlanningAreas.js';
import { fetchNewPlans } from '../lib/newPlans.js';
import { fetchRuralLayersAt, wellLine, aquiferText } from '../lib/ruralLayers.js';
import {
  STATE_WORD, zoningChangeCheck, specialAreaCheck, newPlanFindings, newerThan, floodChecks,
  capabilityText, soilNamesText, waterCheck, tileCheck, irrigationCheck, highwayCheck, contaminatedFindings,
  wellFindings, drainCheck, wildlifeCheck, treatyCheck, WELL_NEAR_M,
} from '../lib/ruralChecks.js';
import { readLandfacts, landMix, croppedYears, observedYears, lastThree } from '../lib/landfacts.js';
import { readMfnb, primaryEvent, mfnbDu } from '../lib/mfNewbuild.js';
import { csdCodesFor, isUnorganizedPlace } from '../lib/censusCsd.js';
import {
  bboxOf, centreOf, nearby, clean, fmtDistance, fmtMoney, fmtInt, zoningText, bylawText,
  CENSUS_FIELDS, censusColumns, nearbyTraffic, settle, pageFooterCss, isBlankCanvas,
} from '../lib/reportData.js';
import { searchBox, zoningChangesNear } from '../lib/zoningChangesNear.js';
import { renderAssessmentHistory } from './assessmentHistory.js';
import { enableCopy } from './copyWord.js';

const CENSUS_SUMMARY_URL = import.meta.env?.VITE_CENSUS_SUMMARY_URL
  || 'https://housing-economic-data.vercel.app/data/housing/census-summary.json';
const ESRI_IMAGERY = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sources = [];           // [{what, detail}] for the Sources & vintage section
const cite = (what, detail) => sources.push({ what, detail });

function section(id, title, html) {
  const el = $(id);
  if (!el) return;
  el.innerHTML = `<h2>${esc(title)}</h2>${html}`;
  el.hidden = false;
}
const dl = (pairs) => `<dl class="rp-dl">${pairs.filter(([, v]) => v != null && v !== '')
  .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
const NOT_LOADED = '<p><strong>Could not be checked:</strong> the data did not load. Reload the report.</p>';
/** Site checks as a table; the state is a word as well as bold, for print. */
const checkTable = (rows) => `<table class="rp-table"><thead><tr><th>Check</th><th>Result</th><th>Finding</th></tr></thead><tbody>${rows.map((r) => {
  const word = STATE_WORD[r.state];
  return `<tr><td>${esc(r.label)}</td><td>${r.state === 'clear' ? word : `<strong>${word}</strong>`}</td><td>${esc(r.text)}</td></tr>`;
}).join('')}</tbody></table>`;
/** A zoning query that failed comes back empty and flagged; treat as not loaded. */
const whole = (fc) => (fc && !fc._failed ? fc : undefined);
const unavailable = (what) => `<p class="rp-muted">${esc(what)} could not be loaded.</p>`;

async function main() {
  const params = new URLSearchParams(location.search);
  const muni = (params.get('muni') || '').trim();
  const roll = canonicalRoll(params.get('roll') || '');
  if (!muni || !roll) {
    $('rp-status').textContent = 'Open this report from a parcel in the search (it needs a municipality and roll number).';
    return;
  }
  $('rp-status').textContent = 'Loading parcel…';

  // Parcel record and geometry from the Roll Entry snapshot (the live
  // provincial service needs a token since 2026-11-17).
  const manifest = await fetch(`${MB_PARCEL_DATA_CDN}/rollentry-snapshot/_index.json`).then((r) => r.json());
  setRollEntrySnapshot(manifest);
  const entry = manifest.munis?.[muni];
  const muniFc = await fetchAllParcelsInMunicipality(muni);
  const subject = muniFc.features.find((f) => f.properties?.Roll_No_Txt === roll);
  if (!entry || !subject) {
    $('rp-status').textContent = `Roll ${roll} was not found in ${muni} in the ${manifest.snapshot_date} snapshot.`;
    return;
  }
  const p = subject.properties;
  const muniNo = Number(entry.muni_no);
  const subjectFc = { type: 'FeatureCollection', features: [subject] };
  const at = centreOf(subject.geometry);
  cite('Parcel (Roll Entry)', `Province of Manitoba, snapshot ${manifest.snapshot_date}. Open Government Licence - Manitoba.`);

  document.title = `${p.Property_Address || `Roll ${roll}`} · Preliminary Report`;
  $('rp-title').textContent = p.Property_Address || `Roll ${roll}`;
  $('rp-sub').textContent = `${muni} · Roll ${roll}`;
  $('rp-date').textContent = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  $('rp-status').textContent = 'Loading data…';

  renderMap(subject);

  const acres = acresFromFrontageField(p.Frontage_or_Area);
  section('rp-parcel', 'Parcel', dl([
    ['Civic address', esc(p.Property_Address || '—')],
    ['Municipality', esc(muni)],
    ['Roll number', esc(roll)],
    ['Roll frontage / area', esc(p.Frontage_or_Area || '—')],
    ['Acres (roll)', acres ? acres.toFixed(2) : null],
    ['Dwelling units', esc(p.Dwelling_Units ?? '—')],
    ['Assessment roll', esc(p.Asmt_Roll || '')],
    ['Centre', at ? `${at.lat.toFixed(5)}, ${at.lon.toFixed(5)}` : null],
    ['MAO report', p.Asmt_Rpt_Url ? `<a href="${esc(p.Asmt_Rpt_Url)}" target="_blank" rel="noreferrer">Open on Manitoba Assessment Online</a>` : null],
  ]));

  const [asmt, asmtMeta, zoningRaw, zoningNearRaw, devRaw, flood, water, masc, landfacts, mfnb, contam, stations, traffic, census,
    waterIdx, waterRights, flow, spa, plans, dfa, f200, hist, sma, soilShard, ruralAt] = await Promise.all([
    settle(lookupAssessment({ muni_no: muniNo, roll_no_txt: roll })),
    settle(fetch(`${MB_PARCEL_DATA_CDN}/assessment/_index.json`).then((r) => r.json()).then((j) => j.metadata)),
    settle(fetchZoningOverlap(subjectFc)),
    // Every zoning polygon reaching into a 1 km box around the parcel, for
    // the zoning-changes table under Nearby.
    settle(at ? fetchZoningOverlap({ type: 'FeatureCollection', features: [searchBox(at, 1000)] }) : null),
    settle(fetchDevPlanOverlap(subjectFc)),
    settle(fetchFloodForMuni(muni)),
    settle(fetchWaterForMuni(muni)),
    settle(fetchParcelMascForMuni(muni)),
    settle(fetchLandfactsForMuni(muni)),
    settle(fetchMfNewbuildForMuni(muni)),
    settle(fetchContaminatedSites()),
    settle(fetchTrafficStations()),
    settle(fetchTrafficHistory()),
    settle(fetch(CENSUS_SUMMARY_URL).then((r) => (r.ok ? r.json() : null))),
    settle(fetchWaterIndex()),
    settle(fetchWaterRightsAt(bboxOf(subject.geometry))),
    settle(fetchTrafficFlow()),
    settle(fetchSpecialPlanningAreas()),
    settle(fetchNewPlans()),
    ...['dfa', 'f200', 'hist', 'sma'].map((k) => settle(fetchFloodOverlay(k))),
    settle(fetchSoilfactsForMuni(muni)),
    settle(fetchRuralLayersAt(bboxOf(subject.geometry))),
  ]);
  const zoningFc = whole(zoningRaw);
  const zoningNearFc = whole(zoningNearRaw);
  const devFc = whole(devRaw);

  // Assessment
  if (asmt) {
    section('rp-assessment', 'Assessment', dl([
      ['Tax year', esc(asmt.year)],
      ['Land', fmtMoney(asmt.land)],
      ['Buildings', fmtMoney(asmt.buildings)],
      ['Total', `<strong>${fmtMoney(asmt.total)}</strong>`],
      ['Building share', Number.isFinite(asmt.pctBuildings) ? `${Math.round(asmt.pctBuildings * 100)}%` : null],
      ['Class', esc(asmt.class)],
      ['Tax status', esc(asmt.tax_status)],
    ]) + '<div id="rp-asmt-history"></div>');
    cite('Assessment', `Manitoba Assessment Online public summaries${asmtMeta?.source_modified ? `, archive as of ${String(asmtMeta.source_modified).slice(0, 10)}` : ''}. Contains information from the Government of Manitoba, licensed under the OpenMB Information and Data Use Licence. Not an official assessment record; confirm with MAO before relying on it.`);
    await settle(renderAssessmentHistory($('rp-asmt-history'), { muniNo, roll, cite }));
  } else {
    section('rp-assessment', 'Assessment', `<p>Roll total on the ${esc(manifest.snapshot_date)} snapshot: <strong>${esc(p.Total_Value || '—')}</strong>. No assessment-archive row was found for this roll.</p>`);
  }

  // Zoning and development plan
  const zMatches = zoningFc ? joinTopNByArea(subjectFc, zoningFc, 2).get(p.OBJECTID) : null;
  const dMatches = devFc ? joinTopNByArea(subjectFc, devFc, 2).get(p.OBJECTID) : null;
  section('rp-zoning', 'Zoning and development plan', (zoningFc === undefined && devFc === undefined) ? unavailable('Zoning') : dl([
    ['Zoning', zoningFc ? esc(zoningText(zMatches)) || (zMatches?.length ? 'Mapped here, but the layer gives no zone name' : 'No zoning polygon intersects this parcel') : 'Could not be loaded'],
    ['Zoning by-law', esc(bylawText(zMatches)) || null],
    ['Development plan', devFc ? esc(zoningText(dMatches)) || (dMatches?.length ? 'Mapped here, but the layer gives no designation name' : 'No designation intersects this parcel') : 'Could not be loaded'],
    ['Development plan by-law', esc(bylawText(dMatches, ['DP_BYLAW', 'DPA_BYLAW'])) || null],
    ['Planning district', esc(clean(zMatches?.[0]?.feature?.properties?.PLANNINGDISTRICT) || clean(dMatches?.[0]?.feature?.properties?.PLANNINGDISTRICT))],
  ]) + '<p class="rp-note">From the province\'s zoning and development-plan layers. Confirm the current by-law text and any amendments with the municipality or planning district.</p>');
  cite('Zoning, development plan', 'Manitoba Zoning By-Laws and Development Plan Designations (live). Open Government Licence - Manitoba.');

  // Flood and water
  const waterBuilt = String(waterIdx?._meta?.generated_at || '').slice(0, 10);
  const floodRows = floodChecks(subject, roll, flood, { dfa, f200, hist, sma });
  const wells = wellFindings(subject, ruralAt?.wells);
  const waterRows = [
    waterCheck(water, roll, { isNew: newerThan(subject, plans, waterBuilt) }),
    tileCheck(subject, waterRights?.tile),
    irrigationCheck(subject, waterRights?.irrigation),
    wells.check,
    drainCheck(subject, ruralAt?.drains),
  ];
  section('rp-flood', 'Flood and water', checkTable([...floodRows, ...waterRows])
    + '<p class="rp-note">Screening only. Designated Flood Area status, flood-proofing levels and permits are set by Manitoba Transportation and Infrastructure. Percentages are of the parcel.</p>');
  cite('Flood zones', 'MBFloodMapping layers (Designated Flood Areas, 1-in-200, 1997/2009/2011 extents, Special Management Area).');
  cite('Water frontage', `Mapped water within 50 m${waterBuilt ? `, table built ${waterBuilt}` : ''}.`);
  cite('Water wells', "Manitoba GWDrill (live): drillers' and consultants' logs. The province says it is not a full list of wells and should not be the only source. OpenMB Information and Data Use Licence.");
  cite('Drains and waterways', 'Provincial Waterways (live). OpenMB Information and Data Use Licence.');
  cite('Tile drainage, irrigation', 'Manitoba Water Licensing Portal (WALLAS), licensed works only (live).');

  // Land: rural parcels only. Land facts exist for 20 acres and up; a MASC
  // rating alone is shown from 10 acres, since a town lot can overlap a
  // rated quarter without the rating meaning anything for it.
  const lf = landfacts ? readLandfacts(landfacts[roll]) : null;
  const rural = !!lf || (acres ?? 0) >= 10;
  const m = masc && rural ? masc[roll] : null;
  // Soil: the pre-built overlap where there is one, else the live survey.
  let soil = rural ? soilMatchesFromShard(soilShard, soilRollKey(p)) : null;
  let soilFailed = false;
  if (rural && !soil) {
    const live = await settle(fetchSoilSurveyForParcels(subjectFc));
    soilFailed = !live || !!live._failedBatches;
    if (!soilFailed) soil = joinTopNByArea(subjectFc, live, Infinity).get(p.OBJECTID) || [];
  }
  const comps = soil?.length ? soilSurveyComponentsFromMatches(soil, { maxRows: Infinity }) : [];
  if (rural) {
    const mix = lf ? landMix(lf) : null;
    section('rp-land', 'Land', dl([
      ['MASC soil productivity', masc == null ? 'No ratings loaded for this municipality' : m ? esc(`${m.rating}${m.label ? ` (${m.label})` : ''}${m.ra ? `, risk area ${m.ra}` : ''}`) : 'Not rated'],
      ['Agricultural capability (CLI)', soilFailed ? 'Could not be loaded' : esc(capabilityText(cliClassRollup(comps))) || 'No soil survey here'],
      ['Main soils', esc(soilNamesText(comps))],
      ['Cultivated (2021-2025)', mix?.cult != null ? `${Math.round(mix.cult * 100)}%` : null],
      ['Pasture / bush / wetland / other', mix ? [mix.past, mix.bush, mix.wet, mix.other].map((v) => (v != null ? `${Math.round(v * 100)}%` : '—')).join(' / ') : null],
      ['Years mostly cropped', lf ? `${croppedYears(lf)} of ${observedYears(lf)} observed years, 2009-2025` : null],
      ['Main cover, recent years', lf ? esc(lastThree(lf).map((r) => `${r.year} ${r.label}`).join(' · ')) : null],
      ['Relief / mean slope', lf && Number.isFinite(lf.rel) ? `${lf.rel} m / ${Number.isFinite(lf.slp) ? `${lf.slp}°` : '—'}` : null],
    ]) + `<p class="rp-note">${lf ? 'Cover and crops are read from satellite images: go by the pattern, not any one year.' : 'No crop history: it covers MASC-rated parcels of 20 acres and up.'} Capability runs from Class 1 (best) to 7; letters are limits, such as W for wetness.</p>`);
    cite('Soils', 'Manitoba Soil Survey, agricultural capability. Open Government Licence - Manitoba.');
    cite('Land', 'MASC SearchLand ratings; AAFC Annual Crop Inventory, NRCan MRDEM-30 (OGL - Canada).');
  }

  // Nearby: zoning changes, contaminated sites, new multi-family, traffic
  const nearHtml = [];
  if (!zoningNearFc?.features) nearHtml.push(`<h3>Zoning changes within 1 km</h3>${NOT_LOADED}`);
  else {
    const hits = zoningChangesNear(zoningNearFc.features, at, 1000, 10);
    nearHtml.push(`<h3>Zoning changes within 1 km</h3>${hits.length
      ? `<table class="rp-table"><thead><tr><th>Zone</th><th>Change</th><th>Municipality</th><th>Distance</th></tr></thead><tbody>${hits.map((h) => `<tr><td>${esc([h.zone, h.zoneName && h.zoneName !== h.zone ? h.zoneName : ''].filter(Boolean).join(' '))}</td><td>${esc(h.change)}</td><td>${esc(h.municipality)}</td><td>${h.m < 1 ? 'On the parcel' : fmtDistance(h.m)}</td></tr>`).join('')}</tbody></table>`
      : '<p>No amended zoning polygon within 1 km.</p>'}<p class="rp-note">Zoning polygons the province's layer records as amended since the parent by-law, measured from the parcel's centre to the polygon's edge. The layer publishes no dates, and there is no province-wide feed of open applications; ask the municipality or planning district about anything pending.</p>`);
  }
  const cs = contaminatedFindings(subject, contam);
  nearHtml.push(`<h3>Contaminated and impacted sites within 1 km of the parcel</h3>${!contam?.features?.length ? NOT_LOADED : cs.near.length
    ? `<table class="rp-table"><thead><tr><th>Site</th><th>Address</th><th>Group</th><th>Distance</th></tr></thead><tbody>${cs.near.slice(0, 8).map((h) => `<tr><td>${esc(h.properties?.NAME)}</td><td>${esc(h.properties?.ADDRESS)}</td><td>${esc(h.properties?.CSGROUP)}</td><td>${h._m < 1 ? 'On the parcel' : fmtDistance(h._m)}</td></tr>`).join('')}</tbody></table>${cs.near.length > 8 ? `<p class="rp-note">${cs.near.length - 8} more not shown.</p>` : ''}`
    : '<p>None listed in the provincial registry.</p>'}`);
  cite('Contaminated sites', 'Manitoba Contaminated Sites Registry (live CSV). Contains information from the Government of Manitoba, licensed under the OpenMB Information and Data Use Licence.');
  if (!ruralAt?.wells) nearHtml.push(`<h3>Water well records within ${WELL_NEAR_M} m of the parcel</h3>${NOT_LOADED}`);
  else {
    nearHtml.push(`<h3>Water well records within ${WELL_NEAR_M} m of the parcel</h3>${wells.near.length
      ? `<table class="rp-table"><thead><tr><th>Record</th><th>Aquifer</th><th>Status</th><th>Distance</th></tr></thead><tbody>${wells.near.slice(0, 6).map((f) => { const w = f.properties; return `<tr><td>${esc(wellLine(w))}</td><td>${esc(aquiferText(w) || '—')}</td><td>${esc(w.sealed ? 'Sealed' : w.status && w.status !== 'unknown' ? w.status[0].toUpperCase() + w.status.slice(1) : '—')}</td><td>${f._m < 1 ? 'On the parcel' : fmtDistance(f._m)}${w.placed ? '' : ' (rough)'}</td></tr>`; }).join('')}</tbody></table>`
      : '<p>None on record.</p>'}<p class="rp-note">${wells.near.length > 6 ? `${wells.near.length - 6} more not shown. ` : ''}${esc(wells.stats)} ${wells.near.length ? '"Rough" means plotted only to the quarter section or so.' : ''}</p>`);
  }
  const np = newPlanFindings(subject, plans);
  if (np.near.length) {
    nearHtml.push(`<h3>New survey plans within 1 km of the parcel</h3><table class="rp-table"><thead><tr><th>Plan</th><th>Lots</th><th>First seen by</th><th>Distance</th></tr></thead><tbody>${np.near.slice(0, 8).map((f) => `<tr><td>${esc(f.properties.plan)}</td><td>${esc(f.properties.lots)}</td><td>${esc(f.properties.by)}</td><td>${f._m < 1 ? 'Touches the parcel' : fmtDistance(f._m)}</td></tr>`).join('')}</tbody></table>${np.near.length > 8 ? `<p class="rp-note">${np.near.length - 8} more not shown.</p>` : ''}`);
  }
  cite('New survey plans', `Rolls added between weekly Roll Entry snapshots, with plan numbers from assessment legal descriptions${plans?._meta?.last_snapshot ? `, to ${plans._meta.last_snapshot}` : ''}.`);
  if (mfnb && muniFc) {
    const rolls = new Map(muniFc.features.map((f) => [f.properties?.Roll_No_Txt, f]));
    const feats = Object.entries(mfnb).map(([r, v]) => ({ r, mf: readMfnb(v), f: rolls.get(r) }))
      .filter((x) => x.mf && x.f).map((x) => ({ ...x.f, _mf: x.mf }));
    const hits = nearby(feats, at, 3000, 6);
    nearHtml.push(`<h3>New multi-family buildings within 3 km (2016 on)</h3>${hits.length
      ? `<table class="rp-table"><thead><tr><th>Address</th><th>Units</th><th>Year</th><th>Distance</th></tr></thead><tbody>${hits.map((h) => `<tr><td>${esc(h.properties?.Property_Address)}</td><td>${esc(mfnbDu(h._mf) ?? '')}</td><td>${esc(primaryEvent(h._mf)?.y ?? '')}</td><td>${fmtDistance(h._m)}</td></tr>`).join('')}</tbody></table>`
      : '<p>None detected.</p>'}<p class="rp-note">Detected from jumps in assessed building value on rolls with 3 or more units; years are assessment years and trail completion by about a year. Outside Winnipeg there is no province-wide building-permit feed.</p>`);
  }
  const tr = nearbyTraffic(stations, traffic, at, 10000, 3);
  if (!stations || !traffic) nearHtml.push(`<h3>Highway traffic counts within 10 km</h3>${NOT_LOADED}`);
  else {
    nearHtml.push(`<h3>Highway traffic counts within 10 km</h3>${tr.length
      ? `<table class="rp-table"><thead><tr><th>Highway</th><th>Location</th><th>AADT</th><th>Annual change</th><th>Distance</th></tr></thead><tbody>${tr.map((t) => `<tr><td>${esc(t.highway)}</td><td>${esc(t.location)}</td><td>${fmtInt(t.aadt)} (${t.year})</td><td>${t.cagr != null ? `${t.cagr >= 0 ? '+' : ''}${t.cagr.toFixed(1)}%/yr since ${t.fromYear}` : '—'}</td><td>${fmtDistance(t.m)}</td></tr>`).join('')}</tbody></table>`
      : '<p>No count station within 10 km.</p>'}`);
    cite('Traffic', 'Traffic on Manitoba Highways, Manitoba Highway Traffic Information System (Manitoba Transportation and Infrastructure / University of Manitoba). Contains information from the Government of Manitoba, licensed under the OpenMB Information and Data Use Licence.');
  }
  if (nearHtml.length) section('rp-nearby', 'Nearby', nearHtml.join(''));

  // Every check in one place, clear answers included.
  section('rp-checks', 'Site checks', checkTable([
    zoningChangeCheck(zoningFc && (zMatches || [])),
    specialAreaCheck(subject, spa),
    np.check,
    ...floodRows,
    ...waterRows,
    cs.check,
    highwayCheck(subject, flow && joinFlowHistory(flow, traffic)),
    wildlifeCheck(subject, ruralAt?.wildlife),
    treatyCheck(subject, ruralAt?.treaty),
  ]) + '<p class="rp-note">Bold means something applies or needs a look. "Not checked" and "No record" are not the same as clear. Not covered here: heritage, Crown land, conservation agreements, existing reserves, livestock operations and setbacks, municipal drains, pipelines and utility easements.</p>');
  cite('Wildlife lands', 'Manitoba Wildlife Lands: management areas, refuges, special conservation areas (live). OpenMB Information and Data Use Licence.');
  cite('Treaty land claims', 'Treaty Land Entitlement selections and acquisitions (live). OpenMB Information and Data Use Licence.');
  cite('Highways', 'MHTIS traffic flow segments (Manitoba Transportation and Infrastructure / University of Manitoba); counts from the annual reports where published.');
  cite('Special planning area', 'Inland Port Special Planning Area, Manitoba Regulation 48/2016.');

  // Census
  renderCensus(census, muni);

  section('rp-sources', 'Sources and vintage', `<ul>${sources.map((s) => `<li><strong>${esc(s.what)}:</strong> ${esc(s.detail)}</li>`).join('')}</ul>`);
  $('rp-status').hidden = true;
  const pageCss = document.createElement('style');
  pageCss.textContent = pageFooterCss(`${$('rp-title').textContent} · ${$('rp-sub').textContent} · ${$('rp-date').textContent}`);
  document.head.append(pageCss);
  $('rp-print').disabled = false;
  enableCopy();
}

function renderCensus(summary, muni) {
  if (!summary) {
    section('rp-census', 'Community (census)', unavailable('Census figures'));
    return;
  }
  const uids = csdCodesFor(muni, summary.regions);
  if (!uids.length) {
    section('rp-census', 'Community (census)', `<p>${isUnorganizedPlace(muni)
      ? `${esc(muni)} is not a census subdivision; Statistics Canada reports it inside an unorganized division.`
      : `No census subdivision matched ${esc(muni)}.`} Manitoba and Winnipeg CMA figures follow for reference.</p>${censusTable(censusColumns(summary, []).columns)}`);
  } else {
    const { columns } = censusColumns(summary, uids);
    section('rp-census', 'Community (census)', censusTable(columns));
  }
  cite('Census', `${summary.source} (${summary.regions.find((r) => r.uid === '46')?.year ?? ''}). Statistics Canada Open Licence.`);
}

function censusTable(columns) {
  if (!columns.length) return '';
  return `<table class="rp-table rp-census"><thead><tr><th></th>${columns.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${
    CENSUS_FIELDS.map(([k, label, fmt]) => `<tr><th>${esc(label)}</th>${columns.map((c) => `<td>${esc(fmt(c[k]))}</td>`).join('')}</tr>`).join('')
  }</tbody></table>`;
}

function renderMap(subject) {
  const el = $('rp-map');
  if (!el) return;
  const map = new maplibregl.Map({
    container: el,
    style: {
      version: 8,
      sources: {
        imagery: { type: 'raster', tiles: [ESRI_IMAGERY], tileSize: 128, maxzoom: 18,
          attribution: 'Imagery: Esri, Maxar, Earthstar Geographics' },
        parcel: { type: 'geojson', data: subject },
      },
      layers: [
        // No fade: a print or a background tab may never run the frames a
        // fade-in needs, leaving the imagery at opacity 0.
        { id: 'imagery', type: 'raster', source: 'imagery', paint: { 'raster-fade-duration': 0 } },
        { id: 'parcel-line', type: 'line', source: 'parcel', paint: { 'line-color': '#ffd400', 'line-width': 3 } },
      ],
    },
    interactive: false,
    attributionControl: { compact: false },
    preserveDrawingBuffer: true,
    // Twice the screen's detail (with the half-size tiles above), for paper.
    pixelRatio: 2,
  });
  const bb = (() => {
    const pts = subject.geometry.type === 'Polygon' ? subject.geometry.coordinates.flat() : subject.geometry.coordinates.flat(2);
    const xs = pts.map((q) => q[0]); const ys = pts.map((q) => q[1]);
    return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
  })();
  map.fitBounds(bb, { padding: 60, maxZoom: 18, duration: 0 });
  // Once everything has drawn, freeze the map into an <img>: a WebGL canvas
  // can print blank, an image always prints. Attribution stays as a caption.
  let frozen = false;
  // A tab that is not in front draws nothing: try again each second, and as
  // soon as the tab is shown, rather than keep an empty picture.
  let timer = null;
  const retry = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (!frozen) { map.once('idle', freeze); map.triggerRepaint(); } }, 1000);
  };
  document.addEventListener('visibilitychange', () => { if (!frozen && !document.hidden) { map.once('idle', freeze); map.triggerRepaint(); } });
  const freeze = () => {
    if (frozen) return;
    try {
      if (isBlankCanvas(map.getCanvas())) { retry(); return; }
      frozen = true;
      const img = new Image();
      img.alt = 'Aerial view of the parcel with its boundary outlined';
      img.className = 'rp-map-img';
      img.src = map.getCanvas().toDataURL('image/png');
      const cap = document.createElement('figcaption');
      cap.className = 'rp-note';
      cap.textContent = 'Parcel outline from the Roll Entry snapshot (simplified; not a survey). Imagery: Esri, Maxar, Earthstar Geographics.';
      el.replaceWith(img);
      img.after(cap);
      map.remove();
    } catch (err) { console.warn('map snapshot failed', err); }
  };
  map.once('idle', freeze);
  // A background tab may never reach 'idle'; printing must still get an image.
  window.addEventListener('beforeprint', () => { if (!frozen) { map.redraw(); freeze(); } });
  cite('Imagery', 'Esri World Imagery (display only).');
}

$('rp-print')?.addEventListener('click', () => window.print());
main().catch((err) => {
  console.error(err);
  $('rp-status').textContent = `The report could not be built: ${err.message}`;
});
