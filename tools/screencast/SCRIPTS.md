# Video scripts

Rebuilt from `shotlists/*.json` by `python make_scripts.py`. Narration is read exactly as written; the italic line under each step is what happens on screen.

## mb-01-search-basics (Manitoba, recorded)

_Before recording: wait for it_

**0.** This is Manitoba Parcel Search. It covers every assessed parcel outside Winnipeg, with the map on the right and the search panel on the left. Everything it shows is built from open data: the assessment roll, the parcel fabric and zoning published by the Government of Manitoba and the municipalities. In this video we find a property, open its assessment report, turn on the main map layers, and export the result.
<br>_[cursor rests]_

**1.** Most searches start with a municipality. Pick it from the list, or type a few letters to jump to it. The map flies to the municipality and outlines it.
<br>_[pick "BRANDON (CITY)" in #municipality]_

**2.** If you already know the roll number, type it here. Press Enter or a comma to add it as a chip. Several rolls can be stacked in one search, which is the everyday case for a farm with six quarters or a portfolio, and the next video shows that in detail. A LINC works here too: the municipality number, the letter R, then the nine-digit roll. A LINC finds its parcel with no municipality picked, so one list can span several municipalities.
<br>_[click .chip-input[data-target="roll"] .chip-input-text; type "510875"; press Enter; hover .chip-input[data-target="roll"] .chip-input-text]_

**3.** Press Search. The parcel is highlighted on the map and listed in the results table below.
<br>_[click #search; wait for it]_

**4.** Turn on Dimensions in the Parcel Layers group. Once a quarter section or less is on screen, the lot lengths are drawn along each side. Where a side agrees with the frontage stated on the roll, the roll figure is shown and marked roll. The rest are measured from the survey parcel, which may not line up exactly with the assessment parcel, so treat them as approximate and verify against the plan.
<br>_[click #dims-toggle]_

**5.** Zoning shades every parcel by its zone and builds a legend. Hover a parcel for the zone code, and the Zoning and Zoning Type columns appear in the table.
<br>_[click #zoning-toggle; click #dims-toggle; click #zoning-toggle]_

**6.** The roll number in the table is a hyperlink to that parcel's report on Manitoba Assessment Online. Here is the pro tip: log in to M A O in another browser tab first. The link then opens straight into the logged-in site, with the full report and sales history, instead of the public page.
<br>_[hover #results tbody tr td a; hover #results tbody tr td a]_

**7.** Expand the Reference group for the province-wide layers. Environmental Sites marks the sites the province tracks for environmental impact. Traffic Counts adds the provincial count stations. And the Section Township grid draws the survey grid, clicking again for quarters.
<br>_[click details.overlay-group[data-group=reference] summary; click #contam-toggle; click #stations-toggle; click #grid-toggle; click #grid-toggle; click #contam-toggle; click #stations-toggle; click #grid-toggle; click details.overlay-group[data-group=reference] summary]_

**8.** Clear the roll and search by civic address instead. After two letters the Street box suggests the municipality's streets, and street direction has its own Dir box on the same row. One number is a contains match, so 1511 finds the range 1511 to 1519 26th Street.
<br>_[click #clear-roll-address; type "1511" in #address-from; type "26TH" in #address-street; press Enter; wait for it]_

**9.** Click a parcel on the map for a quick popup. From here you can copy the roll number, copy the GPS coordinates, or jump to the row in the list. Tick Hover, beside the Search button, and the same popup opens as the mouse passes over a parcel and holds still so its links can be clicked.
<br>_[click .maplibregl-canvas; hover #hover-toggle-label]_

**10.** Search a whole street with no number to see every parcel on it. The count line reports how many were found, and the table pages through them.
<br>_[click .maplibregl-popup-close-button; clear #address-from; click #search]_

**11.** Column presets switch the table to the columns you need: Sales analysis, Commercial Sales, Land Sales, Zoning check, Agricultural, Residential, or the full detail. The gear lets you build your own set.
<br>_[pick "Zoning check" in #columns-preset; click #columns-gear; press Escape]_

**12.** Click any column header to sort. Untick a row to drop it from the map and the export without re-running the search.
<br>_[click #results th[data-col=address]; click #results tbody tr:nth-child(2) input[type=checkbox]]_

**13.** Export CSV writes the current table, with a provenance note on top, so the data source and date travel with the file. That is the basic search loop. The next video covers legal descriptions, titles and imported lists.
<br>_[hover #export]_

## mb-02-legal-title-lists (Manitoba, recorded)

_Before recording: wait for it_

**0.** Beyond roll numbers and addresses, Manitoba Parcel Search understands legal descriptions, certificate of title numbers, and pasted lists. Open Additional Searches to see the extra fields.
<br>_[click details.advanced-filters summary]_

**1.** Section, township and range have their own row, so a quarter like the north-east of 27, 7, 4 east can be typed directly. A certificate of title number goes in the title box, and lot, block and plan have their own fields. The legal description box is a free-text contains match for anything else, like a parcel letter or a river lot. Any of these searches the legal index, so they take a little longer than a roll search.
<br>_[hover #str-quarter; hover #title; hover #lot; hover #legal-text]_

**2.** Condominiums are searched by condo plan and unit. In the R M of Montcalm, unit 1 on plan 38239 returns the unit, not the whole building.
<br>_[pick "MONTCALM (RM)" in #municipality; open Additional Searches; type "38239" in #condo-plan; type "1" in #condo-unit; press Enter; wait for it]_

**3.** When you have a list of parcels from a client or a spreadsheet, use Import list. Paste rolls with their municipality, title numbers, or even a bare quarter section, one per line.
<br>_[click #clear; open Additional Searches; click #parcel-list-import-trigger; wait for it; type "313960, RM OF SPRINGFIELD
505, CITY OF STEINBACH
254210, ROCKWOOD
NE27-7-4E" in #parcel-list-import-text]_

**4.** Next lets you confirm which column is which. Resolve looks every line up and runs the search in one go. The quarter section line resolves through the legal index, so give it a moment.
<br>_[click #parcel-list-import-next; click #parcel-list-import-resolve; wait for it]_

**5.** The imported list pill shows how many parcels resolved, and anything that did not match is listed in the unmatched drawer with a download. Clear the pill to leave list mode.
<br>_[hover #parcel-list-pill]_

**6.** With more than one parcel, the Numbering pill labels them on the map. By muni numbers them in roll order within each municipality. Entry order keeps the order you typed, which is what you want when the list matches a report.
<br>_[click [data-pill=numbering] [data-mode=muni]]_

**7.** Multiple rolls is the everyday case: a farm with several quarters, or a client's portfolio. Type them straight into the roll box, separated by a comma, a space or an ampersand, or paste the whole list from a spreadsheet. Each becomes a chip, one search returns all of them, and numbering labels them on the map in the order you entered.
<br>_[click #clear; pick "BRANDON (CITY)" in #municipality; click .chip-input[data-target="roll"] .chip-input-text; type "510875, 525063"; press Enter; click #search; wait for it; click [data-pill=numbering] [data-mode=entry]]_

**8.** One more way: Keep, beside the Search button, puts the ticked parcels in the Kept parcels list, so the next search can be mapped together with them. Click a kept parcel to move the map to it. Tag one as the subject with the target button, and the others show their straight-line distance from it, in the list and in a distance column in the table. With parcels kept, Clear asks whether to clear the search only, or the kept parcels too. That is every way to get parcels into the tool. Next, the map layers.
<br>_[click #roll-keep-btn; wait for it; click #kept-tray-list li:last-child .kept-tray-addr; click #kept-tray-list .kept-tray-subject-btn; page script; click #clear; wait for it; click dialog[open] button:has-text("Cancel")]_

## mb-03-map-layers (Manitoba, recorded)

_Before recording: wait for it; pick "STEINBACH (CITY)" in #municipality; type "30" in #address-from; page script; type "FIRST" in #address-street; press Enter; wait for it; click #zoning-toggle; wait for it; click #zoning-toggle; click #clear-roll-address; pick "BRANDON (CITY)" in #municipality; click .chip-input[data-target="roll"] .chip-input-text; type "510875"; press Enter; click #search; wait for it_

**0.** The Map Layers panel sits under the search fields. Groups collapse, and a badge on a collapsed group shows how many of its layers are on. Each button lights up when its layer is active.
<br>_[hover #map-layers-section]_

**1.** Assessment Parcels draws every parcel in the municipality, not just the result. Dimensions adds the lot lengths once a quarter section or less is on screen. MLS Areas draws the real estate boards' M L S area boundaries; click one for its code and board. Unit Labels adds townhouse and condo unit labels at street level, where the municipality has contributed them.
<br>_[click #muni-parcels-toggle; click #dims-toggle; click #mls-toggle; click #mls-toggle; hover #unit-labels-toggle]_

**2.** Zoning shades the parcels by zone and builds a legend. Development Plan adds the dev plan designation and its columns to the table. Both come from open data: the Government of Manitoba's land use and development services and the municipalities' published by-laws. Planning also has the CentrePort special planning area, zoned by provincial regulation rather than the Rosser by-law, and New Plans, the plans whose parcels have appeared on the provincial map since early 2025.
<br>_[click #zoning-toggle; click #devplan-toggle; hover #spa-toggle; hover #new-plans-toggle]_

**3.** The changes pill works best on a bigger set. Switch to Steinbach and search 30 to 100 First Street: nineteen parcels come back. Untick a few rows and the map re-centres on the parcels that are still ticked, so culling one end of a street brings the rest back into view.
<br>_[click #clear-roll-address; pick "STEINBACH (CITY)" in #municipality; type "30" in #address-from; page script; type "FIRST" in #address-street; press Enter; wait for it; click #results tbody tr:has-text('21800') input.row-select; click #results tbody tr:has-text('21900') input.row-select; click #results tbody tr:has-text('22000') input.row-select; click #results tbody tr:has-text('22100') input.row-select]_

**4.** Turn zoning on. The Zoning and Dev Plan Changes pill finds the parcels whose zoning has changed since the previous publication. Click Show if you only want to see the sites with a zoning change: two parcels on this street were rezoned from R L D to R M D, and they are outlined on the map. Hover or click either one and the popup carries the same amber change badge as the table. Filter reduces the result set to just those two, and Off puts the full set back.
<br>_[click #zoning-toggle; wait for it; click .changes-mode-pill .changes-mode-btn[data-mode=show]; hover #results tbody tr:has-text('24300') .badge-amend; click .changes-mode-pill .changes-mode-btn[data-mode=filter]; click .changes-mode-pill .changes-mode-btn[data-mode=off]; click #zoning-toggle; click #devplan-toggle; click #dims-toggle]_

**5.** Reference holds environmental sites, traffic count stations, Manitoba Highways and the traffic flow layer with an annual average daily traffic legend. The section and township grid cycles from sections to quarters.
<br>_[click details.overlay-group[data-group=reference] summary; click #highways-toggle; click #flow-toggle; click #grid-toggle; click #flow-toggle; click #highways-toggle; click #grid-toggle; click #grid-toggle; click details.overlay-group[data-group=reference] summary]_

**6.** Water Influence classes parcels as waterfront, near water, or neither, and the Water Proximity pill filters the search on that class. The Agricultural group has its own video.
<br>_[click details.overlay-group[data-group=water] summary; click #water-toggle; hover [data-pill=water] [data-mode=waterfront]; click #water-toggle; click details.overlay-group[data-group=water] summary]_

**7.** Multi-Family maps the existing multi-family inventory above a chosen dwelling-unit count. New Multi-Family shows the apartment buildings added to the assessment roll from 2016 on, and New Condos shows the new condo developments with their unit counts.
<br>_[click details.overlay-group[data-group=multifamily] summary; click #mfinv-toggle; click #mfinv-toggle; click details.overlay-group[data-group=multifamily] summary]_

**8.** Flood brings in the designated flood areas, the special management area, the 1 in 200 year flood extent, historical flood extents and the Winnipeg waterway corridors.
<br>_[click details.overlay-group[data-group=flood] summary; click #flood-dfa-toggle; click #flood-f200-toggle; click #flood-dfa-toggle; click #flood-f200-toggle; click details.overlay-group[data-group=flood] summary]_

**9.** Every layer you turn on is written into the page address, so you can bookmark a view or paste the link to a colleague and they see the same layers.
<br>_[cursor rests]_

## mb-04-map-tools-history (Manitoba, recorded)

_Before recording: wait for it_

**0.** This video covers the map tools: place search, basemaps, measuring, the historical as-of view, and the data status page.
<br>_[cursor rests]_

**1.** The box at the top left of the map finds towns and municipalities by name. Pick one and the map flies there, drops a pin, and sets the municipality for you.
<br>_[click input[placeholder^='Find a town']; type "Souris"; press ArrowDown; press Enter]_

**2.** The basemap menu switches between streets, satellite imagery, N R Can transportation and elevation, and Esri Wayback historical imagery with a date picker.
<br>_[hover .basemap-menu-trigger; click .basemap-menu-item[data-key=satellite]]_

**3.** Measure gives distance and area. Click points on the map and double-click to finish. The readout shows metres and feet, or hectares, square feet and acres.
<br>_[click .measure-control button; click .measure-modes button[data-mode=area]; click on map; click on map; click on map; double-click on map; click .measure-done]_

**4.** Back on streets. Search a Brandon parcel that was subdivided last year, roll 562264 on Braecrest Drive.
<br>_[hover .basemap-menu-trigger; click .basemap-menu-item[data-key=streets]; pick "BRANDON (CITY)" in #municipality; click .chip-input[data-target="roll"] .chip-input-text; type "562264"; press Enter; click #search; wait for it]_

**5.** Open the Historical group, pick an as-of date, and press Show. The parcel's earlier boundary is drawn in dashed amber over today's, so you can see the land before the subdivision.
<br>_[click details.overlay-group[data-group=historical] summary; pick latest as-of date; click #historical-toggle]_

**6.** The sub-layers add the whole historical parcel fabric, coloured by how much each parcel changed, plus the zoning and development plan as they stood on that date.
<br>_[click #historical-layer-parcels; click #historical-layer-parcels]_

**7.** Prior outlines is the other way round. It shows earlier shapes of any parcel in the result municipality that was reshaped or retired since early 2025, from weekly snapshots of the provincial layer.
<br>_[click #historical-toggle; click #prior-outlines-toggle; click #prior-outlines-toggle; click details.overlay-group[data-group=historical] summary]_

**8.** Property Data Status, in the Data menu at the top right, reports when each municipality's assessment roll was last refreshed, when the site data was published, and whether the live map services are responding. Check it when a number looks stale.
<br>_[click #data-sources-details summary; click #data-status-open; wait for it; type "Brandon" in #data-status-muni-search; click #data-status-close]_

**9.** The same Data menu lists every source behind the tool with its refresh date, and links to the full methods page.
<br>_[page script; click #data-sources-details summary]_

## mb-05-report-outputs (Manitoba, recorded)

_Before recording: wait for it; pick "BRANDON (CITY)" in #municipality; click .chip-input[data-target="roll"] .chip-input-text; type "510875"; press Enter; click #search; wait for it_

**0.** Once a subject is found, the buttons at the bottom of the Map Layers panel produce the images and files that go into a report. This video shows Capture Map, the overall location map, and the three packs: the Addenda Pack, the Parcel Pack and the Aerial Pack.
<br>_[hover #static-map-btn]_

**1.** Capture Map renders the current view at 1950 by 1050 pixels, which is six and a half by three and a half inches at 300 d p i, the size of a report figure. Turn on zoning first and the legend can be included.
<br>_[click #zoning-toggle; click #static-map-btn; wait for it]_

**2.** Tick Include legend and the scale bar and north arrow. Copy image puts it on the clipboard for pasting straight into Word. Download P N G or J P G saves a file, named for the municipality and the roll number.
<br>_[click #map-capture-legend; click #map-capture-furniture; hover #map-capture-copy; press Escape]_

**3.** Alt C is the shortcut. It copies the current map view to the clipboard with no dialog at all.
<br>_[click #zoning-toggle; press Alt+c]_

**4.** M B Overall Map draws the province location map with a subject callout. Change the callout text and move the arrow to any side. Where there is a closer map, the base map list offers it: the highway map's city page for thirteen cities and towns, the provincial map of the rural municipality, or a community plan. This subject is in Brandon, so the Brandon map is offered. Copy or download the image.
<br>_[click #location-map-btn; wait for it; hover #location-map-output; pick "Brandon map" in #location-map-output select[aria-label="Base map"]; press Escape]_

**5.** Addenda Pack builds the whole report set in one click. The Manitoba location map comes first, then a city map, a municipal map or a community plan where the subject is on one. After those come a neighbourhood map that names the municipality and shows the highways, a wide aerial and a close-up aerial, a site map of the assessment parcels with the lot dimensions, and a zoning map.
<br>_[click #addenda-pack-btn]_

**6.** The zoning map names the by-law, with its effective date where that is known, and marks the subject's zone in the legend. When every map has rendered, a review window shows them all. Check each one, then download them singly or all as one zip, saved as J P G under one megabyte or as P N G. The map view is put back afterwards.
<br>_[wait for it; hover #pack-review-grid]_

**7.** A property on several rolls is handled as one subject. With two to ten parcels in the results, the location maps point an arrow at each group of parcels and the other maps frame the main group. A map of all the results is added when the parcels are spread out.
<br>_[click #pack-review-modal [data-close]]_

**8.** Parcel Pack, beside it, works parcel by parcel. It needs two or more parcels in the results, and gives each one three maps of its own: a site map, the same site map with dimensions, and a close-up aerial, with only that parcel highlighted.
<br>_[hover #parcel-pack-btn]_

**9.** With several parcels, a list opens first. Each parcel gets its own maps unless you choose to show it with another, which suits a small parcel beside a large one. A pack holds up to forty parcels, and clicking the button again cancels it.
<br>_[hover #parcel-pack-btn]_

**10.** Aerial Pack is the quick one: a single satellite image of each parcel, highlighted and zoomed to fit, zipped up and named by roll. It suits a farm with many parcels, and the agricultural video shows it. That is the report set.
<br>_[hover #snapshot-zip-btn]_

## mb-06-agricultural-layers (Manitoba, recorded)

_Before recording: wait for it; pick "SPRINGFIELD (RM)" in #municipality; click details.overlay-group[data-group=agricultural] summary; click #cli-toggle; wait for it; click #cli-toggle; click #cli-toggle; click #landcover-toggle; wait for it; click #landcover-toggle; click #landcover-toggle; click details.overlay-group[data-group=agricultural] summary_

**0.** This video is about farmland. Manitoba Parcel Search carries the agricultural data an appraiser reaches for on a rural file: MASC productivity ratings, soil class, land cover, crop history, tile drainage and irrigation. Start by picking a rural municipality, here the R M of Springfield.
<br>_[pick "SPRINGFIELD (RM)" in #municipality]_

**1.** Search a quarter section the way it reads on the title. Open Additional Searches, type the quarter, section, township and range, and press Enter. Every roll on that quarter is returned.
<br>_[click details.advanced-filters summary; pick "NW" in #str-quarter; type "20" in #str-section; type "11" in #str-township; type "6E" in #str-range; press Enter; wait for it]_

**2.** Switch the columns to the Agricultural preset. The table now leads with the MASC rating, land cover and the cultivated share, then the roll's stated size, crop history, water influence, soil class, soil type, slope, MASC risk area, tile drainage and irrigation, alongside zoning and the legal description.
<br>_[pick "Agricultural" in #columns-preset; scroll the table sideways]_

**3.** Now the map. Open the Agricultural group. MASC Risk Areas draws the crop insurance risk areas, and MASC Rating colours every parcel in the municipality by its soil productivity rating from the Manitoba Agricultural Services Corporation, the rating that drives crop insurance coverage.
<br>_[click details.overlay-group[data-group=agricultural] summary; click #riskarea-toggle; click #riskarea-toggle; click #masc-toggle]_

**4.** Click any parcel on the map and the popup carries its MASC rating and risk area, so you can read the rating of a neighbour without searching for it.
<br>_[click .maplibregl-canvas; click .maplibregl-popup-close-button]_

**5.** Soil Productivity shows the Canada Land Inventory class for agriculture, from class 1 down to class 7. Click it again and the layer switches to soil type, the soil associations from the provincial soil survey.
<br>_[click #masc-toggle; click #cli-toggle; wait for it; click #cli-toggle; click #cli-toggle]_

**6.** Land Cover is the federal land cover map. The first view shows the dominant cover on each parcel: cropland, grassland, forest, wetland or water. The second view shows the detailed classes.
<br>_[click #landcover-toggle; wait for it; click #landcover-toggle; click #landcover-toggle]_

**7.** Crop History is built from seventeen years of the annual satellite crop inventory. Years Cropped colours each parcel by how many of those years it was in crop, which separates land that is farmed every year from land that only looks arable. Click again for the land use view, which shows what was there in the latest year.
<br>_[click #landfacts-toggle; click #landfacts-toggle; click #landfacts-toggle]_

**8.** The cultivated share and the years-cropped figure in the table come from the same data, so the numbers you export match the map. A caution: these are satellite classifications, not a cropping record. The figures can be off where land was recently broken, and they may differ from what M A O reports for the parcel. They are often quite close, but use them with caution and verify where you can.
<br>_[hover #results th[data-col=cultpct]; hover #results th[data-col=landfacts]]_

**9.** Tile Drainage shows the registered tile-drained fields. Tile Lines and Outlets adds the drainage network itself once you are zoomed in. Irrigation Licences marks each licensed point of use, where water is actually applied.
<br>_[click #tile-toggle; click #irrigation-toggle]_

**10.** The two pills beside them are search filters. Set Tile drainage to On and the search returns only tile-drained parcels. Irrigation On returns only parcels with a licensed point of use. Narrow by municipality first, because an unscoped irrigation search covers about twenty-five hundred points province-wide.
<br>_[hover [data-pill=tile] [data-mode=on]; hover [data-pill=irrigation] [data-mode=on]; click #tile-toggle; click #irrigation-toggle]_

**11.** Water Influence, in the Water group, classes each parcel as waterfront, near water, or neither, which matters for recreational and hobby-farm land as much as for crop land.
<br>_[click details.overlay-group[data-group=agricultural] summary; click details.overlay-group[data-group=water] summary; click #water-toggle; click #water-toggle; click details.overlay-group[data-group=water] summary]_

**12.** For a farm with several parcels, Aerial Pack, under the Addenda Pack, makes a satellite J P G of every parcel in the result, each highlighted and zoomed to fit, and zips them up named by roll. Parcel Pack, beside it, adds a site map and a site map with dimensions for each parcel. The two parcels on this quarter give two of each.
<br>_[hover #snapshot-zip-btn; hover #parcel-pack-btn]_

**13.** Every one of these layers is open data from the Government of Manitoba and the Government of Canada, each adds its columns to the table, and Export CSV carries the figures out with the parcel. For sales of farmland, the Sales Charts page has an Agricultural tab that plots price per acre against these same variables.
<br>_[hover #export]_

## mb-07-sales-paste (Manitoba, recorded)

_Before recording: load page_

**0.** The Sales Analysis tab analyses sales. This video shows one way to get sales in: pasting the results of a sales search on Manitoba Assessment Online, which anyone with an M A O subscription can do.
<br>_[hover #tab-btn-sales]_

**1.** Sign in to M A O as a subscriber and open the sales search. Pick the municipality, here the R M of Springfield, and the sale type group, here residential bare land. A tip: set a minimum sale amount of a hundred dollars or so. That keeps nominal, non-arm's-length transfers, like one-dollar sales, out of your results. Then Search.
<br>_[wait for it; page script; pick "189" in #ctl00_PublicContent_lstSalesMuni; pick "1" in #ctl00_PublicContent_lstSaleTypGrp; type "100" in #ctl00_PublicContent_txtSaleAmt1; click #ctl00_PublicContent_btnSearch; wait for it]_

**2.** M A O lists the matching sales a page at a time. Select the results table, including the header row, and copy it.
<br>_[hover #ctl00_PublicContent__ResultDataGrid; press Control+c]_

**3.** Back in Parcel Search, on the Upload and Paste tab, click Paste data.
<br>_[open the Upload / Paste tab; click #sales-import-trigger; wait for it]_

**4.** Paste the table into the box. The columns are the ones M A O gives you: sale date, consideration, municipality, roll number, street address, legal description and primary property. Roll number and municipality are the two the tool needs to find each parcel.
<br>_[cursor rests]_

**5.** Press Load sales. Each sale is matched to its parcel and plotted. The status line reports how many were placed, any duplicates merged, and any roll not yet on the parcel map, which is shown at an approximate location.
<br>_[click #sales-import-load; wait for it]_

**6.** From here the pasted sales go through the same filters as any other sales: the date presets in the Search group, then assessment class, structure type, vacant or improved and the rest under Refine results.
<br>_[hover .date-preset-btn[data-months="36"]; hover details.more-filters summary; hover #vacant-improved]_

**7.** If a search runs to several pages, copy each page into one Excel sheet, keeping a single header row, and save it as a C S V. Upload sales C S V loads that file into this same tool, and Recent brings back earlier pastes and uploads without copying them again.
<br>_[hover #sales-dropzone; hover #recent-uploads-select]_

**8.** The grid, the comp stars, the exclusion reasons and the Charts window all work on pasted sales the same way.
<br>_[hover #charts-open]_

## mb-07b-sales-filters-subject (Manitoba, recorded)

_Before recording: open the Upload / Paste tab; click #sales-import-trigger; wait for it; paste data/paste-springfield-min100.tsv into #sales-import-text; click #sales-import-load; wait for it; page script_

**0.** This video picks up with the 77 residential bare land sales pasted from M A O for the R M of Springfield. It shows how to narrow them down with the search filters, and how to set a subject property and a search radius.
<br>_[hover #results-status]_

**1.** Start with the date, in the Search group. The presets keep sales from the last 3 to 72 months, counted back from today. Here, 6 months. You can also type exact From and To dates. The status line above the grid shows what's left: 27 of the 77 sales.
<br>_[click .date-preset-btn[data-months="6"]; hover #sale-date-from; hover #results-status]_

**2.** Next, vacant or improved, under Refine results. Vacant Land Only keeps the sales where buildings are only a small part of the assessment. That cut-off is the building threshold, which appears on the line below, five percent by default, and it can be a percentage or a dollar amount. Twenty-four sales are left.
<br>_[pick "vacant" in #vacant-improved; hover #vacant-threshold; hover #results-status]_

**3.** Refine results holds the rest, and each one applies as soon as you set it. Size works in acres, square feet or front feet. Here, a maximum of one acre keeps the lots and drops the acreages. Price per acre has a range of its own. A sale price range, up in the Search group, trims what remains: a minimum of fifty thousand dollars drops the two lowest sales.
<br>_[type "1" in #size-high; press Tab; hover #sales-ppa-low; type "50000" in #sales-price-low; press Tab]_

**4.** The zoning filter keeps only the zones you tick. Ticking R T alone drops the R S lots, leaving eight sales. Zoning type does the same with broader groups, such as residential or rural.
<br>_[click #zoning-filter summary; click #zoning-filter input[value=RT]; click #zoning-filter summary; hover #zonecat-filter summary]_

**5.** Far-flung flags sales more than a set distance from the rest of the group, thirty kilometres by default. Keep shows them with a flag, and Exclude drops them; the count underneath says how many are flagged. All of these Springfield sales are well inside that.
<br>_[hover #far-flung-km; hover [data-pill=farflung]]_

**6.** Now the subject property, in its own group above Refine results. Type its roll number, here 45 Oak Meadow Drive in Oakbank, a vacant 65-foot lot. Set a maximum distance of five kilometres and click Set. The subject is outlined in blue on the map, a distance column is added at the far right of the grid, and only the two sales within five kilometres remain.
<br>_[type "163408.240" in #subject-roll; type "5" in #distance-max; click #subject-apply; hover #results-status]_

**7.** Every active filter is listed in the status line, and the grid, the map and the Charts window all follow them. The cross next to Set removes the subject. Clear, at the top beside the job buttons, resets the whole page, including the pasted sales, so use it only to start over.
<br>_[hover #results-status; hover #subject-clear; hover #sales-clear]_

## mb-08-sales-database (Manitoba, recorded)

_Before recording: load page_

**0.** For firm users, there's a faster way to get sales in than copying from M A O. The firm's weekly M A O sales export is kept on Dropbox, and the Sales Analysis tab can link to it directly, covering every municipality at once. This video shows how to connect it.
<br>_[hover #sales-db]_

**1.** Click the M A O Sales Database tab, then Choose export folder.
<br>_[open the MAO Sales Database tab; hover #sales-db-import]_

**2.** Windows opens its folder picker. Go to Dropbox, then Shared Info, and select the App Market Data folder. The app finds the sales inside it. If you see App Market Data Limited instead, select that.
<br>_[cursor rests]_

**3.** The browser then asks, Allow this site to view and copy files? Click Allow. The app keeps its own copy of the sales in this browser on your computer. Nothing is uploaded.
<br>_[cursor rests]_

**4.** Every municipality file imports. The status line at the top of the tab shows how many sales were loaded and the newest sale date.
<br>_[click #sales-db-import; hover #sales-db]_

**5.** You only do this once. The folder stays connected, and this tab opens by default from now on. It also holds the housekeeping: Reload picks up new weekly files, Disconnect forgets the folder, and Coverage shows which municipalities are in the export and how current each one is.
<br>_[open the MAO Sales Database tab; click #sales-db-coverage; press Escape]_

**6.** From here the Search group takes over. Tick the municipalities you want, or switch Where to Whole province to search every municipality by assessment class. Set a date range, and a sale type or price range if you want them, then press Search at the bottom of the group. Save search keeps the form under a name, and Clear search empties it to start a new one, leaving any loaded sales in place. The subject property, Refine results, grid and Charts then work just as they do for pasted sales.
<br>_[hover #sales-db-munis; hover [data-pill=searchmode]; hover .date-preset-btn[data-months="36"]; hover #sales-db-type; hover #sales-db-load; hover #sales-prov-save; hover #sales-search-clear]_

## mb-09-sales-grid-comps (Manitoba, recorded)

_Before recording: upload a file; wait for it; pick "vacant" in #vacant-improved; open Refine results; type "67600.048" in #subject-roll; click #subject-apply; page script_

**0.** These are the R M of Hanover's sales, copied from M A O into Excel, saved as a C S V and uploaded, with a vacant lot on Birchwood Lane in Mitchell as the subject. With sales loaded, the grid is where the comparables get chosen. This video covers the star column, comp tags, exclusion reasons, and the row colours.
<br>_[hover #results]_

**1.** Click the star on a sale to make it the next comparable. Stars are numbered in the order you click, and the numbers appear on the map.
<br>_[click #results tbody tr:nth-child(1) td.fav-col button.fav-star; click #results tbody tr:nth-child(3) td.fav-col button.fav-star]_

**2.** Right-click a star for the tag menu. A sale can be a numbered comparable, or go into Land Set 1 or Land Set 2 for a two-tier land analysis.
<br>_[page script; press Escape]_

**3.** Untick a row to exclude the sale. A popover asks why. Pick a reason or type one, and it is kept with the sale and printed in the work file.
<br>_[click #results tbody tr:nth-child(2) input[type=checkbox]; type "Non-arm's length"; press Enter]_

**4.** Row colours flag what needs a second look. Orange is an outlier more than two standard deviations from the rest. Green marks parcels that sold together as one multi-parcel sale.
<br>_[hover .sales-row-legend]_

**5.** The draw tools narrow the sales by area. Pick the circle, click the subject, then click again to set the radius, and only the sales inside it stay. Click the shape to switch it to exclude.
<br>_[page script; click #shape-tool-circle; clear text selection; click #shape-tool-clear]_

**6.** If an older job has stars that were added before numbering existed, a Number starred button appears and fills in the comp numbers, so the job comes forward cleanly.
<br>_[hover #results th[data-col=favorite]]_

**7.** Export C S V writes the filtered sales with their comp tags and exclusion reasons. Charts opens the analysis page in a new window, which is the next video.
<br>_[hover #charts-open]_

## mb-10-charts-layout (Manitoba, recorded)

_Before recording: upload a file; wait for it; pick "vacant" in #vacant-improved; open Refine results; type "67600.048" in #subject-roll; click #subject-apply; click #charts-open (opens new window)_

**0.** Sales Charts opens from the Charts button on the Sales Analysis tab. Here it shows the R M of Hanover's sales, uploaded from a C S V, with a vacant lot on Birchwood Lane in Mitchell as the subject. It is live: every filter change in the main window updates these charts. The status line reports how many sales arrived and how many are ticked.
<br>_[hover #charts-status]_

**1.** Company signs every chart with your firm name in the caption. Size unit switches between acres, square feet and front feet, and the unit is remembered. If a tab looks empty, the first thing to check is the unit.
<br>_[hover #company; click #unit-sf; click #unit-acres]_

**2.** The Sales switch keeps all sales, bare land only, or improved only. A price per acre taken across both measures the buildings as well as the land, so pick one when the sales are mixed.
<br>_[hover #ctl-vacancy; click #vac-land; click #vac-all]_

**3.** Rates can be nominal or time-adjusted to the effective date. Trend basis is the trend fitted from the sales themselves, as a percent per year by default. Dollars per day, or a rate per year you type, are the alternatives.
<br>_[click #rates-nominal; click #rates-adjusted; hover #adj-basis]_

**4.** Distance from chooses the subject parcel or Portage and Main as the reference for the distance plots. Trim to percentiles drops the extremes from the fits without excluding the sales.
<br>_[hover #dist-ref; click #trim-on; click #trim-on]_

**5.** Freeze stops live updates while you read or capture. Table view shows the numbers behind the charts. Show excluded brings unticked sales back as hollow points.
<br>_[click #show-table; click #show-table; click #show-excluded; click #show-excluded]_

**6.** The filter waterfall explains the count. Sales loaded, then after the Sales Analysis filters, then unticked in the grid, then the agricultural consistency filters, so you can always say why a sale is not on the chart.
<br>_[hover #waterfall-panel]_

**7.** Five pages: A D F Overview, C M S Charts, Agricultural, Total and Per Lot Price, and Water. Each has a row of maps and a row of charts. Every card has a P N G button that renders it at report size.
<br>_[click #tab-adf; click #tab-ag; click #tab-total; click #tab-water; click #tab-rates]_

## mb-11-charts-pages (Manitoba, recorded)

_Before recording: upload a file; wait for it; pick "vacant" in #vacant-improved; open Refine results; type "67600.048" in #subject-roll; click #subject-apply; click #charts-open (opens new window)_

**0.** This video walks the five chart pages. C M S Charts first, since it is the page that opens. The maps row starts on the Comparables map, then Price and Lot Size, Year and Zoning, and Water Influence. Each dot is one sale, sized or coloured by the variable.
<br>_[page script; click #tab-rates; scroll to maps; click .page-maps .row-tabs button:nth-child(2); click .page-maps .row-tabs button:nth-child(3); click .page-maps .row-tabs button:nth-child(4); click .page-maps .row-tabs button:nth-child(2)]_

**1.** The charts row plots the rate over time and against size, then by zoning and by distance from the subject. The fitted trend is printed on the chart as a percent per year, with its range.
<br>_[scroll to charts; click .page-charts .row-tabs button:nth-child(2); click .page-charts .row-tabs button:nth-child(1)]_

**2.** A D F Overview takes the wider view. It works on the near market: every loaded sale, less unticked municipalities, nominal sales and far-flung sales. Its maps are Price and Year, Isovalue and Location effect, and its charts add Sales by year, Distributions and Sale to Assessment.
<br>_[click #tab-adf; scroll to maps; click .page-maps .row-tabs button:nth-child(2); click .page-maps .row-tabs button:nth-child(3); scroll to charts; click .page-charts .row-tabs button:nth-child(3); click .page-charts .row-tabs button:nth-child(4)]_

**3.** Agricultural adds the farm variables: M A S C rating, cultivated share, soil, Canada Land Inventory class, and land cover mix, each against the price per acre, plus sale to assessment ratios.
<br>_[click #tab-ag; scroll to charts; click .page-charts .row-tabs button:nth-child(2); click .page-charts .row-tabs button:nth-child(4)]_

**4.** The Ag consistency filters keep only sales that are like the subject: a cultivated band, and M A S C, C L I and cover chips. They apply to this page only and show up as a step in the waterfall.
<br>_[page script; hover section.ag-cons]_

**5.** Total and Per Lot Price is for lot sales and small holdings, where the whole price matters more than the rate. Total price, per lot, and per lot by distance and assessed value.
<br>_[click #tab-total; scroll to charts; click .page-charts .row-tabs button:nth-child(2); click .page-charts .row-tabs button:nth-child(3)]_

**6.** Water looks at the waterfront premium. Influence and class, flood and water body, size and distance, a summary with the premium, and paired sales where a waterfront and a non-waterfront parcel can be matched.
<br>_[click #tab-water; scroll to charts; click .page-charts .row-tabs button:nth-child(4); click .page-charts .row-tabs button:nth-child(5)]_

**7.** Municipal boundaries can be drawn on the maps, and every map and chart has its own P N G button at 1950 by 1050. The next video covers excluding sales from the charts and tagging comparables.
<br>_[click #tab-rates; scroll to maps; click .page-maps .row-tabs button:nth-child(2); click #map-munis; click #map-munis]_

## mb-12-charts-comps-workfile (Manitoba, recorded)

_Before recording: upload a file; wait for it; pick "vacant" in #vacant-improved; open Refine results; type "67600.048" in #subject-roll; click #subject-apply; click #charts-open (opens new window)_

**0.** Charts are interactive. Click a dot and that sale is unticked in the grid. It moves to Excluded records with the reason box focused, so you record why as you go.
<br>_[page script; scroll to charts; click a chart dot; click #excl-panel input.excl-reason; type "Outlier"; press Enter]_

**1.** Excluded records lists every unticked sale with its reason. The suggestions cover the usual cases: nominal transfer, non-arm's length, assembly, outlier, not comparable, includes improvements, forced sale. Include again puts a sale back.
<br>_[open Excluded records; hover #excl-panel summary]_

**2.** Shift-click a dot to tag it as the next comparable. The comp number appears on the chart and on the map, and in the grid in the main window.
<br>_[scroll to charts; shift-click a chart dot; clear text selection; shift-click a chart dot; clear text selection]_

**3.** Comparable sales is the running list. Reorder with the arrows, remove with the cross, copy the roll numbers for the report, or clear all tags. Land Set 1 and 2 are listed separately.
<br>_[open Comparable sales; hover #comps-panel summary]_

**4.** The Comparables map pins the subject and each tagged comp, and the table beside it takes a title and comments and copies to Excel. On the other maps, clicking a dot opens a popup with Exclude this sale, Add as Comp, and Add to Land Set 1 or 2, so the same decisions can be made spatially.
<br>_[scroll to maps; click .page-maps .row-tabs button:nth-child(1); hover .comp-table-card; click .page-maps .row-tabs button:nth-child(2); click a sale dot on the map]_

**5.** Work file packages the whole analysis. Choose which charts and tables to include, embed the images in the summary, and download a zip named for the subject roll and date.
<br>_[close the map popup; click #workfile-open; wait for it; click #workfile-embed]_

**6.** Inside are summary dot H T M L, comps dot C S V, the C M S table, the Comparables maps and comp table, excluded dot C S V with reasons, the land set files, every chart as P N G, and every table as C S V. Keep this window in front while it renders or map images can come out blank.
<br>_[hover #workfile-list; scroll the table sideways; press Escape]_

**7.** Back in the main window, Save job stores the sales, filters, comps and exclusions together. Open it later and the charts page picks up exactly where you left off.
<br>_[cursor rests]_

## wpg-01-search-basics (Winnipeg, recorded)

_Before recording: load page_

**0.** This is Winnipeg Parcel Search, the city companion to the Manitoba tool. It uses the City's open data for parcels, assessment, zoning and neighbourhoods. In this video we find a property, read its popup, and export the result.
<br>_[cursor rests]_

**1.** Type a civic number and the street name. The street box suggests matches as you type, so you can pick one from the list or just press Enter to search.
<br>_[type "1347" in #address-from; type "1347" in #address-to; click #address-street; type "BORDER"; press Escape; press Enter; wait for it]_

**2.** With both From and To filled, the search is exact. One number alone is a contains match and would return every address containing it.
<br>_[hover #address-to]_

**3.** Click the parcel on the map for a popup. It has Copy Roll and G P S Coordinates links, and goes straight to the assessment page. A parcel with a single civic address also gets construction, occupancy and demolition permit links. Tick Hover, beside the Search button, for a popup that follows the mouse and holds still so its links can be clicked.
<br>_[click .maplibregl-canvas; press Escape; hover #hover-toggle]_

**4.** Roll numbers go in the chip box. Enter or a comma adds a chip, and the search accepts rolls with or without dashes and leading zeros. Here is the same parcel by roll.
<br>_[click #clear; click .chip-input[data-target="roll"] .chip-input-text; type "07560170500"; press Enter; click #search; wait for it]_

**5.** The address box on the map itself is another way in. Type an address, pick it from the list, and the search fields fill and run.
<br>_[click #clear; click #map-address-input; type "400 Hargrave"; press ArrowDown; press Enter]_

**6.** Column presets switch the table between quick lookup, residential, zoning detail, sales analysis, commercial, land and M L S sales, and full detail. The gear builds a custom set. Click a header to sort.
<br>_[pick "Zoning detail" in #columns-preset; click #columns-gear; press Escape]_

**7.** Search a whole street for every parcel on it. Border Street gives a couple of dozen. Untick rows to drop them from the map, the charts and the export without searching again.
<br>_[click #clear; click #address-street; type "BORDER"; press Escape; click #search; wait for it; click #results tbody tr:nth-child(2) input[type=checkbox]]_

**8.** Export C S V writes the table as shown. If rows are unticked, it asks first. The Tools menu on the top bar links to Winnipeg permits, postal code lookup and the route optimizer. The title at the top left is a home button that clears everything.
<br>_[hover #export; hover #topbar-home]_

## wpg-02-more-searches (Winnipeg, recorded)

_Before recording: load page_

**0.** Additional Searches opens the condo, zoning, legal description, dwelling unit and property use fields. A badge on the collapsed header lists any criteria set inside.
<br>_[click details.additional-searches summary]_

**1.** A condominium corporation number returns every unit in the building. Corp 43498.
<br>_[type "43498" in #condo-plan; press Enter; wait for it]_

**2.** Lot, block and plan find subdivisions. Plan 2930 alone returns a couple of hundred parcels, which is a good way to map a whole neighbourhood of one era.
<br>_[click #clear; click details.additional-searches summary; type "2930" in #plan; press Enter; wait for it]_

**3.** The draw tools on the top bar narrow a result set by area. Pick the rectangle, click one corner, then the opposite corner. Only the parcels inside stay in the table, the map and the export.
<br>_[click #shape-tool-rectangle; click on map; click on map]_

**4.** Click the shape to flip it from include to exclude. The clear tool removes shapes, and a new search clears them too.
<br>_[click on map; click #shape-tool-clear]_

**5.** Property use and dwelling units filter by the City's use code and unit count. Zero D U finds vacant land, and Min D U finds multi-family.
<br>_[hover #pucs-filter; pick "min" in #du-mode; type "4" in #du-min; clear #du-min; pick "" in #du-mode]_

**6.** Import list takes a pasted list of addresses or rolls. Look up matches each line, shows you what it matched, and Map parcels runs the search.
<br>_[click #clear; click details.additional-searches summary; click #parcel-list-trigger; wait for it; type "1347 Border St
400 Hargrave St
165 Provencher Blvd
07560170500" in #parcel-list-text; click #parcel-list-next]_

**7.** Review the matches, untick any that are wrong, and map the rest. Because they came from a list, Entry order numbering is available, so the map numbers follow your list.
<br>_[click #parcel-list-confirm; wait for it; click [data-pill=numbering] [data-mode=entry]]_

**8.** For a single result, such as one roll number, tick Pins to mark the parcel with a pin as well as its shape, which reads better on a zoomed-out map. Keep, beside Search, puts the ticked parcels in the Kept parcels list, so the next search can be mapped with them. Click a kept parcel to move the map back to it. With two or more kept, the target button tags one as the subject and shows how far the others are from it.
<br>_[click #clear; click .chip-input[data-target="roll"] .chip-input-text; type "07560170500"; press Enter; click #search; wait for it; click #pin-toggle; click #roll-keep-btn; wait for it; click #kept-tray-list li .kept-tray-addr]_

**9.** River lots, Outer Two Mile and section township range parcels have their own conventions. The hint at the foot of the page explains the block and plan codes to use.
<br>_[scroll to hint; click details.hint-page summary]_

## wpg-03-map-layers (Winnipeg, recorded)

_Before recording: click #search; wait for it; click #zoning-toggle; wait for it; click #zoning-toggle; wait for it; click #zoning-toggle; wait for it; click #zoning-toggle; wait for it_

**0.** Winnipeg Parcel Search has two parcel fabrics. Assessment parcels come from the City's assessment roll. Survey parcels are the legal lots. Each has a results layer and an all-parcels layer.
<br>_[click #all-parcels-toggle; click #all-survey-toggle; click #all-survey-toggle]_

**1.** Zoning cycles through four states. Shaded colours every parcel by zone with a legend. Selection shades only the parcels in your results. Labels prints the zone codes. A fourth click turns it off.
<br>_[click #zoning-toggle; wait for it; click #zoning-toggle; wait for it; click #zoning-toggle; wait for it; click #zoning-toggle]_

**2.** Neighbourhoods also cycles: first the 23 neighbourhood clusters, then the 235 individual neighbourhoods. Click any polygon to see its name and cluster.
<br>_[click #neighbourhoods-toggle; click #neighbourhoods-toggle; click #neighbourhoods-toggle; close the map popup]_

**3.** The basemap menu has the City's aerial photography for 2016, 2018, 2021, 2024 and 2026, plus satellite. Flip between years to see when a building appeared.
<br>_[hover .basemap-menu-trigger; click .basemap-menu-item[data-key=ortho-2026]; hover .basemap-menu-trigger; click .basemap-menu-item[data-key=ortho-2016]; hover .basemap-menu-trigger; click .basemap-menu-item[data-key=streets]; close the map popup]_

**4.** Dimensions shows survey lengths once you are zoomed in past level 17. They are from the survey parcel, so they may not match the assessment parcel exactly.
<br>_[click #dimensions-toggle; click #dimensions-toggle; close the map popup]_

**5.** Planning holds the secondary plans, the infill area, malls and corridors, the airport vicinity and CentrePort. Public Notices and Rezonings marks each adopted rezoning by-law back to 1997 and each recent public notice; click a point for its D M I S link. New Plans shows the survey plans registered since March 2025, and Redevelopment Permits the new-construction and demolition permits.
<br>_[click #planning-group > summary; click #secondary-plans-toggle; click #secondary-plans-toggle; click #public-notices-toggle; click #public-notices-toggle; click #new-plans-toggle; click #new-plans-toggle; click #planning-group > summary]_

**6.** Reference adds traffic counts, transit, current street names, dwelling units, unit labels, the multi-family inventory, environmentally tracked sites and water influence. M L S Areas is up with the parcel layers.
<br>_[click #reference-group > summary; click #traffic-toggle; click #traffic-toggle; click #mf-toggle; click #mf-toggle; click #reference-group > summary; hover #mls-toggle]_

**7.** Historical overlays an earlier snapshot of the whole city, from November 2023 to this month. Pick a date and press Historical. Earlier assessment parcels appear in dashed amber, tinted by how much their size changed, and survey lots in violet.
<br>_[click #historical-group > summary; pick latest as-of date; click #historical-toggle; click #historical-toggle; click #historical-group > summary]_

**8.** Measure, at the top right of the map, gives distance or area by clicking points and double-clicking to finish.
<br>_[click .measure-control button; click .measure-modes button[data-mode=distance]; click on map; double-click on map; click .measure-done]_

**9.** Data Status, in the Data menu at the top right, reports when the parcel tiles, the historical archive and each live City service were last updated. A banner appears at the top of the page if the tiles fall more than sixty days behind.
<br>_[click #data-sources-details summary; click #data-status-open; wait for it; click #data-status-close]_

## wpg-04-report-outputs (Winnipeg, recorded)

_Before recording: click #search; wait for it; click #zoning-toggle; wait for it; click #zoning-toggle; wait for it; click #zoning-toggle; wait for it; click #zoning-toggle; wait for it_

**0.** With a subject found, the buttons at the bottom of the panel make the report images: Capture Map, the Winnipeg overall map, the Addenda Pack, Parcel Pack and Aerial Pack, and Export C S V.
<br>_[hover #static-map-btn]_

**1.** Capture Map renders the view at 1950 by 1050 pixels, six and a half by three and a half inches at 300 d p i. With zoning shaded, Include legend becomes available. Scale bar and north arrow are optional.
<br>_[click #zoning-toggle; wait for it; click #static-map-btn; wait for it; click #map-capture-legend; click #map-capture-furniture]_

**2.** Copy image puts it on the clipboard for Word. Download P N G or the smaller J P G saves a file. Alt C copies the current view with no dialog.
<br>_[hover #map-capture-copy; press Escape; click #zoning-toggle; wait for it; click #zoning-toggle; wait for it; click #zoning-toggle; wait for it; press Alt+c]_

**3.** Wpg Overall Map draws the city location map with a subject callout. Edit the callout text and position. Downtown subjects get a twin-arrow inset automatically.
<br>_[click #location-map-btn; wait for it; hover #location-map-output; press Escape]_

**4.** Addenda Pack builds the full set in one click: the Winnipeg location map, a neighbourhood map across the subject's neighbourhood cluster, a wide and a close-up aerial from the newest City photography, a site map of the streets and assessment parcels with the subject's dimensions, a zoning map with its legend, and a results map when there are several parcels.
<br>_[click #addenda-pack-btn]_

**5.** The button shows each stage as it renders, then a review window shows every map. Download them singly or all as one zip, saved as J P G under one megabyte or as P N G. The map view is restored at the end.
<br>_[wait for it; hover #pack-review-grid; click #pack-review-modal [data-close]]_

**6.** For a search with two or more parcels, Parcel Pack makes close-up maps of each one: a site map, a site map with dimensions, and an aerial. Aerial Pack is a plain satellite photo of every result parcel, zipped and named by roll.
<br>_[hover #parcel-pack-btn; hover #aerial-pack-btn]_

**7.** Export C S V writes the table as shown, and warns first if any rows are unticked. That completes the Property Search tools for Winnipeg.
<br>_[hover #export]_

## wpg-05-sales-charts (Winnipeg, recorded)

_Before recording: load page_

**0.** The Winnipeg Sales Analysis tab reads the firm's SABRE export. Choose export folder once and point it at AppMarketData Sales Data Winnipeg. Any C S V with the four sales columns is imported, however it is named.
<br>_[open MAO Sales Database; click #sales-db-import]_

**1.** Set a subject roll and a radius in kilometres. The radius draws a dashed circle on the map and limits the search to it. Five kilometres here.
<br>_[click .chip-input[data-target="subject-roll"] .chip-input-text; type "07560170500"; press Enter; type "5" in #sales-radius-km]_

**2.** Pick a date preset, here 36 months, choose all sales, vacant land, or improved, and Search. Nominal sales are excluded unless you flip the pill.
<br>_[click .date-preset-btn[data-months="36"]; pick "all" in #vacant-improved; click #sales-db-load]_

**3.** After loading, the neighbourhood, category, property use, class and zoning pickers filter the sales. Click a cluster on the map to turn it off. Year built and building size narrow improved sales.
<br>_[click #category-filter-btn; press Escape; type "1990" in #sales-year-low]_

**4.** Additional filters add sale price, lot size, street name, the far-flung threshold and the N1 match filter. Save search and Load search keep a set of criteria as a file.
<br>_[click details.sales-filters summary; click details.sales-filters summary]_

**5.** Charts opens the Winnipeg charts page. Land shows price per lot square foot over time, per acre against lot size, and per lot against lot size. Buildings shows price per building square foot over time, by year built and by size.
<br>_[click #charts-open (opens new window)]_

**6.** Land sales only, Exclude already-built, and Exclude far-flung refine the land set. Freeze holds the charts while you capture them. Each point is one sale, and the charts follow the main window's filters live.
<br>_[click #mode-bldg; click #mode-land; click #drop-built]_
