# MAINTENANCE — manual & recurring steps

What has to be done by hand to keep the Manitoba parcel search webapp and
its historical archive current. Most of the app runs off live ArcGIS, but
several datasets are generated/refreshed manually. **Freshness rule of
thumb: nothing should go more than ~12 months stale.**

## Public addresses of the R2 buckets (since 2026-12-12)

The browser reads every R2 file through a custom domain on jksmaps.com, not the
`r2.dev` development URLs (Cloudflare rate-limits those and says they are not
for production):

| Bucket | Public address | Old `r2.dev` URL (left enabled) |
|---|---|---|
| `mb-ortho` | `https://maps.jksmaps.com/...` | `https://pub-091058079bf6458da1681945177e1682.r2.dev/...` |
| `wpg-ortho` | `https://wpgmaps.jksmaps.com/...` | `https://pub-f351b204f73e4b2287acad946d79681c.r2.dev/...` |

- The `r2.dev` URLs stay switched on: already-rendered appraisal reports link to them.
- Uploads do not change: rclone (`r2-mb:mb-ortho`, `r2:wpg-ortho`) and wrangler
  talk to the bucket through the S3 API, not the public address.
- Vercel holds two of these as env vars on `manitoba-opendata-parcelsearch`:
  `VITE_PARCEL_TILES_URL` = `https://maps.jksmaps.com/mb-assessment-parcels.pmtiles`
  (Production + Preview) and `VITE_MLI_ORTHO_PMTILES_URL` =
  `https://maps.jksmaps.com/mb-mli-ortho-2007-2013.pmtiles` (Production). The
  CSP `connect-src` in `vercel.json` allows only `maps.jksmaps.com`, so an env
  var left on `r2.dev` is blocked in the browser.
- Cloudflare's free plan does not CDN-cache these files; the domain removes the
  rate limit, not the latency.

## Where the data lives (quick map)

| Dataset | Source of truth | Served from | Cadence |
|---|---|---|---|
| Live parcels / zoning / dev-plan | ArcGIS (live) | ArcGIS, live | always current *to the provincial extract* — see below |
| Legal index, assessment index | mao-scrape `parcels.parquet` | gzip copies on R2 (`legal-index.json` / `assessment-index.json` in `mb-ortho`); GitHub Release → `api/*-index.js` edge fns as fallback | monthly (15th 04:30) + weekly (Wed 10:30) |
| Section grid | MB_LegalDesc service | `section-grid.pmtiles` on R2 (`rebuild-section-grid-tiles.ps1`) | rare, manual (geometry doesn't change) |
| RollEntry snapshot (fallback), parcel-masc, assessment shards, masc shards, landcover shards, river-lots, masc-riverlots | various R build scripts | `mb-parcel-data` repo → raw.githubusercontent (pinned commit) | monthly-ish |
| Land-cover Detailed raster | 2020 LCR raster | `mb-landcover.pmtiles` on R2 (`r/pack_landcover_pmtiles.R`) | rare — only a new raster (§6) |
| **Cold archive** (provincial source + provenance sidecars: roll / zoning / dev-plan) | MB Open Data downloads | `D:\Dropbox\Appraisal\Web\MAOSnapshots\<year>\` | semi-annual (scheduled Jan 1 / Jul 1) |
| **Historical shards** (as-of-date view, keyed `YYYY-MM-DD`) | the cold archive | `mb-parcel-history` repo → raw.githubusercontent | when a new snapshot is archived |
| **Place names** (map search box) | Canadian Geographical Names Database (NRCan) | `web/public/mb-places.json`, bundled | ~annual / never (stable reference data) |
| **MAO sales archive** (subscriber data — private, never served by the site) | mao-scrape `results/sales_search/by_muni/` | `D:\Dropbox\Appraisal\Web\MAOSales\` (`manifest.json` + `muni_<no>.csv`), read locally by the browser from a folder the user picks once | hourly refresh (`MAOSalesSearch`); full re-scrape 6-monthly, North 12 — see #9 for why "MAO posted through" trails today by ~2 weeks |

### The live layers are not as live as "live" suggests

The provincial ROLL_ENTRY FeatureServer is queried at search time, so the app is
always current *with the extract the province has published*. That extract trails
Manitoba Assessment Online by an unknown margin, and **nothing in this repo can
close that gap.**

Worked example (2026-08-05): RM of Ste Anne roll 126910 had been subdivided and
MAO's assessment map showed the ±2.3 ac child parcel. ROLL_ENTRY returned
`17.22 ACRES` — the parent figure — against a 16.97 ac polygon, i.e. the
attribute and the geometry were *both* pre-subdivision and agreed with each
other to 1.5%. The layer's own `dataLastEditDate` was the previous day. So:

- a recent publish date is **not** evidence that a given roll is current;
- the app's roll-vs-shape cross-check (see below) **cannot** catch this class of
  staleness, because there is no internal disagreement to detect;
- the nightly mao-scrape delta also can't catch it, because that delta triggers
  on ROLL_ENTRY attribute changes and ROLL_ENTRY never changed. The roll waits
  for its municipality's cadence re-scrape (6 months everywhere but the North,
  which is 12 — see mao-scrape's README) unless it SOLD, in which case the
  daily sales-change bridge corrects its title and legal within ~3 days.

The mitigation is disclosure, not detection: the "Data refreshed" footer shows
the provincial publish date with that caveat in its tooltip, and the export
disclaimer says it in words. Recently-changed parcels have to be confirmed on
MAO. Don't let a future refactor quietly re-label the publish date as a
freshness date.

### Live layers can also be superseded outright

Several provincial services carry their vintage in the SERVICE NAME, so they
never roll forward. When the province publishes the next one the app keeps
querying the old URL forever, returning well-formed, current-looking, years-old
numbers. The app sat on `MHTIS_Traffic_Flow_2019` until 2026-08-05 while a 2023
layer had been published beside it.

`upstream-vintage-check.ps1` (weekly, task `mb-parcelsearch-upstream-vintage`)
now watches for this. It reads the service URLs **out of `web/src/*.js`** rather
than keeping its own copy — a hardcoded list would rot exactly the way the
traffic URL did — and reports, per service: reachable, last upstream edit, and
whether a later year-stamped sibling exists. Since 2027-01-01 the name match
tolerates up to two wrong letters in a long name (the province published the
2024 roads as `Manioba_Road_Network_2024`, which the exact match missed), and an
older vintage the app keeps beside a newer one is not reported. See the table any time with:
```
powershell -ExecutionPolicy Bypass -File upstream-vintage-check.ps1 -Report
```
**Repointing is never just a URL change.** The 2023 traffic layer kept a stale
carried-forward `AADT` column and put the current count in `AADT_2023`, so
swapping the URL alone would have changed nothing on screen. Diff the field
list, then bump the fetch cache key so browsers don't keep serving the old
shape. The 2024 road network is the other example: it renamed the road-number
field and dropped every winter road, so the Manitoba Highways overlay draws 2024
highways plus the 2023 winter roads (`web/src/lib/roadNetwork.js`). When a later
release arrives, check whether winter roads are back before dropping 2023.

## Recurring tasks

### 1. Shard rebuild — current data  (cadence: as-needed, after a scrape delta)
Rebuilds the legal/assessment/land-cover/**water** shards from the latest scrape.
```
monthly-refresh.bat
```
(Seven steps: scrape delta → legal index → assessment index + shards →
land-cover shards → water shards → **RollEntry fallback snapshot** → manifest
validate. The water step was added 2026-08-05 and the RollEntry step
2026-08-12; before those, each was in no script or task at all and only
refreshed when someone ran it by hand.)

**Exit codes:** `0` clean, `1` aborted at a fatal step (1-3, 7), `3` finished
but a non-fatal shard build (4-6) failed and that dataset is now serving its
previous shards. Code 3 is new as of 2026-08-12 — before it, a failed shard
build was logged and otherwise invisible: the run reported COMPLETED, Task
Scheduler recorded success, and the wrapper sent no alert.
Then review `git status`, commit the changed `web/public/data/**`, and push
(Vercel auto-deploys). **Note:** the underlying MAO scrape is a multi-week,
deliberately throttled run refreshed roughly **semiannually** — not monthly
(`monthly-refresh.bat` is named for how often you *may* re-emit shards from a
scrape delta, not how often the scrape itself runs). The app's **staleness
banner** reflects the scrape age: hidden up to 180 days, amber past the
semiannual mark, red past the 12-month rule — that's your nudge.

The two big indexes (`legal-index.json` / `assessment-index.json`) are read
by the app from **R2** (`mb-ortho` bucket, same one as the basemap — CORS and
the CSP `connect-src` already cover it). They are stored gzip (138 MB → ~17 MB
and 30 MB → ~4 MB on the wire) under stable object names; the app appends the
manifest's build stamp as `?v=` so a new publish is never served stale. The
GitHub **Release** + `api/legal-index.js` / `api/assessment-index.js` edge
functions remain as the fallback the loaders try third (after the in-tree copy
and R2). Before 2026-10-10 the edge functions were the only path: Vercel never
cached them (no `s-maxage`, and the legal index is over the 20 MB cap anyway),
so every cold browser streamed 130 MB from GitHub and the first legal or
address search took 20–90 s. Publish in one command — rebuild → release → R2
upload → bump the edge-function URLs (`-SkipBuild` right after a refresh
already rebuilt them; `-DryRun` to preview):
```
powershell -ExecutionPolicy Bypass -File release-indexes.ps1 -SkipBuild
```
Then commit + push the `api/` URL bumps it makes.

### 1c. Section grid (cadence: rare, manual — only after a build_section_grid.R change)
With no municipality selected, the Section/township grid renders from a
province-wide PMTiles archive on R2 (`section-grid.pmtiles`, ~36 MB, z8–z12,
layers `sections` + `section-labels`). The viewer range-requests only the tiles
on screen. Until 2026-09-29 this path downloaded the whole 40 MB GeoJSON through
an `api/section-grid` edge function and parsed it on the main thread. The grid
is display only (nothing searches or joins against it), so tiles lose nothing.
With a municipality selected, and in quarter mode, the grid still comes from the
live MB_LegalDesc service; that path is unchanged.

To roll a new build:
```
Rscript r/build_section_grid.R                       # writes web/public/data/section-grid.json (gitignored)
powershell -ExecutionPolicy Bypass -File rebuild-section-grid-tiles.ps1
# look at it (npm run dev with VITE_SECTION_GRID_TILES_URL=/section-grid.pmtiles
# after copying the archive into web/public/), then:
powershell -ExecutionPolicy Bypass -File rebuild-section-grid-tiles.ps1 -SkipTile -Publish
```
The object name is stable, so a publish overwrites in place and no app change is
needed. The wrapper refuses a short read (< 98% of 215,445 sections), a
non-PMTiles file, or an archive outside 20–80 MB. The floor is z8, where a
section is ~4 px; below that the grid is a grey smear, so the layer is blank at
province-wide zooms. The top is z12 because the source is rounded to ~10 m and
z12 already resolves ~1.3 m. z13 added 37 MB and 6 minutes of tiling for nothing.

The old GitHub Release (`data-section-grid-2026-05-06`) was deleted on
2026-09-29. The unread 40 MB copy that sat in `mb-parcel-data` (see §1b) was
removed the same day; its one local reader, `rural-report`, now reads
`web/public/data/section-grid.json` here instead, so keep that file on disk.

### 1b. mb-parcel-data CDN refresh  (cadence: whenever any CDN-hosted dataset rebuilds)
Most of the app's generated data — RollEntry fallback shards,
parcel-masc, assessment shards, MASC shards, landcover shards,
river-lots, masc-riverlots — lives in the **`mb-parcel-data`**
repo and reaches the app via **raw.githubusercontent.com** pinned to an
immutable commit (never a branch ref — every client must see one
coherent tree). The R build scripts already write straight into the
local `mb-parcel-data` clone (`mb_parcel_data_root` in `r/config.R`).
After any rebuild:
```
cd ..\mb-parcel-data
git add -A && git commit -m "<what changed>" && git push
```
**MASC inputs: v2 runs, not the CSVs in the repo root.** `build_masc_shards.R`
and `build_parcel_masc.R` resolve their source in this order: the
`MASC_SQUARE_CSV` / `MASC_RIVERLOT_CSV` env override, then the newest
MASC-SCRAPE **v2** run directory carrying a `COMPLETE` marker, then — with a
loud warning — the legacy flat CSVs. Those legacy files (`masc_soil_ratings_*`
in this repo's root and the scrape project root) are frozen at 2026-04-01 and
hold 153,809 square-section rows with no Range 29A coverage, against v2's
158,455. Until 2026-08-05 they were the silent default, so a plain
`Rscript r/build_masc_shards.R` would have quietly republished four-month-old,
less complete ratings over the good ones with nothing erroring. Don't restore
that default, and don't "tidy up" the legacy CSVs into the resolver's path.

When publishing only MASC data from a worktree that also contains other
generated changes, scope the publication so unrelated shards stay unstaged:
```
powershell -ExecutionPolicy Bypass -File update-cdn-pin.ps1 `
  -IncludePaths masc,parcel-masc,masc-riverlots.json `
  -Message "Refresh MASC ratings"
```
**Then update the pinned commit** (REQUIRED): one command commits +
pushes the data repo and rewrites the SHA in `web/src/arcgis.js`:
```
powershell -ExecutionPolicy Bypass -File update-cdn-pin.ps1
```
Use `-DryRun` to preview, `-Message "..."` to override the commit
message, and `-IncludePaths` to stage only named generated products.
Review `git diff web/src/arcgis.js` and commit + push the app
(Vercel redeploys; clients pick up the new shards on next load). The
data revision is part of each MASC cache key, so changing the pin
automatically invalidates stale 30-day browser entries. That
data repo's history exists only to mint immutable SHAs — squash it
whenever it gets heavy, then repoint the app first.

**How it was done on 2026-09-29** (`.git` 277 MB → 54 MB; the full prior
history was kept as a `git bundle`):
1. In `mb-parcel-data`: `git checkout --orphan squashed && git commit`; check
   the new commit's tree hash equals the old `main`'s; `git push origin squashed`.
2. Repoint `MB_PARCEL_DATA_REVISION` in `web/src/arcgis.js` to that commit,
   merge, and confirm production loads shards from it.
3. Only then `git push --force-with-lease=main:<old sha> origin squashed:main`,
   delete the `squashed` branch, point local `main` at it, and
   `git reflog expire --expire=now --all && git gc --prune=now`.
The order matters: the app must never be pinned to a SHA that isn't
reachable.
The province-wide section grid is not on this CDN: it renders from
`section-grid.pmtiles` on R2 (see §1c below).

> **Host switched 2026-08-17: jsDelivr → raw.githubusercontent, behind the
> `/gh-data` edge proxy.** jsDelivr enforces a 50 MB *package* (whole-repo)
> limit and `mb-parcel-data` is ~175 MB. The failure mode was silent and
> partial: files already in jsDelivr's cache kept serving while every cold
> file returned an error the app swallowed as "no data for this muni", and
> no new commit pin could ever ingest. **Do not point these repos back at
> cdn.jsdelivr.net.** raw.githubusercontent serves per-file with no
> repo-size limit and no ingestion lag, but rate-limits per client IP (a
> 429 surfaced on the first live check), so the app fetches same-origin
> `/gh-data/<repo>/<sha>/<path>` instead: a `vercel.json` rewrite routes it
> to `api/gh-data.js`, which proxies to raw and lets Vercel's edge cache
> hold each immutable URL — GitHub only sees Vercel egress traffic, and a
> repin changes every URL so nothing needs purging. `npm run dev` proxies
> the same path shape straight to raw (vite.config.js). Nothing about the
> *publish* flow changed: rebuild → commit/push `mb-parcel-data` → repin
> via `update-cdn-pin.ps1`, exactly as below.

> **Corrected 2026-08-12.** This paragraph used to say the file "does NOT live
> in mb-parcel-data". It does: a 40 MB copy is git-tracked at
> `mb-parcel-data/section-grid.json`, added by the 2026-06-11 bulk shard commit
> (`27173b26`) and never touched since. Nothing reads it — no
> `MB_PARCEL_DATA_CDN` URL references it, and `r/build_section_grid.R` writes to
> `web/public/data/section-grid.json`, not into the data clone. The *serving*
> claim above was always right; only the residency claim was wrong. The copy
> was removed on 2026-09-29 (see §1c).

**This repin now also happens automatically.** `auto-publish-indexes.ps1`
(scheduled by `schedule_publish.ps1`: the 15th at 04:30 plus every Wednesday
at 10:30, so a newly sold unmapped roll's MAO legal reaches the site within a
week — see the registrar header) calls `update-cdn-pin.ps1` as its
step 4, then commits `web/src/arcgis.js` alongside the edge-fn URL bumps. That
closes a hole found 2026-08-05: `build_assessment_index.R` writes its per-muni
shards straight into the mb-parcel-data clone as a side effect, but nothing in
the chain committed that repo — so 187 rebuilt shards sat uncommitted while the
app stayed pinned to a SHA whose assessment data was generated 2026-05-14. The
rebuild "succeeded" every time; the result just never reached anyone. If you add
another build script that writes into mb-parcel-data, make sure something
publishes it, or it will fail the same silent way.

**Old Releases are pruned automatically.** Step 6 of `auto-publish-indexes.ps1`
runs `prune-releases.ps1`, which keeps the newest 4 `data-YYYY-MM-DD` Releases
(about a month of weekly runs, for rollback) and never deletes a tag `api/*.js`
still points at. It runs after the push and is non-fatal: a failure alerts and
next week's run retries. Preview with `prune-releases.ps1 -DryRun`; keep more
with `-Keep N`.

### 1d. RollEntry fallback snapshot  (cadence: **monthly**, via `monthly-refresh.bat` step 6)
The degraded-mode shards the app serves when live ROLL_ENTRY is mid-republish.
Now rebuilt automatically as step 6 of the monthly refresh. Run it by hand as
well after any off-cycle `r/download_parcels.R` (or semiannual download) that
drops a new gpkg mid-month:
```
Rscript r/build_rollentry_snapshot.R
```
It auto-selects the newest `RollEntry_YYYYMMDD.gpkg` in the repo root and takes
~2 minutes. Then publish with `update-cdn-pin.ps1` as above.

Until 2026-08-12 this was event-driven and manual ("rebuild whenever a fresh
gpkg lands"), which is precisely the instruction that does not survive contact
with a busy week: on 2026-08-12 all 187 shards were still built from
`RollEntry_20260804` while `_20260811` sat in the repo root, so the fallback
would have served week-old geometry during exactly the upstream outage it
exists to cover. Monthly is the floor, not the ideal — the fallback can still
be up to a month behind the newest gpkg, and it is worth rebuilding by hand
whenever you notice a fresh one land.

### 1e. Assessment Parcels vector tiles  (cadence: **with 1d** — same gpkg, same staleness)
The province-wide PMTiles archive behind the **Assessment Parcels** overlay.
Built from the same `RollEntry_YYYYMMDD.gpkg` as the fallback snapshot in §1d,
so the two go stale together and should be rebuilt together.
```
Rscript r/export_rollentry_geojson.R
cd web && node scripts/build-parcel-tiles.js --run
```
Step 1 is GDAL `vectortranslate` (~12s for 438k features). Step 2 streams that,
derives `_rollDisplay` / `_civicAddress` / `_acres` **using the app's own
modules**, writes both tile layers, and runs `tippecanoe` via WSL. Total ~1
hour, nearly all of it tippecanoe.

The archive is **not** in git and **not** in `web/public/` on a deploy — Vite
copies `public/` into `dist/`, so a stray archive there ships on every Vercel
build. It lives in object storage.

**Publishing a rebuild** (credentials are in rclone's config, not this repo;
the `r2-mb` remote is scoped to the `mb-ortho` bucket):
```
rclone copyto "web/public/parcels.pmtiles" "r2-mb:mb-ortho/mb-assessment-parcels.pmtiles" --s3-no-check-bucket --progress
```
Live at
<https://maps.jksmaps.com/mb-assessment-parcels.pmtiles>,
which is what `VITE_PARCEL_TILES_URL` points at in Vercel. Leave that variable
BLANK locally so dev serves the archive from `web/public/` — offline and no
egress.

It shares the `mb-ortho` bucket with the MLI ortho archive. The name is a
mismatch (this is not orthoimagery) and it is worth moving to its own bucket
one day, but the reuse means the bucket's CORS policy and the `connect-src`
entry in `vercel.json` already cover it — no CSP change was needed.

**CORS lives on the R2 bucket, not on Vercel.** The headers come from whoever
serves the file, so nothing in Vercel's settings can grant the app permission
to read the archive — it is set in the Cloudflare dashboard under R2 →
`mb-ortho` → Settings → CORS Policy. `AllowedOrigins` covers:

- `https://mb.jksmaps.com` — production's own address since 2026-12-12 (a
  CNAME to Vercel in Cloudflare DNS, DNS only)
- `https://manitoba-opendata-parcelsearch.vercel.app` — production's Vercel
  address, kept working with no redirect: past emails and reports link to it
- `https://*-jks-consulting-inc.vercel.app` — **every** preview deploy. Added
  2026-08-23 after a branch preview failed with *"Failed to fetch"*: the policy
  named only production and localhost, so the browser blocked the request
  before any response. The wildcard is verified to match arbitrary future
  branch hostnames, so a new branch needs no CORS change.
- `http://localhost:5173` — dev. **`http://127.0.0.1:5173` is NOT allowed, and
  is a different origin as far as CORS is concerned**, so start dev on
  `localhost` or the archive fetch fails with the same misleading message.

`ExposeHeaders` MUST keep `content-range`. Without it the browser hides that
header from JavaScript and PMTiles cannot locate itself in the archive — which
fails as subtly wrong tiles rather than a clean error.

**Verify a publish** the same way the ortho was verified: a range request must
return `206` with the full size in `Content-Range`, the first seven bytes must
read `PMTiles`, and with an `Origin` header the response must carry
`Access-Control-Allow-Origin` plus `content-range` in
`Access-Control-Expose-Headers` (PMTiles cannot work without that last one).
```
curl -s -D - -o - -H "Origin: https://manitoba-opendata-parcelsearch.vercel.app"      -H "Range: bytes=0-6"      https://maps.jksmaps.com/mb-assessment-parcels.pmtiles
```
That line is Git Bash. In PowerShell use `curl.exe`, `-o NUL` rather than
`-o /dev/null`, and `| Select-String access-control` rather than `| grep`.

**Scheduled** monthly, task `mb-parcelsearch-parcel-tiles`, 16th at 03:00 --
a clear day behind `mb-parcelsearch-monthly-refresh` (15th, 04:00) so a slow
refresh cannot overlap an hour-long tippecanoe run. Registered by
`schedule_parcel_tiles.ps1` (idempotent; re-run after changing the script).

The task runs `rebuild-parcel-tiles.ps1 -IfStale -Publish`:

- **`-IfStale`** compares the newest `RollEntry_*.gpkg` against the
  `source_file` recorded in `web/public/parcels-pmtiles-meta.json` and exits in
  about a second when they match. That is what makes a monthly schedule cheap:
  the gpkg only really changes when `r/download_parcels.R` drops a new one, and
  re-tiling identical data costs an hour of CPU for no change. Checking monthly
  means a fresh gpkg is never more than a month from production.
- **`-Publish`** uploads to R2 and verifies the remote object's size against
  the local build. Without it a rebuild would sit on disk while production kept
  serving the previous archive -- the exact staleness the schedule exists to
  prevent. The sanity band and reconcile guard in `build-parcel-tiles.js` stand
  in for a human look; a size mismatch fails loudly rather than leaving a
  truncated archive serving everyone.

Run it by hand any time (`-IfStale` alone is a safe no-op dry run):
```
powershell -ExecutionPolicy Bypass -File rebuild-parcel-tiles.ps1 -IfStale
```

**The registrar must be run ELEVATED**, or the task is left `LogonType=Interactive`
and will not fire at 03:00 while logged off -- see the 2026-08-12 incident in
`schedule_monthly.ps1`. The registrar reads the principal back and says loudly
which one it got.

**Prerequisites:** WSL with tippecanoe (`wsl --install`, then
`sudo apt install tippecanoe`; Ubuntu here has v2.80.0). Note that invoking it
from Git Bash rather than the Node script fails with *"unable to open database
file"* — MSYS rewrites the `/mnt/...` paths into Windows ones. Prefix with
`MSYS_NO_PATHCONV=1` if you run it by hand.

**What to check after a build:** the script refuses to promote an archive
outside its 40–700 MB sanity band, so a truncated tile run cannot silently
become the province's parcel fabric. It also reconciles its own read against
the export's feature count and aborts on a short read. Both guards exist
because the first full build came out at **1.07 GB** — the tiles were carrying
all fourteen source fields, and properties were 66% of the payload multiplied
across six zoom levels. They now carry three; everything else the popup shows
is resolved **on the roll number** on click — `Roll_No_Txt` + municipality,
**never OBJECTID**.

That last clause used to read "resolved by OBJECTID on click", which was the
one thing it must not say. OBJECTID is an ArcGIS row id the province reissues
on every republish, so ids baked into an archive built from one extract do not
correspond to what the live FeatureServer serves from another. Measured on
GREY (RM): **62 of 62 rolls matched, 0 of 62 OBJECTIDs did** — every lookup
returned null and no popup could enrich. That was found and fixed before the
tiles shipped; only this line went on recommending it, in the operational doc
someone actually has open while working. `web/src/lib/muniParcelRecords.js`
keys on `canonicalRoll(props.Roll_No_Txt)` and says so in its header;
DOCUMENTATION.md §3.6.1 and `arcgis.js` carry the same warning. If you are
changing the join key, those are the three places that have to agree.

**The zoom floor is measured, not guessed.** The overlay is
municipality-scoped and the app fits the map to the whole municipality, so the
floor has to reach whatever zoom that fit lands on. Across 154 municipalities,
**93 fit below z11**, down to z8.5 for ST CLEMENTS (RM). An earlier build used
z11 on the assumption that a rural RM fits around z10–11; it did not, and the
layer would have been blank at exactly the extent most municipalities open at.
The floor is now z8. Do not raise it without re-measuring — and note that the
four `INDIGENOUS&NORTHERN RELATIONS` entries fit at z5.6–6.5 and are
deliberately *not* covered: they are province-spanning administrative
aggregates, and three more zoom levels of the whole province is a steep price
for four pseudo-municipalities whose parcels are a grey smear at that scale.

**Cross-checked by the Winnipeg audit, 2026-08-24.** ParcelSearch had the
identical bug from the identical assumption — z13 floor against a map that
opens at z11, so its overlay drew nothing at the default view (0 tiles, 0
features, toggle reading "Hide All Assessment Parcels"). It is on z8 now,
measured over street searches rather than municipalities, which makes z8 a
figure two independent measurements arrived at.

That audit sends back one thing this section does not cover: **dropping the
floor is what makes the low zooms render, and flat line styling may not
survive them.** Winnipeg's flat 1.5 px / 0.8 grey turned into a citywide dark
slab at z11 the moment the tiles existed to draw; it now interpolates width and
opacity by zoom. **Checked here 2026-08-24 and the flat values hold.** On
production, BRANDON (CITY) — the densest municipality in the roll — fits at
z11.36 and renders 17,444 parcel lines at 0.75 px / 0.6 `#d1d5db`: legible
texture, place labels readable through it. Winnipeg's blackout was 37,248
features at 1.5 px / 0.8 `#6b7280`, roughly 5.7x the line-ink.

One municipality settles it because the app fits the map to whichever one you
pick, so features-in-view is that municipality's whole parcel count almost
regardless of the zoom the fit lands on — ink-per-pixel tracks COUNT, not
extent, and the densest-by-count muni is therefore the worst case. Re-run this
only if an amalgamation puts one meaningfully above Brandon's ~17k. If ramps
ever are needed, graft them from
`ParcelSearch/web/src/lib/citywideParcelsStyle.js`, whose colours are already
identical to `web/src/lib/muniParcelsStyle.js` here.

**Measuring what a floor change costs.** Walk the PMTiles v3 directory for
bytes-per-zoom rather than reasoning about it. Winnipeg's z13→z8 move cost
+17.5 MB (z8 1.8, z9 2.9, z10 2.6, z11 3.8, z12 6.4) taking 99.4 → 116.5 MB,
and the same walk proved z13–z18 came out within 0.2 MB per zoom of the
previous build — the evidence that `--drop-densest-as-needed` had not started
quietly thinning tiles where parcels are still clickable. Worth running here
whenever the tippecanoe flags change.


**The ceiling is not a size budget.** The archive is range-requested, so a
viewer pulls a few hundred KB of tiles whether it is 100 MB or 700 MB, and R2
storage at this scale is pennies a month with no egress fee. The band exists to
catch a build having gone wrong, and it is calibrated against real numbers:
1.07 GB carrying all fourteen source fields, 509 MB after thinning to three.

**Do not add fields to the tiles casually.** A field costs its size × every
parcel × every zoom level. `Asmt_Rpt_Url` alone was 15% of the payload — and it
holds MAO's `extrct_prop_id`, which is reissued on the Spring/Fall rollover, so
a baked copy is wrong within months regardless. Resolve on click instead.

### 2. Snapshot archive + publish — roll / zoning / dev-plan  (cadence: semi-annual, **scheduled end-to-end**)
Permanent dated snapshots of all three provincial layers (roll info, zoning,
development plan), published through to the app. **Scheduled** twice a year
(January 1 / July 1, 04:30) via `schedule_semiannual.ps1` →
**`semiannual-publish-wrapper.ps1`**, which does the whole flow unattended:

1. **Download** the three layers fresh from the ArcGIS FeatureServer into a
   throwaway staging dir (`r/download_provincial_snapshot.R`) — no manual MB
   geoPortal download needed. The download is **count-verified** (server row
   count first, hard error on any mismatch) and **shrink-guarded** (a layer
   >2% smaller than the newest published snapshot aborts;
   `PROVINCIAL_ACCEPT_SHRINK=1` to override), so a truncated layer can never
   become the archived source-of-record.
2. **Archive** as a dated capture + `<file>.meta.json` **provenance sidecar**
   (sha256, source date, retrieved_at, **source_crs**, source_url, license).
   Append-only → `D:\Dropbox\Appraisal\Web\MAOSnapshots\<year>\`; never
   deletes prior captures. Lives in Dropbox, outside git/deploy.
3. **Shards + publish**: builds the per-muni historical shards with
   `--require zoning,devplan` (a snapshot missing either layer hard-fails
   instead of publishing parcels-only), asserts the new snapshot dir exists,
   pushes `mb-parcel-history`, syncs the app repo with origin, repins
   `HISTORICAL_CDN` in the app, pushes → Vercel redeploys.

Any failed step sends a push/email alert and stops. Register the schedule once:
```
powershell -ExecutionPolicy Bypass -File schedule_semiannual.ps1
```
**Dead-man's switch**: the wrapper only alerts when it *runs*, so the daily
**`mb-parcelsearch-history-staleness`** task (`history-staleness-check.ps1`, registered
via `schedule_history_check.ps1`) alerts when the newest built or app-pinned
snapshot goes > 215 days old (~1 month past cadence) — catching "the task
never fired at all" (schedule rot, machine reimaged, wrapper moved).

Archive-only by hand (no download/publish — captures whatever sits in
`mao-assembly/inputs/`): `Rscript r/archive_snapshot.R` (all three sources are
`active`; `--all` remains a synonym), or `semiannual-archive-wrapper.ps1` for
the alert-wrapped version.

### 3. Publish a historical snapshot manually — as-of-date view  (normally automated by #2)
The scheduled publish wrapper does all of this; use these steps only for a
manual/backfill publish. Turn a dated snapshot into per-muni shards keyed by
**snapshot date** (e.g. `2026-06-05/`):
```
Rscript r/build_historical_shards.R --year <yyyy> --require zoning,devplan
cd ..\mb-parcel-history
git add <snapshot_id> index.json && git commit -m "Add <snapshot_id>" && git push
```
(`--require` hard-fails if zoning/dev-plan is missing for a snapshot — drop it
only when deliberately processing an old archive that predates a layer.)

**Then update the pinned commit in the app** (REQUIRED): the app fetches
history from a pinned `mb-parcel-history` commit, not a branch ref — the pin
guarantees every client sees one coherent tree (back on jsDelivr, `@main`
served stale geometry even after purging; raw.githubusercontent serves branch
refs live but the coherence argument still holds). Copy the new commit SHA
into `HISTORICAL_CDN` in `web/src/arcgis.js`
(`…/mb-parcel-history/<new-sha>`), then commit + push the app (Vercel
redeploys). Any pushed commit serves immediately — no ingestion lag, no
purge. (The shard cache key auto-invalidates off the manifest's build
timestamp, so clients pick it up on next load. This repo rides the same
`/gh-data` edge proxy as mb-parcel-data — it is ~177 MB, over jsDelivr's
50 MB package limit; see §1b.)

### 4. Semiannual parcel lineage  (removed 2026-12-02)
The Historical view's popup lineage comes from the weekly change shards
(`changes/<muni>.json`, the version-based lineage of §4a, `lineageByRoll()` in
`web/src/lib/parcelHistory.js`), which cover every weekly snapshot and are
published automatically. The older semiannual `lineage/<muni>.json` in
mb-parcel-history stopped being read on 2026-10-05 and was deleted on
2026-12-02, with the build mode that wrote it; `r/build_lineage.R` now runs
with `--tables` only. The files are in that repo's git history if ever wanted.

### 4a. Parcel change history — versions + lineage tables  (cadence: **weekly, scheduled**)
For matching a sale to the parcel **as it was on the sale date**. Built from
every `RollEntry_*.gpkg` (weekly) and `MBRollGeoPackage*.gpkg` (archive) on disk,
keyed on **LINC** (`<muni3>R<roll9>`, as in mao-assembly). Output is local only,
in `history/` (gitignored); model and table layout are documented at the top of
`r/parcel_history_lib.R`.

Runs inside `mao-assembly-monthly-refresh` (Sundays 03:00, despite the name)
right after the RollEntry download, as a **late** step: a failure turns the task
red but never blocks the input refresh or parquet rebuild.
```
Rscript r/build_parcel_history.R            # new snapshots -> versions
Rscript r/build_lineage.R --tables          # lineage_edges / lineage_events
Rscript r/test_parcel_history.R             # offline tests
```
- **Quarantine (exit 2).** A snapshot that loses > 0.5% of LINCs (or shrinks
  > 1%) vs the last accepted one is recorded but not applied; 2026-05-06 is the
  example (rolls missing, back on 2026-07-01). It is accepted automatically if
  the next snapshot repeats the losses; otherwise re-run with
  `--accept <snapshot_id>` once you have confirmed the change is real.
- **Dates are windows.** A version's change happened in
  `(open_not_before, first_seen]`; it ended in `(last_seen, close_not_after]`.
  `match_sales()` returns every version possible on a sale date and marks the
  sale `ambiguous` when more than one is; nothing is ever assigned a midpoint.
- **Thresholds changed?** `--rebuild` re-derives versions from the stored deltas
  (no gpkg reads); `build_lineage.R --tables --rebuild` redoes lineage.
- **Weekly RollEntry gpkgs are pruned automatically** (since 2026-10-05) at the
  end of each `build_parcel_history.R` run: the newest 4 weekly files are kept
  (`--keep-files N` to change, `--no-prune` to skip); an older one is deleted
  only if it is accepted, its delta is in `history/deltas/` and its checksum
  matches the catalog. Archives, quarantined and unprocessed files are never
  deleted. The deltas are the record (`--rebuild` reads them, not the files);
  only `--rebuild-from` a date before the oldest kept file needs files back
  (Dropbox's deleted-files history, for a while).
- **Map realignments.** When MAO redraws an area's parcel map, hundreds of lots
  in one muni change outline in one snapshot at the same area.
  `tag_realignments()` marks a reshape `realigned` when its area moves < 1% and
  at least 25 such reshapes share its muni and snapshot (`PH_REALIGN_*`); a
  lone one stays `reshaped`. Realignments make no lineage edges, their
  outlines are not shipped when nothing but redraws follow, and a sale on one
  reads **Same parcel, map redrawn** (counts as unchanged in the Outline
  filter). Measured 2026-10-05: 19,507 of 25,111 reshapes, all in redraw munis
  (146, 163, 184, 192, 203, and the 2026-07-01 archive). Re-derived on every
  checkpoint; after changing a threshold run `--rebuild` then
  `build_lineage.R --tables --rebuild`.

**On the site.** `publish-history-changes.ps1` runs last in the same weekly
chain: `r/build_change_shards.R` writes `mb-parcel-history/changes/<muni>.json`
(+ `_index.json`), commits and pushes **only `changes/`**, re-pins
`HISTORICAL_CDN` (`history-pin-lib.ps1`) and pushes the app, so Vercel
redeploys. It **refuses unless both repos are on `main`**. The app uses it in
two places (`web/src/lib/parcelHistory.js`):
- every loaded sale gets an **Outline at sale** column + a *Parcel history*
  popup section, and a sale whose parcel was an earlier outline gets that
  outline drawn dashed pink;
- **Historical → Prior outlines** overlays every superseded outline in the
  result municipalities;
- the sales CSV carries `Outline at Sale`, `Outline Change Window (snapshot
  dates)` and `Outline Acres at Sale`, and Refine results has an
  **Outline** filter (Any / Same as today / Changed). Details: DOCUMENTATION.md §5.9.

Try freshly built shards before publishing:
```
$env:CHANGE_SHARDS_OUT = "$env:TEMP\changes_test"; Rscript r/build_change_shards.R
cd web; $env:LOCAL_CHANGES_DIR = "$env:TEMP\changes_test"; npx vite --port 5173
```
(`LOCAL_CHANGES_DIR` makes the dev server answer `changes/*` from that folder.)

### 4b. Retire a snapshot  (cadence: rare — when two captures sit too close)

Withdraws a snapshot from the app's "As of" picker. Nothing here implies the
data was wrong; the usual reason is two captures close enough that the second
adds nothing while splitting the lineage chain.

**Move the archived files OUT of `MAO_SNAPSHOTS_ROOT` — not into a subfolder.**
`build_historical_shards.R` and `build_lineage.R` both scan that root with
`recursive = TRUE`, so a `retired/` folder inside it is still found and the
snapshot is rebuilt on the next run. A sibling directory is what retires it.

**All three files travel together.** Zoning/dev-plan are paired to a parcel
file by an **on-or-before** date rule, so moving only the paired layers while
leaving the GeoPackage silently re-pairs that snapshot to an *older* year's
zoning — a wrong snapshot that looks entirely normal.

```
:: 1. move parcels + paired zoning + dev-plan, each WITH its .meta.json,
::    to a sibling of MAOSnapshots (or straight to deletion — see below)
move "D:\Dropbox\Appraisal\Web\MAOSnapshots\<yr>\MBRollGeoPackage<YYYYMMDD>.gpkg*" ...
:: 2. drop the published shards
rmdir /s /q ..\mb-parcel-history\<snapshot_id>
:: 3. rewrite the discovery index from what is on disk
Rscript r/build_historical_shards.R --index-only
:: 4. publish, then repin the app
cd ..\mb-parcel-history && git add -A && git commit && git push
```
Then repoint `HISTORICAL_CDN` in `web/src/arcgis.js` to the new commit SHA
(§3) **and bump the index cache key** beside it (`mb_historical_index_v<n>`).
The bump is load-bearing on a removal specifically: the 1-day index TTL is
sized for snapshots being *added*, where lag costs nothing, but a cached index
keeps offering a date whose shards now 404 — the picker lists an option that
fails when chosen and reads as a broken feature.

The change history is unaffected by retiring a snapshot
here: it reads the archive root too, and a gone file is treated as pruned.

#### Deleting a retired archive — provenance of record

Retiring is reversible; **deleting is not.** The province's FeatureServer
serves current data only, so a dated capture cannot be re-pulled after the
fact. The archived downloads are the **source-of-record**: display shards are
simplified (~2-3 m) for visualization, measurements resolve back to the
archived file named in an export's provenance, and exports stamp
`as-of <snapshot>` into their preamble.

So before deleting, **transcribe the `.meta.json` sidecars here** — they are
deleted with the files, and this becomes the only record of what a cited
snapshot actually was.

##### `2026-06-05` — retired and deleted 2026-08-13

Sat only **26 days** before `2026-07-01`. Two captures that close add nothing
comparatively, and having both split the meaningful 2025-02-12 → 2026-07-01
lineage into two hops — the 26-day hop carrying almost no real events, while
the 16-month comparison never existed as a direct pair. Jan 1 / Jul 1 is the
intended cadence. **Nothing was wrong with the data.**

All three: Province of Manitoba (Manitoba geoPortal — public open data),
licence *Open Government Licence – Manitoba* (verify current terms).
`retrieved_at` was flagged `inferred` on all three (dated by file mtime).

| Archived file | Layer | Source date | Retrieved | CRS | Bytes | SHA-256 |
|---|---|---|---|---|---|---|
| `MBRollGeoPackage20260605.gpkg` | parcels | 2026-06-05 | 2026-06-05T15:19:37-0500 | EPSG:26914 | 235,020,288 | `44fd3250864553fa7a0dcc224f87b1736f6e0b431a8646efccf9bcfa6da87526` |
| `Manitoba_Zoning_By_Laws20260603.geojson` | zoning | 2026-06-03 | 2026-06-03T12:06:39-0500 | EPSG:4326 | 63,435,541 | `33386333dbedbf95d840be76d6a0a890c2fb7e1a4c82cf14d02ccd37d076f036` |
| `Manitoba_Development_Plan_Designations20260603.geojson` | devplan | 2026-06-03 | 2026-06-03T12:06:52-0500 | EPSG:4326 | 29,834,364 | `59e78ab012568cd6c87da59a4a2e18f9dfa5051dead5806fec3a305bf82ceaa9` |

Source datasets:
[Roll Entry](https://geoportal.gov.mb.ca/datasets/manitoba::roll-entry/explore) ·
[Manitoba Zoning By-Laws](https://geoportal.gov.mb.ca/datasets/manitoba-zoning-by-laws/) ·
[Development Plan Designations](https://geoportal.gov.mb.ca/datasets/manitoba::manitoba-development-plan-designations/about)

Verified after the retirement: 467 shard files removed; `index.json` lists
`2026-07-01` + `2025-02-12`; lineage rebuilt as one 2025-02-12 → 2026-07-01
pair (142 munis, 1,403 events, **zero** remaining references); pin moved to
`mb-parcel-history@7e73681`; cache key `mb_historical_index_v2` → `v3`. Links
improved rather than merely surviving — Brandon 562264 → 562314 now resolves
directly at confidence 1.00, where routing through 2026-06-05 had it at 0.99.

### 5. Land-cover shards  (cadence: when mao-assembly reruns)
`build_landcover.R` runs as a non-fatal step inside `monthly-refresh.bat`;
it re-shards from whatever complete mao-assembly Parquet is current.

### 6. Land-cover Detailed tiles  (cadence: rare — only a new raster)
Only when a new provincial `LCR_RCT_*.tif` lands (years apart):
```
Rscript r/build_landcover_tiles.R     # needs GDAL on PATH; ~15-45 min; packs the archive at the end
Rscript r/pack_landcover_pmtiles.R --publish-only   # after a look: staged, size-verified upload to R2
```
Then commit `web/public/landcover-pmtiles-meta.json` (the build record). The
object name is stable (`mb-landcover.pmtiles`), so the app needs no change.

Until 2026-09-29 the pyramid was ~27k WebP files committed to
`mb-parcel-data` and fetched one request per tile through `/gh-data`. The tile
URLs carried that repo's pinned commit, so every monthly repin made every tile
a cold edge-cache miss and re-fetched it from GitHub, although the raster had
not changed. The packer copies the tiles byte-for-byte (40/40 sampled tiles
identical); the archive is 88 MB, 26,936 tiles, z6–z12.

### 6a. Traffic-count history  (cadence: annual, when MHTIS publishes)
Feeds the **Traffic Counts** overlay: every MHTIS counting station with its
full published AADT series. Rebuild from `web/`:
```
npm run traffic:history
```
Downloads each *Traffic on Manitoba Highways* edition from
gov.mb.ca (editions are discovered off the index page, so a new year needs no
code change), parses Sections III and IV, and writes
`web/public/data/traffic-history.json` (~322 KB). Commit the regenerated file
and rerun `npm run manifest`. The ~500 MB of source PDFs cache under
`build-cache/` and are gitignored; `--offline` reparses what is already there.

The script self-checks and **stops rather than publishing** if either gate
trips: 13 spot values read by eye off the PDFs must still match, and editions
must not disagree with each other on more than 2% of the station-years they
share (genuine MHTIS restatements run ~0.29%; anything near 2% means a column
misread). Expect two editions to contribute nothing and do not chase it: the
2013 PDF parses partially and the 2017 PDF has broken font encodings. Each
report restates a rolling window of prior years, so only the OLDEST and
NEWEST editions carry unique data — every edition in between contributes 0-4
station-years.

#### Automated: the monthly new-report check
You should not have to remember the above. `traffic-refresh-check.ps1` runs
monthly (16th, 05:30) as **mb-parcelsearch-traffic-refresh**, registered by:
```
powershell -ExecutionPolicy Bypass -File schedule_traffic_check.ps1
```
It compares MHTIS's published report list against `metadata.editions_seen` in
`traffic-history.json`. On a new edition it rebuilds, regenerates the
manifest, commits both files and pushes -- Vercel deploys. On nothing new it
exits quietly (two HTTP requests).

It compares against `editions_seen`, NOT `editions`: two reports parse badly
and contribute no rows (2017's PDF has two broken font encodings, 2013 parses
partially), so comparing against `editions` would see them missing every
month and rebuild forever.

It also checks something a rebuild cannot fix: whether the ArcGIS Traffic
Flow service has grown a new `AADT_<year>` column that `AADT_FIELDS` in
`web/src/arcgis.js` does not know about. That needs a code change, so it only
alerts. This is the exact failure that started the traffic work -- the app sat
on `AADT_2023` for months while `AADT_2024` existed, showing a stale count on
36% of the network with no error anywhere.

Three ways it deliberately refuses to publish: the R build's own gates trip
(bad parse -> previous data stays live), the repo is not on `main` (would
push someone's work in progress), or the MHTIS index is unreachable (an
unreadable index is not "nothing new"). Each alerts. Success alerts too --
an unattended job that succeeds silently is indistinguishable from one that
never fired.

Dry-run it any time without waiting for the 16th:
```
powershell -ExecutionPolicy Bypass -File traffic-refresh-check.ps1 -DryRun
```

### 6b. Place names for the map search box  (cadence: ~annual, or never)
Feeds the "Find a town…" box in the map's top-left corner — type `Souris`,
get the town pinned and told it sits in SOURIS-GLENWOOD. Rebuild from `web/`:
```
npm run places
```
Downloads NRCan's Manitoba CGNDB bulk CSV (~24K names), keeps the ~2,000
populated places (city / town / village / hamlet / unincorporated / reserve),
resolves each one's containing municipality by point-in-polygon against
`web/public/mb-municipalities.geojson`, and writes `web/public/mb-places.json`
(~138 KB). Commit the regenerated file.

The municipality is resolved **at build time**, which is the point: the client
never does geometry, so the RM appears the instant a result renders. Places
whose CGNDB reference point falls just outside their own boundary — the narrow
Lake Winnipeg village strips, Dunnottar being the worked case — are matched to
the nearest municipality within 2 km and flagged `near`, which the UI shows as
"near DUNNOTTAR (VILLAGE)". Genuinely unorganized places (most of the north,
most reserves) resolve to null and read as "Unorganized territory".

Worth rerunning only if the boundary file is replaced or NRCan revises the
gazetteer; place names and municipal boundaries both change on a scale of
years. `test/placeSearch.test.js` asserts the file's schema, that every
coordinate lands inside Manitoba, and that a handful of known places still
resolve to the right RM — so a bad regeneration fails the suite rather than
silently flying the map into Ontario.

### 6c. Flood zones — overlay + column  (cadence: when MBFloodMapping refreshes, ~annual)

Two artefacts, two different geometries, and the difference is the point.

| Artefact | Built by | Geometry | Where it lives |
|---|---|---|---|
| Map overlay (5 toggles under **Flood**) | `npm run flood:overlay` | MBFloodMapping's **web-simplified** layers (3–30% of vertices) | `web/public/data/flood/*.geojson`, ~490 KB, committed here |
| **Flood** grid column + CSV | `npm run flood:shards` (`r/build_flood.R`) | MBFloodMapping's **full-resolution** cache | `mb-parcel-data/flood/`, served via the CDN pin |

The overlay draws a simplification and the column decides membership from the
full geometry, so a boundary parcel can look outside the DFA on screen and
read `RRV DFA 12%` in its cell. That is deliberate. If they ever have to
agree, raise the overlay's fidelity — never lower the column's.

Both read the sister project at `D:\Dropbox\ClaudeCode\MBOpenData\MBFloodMapping`
(override with `MBFLOODMAPPING_ROOT`). Refresh the source there first:

```
Rscript R/refresh_flood_data.R      # in MBFloodMapping — pulls the layers
Rscript R/simplify_for_web.R        # in MBFloodMapping — rebuilds web/data/
```

Then, from this repo:

```
cd web && npm run flood:overlay     # seconds; commit web/public/data/flood/
npm run flood:shards                # 10-25 min; then publish per §1b
```

`build_flood.R` needs the current `RollEntry_<date>.gpkg`, joins all nine
zones at full resolution, and ships only parcels intersecting at least one —
most of the province is outside every layer. Publishing the shards is the
normal CDN dance in §1b (commit `mb-parcel-data`, bump the pin with
`update-cdn-pin.ps1`). Until that runs, the column stays blank rather than
saying "None", which is the correct rendering of not knowing.

`web/test/flood.test.js` asserts that `src/lib/flood.js` and the built overlay
geometry still agree — a zone renamed in one and not the other fails the suite
instead of quietly rendering every feature in the fallback grey.

**The source vintage is not the boundary vintage.** `RRVDFA`, `LRDFA` and
`SMA` come from the Manitoba Land Initiative, which stopped publishing updates
on **2022-02-09**. MBFloodMapping's refresh still succeeds against it — it
re-fetches 2022 bytes and stamps them with today's date. DataMB carries a
newer Designated Flood Areas layer (last edited 2025-04-02) that has **not**
been repointed to; that is Jason's call, recorded in the header of
`MBFloodMapping/R/refresh_flood_data.R`, and the repoint is a schema change
rather than a URL swap (DataMB merges both DFAs into one 2-feature layer keyed
on `Designated_Flood_Area_Zone`). The Data Status dialog's "Flood zone shards"
row says so on the face of it.

### 6d. Land facts — crop history, relief, wetland, water  (cadence: crop fields **monthly, scheduled** — 14th 22:00, published the 15th 04:30; a new inventory year enters the month AAFC publishes it; relief/wetland/water **monthly for new or reshaped parcels** since 2026-12-17, in full by hand, rarely)

**Scheduled since 2026-09-15.** `schedule_landfacts.ps1` registers
`mb-parcelsearch-landfacts-refresh` (monthly, 14th 22:00, S4U — register it
**elevated**, same rule as every other task here). The wrapper,
`landfacts-refresh-wrapper.ps1`, runs `../rural-report/fetch_aci.sh` (idempotent
— a no-op eleven months a year, picks up the new inventory the month AAFC
publishes it; the loop is open-ended on the year) and then
`r/build_landfacts.R --crop-only` (~2 h), so the 15th 04:30 publish pins the
rebuilt shards. Logs in `logs\landfacts-refresh-*.log`; overdue coverage from
`mb-parcelsearch-task-health`, which discovers the registrar. The crop fields
rebuild for every parcel on this schedule. Relief, wetland and water are
carried from the existing shard for a parcel whose coordinates have not
changed since those figures were read, and read again for the rest (next
paragraph but one). Reading all three again for every parcel is still a hand
run without `--crop-only` (their sources move on a scale of years).

**Soil facts ride the same task since 2026-12-17.** After the land-facts build
the wrapper runs `r/build_soilfacts.R` (~30 min), which rebuilds every
soil-facts shard from the same Parquet. It was on no schedule before, and the
published set had sat three months behind the parcels. It runs whether or not
the land-facts build succeeded, and its own failure fails the task. A parcel
the builder leaves out of a shard (an overlap it could not compute; see
DOCUMENTATION.md, soil in the results table) is logged as a finding, not a
failure. `-SkipSoil` leaves the step out, `-SoilOnly` runs it alone, and a
`-Muni` trial skips it.

**New and reshaped parcels get relief, wetland and water read again since
2026-12-17.** Until then `--crop-only` carried those three by roll number
alone, so a roll whose parcel had been reshaped, split or consolidated kept
the figures of its old shape, and a new roll stayed blank, until a full build
by hand. About 300 farm-size parcels change coordinates in a month (136 of
175,020 between the 2026-11-29 and 2026-12-13 roll snapshots). How wrong the
carried figures were, measured once: in Macdonald, 2026-11-08 to 2026-12-13,
14 of the 66 reshaped parcels differed from a fresh read, the largest by 0.1 m
of relief, 0.01 of slope, 0.08 points of wetland and 0.03 points of
intermittent water. Small, because those 66 were boundary adjustments; a split
or a new parcel (wrong by the whole difference between two pieces of land, or
blank) was not in that sample. The builder now
keeps a shape record beside each shard, `landfacts/_shapes/<MUNI>.json`: per
roll, a short id of the coordinates its figures were read for
(`r/landfacts_shapes.R` has the rule and the reasons). On a `--crop-only` run
a parcel is carried only if its id is unchanged; a new, reshaped or
unrecorded parcel is read again, in small windows, a few minutes for the
province. What to know when something looks off:

- The run ends with `Relief, wetland and water: carried N | read again N
  (new, reshaped, no shape record) | left blank N`, and the wrapper repeats
  it as a `relief/wetland/water:` log line.
- **Left blank** means a read failed (a raster host was unreachable). Those
  parcels show no figure rather than an old one, get no id on record, and
  are read again on the next run. The wrapper reports the count as a
  finding, not a failure.
- **No shape record** for a whole municipality (file deleted, or the id rule
  changed version) means every parcel in it is read again: slow, never wrong.
  For the province that is a full build: about 3 h on one process, going by
  the per-municipality timings (a full read runs about 1.7 times a
  `--crop-only` one), not by an end-to-end run.
- A shard and its record belong together. Installing a trial build by hand
  means copying the `_shapes` folder with the shards.
- The records were first written on 2026-12-17 by a one-time script, from
  the 2026-12-16 export, the one the full rebuild of 2026-12-16 read (all 147
  shards carry that evening's timestamp). That script is not in the repo on
  purpose: a record may only be written for figures that were read for the
  shape it names, and only the builder knows that. Checked the same day:
  - a `--crop-only` run of all 147 municipalities against the seeded set
    carried 173,718 parcels, read none again, and wrote 147 shards and 147
    records byte-identical to the published ones;
  - a full fresh read of Morris RM, Morris Town and Ritchot (3,132 parcels)
    was byte-identical to the published shards;
  - 142 parcels in three municipalities forced through the new read path
    came back byte-identical to the published shards;
  - a refresh of Macdonald from the 2026-11-08 export to the 2026-12-13 one
    (66 reshaped parcels) was byte-identical to a full build from 2026-12-13;
  - an unreachable wetland raster left 3 parcels blank and unrecorded, and
    the next run read them and matched the published shard.
- `Rscript r/test_landfacts_shapes.R` checks the id, the record and the
  plan on synthetic shapes.

The same change fixed the wrapper's own summary. It had piped the build
through `Tee-Object` (UTF-16) into an ANSI log and then read the log back,
matched nothing, and written `built: 0 municipalities; 0 with an incomplete
land mix; 0 window-stack failures` on all three scheduled runs (2026-10-14,
11-14, 12-14), so an incomplete land mix would have gone unreported. None
did: read back on 2026-12-17, the three logs show 155, 148 and 147 shards,
every one with its full land mix. Both builds now go through one runner that
logs line by line and keeps the lines in memory for the summary.

One artefact, four federal rasters, one number per parcel per layer — the
open-data land record for every farmland parcel, pre-baked so the grid and
popup never touch a raster.

| Artefact | Built by | Sources | Where it lives |
|---|---|---|---|
| **Land Facts** grid column + popup box + 12 CSV columns + the **Crop History** map overlay (Years Cropped / Land Use views) | `npm run landfacts:shards` (`r/build_landfacts.R`) | AAFC Annual Crop Inventory 2009–2025 (30 m; 56 m in 2009–10), NRCan MRDEM-30, Canadian Wetland Inventory v3A (10 m), JRC Global Surface Water 1984–2021 | `mb-parcel-data/landfacts/`, served via the CDN pin |

**Which parcels.** `CalcAcres >= 20` with a MASC rating, read from the newest
complete `mao-assembly` Parquet (173,697 parcels, 147 municipalities on the
2026-08-20 run). The rating is what says "agricultural land"; the acreage
trims hobby blocks. Both are recorded in the index's `_meta` and asserted by
`web/test/landfacts.test.js` against `LANDFACTS_MIN_ACRES` in
`web/src/lib/landfacts.js` — change one and the suite fails until the other
matches.

**Prerequisites.** The crop-inventory GeoTIFFs must be cached in the sister
project first — a remote read of those zips costs up to 161 s per year and is
not viable in bulk:

```
bash ../rural-report/fetch_aci.sh      # ~660 MB, once per year when AAFC publishes
```

MRDEM, the wetland inventory and surface water are plain cloud-optimised
GeoTIFFs and are read remotely. `exactextractr` must be installed in R; the
script falls back to `terra` but that is roughly 100x slower.

Then, from this repo:

```
cd web && npm run landfacts:shards     # ~2 h for the province; resumable
npm run landfacts:shards -- --muni 610 # one municipality, by MAO code or name
```

A municipality whose shard already exists is skipped, so an interrupted run
picks up where it stopped; `--force` rebuilds. Publishing is the normal CDN
dance in §1b. Until that runs the column stays blank rather than saying
"None", which is the correct rendering of not knowing.

Two more flags, added 2026-09-15:

```
npm run landfacts:shards -- --crop-only            # crop fields for every parcel; relief/wetland/water carried, and read again only for new or reshaped parcels (~4 s per 60 parcels)
npm run landfacts:shards -- --muni 610 --limit 40 --out <dir>   # a trial run, written OUTSIDE mb-parcel-data
```

`--crop-only` is the one to reach for when a new inventory year lands or the
land-mix rule changes: the crop inventory is local and fast, while the other
three layers read remote COGs and are the ~2 h. It rebuilds every requested
municipality without `--force`. `--out` exists because the 04:30
auto-publish (`auto-publish-indexes.ps1` → `update-cdn-pin.ps1`) commits and
pins **everything** in `mb-parcel-data` — a `--limit` shard written there
would go live as a 40-parcel municipality. Shards are written temp-then-rename
with a byte check, since in-place overwrites under Dropbox can report success
and change nothing.

**What a record means.** Per year, the dominant crop-inventory class and the
share of the parcel under annual crop; `null` is a year the inventory did not
observe (raster background or cloud over more than half the parcel) and is
never written as 0 — zero would read as "nothing grew". Forest codes 200–230
sit numerically above the crop range 130–199 and are not crop. Wetland and
water shares are of the whole parcel, not of the cells that carried a value.
Both of those were bugs caught before the family shipped, by
`rural-report/tests/crosscheck_shards.py`, which compares the shards against
rural-report's slower per-parcel path for a fixed set of rolls — run it after
touching the extraction.

**The land mix (2026-09-15).** Alongside the per-year series each record now
carries `mix` — `{ cult, past, bush, wet, other }` fractions of the parcel —
read PER PIXEL over the window 2021–2025, and it is the **headline** for the
Land Cover / Cult % columns, popup and Dominant overlay wherever a parcel has
one (the 2020 register in `landcover/` is the fallback and the standing
cross-check; §3.4 of DOCUMENTATION.md). The rule, per Jason: a pixel is
cultivated when annual crop in **at least 2 of the 5 years, or in 2025
regardless** — the override is what catches bush cleared or new ground broken
since the window opened. Every other pixel takes the non-crop group it showed
most often (pasture 110/122; bush 50/60/200–230, shrubland folded in; wet
20/80/85; other). Why per pixel and not `max(cp)`: cultivated acres are land
USE, and a parcel-level maximum still understates a multi-field parcel whose
halves rotate in different years. Why not a single year: `cp` is land COVER
for one year and runs ~10 pp low — the register's cropland tracks the
five-year MAXIMUM of annual crop to a median 0.0 pp across 173,671 parcels.

The window and both rule constants live in three places that must agree —
`WINDOW` / `CULT_MIN_YEARS` / `CULT_RECENT_OVERRIDE` in the builder,
`LANDFACTS_WINDOW` / `CULT_MIN_YEARS` / `CULT_RECENT_OVERRIDE` in
`web/src/lib/landfacts.js`, and the index's `_meta.window` / `_meta.cult_rule`
— and `web/test/landfacts.test.js` fails when the lib and the built index
drift. Changing the threshold needs **no rebuild** for the cultivated figure:
`cc[k]` (share cropped in exactly k window years) and `cn[k]` (the part of
each also cropped in 2025) ship with the record, and `cultivatedShare()` in
the lib reads any rule off them. Only the non-crop split is baked, so a rule
change shows in Cult % immediately and in Pasture/Bush after the next
`--crop-only` run. Every ACI year since 2011 sits on one 30 m grid (same
origin and pixel size; they differ only in northern extent), so the window
stacks by crop/extend with no resampling — if AAFC ever shifts the grid,
`window_mix()`'s `align()` falls back to nearest-neighbour resampling and the
build gets slower, not wrong.

**On the map.** The Crop History button (Agricultural layers) cycles
Off → **Years Cropped** → **Land Use** → Off over the muni-wide parcel
fabric. Both views are derived in the browser from the same `cp` / `dom`
series, so nothing here needs a rebuild:

- *Years Cropped* — gold ramp on the share of observed years with crop
  ≥ 50% (`CROP_RAMP` and `CROP_YEAR_MIN_PCT` in `web/src/lib/landfacts.js`;
  legend labels live on the ramp entries, bin edges follow them literally).
- *Land Use* — cover group of the last observed year (`COVER_GROUPS` /
  `coverGroup` in the same file; the annual-crop range is 130–199).

Changing a colour, label, bin or group is a lib edit plus
`web/test/landfacts.test.js`; the legend, grid dot and popups read from the
lib. A new inventory year is the one change that touches both sides:
extend `LANDFACTS_YEARS` and the builder's year range together, rebuild
and republish, and the views follow. The overlay switches Assessment
Parcels on and scopes the tile fabric itself — see DOCUMENTATION.md
§3.7.1 before touching that path; the failure mode (colours but no click)
is silent.

**Not a cropping record.** The crop inventory is a satellite classifier; AAFC
targets 85% overall accuracy nationally and publishes none per parcel. The
grid cell says so in its tooltip, the popup shows the whole series, and the
overlay legend carries the same footnote, so the pattern, not one year, is
what gets read.

### 6e. Multi-family new construction — DU snapshot + shard rebuild  (cadence: DU snapshot **monthly, scheduled**; shards after a scrape delta)

Where apartment-scale buildings landed on the assessment roll, dated from 20
years of assessed **building value** rather than from building permits —
outside Winnipeg there is no province-wide permit feed to read.

The method behind all three multi-family layers — the biennium trick, the
revaluation factor, the event shapes and confidences, the plan-number condo
grouping, and what of it should and should not be carried into the Winnipeg
project — is written up in
[`docs/NEW-MF-AND-CONDO-METHOD.md`](docs/NEW-MF-AND-CONDO-METHOD.md).

| Artefact | Built by | Sources | Where it lives |
|---|---|---|---|
| **New MF** grid column + popup box + 6 CSV columns + the **New Multi-Family** map overlay (Year / Units views) | `npm run mf:shards` (`r/build_mf_newbuild.R` — also emits the `mf-inventory` family, see §6f) | mao-scrape `tax_history.parquet` (2008–2027, every roll), `parcels.parquet`, `sales_archive.csv` | `mb-parcel-data/mf-newbuild/`, served via the CDN pin |
| **DU snapshot** — one baseline plus monthly deltas | `mb-parcelsearch-du-snapshot` → `du-snapshot-wrapper.ps1` → `r/snapshot_dwelling_units.R` | `parcels.parquet` | `mb-parcel-history/du-snapshots/` |

**Why value, and not the unit count you would expect.** MAO publishes
`dwelling_units` as a CURRENT scalar — there is no DU column in the tax
history and no archived DU anywhere — so a unit-count delta cannot be
reconstructed for any period before the baseline of **2026-09-07**. Assessed
building value, by contrast, has twenty years of it on every roll. Manitoba
freezes values between biennial reassessments, so a within-biennium jump is
almost pure physical change. Measured over Residential 2 rolls, 2008–2027:

| year-over-year pair | building value changed |
|---|---|
| across a reassessment boundary | 99.8% |
| within a biennium | 7.9% |

Across a boundary the jump is normalised against the median revaluation factor
for that municipality **and dominant class** — the classes do not move together
(2025: Residential 1 revalued 1.142 province-wide, Residential 2 1.036) — and
the event is emitted at lower confidence.

**Which rolls.** `dwelling_units >= 3`, excluding any roll carrying a farm
class in its latest year. That exclusion is load-bearing, not cosmetic: 1,222
of the 1,841 rolls with 5+ units are Hutterite colonies, routinely 20–35 units
and $20–38M of buildings, and they outrank every real apartment block in the
province if left in. Both thresholds are in the index's `_meta` and asserted by
`web/test/mfNewbuild.test.js` against `MFNB_MIN_DU` / `MFNB_FROM_YEAR` in
`web/src/lib/mfNewbuild.js` — change one and the suite fails until the other
matches.

**Detection is roll-level, across all classes — never within Residential 2.**
A new block arrives as a *new roll*, or reclassifies into R2 in the same year
the building appears. Requiring R2 in both years finds **2** events
province-wide instead of 686. Every event on a roll is kept, not just the
largest: Selkirk's 1027 Manitoba Ave is a 2017 build (`$163,900` commercial →
`$16.9M` R2) **and** a 2024 phase two (`$17.0M` → `$37.4M`), and collapsing it
to one year would discard a real building.

**Event years are ASSESSMENT years** and trail physical completion, typically
by about a year; a partly built structure can be assessed at part value first.
The column tooltip, the popup and the legend all say "on the roll", never
"built", for that reason.

**Rebuilding the shards** (after a scrape delta, or a threshold change):

```
cd web && npm run mf:shards              # ~2 min; 101 shards, 607 rolls, 686 events, 170 KB
Rscript ../r/build_mf_newbuild.R --report-only   # print the summaries, write nothing
```

then publish and repin exactly as §1b — `update-cdn-pin.ps1`, review
`git diff web/src/arcgis.js`, commit and push the app.

**The DU snapshot: what it is for, and what a missed run actually costs.**
It closes the DU gap *going forward*, so that a roll which gains units without
gaining much value — a conversion, a basement suite, a rooming house — becomes
detectable, which the value signal alone misses. A skipped month does **not**
lose the observation: the next run diffs against the *replayed* state, so the
change is still recorded, dated to the month it was finally seen, with any
intermediate states collapsed (a roll that went 4 → 12 → 6 between snapshots
records as 4 → 6). Resolution is what is lost. Only the pre-baseline era is
genuinely unreconstructible.

A delta's date is when the change was **observed**, not when it happened.
Municipalities re-scrape on a rolling cadence (6 months, annual in the North),
so a count that moved in March can first appear in an August delta. Read every
delta date as an upper bound, with that municipality's cadence as the window —
never as an event date. (The same distinction, from the other end, is why §9
separates "MAO posted through" from "exported".)

**Storage is baseline-plus-deltas, deliberately.** A full snapshot is 207,259
rows / 3.3 MB; written twice a year that is ~160 MB of near-identical copies in
git over a decade for no added information. State at any date = the baseline
plus every delta up to it, in filename-date order:

```
Rscript r/snapshot_dwelling_units.R --replay     # print the reconstructed state
powershell -ExecutionPolicy Bypass -File du-snapshot-wrapper.ps1 -DryRun
```

**It can refuse, and a refusal needs you.** The log is append-only and
*self-replaying*, so one bad delta is not a bad file — it is a permanently
wrong history that silently rewrites every later answer, correctable only by
editing the log by hand. The script therefore **exits 2 and writes nothing**
when more than 5% of known rolls lose their units in one cycle, which is the
signature of a truncated `parcels.parquet`, not of demolition. The wrapper
turns that into an unmissable `!!` banner. Check the source parquet first; only
pass `-Force` once you have confirmed the loss is real. Only *losses* are
gated — a mass gain cannot come from truncation, and capping gains would
suppress exactly the construction wave the layer exists to catch.

**The wrapper commits its own output** (since 2026-10-05): after a successful
run it commits and pushes `mb-parcel-history/du-snapshots/` only, and refuses
(exit 4) if that working copy is not on `main`. Before this nothing committed
it, and the 2026-09-14 delta sat untracked for three weeks. A failed commit
leaves the files in place; the next run's `git add du-snapshots` picks them up.

**Overdue coverage.** `mb-parcelsearch-task-health` reads this task's monthly
trigger out of its XML and flags it after 62 days (interval 31, tolerance 2x).
It needs no bespoke dead-man's switch of its own.

### 6f. Multi-family inventory + new condo developments  (cadence: with §6e, after a scrape delta)

The other two thirds of the multi-family trio. §6e answers "what was built
recently"; these answer "what is standing" and "which new projects are
ground-oriented". All three share ONE definition of multi-family — 3+ dwelling
units with Hutterite colonies excluded — and all three live in the sidebar's
collapsed **Multi-family** group, between Planning and Reference.

| Artefact | Built by | Sources | Where it lives |
|---|---|---|---|
| **Multi-Family** map overlay + `DU ≥` threshold (no grid column — the DU column already carries it) | `npm run mf:shards` (`r/build_mf_newbuild.R`, second output) | mao-scrape `parcels.parquet`, `tax_history.parquet` | `mb-parcel-data/mf-inventory/` — 152 shards, 2,795 rolls |
| **New Condo** grid column + popup + 6 CSV columns + the **New Condos** overlay (Type / Year views) | `npm run condo:shards` (`r/build_condo_dev.R`) | the same two parquets + `results/sales_search/by_muni/` | `mb-parcel-data/condo-dev/` — 22 shards, 56 developments, 1,269 units, 134 KB |

**Why row housing needs a layer of its own, and cannot be a filter on §6e.**
That layer gates on `dwelling_units >= 3`, which row housing never satisfies:
of the rolls MAO itself labels row housing, **3,975 of 4,311 (92%) carry ONE
dwelling unit**, because row housing is condo-titled — one roll per unit. Row
housing is not under-represented in the multi-family layer, it is *absent* from
it, which is why that layer is in practice already "the new apartments". A Row
Housing state on its button would have rendered an empty map.

**How a development is reassembled.** MAO writes a condo roll's legal
description as `<unit>-<plan>` (`1-63538`, `2-63538`, …) and its `legal_detail`
reverses that to `<plan>-<unit>`. The plan is the only handle that turns N
single-unit rolls back into one project. A development is kept when *every* one
of its rolls is new — the development's first year is the earliest tax year any
roll appears — it has 3+ rolls, and it carries building value now.

**How it is typed, and why 27 of 56 are blank.** Type comes from MAO's own
Primary Property descriptor (the authenticated sales search), applied to a
whole plan from whichever of its units have sold: a condo plan is one
architectural project, and **98.7% of plans are internally consistent** in that
labelling. Where no unit has ever sold with a descriptor the development is
emitted as `unknown`. Current split: **24 apartment, 4 row housing, 1 mixed, 27
not typed**. `kn` in the shard records how many rolls the type rests on — a
development typed from 40 of 40 is a different proposition from one typed off
4 of 122, and the popup says which.

**Do not be tempted to fill the blanks.** Both obvious heuristics were
measured against the 2,843 labelled condo rolls and both were rejected:

| heuristic | accuracy | row-housing precision |
|---|---|---|
| civic address (`49 WHEATGRASS BAY` vs `Unit 105 - 3400 MCDONALD`) — per roll | 76.0% | **36.5%** |
| the same, by whole-development majority vote | 72.9% | **61.7%** |
| dwelling units per acre (apartments median 23.5, row housing 16.7) | 91.9% | below the 95.7% you get by always answering "apartment" |

Nearly four in ten "row housing" labels would be wrong. A six-plex at 31 Main
St and a six-unit row house at 31 Main St are genuinely identical in the
address field. In an appraisal tool a confidently wrong label costs more than a
blank one, so `unknown` is a first-class answer and the address is not used.

**Why the inventory ships from §6e's script rather than its own.** It is the
same universe — the multi-family set before event detection — so `MIN_DU` and
the farm exclusion are defined once. Two scripts would be two places for them
to drift, and the whole point of the pair is that "existing" and "new"
describe one population at different times. `web/test/mfInventory.test.js`
asserts every roll in `mf-newbuild/` is present in `mf-inventory/`; if that
ever fails the two families have diverged and any comparison between the
overlays is meaningless.

**Why the inventory is a shard at all**, when `Dwelling_Units` already rides on
every parcel via `PARCEL_OUTFIELDS`: the shard is what carries the **colony
exclusion**. Filtering the fabric on unit count alone lights up 1,222 Hutterite
colony rolls at 20–35 units each — multi-family in the arithmetic sense and
useless as comparables. Membership of the shard is the definition; the `DU ≥`
box narrows it from there.

**The threshold.** It re-filters in place with no fetch — the shard holds every
qualifying roll and the bar only ever moves *up*. It clamps to **3**, the floor
the shards ship with, because 1- and 2-unit rolls were never published and the
control must not imply they are being hidden. The legend drops bands entirely
below the bar so it never promises a colour the map will not draw. Measured on
Selkirk: 68 parcels / 1,866 units at 3+, 27 parcels / 1,493 units at 20+.

**Rebuilding** (both, after a scrape delta):

```
cd web && npm run mf:shards       # ~2 min; also rewrites mf-inventory/
cd web && npm run condo:shards    # ~1 min
Rscript ../r/build_condo_dev.R --report-only   # summaries, writes nothing
```

then publish and repin exactly as §1b. Both families are pinned by the same
SHA as everything else in `mb-parcel-data`, so one repin covers all of them.

**Colours are shared on purpose.** The inventory paints on the *same* unit ramp
the New Multi-Family "Units" view uses — imported, not restated — because the
two layers are read against each other constantly and a 24-unit building must
not change colour between them. The condo palette is a deliberately different
hue set (green / purple / orange / grey), and `web/test/condoDev.test.js`
asserts it never collides with the New Multi-Family ramps, because both
overlays can be on at once.

### 7. MLI historical aerial basemap  (cadence: on-demand)
The complete MLI Ortho Refresh source is built locally and deliberately not
uploaded. Full provenance and year-coverage notes are in
`docs/MLI-IMAGERY-BASEMAP.md`. Rebuild from the repo root with:
```
.\r\build_mli_ortho.ps1
Rscript r\build_mli_imagery_years.R
```
The MLI archive is hosted in the Cloudflare R2 `mb-ortho` bucket. Its CORS
policy allows the Manitoba Vercel origin, and production's
`VITE_MLI_ORTHO_PMTILES_URL` points to the public archive. See
`docs/MLI-IMAGERY-BASEMAP.md` for the URL and verification details.
Add a new archive host to `vercel.json` `connect-src` if it is not already
allowed. Review the current MLI terms before publishing.

**Two copies, and why.** The R2 object is what production reads; the local
master at `D:\MBOrtho\mb-mli-ortho-2007-2013.pmtiles` exists so that losing the
R2 object costs one upload instead of an hours-long rebuild from 1,639 source
rasters. Neither is in Git (16.17 GB), so neither is covered by any repo backup
— if you clear `D:\MBOrtho`, restore it. Restore commands in either direction,
and the SHA-256 to verify against, are in
`docs/MLI-IMAGERY-BASEMAP.md` → "Copies and recovery".

### 7b. Streets basemap — Protomaps  (cadence: semi-annual, **scheduled**)
The Streets basemap is a Manitoba cut of the Protomaps daily OpenStreetMap
build, self-hosted as `basemap-manitoba.pmtiles` on the `mb-ortho` R2 bucket
(same bucket, CORS and `connect-src` as the MLI ortho and Assessment Parcels
archives, so nothing else needs configuring).

**Since 2026-12-12 this site shows the North America cut**
(`basemap-north-america.pmtiles`, refreshed by `rebuild-basemap.ps1 -Region
NorthAmerica`, Jan 3 / Jul 3), so US and neighbouring-province streets draw
in full. The Manitoba cut below is still rebuilt and must stay: the Winnipeg
app, the housing dashboards, Permits, Commercial-Availability,
RentalDashboard, the report templates and already-rendered reports read it.
`web/src/map.js` hard-codes the
public URL as the default; `VITE_BASEMAP_PMTILES_URL` overrides it for local
work. Style comes from the `@protomaps/basemaps` npm package (light flavor);
sprites are checked in under `web/public/basemap-sprites/`. The Winnipeg app
serves the **identical file from its own bucket** (`r2:wpg-ortho/`); one
script publishes to both.

**Rebuild is `rebuild-basemap.ps1`**, scheduled as `mb-parcelsearch-basemap-refresh`
(Jan 2 / Jul 2, 03:00 — a clear day behind the semiannual publish) with
`-IfStale -Publish`. 5–30 minutes end to end (the extract is ~4 min; the
Winnipeg bucket's server-side swap took 20 min on the first run where the
Manitoba one took 4 s — rclone handles the two remotes' providers differently). By hand:
```
powershell -ExecutionPolicy Bypass -File rebuild-basemap.ps1 -Publish            # newest daily build, both buckets
powershell -ExecutionPolicy Bypass -File rebuild-basemap.ps1                     # extract + verify only, leave on disk
powershell -ExecutionPolicy Bypass -File rebuild-basemap.ps1 -Build 20260831 -Publish
```
What it does, in the order that matters for running it unattended:
1. Finds the newest build by probing `build.protomaps.com/<YYYYMMDD>.pmtiles`
   back up to 14 days (there is no machine-readable index), and reads its
   metadata remotely — header only, not the 137 GB planet.
2. **Schema gate.** Refuses (alert, nothing uploaded) any build whose tileset
   major version is not the one the deployed `@protomaps/basemaps` targets
   (`$ExpectedTilesetMajor`, v4 today), or that lacks any of the nine source
   layers the style reads. Bump the constant only together with the npm
   package in **both** web trees.
3. Extracts bbox `-102.5,48.5,-88.5,60.5` to z15 into `%LOCALAPPDATA%\Temp\mb-basemap`
   (never Dropbox) over HTTP/1.1 (`GODEBUG=http2client=0`: over HTTP/2 a slow
   build host drops the stream mid-extract and pmtiles cannot resume; seen on
   both cuts 2026-12-11), retrying once, then `pmtiles verify`, an 800 MB–3 GB size band, and a
   header read-back of zoom/bounds. First build (2026-08-31 planet): 1.09 GB.
4. **Staged publish** per bucket: upload as `.staging`, size-verify,
   server-side rename over the live object, size-verify again, then a public
   ranged GET on the public host (maps.jksmaps.com). Production never has a moment with no file.
5. Publishes `basemap-manitoba.meta.json` next to the archive (build date,
   OSM data time, tileset version, bbox, size, sha256). That sidecar is what
   `-IfStale` and the watchdog read — i.e. what production actually serves.

The pmtiles CLI is pinned by version **and zip SHA-256** and self-installs to
`%LOCALAPPDATA%\Programs\pmtiles` when missing, so a wiped temp dir or a
fresh machine cannot turn the job into a silent no-op.

**Dead-man watchdog:** `basemap-staleness-check.ps1`, scheduled daily as
`mb-parcelsearch-basemap-staleness` (09:15). Reads both public sidecars and
nags (once a month) when the OSM data is > 400 days old, a sidecar is
unreadable after 4 tries a minute apart, or the two buckets serve different
builds. Each run appends to `logs\watch-basemap-staleness.log`. Both jobs share the
ntfy topic `mbps-basemap-jks`; `task-health-check.ps1` picks the two tasks
up automatically from their registrars.

**North America cut (since 2026-12-11).** `basemap-north-america.pmtiles` on
`mb-ortho` is a Canada + US cut (25 km past both borders and the coasts) that
the appraisal R templates read for every job; neither website uses it. Same
script, `-Region NorthAmerica`, scheduled as `mb-parcelsearch-basemap-na-refresh`
(Jan 3 / Jul 3, 01:00, `schedule_basemap_na.ps1`, 8 h limit):
```
powershell -ExecutionPolicy Bypass -File rebuild-basemap.ps1 -Region NorthAmerica            # extract + verify only (~1 h 40 min, ~35 GB)
powershell -ExecutionPolicy Bypass -File rebuild-basemap.ps1 -Region NorthAmerica -Publish   # ... and publish to mb-ortho
```
Differences from the Manitoba cut: it extracts with `--region=tools\na-region.geojson`
(rebuild with `Rscript tools\build-na-region.R`, from the `maps` package world
outline, buffered in a Lambert projection so the Aleutians do not wrap round
the globe); size band 28-45 GB; it refuses to start under ~45 GB free;
the header check is bounds-reach (west past -170, south below 20 N, north past
80 N) instead of a bbox match. It publishes `basemap-north-america.meta.json`,
which the watchdog reads as a third sidecar. The first sidecar (2026-12-11) was
backfilled from the hand-published archive's header, so its `sha256` is null.
Storage ~$0.36/month; no egress charge on the public custom domain.

### 8. Winnipeg MLS HPI — residential dashboard  (cadence: monthly, **scheduled**)
`ResChartsV2.5.qmd` (in `D:\Dropbox\Appraisal\RProjects\appraisal-templates\residential`)
reads CREA MLS HPI from `MLS_HPI_<Month>_<Year>` folders next to it; its loader
auto-picks the newest. Since 2026-08-12 the download is automated:
`hpi-download.ps1` (task `mb-parcelsearch-hpi-download`, daily 08:45) scrapes
the CREA HPI tool page for the newest MLS HPI zip (published ~the 10th;
the file name drifts month to month — `MLS_HPI_May_2026.zip`,
`MLS_HPI-July-2026_EN.zip` and `MLS_HPI_Aug_2026.zip` have all been seen, so
since 2026-09-04 the parser accepts hyphen/underscore, full/3-letter month and
an optional `_EN` suffix, and always names the local folder with the FULL
month), downloads it, and extracts ONLY the two monthly `.xlsx`
the dashboard reads (`Not Seasonally Adjusted (M)` + `Seasonally Adjusted (M)`;
the zip's quarterly/annual variants are unused and stay inside the provenance
zip kept in the folder) — no-op when the newest month is already present. `hpi-staleness-check.ps1` (daily 09:00) stays as the day-25 backstop
nag; both alert on `mbps-hpi-staleness-jks` + email.

**Naming gotcha (the July 2026 incident):** CREA's raw zip/folder name
(`MLS_HPI-July-2026_EN`, hyphens + `_EN`) matches NEITHER the dashboard's
`MLS_HPI_*` glob NOR the watchdog regex `^MLS_HPI_<Month>_<Year>$`. A manual
"Extract All" therefore produces an invisible drop — exactly what happened
2026-07-25, leaving the dashboard on June while July sat extracted under the
wrong name. The downloader normalizes the name; if you ever do it by hand,
rename to `MLS_HPI_<Month>_<Year>`.

**The September 2026 incident:** CREA renamed the zip again
(`MLS_HPI_Aug_2026.zip`: three-letter month, no `_EN`), the exact-format regex
in both scripts found no link at all, and the downloader raised its
"page parse failed" alert on 2026-09-04. Both regexes are now format-agnostic
(`MLS_HPI[-_]<Month>[-_]<Year>[_EN].zip`); if CREA drifts to something
outside that shape the same alert fires and this is the place to widen it.

Manual fallback: download via the "Accept and download data" button at
<https://www.crea.ca/housing-market-stats/mls-home-price-index/hpi-tool/>,
extract into a correctly named folder, re-render ResChartsV2.5.

### 9. MAO sales archive — the "MAO posted through" date lags, and that is MAO  (cadence: hourly, **scheduled** in mao-scrape)
The Sales Analysis panel's MAO Sales Database line reads
`… · MAO posted through <date> · exported <date>` (PR #49). The two dates
mean different things and are expected to sit ~2 weeks apart:

- **exported** is when `mao-scrape/scripts/export_sales_for_web.R` last
  rewrote `D:\Dropbox\Appraisal\Web\MAOSales\` — it runs after every refresh
  cycle, so this is normally today.
- **MAO posted through** is the newest `sale_date` in the whole archive.
  It is capped by MAO's own feed, not by us.

How the archive is kept current, so the lag makes sense: the full sweep
(186 municipalities, 2026-08-10 → 08-18) is re-run on the regional cadence
(6 months; North 12 — next Feb / Aug 2027). Between sweeps the hourly
`MAOSalesSearch` task runs `scripts/run_sales_refresh.R --cycle --munis 5`:
five municipalities per slot, the whole province every ~3-6 days, reading
MAO's **newest-first** results grid (3 pages × sale type) and diffing by sale
identity, plus one deep 18-month re-scrape per cycle. Anything MAO has posted
lands on page 1 of the next visit — there is no date window to get wrong.

**Measured 2026-09-05** (Jason asked why the newest sale was 2026-08-17 with
nothing newer): every municipality's `last_refresh` was within 6 days, the
staleness check had said OK every morning, and `logs/refresh_digest.csv`
showed 394 / 352 / 526 new sales landing on Sep 2 / 3 / 4 — **not one dated
after Aug 17.** The newest date the refresh had ever seen stepped
07-31 (seen 08-19) → 08-07 (08-20) → 08-10 (08-26) → 08-17 (08-27), then held
flat for 9+ days. A flat "posted through" date with new rows still arriving
is MAO's posting lag, not a scrape fault.

**THE MECHANISM (measured 2026-09-18, and this supersedes the guesses).**
Take every recent sale date and ask what day we FIRST saw it. The answer is
not a drip — it is a weekly release of a whole week at once:

| Sale week | Entire week first seen on | Lag |
|---|---|---|
| Aug 11-14 | **Sep 1** | 18-21 d |
| Aug 18-21 | **Sep 8** | 18-21 d |
| Aug 25-28 | **Sep 16** | 19-22 d |
| Aug 31 | **Sep 17** | 17 d |

**MAO publishes a full Mon-Fri week of sales in one release, roughly weekly,
about 19 days after that week ends** (measured range 16-22, median 19;
Mondays sometimes land a day early, giving the occasional 10 d outlier).
Release events: Aug 26, Sep 1, Sep 8, Sep 16 — **6 to 8 days apart.**

Everything else in this section falls out of that one fact:

- A **flat cut for a week is the normal gap between releases**, not a stall.
- The Wed-Fri arrival rhythm in the digest is **our rotation discovering a
  release over a few days**, not MAO dribbling it out.
- The lag **climbs steadily to ~21 days and then drops** when the next
  release lands — that sawtooth is the cadence, not a slowdown.
- It is **predictive**: after a release, the next is due in 6-8 days and
  will carry the following week. Sep 16 carried Aug 25-28, so the week of
  Sep 1-4 was due around Sep 22-23.

Two earlier models in this section were wrong and are gone: a "~2,000+ row
catch-up batch" that never came, and a flat denial that MAO batches at all,
written off a single 4-sale evening. The weekly-batch framing was right the
first time; only the lag number (originally "10-14 days") was wrong.

**Telling MAO lag from a broken scrape** (all paths under
`D:\Dropbox\ClaudeCode\MBOpenData\mao-scrape\`):

1. `logs/refresh_digest.csv` — `new_sales` per run. Hundreds a day on
   weekdays is normal; **zero for several days running is not.**
2. `results/sales_search/refresh_freshness.csv` — every municipality's
   `last_refresh` should be within the past week. Dates that stop advancing
   mean the rotation is wedged (see mao-scrape commit `112f501`, when one
   never-selling northern municipality starved the deep queue for 28 cycles
   and the digest reported it as routine).
3. `logs/sales_search_<stamp>.log` — the newest one. `held=N new=0` on every
   slice is fine; `blank form - re-establishing session` on every slice, or
   `window empty` for a municipality that plainly sells, is an expired
   session. `logs/sales-staleness-last.log` only checks that the task RAN.

**GOTCHA — no scrape log during weekday daytime is CORRECT, not a stall.**
Read this before acting on (1) or (3). `run_sales_search_wrapper.ps1` runs
`-Adaptive`: fast slots are **19:00-07:00 plus all Saturday and Sunday**
(`$NIGHT_FROM = 19`, `$NIGHT_UNTIL = 7`). A weekday 07:00-19:00 slot skips
*before credentials are ever decrypted* and exits 0 without creating a
`sales_search_<stamp>.log` at all. So between those hours the newest log is
legitimately many hours old, and a weekday shows ~7 night runs in the
digest rather than 24. The tell that the slot fired and chose to skip is
`checkpoints/last_skipped_slot.txt`, one line, overwritten every skip:

    2026-09-07T12:35:01.9271522-05:00  adaptive weekday-quiet skip (Monday 12:35)

Why this is easy to get wrong: Task Scheduler shows the task perfectly
healthy while it does nothing — `State Ready`, `LastTaskResult 0`,
`NumberOfMissedRuns 0` — because a skip IS a successful run. Nearly called
a stall on 2026-09-07 at 13:27 on exactly this evidence (last log 06:47,
six "missed" slots); the breadcrumb said Monday-quiet skip and everything
was fine. Same shape, different cause: the **busy guard** also skips a slot
outright when any other MAO scrape is running (sales OR the assessment
`$Nrun_delta.R` / `$Nrun_full.R`), recording `busy skip - MAO scrape already
running (pid …)` — that one protects the one-scraper-at-a-time invariant.

This is also why `MAOSalesStaleness` fires at **07:25** specifically, with
`-MaxHours 14`: it samples right after the overnight burst ends, so the
12-hour quiet window can never trip it, while a genuinely failed night
(last good run 24 h+ back) still does. If you want to judge liveness at any
other hour, read the breadcrumb — not the log directory.

If (1) is healthy and the date is still flat, MAO simply has not loaded the
next batch. Nothing here alerts on that: `MAOSalesStaleness` watches the
task, not MAO.

**Escalate on a MISSED RELEASE, not on raw lag.** Releases run 6-8 days
apart, so count from the last one rather than from today's lag:

| Days since last release | Read it as |
|---|---|
| 0-8 | Normal cadence. Do nothing. |
| 9-10 | Late but within reason. Still do nothing. |
| **> 10** | A release has been missed — log into MAO by hand and check a busy municipality (Brandon, Steinbach, Springfield) before touching the scrape. |

**Do NOT use the lag for this, which an earlier version of this section told
you to do.** It said to check by hand once a batch was "more than ~3 weeks
late", but the lag reaches 21 days at the end of EVERY ordinary gap — so
that rule fires weekly by construction and cries wolf every time. It did
exactly that on 2026-09-14: the lag hit 21 days, Jason checked Brandon by
hand, and MAO was simply mid-gap. The next release landed two days later,
on schedule. The lag is a sawtooth; the release interval is the signal.

**When that manual check comes back empty, you are done — that is the
answer, not the start of an investigation.** Walked for real on 2026-09-07,
21 days after the 2026-08-17 cut: Jason checked Brandon by hand and MAO had
nothing newer either. Two things follow. First, **the ~3-week figure is a
prompt to look, not a fault threshold** — a clean manual check means the
gap is real on MAO's side and the only correct action is to wait. Do not
force a deep re-scrape, re-register the tasks, or clear the ledger to
"unstick" it; there is nothing stuck, and a forced full sweep costs hours
and risks the one-scraper-at-a-time invariant for no gain. Second, if you
want to confirm it from the archive without logging in at all, compare
volume against history: the province carries **~159 sales per weekday**
(400-600/week, steady May-Aug 2026). Multiple weeks of zero is not the
market pausing, it is MAO not publishing. A genuine scrape fault shows up
in checks 1-3 above, never as a clean taper.

**The last posted days are PARTIAL — "posted through" is a soft edge.**
Sales reach MAO as titles register, not as sales happen, so the newest dates
are only fractionally filled and keep growing for weeks afterwards. The
boundary date is where the data *stops*, not where it is *complete* — on
2026-09-09 the cut read 08-24 while that day held 16 rows against the
100-plus it will eventually carry. How long filling takes, and what that
means for a comp window, is measured below.

For **reading the digest**, `new_sales` alone is a poor freshness signal:
the number can be large while the newest *sale date* has not moved at all
(Sep 2-4 delivered 1,261 rows and did not advance the cut by one day).
Judge freshness by the DATE, never by the row count.

**HOW ARRIVALS ACTUALLY BEHAVE (measured 2026-09-02 → 09-09).** This
replaces two earlier wrong models: first a predicted "~2,000+ row catch-up
batch" that never came, then an over-correction claiming there is no
backfill at all. Three consecutive observations, each contradicting some
part of the last:

| When | Rows in | Frontier | Backfill |
|---|---|---|---|
| Sep 2-4 | 1,261 | **none** (stuck 08-17) | all of it |
| Sep 8, 19:35 | 8 (= 4 sales) | +2 d (08-17 → 08-19) | **none** |
| Sep 9, overnight | ~324 | +5 d (08-19 → 08-24) | heavy (Aug 17 **36 → 105**) |

**The lesson is that volume, frontier movement and backfill are three
INDEPENDENT things.** Every arrival is some mix of new frontier days and
refill of older ones, in no fixed proportion, and you cannot predict any
one from the others: a 1,261-row arrival moved the cut zero days, and an
8-row arrival moved it two. Do not reason from the row count to freshness,
or from a quiet night to a fault. (This is exactly why the thresholds below
are two independent tests rather than one — Sep 2-4 would have slipped past
a date-only rule, and Sep 8 past a volume-only one.)

Note also that a sale is stored **twice** — under its typed group and again
under `UNCATEGORIZED` — so a headline row count is about double the sales.

**A sale date keeps filling for roughly six weeks.** Rows do not arrive
with the sale; they arrive as titles register, so a date is near-empty when
first posted and grows for a long time afterwards. Growth on 2026-09-09,
by how old each date was:

| Age of sale date | Still gaining | Read it as |
|---|---|---|
| under ~3 weeks | +16 to +39 rows/day | badly incomplete |
| ~4-5 weeks | +2 to +12 rows/day | usable, still moving |
| over ~6 weeks | 0 to +2 rows/day | effectively settled |

**For comp selection**, that is the number that matters: a window ending
inside the last three weeks is materially short of sales, and one ending
~6 weeks back is as complete as it will get. **Do not use a fixed
"sales per weekday" figure to judge completeness** — an earlier version of
this section used ~159/weekday and it was misleading twice over, since real
daily volume ranges 63-288 for reasons that have nothing to do with
posting, and days keep growing past whatever you sampled.

**So when IS a change worth acting on?** Two thresholds, measured
cumulatively against wherever the archive stood last time you looked
(`manifest.json`'s `newest_sale` and `sales`). Either one alone is enough:

| Signal | Threshold | Why that number |
|---|---|---|
| Frontier advance | **≥ 4 days** | Observed single moves run 0 to +5 days (0 across Sep 2-4, +2 on Sep 8, +5 on Sep 9). Four days separates real ground closed from another trickle. Four separate one-day creeps count too — that is still four days of progress. |
| Archive growth | **≥ 1,000 rows** | Big enough to mean a bulk load rather than an ordinary day. Sized against the case it exists for: Sep 2-4 landed **1,261 rows** and moved the cut zero days. **Recalibrated from 400 on 2026-09-10** — see below. |

The row test deliberately fires **independently of the date**, because a
large arrival that only backfills older days is exactly the pattern that
went unremarked for twelve days: Sep 2-4 delivered 1,261 rows without
moving the cut at all. Watching the date alone would have stayed silent
through it. It is not hypothetical — it recurred on 2026-09-10, when
412 rows arrived with the cut frozen at 08-24 for a second day.

**Why 400 became 1,000 (and what that teaches about re-tuning these).**
400 was set on 2026-09-08 as "a full busy day", when a trickle was 8 rows
and the archive had been flat for a fortnight. Daily arrivals then moved:
149 on Sep 8, 427 on Sep 9, 247 on Sep 10. At that rate 400 no longer
separated a notable arrival from an ordinary Tuesday — it fired on routine
backfill and would have fired most days, which turns a signal into a daily
nudge you learn to ignore. **These thresholds are calibrated against an
arrival rate that moves, so re-check them whenever the digest's daily
figures shift by more than about half.** The frontier test needed no
change: it has fired once in nine days, on the right occasion.

Below both thresholds, nothing is wrong and nothing needs doing — that is
the crawl. Sustained silence on BOTH for more than ~2 weeks is the case to
escalate, and the manual-check path above is how.

> **These are a decision rule, not an alarm.** Nothing in the repo watches
> them. A Claude session can hold a poll against `manifest.json` for as long
> as that session lives, and one did on 2026-09-08, but it dies with the
> session and is not infrastructure — do not come back expecting to be
> told. If a standing alert is ever wanted, this table is the spec for it,
> and `sales-staleness-check.ps1` is the pattern to copy.

## Local dev + tests on the Dropbox working copy: online-only placeholders

The working copy under Dropbox is not a git clone, and several files in it
are Dropbox *online-only* placeholders (reparse points that hydrate on
first read): `web/public/mb-municipalities.geojson`,
`web/public/basemap-sprites/light.png`, `web/.env.example`, and some of the
`mb-parcel-data` index files. A process that cannot trigger hydration gets
`EACCES` — the unit tests that read those files fail, and `vite` dies the
first time the browser requests one uncached. Marking `web/public` (and the
repo root) **Available offline** in Dropbox fixes both.

Until then, the workaround that works: run vite from a **git clone**
(real files), junction its `node_modules` to the Dropbox one, hard-link the
hydrated `web/public/parcels.pmtiles` (381 MB, not in git) into the clone,
copy `.env.local` across, and serve on **port 5173** — the R2 basemap
bucket's CORS allows that origin and not others. `npm` / `node` are not
on PATH for automated sessions on this machine; RStudio's bundled node
(`C:/Program Files/RStudio/resources/app/bin/node/node.exe`, v22) runs
vite and the tests. Vercel *preview* deployments are behind Vercel login,
so they cannot stand in for a local build.

## Continuous integration

GitHub Actions is enabled for the account (the earlier account-level
block was lifted 2026-06-21), so `ci.yml` now runs the web test suite +
build on every push/PR. Two complementary gates remain as
defence-in-depth:

- **Remote gate (automatic):** `vercel.json`'s build command runs
  `npm test` before `npm run build`, so a failing test fails the Vercel
  deploy — nothing broken reaches production.
- **Local gate (opt-in, once per clone):** enable the pre-push hook with
  `git config core.hooksPath .githooks`. It runs the suite before every
  push (`git push --no-verify` to bypass in an emergency).

## One-time setup & security settings

### Register the scheduled tasks
All schedules are idempotent — run each once (re-run after editing a
wrapper/.bat to repoint the task):
```
powershell -ExecutionPolicy Bypass -File schedule_monthly.ps1        # mb-parcelsearch-monthly-refresh        — 15th monthly 04:00 (live shards)
powershell -ExecutionPolicy Bypass -File schedule_semiannual.ps1     # mb-parcelsearch-semiannual-archive     — Jan 1 / Jul 1 04:30 (snapshot publish)
powershell -ExecutionPolicy Bypass -File schedule_history_check.ps1  # mb-parcelsearch-history-staleness — daily 09:10 (snapshot dead-man watchdog)
powershell -ExecutionPolicy Bypass -File schedule_vintage_check.ps1  # mb-parcelsearch-upstream-vintage — weekly Mon 09:30 (superseded-service watchdog)
powershell -ExecutionPolicy Bypass -File ..\MBFloodMapping\schedule_flood_check.ps1  # mbfloodmapping-staleness — daily 09:20 (flood-layer watchdog)
powershell -ExecutionPolicy Bypass -File schedule_hpi_download.ps1   # mb-parcelsearch-hpi-download  — daily 08:45 (CREA HPI auto-download)
powershell -ExecutionPolicy Bypass -File schedule_hpi_check.ps1      # mb-parcelsearch-hpi-staleness — daily 09:00 (HPI backstop watchdog)
powershell -ExecutionPolicy Bypass -File schedule_task_health_check.ps1     # mb-parcelsearch-task-health         — daily 09:40 (reads every task's LastTaskResult)
powershell -ExecutionPolicy Bypass -File schedule_post_refresh_report.ps1   # mb-parcelsearch-post-refresh-report — 15th monthly 08:00 (did the refresh actually publish?)
powershell -ExecutionPolicy Bypass -File schedule_basemap.ps1        # mb-parcelsearch-basemap-refresh   — Jan 2 / Jul 2 03:00 (Protomaps streets basemap re-cut + publish, both buckets)
powershell -ExecutionPolicy Bypass -File schedule_basemap_na.ps1     # mb-parcelsearch-basemap-na-refresh — Jan 3 / Jul 3 01:00 (North America cut for the appraisal templates, mb-ortho only)
powershell -ExecutionPolicy Bypass -File schedule_basemap_check.ps1  # mb-parcelsearch-basemap-staleness — daily 09:15 (basemap dead-man watchdog, reads the public sidecars)
powershell -ExecutionPolicy Bypass -File schedule_du_snapshot.ps1    # mb-parcelsearch-du-snapshot       — 14th monthly 03:40 (dwelling-unit snapshot; feeds the New Multi-Family layer, §6e)
powershell -ExecutionPolicy Bypass -File schedule_publish.ps1       # mb-parcelsearch-publish-indexes    — 15th monthly 04:30 + Wed 10:30 (legal/assessment index Release + app push)
```

#### Run these from an ELEVATED prompt (2026-08-12: tasks are now S4U)

**Re-run any registrar as administrator, or it silently downgrades its task.**
Every task on this machine used to be `LogonType=Interactive`, which means *does
not run unless Jason is logged on*. On **2026-08-12 at 01:31** a Windows Update
reboot left the machine sitting at a logon screen and **nothing ran for 9.3
hours** — including every watchdog, so no local component could even report the
outage. `MAOSalesSearch` alone missed 7 firings.

All **14** affected tasks were converted that day to **S4U** — "run whether the
user is logged on or not", with *no stored password* — and verified working
(five were run under the new principal and returned 0, exercising Dropbox file
reads, cross-repo dot-sourcing and outbound HTTPS).

> **The drift trap this closes.** The registrars build their tasks with
> `schtasks.exe`, which can *only* produce Interactive. So before this change,
> re-running any `schedule_*.ps1` for an unrelated reason — a changed path, a new
> flag — silently handed that task back to Interactive and re-opened the gap.
> Each registrar now sets the principal itself, immediately after its
> `Set-ScheduledTask -Settings` call.

**Setting a task principal is an administrative operation.** From an ordinary
prompt `Set-ScheduledTask -Principal` throws `Access is denied.` The registrars
catch that so the task still registers and stays usable, then **read the
principal back and print the actual `LogonType`** rather than asserting it. If
the result is not S4U they end with an unmissable `!!` banner, and they
distinguish the two cases: *never was S4U* versus **this run just downgraded a
working S4U task** — the second being the urgent one. Verify any time with:

```
Get-ScheduledTask | Where-Object TaskName -match 'mb-parcelsearch|mao-|mbflood' |
  Select-Object TaskName, @{n='LogonType';e={$_.Principal.LogonType}}
```

> **Exception — the two mao-scrape sales tasks stay Interactive on purpose.**
> `MAOSalesSearch` (`mao-scrape\schedule_sales_search.ps1`) and
> `MAOSalesStaleness` (`mao-scrape\schedule_staleness_check.ps1`) must **not** be
> converted. `scripts/sales_search.R` decrypts the MAO credential blob
> (`checkpoints\.mao_credentials.xml`) with **DPAPI**, and the staleness check
> *tests* that the blob still decrypts. DPAPI unwraps with the user's master key,
> which only an interactive logon unlocks; an S4U token is a logon-less identity
> and never unlocks it. Under S4U the sweep would fail at login and the watchdog
> would false-alarm **every day** — trading an occasional gap for a permanent
> one. The working alternative, which **only Jason can set up by hand**, is the
> *other* form of "run whether user is logged on or not": the one **with the
> Windows account password stored** ("Do not store password" unchecked). That
> establishes a real logon session, so DPAPI still works *and* the task survives
> a logon screen. It cannot be scripted — Task Scheduler requires the password to
> be typed into `taskschd.msc` — so nothing in these repos attempts it. Until
> then these two are the last logged-off hole on this machine, and the
> healthchecks.io heartbeat (`checkpoints\heartbeat-url.txt`) is the only layer
> that notices during an outage.

**Post-refresh report (monthly, 15th at 08:00).** `post-refresh-report.ps1`
runs four hours after the 04:00 refresh and 04:30 publish and sends one
summary **either way** — which is the point: the standing alerts are
failure-only, so a silent morning is ambiguous between "worked perfectly" and
"never started". It summarises task results, how far each log got, and — the
one that matters — whether the app's CDN pin actually moved to match
`mb-parcel-data` HEAD, since a green refresh with an unchanged pin is exactly
how 187 rebuilt shards hid behind a stale SHA until 2026-08-05. Preview it any
time with `-Console`.

> **2026-08-12 — was a one-shot, now monthly.** It was originally registered
> `-Once` for 2026-08-15 08:00 as a first-run confidence check (the three
> heavyweight tasks had never fired; every refresh and publish in this
> project's history was manual). That was wrong to leave standing: its
> PUBLISHED STATE block is the *only* automated pin-vs-HEAD check anywhere, so
> after 08-15 the 2026-08-05 failure mode would have gone back to being
> unwatched forever. `-At` still overrides, and now sets the day-of-month and
> time of the **recurrence** (`-At '2026-09-20 07:30'` → the 20th of every
> month at 07:30); days 29-31 are refused because they do not exist in every
> month.

**Every scheduled task now has a result reader.** `task-health-check.ps1`
(daily 09:40, after the other morning watchdogs) walks **all** MBOpenData
tasks across `mb-parcelsearch`, `mao-assembly`, `mao-scrape` and
`MBFloodMapping` and flags any whose `LastTaskResult` is not healthy (healthy =
`0`, `267011` never-run, `267009` running), plus any that is Disabled, has an
empty `NextRunTime`, is missing from Task Scheduler entirely, or has not run in
2× its own trigger interval. Codes are translated to words. It gets its task
list by **reading the `schedule_*.ps1` registrars**, not from a hardcoded
roster, so tasks added later are covered automatically.

> **Why:** until 2026-08-12 only four of fifteen tasks had anything reading
> their result — two hardcoded pairs, in `mao-assembly\input-staleness-check.ps1`
> and `post-refresh-report.ps1`. That morning `MAOSalesStaleness` had been
> killed at its execution time limit (`267014`) and `MAOChunkedDelta` had exited
> `2` (file not found) the night before, and **neither sent anything** — the
> sales watchdog was itself down, silently. Nobody was watching the watchdogs.
> Push topic: `mbps-task-health-jks`. Check by hand any time with
> `powershell -File task-health-check.ps1 -NoAlert` (sends nothing, leaves the
> quiet-period stamp alone).

Verify: `Get-ScheduledTask -TaskName mb-parcelsearch-monthly-refresh,mb-parcelsearch-semiannual-archive,mb-parcelsearch-history-staleness,mbfloodmapping-staleness | Format-List *`.

**Check that they are actually registered, not just documented.** On 2026-08-05
`mb-parcelsearch-monthly-refresh` was described in this file as a live schedule
while being absent from Task Scheduler entirely — the `schedule_monthly.ps1`
line above had never been run on this machine. A task documented here is not
evidence that it exists; `Get-ScheduledTask` is.

**Sibling project — MBFloodMapping.** Its 11 flood layers had no schedule, no
watchdog and no documented cadence: every one was fetched by hand on 2026-04-21.
`mbfloodmapping-staleness` (daily, one reminder per month, 365-day threshold)
now nags when they age out. The re-pull itself stays manual on purpose — the
Designated Flood Area and RRV Special Management Area layers are statutory
boundaries and the rendered report prints their refresh date into client-facing
text, so replacing them unattended is the wrong trade. See
`MBFloodMapping/flood-staleness-check.ps1`.

### Failure / staleness alerts (email + push)
The scheduled tasks run through wrappers that share one alert path
(`alert-lib.ps1`): `monthly-refresh-wrapper.ps1` alerts on any failed refresh
step; `semiannual-publish-wrapper.ps1` alerts on any failed publish step
(download / archive / shards / lineage / push / repin); and
`history-staleness-check.ps1` is the dead-man's switch that alerts when the
newest snapshot is overdue even if the publish task never started. Push
notifications work out of the box if you subscribe to the ntfy.sh topics in
the ntfy app — `mbps-monthly-refresh-jks`, `mbps-semiannual-archive-jks`
(the publish wrapper and the watchdog share this one) and
`mbps-task-health-jks` (the all-tasks result reader). **Email needs one
5-minute step**: create an app password (M365: Security info → App passwords;
Gmail: myaccount.google.com/apppasswords) and paste it into `smtp_pass=` in
`alert-email.local.txt` (gitignored — one file serves all wrappers). Then
verify each end-to-end:
```
powershell -ExecutionPolicy Bypass -File monthly-refresh-wrapper.ps1 -TestAlert
powershell -ExecutionPolicy Bypass -File semiannual-publish-wrapper.ps1 -TestAlert
powershell -ExecutionPolicy Bypass -File history-staleness-check.ps1 -TestAlert
```
If a Task Scheduler entry predates its wrapper, re-run the matching
`schedule_*.ps1` once so the task targets the wrapper.

### Mapbox token (route planner)
The `pk.` token in `web/.env.local` / Vercel env vars is publishable by
design — anyone can read it out of the deployed bundle. What protects
the monthly free tier is a **URL restriction**: at
<https://account.mapbox.com/access-tokens/> edit the token and allow
only the production domain and `http://localhost:5173`. To rotate:
create a new token with the same scopes + restrictions, update
`web/.env.local` and Vercel → Settings → Environment Variables, redeploy,
then delete the old token.

## Freshness / staleness policy (the 12-month rule)

- **Current data:** the in-app staleness banner (hidden ≤ 180 d, amber
  181-365 d, red > 365 d — the MAO scrape is semiannual, not monthly) is the
  live signal. If it's red, run a fresh scrape + shard rebuild.
- **Cold archive:** `archive_snapshot.R` prints a **WARNING** when the
  provincial source it's archiving is already > 12 months old — i.e. you
  haven't pulled fresh MB Open Data in over a year.
- **Historical archive:** `build_historical_shards.R` prints a **WARNING**
  (and the in-app historical view flags it) when the newest archived
  snapshot is > 12 months old.
- **Sales archive:** the "MAO posted through" date on the Sales Analysis
  panel is MAO's cap, not ours. MAO releases a whole week of sales at once,
  every 6-8 days, ~19 days after that week ends — so the date sits **16-22
  days behind today and sawtooths**, climbing through each gap and dropping
  when the next release lands. A flat week is the gap, not a stall. Escalate
  only when a release is >10 days overdue. Read #9 before suspecting the
  scrape.

If you see any of these, the fix is the matching task above.

## Scheduled tasks: logs live inside Dropbox

Every scheduled wrapper in this repo and in `mao-assembly` writes its log to a
`logs\` directory under `D:\Dropbox`. Dropbox opens files it has just seen in
order to hash and upload them, and that briefly locks them.

**This has already cost two cycles.** On 2026-08-09 `mao-assembly`'s
`refresh-monthly-wrapper.ps1` died on its *second* log line with "the process
cannot access the file ... because it is being used by another process". The
scheduled task reported only a numeric failure code, nobody was watching it, and
the refresh silently did nothing for two days until it was found on 2026-08-11.

Then on 2026-09-16 `mb-parcelsearch-parcel-tiles` died the same way, four lines
in, on the first scheduled run that actually had a new gpkg to tile — the task
recorded `exit 1` and no alert went out, because `Fail()` logs before it alerts
and so died in the same place. The evidence is in
`Microsoft-Windows-PowerShell/Operational` 4100, not in the log (the log is what
could not be written): *"The running command stopped because ...
ErrorActionPreference ... is set to Stop: The process cannot access the file
...parcel-tiles-20260916-030001.log because it is being used by another
process."* The archive stayed on `RollEntry_20260811.gpkg` and the next
unattended attempt was a month out.

Mitigations in place:

- `Write-Log` / `Log` retries with backoff (10 attempts, ~5.5 s total) in
  `auto-publish-indexes.ps1`, `hpi-download.ps1`, `rebuild-basemap.ps1`,
  `traffic-refresh-check.ps1`, `rebuild-parcel-tiles.ps1`,
  `landfacts-refresh-wrapper.ps1` and both `mao-assembly` refresh wrappers. The
  dangerous moment is right after file *creation*, so those scripts create the
  log and write their first line inside the retry.
- `web/test/wrapperLogging.test.js` (part of `npm test`) fails on any `.ps1` in
  this repo that runs under `$ErrorActionPreference = 'Stop'` and writes a log
  line with an unretried `Add-Content`. Five wrappers were fixed one at a time,
  each after it failed; that test is what stops the sixth being found the same
  way.
- `mao-assembly/input-staleness-check.ps1` checks `LastTaskResult` on the
  refresh tasks, so a silently-failing task is reported the next morning rather
  than waiting for its inputs to age past a 45-day limit.
- `task-health-check.ps1` does the same across all 28 tasks — it is what caught
  the 2026-09-16 failure, the morning after.

### The same failure shape, one step further in: native stderr

Fixing the log write let the tile rebuild reach step 2, where it died again.
`$ErrorActionPreference = 'Stop'` also makes Windows PowerShell turn the first
line a native command writes to **stderr** into a terminating
`NativeCommandError`, so `$out = & tool ... 2>&1` ends the script on a run where
nothing is wrong. Tippecanoe's `Read 0.00 million features` did it. R's
`message()`, curl's meter and rclone's `--stats` line are the same hazard, and
`powershell.exe` in every task action is 5.1, where
`$PSNativeCommandUseErrorActionPreference = $false` is a no-op — dropping the
preference around the call is the only fix that works there.

So the scheduled tile rebuild could never have completed: two independent walls,
and the 2026-08-23 archive was built by hand around the wrapper, which is why
neither was visible. `Invoke-Native` in `rebuild-parcel-tiles.ps1` and
`landfacts-refresh-wrapper.ps1` is the guard; `du-snapshot-wrapper.ps1` has the
inline form. `wrapperLogging.test.js` carries the matching rule.

File redirection (`*>> $log`, as in `auto-publish-indexes.ps1`) does **not** have
this problem — only the `2>&1` merge does. Do not "fix" the redirections.

### And a third: logging the capture cost longer than building it

Past both of those, the 2026-09-16 rebuild built its archive in 73 minutes and
then spent **11:13 to 17:36 writing the log** — 964,440 lines of tippecanoe
progress at roughly 40 lines/second, one `Add-Content` open/close each, on a
path Defender scans. The filter meant to drop that spam matched `\d+%`, and
tippecanoe prints `59.2%`, so it dropped nothing.

The task's `ExecutionTimeLimit` is 4 hours. An unattended run would have been
killed at 07:00 with `0x41306`, holding a finished, unpublished archive and
looking exactly like a timeout — which is the third way this task could report
failure while nothing was actually wrong with the tiling.

Both halves are fixed in `rebuild-parcel-tiles.ps1`: the pattern matches
decimals (964,482 captured lines → 42 kept, all signal), and `Write-LogBlock`
writes what survives in ONE `Add-Content` instead of one per line — measured at
0.01 s per 5,000 lines against 3.1 s for the per-line loop, on a temp path that
is already ~30× faster than the real one. **When you capture a tool's output,
log it as a block.** A per-line loop over a capture is thousands of open/close
cycles, and it is what turns logging into the longest phase of the job.

**Not covered:** the `*>> $log` append redirections in
`auto-publish-indexes.ps1` (nine of them) cannot be individually retried without
rewriting call sites in a script that git-pushes unattended. They run well after
creation, so the race has passed by then. `semiannual-publish-wrapper.ps1` uses
several unprotected `Add-Content` calls but runs under
`$ErrorActionPreference = 'Continue'`, so a lock there costs a log line, not the
run. Three wrappers in `mao-scrape` (`refresh-sales-changes-wrapper.ps1`,
`run_backfill_capped.ps1`, `run_sales_search_wrapper.ps1`) each have one
unretried `Add-Content` under `'Stop'`. They are single writes well after
creation rather than a logger, and they sit in a repo the scrape runs from
live, so they have been left alone deliberately — but they are the same hole.

**Done 2026-08-11 — the log directories are Dropbox-ignored.** This was
described here as removing the cause rather than retrying around it. It does
not: on 2026-09-16 the flag on `mb-parcelsearch\logs` was set and verified, and
a lock killed the run anyway. Dropbox is therefore not the only process opening
these files — Defender's real-time scan is the likelier candidate for that one,
the same suspicion the `.git` note at the end of this section raises. Keep the
flag (it removes one cause and costs nothing); do not treat it as protection.

```powershell
Set-Content -Path '<repo>\logs' -Stream com.dropbox.ignored -Value 1
Get-Content  -Path '<repo>\logs' -Stream com.dropbox.ignored   # verify: 1
```

Current state across the four repos (check with the `Get-Content` line above):

| Path | Dropbox-ignored |
|---|---|
| `mao-assembly\logs`, `mb-parcelsearch\logs` | yes — set 2026-08-11, re-verified 2026-09-16 |
| `mao-scrape\logs`, `mao-scrape\checkpoints` | yes — already was |
| `mao-scrape\.git`, `mb-parcelsearch\.git` | yes — already was |
| `mao-assembly\.git`, `mb-parcel-data\.git` | **no** — inconsistent with the other two |

Trade-off: ignored paths stop syncing to your other machines. For scheduled-task
logs that is what you want. The flag is an NTFS alternate data stream, so it is
**per-machine and invisible to git** — a fresh clone, a new machine or a Dropbox
reinstall silently loses it.

**That is why the `Write-Log` retries stay.** They are not redundant with the
ignore flag; they are the only protection that travels with the code. Belt and
braces, cheap, and the belt is invisible.

**Not everything is Dropbox — check before assuming.** `mb-parcelsearch\.git`
was already ignored, and `git add` there still failed on 2026-08-11 with
"unable to write new index file" (178 GB free, succeeded on retry). Since
Dropbox was not watching that directory, the likelier culprit is antivirus.
Do not extend the ignore flag to `.git` on the strength of that incident — it
would be cargo-culting a fix for a cause that has not been established.

**Large generated directories are NOT ignored**, and that is a separate decision
about backup posture rather than about locks — nothing has ever failed in them:

| Path | Size |
|---|---|
| `mao-assembly\cache` | 3.22 GB (re-downloadable; the annual task clears it anyway) |
| `mao-assembly\inputs` | 3.08 GB (re-downloadable, slowly) |
| `mao-assembly\results` | 933 MB (regenerable in ~80 min) |
| `mao-scrape\results` | 670 MB |
| `mao-scrape\cache` | 176 MB |

Ignoring those would stop ~8 GB of sync churn at the cost of their offsite copy.
Everything in them is reproducible from a pipeline run, so it is defensible —
but it has not been done, deliberately.

**Housekeeping**: 19 orphaned `*.tmp.<pid>.<hex>` files were cleared from
`mao-scrape` on 2026-08-11 — editor atomic-save leftovers from three dead PIDs
dating to 2026-06-11/15, all with their real file intact and all matched by
`.gitignore`'s `*.tmp.*`. Not related to the log-lock incident, despite looking
like it.

## Provincial downloads (the upstream manual step)

The cold archive and mao-assembly both start from MB Open Data downloads:
`MBRollGeoPackage.gpkg`, `Manitoba_Zoning_By_Laws.geojson`,
`Manitoba_Development_Plan_Designations.geojson` (and the assembly's other
inputs). This is the one step that stays manual (no stable API). The
semiannual task (#2) archives whatever is in `mao-assembly/inputs/` and
**reminds you by push/email** when those inputs are missing or stale — so the
routine is: when that reminder lands (≈ twice a year), download fresh copies
into `mao-assembly/inputs/`, then let the next scheduled run capture them (or
run task #2 by hand) and run tasks #3/#4 (and rerun mao-assembly for land
cover).
