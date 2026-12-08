/*
 * Kept parcels — a cart for building one parcel set out of several
 * separate searches. Ported from the Winnipeg app (2026-12-08): search an
 * address, Keep it, search the next, Keep that; the kept parcels stay
 * drawn on the map in magenta meanwhile, and Show all runs one search for
 * the lot through the Import list path (parcel keys), so the grid, totals,
 * export and Addenda Pack see a normal multi-parcel result.
 *
 * Manitoba roll numbers repeat across municipalities, so a kept parcel is
 * keyed on municipality number + roll, never on the roll alone, and one
 * kept set can span several RMs.
 *
 * Keep is offered beside Search, in the parcel / result popups and in a
 * Sales Analysis sale popup (Jason, 2026-12-08: "sale popups too").
 *
 * THIS VISIT ONLY, by choice: held in memory, never in localStorage or a
 * job file. A reload empties it (main.js asks before a reload that would).
 *
 * Pure: no DOM, no map, no fetch, so it is unit tested in
 * test/keptParcels.test.js. Geometry is optional on an item (a popup Keep
 * supplies the key first and the outline once it is fetched);
 * toFeatureCollection() skips items that have none yet.
 */

/**
 * The canonical Roll_No_Txt spelling: whole part, a dot, three decimals
 * ("38800" and "38800.0" are both "38800.000"). Same rule as arcgis.js
 * canonicalRoll, repeated here so this module stays import-free.
 */
export function keptRoll(input) {
  if (input == null) return '';
  const s = String(input).trim();
  if (s === '') return '';
  const m = s.match(/^(\d+)(?:\.(\d*))?$/);
  if (!m) return s;
  return `${m[1]}.${(m[2] || '').padEnd(3, '0').slice(0, 3)}`;
}

/** The roll as the grid shows it: a trailing ".000" dropped. */
export function keptRollDisplay(roll) {
  const s = keptRoll(roll);
  return s.endsWith('.000') ? s.slice(0, -4) : s;
}

/** "600|38800.000", or '' when either half is unusable. */
export function keptKey(muniNo, roll) {
  const n = Number(muniNo);
  const r = keptRoll(roll);
  if (!Number.isFinite(n) || n <= 0 || !r) return '';
  return `${Math.trunc(n)}|${r}`;
}

/**
 * @typedef {Object} KeptParcel
 * @property {string} key      "muniNo|roll"
 * @property {number} muniNo   MAO municipality code
 * @property {string} roll     canonical Roll_No_Txt
 * @property {string} muni     municipality display name ('' if not known)
 * @property {string} address  civic address as the record spells it ('' if none)
 * @property {Object|null} geometry GeoJSON geometry, or null until known
 */

export function createKeptParcels() {
  /** @type {Map<string, KeptParcel>} insertion order = the order kept */
  const items = new Map();
  const listeners = new Set();
  const emit = () => { for (const fn of listeners) fn(); };

  return {
    /**
     * Add parcels. Already-kept parcels are not duplicated, but a missing
     * geometry, address or municipality name on the kept copy is filled
     * from the new one.
     * @param {Array<{muniNo: number|string, roll: string|number, muni?: string, address?: string, geometry?: Object}>} list
     * @returns {number} how many parcels were NEW
     */
    add(list) {
      let added = 0;
      let changed = false;
      for (const it of list || []) {
        const key = keptKey(it?.muniNo, it?.roll);
        if (!key) continue;
        const prev = items.get(key);
        if (prev) {
          if (!prev.geometry && it.geometry) { prev.geometry = it.geometry; changed = true; }
          if (!prev.address && it.address) { prev.address = String(it.address); changed = true; }
          if (!prev.muni && it.muni) { prev.muni = String(it.muni); changed = true; }
          continue;
        }
        const [n, roll] = key.split('|');
        items.set(key, {
          key,
          muniNo: Number(n),
          roll,
          muni: it.muni ? String(it.muni) : '',
          address: it.address ? String(it.address) : '',
          geometry: it.geometry || null,
        });
        added += 1;
      }
      if (added || changed) emit();
      return added;
    },
    /** Remove one parcel. @returns {boolean} whether it was kept */
    remove(muniNo, roll) {
      const ok = items.delete(keptKey(muniNo, roll));
      if (ok) emit();
      return ok;
    },
    clear() {
      if (!items.size) return;
      items.clear();
      emit();
    },
    has(muniNo, roll) { return items.has(keptKey(muniNo, roll)); },
    get size() { return items.size; },
    /** @returns {KeptParcel[]} in the order kept */
    list() { return [...items.values()]; },
    /** The Import list path's parcel keys, in the order kept. */
    parcelKeys() {
      return this.list().map((p) => ({ muni_no: p.muniNo, roll_no_txt: p.roll }));
    },
    /** Rolls as the grid shows them, joined by | (Copy rolls). */
    rollsText() { return this.list().map((p) => keptRollDisplay(p.roll)).join('|'); },
    /** Parcels still waiting for an outline (or an address). */
    missingGeometry() { return this.list().filter((p) => !p.geometry); },
    /** The kept outlines for the map layer. */
    toFeatureCollection() {
      return {
        type: 'FeatureCollection',
        features: this.list()
          .filter((p) => p.geometry)
          .map((p) => ({
            type: 'Feature',
            properties: { kept_key: p.key, Roll_No_Txt: p.roll, Property_Address: p.address },
            geometry: p.geometry,
          })),
      };
    },
    /** @param {() => void} fn called after every change. @returns unsubscribe */
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** The app's one cart: main.js (tray, Keep button, map layer) and map.js
 *  (popup Keep) share it. */
export const keptParcels = createKeptParcels();
