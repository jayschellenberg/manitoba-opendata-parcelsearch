/**
 * Historical (as-of-date) overlay: find a parcel in a snapshot by roll number
 * or address, anywhere in the province.
 *
 * The overlay loads one municipality's shard at a time, so a roll that has
 * since been retired cannot be found by searching today's parcels, and the
 * snapshot cannot be searched without knowing which shard to open. So
 * r/build_historical_shards.R writes one gzipped lookup per snapshot, beside
 * that snapshot's manifest in mb-parcel-history:
 *
 *   <snapshot>/search.json.gz
 *   { schema: 1, snapshot, count,
 *     munis: [{ no, name, start, count }, ...],     // ascending muni number
 *     rolls: [...], addresses: [...], lon: [...], lat: [...] }
 *
 * Four parallel columns, one entry per parcel as it stood on the snapshot
 * date; lon/lat is a point inside the parcel. Rows are grouped by
 * municipality and sorted by roll (byte order) within each: a Manitoba roll
 * number is only unique inside its municipality, so every match carries the
 * municipality, and a roll is binary-searched once per municipality block.
 *
 * "Address" is Property_Address as the roll gives it: a civic address in
 * towns, a quarter-section description (NE12-34-5W) on most farm land. The
 * snapshots carry no legal description.
 *
 * Pure (no DOM, no map) so the matching is unit-tested
 * (test/historicalSearch.test.js).
 */

export const HISTORICAL_SEARCH_FILE = 'search.json.gz';

/** The lookup's URL for a snapshot under the mb-parcel-history base. */
export function historicalSearchUrl(base, snap) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(snap || ''))) return null;
  return `${String(base || '').replace(/\/+$/, '')}/${snap}/${HISTORICAL_SEARCH_FILE}`;
}

/**
 * Bytes -> parsed lookup, or null when they are not one. The file is stored
 * gzipped; a server that already inflated it (Content-Encoding) hands over
 * plain JSON, and a dev server's SPA fallback hands over index.html for a
 * file that is not there. All three arrive as a 200.
 */
export async function decodeHistoricalSearch(buffer) {
  let bytes = new Uint8Array(buffer);
  if (bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  let raw;
  try { raw = JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
  return buildHistoricalSearchIndex(raw);
}

/** Validate the columns and the municipality blocks; null when malformed. */
export function buildHistoricalSearchIndex(raw) {
  const { rolls, addresses, lon, lat, munis } = raw || {};
  if (!Array.isArray(rolls) || !Array.isArray(addresses) || !Array.isArray(lon) || !Array.isArray(lat)) return null;
  const n = rolls.length;
  if (!n || addresses.length !== n || lon.length !== n || lat.length !== n) return null;
  if (!Array.isArray(munis) || !munis.length) return null;
  // Blocks must tile the columns exactly, in order.
  const blocks = [];
  const muniOf = new Uint16Array(n);
  let at = 0;
  for (const m of munis) {
    const count = Number(m?.count);
    if (Number(m?.start) !== at || !Number.isInteger(count) || count < 1) return null;
    muniOf.fill(blocks.length, at, at + count);
    blocks.push({ no: Number(m.no), name: String(m.name ?? ''), start: at, end: at + count });
    at += count;
  }
  if (at !== n) return null;
  return {
    snapshot: raw.snapshot || null,
    count: n,
    munis: blocks,
    muniOf,
    rolls: rolls.map(String),
    addresses: addresses.map((a) => (a == null ? '' : String(a))),
    lon, lat,
    keys: null,          // built on the first address search
  };
}

// The roll spells street types both ways (ST 50k / STREET 27, RD 35k / ROAD
// 21k in the 2026-07-01 snapshot), and so do people. Both sides are reduced
// to the short form before they are compared.
const SHORT_FORM = {
  STREET: 'ST', AVENUE: 'AVE', AV: 'AVE', ROAD: 'RD', DRIVE: 'DR', CRESCENT: 'CRES',
  BOULEVARD: 'BLVD', HIGHWAY: 'HWY', PLACE: 'PL', COURT: 'CRT', CT: 'CRT',
  TRAIL: 'TRL', CIRCLE: 'CIR', TERRACE: 'TERR', LN: 'LANE',
  NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W',
};

/**
 * "NE12-34-5W" -> "NE 12 34 5 W"; "2-74 Carlton St." -> "2 74 CARLTON ST".
 * Letters and digits are split apart so a quarter-section description
 * matches however its spaces and hyphens were typed.
 */
export function normalizeAddress(s) {
  return String(s ?? '').toUpperCase()
    .replace(/([A-Z])(?=\d)|(\d)(?=[A-Z])/g, '$1$2 ')
    .replace(/[^A-Z0-9]+/g, ' ').trim();
}

/** The form addresses are compared in: normalised, street types shortened. */
function searchKey(s) {
  const n = normalizeAddress(s);
  return n ? n.split(' ').map((t) => SHORT_FORM[t] || t).join(' ') : '';
}

/**
 * A query that can only be a roll: up to six digits, optionally a dot and up
 * to three more ("284950", "284950.5", "12 345"). Returns it without spaces.
 */
function rollQuery(query) {
  const q = String(query ?? '').replace(/\s+/g, '');
  return /^\d{1,6}(\.\d{0,3})?$/.test(q) ? q : null;
}

/** First index in rolls[lo, hi) that is >= `key` (byte order). */
function lowerBound(rolls, key, lo, hi) {
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rolls[mid] < key) lo = mid + 1; else hi = mid;
  }
  return lo;
}

const row = (index, i) => {
  const m = index.munis[index.muniOf[i]];
  return {
    roll: index.rolls[i], address: index.addresses[i],
    muniNo: m.no, muni: m.name, lon: index.lon[i], lat: index.lat[i],
  };
};

// A typed whole number shorter than this lists only the rolls that ARE that
// number; from here up it also lists rolls that start with it.
const ROLL_PREFIX_MIN_DIGITS = 4;

/**
 * Search one snapshot's lookup.
 *
 * Digits (with an optional sub-roll after a dot) are a roll number. The roll
 * that is exactly that number comes first, in every municipality that has
 * one; from four digits up, rolls that start with it follow. Anything else,
 * or a number no roll matches, is an address: every word typed must start a
 * word of the address, in the order typed, except a number, which must equal
 * one ("5 main" is not 55 Main, and section 12 township 14 is not section 14
 * township 12). An exact address ranks first, then addresses that begin with
 * the query, then ones that contain it as typed.
 *
 * `muniNo` (the municipality picked in the app, if any) puts that
 * municipality's matches ahead of the rest; it never hides the others.
 *
 * Returns { kind: 'roll' | 'address' | 'none', matches: [{roll, address,
 * muniNo, muni, lon, lat}], total }: `matches` is capped at `limit`, `total`
 * is how many matched.
 */
export function searchHistoricalIndex(index, query, { limit = 8, muniNo = null } = {}) {
  const empty = { kind: 'none', matches: [], total: 0 };
  if (!index) return empty;
  const preferred = muniNo == null || muniNo === '' ? null : Number(muniNo);
  const pref = (i) => (preferred != null && index.munis[index.muniOf[i]].no === preferred ? 0 : 1);
  const muniName = (i) => index.munis[index.muniOf[i]].name;

  const rq = rollQuery(query);
  if (rq) {
    const hasDot = rq.includes('.');
    const wholeDigits = hasDot ? rq.indexOf('.') : rq.length;
    const hits = [];
    for (const m of index.munis) {
      for (let i = lowerBound(index.rolls, rq, m.start, m.end); i < m.end; i++) {
        const r = index.rolls[i];
        if (!r.startsWith(rq)) break;
        // "2849" typed: 2849.000 is the roll itself, 284950.000 only starts with it.
        const exact = hasDot || r.length === rq.length || r[rq.length] === '.';
        if (!exact && wholeDigits < ROLL_PREFIX_MIN_DIGITS) continue;
        hits.push({ i, rank: exact ? 0 : 1 });
      }
    }
    if (hits.length) {
      hits.sort((x, y) => pref(x.i) - pref(y.i) || x.rank - y.rank
        || muniName(x.i).localeCompare(muniName(y.i)) || x.i - y.i);
      return { kind: 'roll', matches: hits.slice(0, limit).map((h) => row(index, h.i)), total: hits.length };
    }
    // No roll matches: fall through, it may be a civic number.
  }

  const qFull = searchKey(query);
  if (qFull.length < 2) return empty;
  if (!index.keys) index.keys = index.addresses.map(searchKey);
  const needles = qFull.split(' ').map((t) => (/^\d+$/.test(t) ? ` ${t} ` : ` ${t}`));

  const hits = [];
  for (let i = 0; i < index.keys.length; i++) {
    const a = index.keys[i];
    if (!a) continue;
    const padded = ` ${a} `;
    // In the order typed: NE 12-14-5W is not NE 5-14-12W.
    let ok = true;
    let from = 0;
    for (const n of needles) {
      const at = padded.indexOf(n, from);
      if (at < 0) { ok = false; break; }
      from = at + n.trimEnd().length;
    }
    if (!ok) continue;
    const rank = a === qFull ? 0 : a.startsWith(qFull) ? 1 : padded.includes(` ${qFull}`) ? 2 : 3;
    hits.push({ i, rank, len: a.length });
  }
  if (!hits.length) return empty;
  hits.sort((x, y) => pref(x.i) - pref(y.i) || x.rank - y.rank || x.len - y.len
    || index.keys[x.i].localeCompare(index.keys[y.i], 'en', { numeric: true })
    || muniName(x.i).localeCompare(muniName(y.i)));
  return { kind: 'address', matches: hits.slice(0, limit).map((h) => row(index, h.i)), total: hits.length };
}
