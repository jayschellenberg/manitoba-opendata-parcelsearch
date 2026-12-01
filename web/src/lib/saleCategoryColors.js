/*
 * Colours for sale categories on the main map (Sales Analysis).
 *
 * Ported from the Winnipeg app's lib/categoryColors.js (2026-12-01) and
 * simplified by what Manitoba's data allows. Winnipeg has a dozen Par Use
 * categories competing for five colour slots, so it assigns slots per
 * search and keeps them sticky. Here the category is the sale's FAMILY
 * (lib/primaryProperty.js: MAO's Sale Type Group, or the descriptor on a
 * pasted set), and there are only three real ones, so each owns a colour
 * outright: the same family is the same colour on every map, with nothing
 * to assign or remember.
 *
 * The colours are three of Winnipeg's five, which were measured to separate
 * at all-pairs distance (a map puts any two categories side by side), so
 * any subset holds. Green is absent on purpose there, and red and yellow
 * are taken here: red is the subject, yellow the ordinary result highlight,
 * dark red a starred comp. Uncategorized is chromaless: it should read as
 * "not classified", not as a fourth kind of sale.
 *
 * Secondary encoding: the popup's Sale Type line names the category, and
 * the legend lists every colour in use.
 *
 * Pure: no DOM, no MapLibre.
 */

import { FAMILY_ORDER, UNCATEGORIZED, familyOf } from './primaryProperty.js';

export const CATEGORY_COLORS = Object.freeze({
  Residential: '#2a78d6',  // blue
  ICI:         '#eb6834',  // orange
  Farm:        '#0d9488',  // teal
});

/** Uncategorized, and anything this build does not know. */
export const OTHER_COLOR = '#8c8c8c';

/** A sale feature's category: its family. */
export function saleCategoryOf(props) {
  return familyOf(props?._saleTypeGroup, props?._primaryProperty);
}

export function colorForCategory(category) {
  return CATEGORY_COLORS[category] || OTHER_COLOR;
}

/**
 * Legend rows for the categories present, in FAMILY_ORDER (Uncategorized
 * last), each listed once.
 *
 * @param {Iterable<string>} categories  the category of each sale on screen
 * @returns {Array<{label: string, color: string}>}
 */
export function categoryLegendRows(categories) {
  const seen = new Set(categories || []);
  const order = [...FAMILY_ORDER.filter((f) => f !== UNCATEGORIZED), UNCATEGORIZED];
  const rows = order.filter((c) => seen.has(c)).map((c) => ({ label: c, color: colorForCategory(c) }));
  // A category outside the known families still gets its (grey) row.
  for (const c of seen) {
    if (!order.includes(c)) rows.push({ label: String(c), color: OTHER_COLOR });
  }
  return rows;
}
