#!/usr/bin/env node
/*
 * build-new-plans.mjs
 * ---------------------------------------------------------------
 * Builds web/public/new-plans.geojson: registered plans whose parcels first
 * reached the provincial parcel map since the first archived snapshot, with
 * the window each one appeared in. The "New Plans" overlay
 * (src/lib/newPlans.js) draws it.
 *
 * WHY THIS IS NOT THE WINNIPEG BUILD. Winnipeg diffs plan numbers in the
 * City's Survey Parcels. Manitoba publishes no survey-parcel layer, so the
 * two halves come from different places:
 *
 *   - Which rolls are new, and when: the weekly parcel change history in
 *     the mb-parcel-history clone (changes/<muni_no>.json, written by
 *     r/build_change_shards.R). A roll whose first outline opened as `new`
 *     appeared between two snapshot dates.
 *   - Which plan a roll is on: the MAO legal description in the legal index
 *     (web/public/data/legal-index.json, r/build_legal_index.R). A roll
 *     scraped before its legal description was entered has no plan yet and
 *     shows as a new parcel with no plan number until the index catches up.
 *   - Today's outlines: the live ROLL_ENTRY FeatureServer, asked only for
 *     the rolls that are drawn.
 *
 * Grouping rules are in lib/newPlans.js (groupNewPlans), unit-tested.
 *
 * The file is rewritten only when its content changes (the build date
 * aside), so a week with no new roll commits nothing.
 *
 * Run:     npm run refresh:new-plans      (from web/)
 * Cadence: weekly, by publish-history-changes.ps1 after the change shards
 *          are built (non-fatal there).
 * Env:     MB_PARCEL_HISTORY_ROOT  the mb-parcel-history clone
 *          NEW_PLANS_OUT           write somewhere else (tests / dry runs)
 * --------------------------------------------------------------- */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planFromLegal, rollStatus, groupNewPlans, newPlanFeature } from '../src/lib/newPlans.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(SCRIPT_DIR, '..');
const OUT = process.env.NEW_PLANS_OUT || path.join(WEB, 'public', 'new-plans.geojson');
const HIST = process.env.MB_PARCEL_HISTORY_ROOT || path.join(WEB, '..', '..', 'mb-parcel-history');
const CHANGES = path.join(HIST, 'changes');
const LEGAL = path.join(WEB, 'public', 'data', 'legal-index.json');

const ROLL_URL = 'https://services.arcgis.com/mMUesHYPkXjaFGfS/arcgis/rest/services/ROLL_ENTRY/FeatureServer/0/query';
const ROLL_BATCH = 150;
const CONCURRENCY = 4;

const log = (...a) => console.log('[new-plans]', ...a);

async function postJson(url, params, tries = 5) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(params),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json?.error) throw new Error(json.error.message || 'ArcGIS error');
      return json;
    } catch (err) {
      if (i >= tries) throw new Error(`${url}: ${err.message}`, { cause: err });
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }));
  return out;
}

const sqlStr = (s) => `'${String(s).replace(/'/g, "''")}'`;

if (!existsSync(path.join(CHANGES, '_index.json'))) throw new Error(`no change history at ${CHANGES}`);
if (!existsSync(LEGAL)) throw new Error(`no legal index at ${LEGAL} (npm run legal:index)`);

// 1. The change history: what each changed roll is.
const index = JSON.parse(readFileSync(path.join(CHANGES, '_index.json'), 'utf8'));
const status = new Map();          // `${muni_no}|${roll}` -> rollStatus
const newByMuni = new Map();       // muni_no -> count of new rolls
for (const f of readdirSync(CHANGES)) {
  if (!/^\d+\.json$/.test(f)) continue;
  const shard = JSON.parse(readFileSync(path.join(CHANGES, f), 'utf8'));
  for (const [roll, versions] of Object.entries(shard.rolls || {})) {
    const st = rollStatus(versions);
    if (!st) continue;
    status.set(`${shard.muni_no}|${roll}`, st);
    if (st.st === 'new') newByMuni.set(shard.muni_no, (newByMuni.get(shard.muni_no) || 0) + 1);
  }
}
log(`${[...newByMuni.values()].reduce((a, b) => a + b, 0)} new rolls in ${newByMuni.size} municipalities, ${index.first_snapshot} to ${index.last_snapshot}`);

// 2. The legal index: the plan each roll is on. Only municipalities with a
//    new roll are kept.
const legal = JSON.parse(readFileSync(LEGAL, 'utf8'));
const col = Object.fromEntries((legal.fields || []).map((name, i) => [name, i]));
for (const need of ['muni_no', 'roll_no_txt', 'legal_description', 'plan']) {
  if (!(need in col)) throw new Error(`legal index has no ${need} column`);
}
const rollsByMuni = new Map();     // muni_no -> rows for groupNewPlans
const indexed = new Set();
for (const row of legal.rows) {
  const muniNo = Number(row[col.muni_no]);
  if (!newByMuni.has(muniNo)) continue;
  const roll = String(row[col.roll_no_txt] || '').trim();
  const key = `${muniNo}|${roll}`;
  const st = status.get(key);
  const plan = planFromLegal(row[col.plan], row[col.legal_description]);
  if (!plan && st?.st !== 'new') continue;
  indexed.add(key);
  if (!rollsByMuni.has(muniNo)) rollsByMuni.set(muniNo, []);
  rollsByMuni.get(muniNo).push({
    roll, plan,
    st: st?.st || 'same',
    after: st?.after, by: st?.by, from: st?.from,
    legal: row[col.legal_description],
  });
}
// A new roll the scrape has not reached yet: no legal description, no plan.
for (const [key, st] of status) {
  if (st.st !== 'new' || indexed.has(key)) continue;
  const [muniNo, roll] = key.split('|');
  if (!rollsByMuni.has(Number(muniNo))) rollsByMuni.set(Number(muniNo), []);
  rollsByMuni.get(Number(muniNo)).push({ roll, plan: '', st: 'new', after: st.after, by: st.by, from: st.from, legal: '' });
}

// 3. Group, then fetch today's outline of every roll that is drawn.
const munis = [...rollsByMuni.keys()].sort((a, b) => a - b);
const entriesByMuni = new Map(munis.map((m) => [m, groupNewPlans(rollsByMuni.get(m))]));
const batches = [];
for (const m of munis) {
  const want = [...new Set(entriesByMuni.get(m).flatMap((e) => e.rolls))];
  for (let i = 0; i < want.length; i += ROLL_BATCH) batches.push({ muniNo: m, rolls: want.slice(i, i + ROLL_BATCH) });
}
log(`${[...entriesByMuni.values()].reduce((n, e) => n + e.length, 0)} entries; fetching outlines in ${batches.length} requests`);
const geomByKey = new Map();
await pool(batches, CONCURRENCY, async ({ muniNo, rolls }) => {
  const fc = await postJson(ROLL_URL, {
    where: `Municipality LIKE '${muniNo} - %' AND Roll_No_Txt IN (${rolls.map(sqlStr).join(',')})`,
    outFields: 'Roll_No_Txt',
    outSR: '4326',
    returnGeometry: 'true',
    f: 'geojson',
  });
  for (const f of fc.features || []) {
    const roll = String(f.properties?.Roll_No_Txt || '').trim();
    if (roll && f.geometry) geomByKey.set(`${muniNo}|${roll}`, f.geometry);
  }
});

// 4. Features.
const features = [];
const counts = { plan: 0, old: 0, none: 0 };
let unmapped = 0;
for (const m of munis) {
  const muni = index.munis?.[String(m)]?.name || '';
  for (const e of entriesByMuni.get(m)) {
    const geoms = e.rolls.map((r) => geomByKey.get(`${m}|${r}`)).filter(Boolean);
    const f = newPlanFeature(e, geoms, { muniNo: m, muni });
    if (!f) { unmapped++; continue; }
    features.push(f);
    counts[e.k]++;
  }
}
features.sort((a, b) => a.properties.muni_no - b.properties.muni_no
  || a.properties.k.localeCompare(b.properties.k)
  || a.properties.plan.localeCompare(b.properties.plan)
  || a.properties.rolls.localeCompare(b.properties.rolls));
if (unmapped) log(`${unmapped} entries had no outline on the live layer and were left out`);

const meta = {
  first_snapshot: index.first_snapshot,
  last_snapshot: index.last_snapshot,
  plans: counts.plan,
  older_plans: counts.old,
  no_plan: counts.none,
  source: 'mb-parcel-history/changes (new rolls) + MAO legal descriptions (plan numbers) + ROLL_ENTRY (outlines)',
};
const body = (generatedAt) => `${JSON.stringify({
  type: 'FeatureCollection',
  _meta: { generated_at: generatedAt, ...meta },
  features,
})}\n`;

// Unchanged apart from the build date: leave the file (and git) alone.
let previous = null;
try { previous = JSON.parse(readFileSync(OUT, 'utf8')); } catch { /* first build */ }
const prevDate = previous?._meta?.generated_at;
if (prevDate && body(prevDate) === `${JSON.stringify(previous)}\n`) {
  log(`unchanged since ${prevDate}: ${counts.plan} plans, ${counts.old} on older plans, ${counts.none} with no plan number`);
} else {
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const text = body(iso);
  writeFileSync(OUT, text);
  log(`wrote ${OUT}: ${counts.plan} plans, ${counts.old} on older plans, ${counts.none} with no plan number, ${(text.length / 1e6).toFixed(2)} MB`);
}
