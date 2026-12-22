# Manitoba Parcel Search — Data, Land-Cover, Archive & Historical Systems

Complete reference for the data pipelines and features built around the
webapp: the **land-cover** layer, the **snapshot archive** (with provenance
sidecars), the **historical (as-of-date) compare** view, the **parcel
lineage index**, and the **evidence-export provenance** that stamps every
CSV / parcel-snapshot export — plus the maintenance, freshness, and hosting
model that ties them together.

This complements `README.md` (which covers the core search UI). For the
short operator checklist, see `MAINTENANCE.md` — it's a subset of §8 here.

> **Appraisal-defensibility model (read first).** Everything historical is
> keyed by **snapshot date** (`YYYY-MM-DD`), not by year. The unsimplified
> archived source files are the **source-of-record**; the CDN display shards
> are **simplified (~2-3 m) for visualization only** — resolve any
> acreage/boundary measurement back to the archived file named in the
> provenance. Historical zoning/dev-plan are **pointers to verify** against
> by-law / planning-district / title records, never legal determinations.
> **Public provincial data only** ever enters the `mb-parcel-history` repo —
> no client, sales, or private data.

---

## 1. Big picture

The webapp is a static Vite site on **Vercel**. Most of it runs off **live
ArcGIS** REST services. On top of that, several datasets are **generated**
by R scripts and served either from the deploy or from a CDN:

```
  Province of Manitoba Open Data  ─┐
  (MBRollGeoPackage, Zoning,       │  manual download
   Dev-Plan, LCR_RCT_2020 raster)  ▼
        ┌──────────────────────────────────┐
        │ mao-assembly (sister R project)   │ land-cover extraction, etc.
        └──────────────┬───────────────────┘
                       │ Parquet
        ┌──────────────▼───────────────────┐      ┌────────────────────────────┐
        │ THIS repo: r/build_*.R pipelines  │      │ MAOSnapshots\<year>\       │
        │  - build_landcover.R              │      │ (Dropbox cold archive)     │
        │  - build_landcover_tiles.R        │      │  dated provincial src      │
        │  - build_historical_shards.R      │◄─────┤  + <file>.meta.json        │
        │  - build_lineage.R                │      │    provenance sidecars     │
        └───────┬───────────────────┬───────┘      │  (archive_snapshot.R)      │
                │ in-deploy shards   │ historical   └────────────────────────────┘
                ▼                    ▼ shards + lineage
   web/public/data/**         mb-parcel-history repo ──► raw.githubusercontent
   (Vercel deploy)            (separate, data-only)      (free, pinned commit)
                \                   /
                 ▼                 ▼
              ┌───────────────────────┐
              │   the webapp (Vercel) │
              └───────────────────────┘
```

**Two repos:**
- **`manitoba-opendata-parcelsearch`** (this one) — the app + all generator
  scripts + the in-deploy generated data.
- **`mb-parcel-history`** — data-only; per-muni historical shards served via
  raw.githubusercontent (pinned commit; moved off jsDelivr 2026-08-17 — the
  repo is over jsDelivr's 50 MB package limit, see MAINTENANCE.md §1b). Kept
  separate so ~300 MB/year of history never bloats the main repo or the
  Vercel deploy.

**Automated snapshot publish (2026-07):** the historical-snapshot path
(download → archive → shards → push `mb-parcel-history` → repin the
app CDN SHA → Vercel) now runs **end-to-end, unattended**, twice a year via
`semiannual-publish-wrapper.ps1` (Windows task `mb-parcelsearch-semiannual-archive`,
Jan 1 / Jul 1). It fetches the three provincial layers itself
(`r/download_provincial_snapshot.R`), so the snapshot path no longer needs the
manual MB Open Data download shown in the diagram — that manual download now
feeds only **mao-assembly's** land-cover inputs. A daily dead-man watchdog
(`mb-parcelsearch-history-staleness`) alerts if a publish is ever missed. See §8.

---

## 2. Data classes (and how each is handled)

| Class | Examples | Where served | Cadence |
|---|---|---|---|
| **Live** | parcels, zoning, dev-plan | ArcGIS (live) | always current |
| **Latest-only generated** | legal-index (129 MB), assessment-index (28 MB), land-cover shards, RollEntry snapshot fallback | `web/public/data/**` (in deploy) | monthly / on rebuild |
| **Object storage** | Assessment Parcels vector tiles (363 MB), MLI ortho imagery (16 GB), land-cover Detailed raster (88 MB) | Cloudflare R2, via `pmtiles://` + HTTP Range | monthly (tiles) / one-off (ortho) |
| **Cold archive + provenance** | dated provincial source downloads + `<file>.meta.json` sidecars (sha256, source date, retrieved_at, source_crs, source_url, license) | `D:\Dropbox\Appraisal\Web\MAOSnapshots\<year>\` (Dropbox, outside git) | semi-annual / annual |
| **Historical shards** | per-muni parcels/zoning/dev-plan **per snapshot date** (`YYYY-MM-DD`) + per-snapshot provenance manifest | `mb-parcel-history` → raw.githubusercontent | when a snapshot is archived |
| **Parcel change history** | weekly outline changes and lineage per muni | `mb-parcel-history/changes/**` → raw.githubusercontent | weekly (§5.9) |

### 2.1 Soil-productivity geometry and scale

The **Soil Productivity / Soil Name** overlay reads Manitoba's live
`Soil_Survey_MB` FeatureServer. Both soil fetch paths request the original
source geometry (no ArcGIS `maxAllowableOffset`), and their MapLibre GeoJSON
sources use `tolerance: 0`, so the app does not simplify the survey vertices.
Municipality-scoped results remain cached for 30 days.

This preserves the best geometry published by Manitoba, but it does not make
the survey more precise than its source mapping. The Hanover records identify
the underlying survey as **1:50,000**. Approximately 20-acre soil patterns are
therefore retained when present in the source, but parcel-level decisions and
area measurements should still be verified against the authoritative survey
and field evidence.

**Soil in the results table without the overlay.** Two paths fill the grid's
Soil Type / CLI / soil columns, and they differ a lot in cost:
- **Pre-baked soilfacts shards (automatic since 2026-09-23).** Every sales load
  runs `stampSoilFromShards()`, whatever the preset.
  - The shards are built by `r/build_soilfacts.R`: 130 rural municipalities,
    covering parcels of 20 acres or more.
  - Each is a ~200 KB per-muni dictionary; lookup is per parcel.
  - Measured: about 0.6 s for 10 municipalities in parallel, against a 38 s
    upload.
  - When an overlap cannot be computed (GEOS refuses the intersection), the
    builder retries that soil polygon one parcel at a time, then with both
    shapes snapped to a 1 mm and a 1 cm grid. A parcel that still fails is
    left out of the shard and named in `_meta.left_out`, so it takes the live
    join below instead of showing a composition with a soil missing. The run
    prints every retry and ends with an `Overlap errors:` line. Until
    2026-12-17 an error dropped the polygon for every parcel touching it and
    printed nothing; on the exports with rounded shapes that left 3,144
    parcels under half covered. Checks: `Rscript r/test_soilfacts_utils.R`.
  - Rebuilt monthly since 2026-12-17, as the last step of
    `landfacts-refresh-wrapper.ps1` (14th 22:00, about 30 min). By hand:
    `Rscript r/build_soilfacts.R` (`--out <dir>` for a trial run that leaves
    the published set alone).
- **The live parcel × soil-polygon join**, for shard misses (town lots, small
  parcels, the north, and any parcel a shard left out).
  - About 30 ms per parcel, plus the ArcGIS fetch.
  - Still waits for the Agricultural column preset or the Soil overlay.

A miss stays unstamped, and the grid and charts read that as "not loaded",
never as "no soil".

---

## 3. Land-cover layer

Shows, per parcel, the 2020 land-cover composition (Cultivated / Pasture-
Grass / Bush-Treed / Wetland-Water / Other) — in the tooltip, the results
grid, and as a map overlay. **Farmland-focused: only parcels over the
acreage threshold get data.**

### 3.1 Where the numbers come from
The heavy raster work (zonal extraction of `LCR_RCT_2020_MB.tif` against
every parcel) is done by the sister **mao-assembly** pipeline, which writes
`MAOParcelOutputAg<YYYYMMDD>.parquet` with a percentage per parcel for each
of 12 land-cover classes. **This repo does not touch the raster** — it
bridges that Parquet.

### 3.2 `r/build_landcover.R`
- Reads the newest **complete** assembly Parquet. *(Robustness: it picks the
  Parquet with ≥ 80 % of the max row count and prints a NOTE skipping any
  newer-but-partial/aborted run — a partial run had once collapsed coverage
  to 18 munis.)*
- Filters to parcels over the acreage threshold; collapses the 12 classes
  into 5 buckets; writes per-muni shards `web/public/data/landcover/<MUNI>.json`
  + `_index.json`.
- **Key:** the shard roll key (`Roll_No_Txt`) is **reconstructed** from the
  Parquet roll as `sprintf("%.3f", TaxID)` (verified to equal the live
  `Roll_No_Txt` for 100 % of parcels), then attached to the muni via a
  stable `MuniCode → Muni_Name_With_Typ` map. This deliberately does **not**
  inner-join a parcel snapshot, so a parcel present in the Parquet but absent
  from a slightly-stale snapshot still gets land cover (this is what fixed
  the Rockwood parcels showing no cover).
- Runs as a **non-fatal** step inside `monthly-refresh.bat`.

### 3.3 Acreage threshold (a tunable constant — keep in sync)
Two places, **currently 10 acres**, that MUST match:
- `ACRES_THRESHOLD` in `r/build_landcover.R` (drops smaller parcels from the
  shards)
- `LAND_COVER_MIN_ACRES` in `web/src/lib/landcover.js` (the webapp display/
  overlay gate)

Bucket mapping (12 raster classes → 5 buckets):
`cult` = 2 · `past` = 7, 9 · `bush` = 4, 5, 6 · `wet` = 3, 8 ·
`other` = 0, 1, 10, 11. The same mapping lives in
`build_landcover_tiles.R`'s colour table and `web/src/lib/landcover.js`.

### 3.4 Frontend (in-app)
`web/src/lib/landcover.js` is the single source of truth for bucket order/
labels/colours. The tooltip box (`map.js`), the grid columns **Land Cover**
+ **Cult %** (`main.js`, `index.html`, `columns.js` "Agricultural" preset),
and the map overlay all read from it.

**Two sources, one headline (2026-09-15).** The five fractions can come from
either the register shard above (`_landCover`) or the crop-inventory land
mix on the land-facts shard (`_landfacts.mix`, §6d of MAINTENANCE.md), and
`headlineCover()` in `lib/landcover.js` is the ONE place that chooses: the
mix whenever the parcel has one (farmland of 20 ac+ with a MASC rating),
the register otherwise, and the register kept as the cross-check with a ⚠
(`COVER_DISAGREE_MIN`, 20 pp on any bucket) when the two disagree. The grid
cells and sort keys, both popups, the CSV (three extra columns: source,
register Cult %, disagreement pp) and both Dominant-overlay stamps go
through it; `web/test/landcover.test.js` reads the source text to prove no
reader bypasses it, because a bypass shows the register beside a mix
headline and nothing fails. Why the crop inventory leads and why the
register stays are in the module header; the measurement behind it (the
register's cropland tracks the five-year MAXIMUM of annual crop, median
0.0 pp across 173,671 parcels, a single year runs ~10 pp low) is in
`r/build_landfacts.R`.

### 3.5 Land-cover **Detailed** tiles — `r/build_landcover_tiles.R`
A z6–z12 XYZ raster pyramid of the 2020 raster for the overlay's "Detailed"
pixel view. **Lossless WebP** (`--tiledriver WEBP --webp-lossless`), packed by
`r/pack_landcover_pmtiles.R` into one 88 MB PMTiles archive
(`mb-landcover.pmtiles`) on the mb-ortho R2 bucket.
Needs GDAL on PATH. **Rebuild only when a new `LCR_RCT_*.tif` lands** (years
apart) — it's static, so it's not part of any refresh.

---

## 3.6 Assessment Parcels vector tiles

The **Assessment Parcels** overlay renders from a province-wide PMTiles
archive rather than fetching a municipality's parcels as GeoJSON. MapLibre
range-requests only the tiles on screen, so switching municipality is a layer
FILTER change with no network round trip and nothing parsed on the main thread.

Before this, toggling the layer paged ~17k features out of the live
FeatureServer (or pulled a 5–12 MB snapshot shard), parsed it on the main
thread and cloned it into the MapLibre worker. Measured on Brandon: 11.55 MB
of JSON, 17,329 features, three main-thread passes per toggle.

**Pipeline** (see MAINTENANCE.md §1e for how to run and publish it):

```
RollEntry_*.gpkg
  → r/export_rollentry_geojson.R        GDAL vectortranslate, 438k features → 12s
  → web/scripts/build-parcel-tiles.js   streams, derives fields, writes the three layers
  → tippecanoe (WSL)                    parcels + parcels-labels + parcels-du → parcels.pmtiles
  → Cloudflare R2                       VITE_PARCEL_TILES_URL
```

The Node step imports the app's own `resolveParcelAcres`,
`acresFromFrontageField`, `civicAddressOrEmpty` and `rollDisplay` rather than
reimplementing them in R. A value baked into a tile that disagreed with what
the live path stamps would look like a data problem for a whole rebuild
cadence.

**Three layers in one archive.** `parcels-du` (one Point per location with
dwelling units, added 2026-12-02 for the Dwelling Units layer, §10.0.2a),
`parcels` (polygons) and `parcels-labels` (one
Point per parcel). The Point layer exists because MapLibre places a polygon
symbol at the centroid of each *tile-clipped* piece, so a parcel crossing a
tile boundary would draw its roll number 2–6× at high zoom.

**Three properties per tile** — `OBJECTID`, `Muni_Name_With_Typ`,
`Roll_No_Txt`. Everything else the popup shows is resolved on click
(§3.6.1). A first build carrying all fourteen source fields came out at
**1.07 GB**: properties were 66% of the payload and geometry only 34%, and a
feature is stored once per zoom level. **Do not add fields casually** — a field
costs its size × every parcel × every zoom level.

**Zoom floor is z8, and is measured, not assumed.** The app fits the map to
the municipality you pick, so the floor has to reach whatever zoom that fit
lands on. Across 154 municipalities, **93 fit below z11** (down to z8.5 for
ST CLEMENTS (RM)). An earlier build used z11 on the assumption that a rural RM
fits around z10–11; it does not, and the layer would have rendered nothing at
the extent most municipalities open at. Re-measure before changing it.

**The same bug shipped in Winnipeg, and its audit sends one finding back.**
ParcelSearch (WpgOpenData) built its archive at z13 on the reasoning that a
city lot is sub-pixel below that — true, and not the question. Its map opens at
z11, so the overlay rendered nothing at the extent every session starts in:
measured 2026-08-24, **0 tiles requested and 0 features rendered**, with the
toggle reading "Hide All Assessment Parcels" the whole time. Searches were hit
too — `fitBounds` lands below z13 for 133 of its 4,239 street names on a
900×520 map pane, including MAIN, PORTAGE, PEMBINA and ST MARY'S. It is on z8
now. That is a second, independent route to the same floor: municipalities
here, street searches there.

**What that audit found that is NOT recorded here: lowering the floor makes the
low zooms render for the first time, and styling that was fine at z13+ may not
survive it.** Winnipeg's parcel line was a flat 1.5 px / 0.8 opacity grey. At
z11 with ~37,000 lot boundaries in view every line overlapped its neighbours,
and the first render after the floor dropped painted the whole city a solid
dark slab — basemap, river and place names buried. Lines stack the way fills
do. The fix was to interpolate `line-width` and `line-opacity` by zoom so the
low end reads as a density wash, leaving z16+ where it was.

**This project was checked and is fine — flat values hold here.** Measured on
production 2026-08-24, against BRANDON (CITY), the densest municipality in the
roll and the one that motivated the move to tiles:

| | Brandon here | Winnipeg's blackout |
|---|---|---|
| fit zoom | z11.36 | z11 |
| features rendered | 17,444 | 37,248 |
| `line-width` | 0.75 | 1.5 |
| `line-opacity` | 0.6 | 0.8 |
| colour | `#d1d5db` | `#6b7280` |

About 5.7x less line-ink before the lighter grey is even counted. The fabric
reads as texture — street grid and lot pattern legible inside the boundary,
place labels readable through it, RM areas outside correctly empty.

**Testing one municipality settles it, and that is worth understanding rather
than taking on trust.** Because the app fits the map to the municipality you
pick, the number of features in view is that municipality's whole parcel count
more or less regardless of what zoom the fit lands on. Ink-per-pixel therefore
tracks parcel COUNT, not extent — so the densest-by-count municipality is the
worst case, full stop, and a sparse RM that fits at z8.5 is not a harder test
than Brandon at z11.36, it is an easier one. If a future amalgamation puts a
municipality meaningfully above Brandon's ~17k parcels, that becomes the new
worst case and this is worth re-running; nothing else changes it.

So `MUNI_PARCELS_LINE_STYLES` stays flat deliberately, not by omission. If it
ever does need ramps, the two apps' style modules are direct analogues
(`lib/muniParcelsStyle.js` here, `lib/citywideParcelsStyle.js` there) and
already share their colours exactly, so it is a small graft rather than a
redesign.

**Per-zoom cost is measurable, not guessable.** A PMTiles v3 directory can be
walked to get bytes-per-zoom, which turns "what did the extra levels cost" into
a number instead of an argument. Winnipeg's z13→z8 change came to **+17.5 MB**
(z8 1.8, z9 2.9, z10 2.6, z11 3.8, z12 6.4) on a 99.4 → 116.5 MB archive, and
the same walk confirmed z13–z18 landed within 0.2 MB per zoom of the previous
build — i.e. swapping `--no-tile-size-limit` for `--drop-densest-as-needed`
cost nothing at the zooms where a parcel is clickable. Worth doing here the
next time these flags change.


### 3.6.1 Popup resolution — `web/src/lib/muniParcelRecords.js`

Because the tiles carry three properties, the popup resolves the rest on
click: address, dwelling units, land size, legal description, soil, the MAO
report link, and zoning. One fetch per municipality per session, through the
same `fetchAllParcelsInMunicipality` the overlay always used, so snapshot mode
and its sessionStorage cache still apply.

Resolving on click is also **fresher** than baking: `Asmt_Rpt_Url` carries
MAO's `extrct_prop_id`, which is reissued on the Spring/Fall rollover, so a
copy baked into a months-old archive is wrong.

**Keyed on `Roll_No_Txt` + municipality, never OBJECTID.** OBJECTID is an
ArcGIS row id reissued whenever the province republishes the layer, so ids
baked into an archive built from one extract do not correspond to what the
live FeatureServer serves from another. Measured on GREY (RM): **62 of 62
rolls matched, 0 of 62 OBJECTIDs did** — every lookup returned null and no
popup could enrich. `arcgis.js` carries the same warning on the zone/dev-plan
filter path.

**Hover never fetches.** It peeks at what a previous click already resolved,
and warms the municipality in the background. Fetching on hover would fire one
request per parcel crossed.

**Zoning** is read off the rendered layer when the zoning overlay is on, and
fetched per parcel when it is off.

**MLS Area** is the last line of every parcel popup (Nov 2026, as in the
Winnipeg app): the search-result hover and click popups, the Assessment
Parcels hover and click popups, and the historical (as-of) parcel popup each
end the parcel's own lines with `MLS Area B07`, the board's name in the
line's hover title. `lib/mlsAreaLookup.js` loads `public/mls-areas.geojson`
at map start (the same once-per-page fetch the MLS Areas overlay uses, so the
line shows whether or not the overlay is on) and `mlsAreaAt([lng, lat])`
returns the last, i.e. top-drawn, area containing the point. The point is the
parcel's bbox midpoint, not the pointer, so the line cannot change while the
pointer moves within one parcel; a withheld-boundary parcel uses its pin, and
the historical popup uses the click point. The file covers the Winnipeg
Regional, Brandon and Portage la Prairie boards only: a parcel anywhere else,
or a popup opened before the file has loaded, simply has no such line. The
Sales Charts page loads the same lookup and adds an **MLS Area** row to its
sale tooltips (chart dots, map hover and click popups), from the sale's
lat/lng. The lookup is its own module because `lib/mlsAreas.js` is kept
byte-identical with the Winnipeg app.

**Amendments show on the map, not just in the table.** A zoning polygon
carries its parent by-law (`ZBL`), the by-law that amended it into its
current zone (`ZBL_A`) and usually a from→to text (`AMENDMENT_DESCRIPTION`,
e.g. `AG to CH`); a dev-plan polygon carries `DP_BYLAW` + `DPA_BYLAW`.
`lib/amendment.js` (`zoningBylawText` / `devPlanBylawText`, unit-tested)
turns those into `By-law 08-2023` + an amber `Amended by 19-2023 (AG to CH)`
line, using the SAME "changed" rule as the results table's Changes column
and the *Zoning changed* search filter (`ZBL_A ≠ ZBL` or a description
present; `DPA_BYLAW ≠ DP_BYLAW`), so map and table can never disagree about
which polygons changed. Every zoning / dev-plan renderer goes through it:
the search-result hover, the Assessment Parcels hover + click popups, and
the historical (as-of) popups. The province publishes **no amendment date** —
the by-law number is the pointer to follow up with the municipality.

**Soil composition on click.** With the CLI / Soil Type overlay on, clicking
an Assessment Parcel adds a *Soil composition (top 3)* column to the popup:
the three soils covering the most of the parcel, each with its swatch, name
(code), CLI chip, acres and percent, plus the "Other mapped soils" remainder.
The fabric is a vector-tile archive so nothing is pre-stamped; instead
`resolveSoilComposition` (main.js, hung on the popup resolver) resolves the
parcel's full feature via `resolveFeature` — geometry included, because the
tile polygon under the cursor is clipped at tile edges — and runs the same
worker join + rollup the search-result stamp uses
(`stampSoilCompositionOnParcels`, top 3 + Other) against `lastCliFc`. Gated
on the overlay being on (`soilWanted`), cached per parcel until the loaded
soil set changes, rendered by `soilCompositionCompactHtml` (no descriptors —
the full form stays on search results). The popup opens at once with a
"Computing…" placeholder and fills in. The **hover** tooltip carries the same
block: a parcel already composed shows it instantly from the cache
(`peekSoilComposition`, synchronous); an uncomposed one shows "Computing…"
and `scheduleHoverSoil` (map.js) starts the join only once the cursor has
rested ~180 ms on that parcel — one timer, one key, so sweeping across the
fabric never fans out a join per parcel crossed, and a result landing after
the cursor moved on is dropped (but cached). **Search-result hover** carries
the same compact block whenever the overlay is on (`parcelHtml(..., { hoverSoil:
true })` from the global mousemove), read straight off the `_soilComposition`
stamp `scheduleSoilCompositionStamp` left on the feature — no per-hover
compute; the block is omitted until the stamp lands. The search-result CLICK
popup keeps the full descriptor form, gated on the Agricultural panel as
before. The below-cursor **"Soil under cursor"** breakdown (`cliHoverPopup`)
is suppressed while the Assessment Parcels layer is on — the parcel tooltip
now carries the composition, so the stacked breakdown was a duplicate — and
still shows with that layer off, when it is the only soil readout. With the
**MASC Rating** overlay on, the Assessment Parcels hover / click popup prints
the rating polygon under the cursor (`readOverlaysAt` → `masc`,
`mascOverlayLine`: chip + quarter label) on the line **before** the CLI line.

**By CLI class.** Every soil table (compact and full) ends with a per-
capability-class rollup: `stampSoilCompositionOnParcels` runs the
composition a second time uncapped and `lib/cliRollup.js` (`cliClassRollup`,
unit-tested) sums parcel share and acres by `agriCap` across soils, sorted
by share, top 5 + "Other classes". Stamped as `_cliRollup` beside
`_soilComposition`; the on-demand resolver returns `{ composition,
cliRollup }` and `cliRollupHtml` renders it. Computed uncapped so a class
present only in soils folded into the top-3 "Other" row still counts —
which is why its total can exceed the visible rows' sum.

**Changes pill — Off / Show / Filter** (under the Zoning / Development Plan
buttons; `.changes-mode-pill`, same segmented control as the vacant-threshold
% / $ pill; `getChangesMode()` is the one reader). **Show** makes the changes
visible without hovering: (1) every result parcel whose `_changesText` stamp
is non-null — the same stamp the Changes column reads — gets an amber fill +
outline (`changes-fill` / `changes-outline` on the `parcels` source,
`setChangesHighlightVisible`), and (2) the Zoning / Dev Plan overlays, live
**and** historical, narrow to their amended polygons via a layer filter on
`_amended`, which `setZoningData` / `setDevPlanData` / `setHistoricalData`
stamp on every polygon through `lib/amendment.js` (`setOverlayChangesOnly`).
Pure visibility + filter, no fetch. **Filter** is Show plus a grid filter:
`rowPassesChangesFilter` (lib/amendment.js, unit-tested) runs inside BOTH
existing passes — `rowPassesWaterFilter` for a property search (the stash-
based live view filter the tile / irrigation boxes use, never a re-search)
and `filterCsvRowsByOtherSearches` for a sales import — so it ANDs with
Waterfront / Near water and with the sales filters; the count line reads
`47 of 166 shown · 119 hidden by the zoning / dev-plan changes filter`.
Filter implies Show, so amber on the map is exactly what is in the grid. It is
re-applied after a search and after "Load zoning + dev-plan" (the stamps only
exist then), and after the deferred dev-plan backfill on a sales import. A set
never joined to zoning passes through untouched and the count line says the
filter was not applied (`changesFilterInert`) — the same unknown ≠ excluded
rule the waterfront filter follows. Off restores the count line Show
overwrote. The Planning group badge counts Show / Filter as "on". Not carried
in shared-link URL state (the writer only round-trips `*-toggle` buttons).

**Checkbox-backed pills** (`lib/pillBinding.js`, `bindBackedPill` in main.js).
The sidebar's on/off filters are segmented pills too — **Water Proximity: Off / Waterfront / Near water / Both**, **Tile drainage: Off / On**, **Irrigation:
Off / On**, and **Numbering: Off / By muni / Entry order** in the Search
action row — but the original `<input type="checkbox">` elements stay in the
DOM, hidden (`.pill-backing`), and remain the source of truth: every handler
(the water-influence re-search, the WALLAS roll pre-filter, the numbering sort
+ callouts), the URL-state writer and the overlay-group badge read them
unchanged. A pill is a *view*: clicking a segment sets the backing boxes to
that mode's pattern and fires `change` on the ones that flipped, all boxes set
before any event fires so an OR'd pair (waterfront + near water) is read
settled; any `change` on a box repaints the pill, and the one programmatic
set without an event (`updateNumberingAvailability`) calls the painter
directly. `Both` = both water boxes ticked, exactly the old "tick both" case;
tile drainage and irrigation stay two pills because both On means both must
hold. The Entry order segment carries `#numbering-order-label` so the existing
"only for a typed roll list" hiding still applies to it. The mode ↔ checked
tables are unit-tested (`test/pillBinding.test.js`). The group badge counts a
pill as ONE setting whenever it is off Off (`.mode-btn.active:not([data-mode="off"])`),
not its backing boxes — so Water Proximity = Both reads "1 on", not "2 on". The Sales
tab's boxes are pills on the same binder: **Where: Municipalities / Whole
province** (the Search form's mode, §10.0.3), **Adjacent regions: Off / On**
(municipality picker), **Nominal sales: Include / Exclude**, and
**Flagged: Keep / Exclude** beside the Far-Flung km box (its persisted value
is restored in `loadFarFlungExclude`, which repaints the pill by hand). A
spec's first mode is its all-unticked default, named for the question the
control asks (`include`, `keep`) rather than always `off`. The Sales-tab boxes
(adjacent regions, nominal sales, far-flung), the route planner's Round trip
and the Verify-this checklist are deliberately still checkboxes. ArcGIS spatial queries here take an
ENVELOPE, so the parcel bbox can catch neighbouring zones; a point-in-polygon
test picks the zone actually under the click. A resolved *null* is cached (many
rural parcels genuinely have no zoning polygon); a *failed* lookup is not.

**If the archive is missing**, toggling the layer probes it with a Range
request and fails loudly with the URL and reason. Without that, a missing
archive renders an empty layer with the toggle still on — indistinguishable
from a municipality that genuinely has no parcels, which is the worst failure
mode available in an appraisal tool.

## 3.7 Land-facts layer — `r/build_landfacts.R`

Per-parcel open-data land facts for farmland parcels (≥ 20 ac with a MASC
rating): crop history 2009–2025 from the AAFC Annual Crop Inventory, relief
and slope from NRCan MRDEM-30, mapped wetland from the Canadian Wetland
Inventory v3A (10 m), and open water from JRC Global Surface Water. Shipped
as per-muni shards in `mb-parcel-data/landfacts/` (same family shape as
`flood/` and `landcover/`), read by `fetchLandfactsForMuni` in
`web/src/arcgis.js`, derived by `web/src/lib/landfacts.js`, and shown as the
**Land Facts** column (Agricultural preset), a popup box, twelve CSV
columns and the **Crop History** map overlay (§3.7.1).

- **Inputs:** the newest complete `mao-assembly` Parquet (`geometry_wkt`,
  `CalcAcres`, `MASCRating`), the RollEntry snapshot for the muni-name map,
  and the sister `rural-report` project's extraction library and local
  crop-inventory cache (`rural_report_root` in `r/config.R`).
- **Method:** each raster is cropped once to the municipality and extracted
  against all its parcels in one `exactextractr` call — measured at 0.03–0.05 s
  per parcel, about two hours for the province. The per-parcel path it
  replaces (`rural-report`) is the reference implementation and
  `rural-report/tests/crosscheck_shards.py` asserts the two agree.
- **Monthly refresh:** `--crop-only` rebuilds the crop fields for every parcel
  and carries relief, wetland and water. Since 2026-12-17 a parcel is carried
  only when its coordinates are the ones those figures were read for; a new
  or reshaped parcel is read again in the same run. The per-roll shape record
  is `landfacts/_shapes/<MUNI>.json` (the app never fetches it); the rule is
  in `r/landfacts_shapes.R`, checked by `Rscript r/test_landfacts_shapes.R`.
  A parcel whose read failed shows no figure until the next run.
- **Record:** `cp[17]` crop % per year, `dom[17]` dominant class code per year
  (`null` = not observed, never 0), `rel`, `slp`, `z[min,max]`, `wet`, `wc`
  (wetland classes present), `gsw`, `gsi`. ~215 bytes per parcel; the client
  derives last-year / last-three / years-cropped views.
- **Keep in sync:** `MIN_ACRES` (builder) ↔ `LANDFACTS_MIN_ACRES` (lib), and
  the year range ↔ `LANDFACTS_YEARS`; `web/test/landfacts.test.js` checks both
  against the built index's `_meta`. Operating notes are in MAINTENANCE.md §6d.

### 3.7.1 Frontend — the Crop History overlay
`web/src/lib/landfacts.js` is the single source of truth for the year range,
class labels, cover groups, the ramp and the two view rules; `main.js`
(`toggleLandfactsOverlay` and friends), the legend, the grid dot and the
popups all read from it.

- **One button, three states**, the same cycle as Land Cover:
  Off → **Years Cropped** → **Land Use** → Off (`nextLandfactsMode`,
  `landfactsMode` = `null | 'years' | 'landuse'`). The button label carries
  the view (`Crop History (Years Cropped)`), the legend re-renders per view.
- **Years Cropped** = `CROP_RAMP`: one gold hue, light to dark, binned on the
  share of *observed* years with crop ≥ `CROP_YEAR_MIN_PCT` (50%). Share, not
  count, so cloudy years do not penalise a parcel. Bin edges follow the
  legend labels literally — exactly 25% is "Cropped 25-50% of Years",
  exactly 50% and 75% are "Cropped 50-75% of Years" (`maxInclusive`).
  Nothing observed → no colour.
- **Land Use** = `COVER_GROUPS[coverGroup(last observed dom code)]`: annual
  crop (130–199) / grass-pasture (110, 122) / trees-shrub (50, 200–230) /
  water-wetland (20, 80, 85) / barren-built (the rest). Forest codes sit
  *above* the crop range — 200 is not crop.
- **Both views read the same `_landfacts` stamp**; `landfactsFillColor(lf,
  mode)` picks the rule and `_lfColor` is what the fill layers paint
  (`muni-parcels-landfacts-fill` on the fabric, `landfacts-fill` on results).
  Switching views is `recolorLandfacts()` — a loop over the stamped fabric
  and the result source, then `setData` on both — never a refetch. The
  re-entry path (overlay already loaded for this scope) recolours too, or
  the second pass round the cycle shows Years Cropped in Land Use colours.
- **Turning it on also turns Assessment Parcels on** through
  `toggleAuxOverlay('muniParcels')`: the fabric click and hover handlers
  only run while `muni-parcels-fill` is visible. Because the overlay fetches
  the fabric itself and claims `auxLoaded.muniParcels`, it must also call
  `setMuniParcelsScope` — the Assessment Parcels toggle skips its own
  `setData` (which applies the muni filter) once that flag is set, and the
  vector-tile layers otherwise keep the empty boot filter: nothing renders,
  nothing answers a click, even with the button pressed. Land Cover has the
  same call for the same reason.
- **Fabric popup** (`muniParcelHtml` in `map.js`) gets a one-line crop
  history (`landfactsTopLine`: last class and year · years cropped/observed ·
  wetland %) and a MASC rating line; the overlay load stamps the parcel-MASC
  fields (`_soilRating`, `_soilQuarter`, `_soilRiskArea`) onto the fabric so
  the rating is there to show. The search-result popup carries the full
  series (`landfactsParcelHtml`).
- **Exclusivity and reset:** Crop History and Land Cover (Dominant) paint the
  same parcels, so turning either on turns the other off. A scope change
  (different muni, sales-CSV mode ending) drops the overlay with the scope
  (`resetOverlayToggles` → `turnLandfactsOff`), like Land Cover.
- **Grid dot** in the Land Facts cell always uses the ramp step, whatever
  view the map is in — it answers "how much cropping", not "what now".

## 4. Snapshot archive + provenance

Retains a dated, point-in-time copy of the provincial source data so a
parcel's pre-subdivision size/shape (and later its zoning/dev-plan) can be
recovered — each archived file paired with a **provenance sidecar** that
makes it citable as appraisal evidence.

### 4.1 `r/archive_snapshot.R`
- Copies the current provincial downloads from `mao-assembly/inputs/` into
  `D:\Dropbox\Appraisal\Web\MAOSnapshots\<year>\`, **append-only** (never
  overwrites a prior capture), named `<sourcename><YYYYMMDD>.<ext>` by the
  source file's download date.
- **Geometry (`MBRollGeoPackage.gpkg`) is active**; zoning + dev-plan are
  wired but off — run with `--all` to capture them too.
- Writes/refreshes a **`<file>.meta.json` provenance sidecar** beside every
  archived file (see §4.3). Idempotent: re-running back-fills missing
  sidecars and refreshes config (e.g. a new `source_url`) without
  re-hashing an unchanged file or downgrading an authoritative timestamp.
- Prints a **STALE warning** if a source it archives is > 12 months old.
- Lives in **Dropbox, outside git and the deploy** — never bloats either.
  ~225 MB/geometry snapshot. Consult cold in QGIS/R.

### 4.2 Layout
```
D:\Dropbox\Appraisal\Web\MAOSnapshots\
  2025\  MBRollGeoPackage20250212.gpkg  + .meta.json,  Manitoba_Zoning_*20250222.geojson + .meta.json, ...
  2026\  MBRollGeoPackage20260605.gpkg  + .meta.json,  Manitoba_Zoning_By_Laws20260603.geojson + .meta.json, ...
```

### 4.3 Provenance sidecar (`<file>.meta.json`) — the defensible record
One JSON sidecar per archived file. Fields:

| Field | Meaning |
|---|---|
| `source_date` | the as-of date, read from the **explicit filename date** (operator-set), not mtime |
| `retrieved_at` + `retrieved_at_inferred` | when the file was archived; `inferred:true` means it fell back to mtime (untrustworthy on its own) for a pre-existing/back-filled capture |
| `source_crs` | **CRS as shipped** — e.g. the 2025 Roll Entry GeoPackage ships in `EPSG:3857` (Web Mercator, native areas ~2.4× inflated at MB latitudes) while 2026 ships in `EPSG:26914` (UTM-14N). Always treat a reprojected **metric** CRS as the area-of-record, never the native one |
| `sha256` | content hash of the archived file (immutable identity for citation) |
| `bytes`, `schema_fields` | size + the attribute columns present |
| `source`, `source_dataset`, `source_url`, `license` | where it came from + licence terms to verify |
| `note` | reminder that display shards are simplified — resolve evidence back to this file |

`build_historical_shards.R` lifts these straight into each snapshot's
manifest (`layers[]`), so the same hash/date/CRS/URL travel to the CDN and
into the app.

---

## 5. Historical (as-of-date) compare view

Overlays an earlier **snapshot's** parcels/zoning/dev-plan for a selected
muni so you can compare against today (e.g. a parcel before it was
subdivided). Keyed by **snapshot date** (`YYYY-MM-DD`), not year — two
captures in the same calendar year are two distinct snapshots.

### 5.1 Pipeline — `r/build_historical_shards.R`
- One snapshot = **one dated parcel file**; its date is the `snapshot_id`
  (`YYYY-MM-DD`). For each, shards the three layers (parcels + zoning +
  dev-plan), simplified ~2-3 m, EPSG:4326, **keyed by muni number**. Zoning /
  dev-plan are paired to the parcel snapshot by picking the archived layer
  **on-or-before** the parcel date.
- Writes a per-snapshot **`manifest.json` (schema 2)** carrying each layer's
  source date **and full provenance** (`source_file`, `sha256`,
  `retrieved_at`, `source_url`, `source_crs`, `license`, lifted from the §4.3
  sidecars), the generator `commit`, the `simplify_tolerance_deg`, a
  geometry-accuracy note, and a verify **disclaimer**.
- Writes a root **`index.json` (schema 2)** whose `snapshots` map lists each
  `snapshot_id` with its per-layer source dates + muni count (discovery). Since
  the app pins an immutable CDN commit (§5.2), surfacing a new snapshot means
  bumping that pinned SHA — a one-line app change on republish.
- **Loud field validation:** missing critical **parcel** fields (roll / muni)
  **hard-fail** the snapshot; missing zoning/dev-plan fields warn (§5.8).
- Output → `mb-parcel-history` repo (`OUTPUT_ROOT`).
- Prints a **STALE warning** if the newest snapshot is > 12 months old.
- Usage: `Rscript r/build_historical_shards.R [--year <yyyy>] [--muni <code>] [--index-only] [--require zoning,devplan]`
  (`--year` filters snapshots by calendar year; `--muni` is the fast-test
  path; `--index-only` just rewrites the discovery index; **`--require`**
  hard-fails any processed snapshot missing the named layer(s) — the publish
  wrapper passes `zoning,devplan` so an automated snapshot can never silently
  ship parcels-only).

### 5.2 The data repo + CDN
`mb-parcel-history` layout (served read-only via raw.githubusercontent, **free**):
```
index.json                              # discovery: snapshots + per-layer dates (schema 2)
<snapshot_id>/manifest.json             # provenance + munis { "<muni_no>": { name, parcels } }
<snapshot_id>/parcels/<muni_no>.json    # GeoJSON FC (simplified, 4326)
<snapshot_id>/zoning/<muni_no>.json
<snapshot_id>/devplan/<muni_no>.json
changes/<muni_no>.json                  # weekly outline changes + lineage (§5.9)
changes/_index.json
```
`<snapshot_id>` is the full date, e.g. `2026-06-05/parcels/168.json`.
The app fetches same-origin `/gh-data/mb-parcel-history/<commit-sha>/<path>`,
which the `api/gh-data.js` edge proxy upstreams to
`https://raw.githubusercontent.com/jayschellenberg/mb-parcel-history/<commit-sha>`
with Vercel's edge cache in front — the app **pins an immutable commit**, not
a branch ref, so every client sees one coherent tree. (Until 2026-08-17 this
was jsDelivr, where `@main` served stale geometry for some munis even after
purging; the repo then outgrew jsDelivr's 50 MB package limit entirely — see
MAINTENANCE.md §1b.) On every republish, bump the pinned SHA in
`web/src/arcgis.js` (`HISTORICAL_CDN`) — see MAINTENANCE.md §3. The shard
cache key is stamped with the manifest's build timestamp, so clients
auto-invalidate on the next load.

### 5.3 Frontend
- **arcgis.js**: `fetchHistoricalIndex` / `fetchHistoricalManifest` /
  `fetchHistoricalShard` / `fetchHistoricalLineage` (cache keys bumped to
  `v2`; 1 day for index/manifest, 30 days for the immutable shards/lineage).
  The fetchers' `year` parameter now carries a **snapshot_id** value.
- **map.js**: `historical-parcels` / `-zoning` / `-devplan` sources;
  parcels render as **dashed amber** lines over today's lots, zoning/dev-plan
  as translucent clickable fills **coloured per category** (§5.3.3).
  `setHistoricalData`, `HISTORICAL_LAYER_IDS`
  + `setHistoricalLayerVisible` (one layer), `setHistoricalVisible` (master
  off) + per-layer click tooltips. Parcel tooltips show **lineage** (`← from` /
  `→ became`, with confidence) and a "verify" note; zoning/dev-plan tooltips
  show the as-of by-law plus any **amendment** (`Amended by <by-law> (<from>
  to <to>)`, via `lib/amendment.js` — the shards carry `ZBL_A` /
  `AMENDMENT_DESCRIPTION` / `DPA_BYLAW`) and a "pointer only — verify" line.
  Zoning / dev-plan also get a **hover** tooltip (`wireHistHover`), anchored
  below the cursor so it sits under the parcel / live-zoning tooltip rather
  than fighting it — hovering a parcel with an as-of layer on reads as "the
  parcel, and what it was zoned then". Zoning defers to dev-plan the same way
  the click popups do.
- **main.js**: the **Historical** toggle + **"As of"** snapshot-date picker
  (under Parcel layers, dates grouped by year via `<optgroup>`),
  muni→muni_no resolution from the snapshot manifest, the
  `HISTORICAL as of <date> · Roll <date> · Zoning <date> · Dev Plan <date> ·
  verify vs by-law / title` banner, and a `> 12 mo old` flag.
- **Self-contained:** reads only shard fields — no coupling to the live
  enrichment pipeline (legal/assessment/MASC/land-cover).

#### 5.3.2 The three context layers are opt-in, one toggle each
Each historical layer blankets the WHOLE municipality, so switching all three
on together buried whatever the user had searched for. Measured on Brandon
2025-02-12, the composite wash was **0.256**, of which `historical-zoning-fill`
(0.12) was 49% and `historical-devplan-fill` (0.10) 41% — the parcel fill was
10%, and lightening it alone (0.06 → 0.025) moved the total by 11%, which is
invisible. Every parcel in the muni was also outlined in dashed amber on top.

- A **Layers** row under the As-of picker carries three sub-toggles —
  **Parcels / Zoning / Dev Plan** — driving `setHistoricalLayerVisible`.
  State lives in `historicalLayersOn`; `applyHistoricalLayers()` pushes it to
  the map and to the buttons' pressed state in one place.
- **All three default OFF.** An as-of date on its own draws only the searched
  parcel's as-of boundary (§5.3.1). The status line says so and names the
  control, so an intentionally sparse map can't be mistaken for a failed load.
- State **persists** across toggling Historical off/on and across an As-of date
  change — walking the snapshot dates shouldn't make you re-tick zoning at
  every step. It is not persisted across a reload.
- `historicalGeomByKey` is built whether or not the Parcels layer is on: it
  drives the search highlight, which is independent of these toggles.
- The size-change colour key only prints in the status line when Parcels is
  actually drawing; the counts print either way.
- The sub-toggle ids deliberately do **not** end in `-toggle`, which is the
  selector the URL-state writer uses (`button.overlay-btn[id$="-toggle"]`), so
  they stay out of shared links. The group's "N on" badge does count them —
  it selects on `aria-pressed`.

#### 5.3.3 Historical zoning / dev-plan are coloured per category
Both fills were originally ONE flat colour for every polygon — `#7c3aed` across
all 1,554 of Brandon's zoning polygons, `#0d9488` across all 92 dev-plan ones.
A single colour over a whole city asserts "this is all one zone", and was read
that way: the subject clicked as RHD, the map showed no variation, so the city
looked RHD. The data was never at fault — 409 sampled Brandon parcel centroids
at 2025-02-12 gave 99% zoning / 100% dev-plan coverage and a distribution of
**RSD 47%, RLD 27%, RMD 11%, RHD 1.2%**.

- `setHistoricalCategoryPaint` (map.js, called from `setHistoricalData`) builds
  a `match` expression over `ZONE` / `DES_NAME` and returns legend rows;
  `getHistoricalLegend('zoning'|'devplan')` exposes them.
- Colours come from **`colorForZoneCode`, the same palette the live Zoning
  Layer uses**, so a code is the identical colour in the as-of and current-day
  views. Comparing eras means comparing colours; a per-layer palette would have
  made RSD-then and RSD-now look like different zones.
- **Known collision:** the palette is a hash, so codes can share a colour —
  Brandon 2025-02-12 has `CN` and `OS` both at `#df90d1`. Pre-existing and
  shared with the live layer, but more visible now there is a 24-row legend.
- `#historical-zoning-legend` / `#historical-devplan-legend` are separate boxes
  from `#zoning-legend`, so the as-of and current-day keys can be read side by
  side. Each shows only while its own layer draws, is titled with the
  snapshot_id, and is picked up by the static-map export (`readMapLegends`).
- Opacity 0.35 / 0.30 (was 0.12 / 0.10) — justified because §5.3.2 made these
  opt-in, and switching a zoning overlay on deliberately is a reason to see it.

> **Designation vocabularies are NOT stable across snapshots.** Brandon
> replaced its development plan between 2025-02-12 (92 polygons, 8 designations
> — Residential / The Hub / Commercial …, by-law `95/01/12`) and 2026-06-05
> (7 polygons, 4 designations — General Urban / Employment / Floodway /
> Development Reserve, by-law `7392`). Across such a boundary the designations
> are not comparable and neither are their colours. Read the by-law number in
> the popup before comparing two dates.

#### 5.3.1 The search highlight follows the as-of date
While a snapshot is active, a **Property Search highlights the parcel as it
stood at that date** — the yellow outline and the camera fit both come from the
snapshot shard, not from today's Roll Entry. Without this the two disagreed:
Brandon roll **562264** (1501 BRAECREST DR) was 12.23 ac on 2025-02-12 and is
3.78 ac today after roll 562314 was carved off it, so a search under the
2025-02-12 banner used to highlight (and zoom to) the small modern remnant.

- `lib/historicalHighlight.js` — `indexHistoricalGeometry(shardFc)` keys the
  loaded shard by **(muni, roll)**; `applyHistoricalGeometry(resultFc, index)`
  returns a copy of the result set with as-of geometry swapped in. Pure, unit-
  tested (`test/historicalHighlight.test.js`). Keyed by muni **and** roll
  because roll numbers are unique only within a municipality — a multi-muni
  result set must never borrow another muni's parcel.
- Applied in `setMapData` (so both of a search's pushes get it) and on the
  soil-composition re-push; `refreshAsOfHighlight()` re-draws the current
  result set when the date is toggled or changed, so no re-search is needed.
  It re-fits the camera only when geometry actually moved.
- **Scope: the map highlight only.** The results table, CSV / evidence exports
  and Parcel Snapshot images stay on today's record — those are live-enriched
  (legal, assessment, MASC, land cover) and the shards carry none of it. The
  popup says which boundary it is drawing (`Boundary as of <date>`, from the
  `_asOfGeom` / `_asOfDate` stamps) and repeats the simplified-geometry caveat.
- A roll with **no parcel at that date** (created since) keeps today's boundary
  and is named in the status line — `1 had no parcel at that date (roll 562314)
  — still showing today's boundary` — rather than silently falling back.
  Lineage (§5.6) is not yet consulted here: showing such a roll's *predecessor*
  outline as-of would need a reverse lineage lookup.

### 5.4 Sync — how the two projects stay aligned
- **Generator in the main repo** = one source of truth for the format.
- **Discovery:** the app reads `index.json`; adding a snapshot needs only the
  **pinned CDN SHA bumped** in `arcgis.js` (§5.2) — no other app changes.
- **Self-describing manifests** map muni_no ↔ name per snapshot.
- **Field contract:** `PARCEL_FIELDS` / `ZONING_FIELDS` / `DEVPLAN_FIELDS`
  in `build_historical_shards.R` are what the historical renderer reads;
  the generator uses tolerant field selection so a provincial rename won't
  crash it.

### 5.5 Municipal change over time (amalgamation / annexation)
The app navigates by **today's** municipalities. Handled in two halves:
1. **Historical truth is preserved** — every feature keeps its own
   `Municipality` / `Muni_Name_With_Typ` / `Roll_No_Txt` as of its snapshot,
   shown in the historical tooltip. *(done)*
2. **Navigation by current geography** — for a snapshot that spans a
   reorganization, re-bin each feature to the **current** muni boundary it
   falls within (a spatial join to the live MUNICIPALITY layer) and key the
   shard by that current muni. *(documented TODO in the script — activates
   when the first pre-2015 / post-amalgamation snapshot is archived; it's a
   no-op for all post-2015 snapshots, so the current 2025/2026 shards are
   correct as-is.)*

### 5.6 Parcel lineage index — `r/build_lineage.R`
> **Removed 2026-12-02.** The Historical popup has taken its lineage from the
> weekly change shards since 2026-10-05 (§5.9, `lineageByRoll()`). The
> semiannual `lineage/<muni_no>.json` files, which compared consecutive archive
> snapshots by roll, were read by nothing after that; they were deleted from
> mb-parcel-history and `r/build_lineage.R` now builds the version tables only
> (`--tables`). They remain in that repo's git history.

- **CRS lesson baked in:** the first build returned 0 events because the 2025
  source was `EPSG:3857` and 2026 was `EPSG:26914`, so the intersection
  silently errored to empty. This is exactly why `source_crs` is now recorded
  in provenance (§4.3) and everything reprojects to a common metric CRS.

### 5.7 What lands in the snapshot manifest (provenance summary)
Each `<snapshot_id>/manifest.json` (schema 2) carries, per layer:
`source_file`, `source_date`, `retrieved_at` (+`_inferred`), `source_crs`,
`sha256`, `bytes`, `source_url`, `license`, `munis`, `features` — plus a
top-level generator `commit`, `crs`, `simplify_tolerance_deg`, geometry note,
and a verify `disclaimer`. This is the chain that lets a figure in an
appraisal be traced from the app → the CDN shard → the manifest hash → the
archived source-of-record file.

### 5.8 Loud field validation
`require_fields()` in the shard builder fails **loudly** rather than shipping
silently-degraded data: a **parcel** snapshot missing a critical field
(roll / muni) **hard-stops** the build (without those the app can't key or
render); a zoning/dev-plan layer missing a field prints a warning and
continues (those overlays degrade gracefully) — **unless `--require` (§5.1)
names that layer**, in which case a missing layer, a missing critical field,
or a 0-feature result also hard-fails. The semiannual publish wrapper passes
`--require zoning,devplan`, so an automated snapshot is all-or-nothing.

### 5.9 Parcel change history — the outline a sale actually bought (Oct 2026)
§5.6 compares the semiannual snapshots; this compares **every weekly RollEntry
download**, so a sale can be matched to the outline its roll had on the sale
date. Operations (schedule, quarantine, publish, local testing) are in
MAINTENANCE.md §4a; this section is what the data means and where the app uses it.

- **Key:** LINC = `<3-digit muni>R<roll without '.', left-padded to 9>`
  (`168R707400000`). `Roll_No_Txt` alone repeats across municipalities.
- **Versions, not events:** `r/build_parcel_history.R` keeps one row per outline
  a LINC has had. A new version needs a real reshape: symmetric-difference area
  > max(5 m², 0.1 % of the larger area) — the geometry hash is only a prefilter,
  so re-digitising noise is not a change.
- **Dates are windows.** The province publishes no change dates, so each version
  carries `open_not_before` / `first_seen` / `last_seen` / `close_not_after`
  (snapshot dates). A sale inside a window is **ambiguous** — both outlines are
  candidates. Never a midpoint, and the detection date is never labelled the
  change date, anywhere (popup, grid, CSV).
- **Quarantine:** a download that loses > 0.5 % of LINCs or shrinks > 1 % is held
  back until a repeat confirms it (or `--accept`).
- **Map realignments:** a reshape that keeps its area within 1 %, in a muni and
  snapshot with at least 25 of them, is a province map redraw, tagged
  `realigned` (`tag_realignments()`): no lineage edges, and a sale on it reads
  *Same parcel, map redrawn*. A lone one stays a reshape.
- **Weekly gpkgs** are pruned to the newest 4 once processed (deltas are the
  record); see MAINTENANCE.md §4a.
- **Lineage:** `r/build_lineage.R --tables` links versions (strong edge at ≥ 50 %
  cover; weak edges ≥ 5 % only to explain an otherwise unexplained version —
  `prune_weak_edges()` stops fabric-redraw slivers chaining unrelated lots).
- **Published:** `r/build_change_shards.R` → `mb-parcel-history/changes/<muni>.json`
  (`rolls` → versions; `outlines` = superseded outlines) + `_index.json`, read
  through the pinned `HISTORICAL_CDN` (`web/src/lib/parcelHistory.js`,
  `fetchChangeIndex` / `fetchChangeShard` in `arcgis.js`).

**In the app (Sales Analysis):**
- **Outline at sale** grid column: *Same as today*, *Same since history began*
  (sale predates the first snapshot), *Changed since sale*, *Changed near sale*
  (ambiguous), *Not yet mapped at sale* (new lots are assessed and sold before
  they are mapped), *Roll retired*, *Same parcel, map redrawn* (only map
  realignments since; counts as unchanged in the Outline filter, no dashed
  outline, excluded from Prior outlines). Sortable, most-changed first.
- Parcel popup **Parcel history** section; a sale on an earlier outline gets that
  outline drawn dashed pink (`sale-prior-outlines`). **Historical → Prior
  outlines** overlays every superseded outline in the result municipalities.
- **Historical view lineage** (← from / → became in the as-of popup) is read
  from the same shards at the version alive on the snapshot date
  (`lineageByRoll()`), which replaced the semiannual `lineage/` (§5.6, removed).
- **Retired rolls:** a sale on a roll RollEntry no longer carries is drawn from
  its last outline in the history instead of being left unmatched.
- **CSV export** (sales mode, after *Shape-Derived Basis*): `Outline at Sale`,
  `Outline Change Window (snapshot dates)` — the two snapshots bracketing the
  change, `YYYY-MM-DD to YYYY-MM-DD` — and `Outline Acres at Sale`, filled only
  when one earlier outline certainly sold (`outlineCsvCells()`).
- **Outline filter** (Refine results): Any / Same as today / Changed.
  Group-level (`groupOutlineStatus()`): an assembly is *Changed* if any parcel
  changed, *Same as today* only if every parcel is known unchanged. Censored
  ("since history began"), approximate-pin and not-yet-loaded sales pass neither.
  Has a badge chip and an `Outline at sale` waterfall step.

**Sold rolls that are not on the parcel map.** A sale whose roll RollEntry does
not carry yet gets an **approximate pin** (`lib/unmappedRolls.js`, flagged
`_unmapped`; no outline claim; `resolveUnmappedRolls()` in `main.js`). The
roll's legal comes from the legal index — which includes rolls read from their
own MAO page (mao-scrape's `scripts/fetch_unmapped_rolls.R`, daily, through
MAO's roll search; `r/build_legal_index.R` appends them, `parcels.parquet`
winning on overlap) — or else from the sale record's legal. A legal naming a
quarter / section is pinned there (MB_LegalDesc survey points); a legal with no
survey reference goes to the municipality centre. A roll with no legal at all
is placed by the nearest-numbered mapped rolls (±1000 on the sales path), and
as a last resort at the municipality centre. Up to 500 pins per load; the
popup states the placement basis. MAO's Northern Affairs community
names are mapped to their site names (`northernMuniCandidates()`), and the
status line says how many loaded sales the filters are hiding
(`filteredSalesNote()`).

**Index caching:** `/api/legal-index` and `/api/assessment-index` are requested
with `?v=<manifest generated_at>` (`versionedUrl()` in `web/src/manifest.js`),
so the edge's 7-day immutable cache cannot pin a stale index after a publish.

---

## 6. Evidence-export provenance (CSV + parcel snapshots)

Every export the app produces can end up pasted into an appraisal report, so
each one carries a **self-describing provenance record** answering: *when* it
was pulled, by *which build*, from *what sources*, with *what caveats*.

- **`web/src/lib/provenance.js`** builds the record and renders it two ways
  (pure, unit-tested — `web/test/provenance.test.js`):
  - **`provenanceCsvLines()`** — a `#`-prefixed comment preamble prepended to
    the CSV (single column, blank-row separated from the table, trivial to
    delete in a spreadsheet / skip on re-import).
  - **`provenanceText()`** — a plain-text block written as **`PROVENANCE.txt`**
    inside the parcel-snapshot ZIP.
- **What it records:** export timestamp (UTC), **app commit + build time**,
  row count (+ sales / starred-only flags), the **live provincial source
  URLs** queried at export time (`SERVICE_SOURCES` from `arcgis.js`), the
  **local enrichment data refresh date** + per-dataset schema/rows (from the
  data manifest), an Esri imagery credit (snapshots), and the standing
  **disclaimer** (areas are app-computed approximations; zoning/dev-plan are
  pointers to verify; land-cover is a 2020-raster estimate).
- **App build identity** is baked in at build time by a Vite `define`
  (`vite.config.js`): `__APP_COMMIT__` (from `VERCEL_GIT_COMMIT_SHA`, or
  `git rev-parse` locally) and `__APP_BUILD_TIME__`. `provenance.js` reads
  them through a `typeof` guard so dev/test runs fall back to `dev`.
- **Historical caveat:** if the Historical overlay is active during an export,
  the preamble notes the snapshot date **and** flags that the **exported rows
  are still current/live data**, not the snapshot — the historical layer is a
  simplified visualization; resolve measurements to the source-of-record.
- Wired in `main.js`: `exportCsv()` (the parcels/sales CSV) and
  `handleSnapshotExport()` (the snapshot ZIP). The unmatched-sales CSV is a QA
  diagnostic and intentionally excluded.
- **Filenames** (`csvExportFilename()`, since 2026-09-22):
  - `MAOADF-YYYY-MM-DD-HHMM.csv`, in local time.
  - `MAOADF-starred-<n>-…` for a starred-only export, and
    `MAOADF-unmatched-sales-…` for the unmatched list.
  - The R land template finds these by pattern and ranks them by the date, then
    the time, in the name (`land_find_mao_exports()` in the appraisal-templates
    `base-files/helpers.R`). Renaming the pattern means changing that too.
  - Its assessment column is found as `Assess-<year> ($)` / `Assessment ($)`
    (`land_mao_assess_col()`), so the CSV's assessment header may change with
    the assessment year.

---

## 7. Hosting & cost

- Main app: **Vercel** (deploys from `main`).
- Historical shards: **raw.githubusercontent** off a public GitHub repo —
  **$0**, isolates ~300 MB/snapshot from the main repo + deploy.
- Cold archive: **Dropbox** (already in use), outside git/deploy.

---

## 8. Maintenance / recurring tasks

**The snapshot publish is automated** (task `mb-parcelsearch-semiannual-archive` →
`semiannual-publish-wrapper.ps1`, Jan 1 / Jul 1 04:30): download → archive →
shards → push `mb-parcel-history` → repin the app CDN SHA → push app
→ Vercel. Any failed step emails + ntfy-alerts and stops; the daily
`mb-parcelsearch-history-staleness` watchdog covers a run that never fires at all.
Rows 4-6 below are the **manual fallback** (backfill / off-cycle).

| # | Task | Cadence | Command |
|---|---|---|---|
| 1 | Monthly refresh (legal/assessment/land-cover shards) | monthly | `monthly-refresh.bat` → review `git status`, commit, push |
| 2 | **Snapshot publish (end-to-end)** | **semi-annual, scheduled** | `mb-parcelsearch-semiannual-archive` → `semiannual-publish-wrapper.ps1`; by hand: run that script, or `-TestAlert` to check the alert path |
| 3 | **Staleness watchdog** | **daily, scheduled** | `mb-parcelsearch-history-staleness` → `history-staleness-check.ps1`; register via `schedule_history_check.ps1`; `-DryRun` / `-TestAlert` |
| 4 | Snapshot archive only (no publish) | as needed | `Rscript r/archive_snapshot.R` (or `--all`) |
| 5 | Build a snapshot's shards by hand | backfill | `Rscript r/build_historical_shards.R --year <yyyy> --require zoning,devplan` → commit/push `<snapshot_id>/` + `index.json` in `mb-parcel-history` |
| 6 | Rebuild the lineage tables by hand | after a history rebuild | `Rscript r/build_lineage.R --tables` (§5.9) |
| 7 | Land-cover shards / Detailed tiles | mao-assembly rerun / new raster | inside `monthly-refresh.bat` / `Rscript r/build_landcover_tiles.R` |
| 8a | **Assessment Parcels vector tiles** | **monthly, scheduled** | `mb-parcelsearch-parcel-tiles` (16th, 03:00) → `rebuild-parcel-tiles.ps1 -IfStale -Publish`; register via `schedule_parcel_tiles.ps1` (**elevated**); `-IfStale` alone is a safe dry run, `-TestAlert` checks the alert path. See MAINTENANCE.md §1e |
| 8 | Provincial land-cover inputs (mao-assembly) | ≥ annual | manual MB Open Data download into `mao-assembly/inputs/`, rerun mao-assembly (the snapshot path auto-downloads separately) |

The automated wrapper repins an **immutable commit SHA**, and
raw.githubusercontent serves any pushed commit immediately — no purge step
exists or is needed on either the automated or the manual path. (The old
jsDelivr purge instruction died with the jsDelivr hosting, 2026-08-17.)

---

## 9. Freshness / staleness (the 12-month rule)

| Signal | Where | Threshold |
|---|---|---|
| Current data banner | app (top of search) | hidden ≤ 180 d · amber 181-365 d · red > 365 d (MAO scrape is semiannual) |
| Historical archive | app historical banner | `> 12 mo old` tag |
| Provincial source | `archive_snapshot.R` console | `!! STALE` > 12 mo |
| Newest snapshot | `build_historical_shards.R` console | `!! STALE` > 12 mo |
| **Snapshot overdue (watchdog)** | `mb-parcelsearch-history-staleness` (daily) → email + ntfy | newest **built OR app-pinned** snapshot > **215 d** (~1 mo past cadence) |
| **Layer shrank on download** | `download_provincial_snapshot.R` (in the publish) | **aborts** the publish if a layer is > 2% smaller than the newest published manifest (`PROVINCIAL_ACCEPT_SHRINK=1` to override) |

If any fires, run the matching task in §8. The watchdog is the backstop for a
publish that never ran; the shrink guard is the backstop for a truncated
provincial download becoming the archived source-of-record.

---

## 10. Script & file reference

| Path | Purpose | Output |
|---|---|---|
| `r/build_landcover.R` | bridge mao-assembly Parquet → land-cover shards | `web/public/data/landcover/**` |
| `r/build_landcover_tiles.R` | 2020 raster → WebP tile pyramid (scratch) | `build-cache/landcover-tiles/xyz/**` |
| `r/pack_landcover_pmtiles.R` | pyramid → PMTiles archive; `--publish` to R2 | `mb-landcover.pmtiles` (→ R2) + `web/public/landcover-pmtiles-meta.json` |
| `r/archive_snapshot.R` | archive provincial downloads (dated, append-only) + provenance sidecars | `…\MAOSnapshots\<year>\` + `<file>.meta.json` |
| `r/build_historical_shards.R` | archive → per-snapshot per-muni shards + provenance manifests | `mb-parcel-history\<snapshot_id>\**` |
| `r/build_lineage.R` | version-based lineage tables (`--tables`) for the change shards | `history/lineage_*.parquet` |
| `r/download_provincial_snapshot.R` | fetch the 3 provincial layers from ArcGIS (count-verified pagination + shrink guard) into staging for the automated publish | staging `inputs/` |
| `semiannual-publish-wrapper.ps1` | end-to-end automated publish (download → archive → shards → push → repin app); task `mb-parcelsearch-semiannual-archive` | data repo + app repin |
| `history-staleness-check.ps1` / `schedule_history_check.ps1` | dead-man watchdog: alert if the newest built/pinned snapshot is overdue / register the daily `mb-parcelsearch-history-staleness` task | email + ntfy |
| `r/build_ortho_tiles.ps1` | tile a downloaded aerial ortho mosaic (ECW/GeoTIFF) → raster PMTiles for the optional "Aerial" basemap (§10.1) | `<name>.pmtiles` (→ R2) |
| `r/build_mli_ortho.ps1` | acquire and mosaic the complete MLI southern-Manitoba Ortho Refresh source set | `D:\MBOrtho\mb-mli-ortho-2007-2013.pmtiles` |
| `r/build_mli_imagery_years.R` | combine the MLI ortho grid + flight records into local acquisition-year polygons | `web/public/mli-imagery-years.geojson` |
| `web/scripts/build-places.js` | NRCan CGNDB bulk CSV → Manitoba populated places, each resolved to its containing municipality (point-in-polygon, build time) | `web/public/mb-places.json` |
| `web/src/lib/placeSearch.js` | map-corner place search: name folding, match ranking, the control itself | — |
| `web/src/lib/landcover.js` | shared bucket defs + display gate (`LAND_COVER_MIN_ACRES`) | — |
| `web/src/lib/provenance.js` | evidence-export provenance record + CSV/text renderers | — |
| `web/src/arcgis.js` | `fetchLandCover*`, `fetchHistorical*` / `fetchHistoricalLineage` (CDN) fetchers, `SERVICE_SOURCES` | — |
| `web/src/map.js` | land-cover + historical map layers, setters, tooltips (+ lineage) | — |
| `web/src/main.js` | toggles, handlers, banners, CSV export, snapshot export, wiring | — |
| `web/src/snapshotExport.js` | parcel satellite-snapshot ZIP (+ `PROVENANCE.txt`) | — |
| `web/charts.html` + `web/src/charts/main.js` | the Sales Charts page (§10.0.2): pages, map and chart tabs, controls, builders, Comparables / Excluded records panels, the work file | — |
| `web/src/charts/chartMap.js` | the charts page's MapLibre maps (boundaries, subject pin and ring, comp labels, hover tip, popup actions, PNG) | — |
| `web/src/lib/compTags.js` | comp tags and exclusion reasons: keys (rolls + date, `canonicalRoll`), the three ordered lists, labels, shared storage keys (§10.0.2) | — |
| `web/src/lib/chartRender.js` | SVG renderers (scatter, box plot, stacked bars, histogram with a nominal layer behind, count bars, table card), `R_STYLE`, the 6.5×3.5 PNG export | — |
| `web/src/lib/salesCharts.js` | sale records (incl. `vacancy`), regressions, `logTrend` (% per year with its 95% range), CMS2 trim, S/A flag, ag roll-up; `saleTagInput`, the one derivation of a sale's tag key fields | — |
| `web/src/lib/spatialSmooth.js` | penalised thin-plate spline regression (REML), held to mgcv by `test/spatialSmooth.test.js` (§10.0.2) | — |
| `web/src/lib/locationMaps.js` + `web/src/workers/locationMaps.worker.js` | isovalue and location-effect surfaces, bands, captions; fitted off the main thread (§10.0.2). Same file in the Winnipeg app | — |
| `web/src/lib/workFile.js` | the charts page's work-file zip: CSV (Excel formula guard, BOM), `summary.html`, entry names (§10.0.2) | — |
| `web/src/lib/salesWater.js` / `salesWaterfall.js` / `salesMapColors.js` / `criteriaLine.js` / `basemapStyle.js` | water analysis; filter waterfall; map colouring; subtitle criteria line; the charts map's basemap (held to `map.js` by `basemapStyle.test.js`) | — |
| `r/export_rollentry_geojson.R` | gpkg → newline-delimited GeoJSON for the tile build (GDAL vectortranslate, ~12s) | `tiles-build/rollentry.geojsons` |
| `web/scripts/build-parcel-tiles.js` | derives `_rollDisplay`/`_civicAddress`/`_acres`, writes the three tile layers (`parcels`, `parcels-labels`, `parcels-du`), runs tippecanoe, band-checks and promotes. `--promote-only` finishes a run whose tiling already succeeded | `web/public/parcels.pmtiles` + `parcels-pmtiles-meta.json` |
| `rebuild-parcel-tiles.ps1` | both steps with logging + failure alerts. `-IfStale` skips when the gpkg is unchanged, `-Publish` uploads to R2 and size-verifies, `-TestAlert` proves the alert path | `logs/parcel-tiles-*.log` |
| `schedule_parcel_tiles.ps1` | registers `mb-parcelsearch-parcel-tiles` (16th, 03:00, S4U). **Run elevated** | — |
| `web/src/lib/mlsAreaLookup.js` | MLS area at a point, for the MLS Area line in parcel popups and chart tooltips | — |
| `web/src/lib/muniParcelRecords.js` | popup resolver — full record + zoning by roll number, on click | — |
| `web/src/lib/polygonCentroid.js` | bbox midpoint, shared by the map and the tile builder so label placement cannot drift | — |
| `web/eslint.config.js` | `no-undef` as an error, gating `npm test`. Exists because Rollup treats an unresolved identifier as a global, so a missing import ships green | — |
| `web/vite.config.js` | bakes `__APP_COMMIT__` / `__APP_BUILD_TIME__` for export provenance | — |
| `MAINTENANCE.md` | operator quick-runbook (subset of §8) | — |
| `DATA-ARCHIVE-PLAN.md` | original design/decision record — **superseded 2026-07, design rationale only**. What shipped differs (semi-annual not annual; all three layers active). Never audit cadence from it: `MAINTENANCE.md` §2-4 is authoritative | — |

### 10.0.1 Place search (map top-left)

A search box in the map's only free corner answers "which RM is this town
in?" — the question that otherwise costs a pan-and-squint across the
municipal boundary layer. Type `Souris`, and the hit reads
**Souris · Town · SOURIS-GLENWOOD (MUNICIPALITY)** before you click it.

Picking a hit does three things, in order: sets the Property Search
municipality dropdown to that RM (so Search is one click away, no retyping),
flies to the place, and pins it with a popup repeating the three facts. The
muni-change handler's own fly-to-the-whole-RM is deliberately superseded a
macrotask later by the fly to the town — both start within a frame, so the
wider framing never visibly begins.

Backing data is `web/public/mb-places.json` (~1,969 places, 138 KB), built by
`scripts/build-places.js` from NRCan's Canadian Geographical Names Database.
It covers far more than the 183-row municipal boundary file: unincorporated
localities (Ninette, Kelwood, Elphinstone), local urban districts, northern
communities, railway points and reserves — reserves carrying the
"Indian Reserve" label so they never read as ordinary towns.

Three design points worth keeping:
- **The RM is precomputed.** Point-in-polygon runs in the build script, not
  the browser. No geometry work, no second lookup, no wait.
- **The file is bundled, not fetched from an API.** The production CSP pins
  `connect-src` to a fixed allowlist that includes neither NRCan nor any
  geocoder, and a static asset needs no key, can't be rate-limited, and works
  offline. (The existing Mapbox token is URL-restricted and scoped to the
  route planner; geocoding through it was considered and rejected.)
- **The pin is a DOM Marker, not a style layer.** Generate Map reads the WebGL
  canvas, so the pin guides the eye on screen without printing itself into an
  exported report image.

Name matching folds accents and punctuation both ways, so `ile des chenes`
finds *Île-des-Chênes* and `ste rose` finds *Ste. Rose du Lac*. Results rank
by match tier (exact → prefix → word-start → substring), then by place type,
so `Gimli` puts the town above Gimli Industrial Park.

**Trap — a map control that clips its own dropdown.** The control class is
`maplibregl-ctrl` and deliberately NOT `maplibregl-ctrl-group`. The group
class carries `overflow: hidden`, and the results list is absolutely
positioned *below* the container's own box, so with that class the entire
dropdown is clipped away: it stays in the DOM, `textContent` reads back
perfectly, every script-driven test passes, and nothing is ever painted.
This shipped once and reached production, because DOM presence had been
used as a stand-in for visibility. `.place-search { overflow: visible }`
now defends the same ground from the CSS side.

The lesson generalises to anything overlaying the map: **verify paint, not
presence.** `document.elementFromPoint()` over each row, asserting the hit
lands inside the list, is the check that catches this class of bug — the
map pane is `overflow: hidden` too, so a dropdown can also be cut off by
running past the pane's bottom edge. `_fitToMap()` caps the list per render
to the room actually left below the input, which is why the cap is computed
rather than a CSS constant: the workspace splitter resizes the map at
runtime.

### 10.0.2 Sales Charts page (`charts.html`)

Sales Analysis → **Charts** opens a second page that plots whatever the grid is
showing, tracked live. It ports the CMS / CMS Charts / Ag-CMS pages of Jason's R
land template (`D:\Dropbox\Appraisal\RProjects\appraisal-templates\land\`), and
is styled to look like those charts. Built 2026-09-22/23 (PRs #128–#138), then
reshaped 2026-10-06/07 (PRs #170–#173) into LandShiny's two-row layout with a
downloadable work file, numbered comparables and Land Sets, and exclusion
reasons — the lighter, no-R path to the land template's work-file output
(Jason: "a lightweight tool for people who may not use R/shiny — not a
replacement, another path to the same end result").

**How it gets its data.** The main window projects its rows to one record per
SALE (`saleRecordsFromRows`, `web/src/lib/salesCharts.js`) and posts them over a
`BroadcastChannel` (`mbps-sales-charts`) on every grid render. Every row goes
over, unticked ones included, flagged `excluded`. Each record carries its grid
row keys, rates ($/lot, $/acre, $/SF, $/front foot), sizes, the S/A ratio, member
water and flood stamps, and a farmland roll-up (`saleAgFacts`: acre-weighted mode
for MASC / CLI / soil / cover, acre-weighted mean for cover shares). The message's
`meta` carries the subject (location, acres, frontage, cultivated %, distance to
water, total assessment), the filter waterfall, and the filter settings that the
subtitle states. Clicking a dot sends `set-excluded` back, and the main window
unticks those rows (`applyChartsExclusion`): the grid stays the one source of the
selection, so the charts, the map and the CSV export always agree.

**Pages** (order set by Jason): **ADF Overview** · **CMS Charts** (was Land
Price/Unit) · **Agricultural** · **Total/Per Lot Price** · **Water**. Since 2026-10-06 each page follows
LandShiny's layout: a row of **map tabs** on top and a row of **chart tabs**
below, each tab showing two side by side at half the page width (stacking below
900px). The tab sets are `PAGE_MAPS` and `CHART_GROUPS` in `main.js`; a chart
whose title no `CHART_GROUPS` pattern matches lands in a "More" tab rather than
vanishing. The chosen sub-tab per page and row persists (`opts.subTabs`). The
old Map tab folded into Land Price/Unit, one map per former colour-by mode.

| Page | Map tabs | Chart tabs |
|---|---|---|
| ADF Overview | Price & Year · Isovalue · Location effect | Over Time & Size · Zoning & Distance · Sales by year · Distributions · Sale/Assessment |
| CMS Charts | Comparables · Price & Lot Size · Year & Zoning · Water Influence | Over Time & Size · Zoning & Distance · Sales by year · Distributions · Sale/Assessment |
| Agricultural | MASC & CLI | MASC Rating · Cultivation & Soil · CLI & Land Cover · Cover Mix · Sale/Assessment · S/A Distribution |
| Total/Per Lot Price | Price per Lot | Total Price · Per Lot · Per Lot by Distance & Assessed |
| Water | Water Class | Influence & Class · Flood & Water Body · Size & Distance · Summary & Premium · Paired Sales |

**ADF Overview** (2026-11-01, the land dashboard's first page). The NEAR
MARKET where every other page charts the CMS: every sale the search loaded, less
the first three filter steps -- unticked municipality, nominal and far-flung
sales -- whatever the analysis filters after them did (`lastAdfRows` in
`web/src/main.js`; exact because those three run first, and the pass throws if
`ADF_STEPS` stops being the first steps). Posted as `adfRecords` beside
`records`. The page runs the CMS page's builders with `scope = 'adf'`
(`withScope()` in `charts/main.js`): the criteria line says ADF and states the
span of the near market, the percentile trim is off, and a click does nothing,
since an ADF sale is not a grid tick.

Its two fitted map tabs port `helpers.R` sections 28 / 28b
(`web/src/lib/locationMaps.js`, `lib/spatialSmooth.js`), fitted in a worker
(`workers/locationMaps.worker.js`) keyed on what was sent:
- **Isovalue** -- price per unit smoothed over location by a thin-plate spline
  on log value (REML), blank beyond the auto mask, 15 sales minimum, bands over
  the 2nd-98th percentile. Time-adjusted by the set's own trend fitted on LOG
  value (a % per year), not the template's dollars: a dollar trend across bare
  land and house lots took 247 of 1,063 Springfield sales to zero.
- **Location effect** and its **uncertainty** -- log(price) ~ parcel size + sale
  date + zoning + property type + water influence + cultivated % + s(x, y); the
  map is the s(x, y) term as +/- % against the sales' average location, beside
  the half-width of its 95% band. 150 sales minimum; a control under half
  recorded is left out and named.
The smoother is not mgcv (knot-based thin-plate splines, not mgcv's eigen
basis), so `test/spatialSmooth.test.js` holds it to an mgcv 1.9.4 fit of the
same data: location term r > 0.995, standard errors within 20%.

**Honesty rules on both pages** (2026-11-01):
- **Sales switch: All / Bare land / Improved**, applied to ADF Overview and
  CMS Charts alike, by the main window's own group rule (`vacancy` on each
  record: every parcel vacant = bare land, any known building = improved,
  neither when assessment data is missing). With the switch on All, the line
  under the status warns whenever the near market mixes the two: a price per
  acre across both measures buildings as well as land.
- **Trend basis defaults to a percent per year** fitted on log price
  (`logTrend` in `lib/salesCharts.js`), with its 95% range, and is NOT applied
  when that range spans zero ("no measurable trend"). The dollar-per-day basis
  (the R template's) is still a choice; under it, sales carried to $0 are
  counted in the note. A stored 'fitted' setting from before moves to the
  percent basis once (`adjBasisV2`).
- **Location-effect cells whose 95% band includes zero are drawn faded**, and
  the caption says what share of the map that is (on the Winnipeg site's 471
  land sales, which share this code, it was 81%).
- **Isovalue bands are log-spaced** (equal ratios, two significant figures),
  so a set spanning bare land and town lots does not spend one colour on most
  of the map; the isovalue map applies its own trend only when measurable;
  improved sales map total price, not price per acre.

**Sales by year, Distributions, Sale/Assessment** (2026-11-01) are on both
ADF Overview and CMS Charts: count bars per calendar year (`drawCountBars`), the
price-per-unit histogram with the time-adjusted rates in front of the nominal
ones on one bin grid (`drawHistogram`'s `back`) beside the size histogram, and
the sale/assessment ratio over time and its distribution.

**Comparables map** (2026-10-20, Jason's hand-built report maps as the model):
the subject as a red pin with a "Subject Property" callout, each tagged comp as
a pin coloured by property type (Residential orange, ICI blue, Agricultural
green, Other purple; family from `lib/primaryProperty.js` `familyOf`, i.e. MAO's
Sale Type Group, falling back to the structure descriptor) or all one colour,
and a callout per comp: `Sale #3 – $12,108/ac`, the total price, both (two
lines), or the number only. Rates are as sold, in the page's unit. Default is
tagged comps only; "All ticked sales" adds untagged ones as unlabelled pins.
Callouts are images (exact size known) placed by `lib/compLabelLayout.js`:
beside the pin when clear, otherwise out on rings with a leader line, leaders
never crossing, labels held in place across small pans, and the zoom buttons
and attribution kept clear. Up to four maps (`opts.compMap.maps`), each with a
property-type filter, optional title, own view and Fit button, for a set too
crowded for one map; all are in the work file.
Beside the first comp map sits the **comp table** (2026-10-20, after his
report's sales grid): Sale No., Roll # (prefixed with the municipality when it
is not the subject's, "Springfield - 44060"), Location (address, else the
legal), Sale Date (22-Jan-26), Sale Price, Lot Area and Price per unit in the
page's unit, Zoning and a Comments box, (headings #, Roll #, Location, Date, Price, Lot Area, Zoning, Price/Acre or
/SF or /Front Ft, [Price/Lot], Comments — Jason 2026-10-21) then the unadjusted value indicators
(mean / high / low / median of the rate and the size). It lists the first
map's sales in comp order. Comments (`opts.compComments`, keyed by sale tag
key) and the editable title (`opts.compTableTitle`) ride in opts, so job files
carry them. Copy for Excel (tab-separated), CSV, and a table in the work file.
**Per lot** (2026-10-20) is a callout choice, not a fourth size unit (the
unit drives the price-by-size charts, and a lot has no size): "Sale #3 –
$85,000/lot" from the record's `ppl` (sale price / parcel count). Only while it
is picked, the table adds a Price per Lot column ("$180,000 (4 lots)" on a
multi-parcel sale) and per-lot value indicators.

Map notes:
- Sales are points at the mean of their parcels' centres, and from zoom 10 in
  each sale's **parcel outlines** too (2026-10-07; `OUTLINE_MINZOOM` — not the
  tiles' own zoom 8, because tippecanoe thins the densest zoom 8–9 tiles to its
  size cap, keeping 29–72% of the Winnipeg-area parcels in the 2026-10-04 build,
  so a spread set of comps framed at 8–9 outlined some sales and not others), in the dot's colour: the
  maps read the site's own `parcels.pmtiles` (source-layer `parcels`, URL shared
  with the main map through `lib/parcelTilesUrl.js`) filtered to the sales'
  parcels, so no geometry crosses the BroadcastChannel. The match key is
  **municipality + raw roll** (`Muni_Name_With_Typ|Roll_No_Txt`, the records'
  `parcelKeys`), never OBJECTID: OBJECTIDs are reassigned between the monthly
  parcel exports (Ritchot roll 100 was 7969 in the 2026-09-13 snapshot the tiles
  were cut from and 3203 in the live service), so an id match silently drew
  nothing. Only ticked sales are drawn; sales without the mapped value are
  faint grey context dots, under the rest and left out of the framing.
- The subject is a red teardrop pin drawn as a style icon (`subjectPinImage`),
  so it prints into the PNGs; the Sales Analysis distance filter is one
  labelled ring. Hover any dot for its details; click for the popup with
  Exclude / Include.
- Maps are kept per key in `pageMaps`; a fit made while a map has no size (its
  tab hidden) waits for its first sized `resize()`, and the padding scales
  with the map.
- **Comp labels** (2026-10-07) avoid each other and the subject pin: each
  tries above its dot, then the other sides and corners (`LABEL_ANCHORS`,
  `text-radial-offset`), comps placed in number order (`labelRank`), and the pin
  claims its space (`icon-ignore-placement: false`). In a crowd no side fits —
  far zoomed out — a number waits for a closer zoom; its red ring always draws.
- **Flood "None" vs "unknown"** (2026-10-07; grid Flood column, popups, CSV and
  the Water page): a roll missing from its municipality's flood shard is
  outside every zone, and so is every roll in a municipality missing from a
  *loaded* flood index — `r/build_flood.R` intersects every parcel in the
  province and writes shards only for municipalities with a hit (77 of 186; the
  other 109 are the northern, Interlake and western ones the nine layers do not
  map). Both read "None": outside every mapped screening layer, not "no flood
  risk". Only an index that failed to load reads "unknown"
  (`fetchFloodForMuni`). Restricting the build to a region would break this —
  the build script and `flood.test.js` both say so.
- The Agricultural page's MASC map colours by the acre-weighted mode rating,
  the CLI map by class 1-7 on a green-to-red ramp. The Water page's map shows
  only water-influenced sales by their strongest water class.
- Front feet: the Agricultural page draws per acre (`withPageUnit`).

**Ag consistency filters** (2026-10-07) — the land template's CMSAG1 in its
"rate" mode. A bar at the top of the Agricultural page: a cultivated-% band and
keep-chips for the MASC ratings, CLI classes and dominant covers among the
ticked sales (no chip ticked = no filter). The page then fits its **own** set:
`cmsFor` (cache key `<metric>|ag`) narrows the ticked sales with
`agConsistent`, sales outside are drawn hollow and fitted by nothing, and the
page's trend and time-adjustment rate come from that set; its caption quotes
"Per year (all ticked)" beside it. Every other page keeps the wide set. As in
R, a sale with no value for an attribute is kept. The filters show in the
subtitle ("; Ag: Cultivated 50–100%; MASC A, B"), the waterfall (Agricultural
page only), the work-file summary's settings and market-conditions table, and
the job file (they live in the charts opts, `agCons`). Rules:
`lib/agConsistency.js`, tested in `agConsistency.test.js`. R's "both" mode —
narrowing every page — is the main window's own MASC / CLI / cultivation
filters.

**Status line** (2026-10-07): "Live — 24 sales: 23 ticked, 1 unticked · 23
ticked parcels". It used to read "23 sales (1 excluded)", which looked like a
different count from the grid beside it.

**Controls.**
- Size unit: Acres / Sq ft / Front ft.
- Nominal / Time-adjusted rates.
- Fitted trend, or a stated %/yr.
- Effective date.
- Distance from the subject or from Winnipeg.
- Trim to percentiles (the template's CMS2).
- Freeze, Table view, Show excluded.
- Maps: a municipal-boundaries checkbox (each colouring is its own map tab).
- **Company** (signs every caption and PNG).

All options persist in `localStorage` (`mbps_charts_opts_v2`), except Freeze and
the effective date. **A stale persisted setting (the unit especially) is the
first suspect when a tab "has no data".**

**CMS tools.**
- *Click-to-exclude*: clicking a dot unticks the sale in the grid (and opens
  the Excluded records panel on it for a reason); a pale dot can be clicked
  back in. **Shift**-click tags the sale as the next comparable instead.
  The axes fit only the sales in use, so excluding an outlier rescales the
  chart; an unticked sale outside that range is not drawn. Under any chart
  with unticked sales, a **Restore N unticked sales** link re-ticks them.
- *CMS2 percentile trim*:
  - trims to the 5–95th percentile by default, using R type 7 quantiles, and only
    when there are 6 or more sales;
  - trims per measure;
  - refits the rate on the trimmed set and shows the untrimmed rate beside it.
- *Sale/assessment review flag*: the template's grades.
  - Bare-land sales are graded against the **land** assessment only.
  - Other sales are graded against the total, which on bare land would include a
    house built since the sale.
- *Filter waterfall*: every `fail('…')` label in `filterCsvRowsByOtherSearches`
  must be listed in `SALES_FILTER_STEPS` (guarded by `salesChartsCms.test.js`).

**Look and export.** One table, `R_STYLE` in `web/src/lib/chartRender.js`, holds
the template's styling:
- Arial, red4 bold titles.
- Steel-blue points, all one size.
- Trend lines: linear black, cubic red4 dashed, power purple dotted.
- Set2 colours for the top 8 zones.
- A dashed blue Subject line on every scatter where the subject has an x value.

The subtitle is the template's criteria line, `CMS; <km> from <ref>; <size>;
<Mon-YYYY> to <Mon-YYYY>`. Each part states the Sales Analysis filter where one
is set, and the span of the charted sales where it is left open
(`web/src/lib/criteriaLine.js`).

The caption lists the figures (no R²; per-day rate to 4 decimals) and ends
`| <Company>`. Every chart card and the map keep the template's **6.5 × 3.5 in**
shape, and the PNG export composes to exactly **1950 × 1050 px**
(`exportChartPng` → `renderChartPng`). The grey notes under each chart are on
screen only; they are not part of the PNG. Comp labels, the subject pin and
the distance ring are drawn into the SVG or the map canvas, so they are.

**Where to change what.**

| To change… | Edit |
|---|---|
| Colours, fonts, line styles | `R_STYLE` in `chartRender.js` |
| A chart's content | `buildRateCharts` / `buildAgCharts` / `buildTotalCharts` / `buildWaterCharts` in `web/src/charts/main.js` |
| Which chart sits in which chart tab | `CHART_GROUPS` (title patterns, two per tab) |
| A page's maps and map tabs | `PAGE_MAPS`; the Land Price/Unit maps are `paintRateMaps`, the others `buildAgMaps` / `buildPplMap` / `buildWaterMap`, all through `paintMap` |
| Map styling (circles, tag ring and label, subject pin) | `createSalesMap` / `subjectPinImage` in `web/src/charts/chartMap.js` |
| What reaches the charts | `saleRecordsFromRows` and `publishSalesCharts` |
| What the work file holds | `buildWorkFile` / `summaryModel` / `saleCsvColumns` in `main.js`; formatting in `lib/workFile.js` |
| Tag / reason rules, storage keys, suggested reasons | `lib/compTags.js` |

#### Work file

The **Work file…** button in the header opens a list of every chart and map on
every page, ticked by default; one with nothing to draw is listed greyed "no
data". Unticked choices persist (`mbps_charts_workfile_v1`). **Download zip**
writes `work-file-<subject roll>-<date>.zip`:

| File | Holds |
|---|---|
| `summary.html` | One self-contained page (images embedded, opens offline): subject, settings and criteria line, market conditions (CMS1, plus CMS2 when the trim applies), the filter waterfall, the numbered Comparable sales and Land Sets, the CMS (every ticked sale), Excluded records with reasons, then every ticked chart and map grouped by page. |
| `comps.csv` | The tagged comparables in comp order; every ticked sale when none are tagged. |
| `land-set-1.csv` / `land-set-2.csv` | Each Land Set in order, when used. |
| `cms.csv` | Every sale: Comp #, Land set, Exclusion reason, In / Trimmed / Excluded. |
| `excluded.csv` | The unticked sales with their reasons, when there are any. |
| `charts/NN-<page>-<title>.png` | Each ticked chart and map at 1950 × 1050 — byte-for-byte what its own PNG button gives, rendered from the spec the card registered (`chartExportSpec`). |
| `tables/*.csv` | The table cards (water summary, premium, paired sales). |

**Embed the images** (a checkbox in the dialog, on by default, remembered):
on, `summary.html` is one file that opens anywhere; off, its images are
links into the zip's `charts/` folder, so the summary is ~10 KB and the zip a
fraction of the size, but it shows its images only once the zip is unpacked
(the page says so).

The CSVs carry raw numbers, ISO dates, a UTF-8 BOM, and nominal and adjusted
$/unit side by side whatever the Nominal toggle says; text opening with
`= + - @` is prefixed with `'` so Excel cannot evaluate it.

Other pages are built **off-screen** through the same builders (under a
temporarily switched `opts.tab`), every map tab painted so the list can mark
the empty ones. Maps cannot be captured off-screen: MapLibre has to paint, so
the export shows each page and map tab holding a wanted map (`MAP_HOME`),
waits for its maps to go idle (15 s cap, `whenIdle`), captures, and restores
the page and sub-tabs it started on. If a map timed out (a hidden window gets
no animation frames) the status line warns that its image may be blank — keep
the window in front. Everything else is snapshotted before the first await, so
a republish mid-export cannot mix two sets of sales. With every map ticked the
zip runs ~20 MB, nearly all of it `summary.html`'s embedded images.

#### Comparable tags

The R template's `CompetitiveSales` / `CompetitiveSales1` /
`CompetitiveSales2` as three ordered lists — numbered comparables, Land Set 1
and Land Set 2 (`web/src/lib/compTags.js`).
- **Keyed on rolls + sale date**, never the sale id MAO renumbers between
  exports. Rolls are canonicalised (`canonicalRoll`: "100.000" = "0100" =
  "100"; "3200.100" keeps its ".1"), because the grid restamps a roll's display
  form mid-load. A tag whose sale is filtered out stays listed, greyed.
- **Tagging on the charts page:** Shift-click a dot on any chart (next comp, or
  untag); click a sale on a map for Add/Remove buttons per list; or the Tag
  column (C / L1 / L2) in Table view. **In the main grid:** the ★ (below).
- **The Comparables panel** under the filter waterfall lists each list in order
  with its adjusted rate: ↑ ↓ renumber, × removes, *Copy comp roll numbers*,
  *Clear all tags*.
- **Labels:** "1", "2"… for comps and "L1-n" / "L2-n" for the Land Sets, with a
  red ring, on every scatter and box plot (`setPointLabeler` →
  `drawPointLabels`) and every map (`sales-tag-ring` / `sales-tag-label`).
- Stored in this browser (`mbps_charts_comp_tags_v1`) and followed live by
  every open charts tab and the main window through the storage event.

#### Excluded records

The R template's Excluded Records card. A panel under Comparables lists every
unticked sale with a reason box — suggestions (Nominal transfer, Non-arm's
length, Assembly, Outlier, Not comparable, Includes improvements, Forced sale)
or free text — and *Include again*. Excluding by a chart dot or the map popup
opens the panel on that sale with its box focused. Reasons save on change,
keyed on rolls + sale date (`mbps_charts_excl_reasons_v1`), and outlive a
re-tick. The panel does not redraw while a reason box has focus, so a republish
from the main window never wipes half-typed text. Reasons show in the tooltip,
`cms.csv`, `excluded.csv` and the summary.

#### The main grid: ★ = numbered comp, untick asks why

Jason, 2026-10-06: "Star = comp tag". In the Sales Analysis grid the ★ IS the
numbered comparable: starring a sale makes it the next comp and the star reads
★1, ★2…; unstarring removes it and renumbers the rest (`paintStar`,
`repaintStars`; phone cards copy the row star's text, so they show it too).
- Stars stay **per parcel** (`mb_favorite_sales_v1`), which still drives
  starred-only export, Route Starred and the map highlight. A repeat-sold
  parcel therefore stars on all its sale rows, but only the sale clicked gets
  the number. `syncStarsFromTags` stars or unstars a sale's parcels when the
  charts page tags or untags it.
- **Number starred (n)** (2026-10-07) numbers stars made before the star became
  the comp — they come back starred but unnumbered. The amber button beside
  Columns shows only in Sales Analysis and only while some starred, ticked sale
  on the grid has no number; one click appends those sales to the comp list in
  the grid's **current sort order** (sort by date or $/Acre first to choose the
  numbering), once per sale, after any existing numbers. Unticked sales are
  skipped (`unnumberedStarredSales` / `numberStarredSales`; refreshed from
  `refreshRouteStarredBtn` and `applySelectionToMapAndCharts`).
- **Land Sets from the grid** (2026-10-07): right-click (or Alt-click) a star
  for the tag menu — Comparable, Land Set 1, Land Set 2, each a toggle naming
  its number (`openTagMenu`). The Comp line keeps the star rule (adding stars
  the parcel, removing unstars it). Land Set places show beside the star:
  "★2 L1-3", "☆ L2-1".
- **Unticking** a sale's checkbox opens a small reason popover
  (`openReasonPrompt`): Enter/Save keeps it, Escape/Skip leaves it blank,
  clicking away keeps what was typed; the row is unticked either way, and the
  checkbox title then reads "Excluded: <reason>". *Select all* off does not
  prompt.
- The grid and the charts page cannot drift: the storage keys and the reason
  list come from `lib/compTags.js`, and `saleTagInput` (`lib/salesCharts.js`)
  is the one derivation of a sale's key fields — `compTags.test.js` holds both
  pages to the same key for the same rows. The new main.js state is classified
  persistent in `searchReset.test.js`.

#### Job file (save / open an assignment)

**Save job** / **Open job…** at the top of Sales Analysis (2026-10-07) — the
land template's params.yml idea for the website. One `job-<subject roll>-<date>.json`
(`lib/jobFile.js` builds and validates it; `saveJob` / `openJob` in `main.js`)
holds:

| Part | What |
|---|---|
| `sales` | The loaded sales' CSV text (`lastSalesSource`, set by `handleSalesUpload`, the one door every source — upload, paste, recent, MAO database, province search — comes through). The job reopens anywhere, without the database. It can be MAO subscriber data: keep the file as privately as a CSV export. |
| `sidebar` | Every sidebar control with an id except the data-source pickers, file inputs and pill-backing checkboxes (`isJobControl`) — property-search fields included, since they filter sales too; the four multi-selects (`JOB_MULTIS`); every pill but `adjacent`. |
| `subject` | Muni, roll and Max km, re-applied after the sales load (`applySubjectFromInput`). |
| `grid` | Sort, unticked rows (parcel key + sale sequence, which the same sales text reproduces), starred parcels. |
| `tags`, `reasons` | The comp list and Land Sets (replaced on open), and the reasons for this job's sales (merged). |
| `charts` | The Sales Charts page's settings and work-file choices. |
| `columns` | The grid's column preset and the columns showing (2026-10-07). Open re-applies the preset, and picking **Agricultural** is what loads the ag data (`onPresetApply` → `ensureAgriculturalGridData`): the water-rights columns and the live soil join for parcels the soil shards miss. Shard soil is stamped on every sales load regardless, so an Agricultural job reopens with its soil, CLI and water-rights columns filled — no soil is copied into the file. |
| `overlays` | The main map's pressed layer toggles (2026-10-07), captured and re-pressed with the shared-link code (`readCurrentUrlState` / `restoreUrlOverlays`); Open also releases any toggle the job did not have on. A job saved before this field leaves the current toggles alone. A layer that is still loading when the job is saved (e.g. the section grid waits for the map) is saved as off. |

**Recent jobs** (2026-10-07): a picker under Save / Open lists the last 8 jobs
saved or opened in this browser, newest first ("RITCHOT (RM) — 3 sales — saved
Oct 7, 2026", or "Subject roll …"); picking one opens it without the file.
Stored whole in IndexedDB (`lib/recentJobs.js`, database `mbps_recent_jobs`) —
a job embeds its sales, so localStorage's ~5 MB is too small. A reopened job
keeps one entry (identity = saved time + name). Hidden when empty or when the
browser has no IndexedDB; *Clear this list* forgets them, never the files.

**Open** order matters: sidebar controls and pills first (the import's own
final `refilterCsvIfActive` applies them), then `handleSalesUpload`, then the
multi-selects and the subject (both need the loaded data), then grid state,
tags, reasons and chart settings, then one render. If sales are already
loaded (or comps are tagged) it confirms first. The job's **effective date is
pinned**: the charts page normally starts on today, but `effDatePinned`
(written by Open job) makes its `readOpts` restore the job's date; typing a
date by hand clears the pin. An open charts tab follows the new settings
through the storage event. A job from a newer site version is refused rather
than half-applied (`JOB_VERSION`).

**Caveats.**
- Tags, reasons and work-file choices live in this browser's storage: another
  browser or device starts empty, and clearing site data loses them — save a
  job file to carry or keep them.

### 10.0.2a Sales history for one property (Dec 2026)

Ported from the Winnipeg app on 2026-12-01. A **Sales history** link on the
parcel hover and click popups (its own ruled line under Copy Roll / GPS
Coordinates) and a **Sales history…** button in the sales-database panel open
a dialog listing every sale of that property, newest first, one row per
transaction. It deliberately bypasses the grid: a comp search's filters
(dates, price, sale type, nominal sales, distance) would silently trim a
property's history, and every grid load resets shapes and picks, so a lookup
would cost the user their search. Nothing is filtered, so $1 transfers show,
and a multi-parcel deal says so (its consideration is the whole deal's).

- **Source.** The imported MAO sales database first: the parcel's
  municipality shard is parsed once and cached until the archive is
  re-imported. With no database it reads the sales loaded on the Sales tab and
  says so. The popup link stays hidden where there is neither, so public
  visitors never see it. Nothing leaves the browser.
- **MAO link.** Opened from a parcel, the dialog also links the roll's
  Manitoba Assessment Online report, because the archive only reaches as far
  as the scrape has.
- **Lookup form.** Municipality (a roll number repeats across municipalities)
  plus a roll number or part of a street address; an address matching several
  sold parcels offers a pick list. Since 2026-12-17 the same two boxes and a
  Search button sit on the Sales panel itself (`#sales-history-quick`,
  `initSalesHistoryQuick`), above the Search form.
- Rows: [`lib/salesHistory.js`](web/src/lib/salesHistory.js) (tested); dialog:
  [`salesHistoryDialog.js`](web/src/salesHistoryDialog.js).

The same port brought over, from Winnipeg's 2026-11-30 and 2026-12-01 changes:
the **subject in red** (outline on a white halo, light wash, a Subject marker
at every zoom, red radius ring); **results-first hover** (a result within 6 px
of the pointer wins, anything else waits 300 ms before replacing a result's
popup, and a popup holds only while the pointer is closing on it,
`reachHold` in `lib/hoverReach.js`); **zone boundaries** as a violet line on a
white casing above the Assessment Parcels lot lines; and the Addenda Pack's
red subject perimeter drawn under the parcel-number callouts.

Two more from the same sync:

- **Vacant Land Only brings its own columns.** Picking it in the Vacant /
  improved picker switches the grid to the Land Sales columns in the Land
  Sales order ($/Acre beside Address, each rate followed by its denominator)
  without choosing the preset. It is its own remembered set
  (`mbps_table_columns_sales_land`), so gear tweaks made there survive, and
  switching back restores the general set exactly as it was
  (`setSalesView` in [`lib/columns.js`](web/src/lib/columns.js)).
- **The sales-database panel says what Reload did.** The button reads
  "Reading…" while it works, then the panel shows "Updated at … N sales from
  the file saved … Click Search to see the updated sales"; failures and a
  refused folder permission show there too. The summary line ends with the
  newest file's saved time. These went only to the page status line, so a
  working Reload looked like a dead button.

- **Sales coloured by category on the main map** (2026-12-01). A sale's
  fill is its family's colour: Residential blue, ICI orange, Farm teal,
  Uncategorized grey (the family is MAO's Sale Type Group, or the Primary
  Property descriptor on a pasted set, as in the Primary Property filter).
  Each family owns its colour outright, so the same family is the same
  colour on every map. A **Sales by category** legend lists the categories
  on screen plus a Subject row when a subject is set, and Generate Map
  captures it. Property Search results keep the yellow fill; the dashed
  yellow outline, the dark-red starred fill and Zoning Selection colouring
  are unchanged. Colours and rows:
  [`lib/saleCategoryColors.js`](web/src/lib/saleCategoryColors.js) (tested).

- **Preliminary Report: zoning changes within 1 km.** Under Nearby, a table
  of the zoning polygons the province's layer records as amended (zone,
  amending by-law and its from-to description, municipality, distance from
  the parcel's centre to the polygon's edge, "On the parcel" when it covers
  it). This stands in for Winnipeg's open-notices table: outside Winnipeg
  there is no notices feed and the layer publishes no dates, and the note
  under the table says so. One extra envelope query (a 1 km box) on the live
  zoning layer. Rows: [`lib/zoningChangesNear.js`](web/src/lib/zoningChangesNear.js)
  (tested), kept out of `lib/reportData.js` because that file is shared
  byte-for-byte with the Winnipeg app.
- **New Plans overlay** (Map layers, Planning). Registered plans whose
  parcels first reached the provincial parcel map since the first archived
  snapshot (2025-02-12): dots when zoomed out, lot outlines from zoom 11,
  green by how recently they were first seen (last 30 days, 31 to 90 days,
  91 days to a year, over a year). Click one for the plan number, the
  municipality, the rolls, any parent rolls and the two snapshot dates it
  appeared between. **Seen** limits it to the last 30, 90 or 365 days,
  **Lots** to a parcel-count range, and **Other new rolls** adds, in grey,
  new rolls that are not a new plan.
  - *Why it is built differently from Winnipeg.* Winnipeg diffs plan numbers
    in the City's Survey Parcels. Manitoba has no survey-parcel layer, so
    "new" comes from the weekly parcel change history
    (`mb-parcel-history/changes/`: a roll whose first outline opened as
    `new`) and the plan number from the MAO legal description in the legal
    index. The index's own `plan` column is blank for most shapes
    ("1--75641", "J&K--75261", "DESC 2-15257"), so `planFromLegal` reads the
    last hyphen-separated part and rejects section legals, which end in a
    range and meridian ("NW1-13-28W").
  - *What counts as a new plan.* A plan with at least one new roll and no
    roll unchanged since the first snapshot (every parcel on it is new or
    reshaped). New rolls on a plan that also has untouched rolls are an
    older plan that gained a roll; new rolls with no plan number are
    section or metes-and-bounds splits, grouped by parent roll. Both are the
    grey "other" kinds. On 2026-12-01: 652 plans, 166 on older plans, 518
    with no plan number, from 4,003 new rolls in 140 municipalities.
  - *Dates are windows.* The province publishes no registration dates. The
    first window runs from 2025-02-12 to 2026-07-01 (two archived
    snapshots); from August 2026 the snapshots are weekly. A new roll can
    reach the parcel map weeks after registration, and a roll the MAO
    scrape has not reached yet has no legal description, so it shows as
    "no plan number" until the legal index catches up.
  - *Build.* [`web/scripts/build-new-plans.mjs`](web/scripts/build-new-plans.mjs)
    (`npm run refresh:new-plans`) reads the local change shards and legal
    index, fetches today's outlines of the drawn rolls from the live
    ROLL_ENTRY layer (about 150 requests, 40 seconds) and writes
    `web/public/new-plans.geojson` (1.1 MB). It leaves the file alone when
    nothing but the build date would change. `publish-history-changes.ps1`
    runs it weekly as step 3b (non-fatal) and commits the file with the
    CDN re-pin. Grouping, filters, colours and popup text:
    [`lib/newPlans.js`](web/src/lib/newPlans.js) (tested).
  - *Data Status.* The Property Data Status dialog's published-data table
    has a **New Plans (parcel change history)** row, as the Winnipeg dialog
    does: the date the file last changed, the three counts and the two
    snapshot dates compared, read from the file's `_meta`
    (`publishedRows` in [`lib/dataStatus.js`](web/src/lib/dataStatus.js), tested).
  - *Left out.* Winnipeg's "late plan" flag (a plan numbered below ones
    already in the data) has no meaning here: plan numbers are read per
    municipality and there is no single sequence to compare against.
- **Zoning: Labels only.** The Zoning button now steps Shaded, Selection
  (when there is one), **Labels only**, Off, as Winnipeg's does. Labels only
  hides the district fill and its legend and keeps the outlines and the
  district labels, so the aerial stays readable. The button reads
  "Zoning (labels)"; the step is tracked on the button (`data-mode`), and
  `nextOverlayToggleState` ([`lib/overlayToggle.js`](web/src/lib/overlayToggle.js),
  tested) decides the order. Selected only was already here (Winnipeg copied
  it from this app).
- **Sales as dots when zoomed out.** Every sale in the result set is also
  drawn as a dot in its category colour (`sales-points-circle`), fading out
  between zoom 12 and 14 where the parcel outlines take over, so a
  municipality-wide or province-wide sales search is readable before
  zooming in. One dot per location; a Property Search draws none.
  [`lib/salePoints.js`](web/src/lib/salePoints.js) (tested).
- **Dwelling Units layer** (Map layers, Multi-family). The dwelling-unit
  count at every location that has one: a coloured circle with the count
  for more than one unit (zoom 12+), a small "1" for single dwellings
  (zoom 15+); a click shows the count and how many rolls it sums.
  Winnipeg reads the counts from its parcel file; here they ride in the
  parcel tiles as a third source-layer, `parcels-du`, which
  `build-parcel-tiles.js` writes from the roll export's `Dwelling_Units`
  (about 208,000 locations, 253,000 units). The archive carrying it was
  built from `RollEntry_20261129.gpkg` and published to R2 on 2026-12-02
  (207,633 locations), so the live site has the layer. **A local or older
  archive without `parcels-du` does not**: the button checks the archive's layer list and,
  on an older one, says the layer appears after the next tile build rather
  than drawing nothing. [`lib/dwellingUnits.js`](web/src/lib/dwellingUnits.js)
  (tested).
- *Already present, nothing to port.* The roll summary's dwelling-unit and
  assessed-value totals (`updateRollSummary`, added 2026-11-25).

Not ported: Winnipeg's "Filter Sales grid to this property" button, because
MB's Sales grid has no list filter for it to set.

### 10.0.3 Sales Analysis panel layout (`#tab-panel-sales`)

Regrouped 2026-11-23 so the panel reads top to bottom in working order. The
rule behind the grouping: a control that decides what is **loaded** lives in
Search and needs the Search button; a control that filters what is already
loaded lives in Refine results and applies at once. Before this the two kinds
were interleaved, the Search button sat above its own date and price inputs,
and province search was a second form with its own copies of them.

| Group | Holds | Notes |
|---|---|---|
| **Job** | Save job, Open job, Recent jobs, Clear | Clear resets the whole page, so it stays outside every collapsible. |
| **Source** (`#sales-db`) | two tabs: **Upload / Paste** (dropzone, Paste data, recent uploads) and **MAO Sales Database** (status line; Choose export folder, or Reload, Disconnect, Coverage) | One source at a time (2026-11-24), always visible, no fold. The database tab shows when an archive is connected, Upload / Paste when not; a tab picked by hand is remembered in the browser (`localStorage` `mbps.salesSource`) and wins from then on. The Search form's database-only parts (`.needs-db`) show on the database tab alone. The "newer data — click Reload" notice (`#sales-db-newer`) sits on the database tab. |
| **Sales history** (`#sales-history-quick`) | municipality, roll # / LINC / address, Search | Since 2026-12-17. Shown while a sales database is connected. Opens the Sales history dialog (§10.0.2a) and runs the lookup; it replaced the 🕘 Sales history… button among the database housekeeping, where it went unnoticed. A LINC needs no municipality. |
| **Search** | saved searches; Where pill; municipality picker *or* class at sale + property types *or* drawn-area tools; date range; sale type; sale price; nominal sales; match count; Search; Save search; Clear search | One form, three modes. See below. The three buttons share one row; Clear search is the red one. |
| **Subject Property** | subject municipality, roll #, max km, Set / × | Hidden until sales are loaded: it needs an import's municipalities. |
| **Refine results** | assessment class, structure type; Vacant / Improved with its Bldg Threshold and Max Sale/Asmt; plan, size, street, $/Ac; zoning and zoning type; parcels per sale, N1, outline, condo units; Far-Flung threshold, Flagged pill and tally | A `<details>`, open by default. Its summary badge names every filter that is set, and the count line above the table repeats it as "⚠ Filters set: …". |
| **Charts** | the Charts button | Sales mode only. |

**Clear search** (`#sales-search-clear`) empties the Search form in the mode
it is in: where, dates, sale type and price. It leaves the loaded sales, the
subject and Refine results alone. The Job row's **Clear** is the whole-page
reset.

**Condo units** (`#sales-condo-filter`, Refine results: Any / Only / Exclude)
finds condominium unit sales, which neither the export's short legal nor its
Sale Type Group marks for commercial units. The marker is the legal index's
detail field: a unit's detail opens with a single-dash `plan-unit` pair, the
signature `deriveCondoTokens()` already parses for the Property Search condo
search. `attachLegalMetadata()` stamps `_condoPlan` / `_condoUnits` from it.
For commercial condos: Whole province on class 60, then Condo: Only. A sale is
read across all its parcels (any unit makes it a condo sale); a roll with no
legal-index record is not known to be a unit; bare-land condominium plans
carry the same marker. The **Condo** grid column (gear, off by default) shows
plan and unit and sorts a building's units together; the CSV export gains
`Condo Plan` and `Condo Unit` after `Plan`. Both are in the Key fields export too.

**Drawn area** (2026-12-17, Jason: "draw a radius/circle or polygon on a
map and get all sales within that area for criteria specified"). The Where
pill's third mode (`data-mode="area"`, backing box `#sales-db-area`). Its
Radius / Rectangle / Polygon / Clear buttons arm the map toolbar's own draw
tools (`drawShapes.js`), so there is one drawing state machine. The archive
is sharded by municipality and carries no coordinates, so Search runs in two
steps: [`lib/areaMunis.js`](web/src/lib/areaMunis.js) finds every
municipality an **Include** shape touches in `public/mb-municipalities.geojson`
(exclude shapes never add one), those load through `buildCsvFor` with the
form's date range, sale type and price like a municipality search, and the
drawn-shape filter already in the sales filter pass keeps the sales whose
parcel centre is inside. The count line names the shapes, the municipalities
it will read and their sales before filtering; it warns when a redrawn shape
reaches a municipality the last Search did not load. The map outlines those
municipalities in the adjacent tint. Like Whole province, switching in with
no dates fills the last five years. Saved searches store the shapes
(`criteria.shapes`, restored through `setShapes`); Clear search clears them.
Driver: [`lib/salesAreaPanel.js`](web/src/lib/salesAreaPanel.js).

*Speed (2026-12-17, "make the drawn area search faster").* The load used to
look up every sale of the municipalities read on Roll_Entry, 50 rolls a query,
four at a time: a 3 km circle in Brandon over five years looked up 5,800
sales in about 37 s and finished at about 64 s. Now `handleSalesUpload`'s
`areaShapes` pre-check runs first: one spatial query per include shape
returns the parcels touching it, with geometry (`parcelsTouchingPolygons`),
and a rolls-only list of each reached municipality
(`currentRollsInMunicipality`) tells a roll outside the area from one the map
cannot place. `recordsForArea` (lib/areaMunis.js) keeps a record whose roll
touches the area or is not a current roll (retired, unmapped: the history and
approximate-pin lookups still run), plus every record of a sale with one kept
(deal totals intact), and drops the rest. Rolls whose every polygon came back
are taken from the area query without a second lookup. Same circle: 2,099
looked up, done in about 11 s, the same 1,618 rows as the full path. Both
queries page in parallel (`fetchAllPagesParallel`, a count then the pages).
Snapshot mode skips the pre-check (its shard lookup is already one fetch);
any failure falls back to the full lookup. The count line adds "N rows
outside the drawn area skipped".
Drawn shapes now also show as a **Drawn area** chip in the Refine badge and
the count line's filter note (`salesFilterChips`), in every mode.

**Tidy-up (2026-12-17).** Sales history and Search fold to their title: click
the title or press Enter on it (`lib/salesGroupCollapse.js`, remembered per
group in `localStorage` `mbps_sales_group_collapsed_v1`). Every sales Search
button is green: the province, area and Sales history ones share
`#sales-db-load`'s rule. Sales history has a Clear button. The four draw
buttons share one short row, and Charts is half width at the short row height.
Later the same day: Job **Save job / Open job** and the recent-jobs list are
hidden to save room (CSS at the end of style.css; the code stays, so deleting
that rule brings them back). The Sales Clear (whole-page reset, `#sales-clear`)
moved to the foot of the sidebar beside Plan Route, shown while sales are
loaded (`body.sales-mode`); the two wrap as one pair. Every sidebar and dialog
button is shorter: 30px minimum (was 36px) with 5px vertical padding. Sales
history's municipality and roll boxes share the first line, half width each.

**Municipality names (2026-12-17).** Every municipality list reads in proper
case with the MAO number last: "Niverville (Town) - 340", "Rhineland (Mun) -
164" (`properMuniName` in `lib/muniLabel.js`, through `formatMuniWithNumber`):
the Property Search picker, the Sales checkboxes, the Sales history list, the
subject picker, Sales coverage, the Drawn area count line and Data Status.
Display only: values and lookups keep the upper-case name or the number.
Typing a number finds the municipality: the Sales and Data Status filter
boxes match it, the Sales history box takes "340" or the full label, and
digits typed on the Property Search picker select it
(`lib/muniNumberTypeAhead.js`).

**The Search form** (`#sales-search`). The **Where** pill switches
`data-mode` between `muni` and `province`; elements carrying `.mode-muni`
or `.mode-prov` show for one mode only (style.css). Everything else is shared
and appears once:

- **Date range** (`#sale-date-from` / `#sale-date-to`, with the month
  presets) and **Sale price** (`#sales-price-low` / `#sales-price-high`) are
  both the load window and a filter on the table, so what a search loaded and
  what the table shows cannot disagree. Narrowing either re-filters what is in
  memory; widening needs Search again, and the municipality side says so
  (`#sales-db-update`).
- **or Around** (`#sales-price-around`, with Exact / ±5% / ±10%; since
  2026-12-22) turns one price into a range by filling Min and Max, which stay
  the only inputs a search reads. It empties when both are cleared. A price
  counts as a limit like a date range does, so a municipality Search with a
  price and no dates loads without the full-history warning.
- **Sale type** (`#sales-db-type`) is a multi-select of the export's
  effective Sale Type Groups; none ticked = any. `buildCsvFor()` accepts one
  type or an array.
- **Nominal sales** is a filter, not a load control, but rides here by request.
- Each mode keeps its own count line and Search button (`#sales-db-load`,
  `#sales-prov-search`) in the same place at the foot of the form.

Without a database the form carries `.no-db` and its `.needs-db` parts are
hidden, leaving date range, sale price and nominal sales, which also filter an
uploaded CSV.

Three modules drive it, each handing the pipeline a `{ name, text }` CSV
through `loadSalesDbPayload` in main.js:

| Module | Owns |
|---|---|
| `lib/salesDbPanel.js` | the source block (import, reload, coverage) and municipality mode: picker, adjacency, count, staleness, Search |
| `lib/salesProvincePanel.js` | whole-province mode: class at sale, property-type list, live count from the in-memory index, Search |
| `lib/salesSearchForm.js` | the mode switch, saved searches and Clear search |
| `lib/condoUnit.js` | the Condo units filter and Condo column: which rolls are condominium units |
| `lib/pricePick.js` | the "or Around" price row; the Winnipeg app holds an identical copy, so change both |
| `lib/salesAreaPanel.js` | Drawn area mode: draw buttons, the count line and Search (pure part: `lib/areaMunis.js`) |

The shared controls belong to main.js, which passes `getDateWindow`,
`getPriceWindow` and `getTypes` to both panels.

**Saved searches** store the whole form in either mode, in this browser only
(`localStorage` key `mb-parcel-sales.provinceSearches`, kept from when only
province searches could be saved). `criteria.mode` is `muni` or `province`;
an entry with no mode predates the regroup and restores as a province search
(`savedMode()`). A municipality search stores its explicit picks, the adjacent
setting and any waived-off neighbours; a province search stores its classes
and property types. Both store dates, price and sale types. Settings only,
never sales.

**Default dates.** Switching to Whole province with no date range set and
nothing loaded fills Jan 1 five years back through the newest sale in the
archive (`defaultDateWindow()`). It does not fill over a loaded table, because
the date range also filters it.

**Job files** leave the form's data-source controls alone: ids beginning
`sales-db-` or `sales-prov-` and the `adjacent` and `searchmode` pills are
skipped (`isJobControl`, `JOB_SKIPPED_PILLS`). The date range and sale price
are ordinary filters and are saved.

`test/provinceSearch.test.js` pins the order: every input Search reads sits
above the Search button, Subject below it, and the Refine controls inside
Refine.

### 10.1 Basemaps
`map.js` `BASEMAP_STYLE` stacks the basemaps; the top-right menu selects them:
- **Streets** — Protomaps / OpenStreetMap vector tiles (default; carries its
  own labels), **self-hosted**: one `basemap-north-america.pmtiles` archive
  (Canada + US, since 2026-12-12; was the Manitoba cut) on the `mb-ortho` R2 bucket, styled in the browser by `@protomaps/basemaps` (light
  flavor). No API key, no vendor tile quota. Replaced CARTO's raster Voyager
  tiles in 2026-09 when CARTO began watermarking unkeyed requests and
  announced the raster service's retirement. Rebuild: MAINTENANCE.md §7b.
- **Satellite** — **Esri World Imagery** (`server.arcgisonline.com/.../World_Imagery`,
  keyless, ~30–60 cm, current, province-wide) + transparent Esri
  transportation/reference label overlays. This is the standing aerial layer.
- **Historical (Esri Wayback)** — past versions of World Imagery, one entry per
  year from 2014 (`web/src/lib/wayback.js`), each the last release of that year
  that changed imagery at the sampled Manitoba points. A release date is not a
  photo date: a newer release can still show an older photo, so two years can
  look identical at one property. The menu therefore shows the photo date at
  the map centre, read from the release's Esri metadata service (slow for some
  releases, 2016 above all). `web/scripts/refresh-wayback.mjs` rebuilds the
  list, sampling close-up (z16) and zoomed-out (z11) tiles because Esri updates
  them separately; sampling z11 alone is why the list once stopped at 2022.
  `semiannual-publish-wrapper.ps1` runs it, best-effort.
- **NRCan elevation** — the federal Canada Basemap Elevation light hillshade.
  MapLibre requests Web Mercator tile bounding boxes through the same-origin
  `/proxy/nrcan-elevation` rewrite; the ArcGIS service reprojects its native
  EPSG:3978 output to EPSG:3857. Esri reference labels remain above it.
- **MLI aerial 2007-2013** — the complete historical southern-Manitoba MLI
  Ortho Refresh mosaic, built at Web Mercator zoom 16 as raster PMTiles. The catalogue
  calls it 2007-2014, while its flight metadata records acquisition years
  2007-2013. The menu trigger reports the local year at map centre from
  `mli-imagery-years.geojson`. This row remains absent until
  `VITE_MLI_ORTHO_PMTILES_URL` is configured after hosting.

Build and provenance details, including the per-year grid-cell summary and MLI
licence attribution, are in `docs/MLI-IMAGERY-BASEMAP.md`.

---

## 11. Gotchas / troubleshooting

- **Assessment Parcels draws nothing** → check the status line first: the
  toggle probes the archive and names the URL and reason on failure. "Failed
  to fetch" means CORS or network, not a missing file — the R2 bucket's policy
  has to name the origin, and `127.0.0.1` is a *different origin* from
  `localhost` (MAINTENANCE.md §1e). A `404` means `VITE_PARCEL_TILES_URL` is
  wrong or unset.
- **Assessment Parcels draws nothing at a low zoom specifically** → the
  archive's floor is z8. Re-measure before assuming; 93 of 154 municipalities
  fit below z11, which is why the floor is not 11.
- **The parcel popup shows only Roll # and municipality** → the resolver
  returned null. It keys on `Roll_No_Txt` + municipality; if someone re-keys it
  on `OBJECTID` it will fail for every parcel, because the province reissues
  OBJECTIDs on republish (§3.6.1).
- **The map never appears in `npm run dev`, with no console error** → almost
  certainly a stale dev server, not the code. Vite silently moves to the next
  free port when its own is taken, and its SPA fallback serves a *deleted*
  module as `200 OK` + HTML, which fails as a module parse error rather than a
  404. See the README's dev-server section.
- **Land-cover coverage collapsed to a few munis** → a partial/aborted
  mao-assembly Parquet; check the `build_landcover.R` "NOTE … PARTIAL"
  line. It auto-skips partials, so this means re-run a complete assembly.
- **Crop History / Land Cover colours show but no parcel answers a click or
  hover, even with Assessment Parcels pressed** → the vector-tile fabric
  still has the empty boot filter. Whoever claims `auxLoaded.muniParcels`
  must call `setMuniParcelsScope` (§3.7.1); check with
  `_map.getFilter('muni-parcels-fill')` in the console.
- **Verifying map behaviour from an automated browser: the map never
  finishes loading** (`Map setup has not completed after 30s`, grey map,
  `isStyleLoaded()` false) → the tab is hidden. MapLibre applies its style
  and loads sources from `requestAnimationFrame`, which a background tab
  never fires, so nothing short of bringing the tab to the front helps.
  Production looks the same in that state; it is not a deploy problem.
- **A live parcel shows no land cover** → it's newer than the last assembly
  Parquet; rerun mao-assembly, then `build_landcover.R`.
- **New snapshot not showing, or stale/triangle geometry after a republish** →
  the app pins a `mb-parcel-history` **commit SHA** (not `@main`, which lags and
  serves stale per-file even after a purge). Bump `HISTORICAL_CDN` in
  `arcgis.js` to the new commit and redeploy (MAINTENANCE.md §3). The shard
  cache key auto-invalidates off the manifest build timestamp.
- **Local `npm run build` fails with `EPERM … dist\data`** → Dropbox is
  holding the build copy; harmless. Build with `--emptyOutDir false`, or
  just push (Vercel builds in a clean environment).
- **Preview sandbox** can't load the basemap or fetch the shard CDN
  (raw.githubusercontent — no external network) — verify those on the live
  deploy. (This is also why an in-app browser can't fully load the map to
  exercise the basemap toggle live.)
- **A scheduled `.ps1` fails to parse under Windows PowerShell 5.1** (the Task
  Scheduler runtime) → an em-dash or other non-ASCII char inside a
  **double-quoted** string in a BOM-less UTF-8 file mojibakes and terminates
  the string, failing the whole file before it runs — so no alert fires. Keep
  the wrapper `.ps1` files **ASCII-only**; verify with
  `[System.Management.Automation.Language.Parser]::ParseFile` under BOTH `pwsh`
  and `powershell.exe`.

---

## 12. Optional future work

- **Repo slim:** the main repo carries large regenerated data (legal-index
  129 MB, RollEntry snapshot 284 MB, tiles 84 MB). If `.git` growth bites,
  move those to **Git LFS** or external hosting + a one-time history purge
  (extract any wanted history first). The historical archive already avoids
  this (separate repo / Dropbox).
- **Historical zoning/dev-plan re-bin** for reorg snapshots (§5.5) — build +
  test when the first cross-reorganization snapshot is archived.
- **Newer open aerial imagery** — the MLI historical layer is complete, but a
  newer province-wide government orthophoto source has not been identified.
  Add a separately dated menu row if one becomes available; do not replace the
  historical MLI layer because its value is temporal comparison.
