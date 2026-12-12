// Web Worker that owns the parsed assessment-index. Mirrors
// legalIndex.worker.js — see that file's comment for the full
// rationale.

import { versionedDatasetUrl } from '../manifest.js';
import {
  parseAssessmentIndex,
  lookupAssessment as lookupAssessmentCore,
} from '../assessmentIndex.core.js';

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
    else if (type === 'lookup')   result = lookupAssessmentCore(parsed, payload);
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
      .then((json) => { parsed = parseAssessmentIndex(json); return parsed.metadata; })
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
      const res = await fetch(await versionedDatasetUrl(r2Url, 'assessment_index'));
      if (res.ok) json = await res.json();
    } catch { /* fall through to proxy */ }
  }
  if (!json && proxyUrl) {
    // Versioned by the manifest's build stamp: see versionedUrl in ../manifest.js.
    const res = await fetch(await versionedDatasetUrl(proxyUrl, 'assessment_index'));
    if (!res.ok) {
      throw new Error(
        `Assessment-index unavailable: ${localUrl || 'R2'} failed and ${proxyUrl} returned ${res.status}.`
      );
    }
    json = await res.json();
  }
  return json;
}
