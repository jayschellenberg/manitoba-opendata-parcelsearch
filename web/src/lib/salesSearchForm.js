// salesSearchForm.js — the Sales tab's one Search form (2026-11-23).
//
// The form has three "where" modes that share everything else:
//
//   Municipalities   the ticked municipalities        (salesDbPanel.js)
//   Whole province   by assessment class at the sale  (salesProvincePanel.js)
//   Drawn area       the shapes drawn on the map      (salesAreaPanel.js, 2026-12-17)
//
// Date range, sale price and sale type are the same controls in both, and
// each panel reads them through getters main.js injects. This file owns only
// what sits across the two: the mode switch, the saved searches, which
// store the whole form in either mode, and Clear search, which empties it.
//
// The mode is two hidden checkboxes (#sales-db-province, #sales-db-area)
// behind a segmented pill (lib/pillBinding.js), like the sidebar's other
// pills; the form mirrors them into data-mode, and style.css shows
// .mode-muni, .mode-prov or .mode-area to match.

import { getManifest } from './salesStore.js';
import {
  describeCriteria, listSaved, saveSearch, deleteSaved, savedMode, defaultDateWindow, emptyCriteria,
} from './provinceSearch.js';

function safeStorage() {
  try { return window.localStorage; } catch { return null; }
}

/**
 * @param {Object} opts
 * @param {{getSelection: Function, setSelection: Function}} opts.dbPanel
 * @param {{recount: Function, getCriteria: Function, setCriteria: Function}} opts.provPanel
 * @param {{recount: Function, getCriteria: Function, setCriteria: Function}} [opts.areaPanel]
 * @param {{getSelected: Function, setSelected: Function}} opts.typeFilter the
 *   sale-type multi-select (lib/multiSelect.js)
 * @param {() => {from:string,to:string,min:string,max:string}} opts.getWindow
 *   the form's date range and Sale Price pair
 * @param {(w:{from:string,to:string,min:string,max:string}) => void} opts.applyWindow
 *   sets them, firing the same events typing would
 * @param {() => boolean} [opts.hasLoadedSales] true while the table holds sales
 * @param {(msg:string) => void} [opts.setStatus]
 * @param {() => void} [opts.onClear] runs after Clear search empties the form
 * @returns {{getMode: Function, setMode: Function}}
 */
export function initSalesSearchForm({
  dbPanel, provPanel, areaPanel, typeFilter, getWindow, applyWindow, hasLoadedSales, setStatus, onClear,
} = {}) {
  const $form = document.getElementById('sales-search');
  const $province = document.getElementById('sales-db-province');
  const $area = document.getElementById('sales-db-area');
  if (!$form || !$province) return {};
  const $type = document.getElementById('sales-db-type');
  const $saved = document.getElementById('sales-prov-saved');
  const $delete = document.getElementById('sales-prov-delete');
  const $save = document.getElementById('sales-prov-save');
  const $clear = document.getElementById('sales-search-clear');

  const say = (m) => { if (typeof setStatus === 'function') setStatus(m); };
  const getMode = () => ($area?.checked ? 'area' : $province.checked ? 'province' : 'muni');

  // ---- mode -------------------------------------------------------------------
  /**
   * A province search with no dates reads every year of the archive, so the
   * first switch into it offers Jan 1 five years back through the newest sale
   * (Jason, 2026-09-24). Only into an EMPTY range, and only while nothing is
   * loaded: the date range also filters the table, so filling it over a
   * loaded set would hide rows the user never asked to lose.
   */
  async function offerDefaultDates() {
    const w = getWindow?.() || {};
    if (w.from || w.to || hasLoadedSales?.()) return;
    let manifest = null;
    try { manifest = await getManifest(); } catch { return; }   // no archive yet
    if (getMode() === 'muni') return;                            // switched back meanwhile
    const now = getWindow?.() || {};
    if (now.from || now.to) return;
    const d = defaultDateWindow(new Date(), manifest?.newest_sale);
    applyWindow?.({ from: d.from, to: d.to, min: now.min || '', max: now.max || '' });
  }

  function syncMode() {
    const mode = getMode();
    $form.dataset.mode = mode;
    if (mode === 'province') {
      offerDefaultDates();
      provPanel?.recount?.();
    }
    // A drawn area also spans municipalities, so it gets the same five-year
    // default as the province side.
    if (mode === 'area') {
      offerDefaultDates();
      areaPanel?.recount?.();
    }
  }

  function setMode(mode) {
    const want = { province: mode === 'province', area: mode === 'area' };
    // The pill repaints from each box's change event; syncMode rides it too.
    for (const [box, on] of [[$province, want.province], [$area, want.area]]) {
      if (!box || box.checked === on) continue;
      box.checked = on;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  $province.addEventListener('change', syncMode);
  $area?.addEventListener('change', syncMode);
  syncMode();

  // ---- saved searches -----------------------------------------------------------
  /** The whole form as it stands: what both modes share, plus this mode's "where". */
  function criteria() {
    const mode = getMode();
    const w = getWindow?.() || {};
    const shared = {
      mode,
      from: w.from || '',
      to: w.to || '',
      min: w.min || '',
      max: w.max || '',
      types: typeFilter?.getSelected?.() || [],
    };
    if (mode === 'area') return { ...shared, ...(areaPanel?.getCriteria?.() || {}) };
    return mode === 'province'
      ? { ...shared, ...(provPanel?.getCriteria?.() || {}) }
      : { ...shared, ...(dbPanel?.getSelection?.() || {}) };
  }

  function apply(c) {
    const mode = savedMode(c);
    setMode(mode);
    applyWindow?.({ from: c.from || '', to: c.to || '', min: c.min ?? '', max: c.max ?? '' });
    typeFilter?.setSelected?.(c.types || []);
    // setSelected is silent; both panels listen for the picker's change.
    $type?.dispatchEvent(new Event('change', { bubbles: true }));
    if (mode === 'province') provPanel?.setCriteria?.(c);
    else if (mode === 'area') areaPanel?.setCriteria?.(c);
    else dbPanel?.setSelection?.(c);
  }

  function renderSaved(select = '') {
    if (!$saved) return;
    const list = listSaved(safeStorage());
    $saved.length = 1;                      // keep the placeholder option
    for (const s of list) {
      const o = document.createElement('option');
      o.value = s.name;
      o.textContent = s.name;
      o.title = describeCriteria(s.criteria);
      $saved.appendChild(o);
    }
    $saved.value = select && list.some((s) => s.name === select) ? select : '';
    if ($delete) $delete.disabled = !$saved.value;
  }

  $saved?.addEventListener('change', () => {
    if ($delete) $delete.disabled = !$saved.value;
    const s = listSaved(safeStorage()).find((x) => x.name === $saved.value);
    if (s) apply(s.criteria);
  });

  $save?.addEventListener('click', () => {
    const c = criteria();
    // Nothing to come back to: a search with no "where" cannot be run.
    const empty = c.mode === 'province' ? !(c.classes || []).length
      : c.mode === 'area' ? !(c.shapes || []).some((x) => x.mode !== 'exclude')
        : !(c.munis || []).length;
    if (empty) {
      say(c.mode === 'province' ? 'Choose a class before saving the search.'
        : c.mode === 'area' ? 'Draw an area on the map before saving the search.'
          : 'Tick at least one municipality before saving the search.');
      return;
    }
    const name = window.prompt('Name this search (saved in this browser only):',
      $saved?.value || describeCriteria(c));
    if (!name) return;
    const list = saveSearch(safeStorage(), name, c);
    if (!list) { say('Could not save — this browser is blocking site storage.'); return; }
    renderSaved(name.trim());
    say(`Saved search "${name.trim()}".`);
  });

  $delete?.addEventListener('click', () => {
    const name = $saved?.value;
    if (!name || !window.confirm(`Delete the saved search "${name}"?`)) return;
    deleteSaved(safeStorage(), name);
    renderSaved();
  });

  // Clear search (Jason, 2026-11-23): empties the form, and since 2026-12-14
  // the Refine results group too (onClear, main.js). The top Clear reloads
  // the page and drops the loaded sales and subject as well, which is too
  // much for "start a different search". Loaded sales stay; with the form
  // and Refine both empty, every loaded row shows again.
  $clear?.addEventListener('click', () => {
    apply(emptyCriteria(getMode()));
    renderSaved();                          // no saved search is the current one now
    const refine = typeof onClear === 'function';
    if (refine) onClear();
    const what = refine ? 'Search form and Refine results cleared.' : 'Search form cleared.';
    say(hasLoadedSales?.() ? `${what} The loaded sales are still in the table.` : what);
  });

  renderSaved();
  return { getMode, setMode };
}
