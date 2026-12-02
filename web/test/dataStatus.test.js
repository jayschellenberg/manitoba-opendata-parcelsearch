// Unit tests for lib/dataStatus.js — the Data Status tab's row assembly.
// The cases that matter: month-precision rendering (never invent a day),
// ArcGIS epoch-ms edit dates, newest-snapshot selection, and publishedRows
// keeping a row (vintage null) for every source a fetch failed on.
//
// Run: cd web && node test/dataStatus.test.js

import assert from 'node:assert/strict';
import {
  monthLabel, datePart, vintageRows, serviceEditDate, newestSnapshot, publishedRows,
  mascRunDate, assemblyRunDate, statMaxDate, dateLabel,
  nextCycleLabel, nextMonthlyLabel, nextSemiannualLabel, mascNextLabel,
} from '../src/lib/dataStatus.js';

// ---- next-scheduled helpers ------------------------------------------------
assert.equal(nextCycleLabel('2026-08-16', 6), 'February 2027');
assert.equal(nextCycleLabel('2026-07', 12), 'July 2027');
assert.equal(nextCycleLabel('2026-09', 6), 'March 2027');   // year rollover
assert.equal(nextCycleLabel(null, 6), null);
assert.equal(nextCycleLabel('2026-08', null), null);

assert.equal(nextMonthlyLabel(new Date(2026, 7, 17)), 'September 2026'); // past the 15th
assert.equal(nextMonthlyLabel(new Date(2026, 7, 3)), 'August 2026');     // before it
assert.equal(nextMonthlyLabel(new Date(2026, 11, 20)), 'January 2027');  // year rollover

assert.equal(nextSemiannualLabel(new Date(2026, 7, 17)), 'January 2027');
assert.equal(nextSemiannualLabel(new Date(2026, 2, 1)), 'July 2026');
assert.equal(nextSemiannualLabel(new Date(2026, 0, 1)), 'January 2026'); // capture day itself

assert.equal(mascNextLabel({ run: 'run_20260730_093059' }), '~July 2027');
assert.equal(mascNextLabel(null), null);

// ---- dateLabel -------------------------------------------------------------
assert.equal(dateLabel('2026-08-01'), 'Aug 1, 2026');
assert.equal(dateLabel('2026-12-25'), 'Dec 25, 2026');
assert.equal(dateLabel('2020'), '2020');            // bare years pass through
assert.equal(dateLabel('2026-08'), '2026-08');      // months are monthLabel's job
assert.equal(dateLabel(null), null);

// ---- monthLabel ------------------------------------------------------------
assert.equal(monthLabel('2026-07'), 'July 2026');
assert.equal(monthLabel('2026-01'), 'January 2026');
assert.equal(monthLabel('2026-12'), 'December 2026');
assert.equal(monthLabel('2026-13'), '2026-13');       // nonsense passes through
assert.equal(monthLabel('2026-07-15'), '2026-07-15'); // full dates untouched
assert.equal(monthLabel(null), null);

// ---- datePart --------------------------------------------------------------
assert.equal(datePart('2026-08-15T09:30:43Z'), '2026-08-15');
assert.equal(datePart(null), null);

// ---- vintageRows -----------------------------------------------------------
{
  const rows = vintageRows({
    rows: [
      { muni_no: '500', name: 'BRANDON (CITY)', region: 'West & Parkland', last_refreshed: '2026-07' },
      { muni_no: '101', name: 'ALTONA (TOWN)', region: 'South-Central / Central Plains', last_refreshed: '2026-06' },
      // Exact refresh day recorded — the date wins over the cohort month.
      { muni_no: '447', name: 'SELKIRK (CITY)', region: 'Interlake',
        last_refreshed: '2026-08', last_refreshed_date: '2026-08-09', cadence_months: 6 },
      { muni_no: '999' },   // degenerate row: still renders, nothing invented
    ],
  });
  assert.equal(rows.length, 4);
  // Sorted by name: ALTONA, BRANDON, Muni 999, SELKIRK.
  assert.equal(rows[0].name, 'ALTONA (TOWN)');
  assert.equal(rows[0].label, 'June 2026');
  assert.equal(rows[1].label, 'July 2026');
  assert.equal(rows[2].name, 'Muni 999');
  assert.equal(rows[2].label, null);
  assert.equal(rows[3].name, 'SELKIRK (CITY)');
  assert.equal(rows[3].label, 'Aug 9, 2026');
  assert.equal(rows[3].next, 'February 2027');   // 6-month cadence from the date
  assert.equal(rows[0].next, null);              // no cadence shipped → no claim

  assert.equal(vintageRows(null), null);
  assert.equal(vintageRows({ rows: [] }), null);
}

// ---- serviceEditDate -------------------------------------------------------
assert.equal(serviceEditDate({ editingInfo: { dataLastEditDate: Date.UTC(2026, 7, 5, 12) } }),
  '2026-08-05');
assert.equal(serviceEditDate({ editingInfo: {} }), null);
assert.equal(serviceEditDate(null), null);
assert.equal(serviceEditDate({ editingInfo: { dataLastEditDate: 0 } }), null);

// ---- newestSnapshot --------------------------------------------------------
{
  const snap = newestSnapshot({
    snapshots: {
      '2025-02-12': { layers: { zoning: { source_date: '2025-02-12' } } },
      '2026-07-01': { layers: { zoning: { source_date: '2026-07-01' } } },
    },
  });
  assert.equal(snap.id, '2026-07-01');
  assert.equal(snap.layers.zoning.source_date, '2026-07-01');
  assert.equal(newestSnapshot(null), null);
  assert.equal(newestSnapshot({ snapshots: {} }), null);
}

// ---- publishedRows ---------------------------------------------------------
{
  const rows = publishedRows({
    manifest: {
      datasets: {
        legal_index: { generated_at: '2026-08-15T09:30:43Z', row_count: 437778 },
        assessment_index: { generated_at: '2026-08-15T09:32:45Z', row_count: 437981 },
      },
    },
    rollSnap: { snapshot_date: '2026-08-11', source: 'RollEntry_20260811.gpkg' },
    histIndex: {
      snapshots: {
        '2026-07-01': {
          layers: {
            parcels: { source_date: '2026-07-01' },
            zoning: { source_date: '2026-07-01' },
            devplan: { source_date: '2026-07-01' },
          },
        },
      },
    },
    revision: 'fcbaa29993afd35431373af9b6843aed770f84a3',
    mascMeta: { generated_at: '2026-08-17T00:54:25Z',
                source: 'masc_soil_ratings_square_with_latlon_v2.csv',
                run: 'run_20260730_093059' },
    waterMeta: { generated_at: '2026-08-17T13:47:06Z',
                 source: 'MAOParcelOutput20260812.parquet' },
    now: new Date(2026, 7, 17),
  });
  const byLabel = new Map(rows.map((r) => [r.label, r]));
  assert.equal(byLabel.get('Legal descriptions index').vintage, 'Aug 15, 2026');
  assert.equal(byLabel.get('Legal descriptions index').detail, '437,778 rows');
  assert.equal(byLabel.get('Roll Entry snapshot (offline fallback)').vintage, 'Aug 11, 2026');
  assert.equal(byLabel.get('Zoning by-laws (archived snapshot)').vintage, 'Jul 1, 2026');
  assert.equal(byLabel.get('Zoning by-laws (archived snapshot)').detail, 'snapshot 2026-07-01');
  // The MASC scrape-run date beats generated_at (a rebuild day says nothing
  // about the data's age).
  assert.equal(byLabel.get('MASC soil productivity ratings').vintage, 'Jul 30, 2026');
  assert.equal(byLabel.get('MASC soil productivity ratings').detail, 'scrape run_20260730_093059');
  // Land cover's vintage is the fixed base register, not a pipeline stamp —
  // and it must carry BOTH dates. The reference year says what the pixels
  // describe; the publication date says which edition was read, which is the
  // only thing separating this file from the earlier land-cover vintages in
  // circulation. Asserting on both guards against a future edit dropping one.
  const lcRow = byLabel.get('Land cover (register, cross-check)');
  assert.equal(lcRow.vintage, '2020 (published Mar 27, 2025)');
  assert.match(lcRow.detail, /Land Cover Register \(catalogue 16-510-X\)/);
  assert.match(lcRow.detail, /LCR_RCT_2020_MB\.tif/);
  // The register is no longer the headline where a land mix exists; the row
  // must say so, or the dialog implies the 2020 file drives the column.
  assert.match(lcRow.detail, /cross-check|Headline only/);
  assert.equal(byLabel.get('Water shards (CDN)').detail, 'pinned at revision fcbaa29');
  // Water's vintage is the assembly run date embedded in the source parquet's
  // name, not the shard rebuild day.
  assert.equal(byLabel.get('Water shards (CDN)').vintage, 'Aug 12, 2026');

  // Next-update column: monthly refresh (the 15th) for the indexes and the
  // Roll Entry snapshot; the semiannual archive for the snapshots; the
  // hand-run annual target for MASC; static/none for the rest.
  assert.equal(byLabel.get('Legal descriptions index').next, 'September 2026');
  assert.equal(byLabel.get('Roll Entry snapshot (offline fallback)').next, 'September 2026');
  assert.equal(byLabel.get('Zoning by-laws (archived snapshot)').next, 'January 2027');
  assert.equal(byLabel.get('MASC soil productivity ratings').next, '~July 2027');
  // StatCan lists the Register's update frequency as "Occasional", so there
  // is no next date to promise — but the cell must not be blank either, or it
  // renders as "unknown" beside sources whose schedule really is unknown.
  assert.equal(byLabel.get('Land cover (register, cross-check)').next, 'occasional');

  // Land facts: when the index carries the land-mix window and rule, the
  // detail states them; an older index without them still renders.
  const lfRows = publishedRows({
    landfactsMeta: { generated_at: '2026-09-16T02:00:00Z', years: [2009, 2025], min_acres: 20,
                     window: [2021, 2022, 2023, 2024, 2025],
                     cult_rule: { min_years: 2, recent_override: true } },
  });
  const lfRow = lfRows.find((r) => r.label === 'Land facts shards (CDN)');
  assert.match(lfRow.detail, /land mix per pixel 2021–2025/);
  assert.match(lfRow.detail, /crop in 2\+ years or in 2025/);
  // Scheduled since 2026-09-15: the crop fields rebuild on the 14th and the
  // 15th publish pins them, so the row carries the same next-month label as
  // the indexes rather than reading "unknown".
  assert.equal(byLabel.get('Land facts shards (CDN)').next, 'September 2026');
  assert.match(lfRow.next, /^[A-Z][a-z]+ \d{4}$/);
  const lfOld = publishedRows({ landfactsMeta: { generated_at: '2026-09-02T00:00:00Z', years: [2009, 2025] } })
    .find((r) => r.label === 'Land facts shards (CDN)');
  assert.doesNotMatch(lfOld.detail, /land mix/);
  assert.equal(byLabel.get('Water shards (CDN)').next, null);

  // Flood's vintage is the OLDEST layer fetch date, not the shard rebuild —
  // the dataset is only as current as its stalest layer, and the DFA layers
  // are the stale ones.
  const floodRows = publishedRows({
    floodMeta: {
      generated_at: '2026-08-21T14:00:00Z',
      layer_fetched: { RRVDFA: '2026-04-21', F200: '2026-06-30' },
    },
  });
  const floodRow = floodRows.find((r) => r.label === 'Flood zone shards (CDN)');
  assert.equal(floodRow.vintage, 'Apr 21, 2026');
  // The detail must keep saying the source is frozen. A fetch date on its own
  // implies a currency these statutory boundaries do not have.
  assert.match(floodRow.detail, /frozen 2022-02-09/);

  // Every fetch failing still yields a full table — vintages null, rows
  // kept. Land cover is the one exception: its vintage is a constant.
  const empty = publishedRows({});
  assert.equal(empty.length, rows.length);
  assert.ok(empty.every((r) => r.label.startsWith('Land cover') || r.vintage == null));
}

// ---- New Plans row ---------------------------------------------------------
{
  const row = (meta) => publishedRows({ newPlansMeta: meta }).find((r) => r.label.startsWith('New Plans'));
  const built = row({ generated_at: '2026-12-01', first_snapshot: '2025-02-12', last_snapshot: '2026-11-29',
                      plans: 652, older_plans: 166, no_plan: 518 });
  assert.equal(built.vintage, 'Dec 1, 2026');
  assert.equal(built.detail, '652 plans new since the 2025-02-12 parcel snapshot, compared to 2026-11-29; '
    + '166 new rolls on older plans; 518 new parcels with no plan number');
  assert.match(built.next, /weekly/);
  const lone = row({ generated_at: '2026-12-01', first_snapshot: '2025-02-12', last_snapshot: '2026-11-29',
                     plans: 1, older_plans: 0, no_plan: 1 });
  assert.equal(lone.detail, '1 plan new since the 2025-02-12 parcel snapshot, compared to 2026-11-29; 1 new parcel with no plan number');
  const missing = row(null);
  assert.equal(missing.vintage, null);
  assert.match(missing.detail, /not built/);
}

// ---- mascRunDate -----------------------------------------------------------
assert.equal(mascRunDate({ run: 'run_20260730_093059' }), '2026-07-30');
assert.equal(mascRunDate({ generated_at: '2026-08-17T00:00:00Z' }), null);
assert.equal(mascRunDate(null), null);

// ---- assemblyRunDate -------------------------------------------------------
assert.equal(assemblyRunDate({ source: 'MAOParcelOutputAg20260804.parquet' }), '2026-08-04');
assert.equal(assemblyRunDate({ source: 'MAOParcelOutput20260812.parquet' }), '2026-08-12');
assert.equal(assemblyRunDate({ source: 'something-else.csv' }), null);
assert.equal(assemblyRunDate(null), null);
// A meta with no run date in the source falls back to generated_at day.
{
  const rows = publishedRows({
    waterMeta: { generated_at: '2026-08-17T13:47:06Z', source: 'handmade.parquet' },
  });
  const row = rows.find((r) => r.label === 'Water shards (CDN)');
  assert.equal(row.vintage, 'Aug 17, 2026');
}

// ---- statMaxDate (WALLAS newest-record proxy) ------------------------------
assert.equal(statMaxDate({ features: [{ attributes: { newest: Date.UTC(2026, 7, 10, 12) } }] }),
  '2026-08-10');
assert.equal(statMaxDate({ features: [] }), null);
assert.equal(statMaxDate(null), null);

console.log('dataStatus: all assertions passed');
