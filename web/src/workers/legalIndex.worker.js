// Web Worker that owns the parsed legal-index in module scope and
// handles search / lookup / metadata requests via postMessage. Moving
// the 136 MB JSON.parse off the main thread eliminates the multi-
// hundred-millisecond freeze that used to land on every first-search
// after page load. Match-set results are small (≤1000 records, mostly
// short strings), so structured-clone back to the main thread is
// cheap.
//
// All real logic lives in legalIndex.core.js so the same code paths
// run in node tests (where Workers aren't available) via the
// fallback in legalIndex.js. This file is just the transport.

import { versionedDatasetUrl } from '../manifest.js';
import {
  parseLegalIndex,
  searchLegalIndex,
  lookupLegalRecordsByParcelKeys,
  lookupLegalRecordsByRollSet,
  lookupLegalRecordsByStrSet,
  nearestRollRecords,
  listParishOptions,
} from '../legalIndex.core.js';

// A worker's CSP comes from its own script response. When this file's bytes
// do not change, a browser that cached it revalidates to a 304 and keeps the
// OLD CSP header, so a host moved into connect-src (2026-12-12: r2.dev ->
// maps.jksmaps.com) stays blocked for returning visitors. Bump this string
// whenever connect-src changes for a host this worker fetches.
self.CSP_EPOCH = '2026-12-12 maps.jksmaps.com';

let parsed = null;
// The one in-flight download. Every 'load' message that arrives while it
// is pending awaits this same promise, so the index is fetched at most
// once per worker. Reset on failure so a later message can retry.
let loading = null;

self.addEventListener('message', async (ev) => {
  const { id, type, payload } = ev.data || {};
  try {
    let result;
    if (type === 'load')         result = await loadFromUrls(payload);
    else if (type === 'metadata') result = parsed?.metadata || null;
    else if (type === 'search')   result = searchLegalIndex(parsed, payload);
    else if (type === 'lookup')   result = lookupLegalRecordsByParcelKeys(parsed, payload?.keys || []);
    else if (type === 'parishOptions') result = listParishOptions(parsed);
    else if (type === 'lookupRolls') {
      // Map → array-of-pairs for postMessage transport. Re-hydrated on
      // the main thread by the wrapper in legalIndex.js.
      const map = lookupLegalRecordsByRollSet(parsed, payload?.rolls || []);
      result = [...map.entries()];
    }
    else if (type === 'nearestRolls') {
      const map = nearestRollRecords(parsed, payload?.muniNo, payload?.rolls || [], payload?.opts || {});
      result = [...map.entries()];
    }
    else if (type === 'lookupStr') {
      const map = lookupLegalRecordsByStrSet(parsed, payload?.tokens || []);
      result = [...map.entries()];
    }
    else throw new Error(`Unknown message type: ${type}`);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
});

async function loadFromUrls(urls) {
  if (parsed) return parsed.metadata;
  if (!loading) {
    loading = fetchIndex(urls)
      .then((json) => { parsed = parseLegalIndex(json); return parsed.metadata; })
      .finally(() => { loading = null; });
  }
  return loading;
}

// Local copy (dev) → R2 (prod) → edge-function proxy (fallback).
async function fetchIndex({ localUrl, r2Url, proxyUrl }) {
  let json = null;
  // localUrl is null outside dev (see the *_INDEX_LOCAL_URL constants).
  if (localUrl) {
    try {
      const res = await fetch(localUrl);
      if (res.ok) json = await res.json();
    } catch { /* fall through to R2 */ }
  }
  if (!json && r2Url) {
    // R2 copy, gzip at rest; the proxy below is only the fallback.
    try {
      const res = await fetch(await versionedDatasetUrl(r2Url, 'legal_index'));
      if (res.ok) json = await res.json();
    } catch { /* fall through to proxy */ }
  }
  if (!json && proxyUrl) {
    // Versioned by the manifest's build stamp: see versionedUrl in ../manifest.js.
    const res = await fetch(await versionedDatasetUrl(proxyUrl, 'legal_index'));
    if (!res.ok) {
      throw new Error(
        `Legal index unavailable: ${localUrl || 'R2'} failed and ${proxyUrl} returned ${res.status}.`
      );
    }
    json = await res.json();
  }
  return json;
}
