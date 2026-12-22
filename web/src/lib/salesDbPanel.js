// salesDbPanel.js — drives the "MAO Sales Database" source block on the Sales
// tab and the municipality side of its Search form. (The whole-province side
// is salesProvincePanel.js; the mode switch and saved searches are
// salesSearchForm.js.)
//
// Kept out of main.js deliberately: main.js is already ~520 KB and this is a
// self-contained feature whose only contract with the rest of the app is a
// single injected callback, onLoad({ name, text }). That is the exact shape
// handleSalesUpload() already accepts from the Recent-uploads picker, so the
// database is simply another way to hand the existing pipeline a CSV — parsing,
// roll lookup, enrichment and charting are untouched.
//
// Privacy: every byte stays on the user's device. See salesStore.js.

import {
  describeImport, getManifest, listShardKeys, buildCsvFor,
  pickSalesDirectory, getSavedDirectory, directoryPermission,
  importFromDirectory, importFromFileList, checkForUpdates,
  clearSales, requestPersistence, fsAccessSupported, salesDbAvailable,
} from './salesStore.js';
import {
  coverageRows, coverageSummary, statusLabel, nextFullScrape, refreshNote,
} from './salesCoverage.js';
import { dateLabel } from './dataStatus.js';
import { formatMuniWithNumber, muniMatchesFilter } from './muniLabel.js';

const fmt = (n) => Number(n || 0).toLocaleString();
/** "Nov 30, 10:39" — a file save or import time, local, 24-hour. */
const fmtStamp = (ms) => {
  const d = new Date(ms);
  return Number.isFinite(d.getTime())
    ? d.toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    : '';
};

/**
 * @param {Object} opts
 * @param {(payload:{name:string,text:string}) => (void|Promise<void>)} opts.onLoad
 *   Called with the merged CSV for the selected municipalities. Same shape
 *   handleSalesUpload() already accepts from the Recent-uploads picker.
 * @param {(msg:string) => void} [opts.setStatus] surface progress/errors in the
 *   app's own count line rather than inventing a second status channel.
 * @param {Function} [opts.getDateWindow] returns {from, to} ISO strings (either
 *   may be empty) limiting which sales are read out of the archive. Supplied by
 *   main.js from the sidebar's date range so the panel does not reach into the
 *   filter DOM itself. Absent (or empty) means load the full history.
 * @param {Function} [opts.getPriceWindow] returns {min, max} (either may be
 *   empty): the sidebar's Sale Price pair, applied to the load the same way as
 *   the date range so sales outside it are never parsed or geometry-fetched.
 * @param {() => string[]} [opts.getTypes] the form's ticked sale types (none
 *   = any), applied to the load like the date range.
 * @param {Function} [opts.onSelectionChange] called with (effective, picked)
 *   Sets of muni_no whenever the selection changes, so the map can shade the
 *   chosen municipalities. Fires for adjacency changes too, since those change
 *   what a load would cover.
 * @returns {{refresh: Function, toggleMuni: Function, getSelection: Function,
 *   setSelection: Function}} toggleMuni(no, on?) lets the map drive the same
 *   selection the checkboxes do; getSelection / setSelection carry the
 *   municipality side of a search for the form's saved searches.
 */
export function initSalesDbPanel({
  onLoad, setStatus, getDateWindow, getPriceWindow, getTypes, onSelectionChange, onSearchStart,
} = {}) {
  const $root    = document.getElementById('sales-db');
  if (!$root) return { refresh: () => {} };

  const $status  = document.getElementById('sales-db-status');
  const $empty   = document.getElementById('sales-db-empty');
  const $ready   = document.getElementById('sales-db-ready');
  const $import  = document.getElementById('sales-db-import');
  const $folder  = document.getElementById('sales-db-folder-input');
  // No File System Access (Safari, Firefox, every phone): onChooseFolder
  // falls back to the multi-file <input>, so the button must not promise a
  // folder. Same import, no auto-refresh.
  if ($import && !fsAccessSupported()) {
    $import.textContent = 'Choose export files…';
    $import.title = 'Select every muni_*.csv plus manifest.json from the sales export folder';
    const hint = document.getElementById('sales-db-nofs-hint');
    if (hint) hint.hidden = false;
  }
  const $munis   = document.getElementById('sales-db-munis');
  const $load    = document.getElementById('sales-db-load');
  const $refresh = document.getElementById('sales-db-refresh');
  const $forget  = document.getElementById('sales-db-forget');
  const $update  = document.getElementById('sales-db-update');
  // "Newer data — click Reload" lives with Reload in the source block; the
  // stale-search warning above lives with Search. One element used to do both
  // jobs, and the staleness repaint would wipe the reload notice.
  const $newer   = document.getElementById('sales-db-newer');
  // The Search form. Its database-only parts are hidden while it carries
  // .no-db; the date, price and nominal rows stay for an uploaded CSV.
  const $form    = document.getElementById('sales-search');
  const $rangeHint = document.getElementById('sales-db-daterange-hint');

  const say = (m) => { if (typeof setStatus === 'function') setStatus(m); };
  // The one-property Sales history row (index.html #sales-history-quick)
  // reads this archive, so it shows exactly while one is connected.
  const setHistoryRow = (on) => {
    const row = document.getElementById('sales-history-quick');
    if (row) row.hidden = !on;
  };

  // ---- source tabs --------------------------------------------------------
  // Upload / Paste and MAO Sales Database are two tabs of one block: a user
  // has one source or the other (Jason, 2026-11-24). Until a tab is picked by
  // hand the panel follows the archive — the database tab when one is
  // connected, Upload / Paste when not. A hand pick is remembered in this
  // browser and wins from then on. The Search form's database-only parts show
  // on the database tab alone, so Upload / Paste reads the same with or
  // without an archive.
  const SOURCE_KEY = 'mbps.salesSource';
  const $tabs = [...$root.querySelectorAll('.sales-source-tab')];
  const $panels = { db: document.getElementById('sales-source-db'), manual: document.getElementById('sales-manual') };
  const readSource = () => {
    try {
      const v = localStorage.getItem(SOURCE_KEY);
      return v === 'db' || v === 'manual' ? v : null;
    } catch { return null; }
  };
  let chosenSource = readSource();   // null until the user picks a tab
  let source = chosenSource || 'manual';
  let dbPresent = false;

  function showSource(next) {
    source = next === 'db' ? 'db' : 'manual';
    $root.dataset.source = source;
    for (const t of $tabs) {
      const on = t.dataset.source === source;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    }
    for (const [key, el] of Object.entries($panels)) if (el) el.hidden = key !== source;
    $form?.classList.toggle('no-db', !(dbPresent && source === 'db'));
  }
  function chooseSource(next) {
    chosenSource = next;
    try { localStorage.setItem(SOURCE_KEY, next); } catch { /* private window: not remembered */ }
    showSource(next);
  }
  // The collapse toggle at the end of the tab strip (Jason, 2026-12-14):
  // folds the box down to the strip once the source is set up. Remembered in
  // this browser. Picking a tab opens it again, since that is asking to see
  // the tab; so does anything else that clicks a tab (the empty state's
  // Upload and Choose folder buttons).
  const COLLAPSED_KEY = 'mbps.salesSourceCollapsed';
  const $collapse = document.getElementById('sales-source-collapse');
  function setCollapsed(on, { remember = true } = {}) {
    $root.classList.toggle('is-collapsed', on);
    if ($collapse) {
      const label = on ? 'Show the sales source panel' : 'Hide the sales source panel';
      $collapse.setAttribute('aria-expanded', String(!on));
      $collapse.setAttribute('aria-label', label);
      $collapse.title = label;
    }
    if (!remember) return;
    try {
      if (on) localStorage.setItem(COLLAPSED_KEY, '1');
      else localStorage.removeItem(COLLAPSED_KEY);
    } catch { /* private window: not remembered */ }
  }
  $collapse?.addEventListener('click', () => setCollapsed(!$root.classList.contains('is-collapsed')));
  try { if (localStorage.getItem(COLLAPSED_KEY) === '1') setCollapsed(true, { remember: false }); } catch { /* open */ }

  for (const t of $tabs) {
    t.addEventListener('click', () => {
      chooseSource(t.dataset.source);
      if ($root.classList.contains('is-collapsed')) setCollapsed(false);
    });
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const other = $tabs[($tabs.indexOf(t) + (e.key === 'ArrowRight' ? 1 : $tabs.length - 1)) % $tabs.length];
      chooseSource(other.dataset.source);
      other.focus();
    });
  }
  showSource(source);

  if (!salesDbAvailable()) {
    if ($status) $status.textContent = 'Unavailable in this browser';
    if ($empty) $empty.hidden = true;
    return { refresh: () => {} };
  }

  // ---- rendering ----------------------------------------------------------
  async function render() {
    const info = await describeImport();
    if (!info.present) {
      $status.textContent = 'Not imported';
      $empty.hidden = false;
      $ready.hidden = true;
      dbPresent = false;
      setHistoryRow(false);
      showSource(chosenSource || 'manual');   // no database: upload is the way in
      return info;
    }
    const gen = info.generated_at ? String(info.generated_at).slice(0, 10) : null;
    // "MAO posted through", not "newest": the newest sale date is capped
    // by MAO's own feed, which loads sales in roughly weekly batches 10-14
    // days behind the sale date, not by when the archive was last
    // refreshed. "newest 2026-08-17 · exported 2026-09-05" read as the
    // archive having stopped in August (Jason, 2026-09-05).
    $status.textContent =
      `${fmt(info.municipalities)} municipalities · ${fmt(info.sales)} sales` +
      (info.newest_sale ? ` · MAO posted through ${info.newest_sale}` : '') +
      (gen ? ` · exported ${gen}` : '') +
      (info.newestFileMs ? ` · file saved ${fmtStamp(info.newestFileMs)}` : '');
    // The browser's own read time, for the question a Reload raises.
    const loaded = info.imported_at ? fmtStamp(Date.parse(info.imported_at)) : '';
    $status.title = [
      info.newestFileMs ? `Newest file saved ${fmtStamp(info.newestFileMs)}.` : '',
      loaded ? `Read into this browser ${loaded}.` : '',
      'Open Coverage for each municipality.'].filter(Boolean).join(' ');
    $empty.hidden = true;
    $ready.hidden = false;
    dbPresent = true;
    setHistoryRow(true);
    showSource(chosenSource || 'db');       // an archive exists: it is the source
    await populateMunis();
    return info;
  }

  const UNGROUPED = 'Other';

  // Two sets, not one. `picked` is what the user actually chose; the adjacent
  // option DERIVES a wider set from it rather than mutating it, so unticking
  // the option gives the original picks back instead of leaving the
  // neighbours stranded in the selection.
  const picked = new Set();        // muni_no strings, explicitly chosen
  // Adjacency-derived entries the user has explicitly waved off. Without
  // this, unticking a derived row did nothing visible — the neighbour rule
  // put it straight back on the next redraw, so the checkbox looked broken.
  // Wanting Steinbach and Hanover but not La Broquerie is a normal ask.
  const excluded = new Set();
  let muniIndex = [];              // [{ no, label, sales, region, adjacent[] }]
  let neighbours = new Map();      // muni_no -> [muni_no], shared boundaries only

  const $search   = document.getElementById('sales-db-muni-search');
  const $adjacent = document.getElementById('sales-db-adjacent');
  const $selcount = document.getElementById('sales-db-selcount');
  // The form's sale-type picker (shared with the province side). Its ticks
  // come through getTypes; the element is only watched for changes.
  const $type     = document.getElementById('sales-db-type');
  const types = () => [...(getTypes?.() || [])];

  /**
   * A manifest's `adjacent` field as a list of muni_no strings, whatever
   * shape it arrived in: an array, a bare scalar (jsonlite unboxes a
   * single-element list), an empty object (it renders a zero-length vector
   * as {}), or absent. One malformed entry used to abort the entire import.
   */
  function normalizeAdjacent(v) {
    if (Array.isArray(v)) return v.map(String);
    if (v == null) return [];
    if (typeof v === 'object') return Object.values(v).map(String);   // {} -> []
    return [String(v)];
  }

  /** Municipality rows from the manifest, name-first and region-tagged. */
  async function loadMuniIndex() {
    const manifest = await getManifest();
    const keys = (await listShardKeys()).map(String);
    const byNo = new Map((manifest?.munis || []).map((m) => [String(m.muni_no), m]));
    muniIndex = keys.map((no) => {
      const m = byNo.get(no) || {};
      return {
        no,
        // list_name is the province's own "ALTONA (TOWN)" form, so an
        // alphabetical sort groups by PLACE. Older exports predate it —
        // fall back to the "TOWN OF ALTONA" name, which still sorts, just
        // by prefix.
        label: m.list_name || m.municipality || `Muni ${no}`,
        sales: m.sales,
        region: m.region || UNGROUPED,
        // Normalise, don't trust. An export written before 2026-08-11
        // unboxed a single neighbour to a bare string ("175") and emitted
        // {} for a municipality with none, either of which threw here and
        // failed the whole import. A folder in that state must still load.
        adjacent: normalizeAdjacent(m.adjacent),
      };
    }).sort((a, b) => a.label.localeCompare(b.label));

    // Neighbours are published for the whole province, so drop the ones we
    // hold no shard for — offering to select a municipality that isn't in
    // the archive would just fail at load time.
    const have = new Set(muniIndex.map((m) => m.no));
    neighbours = new Map(muniIndex.map((m) => [m.no, m.adjacent.filter((n) => have.has(n))]));
  }

  /**
   * The municipalities a load would actually cover: the explicit picks, plus
   * everything sharing a boundary with them when the adjacent option is on.
   *
   * Adjacency is per MUNICIPALITY, not per region (Jason, 2026-08-11):
   * picking Steinbach should offer Hanover and La Broquerie — the two that
   * touch it — not the whole southeast. One hop only; neighbours-of-
   * neighbours would sprawl across the province in three or four clicks.
   */
  function effectiveSelection() {
    if (!$adjacent?.checked) return new Set(picked);
    const out = new Set(picked);
    for (const no of picked) {
      for (const nb of (neighbours.get(no) || [])) {
        if (!excluded.has(nb) && !picked.has(nb)) out.add(nb);
      }
    }
    return out;
  }

  // Above this many sales BEFORE the date/type filters, a load is worth a
  // word of warning. Each sale becomes a parcel-geometry lookup at 80 rolls
  // per request, so a whole region with no window is minutes of fetching,
  // not seconds. Not a block — an appraiser may genuinely want it.
  const BIG_LOAD_SALES = 25000;

  function renderSelCount(eff = effectiveSelection()) {
    if (!$selcount) return;
    const extra = eff.size - picked.size;
    const sales = muniIndex.reduce((s, m) => s + (eff.has(m.no) ? (m.sales || 0) : 0), 0);
    $selcount.textContent = eff.size
      ? `${picked.size} selected${extra ? ` + ${extra} adjacent` : ''} · ${fmt(sales)} sales before filtering`
      : 'None selected';
    // The warning names the filters that actually shrink the load, since
    // "this is big" without a remedy is just nagging.
    const { from, to } = dateWindow();
    const wide = sales >= BIG_LOAD_SALES && !types().length && !(from || to) && !hasPrice();
    $selcount.classList.toggle('is-warning', wide);
    if (wide) {
      $selcount.textContent += ' — large load; set a date range, sale price or sale type to speed it up';
    }
  }

  function updateSelCount() {
    if (!$selcount) return;
    const eff = effectiveSelection();
    renderSelCount(eff);
    onSelectionChange?.(eff, picked);
    updateLoadEnabled();
    updateStaleness();
  }

  // What the table currently holds, so we can tell the user when the controls
  // have moved away from it. Set only by a successful load.
  let loadedState = null;

  const stateKey = () => {
    const { from, to } = dateWindow();
    const { min, max } = priceWindow();
    return { munis: [...effectiveSelection()].sort().join(','), from, to, type: types().sort().join('|'), min, max };
  };

  /**
   * Warn when the loaded data no longer matches the controls.
   *
   * Changing the municipalities, the sale type, or WIDENING the dates leaves
   * the table showing something other than what the panel now describes —
   * and nothing re-reads the archive until Load runs again. Narrowing the
   * dates is deliberately NOT stale: the sidebar filter still applies to
   * what is in memory, so a shorter window is honest without a reload.
   */
  /**
   * Has the municipality selection only NARROWED since the load?
   *
   * A pure removal needs no Search: main.js filters those rows straight out
   * of the grid, because they are already in memory. Saying "hit Search to
   * refresh" over a change that has already taken effect would be false, and
   * would send the user off to re-run a slow load for nothing. Only an
   * ADDITION is genuinely stale — that data was never loaded.
   */
  function muniOnlyNarrowed(nowMunis) {
    if (!loadedState) return false;
    const was = new Set(loadedState.munis ? loadedState.munis.split(',') : []);
    const now = nowMunis ? nowMunis.split(',') : [];
    // The empty selection counts as a narrowing, not an addition: unticking
    // the last municipality empties the grid immediately, and re-ticking
    // refills it from memory. Telling the user to hit Search there would be
    // both wrong and slow.
    return now.every((m) => was.has(m)) && now.length < was.size;
  }

  function updateStaleness() {
    if (!$update) return;
    if (!loadedState) { $update.hidden = true; $update.classList.remove('is-stale'); return; }
    const now = stateKey();
    const widened = (loadedState.from && (!now.from || now.from < loadedState.from))
                 || (loadedState.to && (!now.to || now.to > loadedState.to));
    // Same rule for price: only a WIDER window needs the archive again, since
    // a narrower one is still applied to what is in memory.
    const priceWidened = (loadedState.min !== null && (now.min === null || now.min < loadedState.min))
                      || (loadedState.max !== null && (now.max === null || now.max > loadedState.max));
    const muniChanged = now.munis !== loadedState.munis && !muniOnlyNarrowed(now.munis);
    const stale = muniChanged || now.type !== loadedState.type || widened || priceWidened;
    $update.hidden = !stale;
    $update.classList.toggle('is-stale', stale);
    if (stale) {
      $update.textContent = muniChanged
        ? 'Municipalities added — hit Search to load their sales.'
        : priceWidened && !widened && now.type === loadedState.type
          ? 'Sale price widened — hit Search to load the sales outside the old range.'
          : 'Date range, sale price or sale type changed — hit Search to refresh the data.';
    }
  }

  // A date range is strongly RECOMMENDED before searching. It is the load
  // window, not a display filter: without it the search reads every sale a
  // municipality holds back to 1987, parses them all and fetches parcel
  // geometry for each — the slow part the window exists to avoid. The button
  // was originally hard-disabled until a range was set (Jason, 2026-08-11);
  // softened to a visible hint plus an are-you-sure confirm on click
  // (Jason, 2026-08-17), because the silent disable hid WHY nothing worked
  // and blocked the rare full-history search an appraiser genuinely wants.
  function dateWindow() {
    const w = getDateWindow?.() || {};
    return { from: (w.from || '').trim(), to: (w.to || '').trim() };
  }
  // Price bounds as numbers, null when blank, so the staleness test can
  // compare them without '' vs '0' ambiguity.
  function priceWindow() {
    const w = getPriceWindow?.() || {};
    const num = (v) => {
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : null;
    };
    return { min: num(w.min), max: num(w.max) };
  }
  // A price range limits the load just as dates do, so it also silences the
  // full-history hint and confirm (Jason, 2026-12-22).
  function hasPrice() {
    const { min, max } = priceWindow();
    return min !== null || max !== null;
  }
  function updateLoadEnabled() {
    const { from, to } = dateWindow();
    const hasWindow = Boolean(from || to) || hasPrice();
    if ($rangeHint) $rangeHint.hidden = hasWindow;
    if (!$load) return;
    const hasMunis = effectiveSelection().size > 0;
    $load.disabled = !hasMunis;
    $load.title = !hasMunis ? 'Pick at least one municipality'
      : !hasWindow ? 'No date range or sale price set — searching loads the full history and can take a long time'
      : 'Search the selected municipalities for the chosen dates and sale price';
  }
  // The date inputs are main.js's, so watch them rather than
  // polling; both the presets and hand-typed dates fire 'input'.
  for (const id of ['sale-date-from', 'sale-date-to']) {
    document.getElementById(id)?.addEventListener('input', () => {
      renderSelCount();
      updateLoadEnabled();
    });
  }
  // The Sale Price pair narrows the load too, so widening it is stale.
  for (const id of ['sales-price-low', 'sales-price-high']) {
    document.getElementById(id)?.addEventListener('input', () => {
      renderSelCount();
      updateLoadEnabled();
      updateStaleness();
    });
  }

  /** Rebuild the region groups. Cheap enough to redraw wholesale — 186 rows. */
  function renderMuniList() {
    if (!$munis) return;
    const q = ($search?.value || '').trim().toLowerCase();
    // Name or number — the muni number is in every row now, so the filter
    // has to answer to it. lib/muniLabel.js.
    const match = (m) => muniMatchesFilter(q, m);
    const eff = effectiveSelection();

    const byRegion = new Map();
    for (const m of muniIndex) {
      if (!match(m)) continue;
      if (!byRegion.has(m.region)) byRegion.set(m.region, []);
      byRegion.get(m.region).push(m);
    }
    // Alphabetical (Jason, 2026-08-19). "Other" is a catch-all rather than a
    // place, so it still sorts to the end instead of landing between named
    // regions.
    const order = [...byRegion.keys()].sort((a, b) => {
      const oa = a === UNGROUPED ? 1 : 0, ob = b === UNGROUPED ? 1 : 0;
      return oa - ob || a.localeCompare(b);
    });

    $munis.textContent = '';
    for (const region of order) {
      const rows = byRegion.get(region);
      const wrap = document.createElement('details');
      wrap.className = 'sales-db-region';
      // A search narrows to what matched, so opening those groups saves the
      // user a second click; without a search everything starts collapsed.
      wrap.open = Boolean(q) || rows.some((m) => eff.has(m.no));

      const sum = document.createElement('summary');
      const box = document.createElement('input');
      box.type = 'checkbox';
      const n = rows.filter((m) => picked.has(m.no)).length;
      box.checked = n === rows.length && rows.length > 0;
      box.indeterminate = n > 0 && n < rows.length;
      box.addEventListener('click', (e) => e.stopPropagation());   // don't toggle the disclosure
      box.addEventListener('change', () => {
        for (const m of rows) {
          if (box.checked) { picked.add(m.no); excluded.delete(m.no); }
          else picked.delete(m.no);
        }
        renderMuniList();
        updateSelCount();
      });
      const name = document.createElement('span');
      name.className = 'sales-db-region-name';
      name.textContent = `${region} (${rows.length})`;
      sum.append(box, name);
      wrap.appendChild(sum);

      for (const m of rows) {
        const row = document.createElement('label');
        row.className = 'sales-db-muni';
        // Pulled in by the adjacent option rather than chosen: shown ticked
        // (it WILL load) but marked, so "I picked this" stays distinct from
        // "this came along for the ride".
        const viaAdjacency = !picked.has(m.no) && eff.has(m.no);
        if (viaAdjacency) row.classList.add('is-adjacent');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = m.no;
        cb.checked = eff.has(m.no);
        cb.addEventListener('change', () => {
          if (cb.checked) {
            picked.add(m.no);
            excluded.delete(m.no);        // re-ticking clears any waive-off
          } else if (viaAdjacency) {
            excluded.add(m.no);           // waive off a derived neighbour
          } else {
            picked.delete(m.no);
          }
          renderMuniList();     // refresh the parent's tri-state
          updateSelCount();
        });
        const txt = document.createElement('span');
        // "ARBORG (TOWN) - 300 (2,181)" — the muni number reads with the
        // name, the way the Property Search picker shows it; the trailing
        // count stays the row's own decoration. m.no IS the muni number
        // here, so unlike the picker there is nothing to look it up in.
        const named = formatMuniWithNumber(m.label, m.no);
        txt.textContent = m.sales ? `${named} (${fmt(m.sales)})` : named;
        if (viaAdjacency) txt.title = 'Included because it borders a selected municipality';
        row.append(cb, txt);
        wrap.appendChild(row);
      }
      $munis.appendChild(wrap);
    }
    if (!order.length) {
      const p = document.createElement('p');
      p.className = 'sales-db-hint';
      p.textContent = 'No municipality matches that filter.';
      $munis.appendChild(p);
    }
  }

  $search?.addEventListener('input', renderMuniList);
  $type?.addEventListener('change', () => { updateSelCount(); });
  // Purely derived, so toggling just redraws — the explicit picks are
  // untouched and unticking gives exactly them back. Turning the option OFF
  // also forgets any waived-off neighbours, so switching it back on starts
  // from the plain rule rather than from invisible leftovers.
  $adjacent?.addEventListener('change', () => {
    if (!$adjacent.checked) excluded.clear();
    renderMuniList();
    updateSelCount();
  });

  /** Select/deselect from outside the panel (the map's municipality layer). */
  function toggleMuni(no, on) {
    const key = String(no);
    if (!muniIndex.some((m) => m.no === key)) return false;   // not in the archive
    const want = on ?? !picked.has(key);
    if (want) picked.add(key); else picked.delete(key);
    renderMuniList();
    updateSelCount();
    return true;
  }

  async function populateMunis() {
    await loadMuniIndex();
    // Drop selections for municipalities that are no longer in the archive.
    const live = new Set(muniIndex.map((m) => m.no));
    for (const no of [...picked]) if (!live.has(no)) picked.delete(no);
    renderMuniList();
    updateSelCount();
  }

  // ---- import -------------------------------------------------------------
  // The busy/done/failed state of an import is shown INSIDE the panel,
  // beside the button that started it (Winnipeg's, 2026-11-30). It used to
  // go only to the page status line, which sits elsewhere, so a Reload
  // that worked looked like a button that did nothing.
  const setNote = (msg, { stale = false } = {}) => {
    if (!$newer) return;
    $newer.textContent = msg || '';
    $newer.hidden = !msg;
    $newer.classList.toggle('is-stale', !!stale);
  };

  async function runImport(dirHandle, { force = false } = {}) {
    const t0 = Date.now();
    setNote('Reading the export folder…');
    const summary = await importFromDirectory(dirHandle, {
      force,
      onProgress: ({ done, total, label }) => {
        if (done < total) say(`Importing sales… ${done}/${total} — ${label}`);
      },
    });
    // Ask for durable storage only after a successful import: by then the user
    // has clearly engaged with the feature, which is when browsers grant it.
    const p = await requestPersistence();
    const info = await render();
    const saved = info?.newestFileMs ? ` from the file saved ${fmtStamp(info.newestFileMs)}` : '';
    // The grid is not re-run here: Search does that, with the filters the
    // user has set. Said out loud, or a Reload that worked still looks
    // like one that didn't.
    setNote(`✓ Updated at ${fmtStamp(Date.now())} — ${fmt(summary.rows)} sales${saved}. `
      + 'Click Search to see the updated sales.');
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    say(`Sales database ready — ${fmt(summary.rows)} sales across ` +
        `${fmt(summary.municipalities)} municipalities in ${secs}s` +
        (summary.skipped ? ` (${summary.skipped} unchanged)` : '') +
        (p.supported && !p.persisted ? '. Browser may evict this under low disk.' : ''));
    return summary;
  }

  async function onChooseFolder() {
    try {
      if (fsAccessSupported()) {
        const handle = await pickSalesDirectory();     // needs the user gesture
        await runImport(handle);
      } else {
        $folder.click();                                // fallback picker
      }
    } catch (err) {
      if (err?.name === 'AbortError') { setNote(''); return; }   // user cancelled
      say(`Import failed: ${err.message}`);
      setNote(`Import failed: ${err.message}`, { stale: true });
    }
  }

  $folder?.addEventListener('change', async () => {
    if (!$folder.files?.length) return;
    try {
      await importFromFileList($folder.files, {
        onProgress: ({ done, total, label }) => {
          if (done < total) say(`Importing sales… ${done}/${total} — ${label}`);
        },
      });
      await requestPersistence();
      await render();
      say('Sales database ready. This browser cannot auto-refresh — re-import after an update.');
    } catch (err) {
      say(`Import failed: ${err.message}`);
    } finally { $folder.value = ''; }
  });

  // ---- load into the existing pipeline ------------------------------------
  $load?.addEventListener('click', async () => {
    // Load what the checkboxes SHOW, i.e. picks plus any adjacency additions.
    const chosen = [...effectiveSelection()];
    if (!chosen.length) { say('Pick at least one municipality.'); return; }
    // No date range = the whole archive back to the 1980s. Allowed — an
    // appraiser may genuinely want the full history — but never silently:
    // the slow part (parcel-geometry fetches per sale) only shows itself
    // after the click, so the warning has to come before it.
    const win = dateWindow();
    if (!win.from && !win.to && !hasPrice()) {
      const ok = window.confirm('Are you sure? No date range or sale price is set, so this will '
        + 'load the full sales history for the selection and can take a long time. '
        + 'Cancel and set a date range or sale price to speed it up.');
      if (!ok) return;
    }
    // The search is now committed, so the previous result set stops being the
    // answer to anything. Dropping it HERE rather than in each failure branch
    // is what guarantees a search that finds nothing shows nothing instead of
    // leaving the last search's rows up — the whole reason changing Sale type
    // and hitting Search looked like a no-op. After the confirm, so cancelling
    // genuinely changes nothing.
    onSearchStart?.();
    try {
      const manifest = await getManifest();
      // Load only the sales inside the sidebar's date range. Everything
      // skipped here is a row the app would otherwise parse AND fetch
      // parcel geometry for (80 rolls per ArcGIS request), so on a
      // 12-month window this is ~87% less work — the difference between a
      // region being practical to select and not. No range set means the
      // whole archive, exactly as before.
      const { from, to } = getDateWindow?.() || {};
      // The Sale Price pair narrows the load the same way, when it is set
      // before Search.
      const { min, max } = priceWindow();
      const wantTypes = types();
      const payload = await buildCsvFor(chosen, {
        manifest, from, to, type: wantTypes.length ? wantTypes : null, min, max,
      });
      if (!payload) {
        // The table was emptied by onSearchStart, so this state IS what the
        // controls now describe. Recording it stops the staleness banner
        // still reading "hit Search to refresh" immediately after a Search —
        // which, on top of the stale rows, was the second half of why the
        // button looked broken.
        loadedState = stateKey();
        updateStaleness();
        const scope = [
          wantTypes.length === 1 ? `sale type "${wantTypes[0]}"` : wantTypes.length ? 'those sale types' : '',
          (from || to) ? 'that date range' : '',
          (min !== null || max !== null) ? 'that price range' : '',
        ].filter(Boolean).join(' in ');
        say(scope
          ? `No sales match ${scope} for the selection. Widen the date range or price, or choose a different sale type, then search again.`
          : 'No sales found for that selection.');
        return;
      }
      const loaded = await onLoad?.(payload);
      // A failed parcel lookup leads the line: left to the "Loaded" text
      // alone, Thompson's sales all came back "(not mapped)" with nothing
      // saying why (2026-10-29).
      const warn = loaded?.warning ? `⚠ ${loaded.warning.replace(/^⚠ /, '')} · ` : '';
      // Remember exactly what the table now holds, so a later change to the
      // municipalities, sale type or date range can flag the data as stale.
      loadedState = stateKey();
      updateStaleness();
      // Say what was actually loaded. A window that quietly returned a
      // slice would look identical to a municipality with few sales, and
      // widening the date range afterwards only re-filters what is
      // already in memory — more history needs another Load.
      if (payload.window) {
        const span = [payload.window.from || 'earliest', payload.window.to || 'today'].join(' → ');
        const money = (n) => `$${fmt(n)}`;
        const { min: lo, max: hi } = payload.window;
        const price = lo !== null && hi !== null ? `, ${money(lo)}–${money(hi)}`
          : lo !== null ? `, ≥ ${money(lo)}` : hi !== null ? `, ≤ ${money(hi)}` : '';
        say(`${warn}Loaded ${fmt(payload.sales)} of ${fmt(payload.salesAvailable)} sales (${span}${price}). `
          + (price ? 'Widen the date range or price and search again for more.'
            : 'Change the date range and search again for more history.'));
      } else {
        say(`${warn}Loaded ${fmt(payload.sales)} sales (full history).`);
      }
    } catch (err) {
      say(`Could not load sales: ${err.message}`);
    }
  });

  // ---- scrape coverage ----------------------------------------------------
  // Per-municipality last-scraped dates from the export's coverage table.
  // Subscriber-derived, so it renders only here — never on the public Data
  // Status tab (SPEC-DATA-STATUS-TAB.md).
  const $covBtn     = document.getElementById('sales-db-coverage');
  const $covModal   = document.getElementById('sales-coverage-modal');
  const $covClose   = document.getElementById('sales-coverage-close');
  const $covSummary = document.getElementById('sales-coverage-summary');
  const $covSearch  = document.getElementById('sales-coverage-search');
  const $covRows    = document.getElementById('sales-coverage-rows');

  let covCache = null;   // last coverageRows() result while the dialog is open

  function renderCoverageTable() {
    if (!$covRows) return;
    $covRows.textContent = '';
    if (!covCache) return;
    const q = ($covSearch?.value || '').trim().toLowerCase();
    for (const r of covCache.rows) {
      if (q && !r.label.toLowerCase().includes(q)
            && !(r.region || '').toLowerCase().includes(q)) continue;
      const tr = document.createElement('tr');
      if (r.status === 'never') tr.classList.add('is-pending');
      const cells = [
        r.label,
        r.region || '',
        r.status === 'done' ? (dateLabel(r.lastScraped) || 'yes') : statusLabel(r),
        r.sales != null ? fmt(r.sales) : '',
        dateLabel(r.newestSale) || '',
        nextFullScrape(r) || '',
        refreshNote(r) || '',
      ];
      for (const text of cells) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.appendChild(td);
      }
      // A truncated slice means the deep history is still being backfilled —
      // worth a marker, not a column of mostly zeroes.
      if (r.cappedRows > 0) {
        tr.classList.add('is-capped');
        tr.title = `${fmt(r.cappedRows)} rows in slices still capped at MAO's search limit — backfill pending`;
      }
      $covRows.appendChild(tr);
    }
  }

  $covBtn?.addEventListener('click', async () => {
    covCache = coverageRows(await getManifest());
    if ($covSummary) {
      const sum = coverageSummary(covCache);
      $covSummary.textContent = !sum
        ? 'This export has no coverage information yet — hit Reload after the next publish.'
        : sum.total != null
          ? `${fmt(sum.scraped)} of ${fmt(sum.total)} municipalities scraped for sales`
            + (sum.latest ? ` · most recent scrape ${dateLabel(sum.latest)}` : '')
          : `${fmt(sum.scraped)} municipalities in the archive`
            + (sum.latest ? ` · most recent scrape ${dateLabel(sum.latest)}` : '')
            + ' — re-export to also list not-yet-scraped municipalities';
    }
    if ($covSearch) $covSearch.value = '';
    renderCoverageTable();
    $covModal?.showModal();
  });
  $covClose?.addEventListener('click', () => $covModal?.close());
  $covSearch?.addEventListener('input', renderCoverageTable);

  // ---- reload / disconnect ------------------------------------------------
  $refresh?.addEventListener('click', async () => {
    const label = $refresh.textContent;
    try {
      const handle = await getSavedDirectory();
      if (!handle) { say('No folder remembered — choose the export folder again.'); await onChooseFolder(); return; }
      // Re-granting is one click and does NOT re-pick the folder.
      const perm = await directoryPermission(handle, { request: true });
      if (perm !== 'granted') {
        const msg = 'Folder access was not granted — Reload needs permission to re-read the export folder.';
        say(msg);
        setNote(msg, { stale: true });
        return;
      }
      $refresh.disabled = true;
      $refresh.textContent = '⏳ Reading…';
      await runImport(handle, { force: true });
    } catch (err) {
      say(`Reload failed: ${err.message}`);
      setNote(`Reload failed: ${err.message}`, { stale: true });
    } finally {
      $refresh.disabled = false;
      $refresh.textContent = label;
    }
  });

  // Destructive enough for a confirm since 2026-08-17: the button is styled
  // dark red like Clear, and one stray click otherwise throws away an import
  // that took real time. Only the browser's copy goes — the export folder on
  // disk is untouched, which is exactly what the prompt says.
  $forget?.addEventListener('click', async () => {
    const ok = window.confirm('Disconnect the MAO sales database from this browser? '
      + 'The export folder on your hard drive is not affected — you can reconnect it any time.');
    if (!ok) return;
    await clearSales();
    await render();
    say('Sales database disconnected from this browser.');
  });

  $import?.addEventListener('click', onChooseFolder);

  // ---- auto-refresh notice ------------------------------------------------
  // On load, if we still hold a granted handle, quietly check whether the
  // export moved on. Deliberately NOT automatic: re-importing without asking
  // could swap the data mid-analysis. We offer, the user decides.
  async function checkQuietly() {
    try {
      const handle = await getSavedDirectory();
      if (!handle) return;
      const upd = await checkForUpdates(handle);      // null when not granted
      if (!upd || !upd.count) return;
      // The notice sits with Reload on the database tab. Someone who
      // chose Upload / Paste is not using the archive, so the tab stays.
      setNote(`${upd.count} municipalit${upd.count === 1 ? 'y has' : 'ies have'} newer data — click Reload.`);
    } catch { /* never block the tab on this */ }
  }

  render().then((info) => { if (info?.present) checkQuietly(); });

  // ---- saved searches (salesSearchForm.js) --------------------------------
  /** The municipality side of a search: explicit picks, not the derived set. */
  function getSelection() {
    return { munis: [...picked].sort(), adjacent: !!$adjacent?.checked, excluded: [...excluded].sort() };
  }

  /**
   * Restore a saved selection. Municipalities the archive no longer holds are
   * dropped, the same rule populateMunis applies after a re-import. The
   * adjacent box is set through a change event so its pill repaints.
   */
  function setSelection({ munis = [], adjacent = false, excluded: off = [] } = {}) {
    const live = new Set(muniIndex.map((m) => m.no));
    picked.clear();
    for (const no of munis.map(String)) if (live.has(no)) picked.add(no);
    excluded.clear();
    if ($adjacent && $adjacent.checked !== !!adjacent) {
      $adjacent.checked = !!adjacent;
      $adjacent.dispatchEvent(new Event('change', { bubbles: true }));   // also clears the waive-offs when turned off
    }
    if (adjacent) for (const no of off.map(String)) if (live.has(no)) excluded.add(no);
    renderMuniList();
    updateSelCount();
  }

  return { refresh: render, toggleMuni, getSelection, setSelection };
}
