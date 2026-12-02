// dataStatus.js — pure logic for the Data Status tab: normalising each data
// source's vintage into table rows. DOM and fetching live in
// src/dataStatusTab.js; everything here is testable without a browser.
//
// Sales coverage is deliberately absent — it is subscriber-derived and renders
// only inside the Sales Analysis panel (SPEC-DATA-STATUS-TAB.md).

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

/**
 * "2026-07" → "July 2026". The assessment ledger is MONTH precision — a
 * cohort, not a scrape day — so this is the only honest rendering. Anything
 * that isn't YYYY-MM passes through untouched.
 */
export function monthLabel(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym ?? ''));
  if (!m) return ym == null ? null : String(ym);
  const idx = Number(m[2]) - 1;
  if (idx < 0 || idx > 11) return String(ym);
  return `${MONTHS[idx]} ${m[1]}`;
}

/** ISO timestamp → date part, for table cells. Null-safe. */
export function datePart(ts) {
  if (!ts || typeof ts !== 'string') return null;
  return ts.slice(0, 10);
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * "2026-08-01" → "Aug 1, 2026" (Jason's display preference, 2026-08-17).
 * Parsed by hand rather than through Date: `new Date('2026-08-01')` is UTC
 * midnight, which toLocaleDateString renders as the PREVIOUS day anywhere
 * west of Greenwich — Manitoba included. Non-dates pass through untouched.
 */
export function dateLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return iso == null ? null : String(iso);
  const mi = Number(m[2]) - 1;
  if (mi < 0 || mi > 11) return String(iso);
  return `${MONTHS_SHORT[mi]} ${Number(m[3])}, ${m[1]}`;
}

/**
 * Rows for the per-municipality table from data/muni-vintage.json.
 * Returns null when the file is missing/empty so the UI can say so.
 */
export function vintageRows(json) {
  const rows = json?.rows;
  if (!Array.isArray(rows) || !rows.length) return null;
  return rows.map((r) => ({
    no: String(r.muni_no ?? ''),
    name: r.name || `Muni ${r.muni_no}`,
    region: r.region || null,
    month: r.last_refreshed || null,
    // The exact refresh day when the ledger recorded one; the cohort month
    // otherwise. Never both — the date IS that month's refresh.
    label: r.last_refreshed_date
      ? dateLabel(r.last_refreshed_date)
      : (r.last_refreshed ? monthLabel(r.last_refreshed) : null),
    // When the next full refresh is due under this municipality's cadence.
    // Month + year only — the nightly queue decides the day.
    next: nextCycleLabel(r.last_refreshed_date || r.last_refreshed, r.cadence_months),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * An ArcGIS service's ?f=json response → its last-edit date (ISO date), or
 * null when the service doesn't expose one. dataLastEditDate is epoch ms.
 */
export function serviceEditDate(json) {
  const ms = json?.editingInfo?.dataLastEditDate;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * The newest snapshot entry from the historical archive index
 * ({snapshots: {"2026-07-01": {layers: {...}}}}). Snapshot ids are ISO dates,
 * so a string sort finds the newest. Returns {id, layers} or null.
 */
export function newestSnapshot(histIndex) {
  const snaps = histIndex?.snapshots;
  if (!snaps || typeof snaps !== 'object') return null;
  const ids = Object.keys(snaps).sort();
  if (!ids.length) return null;
  const id = ids[ids.length - 1];
  return { id, layers: snaps[id]?.layers || {} };
}

/**
 * The land-cover base raster, as one place both the Data Status row and the
 * Data Sources panel copy can be checked against. It is a fixed EDITION, not
 * a feed, and two dates matter five years apart:
 *
 *   referenceYear  what the pixels describe — 2020 ground conditions. This is
 *                  the number the Cultivated / Bush / Wetland percentages
 *                  actually mean, and it does not move when StatCan reissues.
 *   published      when StatCan released THIS edition — 2025-03-27. Named
 *                  because earlier Canadian land-cover vintages are in
 *                  circulation (NRCan's NALCMS 2010 / 2015 / 2020, the LCR's
 *                  own input), so "2020" alone does not identify the file.
 *
 * Verified against catalogue 16-510-X, product 16-510-x2025002, on
 * 2026-09-15: 30 m, 11 classes, reference period 2020, released 2025-03-27,
 * update frequency "Occasional" — hence no next-update date to promise. When
 * a newer edition lands, change this constant and re-run the two builders in
 * r/ that name the .tif; nothing else hard-codes the vintage.
 */
export const LAND_COVER_SOURCE = {
  product: 'Statistics Canada Land Cover Register (catalogue 16-510-X)',
  referenceYear: '2020',
  published: '2025-03-27',
  resolution: '30 m',
  file: 'LCR_RCT_2020_MB.tif',
  frequency: 'occasional',
  url: 'https://www150.statcan.gc.ca/n1/pub/16-510-x/16-510-x2025002-eng.htm',
};

/**
 * Rows for the "Published site data" table. Every input is optional — a
 * fetch that failed contributes a row with vintage null rather than
 * disappearing, so the table always says what it could not learn.
 *
 * @param {Object} opts
 * @param {Object} [opts.manifest]  /data/manifest.json (datasets.*)
 * @param {Object} [opts.rollSnap]  rollentry-snapshot/_index.json off the CDN
 * @param {Object} [opts.histIndex] mb-parcel-history index.json
 * @param {string} [opts.revision]  pinned mb-parcel-data commit SHA
 * @param {Object} [opts.mascMeta]  masc/_index.json `_meta` entry
 * @param {Object} [opts.waterMeta] water/_index.json `_meta` entry
 * @param {Object} [opts.newPlansMeta] /new-plans.geojson `_meta` entry
 * @param {Date}   [opts.now]       injectable clock for the schedule rules
 */
export function publishedRows({ manifest, rollSnap, histIndex, revision, mascMeta,
                                waterMeta, floodMeta, landfactsMeta, mfnbMeta, condoMeta,
                                newPlansMeta,
                                now = new Date() } = {}) {
  const rows = [];
  const ds = manifest?.datasets || {};
  // Schedules, as registered in Task Scheduler on the build machine:
  // mb-parcelsearch-monthly-refresh on the 15th (indexes + RollEntry
  // snapshot), mb-parcelsearch-semiannual-archive on Jan 1 / Jul 1.
  const monthly = nextMonthlyLabel(now);
  const semiannual = nextSemiannualLabel(now);

  const idx = (name, label) => {
    const e = ds[name];
    rows.push({
      label,
      vintage: dateLabel(datePart(e?.generated_at || e?.modified_at)),
      detail: e?.row_count != null ? `${Number(e.row_count).toLocaleString()} rows` : null,
      next: monthly,
    });
  };
  idx('legal_index', 'Legal descriptions index');
  idx('assessment_index', 'Assessment index');

  rows.push({
    label: 'Roll Entry snapshot (offline fallback)',
    vintage: dateLabel(rollSnap?.snapshot_date || null),
    detail: rollSnap?.source || null,
    next: monthly,
  });

  const snap = newestSnapshot(histIndex);
  for (const [key, label] of [
    ['zoning', 'Zoning by-laws (archived snapshot)'],
    ['devplan', 'Development plan (archived snapshot)'],
    ['parcels', 'Parcels (archived snapshot)'],
  ]) {
    rows.push({
      label,
      vintage: dateLabel(snap?.layers?.[key]?.source_date || null),
      detail: snap ? `snapshot ${snap.id}` : null,
      next: semiannual,
    });
  }

  rows.push({
    label: 'MASC soil productivity ratings',
    vintage: dateLabel(mascRunDate(mascMeta) || datePart(mascMeta?.generated_at)),
    detail: mascMeta?.run ? `scrape ${mascMeta.run}` : (mascMeta?.source || null),
    // A target, not a schedule — the scrape is run by hand (see mascNextLabel).
    next: mascNextLabel(mascMeta),
  });

  // Land cover's base file is fixed (Jason, 2026-08-17): a pipeline timestamp
  // would only say when the shards were re-cut, so the vintage is the register
  // itself. Both of its dates are shown because they are five years apart and
  // earlier Canadian land-cover vintages exist — see LAND_COVER_SOURCE.
  rows.push({
    label: 'Land cover (register, cross-check)',
    vintage: `${LAND_COVER_SOURCE.referenceYear} (published ${dateLabel(LAND_COVER_SOURCE.published)})`,
    detail: `${LAND_COVER_SOURCE.product}, ${LAND_COVER_SOURCE.resolution} — ${LAND_COVER_SOURCE.file}. Headline only for parcels without a crop-inventory land mix (see Land facts)`,
    next: LAND_COVER_SOURCE.frequency,
  });

  // Like the MASC row, the run date embedded in the source parquet's name
  // beats generated_at — a shard rebuild day says nothing about when the
  // waterfront detection actually ran.
  rows.push({
    label: 'Water shards (CDN)',
    vintage: dateLabel(assemblyRunDate(waterMeta) || datePart(waterMeta?.generated_at)),
    detail: revision ? `pinned at revision ${String(revision).slice(0, 7)}` : null,
    next: null,
  });

  // Flood zones. The vintage is when the LAYERS were last pulled, not when
  // the shards were re-cut — same rule as MASC and Water, and here it also
  // guards against a rebuild day implying freshness the boundaries do not
  // have. The detail line carries the thing a reader most needs to know:
  // the two statutory Designated Flood Area boundaries come from the
  // Manitoba Land Initiative, which stopped publishing updates on
  // 2022-02-09, so re-fetching them succeeds without making them current.
  rows.push({
    label: 'Flood zone shards (CDN)',
    vintage: dateLabel(floodLayerDate(floodMeta) || datePart(floodMeta?.generated_at)),
    detail: 'DFA + Special Management Area from MLI, frozen 2022-02-09 — verify a boundary before relying on it',
    next: null,
  });

  // Land facts: crop history + relief + wetland + water from federal rasters,
  // built by r/build_landfacts.R. The vintage is the build date; the crop
  // inventory's own year range is in the detail so a reader can see how far
  // the series runs without opening a shard. When the index records the
  // land-mix window and rule, the detail says so — that is the Land Cover
  // headline, and a reader checking "which years, what rule" should find it
  // here rather than in a source file.
  const lfYears = Array.isArray(landfactsMeta?.years) ? landfactsMeta.years : null;
  const lfWin = Array.isArray(landfactsMeta?.window) && landfactsMeta.window.length ? landfactsMeta.window : null;
  const rule = landfactsMeta?.cult_rule;
  const mixNote = lfWin
    ? `; land mix per pixel ${lfWin[0]}–${lfWin[lfWin.length - 1]}, cultivated = crop in ${rule?.min_years ?? '?'}+ years${rule?.recent_override ? ` or in ${lfWin[lfWin.length - 1]}` : ''}`
    : '';
  rows.push({
    label: 'Land facts shards (CDN)',
    vintage: dateLabel(datePart(landfactsMeta?.generated_at)),
    detail: lfYears
      ? `AAFC crop inventory ${lfYears[0]}–${lfYears[lfYears.length - 1]}, MRDEM, wetland inventory, surface water — parcels over ${landfactsMeta?.min_acres ?? 20} ac with a MASC rating${mixNote}`
      : 'AAFC crop inventory, MRDEM, wetland inventory, surface water',
    // The crop fields rebuild on the 14th (mb-parcelsearch-landfacts-refresh)
    // and the 15th 04:30 publish pins them — the same month label the
    // indexes show, since that publish is what makes either live.
    next: monthly,
  });

  // Multi-family new construction, built by r/build_mf_newbuild.R off the MAO
  // scrape's assessed building-value history. The detail names the window and
  // the unit gate because both are tunable at build time — a reader comparing
  // two vintages needs to know whether the thresholds moved under them.
  const mfWin = Array.isArray(mfnbMeta?.window) ? mfnbMeta.window : null;
  rows.push({
    label: 'MF new-build shards (CDN)',
    vintage: dateLabel(datePart(mfnbMeta?.generated_at)),
    detail: mfWin
      ? `Assessed building-value events ${mfWin[0]}–${mfWin[1]} on rolls with ${mfnbMeta?.min_du ?? 3}+ dwelling units, colonies excluded — ${mfnbMeta?.roll_count ?? '?'} rolls, ${mfnbMeta?.event_count ?? '?'} events`
      : 'Multi-family construction dated from assessed building value',
    next: null,
  });

  // New condo developments. The detail leads with how many are TYPED, because
  // that - not the development count - is what decides whether the layer can
  // answer "row housing or apartment" for a given project.
  const t = condoMeta?.typed || null;
  rows.push({
    label: 'Condo development shards (CDN)',
    vintage: dateLabel(datePart(condoMeta?.generated_at)),
    detail: t
      ? `${condoMeta.development_count} developments / ${condoMeta.unit_count} units first assessed ${condoMeta.window?.[0]}+ — ${t.row} row housing, ${t.apt} apartment, ${t.mixed} mixed, ${t.unknown} not typed`
      : 'New condo developments, reassembled by condo plan',
    next: null,
  });

  // New Plans (web/scripts/build-new-plans.mjs, public/new-plans.geojson):
  // when the file last changed, how many plans are new since the first
  // archived parcel snapshot, and the two grey kinds beside them. The
  // Winnipeg app's Data Status carries the same row for its survey-plan diff.
  const np = newPlansMeta || null;
  const npCount = (n, one, many) => `${Number(n).toLocaleString()} ${Number(n) === 1 ? one : many}`;
  rows.push({
    label: 'New Plans (parcel change history)',
    vintage: dateLabel(datePart(np?.generated_at)),
    detail: np?.plans != null
      ? `${npCount(np.plans, 'plan', 'plans')} new since the ${np.first_snapshot || '?'} parcel snapshot, compared to ${np.last_snapshot || '?'}`
        + (np.older_plans ? `; ${npCount(np.older_plans, 'new roll', 'new rolls')} on older plans` : '')
        + (np.no_plan ? `; ${npCount(np.no_plan, 'new parcel', 'new parcels')} with no plan number` : '')
      : 'not built — run npm run refresh:new-plans',
    next: 'weekly, with the change-history publish',
  });

  return rows;
}

/**
 * Oldest fetch date across the flood layers, from build_flood.R's
 * `_meta.layer_fetched` map — a dataset is only as current as its stalest
 * member, and the DFA layers are the stale ones. Null when absent.
 */
export function floodLayerDate(meta) {
  const dates = Object.values(meta?.layer_fetched || {})
    .filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d));
  if (!dates.length) return null;
  return dates.sort()[0];
}

// ---- "next scheduled" helpers (Jason, 2026-08-17) ---------------------------
// All month-and-year by design: the schedules are month-granular (cohorts,
// the monthly refresh, the semiannual archive), so a day would be invented.

/**
 * The month `months` after a YYYY-MM or YYYY-MM-DD vintage, as "February
 * 2027". The next cycle for anything cadence-driven. Null in, null out.
 */
export function nextCycleLabel(last, months) {
  const m = /^(\d{4})-(\d{2})/.exec(String(last ?? ''));
  if (!m || !Number.isFinite(months)) return null;
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + Number(months);
  return monthLabel(`${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`);
}

/** Next run of the monthly index refresh (the 15th), as month + year. */
export function nextMonthlyLabel(now = new Date()) {
  const y = now.getFullYear(); const mo = now.getMonth();
  const passed = now.getDate() > 15;
  const total = y * 12 + mo + (passed ? 1 : 0);
  return monthLabel(`${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`);
}

/** Next semiannual archive capture (Jan 1 / Jul 1), as month + year. */
export function nextSemiannualLabel(now = new Date()) {
  const y = now.getFullYear(); const mo = now.getMonth();
  if (mo === 0 && now.getDate() === 1) return `January ${y}`;
  return mo < 6 ? `July ${y}` : `January ${y + 1}`;
}

/**
 * MASC's next-update target: a year after the last scrape run. The scrape is
 * run by hand — no scheduled task exists — so this is a TARGET, hence the
 * tilde (Jason's call, 2026-08-17).
 */
export function mascNextLabel(meta) {
  const next = nextCycleLabel(mascRunDate(meta), 12);
  return next ? `~${next}` : null;
}

/**
 * The assembly run date out of a water/landcover `_meta` entry — the source
 * parquet is named MAOParcelOutput[Ag]<YYYYMMDD>.parquet, and that date IS
 * the data's vintage; generated_at only says when the shards were re-cut.
 */
export function assemblyRunDate(meta) {
  const m = /(\d{4})(\d{2})(\d{2})\.parquet$/.exec(meta?.source || '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * The MASC scrape date out of the masc/_index.json `_meta` entry — the
 * run dir name (run_YYYYMMDD_HHMMSS) IS the scrape date, and it beats
 * generated_at, which only says when the shards were rebuilt.
 */
export function mascRunDate(meta) {
  const m = /^run_(\d{4})(\d{2})(\d{2})_/.exec(meta?.run || '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * A WALLAS-style statistics response ({features:[{attributes:{newest}}]})
 * → ISO date of the newest record, or null. The provincial MapServer is
 * ArcGIS 10.51 and publishes no editingInfo, so the newest record's
 * APPLICATION_DATE is the best available currency signal.
 */
export function statMaxDate(json) {
  const ms = json?.features?.[0]?.attributes?.newest;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return new Date(ms).toISOString().slice(0, 10);
}
