// salesAreaPanel.js — the "Drawn area" side of the Sales tab's Search form
// (Jason, 2026-12-17): draw a radius, rectangle or polygon on the map, press
// Search, and get every sale inside it that meets the form's date range,
// sale type, sale price and nominal-sales settings.
//
// The archive is sharded by municipality and has no coordinates, so Search
// loads every municipality an include shape touches (lib/areaMunis.js) through
// the same buildCsvFor → onLoad path the municipality side uses, and the
// drawn-shape filter already in the sales filter pass keeps the sales whose
// parcel lies inside. The status line then leads with "N of M loaded sales
// plotted (filtered) (⚠ Drawn area)", which is the area's answer.
//
// The shapes are the map's own (drawShapes.js): the same toolbar, the same
// Include / Exclude click, the same eraser. This file adds draw buttons in the
// panel that arm those tools, a live line naming what a Search would cover,
// and the Search button.

import { getManifest, listShardKeys, buildCsvFor } from './salesStore.js';
import { muniNosTouchingShapes, includeShapes, describeShapes } from './areaMunis.js';
import { properMuniName } from './muniLabel.js';

const fmt = (n) => Number(n || 0).toLocaleString();

// Above this many sales before the date and type filters, the count line says
// the load will be slow and how to shrink it. Same figure as the
// municipality side's BIG_LOAD_SALES.
const BIG_LOAD_SALES = 25000;

/**
 * @param {Object} opts
 * @param {() => Array} opts.getShapes the committed map shapes
 * @param {(cb: Function) => void} opts.onShapesChanged
 * @param {(list: Array) => void} opts.setShapes restore shapes (saved searches)
 * @param {() => Promise<Object>} opts.loadBoundaries the municipal boundary FeatureCollection
 * @param {(payload:Object) => (void|Promise<Object>)} opts.onLoad
 * @param {() => void} [opts.onSearchStart]
 * @param {(msg:string) => void} [opts.setStatus]
 * @param {() => {from:string,to:string}} [opts.getDateWindow]
 * @param {() => {min:string,max:string}} [opts.getPriceWindow]
 * @param {() => string[]} [opts.getTypes]
 * @param {(munis: string[]) => void} [opts.onAreaMunis] the municipalities a
 *   Search would load, for the map to outline
 * @param {() => boolean} [opts.isActive] true while the form is in this mode
 * @returns {{recount: Function, getCriteria: Function, setCriteria: Function}}
 */
export function initSalesAreaPanel({
  getShapes, onShapesChanged, setShapes, loadBoundaries, onLoad, onSearchStart, setStatus,
  getDateWindow, getPriceWindow, getTypes, onAreaMunis, isActive,
} = {}) {
  const $ = (id) => document.getElementById(id);
  const $count = $('sales-area-count');
  const $search = $('sales-area-search');
  if (!$search) return {};

  const say = (m) => { if (typeof setStatus === 'function') setStatus(m); };

  // The panel's draw buttons arm the toolbar's own tools, so there is one
  // drawing state machine and the toolbar's active state stays right.
  for (const b of document.querySelectorAll('[data-area-tool]')) {
    b.addEventListener('click', () => $(`shape-tool-${b.dataset.areaTool}`)?.click());
  }

  let munis = [];            // what a Search would load, from the last recount
  let loadedMunis = null;    // what the last area Search loaded (Set), for the stale note
  let runId = 0;

  async function archiveMunis() {
    const [manifest, keys] = await Promise.all([getManifest(), listShardKeys()]);
    const byNo = new Map((manifest?.munis || []).map((m) => [String(m.muni_no), m]));
    return { manifest, keys: keys.map(String), byNo };
  }

  async function recount() {
    const my = ++runId;
    const shapes = getShapes?.() || [];
    const inc = includeShapes(shapes);
    if (!inc.length) {
      munis = [];
      $search.disabled = true;
      $search.title = 'Draw an area on the map first';
      if ($count) {
        $count.classList.remove('is-warning');
        $count.textContent = shapes.length
          ? 'Every drawn shape is set to Exclude. Click one on the map to switch it to Include, or draw another.'
          : 'Draw an area on the map with the buttons above, or the ◯ ▭ ⬠ tools at the top of the map.';
      }
      if (isActive?.()) onAreaMunis?.([]);
      return;
    }
    let info;
    let fc;
    try {
      [info, fc] = await Promise.all([archiveMunis(), loadBoundaries()]);
    } catch (err) {
      if (my !== runId) return;
      if ($count) $count.textContent = `Could not read the sales database or the municipal boundaries: ${err?.message || err}`;
      $search.disabled = true;
      return;
    }
    if (my !== runId) return;
    munis = muniNosTouchingShapes(shapes, fc, { only: info.keys });
    const sales = munis.reduce((s, no) => s + (info.byNo.get(no)?.sales || 0), 0);
    const names = munis.map((no) => {
      const m = info.byNo.get(no) || {};
      return properMuniName(m.list_name || m.municipality) || `Muni ${no}`;
    });
    const named = names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} +${names.length - 3} more`;
    $search.disabled = munis.length === 0;
    $search.title = munis.length ? 'Load every sale inside the drawn area' : 'The drawn area holds no municipality in the sales database';
    if ($count) {
      if (!munis.length) {
        $count.classList.remove('is-warning');
        $count.textContent = `${describeShapes(shapes)}: outside every municipality in the sales database.`;
      } else {
        const { from, to } = getDateWindow?.() || {};
        const wide = sales >= BIG_LOAD_SALES && !(getTypes?.() || []).length && !(from || to);
        // Shapes redrawn after a Search re-filter what is loaded at once,
        // but a municipality the old area did not reach was never read.
        const unread = loadedMunis ? munis.filter((no) => !loadedMunis.has(no)).length : 0;
        $count.classList.toggle('is-warning', wide || unread > 0);
        $count.textContent = `${describeShapes(shapes)} · reads ${munis.length} municipalit${munis.length === 1 ? 'y' : 'ies'} (${named}) · ${fmt(sales)} sales before filtering`
          + (unread ? ` — the area now reaches ${unread} municipalit${unread === 1 ? 'y' : 'ies'} not loaded; press Search` : '')
          + (wide ? ' — large load; set a date range or sale type to speed it up' : '');
        $count.title = names.join('\n');
      }
    }
    if (isActive?.()) onAreaMunis?.(munis);
  }

  // Only while this mode is showing: the shapes also filter Property Search
  // and the other two modes, and the boundary file is not worth fetching for
  // them. Switching into Drawn area recounts (salesSearchForm.js syncMode).
  const recountIfActive = () => { if (isActive?.()) recount(); };
  onShapesChanged?.(recountIfActive);
  $('sales-db-type')?.addEventListener('change', recountIfActive);
  for (const id of ['sale-date-from', 'sale-date-to']) $(id)?.addEventListener('input', recountIfActive);

  $search.addEventListener('click', async () => {
    await recount();
    if (!munis.length) return;
    const { from, to } = getDateWindow?.() || {};
    if (!from && !to) {
      const ok = window.confirm('Are you sure? No date range is set, so this will load the full '
        + 'sales history of every municipality the area touches and can take a long time. '
        + 'Cancel and set a date range to speed it up.');
      if (!ok) return;
    }
    onSearchStart?.();
    loadedMunis = null;
    const chosen = new Set(munis);
    try {
      const manifest = await getManifest();
      const w = getPriceWindow?.() || {};
      const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
      const types = getTypes?.() || [];
      say(`Reading ${chosen.size} municipalit${chosen.size === 1 ? 'y' : 'ies'} for the drawn area…`);
      const payload = await buildCsvFor([...chosen], {
        manifest, from, to, type: types.length ? types : null, min: num(w.min), max: num(w.max),
      });
      if (!payload) {
        say('No sales in the municipalities the area touches match the date range, sale type and price. Widen them and search again.');
        return;
      }
      const loaded = await onLoad?.({ ...payload, scope: 'area' });
      loadedMunis = chosen;
      const warn = loaded?.warning ? `⚠ ${loaded.warning.replace(/^⚠ /, '')} · ` : '';
      // setStatus leads with "N of M loaded sales plotted (filtered)" while
      // the drawn area narrows the table, so this line only says what was read.
      say(`${warn}Read ${fmt(payload.sales)} sales from ${chosen.size} municipalit${chosen.size === 1 ? 'y' : 'ies'}; the table shows those inside the drawn area. `
        + 'Redraw or add shapes to change the area; a shape reaching a new municipality needs Search again.');
    } catch (err) {
      say(`Could not load sales: ${err.message}`);
    }
  });

  /** The area side of a saved search: the shapes, geometry only. */
  function getCriteria() {
    const shapes = (getShapes?.() || []).map(({ kind, mode, center, radiusKm, ring }) => (
      kind === 'circle' ? { kind, mode, center, radiusKm } : { kind, mode, ring }));
    return { shapes };
  }

  function setCriteria(c = {}) {
    setShapes?.(c.shapes || []);
  }

  return { recount, getCriteria, setCriteria };
}
