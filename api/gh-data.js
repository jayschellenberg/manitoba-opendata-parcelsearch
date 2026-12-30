// Vercel Edge Function — same-origin proxy for the two pinned-commit
// data repos (mb-parcel-data, mb-parcel-history), upstreaming to
// raw.githubusercontent.com.
//
// Why a proxy at all: raw.githubusercontent serves per-file with no
// repo-size limit (which is why it replaced jsDelivr, 2026-08-17 — see
// MB_PARCEL_DATA_CDN in web/src/arcgis.js), but it rate-limits per
// client IP. An office full of users behind one NAT doing sales
// analyses fires hundreds of shard fetches, and the app swallows a 429
// as "no data for this muni". Routing through this function puts
// Vercel's edge cache between users and GitHub: every URL embeds an
// immutable commit SHA, so each file is fetched from GitHub roughly
// once per edge region per pin and served from cache after that.
// GitHub only ever sees Vercel egress traffic; client IPs stop
// mattering.
//
// Path contract (see the vercel.json rewrite):
//   /gh-data/<repo>/<sha>/<path...>
// The rewrite also passes the original path as ?p= so the function
// works whether the platform hands it the original or rewritten URL.
//
// Failures are returned with `no-store` so a transient upstream 429 or
// 5xx can't get pinned into the edge cache for a year.

import { MB_PARCEL_DATA_REVISION, MB_PARCEL_HISTORY_REVISION } from '../web/src/arcgis.js';

export const config = {
  runtime: 'edge',
};

const OWNER = 'jayschellenberg';
// Only the commit the app itself is pinned to is ever fetched, read from the
// app's own source so a repin moves both at once and nothing here needs
// editing. Repo name + any SHA is not enough: GitHub also serves commits from
// strangers' forks under the parent repo's address. A request for another
// commit (a tab left open across a repin, an old bookmark) is redirected to
// the same file at the current one.
const PINS = {
  'mb-parcel-data': MB_PARCEL_DATA_REVISION,
  'mb-parcel-history': MB_PARCEL_HISTORY_REVISION,
};

const PATH_RE = /^\/?gh-data\/([^/]+)\/([0-9a-f]{40})\/(.+)$/;

// Allow-list, not a block-list. The old check looked for a literal '..', but
// fetch() also treats '%2e%2e' as a parent folder, so an encoded path climbed
// out of OWNER/repo and served any public GitHub file from this domain. Every
// segment must be a plain name: no '%', no leading dot, no '?', '#' or '\'.
const SEGMENT_RE = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

// Also the list of file types this proxy will serve. Keep it to inert data:
// no html, svg or js.
const CONTENT_TYPES = {
  json: 'application/json',
  geojson: 'application/geo+json',
  csv: 'text/csv',
  webp: 'image/webp',
  png: 'image/png',
};

export default async function handler(request) {
  const url = new URL(request.url);
  // Prefer the ?p= the rewrite injects; fall back to the pathname for
  // direct hits on /gh-data/... (platform rewrite semantics differ on
  // whether a function sees the original or destination URL).
  const raw = url.searchParams.get('p') || url.pathname;
  const m = PATH_RE.exec(raw.startsWith('/') ? raw : `/${raw}`);
  if (!m || !Object.hasOwn(PINS, m[1])
    || !m[3].split('/').every((segment) => SEGMENT_RE.test(segment))) {
    return fail(400, 'Bad gh-data path');
  }
  const [, repo, sha, path] = m;
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  if (!Object.hasOwn(CONTENT_TYPES, ext)) {
    return fail(400, 'Unsupported gh-data file type');
  }

  if (sha !== PINS[repo]) {
    return new Response(null, {
      status: 307,
      headers: {
        Location: `/gh-data/${repo}/${PINS[repo]}/${path}`,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      },
    });
  }

  let upstream;
  try {
    upstream = await fetch(
      `https://raw.githubusercontent.com/${OWNER}/${repo}/${sha}/${path}`,
      // Never follow a redirect to some other address; it fails below.
      { redirect: 'manual' },
    );
  } catch (err) {
    return fail(502, `Upstream fetch failed: ${err.message}`);
  }
  if (!upstream.ok || !upstream.body) {
    return fail(upstream.status >= 400 ? upstream.status : 502,
      `Upstream returned ${upstream.status} ${upstream.statusText}`);
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': CONTENT_TYPES[ext],
      'Access-Control-Allow-Origin': '*',
      // The SHA in the URL makes the content immutable: cache hard, both
      // at the edge (s-maxage) and in the browser. A repin changes every
      // URL, so nothing ever needs purging.
      'Cache-Control': 'public, max-age=86400, s-maxage=31536000, immutable',
    },
  });
}

function fail(status, message) {
  return new Response(message, {
    status,
    headers: {
      'Content-Type': 'text/plain',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    },
  });
}
