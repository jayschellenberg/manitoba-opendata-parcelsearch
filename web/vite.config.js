import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

// Resolve the build's git commit + timestamp once, baked in at build time so
// evidence exports (lib/provenance.js) can cite the exact app version that
// produced them. On Vercel, VERCEL_GIT_COMMIT_SHA is provided; locally we ask
// git. Either may be absent (shallow CI checkout, no git) — fall back to
// 'unknown' rather than failing the build.
function resolveCommit() {
  const fromEnv = process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromEnv) return fromEnv.slice(0, 12);
  try {
    return execSync('git rev-parse --short=12 HEAD', {
      // This app's own repo, whatever folder the dev server was started from.
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString().trim() || 'unknown';
  } catch {
    return 'unknown';
  }
}
const APP_COMMIT = resolveCommit();
const APP_BUILD_TIME = new Date().toISOString();

// Dev only: LOCAL_CHANGES_DIR=<dir> serves mb-parcel-history/changes/* from a
// local folder instead of the pinned GitHub commit, so freshly built change
// shards (r/build_change_shards.R) can be tried before they are published.
// Registered as a pre-middleware, so it answers ahead of the /gh-data proxy.
function localChangesPlugin() {
  const dir = process.env.LOCAL_CHANGES_DIR;
  return {
    name: 'local-change-shards',
    apply: 'serve',
    configureServer(server) {
      if (!dir) return;
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/gh-data\/mb-parcel-history\/[0-9a-f]+\/changes\/([\w.-]+\.json)$/.exec(req.url || '');
        if (!m) return next();
        const { readFile } = await import('node:fs/promises');
        const { join } = await import('node:path');
        try {
          const body = await readFile(join(dir, m[1]));
          res.setHeader('Content-Type', 'application/json');
          res.end(body);
        } catch { res.statusCode = 404; res.end(); }
      });
    },
  };
}

// Dev only: serve a snapshot's find-box lookup (<snapshot>/search.json.gz,
// written by r/build_historical_shards.R) from the local mb-parcel-history
// clone when the file is there, so a freshly built lookup can be tried before
// it is committed and the app re-pinned. Anything not on disk falls through
// to the /gh-data proxy. LOCAL_HISTORY_DIR overrides the sibling-folder
// default; set it to "off" to always use the pinned commit.
function localHistorySearchPlugin() {
  const dir = process.env.LOCAL_HISTORY_DIR
    || fileURLToPath(new URL('../../mb-parcel-history', import.meta.url));
  return {
    name: 'local-history-search',
    apply: 'serve',
    configureServer(server) {
      if (dir === 'off') return;
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/gh-data\/mb-parcel-history\/[0-9a-f]+\/(\d{4}-\d{2}-\d{2})\/search\.json\.gz$/.exec(req.url || '');
        if (!m) return next();
        const { readFile } = await import('node:fs/promises');
        const { join } = await import('node:path');
        try {
          const body = await readFile(join(dir, m[1], 'search.json.gz'));
          res.setHeader('Content-Type', 'application/octet-stream');
          res.end(body);
        } catch { next(); }
      });
    },
  };
}

// Dev only: Vite doesn't run Vercel functions, so serve the Route
// Optimizer's Google pass-through (api/route-google.js) from the same
// handler the edge function uses. Production goes straight to Vercel.
function routeGoogleDevPlugin() {
  return {
    name: 'route-google-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/route-google', async (req, res) => {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const { default: handler } = await import('../api/route-google.js');
        const r = await handler(new Request('http://localhost/api/route-google', {
          method: req.method,
          headers: { 'Content-Type': 'application/json' },
          body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
        }));
        res.statusCode = r.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(await r.text());
      });
    },
  };
}

// /agents.json and /openapi.json: the machine-readable data index
// (src/lib/agentsIndex.js). Generated rather than committed so the pinned
// data-repo SHAs it names are always the ones src/arcgis.js is reading;
// emitted into dist at build and served from memory in dev.
function agentsIndexPlugin() {
  const files = async () => {
    const { readFile } = await import('node:fs/promises');
    const { readPins, buildAgentsIndex, buildOpenApi } = await import('./src/lib/agentsIndex.js');
    const src = await readFile(fileURLToPath(new URL('./src/arcgis.js', import.meta.url)), 'utf8');
    const pins = readPins(src);
    return {
      'agents.json': JSON.stringify(buildAgentsIndex(pins, APP_BUILD_TIME), null, 2),
      'openapi.json': JSON.stringify(buildOpenApi(pins), null, 2),
    };
  };
  return {
    name: 'agents-index',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const name = (req.url || '').split('?')[0].replace(/^\//, '');
        if (name !== 'agents.json' && name !== 'openapi.json') return next();
        res.setHeader('Content-Type', 'application/json');
        res.end((await files())[name]);
      });
    },
    async generateBundle() {
      for (const [fileName, source] of Object.entries(await files())) {
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
  };
}

export default defineConfig({
  // Plain static site. The only framework plugin is Tailwind v4's
  // Vite integration, which scans source files for utility classes
  // and emits the generated stylesheet for the `tailwind.css` entry.
  // localChangesPlugin is a no-op unless LOCAL_CHANGES_DIR is set (dev only).
  plugins: [tailwindcss(), localChangesPlugin(), localHistorySearchPlugin(), routeGoogleDevPlugin(), agentsIndexPlugin()],
  cacheDir: process.env.VITE_CACHE_DIR || 'node_modules/.vite',
  // Escape hatch: VITE_SKIP_PUBLIC=1 disables the public/ → dist/ asset copy.
  // Useful for a code-only compile check on Windows/Dropbox, where copying the
  // large public/data tree into a Dropbox-synced dist/ can EPERM mid-sync.
  ...(process.env.VITE_SKIP_PUBLIC ? { publicDir: false } : {}),
  // Bake the build identity in for evidence-export provenance. Stringified so
  // they substitute as string literals; lib/provenance.js reads them through a
  // typeof guard so dev/test runs without `define` still work.
  define: {
    __APP_COMMIT__: JSON.stringify(APP_COMMIT),
    __APP_BUILD_TIME__: JSON.stringify(APP_BUILD_TIME),
  },
  build: {
    target: 'es2020',
    // MapLibre is fundamentally ~800 kB minified (~217 kB gzipped) and
    // there's no good way to split it further without dynamic imports
    // that defer the map render. Lift the warning ceiling so the
    // legitimate vendor chunk doesn't trip the noise; everything else
    // is comfortably under 500 kB.
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      // Four pages, not one. charts.html is the Sales Charts tab, and it
      // has to be a real same-origin entry rather than a document written
      // into a popup: the production CSP is `script-src 'self'` (so no
      // inline script and no blob: document), and the BroadcastChannel
      // that feeds it only reaches same-origin windows.
      // data-sources.html is the data-sources & methods reference the
      // topbar's Data Sources panel links out to.
      //
      // EVERY HTML PAGE MUST BE LISTED HERE. Without its entry Vite builds
      // index.html alone and the page 404s in production while working
      // perfectly in dev, where every HTML file is served straight off disk.
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        charts: fileURLToPath(new URL('./charts.html', import.meta.url)),
        dataSources: fileURLToPath(new URL('./data-sources.html', import.meta.url)),
        // route.html is the Route Optimizer (src/route/), linked from the topbar.
        route: fileURLToPath(new URL('./route.html', import.meta.url)),
        // agents.html is the human view of /agents.json (the data index).
        agents: fileURLToPath(new URL('./agents.html', import.meta.url)),
        // report.html is the one-parcel preliminary report (src/report/).
        report: fileURLToPath(new URL('./report.html', import.meta.url)),
      },
      output: {
        // Split heavy third-party deps into named vendor chunks so a
        // change in our app code doesn't bust their browser cache,
        // keeping the main bundle warning ceiling under 500 kB.
        // maplibre is by far the heaviest (~700 kB minified); the
        // @turf/* helpers add ~50 kB.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('maplibre-gl')) return 'maplibre';
          // mapbox-gl-draw imports several @turf/* helpers; keep them
          // co-located in the turf chunk so we don't create a
          // vendor → turf → vendor cycle.
          if (id.includes('@turf/') || id.includes('mapbox-gl-draw')) return 'turf';
          // Everything else stays in the default vendor chunk.
          return 'vendor';
        },
      },
    },
  },
  server: {
    // Honour an externally-assigned port. Tooling that launches the dev
    // server (e.g. the preview harness, which sets PORT when it needs to
    // dodge a busy 5173) expects Vite to bind exactly that port; Vite
    // doesn't read PORT on its own. strictPort makes it fail loudly
    // rather than silently auto-incrementing (which would desync the
    // harness's proxy). A plain `npm run dev` leaves PORT unset and keeps
    // Vite's default 5173 behaviour.
    ...(process.env.PORT
      ? { port: Number(process.env.PORT), strictPort: true }
      : {}),
    // Proxy the Manitoba Contaminated Sites Registry CSV in dev — the
    // origin doesn't send Access-Control-Allow-Origin, so a direct browser
    // fetch fails CORS. Vercel's vercel.json rewrites handle this in
    // production. The path matches the production rewrite source.
    proxy: {
      // Shard-repo proxy: production serves /gh-data/<repo>/<sha>/<path>
      // through the api/gh-data.js edge function (Vercel edge cache in
      // front of raw.githubusercontent — see that file). Vite doesn't run
      // Vercel functions, so dev proxies the same path shape straight to
      // raw. Same-origin in both worlds; only the caching layer differs.
      '/gh-data': {
        target: 'https://raw.githubusercontent.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/gh-data\//, '/jayschellenberg/'),
      },
      '/proxy/contam-sites.csv': {
        target: 'https://manitoba.ca',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/proxy\/contam-sites\.csv$/, '/sd/waste_management/contaminated_sites/registry/cs-data.csv'),
      },
      '/proxy/nrcan-elevation': {
        target: 'https://maps-cartes.services.geo.ca',
        changeOrigin: true,
        rewrite: (p) => p.replace(
          /^\/proxy\/nrcan-elevation/,
          '/server2_serveur2/rest/services/BaseMaps/CBME_CBCE_HS_RO_3978/MapServer/export'
        ),
      },
      // Production reaches the legal-index via a Vercel Edge Function
      // at /api/legal-index (api/legal-index.js). Vite doesn't run
      // Vercel functions — instead, dev relies on the in-tree copy at
      // web/public/data/legal-index.json which legalIndex.js tries
      // first. If a developer wants to test the production path
      // locally without an in-tree copy, run `vercel dev` instead of
      // `npm run dev`.
    },
  },
});
