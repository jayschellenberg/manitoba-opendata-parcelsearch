# Manitoba Open Data Parcel Search

Status: Active | Next: after the Sunday 2027-01-03 weekly publish, check its log (logs/publish-history-*.log) shows "sync app repo with origin" and the app re-pin pushed (same fix as the semiannual script, 2027-01-01); after the 2027-07-01 04:30 semiannual publish, check its log shows "sync app repo with origin" and the app re-pin pushed by itself (the 2027-01-01 re-pin conflicted and was pushed by hand; script fixed 2027-01-01); after the quick-click roll fix deploys, type a roll, click Search at once and check only that parcel comes back (2026-12-30); turn on Assessment Parcels with a flood, soil or MLS layer and check one click opens one popup: point or line first, then parcel, then background area (2026-12-24, deployed); click from one overlay feature straight to another and check the popup moves to the second (2026-12-24, deployed); try the two new rural overlays (Agricultural > Water Wells, Provincial Drains) and their lines in the Preliminary Report on a rural parcel (2026-12-24, deployed); on a real job, press Copy for Word on the Preliminary Report, paste into the report and check it reads well (2026-12-24, deployed); on a real job, print the Preliminary Report once and look at the pages; on a real job, open the Preliminary Report on a rural parcel and read its new Site checks table and soils (2026-12-23); on the map, open Measure, turn on Assessment Parcels and check points snap to lot corners and lines (square marker on a corner, round on a line) for Distance and Area, with a crosshair while placing points (2026-12-23, deployed); search a parcel whose roll states feet, not acres, and check its Acres reads about 0.34% higher than before (2026-12-23); on Sales Analysis, tick a municipality, type one price in "or Around", pick ±5% and Search, and check no full-history warning appears and the sales look right (2026-12-22); on Historical (Esri Wayback), check the year picker (one entry per year, 2014 to 2026) and the photo date beside it on a real property (2026-12-22); open Sales history and check each Roll is a link that opens that roll's Manitoba Assessment Online report, including the rolls listed under "N parcels ▸" (found from Roll Entry; a roll Roll Entry no longer lists stays plain text, 2026-12-18); run a Drawn area search on real work and check it finishes in seconds with the count line noting rows outside the area skipped (faster area load, 2026-12-17); with sales loaded, check Clear sits beside Plan Route at the foot of the sidebar (2026-12-17); check the shorter buttons read well across the sidebar and dialogs, and that nothing needs Save job (hidden 2026-12-17, code kept); check municipality lists read in proper case with the number last ("Niverville (Town) - 340"), type 340 on the Property Search picker and in Sales history, fold Sales history and Search by their titles, and check every sales Search button is green (2026-12-17); after a few weeks of visits, read the traffic in Vercel Web Analytics (turned on 2026-12-17, script tag in web/index.html) to size an Amplify Montreal move; on Sales, with the database connected, type a roll and municipality (or a LINC alone) in the new Sales history row and press Search; then pick Where: Drawn area, draw a radius with the panel's ◯ Radius button, check the count line names the municipalities it will read, press Search and check the table keeps only the sales inside with "Drawn area" in the filter note; also save and reopen a Drawn area search (2026-12-17, deployed); with no municipality picked, type a LINC in Roll # (168R707400000) and check it finds that one parcel, then a list of LINCs from different municipalities, then a LINC in Sales history with the sales database imported, a LINC as the Sales Analysis subject roll, a column of LINCs through Import list, and a pasted sales table with LINCs in Roll Number and no Municipality (LINC in every roll number field, 2026-12-17); paste MAO sales for Rossburn, Hamiota or Riverdale and check they now match (the doubled space in eight provincial names made every such sale "Roll # not found", fixed 2026-12-17); on the next same-day rerun of auto-publish-indexes.ps1, check it logs "indexes are unchanged; skipping index release" and still repins the shards (fix written 2026-12-16, committed 2026-12-17; the 2026-12-17 00:05 publish ran on it through its normal path, the same-day path has not run live); open RM of Rossburn roll 190240 and check Soil composition shows two soils at about 90% and 10% (soil and land facts shards rebuilt from the 2026-12-16 export, published 2026-12-17 at pin e32e45c; the old shard had that quarter at 0.003% of one soil; r/build_soilfacts.R now retries and reports instead of dropping a soil polygon, and runs monthly as the last step of the land facts refresh, first on 2027-01-14: check that log for a "soil: built" line; the same refresh now reads relief, wetland and water again for new or reshaped parcels instead of carrying them by roll number: check that log for a "relief/wetland/water:" line with a few hundred read again and 0 left blank); re-import the sales database, then open Sales history on RM of Argyle roll 107100 and check the Legal at sale column shows NE26-4-14W with a red "Changed since sale — now …" note, the table fits without a horizontal scrollbar, and "3 parcels ▸" lists each parcel in the deal (2026-12-16); on Sales, pick Land Sales and check the grid now reads SF, Zoning, $/Acre, $/SF, Assess-2027, Sides (2026-12-15, deployed); click a parcel in the Kept parcels tray and check the map moves to it, outlines it in solid dark magenta and opens a popup with its address, roll and (with a ◎ subject tagged) its distance from the subject (named by address), which a map click closes (2026-12-15, deployed); tag a kept parcel as the subject with ◎ and check the distances (tray and the new Property Search Dist (km) column after Show all), the red subject on the map and the Sales Analysis subject following it across a new search (2026-12-14); keep two parcels, press Clear and check the new "Clear what?" choice (search only, or search and kept parcels; 2026-12-14); send the updated training-video email (tools/screencast/EMAIL-DRAFT-EXTERNAL.md; the 10 public videos were re-recorded and copied to the shared folder 2026-12-13, and mb-01, mb-02, mb-06 and wpg-02 again 2026-12-17 for LINC, Kept parcels and the Agricultural column order); the site now lives at https://mb.jksmaps.com (the vercel.app address still works, 2026-12-12); after Jan 3 2027, check the first scheduled North America basemap refresh published (logs\basemap-*.log, no staleness alert; task is S4U since 2026-12-12); open Sales history on a property with an N1 ID and click the ID: it should open that record in Report Writer in a new tab (2026-12-11, deployed); at 200% browser zoom, open a parcel or Assessment Parcels click popup (and zoom with one open) and check it stays inside the map and scrolls to its Assessment / MLS Area lines (fit ported from Winnipeg, 2026-12-10); save a real Addenda Pack and Parcel Pack with the new Save as JPG choice (default, each map under 1 MB; PNG still offered and remembered; same as Winnipeg, 2026-12-09) and check the maps read well in the report; try Kept parcels on real work (📌 Keep beside Search or Keep in a result, Assessment Parcels or sale popup, magenta only on kept parcels outside the current search, Show all maps the set across RMs; this visit only, 2026-12-08); on real work, check the live zoning legend lists every zone in the RM (also with "Any municipality") and boxes the searched parcel's own zone in bold (both 2026-12-08, St Clements roll 244340); check the CentrePort SPA button now also draws CentrePort's Winnipeg part in teal (2026-12-07); after the 2026-12-06 mao-assembly run and the next water shard build, hover a waterfront lot's Water cell and check the new "Water frontage: N ft (shore edge / across the reserve / creek through the lot, one bank)" line (added 2026-12-04, deployed; the shards are V6.8); glance at the reordered Tools menu (Housing/Data Portal, Postal Code Lookup, Route Optimizer, 2026-12-04); check a small rural lot (under 10 acres) hover no longer shows the MASC rating while a quarter section still does (2026-12-03); try typing a spelled-out street type ("Victoria Avenue" finds VICTORIA AVE) and the tighter gap above Map Layers; try the one-line Hover / Number / Pins row (Hover checkbox always shown, off by default, row left-aligned, 2026-12-03, same as Winnipeg) on real work; after the next assessment shard publish (Wed 10:30 or the 15th), check a mixed-status roll's hover shows the Taxable/Exempt split (Land/Bldg/Total + tax status on Property Search and Assessment Parcels hovers added 2026-12-03); with Show historical on, try the main Search on a retired roll from a real sale and check the grid reads as of that date (as-of rows in Search added 2026-12-02, with the snapshot's record, zoning and lot lines for surviving rolls and a re-run on Show / date change; the separate find box, its search.json.gz lookup and the unread semiannual lineage/ JSON were removed the same day); also try Sales history from a hover popup, Reload, the category colours, the New Plans overlay, Zoning labels-only, the zoomed-out sale dots, Dwelling Units and a Preliminary Report's zoning-changes table on real work (merged to main and deployed 2026-12-02); and the 2026-12-02 design fixes: Tools/Data menus, Sales Analysis empty and filtered-to-zero states, the upload report in the unmatched panel, soft Cancel on a province-wide search, and the 2026-12-03 follow-ups (map width under browser zoom, chart tooltip clear of the point, see-panel link, phone-sheet map controls and Find list clear of each other at 300-400% zoom, 5cbe08e; real Chrome zoom check passed on 6d75e03); older open items are under Open follow-ups below | Blocked: none | Updated: 2027-01-01

A firm-facing web tool for researching Manitoba properties (excluding Winnipeg, which has its [own portal](https://wpg.jksmaps.com/)) by **municipality + civic address + roll # + legal description**, with each result enriched from provincial open-data sources and rendered on an interactive map. Pulls together what would otherwise be a multi-tab workflow — Manitoba Assessment Online, the provincial Zoning By-Laws layer, the Development Plan Designations layer, the MHTIS traffic-flow layer, MASC soil ratings, Water Rights Licensing (tile drainage + irrigation), and the Contaminated Sites Registry — into one search window with a single CSV export.

## Open follow-ups

Moved here from the status line on 2026-11-29, wording unchanged, so the line holds one next action.

- Check the 2026-12-06 weekly change-history publish log (first scheduled run since every push started rebasing onto origin).
- New Plans overlay (2026-12-01): check the first weekly rebuild of `web/public/new-plans.geojson` in the change-history publish log after the branch is merged (step 3b of `publish-history-changes.ps1`; it only runs from `main`).
- Merge agent-index, preliminary-report and assessment-history (in that order), then publish the assessment-history shards with update-cdn-pin.ps1 and try a Preliminary Report on a real job.
- Watch the seven sales videos re-recorded 2026-11-24 afternoon, all copied to the staff folder after a check of still frames and step timings only: mb-10, mb-11 and mb-12 with narration brought up to the five-page Charts window (PR 275; mb-11 and mb-12 recorded once more that evening so the Comparables map holds until it is named and the map popup is really opened, via the recorder's new clickmapdot action, PR 276; those two takes replaced Manitoba 5 and 6 in the staff folder on 2026-11-25), and mb-07, mb-07b, mb-08 and mb-09 for the Sales tab source tabs (mb-09 copied to the staff folder as Manitoba 3 the same day, PR 274; the other three: PR 266 and 268; copied to the staff folder as Manitoba 1, 2 and 7 the same day after a check of still frames only; mb-08 also showed the tabs and one-row buttons working with a connected archive); mb-07b re-recorded once more the same day on a re-captured 77-sale paste so it matches mb-07, counts redone, and copied to the staff folder as Manitoba 2 (PR 273); older note on the morning re-records: review the four sales videos re-recorded 2026-11-24 (mb-07, mb-07b, mb-08, mb-09; build 590cab3 with Clear search and the Condo filter live; edge-tts 7.3.1 voice because the Azure speech key returns 401); copied to the staff folder as Manitoba 1, 2, 3 and 7 the same day; mb-08 re-recorded again the same day with the AppMarketData folder narration and new picker stills; mb-09 re-recorded again the same day after the Key fields export gained Condo Plan and Condo Unit (PR 263; Condo filter checked on a class 60 whole-province search).
- After that, try the Parcel Pack (ZIP, now multi-parcel searches only) on a real multi-parcel job, and a real Thompson group Addenda Pack (multi-arrow location maps, zoning legend).

## Live site

Source: <https://github.com/jayschellenberg/manitoba-opendata-parcelsearch>. Deployed on Vercel from `main`.

## What's in this folder

| Path | Purpose | Audience |
|---|---|---|
| `web/` | Vite + vanilla JS static site. Queries Manitoba Open Data's ArcGIS REST API live on every search. Deployed to Vercel. | Firm colleagues |
| `r/download_parcels.R` | Snapshots the three primary FeatureServer layers to dated GeoPackages. | Local archive |
| `r/parcel_search_app.R` | Shiny app that searches the **local** snapshot for offline / historical lookups. | Personal use |
| `r/build_legal_index.R` | Converts `../mao-scrape/results/parcels.parquet` into the static browser legal-search index at `web/public/data/legal-index.json`. | Web deploy prep |
| `r/build_masc_shards.R` | Splits the MASC quarter-section rating CSV into per-municipality static shards for the MASC Rating map layer. | Web deploy prep |
| `r/build_special_planning_areas.R` | Dissolves the zoning snapshot's Special Planning Area polygons (CentrePort's Inland Port SPA, M.R. 48/2016) into `web/public/special-planning-areas.geojson` for the CentrePort SPA overlay and the Addenda Pack zoning map. | Web deploy prep |
| `r/build_parcel_masc.R` | Pre-bakes the dominant MASC soil rating per Roll Entry parcel for the Soil table column and writes the rated river-lot MASC overlay when river-lot inputs are present. | Web deploy prep |
| `r/build_mli_ortho.ps1` | Downloads and builds the full southern-Manitoba MLI historical aerial mosaic as local PMTiles. | Basemap build |
| `vercel.json` | Build config + production CORS rewrite for the contaminated-sites CSV. | — |
| [`HANDOFF-WATER-INFLUENCE.md`](HANDOFF-WATER-INFLUENCE.md) | Water-influence feature notes: repo map, algorithm history, UI decisions, verification steps, and open follow-ups. | Maintainers |
| [`REPLICATION_GUIDE.md`](REPLICATION_GUIDE.md) | Step-by-step guide for adapting this tool to another jurisdiction. Originally written for the Winnipeg sister site (Socrata); §14 captures every Manitoba-specific decision and lesson. | Anyone replicating |

## Data sources

Most parcel, zoning, dev-plan, traffic, and environmental data is queried live. Search results are always against the current state of the province's published data; auxiliary overlay datasets are cached in the browser for 7 days (clearable from the **Clear** button) so repeat work in the same area stays snappy.

Legal-description search is backed by a generated static index from the companion MAO scrape. Run this after `../mao-scrape/results/parcels.parquet` is assembled or refreshed:

```bash
cd web
npm run legal:index
```

The browser searches that index for legal description text, Lot/Block/Plan, certificate-of-title text, and the structured MAO-parity criteria (condo plan/unit, parish lot, section-township-range) matched against tokens derived from the legal text on first use. Matching `(muni_no, roll_no_txt)` keys are used only as a lookup bridge; the app still fetches the current parcel geometry and assessment fields live from Roll Entry.

MASC soil data is also shipped as generated static artifacts rather than queried live. The quarter-section layer uses per-municipality JSON shards under `web/public/data/masc/`, rated long/narrow river-lot polygons are in `web/public/data/masc-riverlots.json`, and the table's dominant parcel-level soil rating uses `web/public/data/parcel-masc/`. Risk-area numbers come from the official Manitoba Maps / Open Canada `MASC_Risk_Areas` polygon layer and are joined to parcel results at search time. Refresh the generated soil artifacts after a new MASC CSV, river-lot scrape, river-lot KMZ, or Roll Entry snapshot:

```bash
Rscript r/build_masc_shards.R
Rscript r/build_parcel_masc.R
```

| Dataset | FeatureServer | Used for |
|---|---|---|
| [ROLL ENTRY](https://geoportal.gov.mb.ca/datasets/manitoba::roll-entry/about) | `…/ROLL_ENTRY/FeatureServer/0` | Parcel polygons, roll #, civic address, municipality, dwelling units, total assessed value, link to MAO report |
| [Manitoba Zoning By-Laws](https://geoportal.gov.mb.ca/datasets/manitoba::manitoba-zoning-by-laws/about) | `…/Manitoba_Zoning_By_Laws/FeatureServer/0` | Zone code, zone name, category, governing zoning bylaw (`ZBL`), amendment bylaw (`ZBL_A`), amendment description |
| [Development Plan Designations](https://geoportal.gov.mb.ca/datasets/manitoba::manitoba-development-plan-designations/about) | `…/Manitoba_Development_Plan_Designations/FeatureServer/0` | Designation name, category, dev-plan bylaw (`DP_BYLAW`), amendment bylaw (`DPA_BYLAW`), planning district |
| [MHTIS Traffic Flow 2025](https://www.gov.mb.ca/mti/traffic/counts.html) | `…/E_MHTIS_LRS_20260923/FeatureServer/1` | AADT polylines for the colour-coded Traffic overlay. `AADT` + per-segment `AADT_YEAR`; field names are mapped to the app's at fetch (`TRAFFIC_FLOW_FIELDS` in arcgis.js). Replaced the withdrawn `MHTIS_Traffic_Flow_2023_(new)` on 2026-09-23 |
| Manitoba Road Network 2024 | `…/Manioba_Road_Network_2024/FeatureServer/0` (the province's spelling) | Province-wide PTH, PR, access, service and ramp overlay |
| Manitoba Road Network 2023 | `…/Manitoba_Road_Network_2023/FeatureServer/0` | Winter roads only, labelled 2023: the 2024 release has none |
| [Manitoba Contaminated Sites Registry](https://www.gov.mb.ca/sd/waste_management/contaminated_sites/registry/index.html) | CSV at `manitoba.ca/.../cs-data.csv` (proxied via `vercel.json` because the upstream lacks `Access-Control-Allow-Origin`) | Designated Contaminated, Designated Impacted, and Not Designated sites for the Enviro overlay |
| Water wells (GWDrill) | `…/GWDRILL_DRILLER/FeatureServer/0` | Water Wells overlay; report. The province says it is not a full list and should not be the only source |
| Provincial Waterways | `…/Provincial_Waterways/FeatureServer/0` (lines), `/1` (areas) | Provincial Drains overlay; report |
| MAO scrape legal index | `web/public/data/legal-index.json` generated from `../mao-scrape/results/parcels.parquet` | Legal description text, Lot, Block, Plan, certificates of title, and `(muni_no, roll_no_txt)` lookup keys |
| MASC soil ratings | `masc_soil_ratings_with_latlon.csv` + river-lot scrape/KMZ → `web/public/data/masc/`, `web/public/data/masc-riverlots.json`, and `web/public/data/parcel-masc/` | Quarter-section and river-lot MASC layer, A-J rating colours, visible rating-letter labels, parcel-level Soil table field, and split-boundary river lots such as De Salaberry / St-Pierre-Jolys |
| [MASC Risk Areas / Risk Regions](https://open.canada.ca/data/en/dataset/739cb8ed-b661-5a60-7a26-eb60cd06541f) | `…/MASC_Risk_Areas/FeatureServer/0` | Official crop-insurance risk-area polygons, Risk Areas overlay labels, and parcel-level Risk Area table field |
| [Manitoba Water Rights Licensing (WALLAS)](https://web43.gov.mb.ca/Html5Viewer/Index.html?viewer=wallasExt.wallas&locale=en-US) | `web43.gov.mb.ca/arcgis/rest/services/WALLAS/wallas_op_external/MapServer` layers `7` (tile-drainage areas), `6` / `5` (tile lines + outlets), `2` / `3` (irrigation points of diversion / use) | Licensed tile-drainage footprints for the Tile Drainage overlay, column, and search filter; tile pipe runs and outlets; irrigation licences. CORS-enabled (origin-reflected), so it is queried directly with no proxy |
| Flood, regulatory and waterway layers | Cached by the sister [MBFloodMapping](../MBFloodMapping) project from Data MB, the Manitoba Land Initiative and OpenStreetMap → `web/public/data/flood/` (overlay) and `mb-parcel-data/flood/` (per-parcel shards) | Five **Flood** map overlays and the **Flood** table column: Designated Flood Areas, the RRV Special Management Area, the 1-in-200 year extent, the 1997 / 2009 / 2011 observed extents, and the Winnipeg waterway corridors |

### Flood zones

Nine zones, grouped into five map toggles and one table column. The column
says whether a parcel is in a flood zone, which one (strongest first, ranked
by legal force), and what share of the parcel is inside it — a quarter section
4% inside a Designated Flood Area is not encumbered the way a lot wholly
inside it is.

The overlay and the column are decided from **different geometry on purpose**:
the map draws MBFloodMapping's web-simplified layers (3–30% of the vertices,
right for a provincial boundary at town zoom), while the column joins the
full-resolution cache in `r/build_flood.R`. A boundary parcel can therefore
look outside the DFA on screen and read `RRV DFA 12%` in its cell.

The **Flood** cell keeps its ↗ deep-link into the standalone
[flood-screening tool](https://flood.jksmaps.com/), which still does
what a set-based grid cannot: the appraisal paragraph, the static exhibit, the
NRCan study-coverage index, and the full source disclosure.

Rebuild both after MBFloodMapping refreshes (see MAINTENANCE.md §6c):

```bash
cd web
npm run flood:overlay     # web/public/data/flood/ — commit here
npm run flood:shards      # mb-parcel-data/flood/ — publish per §1b
```

**Not a flood determination.** These are screening layers. The two statutory
Designated Flood Area boundaries and the Special Management Area come from the
Manitoba Land Initiative, which stopped publishing updates on 2022-02-09; a
newer DFA layer exists on DataMB and has deliberately not been repointed to.
Verify any boundary against
[MTI Designated Flood Areas](https://www.gov.mb.ca/mti/wms/permit/designated.html)
before relying on it.

### Address aliases

Manitoba has **no province-wide civic-address dataset**, so unlike the
[Winnipeg sister site](https://wpg.jksmaps.com/) —
which recovers a parcel's alias addresses by joining a separate address-point
layer to the parcel polygon — there is no second source to join here. Every
address the app knows is the one string in `ROLL_ENTRY.Property_Address`.

The aliases are inside that string instead, and two forms of it name addresses
the parcel answers to but does not begin with:

| Form | Rows | Example |
|---|---|---|
| Civic **range** | 8,964 | `1511 - 1519 26TH ST` (Brandon roll 510875) |
| **Unit** ahead of the building address | 5,972 | `Unit 10    - 1015 26TH ST` (roll 525063) |

Keyed to its leading token, the first was findable only as 1511 or 1519 — 1515
26th St, a real address on that parcel, returned nothing — and the second keyed
to no civic number at all, so an exact or range search silently dropped every
condo unit in the province. `parseCivicAddressSpans` in `lib/civicRange.js` now
reads an address as an inclusive **span** rather than a point, and the filter
tests interval overlap, so an interior number matches and a unit address keys
to its building.

The **spaced** hyphen is the whole discriminator and must not be relaxed: every
*unspaced* hyphen in this column is a legal description, not a range —
`15-42-244` is lot 15 of plan 42, `NW6-6-29W` a quarter section. A looser regex
would read thousands of those as civic ranges.

One matching change in `arcgis.js`: an exact search narrows server-side with an
anchored prefix (`LIKE '1515%'`), which a range row can never satisfy, so range
rows on the searched street are OR'd in for the client filter to decide. That
OR rides only on a query already bounded by street name or municipality — bare
province-wide it would add ~9k rows and crowd the `MAX_RESULTS` cap.

## Layout (sidebar + main pane)

The page splits into a fixed-width left sidebar holding all controls and a fluid main pane holding the map and table. On viewports below 900 px the layout collapses to a single column.

**Sidebar — Search section:**
- Municipality dropdown (preloaded with every distinct `Muni_Name_With_Typ` value; narrows the Zoning Category dropdown to the codes actually present in the muni)
- Civic Address (case-insensitive `LIKE`)
- Roll # — single value or a list. One roll runs as before; pasting many runs them all in one query and the count badge calls out any rolls that didn't match (e.g. `23 of 25 rolls matched · 2 of 25 not found: 1234, 5678`). Accepts both `3600` and `3600.000`. Also accepts a **LINC** (municipality number, `R`, then the nine-digit roll, as in `168R707400000`), which finds that one parcel with no municipality picked; a list of LINCs can span municipalities and can be mixed with plain rolls. With a municipality picked, a LINC from another municipality is named in the status line and not searched. Every other roll number field takes a LINC too: the Sales history lookup, the Sales Analysis subject roll, the Import list Roll # column (a single column of LINCs is a complete list) and the Roll Number column of a pasted or uploaded sales table (no Municipality needed on that row). See REPLICATION_GUIDE §15.5.

  One punctuation rule: **everything separates**. Comma, space, newline, `;`, `&`, `+` and `|` all mean "these are different properties", and spacing is irrelevant — `284950&373300`, `284950 & 373300` and `284950, 373300` are the same search. Each typed roll becomes its own chip, its own map highlight and badge number, and its own Parcel Snapshot.

  > Earlier builds treated `+`, `&` and `|` as **joiners** — the rolls either side merged into one subject sharing a single badge and one combined snapshot image. That merge is gone. **Property Search never groups parcels at all**: not from Roll # punctuation, and not from a parcel-list import row that lists several rolls in one cell (those expand to one independent parcel each). Grouping is a sales concept — the combined $/acre across a multi-parcel transaction — so it lives on the **Sales** tab and comes only from an uploaded sales CSV.
- Street Type (AVE, ST, DR, …) and Direction (N, S, E, …) dropdowns under the address row, mirroring MAO's civic-address search. Both are decided client-side against the `Property_Address` text: the type must sit in type position ('ST' finds "100 MAIN ST N" but not "123 ST MARYS RD", and long forms match — RD also finds "ROAD"), the direction as its own word or glued to a rural grid number ("ROAD 96W")
- Legal Description (contains), Lot / Block / Plan (exact), and Certificate of Title (contains) from the generated MAO scrape index
- MAO-parity structured searches (Advanced group), matched against tokens derived from the scrape's legal text at index load (`legalIndex.core.js`):
  - **Condo Plan / Unit** — the reversed `plan-unit` pairs condominium titles carry (`38239-1 TOGETHER WITH …`); unit ranges (`DESC 1/8-39000`) count as every unit they cover
  - **Parish lot** — Parish dropdown (data-derived: only parishes occurring in the archive, e.g. St François Xavier, Baie St Paul), Lot type (River / Parish / Settlement / Inner–Outer Two Miles / Park / Wood), Lot # and Plan, parsed from codes like `RL-65-FX-5066`; description-side lot ranges (`RL45/51-BP-626`) expand
  - **Section-Township-Range + Quarter** — canonical tokens like `NE-01-13-28-W` (≈87 % of the archive). Quarter offers NE/NW/SE/SW plus RL for township river lots; a bare range number matches both meridians, `28W` only the west one
  - All are optional AND filters under the single Search button (MAO's required-field, one-search-per-row model is deliberately not replicated), and all work province-wide with no municipality selected
- Zoning Category dropdown (per-muni narrowed)
- Status dropdown — `Any` / `Zoning Changed` / `Dev Plan Changed` / `Both Changed`
- DU mode + Min # input — `Any DU` / `0 DU only` (vacant) / `Min DU N` (≥ N units)
- Search · Clear · Export CSV — saved as `MAOADF-YYYY-MM-DD-HHMM.csv` (local time), the name the R land template looks for
- Result count badge
- Parcel click popups carry **Copy Roll · GPS Coordinates** (as in the Winnipeg app); clicking the roll number itself still opens the MAO report
- Parcel **hover** popups (search results and the Assessment Parcels layer) are reachable, as in the Winnipeg app: they hold still while the pointer heads for them and linger about 1 second after it leaves a parcel or the map, so their links can be clicked (MAO roll link, Copy Roll, GPS Coordinates, N1 ID, and Jump to parcel in list on a search result). A tall popup scrolls inside the map. See `web/src/lib/reachableHover.js`
- Sales Analysis → **Charts** opens the Sales Charts page — the land template's CMS charts in LandShiny's layout (map tabs over chart tabs on ADF Overview, CMS Charts, Agricultural, Total/Per Lot and Water pages). ADF Overview charts the near market and carries the isovalue and location-effect maps; a Sales switch (All / Bare land / Improved) and a percent-per-year trend that is applied only when measurable keep the two sets honest. Numbered comparables and Land Sets (the grid's ★ is the comp number), exclusion reasons, and a **Work file** zip of PNGs, CSVs and a self-contained summary.html — see DOCUMENTATION.md §10.0.2

**Sidebar — Map overlays section**. Each category is a collapsible
`<details>` group, with the toggles laid out two-up inside an inner
`.overlay-group-body` grid. The grid has to live on that wrapper: a
`<details>` renders its non-summary content inside an anonymous box, so a
grid declared on the `<details>` itself would treat that whole block as a
single grid item and stack the buttons in one column.

Six groups: Parcel layers, Historical, Planning, Reference, Agricultural
and Quick links. **Reference, Agricultural and Historical ship collapsed**;
the rest open. Open/closed state is *not* persisted — what you expand
stays expanded for the life of the page (the panel is never re-rendered,
so it survives tab switches and searches on its own) and a reload returns
to those defaults. Persisting it was worse in practice: opening
Agricultural once to reach a layer meant it stayed open on every future
visit, so "collapsed by default" quietly stopped being true.

A collapsed group with active settings shows an "N on" badge tinted to
that group's colour — counting ticked search filters as well as pressed
layer toggles, since a filter silently narrowing every search is exactly
what must not go invisible. Collapsed contents are `display: none`, so
they're out of layout and out of the tab order.

The **Historical** group pairs its Show button with the As of date picker
on one line, so the date reads as belonging to the toggle. While
a snapshot is loaded, hovering the map shows one box: the as-of parcel's,
with the same content as its click popup (roll, address, area, assessment
then and now, size change, lineage), whether or not the Parcels context layer
is drawing. Today's parcel tooltips stand down over it, so two boxes naming
two rolls never show at once; turn Historical off to hover today's parcels.
A prior outline under the pointer (the Prior outlines overlay, or a sale's
outline) reads in that same box, under the parcel's own lines, instead of
in a second one. The roll and address labels follow the date too: while a
snapshot is loaded, today's Assessment Parcels labels give way to the
snapshot's own, in the overlay's amber-brown, so a lot consolidated or split
since is named as it was (they show whenever Assessment Parcels or the
Historical Parcels layer is on). The lot lines follow with them: Assessment
Parcels under an As of date draws the snapshot's parcels (dashed amber, the
Historical Parcels layer) in place of today's grey fabric, so the lines and
the labels are the same date.

With **Show** on, the main **Search** covers the As of date as well as today
(2026-12-02): a roll or address search of the selected municipality also
returns the parcels the snapshot has and today's roll does not, so a retired
roll is found from the ordinary Roll # and From / To / Street / Dir boxes.
Those rows are tagged `(as of <date>)` in the Roll # cell, the Parcel Summary
title and the map popup, and carry the snapshot's address, value and area; the
status line counts them and says when the roll has since been retired (the
change history names the roll that took its land). A roll that still exists
is shown as the snapshot recorded it too (`applySnapshotRecord`): address,
frontage or area, dwelling units, assessed value and outline are that date's,
the Roll # cell is tagged `(as of <date>)`, and its hover lists what today's
roll reads instead. The Zoning, Dev-Plan and Changes columns are joined
against the snapshot's own zoning and development-plan layers over the as-of
outline. Two things on such a row stay today's and say so: the Roll # and
assessed-value links open today's assessment on Manitoba Assessment Online
(the hover says so; a retired roll has only the snapshot's archived report
address, which MAO may no longer serve), and Legal and Title, which the
snapshot does not carry, are marked `(today)`. The CSV export gains a
`Record As Of` column whenever a row is as-of, and its header note then
says which columns are the snapshot's instead of calling the rows live data.
A roll created after the
As of date is left out of the results (the status line counts those and names
the first few), so everything listed and highlighted existed on that date.
Switching Show on or off, or changing the As of date, re-runs the Property
Search on screen, so the grid never mixes two dates (a sales result set is
not re-run; its outlines follow the date as before).
Adding snapshot-only rows applies to roll and address
searches only: legal, zoning, amendment and water filters cannot be answered
from a snapshot, and imported lists stay on today's roll
(`snapshotOnlyFeatures` in `web/src/lib/historicalHighlight.js`). This
replaced a separate find box under the As of picker, removed the same day at
Jason's request, together with the per-snapshot `search.json.gz` lookup it
read: the builder no longer writes one, and the two published copies were
deleted from mb-parcel-history. The app stays pinned to the earlier commit,
which needs no change.

**Prior outlines** draws the earlier parcel shapes for the municipalities in
the results, or, with no results, for the municipality selected in the
dropdown; the status line says how many it loaded, or why it could not. The two
water-rights search filters sit at the foot of **Agricultural**, beside
the overlays they filter on. Because the Map layers panel renders under
whichever tab is active, that single pair of checkboxes serves both
Property Search and Sales Analysis with no duplicated control to keep in
sync — and they work on an imported sales CSV too, narrowing the comps to
tiled or irrigated parcels, with the count line naming how many it hid
(e.g. *5 of 5 sales plotted · 2 hidden by the licensed tile drainage
filter*).

Their two grid columns read as a scannable yes/no — Tile Drainage as
`Yes · 88%` or `No record`, Irrigation as `Yes` or `No record` — with the
licence number, licensee, status, legal location and specs on hover.

The Irrigation column, its CSV columns, and its search filter all key on
licensed **points of use** only. A point of diversion is an intake or a
well: water is taken from there, not applied to it, so it says nothing
about whether a parcel is irrigated. Diversions still draw on the map
overlay (blue, against violet for points of use); they are simply not
reported per parcel. Excluding them also halves the filter's work — about
2,500 points of use province-wide rather than 5,300 footprints across
both kinds — which is why an irrigation-filtered RM of Portage la Prairie
search now returns a complete 691 parcels instead of truncating at the
1,000-row cap.

**Only Tile Drainage carries a percentage, and that is deliberate.** The
two layers are different kinds of geometry:

- **Tile** polygons are drawn works footprints — median 99 acres but
  spanning 8 to 309, median 10 vertices, only 32% simple quadrilaterals.
  So "88% of this parcel lies inside the licensed tiled area" is a real
  measurement. It is not usually 100% because applications cover the wet
  ground rather than a whole quarter, and one licence often spans several
  parcels.
- **Irrigation** Point of Use / Point of Diversion polygons are **DLS
  quarter sections** — 92% are four-corner quadrilaterals with a median
  footprint of 803 × 804 m and 158 acres, against a quarter section's
  805 × 805 m and 160 acres. A coverage share there would describe where
  survey lines happen to fall relative to the parcel, not where water
  goes: on RM of Portage la Prairie, 64% of matched parcels sit ≥90%
  inside their licensed quarter and the rest straddle a boundary (median
  27 acres), and a parcel 40% inside a licensed quarter could be fully
  irrigated or not at all. Nothing in the geometry distinguishes those,
  so the column answers the only question the data supports — is this
  parcel within a licensed irrigation location, yes or no.

The CSV carries `Irrigation Location` (the survey quarter the licence
names) for evidence work. **`No record` is not `No`**: WALLAS holds
licensed works only and its tile polygons lag, so the honest claim is
"Manitoba has no licensed record here", not "this land is undrained".
Blank means the overlay hasn't been switched on yet, which is a third
state again. Both columns are `.water-only`, so they reveal themselves
whenever a WALLAS overlay or search filter is active and hide again when
it isn't — the same mode-class pattern the Dev-Plan columns use.
That applies in **sales-analysis mode and parcel-list imports too**: both
run the same enrichment, so an imported sales CSV gets tiled/irrigated
status per comp, and the CSV export leads each group with a filterable
`Tiled` / `Irrigated` column.

- **Tile Drainage** — licensed tiled-area footprints from Manitoba Water Rights Licensing (WALLAS). ~1,580 polygons province-wide, lazy-loaded and cached for 7 days, labelled with the licence number from zoom 11. Also populates the **Tile Drainage** table column (coverage % of parcel area + licence number, via the same area-weighted clip the Zoning and Dev-Plan columns use) and the four `Tile *` CSV columns. Every query filters `APPLICATION_STATUS` to the four licensed values, so rejected and abandoned applications never render.
- **Tile Lines & Outlets** — the lateral/header pipe runs and outlet structures inside a licensed tile area. 85,000 lines exist province-wide, so this layer holds the current viewport only: it refetches on map idle and stays empty below zoom 11 (mirroring the upstream service's own scale thresholds).
- **Irrigation Licences** — licensed water-use points of diversion (blue, where water is taken) and points of use (violet, where it is applied), filtered to `USAGE_CATEGORY = 'Irrigation'`. Popups carry licensee, groundwater-vs-surface source, works type, and aquifer or water-source name. Also populates the **Irrigation** table column — a plain `Yes` / `No record` — plus the five `Irrigation *` CSV columns (led by a filterable `Irrigated` yes/no). Only licensed points of **use** are reported per parcel; points of diversion are intakes and wells, so they draw on the map but say nothing about whether land is irrigated.
- **Water Wells** — drillers' records from GWDrill (144,000 in the province), fetched for the current view from zoom 11 in; the button says "(zoom in)" or "(did not load)" so an empty map never reads as "no wells". Solid = located to 50 m or better; hollow = only roughly located, often at the centre of the quarter section (about 70% of records); grey = sealed. Depths are feet: the service gives no unit, but limestone wells around Winnipeg have a median of 120.
- **Provincial Drains** — provincial drains, waterways, dikes, dams and reservoirs. Municipal drains are not mapped. The layer carries staff names, which are never requested.
- **Deferred: wildlife lands and treaty land claims** (Jason, 2026-12-24). Taken off the map and the report. The fetch, map layers, popups and checks stay in `lib/ruralLayers.js` and `lib/ruralChecks.js`, with tests; to bring them back, restore the buttons, `AUX_META` entries and report lines from commit a2c910d.
- **Sec-Twp Grid** — section-township grid plus river lots. With a municipality selected, it fetches the Manitoba Original Survey Legal Descriptions layer scoped to the muni boundary; without a muni, it draws the prebuilt province-wide grid from a PMTiles archive (from zoom 8 in; see MAINTENANCE.md 1c).
- **Muni Website** — opens the selected muni's official site in a new tab. Auto-detects from a lookup of published municipal websites (`MUNI_WEBSITES` in [main.js](web/src/main.js)). Reads "Muni N/A" when there is no entry for that muni.
- **PD Website** — data-driven. After every search, the dominant `PLANNINGDISTRICT` value across the dev-plan enrichment FC picks the active PD; `PD_WEBSITES` looks up its URL. Reads "PD N/A" when the PD has no website on file. Stays disabled until a search resolves the PD.

**Basemap menu** sits in the map's top-right gutter and offers Protomaps Streets,
Esri Satellite, the Natural Resources Canada transportation map, and the NRCan
elevation hillshade. A fifth
**MLI aerial 2007-2013** row appears when the locally built historical PMTiles
archive is hosted and `VITE_MLI_ORTHO_PMTILES_URL` is set. While it is active,
the trigger reports the acquisition year at the map centre. See
[`docs/MLI-IMAGERY-BASEMAP.md`](docs/MLI-IMAGERY-BASEMAP.md).

### Measure tool

**Measure** (top right of the map) reads distance, or area with perimeter. The cursor is a crosshair while placing points.

- **Snapping** (on by default, "Snap to parcel lines" turns it off): each point pulls to the nearest parcel corner within 12 px, else the nearest lot line within 10 px. A square marker shows a corner, a round one a line. It snaps only to parcel outlines on screen, so turn on **Assessment Parcels** to reach every lot in the municipality. Logic: `web/src/lib/parcelSnap.js`.
- Double-click finishes; clicking the first point also closes an area. Dragging a point of a finished shape snaps too.
- Lengths and areas are on the WGS84 ellipsoid (`web/src/lib/measuredShape.js`), the same basis as the Dimensions labels. Every parcel acreage the app reads off a polygon (results table, popups, CSV, historical parcels) uses the same file through `featureAcres()`. Before 2026-12-23 all of these used a sphere and read about 0.34% small. Checked that day on 4,000 parcels from Stanley to Thompson: within 0.06% of PROJ's geodesic areas. Acreages the assessment roll states are shown as stated, unchanged; the 2% roll-against-shape marker now compares with the corrected figure.
- Corners come from the map tiles: within about 0.1 m at quarter-section zoom, finer zoomed in. The polygons are digitized, not surveyed.

## Results table

| Roll # | Address | Legal | Title | Zoning | % | Zoning 2 | ZBL | Dev-Plan Designation | DP By-law | Soil | Risk Area | Changes | DU | Acres | SF | Assess-{year} | Walkscore | Flood |

- **Legal** and **Title** populate for searches that match the generated MAO scrape index. Legal displays the brief legal description, with detailed legal text and parsed Lot / Block / Plan available in the cell tooltip and CSV export.
- **Zoning 2** hidden when its coverage is < 1% (digitization slivers).
- **Zoning** and **Zoning 2** show the short ZONE code only; the full ZONE_NAME is in the parcel hover popup and the zoning legend.
- **Soil** is the dominant MASC crop-insurance soil rating for the parcel, pre-baked per municipality from the MASC quarter-section and river-lot sources. The river-lot build handles numeric, lettered, and suffix lot IDs such as `RR-RL-F` and `MA-RL-94B`; the cell tooltip identifies the source quarter or river lot. **Risk Area** is stamped from the official `MASC_Risk_Areas` polygon containing the parcel's representative point. Parcels outside the relevant coverage render blank.
- **Changes** column shows `Z: AG-5 → RR1` or `DP: 03/10 → 23-05` when an amendment is recorded for the row's primary overlay match. Whitespace and Esri `<Null>` sentinels in the source data are filtered out so spurious "Z: " entries no longer appear.
- **Assess-{year}** — header is dynamically year-stamped (e.g. *Assess-2024*) using the most-common assessment year parsed from `Asmt_Roll` across the result set. The dollar value itself is the link to the parcel's MAO report.
- **Walkscore** — opens `walkscore.com/score/<address>`; no API key needed (the Walk Score page renders Walk / Transit / Bike on arrival).
- **Flood** — deep-links into the sister [Manitoba flood-mapping tool](https://flood.jksmaps.com/) with `?lat=<centroid>&lon=<centroid>&label=<address>`. Falls back to `?address=…` when geometry is missing.

All columns sortable; CSV export carries the same column order plus legal detail, parsed Lot / Block / Plan, certificate-of-title text, raw coverage ratios, and the URLs for Walkscore / Flood / MAO Report.

## Preliminary Report

`report.html?muni=<Muni_Name_With_Typ>&roll=<roll>`, opened from the parcel
summary card. Extended 2026-12-23 with a **Site checks** table near the top:
zoning changes, special planning area, new survey plans, flood, water
frontage, tile drainage and irrigation licences, contaminated sites and
provincial highways. The Land section (10 acres and up) also gives CLI
capability, main soils and recent crops. Rules in `lib/ruralChecks.js`, tested
in `test/ruralChecks.test.js`.

- Each check reads Applies, Clear, No record or Not checked. Data that did not
  load is Not checked, never Clear. No record (tile, irrigation) means no
  licence on file, not proof there is none.
- **Flood** reads the per-roll table, then the simplified map outline, because
  a roll newer than the table is missing from it. The 1-in-200-year layer is
  never Clear. Past floods are Not checked where none are mapped in the
  municipality.
- **Highways**: within 100 m of the centreline. In the RM of Morris most
  fronting parcels sit within about 60 m.
- Water licences are queried for the one parcel (`fetchWaterRightsAt`); the
  province-wide download took over 30 seconds.
- Fixed at the same time: a failed zoning query used to print "No zoning
  polygon intersects this parcel"; mean slope was labelled percent but is
  degrees; contaminated sites are now measured from the parcel edge.
- **Wells and drains** (2026-12-24): queried live around the
  parcel (`fetchRuralLayersAt`). Wells are never Clear: none plotted is No
  record, and a roughly located record says it may be on other land. Drains count
  within 60 m. Nearby lists the closest
  well records within 800 m with the production depth range.
- **Copy for Word** (2026-12-24, `report/copyWord.js`, shared): the toolbar button copies the
  whole report; Copy beside a heading copies that section, or the map. Pasted headings are
  bold text, not heading styles, so a table of contents is not touched. Rows that are only an
  "Open" link are left out. Checked in desktop Word, pictures included.
- **Printing** (2026-12-23): sections run on across pages, but rows, charts and
  the census table are not split; each page's footer has the property, the date
  and the page number. The map is not saved as a picture until it has drawn (a
  tab that is not in front draws nothing). A source that does not answer in 20
  seconds reads Not checked (`settle`), and a report printed before it has
  finished loading says "This copy is incomplete."
- `lib/reportData.js`, `lib/siteGeometry.js` and `report/report.css` are shared
  byte for byte with the Winnipeg app (its `test/reportShared.test.js`).

## Kept parcels

Import parcel list wants the whole list up front. **Kept parcels** (2026-12-08,
ported from the Winnipeg app) builds the same set one search at a time, when
each parcel is easiest found on its own (one by civic address, the next by
roll, a third by clicking it on the map):

1. Search, then click **📌 Keep**, between Search and Clear Roll/Addy. It adds
   the search's ticked rows. It is greyed out until a Property Search has
   results, reads **📌 ✓** once they are all kept, and is off while Sales
   Analysis results are showing.
2. Search the next and Keep it too. A parcel can also be kept from its map
   popup: a **Keep** link sits beside Copy Roll on a search result, on an All
   Assessment Parcels parcel and on a sale in Sales Analysis (Jason,
   2026-12-08). It reads **Kept ✓** for a parcel already kept; clicking it
   again takes the parcel out.
3. The **Kept parcels** box above Map layers lists them (address and roll, ×
   to remove one; hover for the municipality), with **Show all**, **Copy
   rolls** (joined by `|`) and **Clear**. It sits outside the two tabs, so a
   Keep from a sale popup shows there too.
4. **Show all** switches to Property Search, clears the Roll #, address and
   municipality fields, and runs the kept set through the Import list path
   (`listParcelKeys`), so the grid, totals, numbering, CSV export and Addenda
   Pack see an ordinary multi-parcel result. The pill reads "Kept parcels: N
   parcels across M municipalities"; × on it leaves list mode as usual (the
   kept set itself stays).

A Manitoba roll number repeats across municipalities, so a kept parcel is
municipality number + roll (`600|38800.000`), never the roll alone, and one
kept set can span several RMs. A popup Keep is skipped where the record
carries no municipality number.

**Go to a kept parcel** (2026-12-15). Click a parcel in the box (anywhere on
its row but ◎ and ×), or Tab to its address and press Enter: the map zooms to
it, outlines it in solid dark magenta on a white edge over a stronger fill
(drawn above every other layer), marks its row with a magenta bar, and opens a
small popup just above it: the address, the municipality and roll, and with a subject tagged
its distance, e.g. "0.91 km from the subject, 216 Logan Ave" ("Subject
property" on the subject itself; plain "km from the subject" when the subject
has no civic address). A click on the map or the popup's × closes the popup
but leaves the highlight; clicking another kept parcel moves both, and the
parcel leaving the box clears them. An open popup follows the subject being
tagged, changed or cleared. A parcel still "(address pending)" has no outline
yet, so its click does nothing until the outline arrives.

**Subject and distances** (2026-12-14). ◎ on a row tags that parcel as the
subject property: the box lists it first and the rest nearest to farthest,
each with its straight-line distance, centre to centre; the subject is drawn
in the subject red; it becomes the Sales Analysis subject; and after Show all the grid gains a
**Dist (km)** column. Click ◎ again to drop the tag.

**Clear what?** (2026-12-14). With kept parcels in the box, **Clear All** asks
first: **Clear search only** (the kept list is carried across the reset),
**Clear search and kept parcels**, or Cancel.

On the map, a kept parcel **outside** the current results is drawn with a
magenta dashed outline and a light magenta wash under the results, so the set
can be seen growing while later searches run. A kept parcel that **is** in the
current results keeps the regular shading, so after Show all there is no
magenta (Winnipeg, Jason 2026-12-08).

**This visit only.** The cart is held in memory, never in `localStorage` or a
job file; a reload empties it, so the browser asks before a reload or a tab
close while it is not empty. A new search does not touch it; only Clear or
removing every parcel does. A popup Keep arrives as municipality + roll; the
tray shows "(address pending)" until a Roll Entry lookup returns the address
and outline. The cart is [`lib/keptParcels.js`](web/src/lib/keptParcels.js)
(pure, unit tested in `test/keptParcels.test.js`).

On the usual 288px sidebar the four buttons only fit on one line with Keep as
📌 alone and Search / Clear All without their 🔍 / 🗑️ icons; a container
query in `style.css` does that below 330px of row, and wider sidebars keep
every label.

## MASC coverage limits

The MASC Rating layer only paints ratings that exist in the generated quarter-section shards or the rated river-lot overlay. A 2026-05-07 coverage audit found zero MASC source centroids inside the largest blank polygons for `WEST INTERLAKE (RM)`, `PINEY (RM)`, `TACHE (RM)`, `RIDING MOUNTAIN WEST (RM)`, `DAUPHIN (RM)`, `ALONSA (RM)`, `GILBERT PLAINS (MUNICIPALITY)`, `PORTAGE LA PRAIRIE (RM)`, `TWO BORDERS (MUNICIPALITY)`, and `ARMSTRONG (RM)`, even when checking for ratings filed under another municipality. Treat those blanks as source coverage gaps or non-rated areas unless a newer MASC source file adds ratings there; do not fill them by nearest-neighbour interpolation for the map overlay.

## Static map capture

A **Generate Static Map** button between the table and the About section captures the current MapLibre view (extent, zoom, basemap, every active overlay) as a PNG. The captured image has the basemap attribution composited into the bottom-right corner so it travels with the file when right-click → Save Image As is used to drop it into a Word/PDF report.

## Route Optimizer page

`route.html` (topbar link **🧭 Route Optimizer**) puts any list of stops in the fastest driving order. It's a browser port of the local Streamlit app in `D:\Dropbox\ClaudeCode\_archive\route-optimizer`, separate from the sidebar's Mapbox Route Planner. Code: `web/src/route/`; tests: `web/test/routeOptimizer.test.js`.

- **Input:** rows pasted from Excel (header row recommended, not required: Address, City, Province/State, Notes, Name, Lat, Lon), typed addresses or `lat, lon` lines, or a CSV. A blank Start uses the first stop. Finish: one-way (default), round trip, or a fixed location.
- **Providers:** OpenStreetMap (Nominatim + the public OSRM server, called from the browser; free, about 1 address/second) or Google (Geocoding + Routes APIs, with the **user's own key**, typed into the page and kept in localStorage when "Remember" is ticked). Google's web services don't allow browser (CORS) calls, so they go through `api/route-google.js`, an Edge Function that forwards exactly three operations and holds no key of its own. In dev, `vite.config.js` serves the same handler.
- **Checks:** address ranges (`215 & 223 Cree Rd`) are geocoded by their first number. A match on a different street type (asked for Crescent, got Road) counts as not found. A match on the street but not the house number is flagged approximate (`*`).
- **Solver:** `web/src/route/optimize.js`. Exact (Held-Karp) up to 12 stops; above that 2-opt + Or-opt with double-bridge restarts, for up to 3 s. Handles asymmetric drive times.
- **Output:** the route on the site basemap, a table, Google Maps links in legs of 9 waypoints, a CSV, and a printable sheet. The sheet is a full-page map rendered off-screen at print size and fitted to the stops, then a check-off list (box, #, address, notes, blank Time column; 25 stops per Letter page). It's printed from the page itself under `@media print`, since the CSP allows no popup documents.
- **CSP:** `nominatim.openstreetmap.org` and `router.project-osrm.org` are in `connect-src` (guarded by `test/csp.test.js`).

## Architecture summary

Pure static. Vercel serves the Vite-built bundle plus the generated legal-search JSON. The browser makes its own ArcGIS REST queries directly to `services.arcgis.com` (CORS open). The contaminated-sites CSV at `manitoba.ca` is proxied through `vercel.json` `rewrites` (and a matching Vite dev-server proxy in `vite.config.js`) because the upstream doesn't send `Access-Control-Allow-Origin`.

**Per-search flow** (single direction, one parcel layer):

1. If legal-description, Lot, Block, Plan, or certificate-of-title fields are filled, search `legal-index.json` first. The matching `(muni_no, roll_no_txt)` keys become a lookup filter for the live Roll Entry query.
2. Build the parcel `where` clause from the sidebar inputs. Categorical and amendment-status filters resolve through a separate spatial query against the matching overlay layer (using actual polygon geometry, not bbox envelopes — paginated to handle large overlays); the resulting parcel OBJECTID list is ANDed into the parcel query.
3. Paginated parcel fetch from ROLL_ENTRY with a 1,000-row cap and a `_truncated` flag set whenever the cap or `exceededTransferLimit` triggers.
4. Spatial enrichment — when a muni is selected, **one bulk fetch** of every overlay polygon in that muni replaces the per-parcel envelope queries (~30× faster, eliminates transient-failure mode). Province-wide searches fall back to per-parcel envelope queries with a concurrency cap of 16.
5. Top-N area-weighted join in the browser via `@turf/intersect` + `@turf/area`, mirroring `mao-assembly/scripts/pipeline_utils.R::get_multiple_by_area()`. Top-2 zonings per parcel (with coverage % per match), top-1 dev-plan designation.
6. Fetch the official MASC risk-area polygons and stamp each result with `_soilRiskArea` from the containing `Risk_Area` polygon.
7. If a municipality is selected, fetch the precomputed parcel-MASC shard and stamp each result with `_soilRating` plus quarter-section or river-lot metadata for the Soil table cell.
8. Results enrich the table, the map fits to bounds, and the zoning legend rebuilds against the actual codes present.

**Caching.** Data classes use distinct strategies:

- **Search results** — never cached. Every Search fetches current ROLL_ENTRY rows live, even when a generated legal-index match supplies the lookup keys.
- **Generated legal index** — static deployment artifact, regenerated from the MAO scrape with `npm run legal:index` whenever `../mao-scrape/results/parcels.parquet` is refreshed.
- **Generated MASC artifacts** — static deployment artifacts regenerated with `r/build_masc_shards.R` and `r/build_parcel_masc.R` whenever MASC ratings, the river-lot scrape/KMZ, or Roll Entry snapshots are refreshed.
- **Dropdown lists + auxiliary overlays** — cached in IndexedDB (localStorage fallback) under the `mbpsCache.` namespace. The municipality / zone-category / dev-plan-category lists are served **stale-while-revalidate**: a cached list younger than 7 days is used as-is; one older than 7 days (up to 180) is still shown instantly while a single background refresh rewrites it; only a never-cached or >180-day list waits on the live query. The municipality picker also paints from the first list to arrive (cached live list or snapshot-manifest names) rather than waiting on the zoning and record-count probes, and a live muni answer under 150 names (a partial provincial republish) is shown but never cached. Most other lists and live overlays use a 7-day TTL; stable generated/reference overlays such as MASC, MASC Risk Areas, municipal boundaries, river lots, and the per-muni section grid use a 30-day TTL. Quota recovery evicts older namespaced entries before failing. Clear button wipes the namespace.
- **Per-muni overlay fetches** — cached per-muni so switching back to a recently-visited muni is instant.

**Dependencies** (`web/package.json`):

- `maplibre-gl` — map (Protomaps/OSM Streets, Esri Satellite, NRCan Transportation, and NRCan Elevation)
- `pmtiles` — reads the optional MLI historical aerial archive (inert until `VITE_MLI_ORTHO_PMTILES_URL` is set)
- `@turf/area`, `@turf/bbox`, `@turf/intersect`, `@turf/boolean-point-in-polygon`, `@turf/length` — spatial primitives for the area-weighted join + route distances
- `@mapbox/mapbox-gl-draw` — measurement / draw tool on the map
- `tailwindcss` + `@tailwindcss/vite` — utility-first styles (dev)

No application database. Two **Vercel Edge Functions** under `api/` stream the legal-index and assessment-index from GitHub Releases (CORS proxy — the indexes are ~130 MB / ~17 MB, past Vercel's static rewrite ceiling). A **Mapbox API token** drives the optional Route Planner; without it the planner cleanly disables. Generated bulk data (RollEntry fallback shards, parcel-MASC, MASC, landcover shards/tiles, river-lots) lives in the sister **[mb-parcel-data](https://github.com/jayschellenberg/mb-parcel-data)** repo and serves via raw.githubusercontent pinned to an immutable commit (moved off jsDelivr 2026-08-17 — its 50 MB package limit; see MAINTENANCE.md §1b), not from this repo. The monthly data refresh runs `monthly-refresh.bat` (wrapped by `monthly-refresh-wrapper.ps1` for email alerts on failure) and is the only scheduled job; see [MAINTENANCE.md](MAINTENANCE.md) for the runbook.

## Running the web app locally

Prerequisites: Node.js 18+ and npm.

```bash
cd web
npm install
npm run legal:index   # refresh after the MAO scrape output changes
npm run dev
```

**Optional — Mapbox token for the Route Planner.** The planner uses Mapbox's Matrix/Directions/Static APIs (free tier ~100k requests/month). Without a token the feature stays disabled and everything else works. To enable it:

```bash
cp web/.env.example web/.env.local
# Edit web/.env.local — set VITE_MAPBOX_TOKEN to your pk.* token.
```

`web/.env.local` is gitignored. For production, set `VITE_MAPBOX_TOKEN` in Vercel → Project Settings → Environment Variables. Always **URL-restrict** the token in the Mapbox dashboard so it can't be used from foreign origins (see [MAINTENANCE.md](MAINTENANCE.md) → Mapbox token).

When MASC inputs change, rebuild the static shards from the repo root before starting or deploying:

```powershell
$env:MASC_SQUARE_CSV = 'D:\path\to\masc_soil_ratings_square_with_latlon_v2.csv'
$env:MASC_RIVERLOT_CSV = 'D:\path\to\masc_soil_ratings_riverlots_v2.csv'
Rscript r/test_masc_utils.R
Rscript r/build_masc_shards.R
Rscript r/build_parcel_masc.R
```

The square builder keeps special text ranges such as `29A`, collapses
exact duplicates, and retains multiple official ratings as a slash-separated
label such as `C/H`. The conservative/worst code supplies the map colour;
the complete label appears in the map and parcel table.

Open <http://localhost:5173>. The contaminated-sites CSV proxies through Vite's dev server so Show Enviro works in dev too.

If the project is running from a synced folder and Vite reports `Outdated Optimize Dep` or an `EBUSY` rename under `node_modules/.vite`, start dev with a temp cache:

```powershell
$env:VITE_CACHE_DIR = Join-Path $env:TEMP 'mbopendata-mb-parcelsearch-vite'
npm run dev -- --host localhost --strictPort --force
```

### Two dev-server traps worth knowing (both cost an hour on 2026-08-23)

**Use `--strictPort`, and kill old servers properly.** Without it, a Vite
whose port is taken *silently* moves to the next free one — it prints
`Port 5173 is in use, trying another one...` and carries on. Restarting
repeatedly without killing the previous run leaves several servers alive on
5173, 5174, 5175… and the browser then talks to whichever one it was pointed
at, not the one just started. Note `pkill -f "vite --port 5173"` does NOT
match the real process (it is `npx vite …`); check with
`netstat -ano | grep LISTENING | grep :517` and kill by PID.

**A stale server serves a DELETED module as HTTP 200 + HTML.** Vite's dev
SPA fallback returns `index.html` for any unmatched path, so a module graph
still importing a file that a branch switch deleted gets:

```
GET /src/lib/somethingDeleted.js  →  200 OK, Content-Type: text/html
```

The browser tries to parse HTML as an ES module, that throws, and the module
importing it never executes. The symptom is a fully rendered page with **no
map, no failed network request and nothing obvious in the console** — because
the request "succeeded". If the app loads but the map never appears, suspect a
stale server before suspecting the code, and hard-reload after any branch
switch.

**Use `localhost`, not `127.0.0.1`.** They are different origins to CORS, and
only `localhost:5173` is in the R2 bucket's allowlist — see MAINTENANCE.md 1e.
On `127.0.0.1` the Assessment Parcels archive fetch fails with "Failed to
fetch".

To build for production:

```bash
npm run build
```

Output goes to `web/dist/` (gitignored). Vercel runs the same command on every push to `main`.

## Running the R tools locally

Prerequisites: R 4.5+ and the packages `sf`, `httr2`, `shiny`, `leaflet`, `DT`, `dplyr`.

```r
source("r/download_parcels.R")          # snapshots ROLL_ENTRY + zoning + dev plan
shiny::runApp("r/parcel_search_app.R")  # interactive search on the local snapshot
```

The Shiny app reads the most recent `RollEntry_YYYYMMDD.gpkg` in the project directory. Shared paths resolve through [`r/config.R`](r/config.R) — the repo root is detected from the running script's location, and the external roots (snapshot archive, sister projects) can be overridden on another machine via the environment variables documented there (`MB_PARCELSEARCH_ROOT`, `MAO_SNAPSHOTS_ROOT`, `MAO_ASSEMBLY_ROOT`, `MASC_SCRAPE_ROOT`, `MB_PARCEL_HISTORY_ROOT`) instead of editing scripts.

## Known caveats

- `.gpkg`, `.tif`, and `.parquet` snapshots are gitignored — too large for GitHub and trivially regenerable.
- Roll # digits are not unique province-wide — always pair Roll # with a Municipality.
- **The assessment roll is the primary size source, and it is not always an area.** `Frontage_or_Area` from ROLL_ENTRY states an area on ~63% of parcels (`160.00 ACRES`) and a *frontage* on the other ~37% (`110.00 FEET`) — a width, which carries no area information and cannot be converted. The **Roll Frontage/Area** column reproduces whatever the roll says, verbatim, and the map popup shows it as *Roll States*. **Acres**/**SF** repeat that figure when it is an area and are computed from the polygon otherwise, with **Acres Src** recording which. On a frontage parcel the acreage is an estimate the roll does not support — and the two can look deceptively alike (roll 26325 in the RM of Ste Anne states `80.07 FEET` on a parcel whose polygon measures 79.9 acres). A nominal placeholder area on a large polygon (e.g. `0.01 ACRES` on crown/reserve land) is detected and overridden with the geometry figure.
- **The roll's recorded area and its own polygon can disagree.** Province-wide only ~63% of parcels carry a parsable assessor area, and of those roughly 15% differ from their polygon by more than 2% (see `logs/verify_areas_full.txt`). Past that threshold the app flags the row (⚠ on Acres, plus an **Area Check** column in the CSV) — a subdivision or consolidation that has reached one half of the record but not the other looks exactly like this.
- **The provincial extract trails Manitoba Assessment Online.** ROLL_ENTRY's publish date says when the province posted the extract, not that any individual roll is current. Observed 2026-08-05: RM of Ste Anne roll 126910 was served at its pre-subdivision 17.22 ac *with a matching pre-subdivision polygon* — attribute and geometry agreeing with each other, so no cross-check could catch it — a day after the layer's own `dataLastEditDate`, while MAO's map already showed the ±2.3 ac child parcel. The footer surfaces the publish date with this caveat; recently-changed parcels must be confirmed on MAO.
- Manitoba does **not** have a province-wide civic-addresses dataset, so multi-address parcels are only findable by their primary `Property_Address`. Rural parcels often store a quarter-section description here in lieu of a street address.
- The MHTIS Traffic Flow layer doesn't carry every road segment in the province — gaps are normal in less-trafficked corridors.
- ROLL_ENTRY's `AsmtYr` column referenced in the offline pipeline does **not** exist on the live FeatureServer. The assessment year is parsed from the `Asmt_Roll` text field (e.g. *"2024 Final"* → 2024).
- Some service configurations stringify null as the literal text `<Null>`; the client treats `null`, empty, single-space, and `<Null>` as equivalent.
- MASC quarter-section polygons are visual approximations: the source CSV supplies centroids, so the app draws ~800 m squares centred on each quarter. This is suitable for appraisal-research triage, but it is not a cadastral survey boundary.
- MASC coverage is farmland-oriented. Urban-only municipalities and parcels outside rated quarter sections can legitimately have no MASC soil rating. Risk-area coverage comes from the separate official MASC Risk Areas polygon source.
- **Tile drainage is licensed works only, and the polygon layer lags.** WALLAS layer 7's newest `APPLICATION_DATE` is 2024-08-29 while its own application tracker (layer 8) runs to the present, so recently-licensed tile may have no polygon yet. Unlicensed and older installations never appear at all. A blank Tile Drainage column is therefore **not** evidence that land is undrained — the CSV export carries this caveat on its face whenever water-rights data is included.
- The `TILE_*` detail fields (area, depth, lateral spacing, outlet type) are populated on well under 10% of records — 129 of 1,633 tile polygons carry `TILE_AREA`. The overlay popup and column tooltip show whichever fields exist rather than a fixed layout.
- WALLAS tile polygons describe the area *applied for*. `LEGACY_LABEL` distinguishes "Area of Proposed Tile Drainage Network" from "Area of Tile Drainage Network", but it is frequently null, so treat every footprint as approximate.
- ArcGIS's `esriSpatialRelIntersects` counts edge contact as an intersection, and neighbouring survey polygons share edges by construction, so the server-side filters return parcels a licensed area merely grazes. A match covering under 1% of a parcel (`MIN_WATER_COVERAGE` in [main.js](web/src/main.js)) is discarded rather than reported — a clipped rim says nothing true about whether land is drained or watered. The filters then drop those parcels outright once the exact clip has run, and the count line says how many went (e.g. *26 parcels found · 10 dropped (edge overlap only)*), so a filtered result never contains a row the column can't vouch for.
- Both water-rights filters (**Licensed tile drainage only**, **Licensed irrigation only**) resolve server-side to a parcel OBJECTID set, so the 1,000-row result cap applies to the already-filtered set rather than hiding matches behind it. Ticking both ANDs them. The irrigation filter matches licensed points of **use** only, matching what the Irrigation column reports, so the filter and the column can never disagree. Both live at the foot of the Agricultural group in Map layers and apply to an imported sales CSV as well as a Property Search.
- Footprints are sent to Roll_Entry in batches of 25 as a single multi-ring polygon rather than one request per footprint (`WALLAS_FILTER_BATCH_SIZE` in [arcgis.js](web/src/arcgis.js)). Ring winding is normalized first — Esri reads clockwise rings as outer and counter-clockwise as holes, so a naive merge would punch footprints out of their neighbours. Verified against the live service and unit-tested in [wallasFilterGeometry.test.js](web/test/wallasFilterGeometry.test.js).
- Expect the water-rights columns to take a while on a large, irrigation-dense result set: the exact area clip is the cost, not the queries. RM of Portage la Prairie with **Licensed irrigation only** returns a complete 691 parcels in ~26 s, of which the exact clip is the bulk and the spatial queries ~2 s; a plain muni search there is ~10 s. The clip runs in a Web Worker so the UI stays responsive, and the status line reads "Checking water-rights licences…" while it works. Ordinary searches are a few seconds.
- Irrigation is licensed works only, with the same "blank is not proof" caveat as tile drainage. `WATER_SOURCE_NAME` and `ACQUIFER_NAME` are frequently null even on current licences, so the Irrigation Source CSV column is often empty — `Irrigation Supply` (Groundwater Use / Surface Water Use) is the reliable field.
- WALLAS's "Point of Diversion" and "Point of Use" layers are **polygons**, not points, despite the naming — the geometry is the legal-location footprint the licence attaches to, at survey-quarter granularity. That is why the Irrigation column carries no coverage percentage: see the Map overlays section above. The Tile Drainage percentage is the share of the *parcel* covered by the licensed footprint, the same basis as the Zoning and Dev-Plan columns.
- WALLAS layer 7 carries no `LOCAL_GOVERNMENT` column (layer 8 does), so municipal narrowing is spatial. The tile-only filter fetches the muni's extent via one `returnExtentOnly` request and clips the polygon set before running per-polygon parcel queries; without a municipality selected it has to test every licensed footprint in the province, which is slow but correct.
- `MUNI_WEBSITES` and `PD_WEBSITES` (in [main.js](web/src/main.js)) are hand-curated from the province's official Municipal and Planning District contact directories, and nothing refreshes them. A muni with no entry renders as "Muni N/A" — adding an entry promotes it to a working button. **A missing entry is better than a wrong one:** an absent key degrades honestly, while a rotted URL lights the button and opens a browser error or a domain squatter, which reads as this app's bug. A full check on 2026-08-05 found 15 of 153 URLs dead (6.6% of munis, 26% of planning districts) — repointed where a replacement existed, removed otherwise. Half the failures returned HTTP 200, and many municipalities legitimately brand off-name, so an automated checker would flag more good entries than bad; re-derive from the provincial directory after the October 2026 municipal elections instead.

## Replicating this for another jurisdiction

See [REPLICATION_GUIDE.md](REPLICATION_GUIDE.md). Originally written for the Winnipeg Socrata source; §14 covers this ArcGIS REST variant including every operational detail an adaptation would need: SQL92 dialect quirks (no `TRIM()`, `<Null>` sentinel), bulk-fetch vs per-parcel envelope decision, true polygon-geometry filter resolution, paginated OBJECTID collection, localStorage TTL caching, the Web Worker / rbush optimization deferred to a follow-up perf pass, and the comprehensive muni/PD lookup pattern.
