/*
 * Sales history for one property — the rows behind the "Sales history"
 * dialog (salesHistoryDialog.js), opened from the map popup, the parcel
 * card and the lookup box on Sales Analysis.
 *
 * Ported from the Winnipeg app (WpgOpenData/ParcelSearch, same file) on
 * 2026-12-01, reshaped for MAO sales: there is no instrument number, so a
 * transaction is the parser's sale group (one date + consideration and the
 * parcels listed under it), and a roll only means something inside its
 * municipality, so the caller hands in ONE municipality's records.
 *
 * WHY NOT THE SALES GRID. The grid is a comp search: every load resets the
 * shapes and picks, and the filters (dates, price, sale type, nominal
 * sales, distance…) stand between the archive and what shows. Looking up
 * one property's history must neither cost the user that search nor be
 * silently trimmed by it, so the history is read straight off the parsed
 * records with no filter at all — a $1 family transfer included, because
 * it is part of the property's story.
 *
 * Pure: takes parseSalesCsv records, returns plain objects.
 */

import { resolveSaleSize, geometryTrust, boundaryTrustLabel } from './saleSize.js';

/** "$1,250,000.00" → 1250000; blank or unreadable → null. */
export function considerationValue(raw) {
  const s = String(raw ?? '').replace(/[^0-9.]/g, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Address text reduced for comparison: case, punctuation and runs of space. */
export function normalizeAddress(s) {
  return String(s ?? '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
}

/** True when the text reads as a roll number rather than an address. */
export function looksLikeRoll(text) {
  return /^\d+(\.\d*)?$/.test(String(text ?? '').trim());
}

/**
 * The rolls a typed query means within one municipality's records: the
 * roll itself, or every roll whose street address contains the text.
 *
 * @returns {Array<{roll: string, address: string}>} distinct by roll
 */
export function matchQuery(records, text, { canonicalRoll }) {
  const q = String(text ?? '').trim();
  if (!q) return [];
  if (looksLikeRoll(q)) return [{ roll: canonicalRoll(q), address: '' }];
  const want = normalizeAddress(q);
  if (!want) return [];
  const byRoll = new Map();
  for (const r of records || []) {
    const addr = normalizeAddress(r.streetAddress);
    if (!addr || !addr.includes(want)) continue;
    const roll = canonicalRoll(r.rollNumber);
    if (roll && !byRoll.has(roll)) {
      byRoll.set(roll, { roll, address: String(r.streetAddress || '').trim() });
    }
  }
  return [...byRoll.values()];
}

function memberOf(rec, canonicalRoll) {
  const size = resolveSaleSize(rec.parcelSize, rec.parcelSizeUnit);
  return {
    roll: canonicalRoll(rec.rollNumber),
    address: String(rec.streetAddress || '').trim(),
    legal: String(rec.legalDescription || '').trim(),
    // The legal as at the sale (PDF first; blank column = same as Legal
    // Description) and today's legal when it differs — '' when unchanged or
    // unknown. Older shards carry neither column: the at-sale legal falls
    // back to the listing's, and no change is claimed.
    legalAtSale: String(rec.legalAtSale || rec.legalDescription || '').trim(),
    legalNow: String(rec.legalNow || '').trim(),
    primaryProperty: String(rec.primaryProperty || '').trim(),
    isPrimary: !!rec.isPrimary,
    acres: size.acres,
    frontageFt: size.frontageFt,
    boundary: boundaryTrustLabel(geometryTrust(rec.parcelChange)),
  };
}

/**
 * Every sale touching any of `rolls`, one entry per transaction, newest
 * first; undated sales last. A MAO export repeats a portfolio sale's block
 * once per member parcel, so entries with the same date, consideration
 * and set of rolls collapse into one.
 *
 * @param {Array} records  parseSalesCsv output for ONE municipality
 * @param {string[]} rolls any roll format
 * @param {{canonicalRoll: Function, saleDateValue: Function}} helpers
 * @returns {Array<{
 *   saleDate: string, dateMs: number|null, consideration: number|null,
 *   saleTypeGroup: string, n1Id: string, parcels: Array, dealParcels: number,
 *   rolls: string[], subject: Array,
 * }>} `parcels` is the whole deal, `subject` the members that were asked for
 */
export function salesHistoryFor(records, rolls, { canonicalRoll, saleDateValue }) {
  const want = new Set((rolls || []).map((r) => canonicalRoll(r)).filter(Boolean));
  if (!want.size || !records?.length) return [];
  const groups = new Map();
  for (const r of records) {
    let g = groups.get(r.groupId);
    if (!g) { g = []; groups.set(r.groupId, g); }
    g.push(r);
  }
  const bySig = new Map();
  for (const g of groups.values()) {
    const members = g.map((r) => memberOf(r, canonicalRoll)).filter((m) => m.roll);
    if (!members.some((m) => want.has(m.roll))) continue;
    const head = g[0];
    const dealRolls = [...new Set(members.map((m) => m.roll))].sort();
    const sig = [
      String(head.saleDate ?? '').trim().toUpperCase(),
      String(head.consideration ?? '').trim(),
      dealRolls.join(','),
    ].join('|');
    let e = bySig.get(sig);
    if (!e) {
      const d = saleDateValue(head.saleDate);
      e = {
        saleDate: String(head.saleDate ?? '').trim(),
        dateMs: d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : null,
        consideration: considerationValue(head.consideration),
        saleTypeGroup: '',
        n1Id: '',
        parcels: [],
        dealParcels: dealRolls.length,
        rolls: dealRolls,
        subject: [],
      };
      bySig.set(sig, e);
    }
    for (const r of g) {
      if (!e.saleTypeGroup && r.saleTypeGroup) e.saleTypeGroup = String(r.saleTypeGroup).trim();
      if (!e.n1Id && r.n1Id) e.n1Id = String(r.n1Id).trim();
    }
    for (const m of members) {
      if (e.parcels.some((p) => p.roll === m.roll)) continue;
      e.parcels.push(m);
      if (want.has(m.roll)) e.subject.push(m);
    }
  }
  return [...bySig.values()].sort((a, b) => {
    if (a.dateMs == null && b.dateMs == null) return 0;
    if (a.dateMs == null) return 1;
    if (b.dateMs == null) return -1;
    return b.dateMs - a.dateMs;
  });
}

/** Earliest and latest readable sale date in the records, as epoch ms. */
export function saleDateSpan(records, { saleDateValue }) {
  let min = null;
  let max = null;
  for (const r of records || []) {
    const d = saleDateValue(r.saleDate);
    const t = d instanceof Date ? d.getTime() : NaN;
    if (Number.isNaN(t)) continue;
    if (min == null || t < min) min = t;
    if (max == null || t > max) max = t;
  }
  return { min, max };
}
