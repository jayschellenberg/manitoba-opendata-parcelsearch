/*
 * Sales history dialog — every sale on one property, from the local MAO
 * sales archive, with no comp-search filter applied.
 *
 * Ported from the Winnipeg app (WpgOpenData/ParcelSearch, same file) on
 * 2026-12-01. Ways in:
 *   - the map popup's "Sales history" link: opened with the parcel's
 *     municipality and roll, runs at once;
 *   - the Sales Analysis "Sales history…" button: an empty form taking a
 *     municipality and a roll number or part of a street address — or a
 *     LINC ("168R707400000", lib/linc.js) on its own, which names both.
 *
 * WHERE THE SALES COME FROM. The imported MAO sales database first
 * (lib/salesStore.js) — the municipality's whole shard, so the history is
 * not cut by whatever dates or sale types the last comp search used. Each
 * shard is parsed once and cached until the archive is re-imported. With
 * no database imported, the sales currently loaded on the Sales tab (a
 * pasted or uploaded set) are used instead, and the status line says so.
 * Nothing is fetched over the network and the sale data never leaves the
 * browser (it is subscriber data).
 *
 * The archive only holds what the scrape has reached, so the dialog also
 * links the roll's Manitoba Assessment Online report where the caller
 * knows it (Jason, 2026-12-01).
 *
 * The Sales grid is deliberately left alone (see lib/salesHistory.js): a
 * lookup must not cost the user their comp search.
 */

import { salesHistoryFor, saleDateSpan, matchQuery } from './lib/salesHistory.js';
import { parseSalesCsv } from './lib/salesCsvParse.js';
import { parseSaleDate } from './lib/saleDate.js';
import { muniIdentitiesMatch } from './lib/muniIdentity.js';
import { formatMuniWithNumber } from './lib/muniLabel.js';
import { salesDbAvailable, describeImport, getSalesFor } from './lib/salesStore.js';
import { safeExternalUrl } from './lib/safeUrl.js';
import { appendN1Links } from './lib/n1Link.js';
import { parseLinc } from './lib/linc.js';
import { municipalityFeatures } from './lib/muniAt.js';
import { canonicalRoll, searchParcels } from './arcgis.js';

const $ = (id) => document.getElementById(id);
const helpers = { canonicalRoll, saleDateValue: parseSaleDate };

let wired = false;
let runId = 0;
let hooks = { getLoadedSales: () => null };
// Parsed shards, keyed by muni_no; dropped when the archive is re-imported.
let shardCache = { key: null, byMuni: new Map() };

const money = (v) => (v == null ? '—' : `$${Math.round(v).toLocaleString('en-CA')}`);
const rollText = (r) => String(r || '').replace(/\.000$/, '');
const isoDay = (ms) => (ms == null ? '' : new Date(ms).toISOString().slice(0, 10));

function setStatus(msg) { $('sales-history-status').textContent = msg || ''; }

async function archiveInfo() {
  if (!salesDbAvailable()) return { present: false };
  return describeImport().catch(() => ({ present: false }));
}

function loadedRecords() {
  const recs = hooks.getLoadedSales?.();
  return Array.isArray(recs) && recs.length ? recs : null;
}

/** True when there is anything to look in: an archive or loaded sales. */
export async function salesHistoryAvailable() {
  if (loadedRecords()) return true;
  return !!(await archiveInfo()).present;
}

/**
 * Municipalities the dialog can look in, for the form's datalist: a Map of
 * the label shown → the archive's municipality name the lookup matches on.
 * Labels read like the Search form's municipality checkboxes,
 * "NIVERVILLE (TOWN) - 307" (Jason, 2026-12-17), not the archive's
 * "TOWN OF NIVERVILLE". Loaded sales with no archive keep their own name.
 */
async function knownMunicipalities() {
  const out = new Map();
  const info = await archiveInfo();
  const names = [];
  for (const m of info.munis || []) {
    if (!m?.municipality) continue;
    out.set(formatMuniWithNumber(m.list_name || m.municipality, m.muni_no), m.municipality);
    names.push(m.municipality);
  }
  for (const r of loadedRecords() || []) {
    const n = String(r.municipality || '').trim();
    if (!n || names.some((k) => muniIdentitiesMatch(k, n))) continue;
    out.set(n, n);
    names.push(n);
  }
  return new Map([...out].sort((a, b) => a[0].localeCompare(b[0])));
}

let muniByLabel = new Map();

/** What the municipality box holds → the name the lookup matches on. */
async function resolveMuni(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  if (!muniByLabel.size) muniByLabel = await knownMunicipalities().catch(() => new Map());
  const upper = t.toUpperCase();
  for (const [label, name] of muniByLabel) if (label.toUpperCase() === upper) return name;
  if (/^\d+$/.test(t)) {
    const info = await archiveInfo();
    const hit = (info.munis || []).find((m) => Number(m?.muni_no) === Number(t));
    if (hit?.municipality) return hit.municipality;
  }
  const numbered = /^(.*\S)\s+-\s+(\d+)$/.exec(t);
  if (numbered) {
    const info = await archiveInfo();
    const hit = (info.munis || []).find((m) => Number(m?.muni_no) === Number(numbered[2]));
    if (hit?.municipality) return hit.municipality;
    return numbered[1];
  }
  return t;
}

/** The label the box should show for an archive municipality name. */
function labelForName(name) {
  for (const [label, n] of muniByLabel) if (n === name) return label;
  return name;
}

/**
 * One municipality's records and where they came from, or null when
 * neither source has that municipality.
 */
async function loadSource(municipality) {
  const info = await archiveInfo();
  if (info.present) {
    const key = `${info.imported_at}|${info.generated_at}|${info.sales}`;
    if (shardCache.key !== key) shardCache = { key, byMuni: new Map() };
    const hit = (info.munis || []).find((m) => muniIdentitiesMatch(m.municipality, municipality))
      || (info.munis || []).find((m) => muniIdentitiesMatch(m.municipality, municipality, { allowTypeFallback: true }));
    if (hit) {
      const id = String(hit.muni_no);
      if (!shardCache.byMuni.has(id)) {
        const recs = await getSalesFor([id]);
        shardCache.byMuni.set(id, recs.length ? parseSalesCsv(recs[0].csv) : []);
      }
      const records = shardCache.byMuni.get(id);
      if (records.length) return { records, label: 'the MAO sales database', municipality: hit.municipality, muniNo: Number(hit.muni_no) };
    }
  }
  const loaded = (loadedRecords() || [])
    .filter((r) => muniIdentitiesMatch(r.municipality, municipality, { allowTypeFallback: true }));
  if (loaded.length) return { records: loaded, label: 'the sales loaded on the Sales tab', municipality };
  return null;
}

function renderChoices(matches, municipality) {
  const $c = $('sales-history-choices');
  $c.textContent = '';
  if (!matches?.length) { $c.hidden = true; return; }
  const p = document.createElement('span');
  p.textContent = 'Several parcels match — pick one, or ';
  $c.appendChild(p);
  const mk = (text, rolls, label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'parcel-list-modal-btn';
    b.textContent = text;
    b.addEventListener('click', () => showFor({ municipality, rolls, label }));
    $c.appendChild(b);
  };
  mk(`all ${matches.length}`, matches.map((m) => m.roll), `${matches.length} parcels`);
  for (const m of matches.slice(0, 40)) {
    mk(`${m.address || '(no address)'} · ${rollText(m.roll)}`, [m.roll], m.address || `Roll ${rollText(m.roll)}`);
  }
  $c.hidden = false;
}

function sizeText(m) {
  if (m.acres != null) return `${m.acres.toLocaleString('en-CA', { maximumFractionDigits: 2 })} ac`;
  if (m.frontageFt != null) return `${m.frontageFt.toLocaleString('en-CA', { maximumFractionDigits: 1 })} ft frontage`;
  return '—';
}

/**
 * The legal description at the sale, and a flag when today's legal is
 * different (subdivision, consolidation, re-survey…). The comparison was made
 * in the export (mao-scrape legal_sale_view): the PDF's at-sale legal against
 * the current assessment roll, ignoring cosmetic differences.
 */
function fillLegalCell(td, subject) {
  const atSale = [...new Set(subject.map((m) => m.legalAtSale).filter(Boolean))];
  td.textContent = atSale.join('; ') || '—';
  const changed = subject.filter((m) => m.legalNow);
  if (!changed.length) return;
  const now = [...new Set(changed.map((m) => m.legalNow))].join('; ');
  const flag = document.createElement('span');
  flag.className = 'sales-history-legal-changed';
  flag.textContent = `Changed since sale — now ${now}`;
  td.appendChild(flag);
  td.title = `The legal description at the sale (${atSale.join('; ') || 'unknown'}) differs from today's `
    + `assessment roll (${now}). The parcel may have been subdivided, consolidated or re-surveyed `
    + 'since — check that the size and boundary describe what actually sold.';
}

const COLUMNS = 11;
const uniq = (vals) => [...new Set(vals.filter(Boolean))].join('; ') || '—';

/**
 * Every parcel in a multi-parcel deal (Jason, 2026-12-16): roll, address,
 * legal at sale, size and boundary per parcel, the looked-up one marked.
 * Only parcels in the same municipality's sales list are known here.
 */
function dealDetailRow(e) {
  const tr = document.createElement('tr');
  tr.className = 'sales-history-deal';
  tr.hidden = true;
  const td = document.createElement('td');
  td.colSpan = COLUMNS;
  const table = document.createElement('table');
  table.className = 'sales-history-deal-table';
  const head = table.createTHead().insertRow();
  for (const h of ['Roll', 'Address', 'Legal at sale', 'Size at sale', 'Boundary', 'Primary property']) {
    const th = document.createElement('th');
    th.textContent = h;
    head.appendChild(th);
  }
  const body = table.createTBody();
  const subjectRolls = new Set(e.subject.map((m) => m.roll));
  for (const m of e.parcels) {
    const row = body.insertRow();
    const isSubject = subjectRolls.has(m.roll);
    if (isSubject) row.className = 'is-subject';
    const cells = [
      'roll',
      m.address || '—',
      null,
      sizeText(m),
      m.boundary || '—',
      m.primaryProperty || '—',
    ];
    for (const c of cells) {
      const cell = row.insertCell();
      if (c === null) fillLegalCell(cell, [m]);
      else if (c === 'roll') {
        fillRollCell(cell, [m.roll]);
        if (isSubject) cell.append(' (this property)');
      } else cell.textContent = c;
    }
  }
  td.appendChild(table);
  tr.appendChild(td);
  return tr;
}

function dealToggle(e, detail) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sales-history-deal-toggle';
  b.setAttribute('aria-expanded', 'false');
  const label = (open) => `${e.dealParcels} parcels ${open ? '▾' : '▸'}`;
  b.textContent = label(false);
  b.title = `One transaction covering rolls ${e.rolls.map(rollText).join(', ')} — the consideration is for all of them. Click to list each parcel.`;
  b.addEventListener('click', () => {
    detail.hidden = !detail.hidden;
    b.setAttribute('aria-expanded', String(!detail.hidden));
    b.textContent = label(!detail.hidden);
  });
  return b;
}

/**
 * Roll numbers as spans that become links to each roll's Manitoba
 * Assessment Online report once linkRolls() has found the report URLs
 * (Jason, 2026-12-18).
 */
function fillRollCell(td, rolls) {
  rolls.forEach((r, i) => {
    if (i) td.append(', ');
    const span = document.createElement('span');
    span.className = 'sales-history-roll';
    span.dataset.roll = canonicalRoll(r);
    span.textContent = rollText(r);
    td.appendChild(span);
  });
}

/** The MAO municipality number for a name: the archive's, else the boundary file's. */
async function muniNumberFor(municipality) {
  const info = await archiveInfo();
  const hit = (info.munis || []).find((m) => muniIdentitiesMatch(m.municipality, municipality, { allowTypeFallback: true }));
  if (hit) return Number(hit.muni_no);
  const feats = await municipalityFeatures().catch(() => []);
  const f = feats.find((x) => muniIdentitiesMatch(String(x?.properties?.MUNI_LIST_NAME_WITH_TYPE || ''), municipality, { allowTypeFallback: true }));
  const n = Number(f?.properties?.MUNI_NO);
  return Number.isFinite(n) ? n : null;
}

/**
 * Turn every roll shown in the table into a link to its MAO report. The
 * report URL (Asmt_Rpt_Url) carries MAO's own property id, so it is read
 * from Roll Entry by municipality number + roll; `known` seeds URLs the
 * caller already has. A roll Roll Entry no longer lists stays plain text.
 */
async function linkRolls(my, muniNo, known) {
  const $body = $('sales-history-rows');
  const spans = [...$body.querySelectorAll('.sales-history-roll[data-roll]')];
  if (!spans.length) return;
  const urls = new Map(known);
  const want = [...new Set(spans.map((s) => s.dataset.roll))].filter((r) => !urls.has(r));
  if (want.length && Number.isFinite(muniNo)) {
    try {
      const fc = await searchParcels({ parcelKeys: want.map((r) => ({ muni_no: muniNo, roll_no_txt: r })) });
      for (const f of fc?.features || []) {
        const p = f.properties || {};
        if (p.Roll_No_Txt && p.Asmt_Rpt_Url) urls.set(canonicalRoll(String(p.Roll_No_Txt)), p.Asmt_Rpt_Url);
      }
    } catch { /* links are a convenience; the table stands without them */ }
  }
  if (my !== runId) return;
  for (const span of spans) {
    const safe = safeExternalUrl(urls.get(span.dataset.roll));
    if (!safe) continue;
    const a = document.createElement('a');
    a.href = safe;
    a.target = '_blank';
    a.rel = 'noreferrer';
    a.title = `Open roll ${span.textContent} on Manitoba Assessment Online`;
    a.textContent = span.textContent;
    span.replaceWith(a);
  }
}

function renderRows(entries) {
  const $body = $('sales-history-rows');
  $body.textContent = '';
  for (const e of entries) {
    const tr = document.createElement('tr');
    const s = e.subject;
    const multi = e.dealParcels > 1;
    const detail = multi ? dealDetailRow(e) : null;
    const cells = [
      e.saleDate || '—',
      money(e.consideration),
      e.saleTypeGroup || '—',
      uniq(s.map((m) => m.address)),
      'legal', // carries the change flag
      s.map((m) => rollText(m.roll)).join(', '),
      multi ? 'deal' : 'single',
      uniq(s.map(sizeText).filter((t) => t !== '—')),
      uniq(s.map((m) => m.boundary)),
      uniq(e.parcels.map((m) => m.primaryProperty)),
    ];
    cells.forEach((c, i) => {
      const td = document.createElement('td');
      if (i === 4) fillLegalCell(td, s);
      else if (i === 5) fillRollCell(td, s.map((m) => m.roll));
      else if (i === 6 && multi) td.appendChild(dealToggle(e, detail));
      else td.textContent = c;
      tr.appendChild(td);
    });
    // N1 ID: each id links to its Report Writer record (new tab).
    const n1Td = document.createElement('td');
    appendN1Links(document, n1Td, e.n1Id);
    tr.appendChild(n1Td);
    $body.appendChild(tr);
    if (detail) $body.appendChild(detail);
  }
}

function setMaoLink(url, roll) {
  const $a = $('sales-history-mao');
  const safe = safeExternalUrl(url);
  $a.hidden = !safe;
  if (safe) {
    $a.href = safe;
    $a.textContent = `Open roll ${rollText(roll)} on Manitoba Assessment Online ↗`;
  } else {
    $a.removeAttribute('href');
  }
}

async function showFor({ municipality, rolls, label = '', maoUrl = null }) {
  const my = ++runId;
  renderChoices(null);
  renderRows([]);
  setMaoLink(rolls.length === 1 ? maoUrl : null, rolls[0]);
  $('sales-history-title').textContent = label ? `Sales history — ${label}` : 'Sales history';
  setStatus('Reading the sales archive…');
  let src;
  try {
    src = await loadSource(municipality);
  } catch (err) {
    if (my !== runId) return;
    setStatus(`Couldn’t read the sales archive: ${err?.message || err}`);
    return;
  }
  if (my !== runId) return;
  if (!src) {
    setStatus((await salesHistoryAvailable())
      ? `No sales for ${municipality || 'that municipality'} in the sales data on this device.`
      : 'No sales data here. Import the MAO sales database on the Sales Analysis tab first — it stays on this device.');
    return;
  }
  const entries = salesHistoryFor(src.records, rolls, helpers);
  renderRows(entries);
  const span = saleDateSpan(src.records, helpers);
  const spanText = span.min != null ? ` (${src.municipality}, ${isoDay(span.min)} → ${isoDay(span.max)})` : '';
  setStatus(entries.length
    ? `${entries.length} sale${entries.length === 1 ? '' : 's'} in ${src.label}${spanText}.`
    : `No sales for this property in ${src.label}${spanText}.`);
  if (!entries.length) return;
  const known = rolls.length === 1 && maoUrl ? [[canonicalRoll(rolls[0]), maoUrl]] : [];
  const muniNo = Number.isFinite(src.muniNo) ? src.muniNo : await muniNumberFor(src.municipality || municipality);
  if (my !== runId) return;
  linkRolls(my, muniNo, known);
}

/**
 * The municipality a MAO number belongs to, as a name loadSource can match:
 * the archive's own spelling where it has that municipality, otherwise the
 * boundary file's dropdown name. '' when neither knows the number.
 */
async function municipalityNameForNumber(muniNo) {
  const info = await archiveInfo();
  const hit = (info.munis || []).find((m) => Number(m.muni_no) === muniNo);
  if (hit?.municipality) return hit.municipality;
  const feats = await municipalityFeatures().catch(() => []);
  const f = feats.find((x) => Number(x?.properties?.MUNI_NO) === muniNo);
  return String(f?.properties?.MUNI_LIST_NAME_WITH_TYPE || '').trim();
}

async function runQuery(municipality, text) {
  const my = ++runId;
  let muni = await resolveMuni(municipality);
  if (my !== runId) return;
  let q = String(text || '').trim();
  // A LINC carries its municipality, so the municipality box may be left
  // empty; it is filled in from the LINC. A different municipality already
  // typed there is a contradiction, said rather than silently resolved.
  const linc = parseLinc(q);
  if (linc) {
    const name = await municipalityNameForNumber(linc.muniNo);
    if (my !== runId) return;
    if (!name) { setStatus(`${linc.linc}: no municipality is numbered ${linc.muniNo}.`); return; }
    if (muni && !muniIdentitiesMatch(name, muni, { allowTypeFallback: true })) {
      setStatus(`${linc.linc} is in ${name}, not ${muni}. Clear the municipality to look it up by LINC.`);
      return;
    }
    if (!muni) {
      muni = name;
      $('sales-history-muni').value = labelForName(name);
    }
    q = linc.roll;
  }
  if (!muni) { setStatus('Enter the municipality (a roll number repeats across municipalities), or a LINC such as 168R707400000.'); return; }
  if (!q) { setStatus('Enter a roll number or part of a street address.'); return; }
  renderChoices(null);
  renderRows([]);
  setMaoLink(null);
  setStatus('Finding the parcel…');
  let src;
  try {
    src = await loadSource(muni);
  } catch (err) {
    if (my !== runId) return;
    setStatus(`Lookup failed: ${err?.message || err}`);
    return;
  }
  if (my !== runId) return;
  if (!src) { setStatus(`No sales data for “${muni}” on this device.`); return; }
  const matches = matchQuery(src.records, q, helpers);
  if (!matches.length) { setStatus(`No sold parcel matches “${q}” in ${src.municipality}.`); return; }
  if (matches.length > 1) {
    setStatus('');
    renderChoices(matches, muni);
    return;
  }
  const m = matches[0];
  await showFor({ municipality: muni, rolls: [m.roll], label: m.address || `Roll ${rollText(m.roll)}` });
}

async function fillMunicipalities() {
  const $list = $('sales-history-munis');
  if (!$list) return;
  muniByLabel = await knownMunicipalities().catch(() => new Map());
  $list.textContent = '';
  for (const label of muniByLabel.keys()) {
    const o = document.createElement('option');
    o.value = label;
    $list.appendChild(o);
  }
}

function wire() {
  if (wired) return;
  wired = true;
  $('sales-history-close').addEventListener('click', () => $('sales-history-modal').close());
  $('sales-history-form').addEventListener('submit', (e) => {
    e.preventDefault();
    runQuery($('sales-history-muni').value, $('sales-history-query').value);
  });
}

/**
 * @param {Object} h
 * @param {() => (Array|null)} h.getLoadedSales the parseSalesCsv records
 *   behind the Sales tab's current set — the fallback source
 */
export function initSalesHistory(h = {}) {
  hooks = { ...hooks, ...h };
}

/**
 * The Sales tab's Sales history row (index.html #sales-history-quick,
 * 2026-12-17): its municipality and roll / LINC / address boxes, and Search,
 * which opens this dialog and runs the same lookup its own form does. The
 * row shares the dialog's municipality list (#sales-history-munis).
 */
export function initSalesHistoryQuick() {
  const $form = $('sales-history-quick-form');
  if (!$form) return;
  const $muni = $('sales-history-quick-muni');
  const $q = $('sales-history-quick-query');
  $muni?.addEventListener('focus', () => { fillMunicipalities(); }, { once: true });
  $('sales-history-quick-clear')?.addEventListener('click', () => {
    if ($muni) $muni.value = '';
    if ($q) $q.value = '';
    $muni?.focus();
  });
  $form.addEventListener('submit', (e) => {
    e.preventDefault();
    const muni = ($muni?.value || '').trim();
    const text = ($q?.value || '').trim();
    const $modal = $('sales-history-modal');
    if (!$modal) return;
    wire();
    fillMunicipalities();
    if (!$modal.open) $modal.showModal();
    $('sales-history-title').textContent = 'Sales history';
    $('sales-history-muni').value = muni;
    $('sales-history-query').value = text;
    runQuery(muni, text);
  });
}

/**
 * Open the dialog. Pass `municipality` + `roll` (from a parcel) to run at
 * once; neither = empty form.
 */
export function openSalesHistory({ municipality = '', roll = '', label = '', maoUrl = null } = {}) {
  const $modal = $('sales-history-modal');
  if (!$modal) return;
  wire();
  fillMunicipalities();
  if (!$modal.open) $modal.showModal();
  $('sales-history-muni').value = municipality || '';
  const canonical = roll ? canonicalRoll(roll) : '';
  $('sales-history-query').value = canonical ? rollText(canonical) : '';
  if (municipality && canonical) {
    showFor({ municipality, rolls: [canonical], label, maoUrl });
  } else {
    $('sales-history-title').textContent = 'Sales history';
    renderChoices(null);
    renderRows([]);
    setMaoLink(null);
    setStatus('');
    $(municipality ? 'sales-history-query' : 'sales-history-muni').focus();
  }
}
