// Tailwind v4 entry — picked up by the @tailwindcss/vite plugin. The
// import has no runtime export; it exists so Vite processes the file
// and emits the generated stylesheet alongside the legacy style.css.
import './lib/tailwind.css';

// Phase 3 sidebar tabs.
import { initSidebarTabs, setActiveTab, getActiveTab, onTabChange } from './lib/tabs.js';
import { keptParcels, keptKey } from './lib/keptParcels.js';
import { initDataStatusDialog } from './dataStatusDialog.js';
// Phone mode: map-first shell + bottom sheet below 768px.
import { initPhoneMode, ensureSheetVisible, isPhone, revealResultCard, setSheetState } from './lib/phoneMode.js';
import { municipalityAt, municipalityFeatures } from './lib/muniAt.js';

// Phase 4 form controls.
import { initChipInput } from './lib/chipInput.js';
import { initInfoIcons } from './lib/infoIcon.js';
import { reportUrl } from './lib/reportData.js';
import { expandHistory, historySvg, historySummary, valueInYear, rollYear } from './lib/assessmentHistory.js';
import { initParcelListImport } from './lib/parcelListImport.js';
import { initSalesPasteImport } from './lib/salesPasteImport.js';
import { initSalesDbPanel } from './lib/salesDbPanel.js';
import { initSalesHistory, openSalesHistory } from './salesHistoryDialog.js';
import { saleCategoryOf, colorForCategory, categoryLegendRows } from './lib/saleCategoryColors.js';
import { createStreetSuggest, exactStreetPick } from './lib/streetSuggest.js';
import { addressOnStreet } from './lib/streetIndex.js';
import { initSalesProvincePanel } from './lib/salesProvincePanel.js';
import { initSalesSearchForm } from './lib/salesSearchForm.js';
import { listShardKeys } from './lib/salesStore.js';
import { showMuniLayer, hideMuniLayer, paintMuniSelection, wireMuniInteractions, fitToSelection }
  from './lib/muniLayer.js';
import { buildN1Cell } from './lib/n1Cell.js';
// Route planner — TSP solver + Mapbox client.
import { solveRoute, haversineMatrix, mostOutlyingIndex } from './lib/routeSolver.js';
import {
  hasToken as hasMapboxToken,
  fetchDrivingMatrixTiled,
  fetchDrivingMatrixClustered,
  fetchDrivingRoute,
  staticBasemapUrl,
  MATRIX_TILED_MAX_COORDS,
} from './mapbox.js';
import { planMapView, buildChecklistHtml } from './lib/routeChecklist.js';

// Phase 5 column visibility.
import {
  initColumns,
  applyVisibility as applyColumnVisibility,
  setColumnVisible,
  applyParcelImportDefaults,
  onPresetApply,
  applyPreset,
  listAllColumns,
  isColumnVisible,
  setSalesView,
} from './lib/columns.js';
import {
  addRecentJob, listRecentJobs, getRecentJob, clearRecentJobs, recentJobsAvailable,
} from './lib/recentJobs.js';

// Phase 6 URL state — serialises a small set of form values into the
// query string so a session URL is shareable.
import { encodeState, decodeState } from './lib/urlState.js';
import { nextOverlayToggleState, setOverlayPressed } from './lib/overlayToggle.js';
import { stalenessBannerState } from './lib/staleness.js';
import { resolveDropdownSources, firstNonEmptyList, MUNI_PLACEHOLDER } from './lib/dropdownSources.js';
import { muniNumberIndex, muniOptionLabel } from './lib/muniLabel.js';
import { muniTypeLabel } from './lib/placeSearch.js';
import {
  readMapLegends, layoutMapLegends, paintMapLegends,
} from './lib/mapLegend.js';
import {
  computeSaleGroups, groupPosition, frontageRateState,
  isFarFlungSale, farFlungReason, DEFAULT_FAR_FLUNG_KM,
  isNominalSale,
} from './lib/saleGroups.js';
import { salesFilterChips, salesFilterChipText } from './lib/salesFilterChips.js';
import {
  dedupeSalesByRoll, expandFeaturesBySale, unmatchedSales,
  uniqueParcelFeatures, dedupeParcelFeaturesForMap,
} from './lib/salesDedupe.js';
import { parseSalesCsvWithReport } from './lib/salesCsvParse.js';
import { saleRecordsFromRows, saleTagInput } from './lib/salesCharts.js';
import {
  COMP_TAGS_KEY, EXCL_REASONS_KEY, EXCLUSION_REASONS, normalizeTags, normalizeReasons,
  saleTagKey, toggleTag, removeTag, tagNumber, tagDescriptions,
} from './lib/compTags.js';
import { buildSalesWaterfall, filteredSalesNote } from './lib/salesWaterfall.js';
import { initMultiSelect } from './lib/multiSelect.js';
import {
  primaryPropertyTree,
  matchingSaleGroupIds,
  rowPassesPrimaryProperty,
} from './lib/primaryProperty.js';
import {
  zoneCategoryLabel,
  zoneCategoriesInRows,
  rowMatchesZoneCategories,
  normalizeZoneCategory,
} from './lib/zoneCategory.js';
import { assignParcelSeq, clearParcelSeq } from './lib/parcelNumbering.js';
import { parcelLat, parcelLon, featureToWkt, parcelCentrePoint } from './lib/geometryText.js';
import {
  realStr,
  legalDisplay,
  parseTitleNumbers,
  dominantCliLabel,
  dominantSoilTypeLabel,
  dominantSlopeCode,
  slopeSortRank,
  parcelSlopeRange,
  slopeRangeText,
} from './lib/cellFormat.js';
import { filterMascRiverlotsForMuni, matchMuniNameCandidates, northernMuniCandidates } from './lib/muniIdentity.js';
import { safeExternalUrl } from './lib/safeUrl.js';
import {
  applyCivicNumberFilter,
  addressSearchVariants,
  addressMatchesVariants,
  applyStreetTypeDirFilter,
  STREET_TYPES,
  STREET_DIRECTIONS,
} from './lib/civicRange.js';

// Entry point. Wires the search inputs, the map, and the results table.
//
// Single search flow (Manitoba's Roll_Entry IS the parcel layer; there's no
// separate survey/legal-lots dataset like Winnipeg has):
//
//   1. searchParcels() — attribute query against Roll_Entry. Address /
//      Roll #  use UPPER() LIKE; the muni and category dropdowns use exact
//      equality. Categorical filters first resolve to a list of OBJECTIDs
//      via spatial query against the matching overlay so all filters
//      compose with AND semantics inside one paginated parcel response.
//   2. fetchZoningOverlap + fetchDevPlanOverlap — per-parcel envelope
//      query against each overlay layer, run in parallel.
//   3. joinTopNByArea — clip each overlay polygon to each parcel polygon,
//      compute area-weighted top-2 with coverage ratios. Mirrors the
//      mao-assembly Step 1 pipeline's get_multiple_by_area().
//   4. Render the table with both top-2 zone and top-2 dev-plan columns,
//      coverage % per match, and direct links into Manitoba Assessment
//      Online for each parcel.

import {
  searchParcels,
  fetchZoningOverlap,
  fetchDevPlanOverlap,
  joinTopNByAreaAsync,
  touchOverlapJoin,
  fetchMunicipalityList,
  fetchRollEntryCount,
  isRollEntryLiveLocked,
  setRollEntrySnapshot,
  getRollEntrySnapshot,
  MB_PARCEL_DATA_CDN,
  fetchZoneCategoryList,
  fetchContaminatedSites,
  fetchTrafficFlow,
  fetchTrafficStations,
  fetchTrafficHistory,
  joinTrafficHistory,
  joinFlowHistory,
  currentAadt,
  currentAadtYear,
  fetchManitobaHighways,
  fetchAllParcelsInMunicipality,
  fetchMunicipalBoundaries,
  fetchMascRatingsForMuni,
  fetchMascRiskAreas,
  fetchFloodOverlay,
  fetchFloodForMuni,
  fetchLandfactsForMuni,
  fetchMfNewbuildForMuni,
  fetchCondoDevForMuni,
  fetchMfInventoryForMuni,
  fetchSurveyGridForMuni,
  fetchRiverLots,
  fetchParcelMascForMuni,
  fetchLandCoverForMuni,
  fetchWaterForMuni,
  fetchHistoricalIndex,
  fetchHistoricalManifest,
  fetchHistoricalShard,
  fetchChangeIndex,
  fetchChangeShard,
  fetchMascRiverlots,
  fetchSoilSurveyForParcels,
  fetchSoilfactsForMuni,
  fetchSoilPalette,
  parseRollList,
  missingRollsFromResults,
  canonicalRoll,
  acresFromFrontageField,
  fetchRollLayerPublishedDate,
  fetchZoningLayerUpdatedDate,
  fetchSectionSurveyPoints,
  fetchAssessmentHistoryForMuni,
} from './arcgis.js';
import {
  quartersToFc,
  sectionLinesFromRows,
  quarterLinesFromRows,
  surveyFcToRows,
  masccolor,
  mascRatingLabel,
  mascDisplayRating,
  mascTextColor,
} from './masc.js';
import {
  initMap,
  showResults,
  setRouteStart,
  setRouteData,
  setRouteVisible,
  pickStartFromMap,
  setZoningData,
  setZoningPaint,
  setParcelZoneColoring,
  setDevPlanData,
  setZoningVisible,
  setDevPlanVisible,
  setChangesHighlightVisible,
  setOverlayChangesOnly,
  setContamData,
  setContamVisible,
  setTrafficFlowData,
  setTrafficFlowVisible,
  setTrafficData,
  setTrafficVisible,
  setMbHighwaysData,
  setMbHighwaysVisible,
  setMbHighwayAadtProvider,
  setMbHighwayAadtPeek,
  setMuniParcelsData,
  parcelTilesUrl,
  probeParcelTiles,
  probeSoilTiles,
  soilTilesUrl,
  setMuniParcelResolver,
  setMuniParcelsScope,
  setMuniParcelsVisible,
  setMuniBoundariesData,
  setMuniBoundarySelected,
  wireMuniBoundaryPicker,
  contentLayerOwnsPoint,
  wireCopyAnchor,
  setMascData,
  setMascRiverlotsData,
  setMascVisible,
  setCliAgrVisible,
  setCliPaintMode,
  decodeSoilDescriptor,
  setMascRiskAreasData,
  setMascRiskAreasVisible,
  setFloodData,
  setFloodVisible,
  setTileDrainageData,
  setTileDrainageVisible,
  setTileNetworkData,
  setTileNetworkVisible,
  setIrrigationData,
  setIrrigationVisible,
  setSurveyGridData,
  setSurveyGridVisible,
  setSectionGridTilesActive,
  setLandCoverVisible,
  setLandfactsVisible,
  setMfNewbuildVisible,
  setCondoDevVisible,
  setCondoDuLabelData,
  setActiveOverlays,
  setMfInventoryVisible,
  setWaterInfluenceVisible,
  setHistoricalData,
  setPriorOutlinesData,
  setPriorOutlinesVisible,
  setSalePriorOutlinesData,
  setPriorOutlineIndex,
  setHistoricalVisible,
  setHistoricalLayerVisible,
  getHistoricalLegend,
  setLandCoverRasterVisible,
  setLandCoverRasterOpacity,
  flyToFeature,
  showPlacePin,
  clearPlacePin,
  buildZoneCodePaint,
  parcelHtml,
  setSubjectData,
  setKeptData,
  setSubjectRadius,
  setParcelNumberData,
  setParcelNumbersVisible,
  setParcelDimensionData,
  setParcelDimensionsVisible,
  setResultPin,
  setMapHoverEnabled,
  setSubjectPerimeter,
  SUBJECT_RED,
  setCommunityMask,
  LANDCOVER_TILES_URL,
} from './map.js';
import {
  fetchTileDrainageAreas,
  fetchIrrigationLicences,
  fetchTileNetwork,
} from './wallas.js';
import { generateParcelSnapshotsZip } from './snapshotExport.js';
// Area-selection shape filter (draw radius/rectangle/polygon on the map).
import { getShapes as getMapShapes, clearShapes as clearMapShapes, onShapesChanged } from './drawShapes.js';
import { passesShapeFilter } from './lib/shapeFilter.js';
import { countSnapshotFrames, groupParcelsForSnapshots } from './lib/snapshotGroups.js';
import { suggestMerges, applyMerges, packBaseName, uniqueName, boxGapMeters } from './lib/parcelPackGroups.js';
import { waitForMapIdle, MapRenderTimeoutError } from './lib/snapshotCapture.js';
import { OUTPUT_MIME, OUTPUT_EXT } from './lib/imageOutput.js';
import { showLocationMapPanel } from './lib/locationMapPanel.js';
import { BASE_MAPS, clusterOnMap, locateOnMap, renderLocationMap } from './lib/locationMap.js';
import { CITY_MAP_IDS, bordersWinnipeg, cityMapForMuni, registerCityMaps } from './lib/cityMaps.js';
import { fetchMlsAreas, setMlsAreasData, setMlsAreasVisible } from './lib/mlsAreas.js';
import { setUnitLabelsVisible } from './lib/unitLabels.js';
import { loadAreaMaps, pickAreaMap, prepareAreaMap } from './lib/areaMaps.js';
import { clusterPinPoints } from './lib/pinClusters.js';
import { haversineMeters, drawScaleBar, drawNorthArrow, framedBounds, frameWidthM, localDateStamp } from './lib/mapFurniture.js';
import { buildStoreZip } from './lib/zipStore.js';
import { packFilesAs, pngBytesToJpeg, jpgName } from './lib/packImageFormat.js';
import { assessmentPerDu } from './lib/assessmentRates.js';
import {
  dominantBucket, cultFraction, LAND_COVER_BUCKETS, LAND_COVER_MIN_ACRES,
  headlineCover, LAND_COVER_SOURCES,
} from './lib/landcover.js';
import {
  waterColor, waterCellText, waterTooltip, waterSortRank,
  waterCsvCells, isWaterfront, isNearWater, WATER_CLASSES, waterDistance,
} from './lib/water.js';
import { rowPassesChangesFilter, changesFilterInert, zoningBylawText } from './lib/amendment.js';
import { fitText } from './lib/textFit.js';
import {
  specialPlanningArea, bylawCellText, fetchSpecialPlanningAreas, fetchWinnipegCentrePort, setSpaData, setSpaVisible, spaInBounds,
} from './lib/specialPlanningAreas.js';
import {
  fetchNewPlans, setNewPlansData, setNewPlansVisible, withAgeBins, filterByLots,
  filterByCutoff, filterByKind, daysBefore, newPlanLegendRows, cleanLotBound,
} from './lib/newPlans.js';
import { setDwellingUnitsVisible, parcelTilesHaveLayer, DU_SOURCE_LAYER } from './lib/dwellingUnits.js';
import {
  addendaZoningLabelText, addendaZoningSourceNote, zoningBylawDate, zoningMinWidthM,
  subjectZoneCodesByArea,
} from './lib/addendaZoning.js';
import { PILL_SPECS, modeFromChecked, checkedFromMode } from './lib/pillBinding.js';
import { cliClassRollup } from './lib/cliRollup.js';
import {
  FLOOD_GROUPS, floodCellText, floodTooltip, floodSortRank,
  floodCsvCells, floodColor,
} from './lib/flood.js';
import {
  landfactsCellText, landfactsTooltip, landfactsSortRank,
  landfactsCsvHeaders, landfactsCsvCells, cropRampStep, CROP_RAMP, COVER_GROUPS,
  LANDFACTS_MODES, landfactsFillColor, LANDFACTS_MIN_ACRES,
} from './lib/landfacts.js';
import { keyColumnIndexes, pickColumns } from './lib/salesKeyExport.js';
import {
  mfnbCellText, mfnbTooltip, mfnbSortRank, mfnbCsvHeaders, mfnbCsvCells,
  mfnbFillColor, mfnbLegendSteps, MFNB_MODES, MFNB_MIN_DU, MFNB_FROM_YEAR,
  readMfnb, primaryYear, bestConfidence, MFNB_CONFIDENCE, mfnbDu, mfnbPasses,
} from './lib/mfNewbuild.js';
import {
  readCondoDev, condoType, condoFillColor, condoCellText, condoSortRank,
  condoTooltip, condoCsvHeaders, condoCsvCells, condoLegendSteps,
  CONDO_TYPES, CONDO_MODES, CONDO_MIN_UNITS, CONDO_FROM_YEAR, condoDuLabelPoints,
} from './lib/condoDev.js';
import {
  condoUnitOf, condoUnitLabel, condoSortKey, condoSaleKeys, saleKeyOf, passesCondoFilter,
} from './lib/condoUnit.js';
import { polygonBboxMidpoint } from './lib/polygonCentroid.js';
import {
  strRefsFromRecord, distinctSections, sectionWhere, placeFromSurvey,
  municipalityCentre, findMunicipality, muniNoForListName,
  selectUnmappedRecords, buildUnmappedFeature, unmappedCountNote, unmappedPlacementText,
  placeFromNeighbours, NEIGHBOUR_ROLL_WINDOW, MAX_UNMAPPED, maoLinkTitle,
} from './lib/unmappedRolls.js';
import {
  mfInvFillColor, mfInvPasses, mfInvLegendSteps, clampMinDu, mfInvDu, sameLegendSteps,
} from './lib/mfInventory.js';
import { resolveParcelAcres, formatRollSizeField, parseRollFrontageFeet } from './lib/acres.js';
import { rollDisplay } from './lib/parcelLabelFields.js';
import { featureDimensions, rollFrontageNote, formatSides, formatSidesForGrid, formatFeet } from './lib/parcelDimensions.js';
import { createMuniParcelResolver, recordKey } from './lib/muniParcelRecords.js';
import {
  saleSizeStamp, saleSizeState, saleSizeAcres, areaSourceLabel, showMeasuredArea, showsCurrentRollSize,
  shapeDerivedNote, boundaryTrustLabel, boundaryTrustRank,
} from './lib/saleSize.js';
import { parseSaleDate, saleDateSortKey } from './lib/saleDate.js';
import {
  matchSaleToHistory, historyLabel, historyRank, toIsoDay, saleOutlineFeatures, lineageByRoll,
  outlineStatus, groupOutlineStatus, outlineCsvCells,
  historyMuniNoForName, historicalRollFeatures,
} from './lib/parcelHistory.js';
import { computeSizeChanges } from './lib/sizeChange.js';
import {
  indexHistoricalGeometry, applyHistoricalGeometry, snapshotOnlyFeatures, existedAsOf, applySnapshotRecord,
} from './lib/historicalHighlight.js';
import { withholdChangedGeometry, withheldNote } from './lib/withheldGeometry.js';
import { clearAllCache as clearAllCacheModule } from './cache.js';
import { getManifest, getManifestSync } from './manifest.js';
import { buildProvenance, provenanceCsvLines, provenanceText, APP_COMMIT } from './lib/provenance.js';
import { buildJob, parseJob, jobFileName, isJobControl, JOB_SKIPPED_PILLS } from './lib/jobFile.js';
import {
  hasLegalCriteria,
  legalRecordKey,
  parcelLegalKey,
  searchLegalIndex,
  lookupLegalRecordsByParcelKeys,
  lookupLegalRecordsByRollSet,
  lookupNearestRolls,
  warmLegalIndex,
  getLegalIndexMetadata,
  getParishOptions,
  PARISH_LOT_TYPES,
} from './legalIndex.js';
import {
  warmAssessmentIndex,
  lookupAssessment,
  isVacantLand,
  uniqueClassesAndStatuses,
  getAssessmentIndexMetadata,
  prefetchAssessmentShards,
} from './assessmentIndex.js';
import turfArea from '@turf/area';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import {
  formatCurrency as fmtCurrency,
  formatAcres as fmtAcres,
  formatSqFtFromAcres,
  formatPercent as fmtPercent,
} from './lib/format.js';
import { soilSurveyComponentsFromMatches } from './soilSurvey.js';
import { soilMatchesFromShard, soilRollKey } from './lib/soilfacts.js';
import { showBuildStamp } from './lib/buildStamp.js';
// The commit + build time after the title, to tell which build Vercel serves.
showBuildStamp();

// The highway map's city pages join the location-map base maps (MB only;
// locationMap.js itself is shared with the Winnipeg app).
registerCityMaps();

// Civic-address search is now a 3-input row: a numeric range (From / To)
// plus a Street Name substring. The single legacy `#address` input was
// retired on 2026-05-08 — see commit history if rolling back.
const $addressFrom   = document.getElementById('address-from');
const $addressTo     = document.getElementById('address-to');
const $addressStreet = document.getElementById('address-street');
const $municipality  = document.getElementById('municipality');
const $roll          = document.getElementById('roll');
// Legal-search inputs. Every read-site uses optional chaining ?? ''
// so a missing element's empty value passes through harmlessly and
// hasLegalCriteria() short-circuits.
const $legalText     = document.getElementById('legal-text');
const $lot           = document.getElementById('lot');
const $block         = document.getElementById('block');
const $plan          = document.getElementById('plan');
const $title         = document.getElementById('title');
// MAO-parity structured searches (Advanced group): condo plan/unit,
// parish lot, section-township-range. All feed the legal-index query
// as extra AND criteria — see legalIndex.core.js for the matching.
const $condoPlan     = document.getElementById('condo-plan');
const $condoUnit     = document.getElementById('condo-unit');
const $parish        = document.getElementById('parish');
const $parishLotType = document.getElementById('parish-lot-type');
const $parishLot     = document.getElementById('parish-lot');
const $parishPlan    = document.getElementById('parish-plan');
const $strSection    = document.getElementById('str-section');
const $strTownship   = document.getElementById('str-township');
const $strRange      = document.getElementById('str-range');
const $strDir        = document.getElementById('str-dir');
const $strQuarter    = document.getElementById('str-quarter');
// Street Type + Direction dropdowns under the civic-address row.
// Decided client-side against Property_Address, like the civic-number
// boxes — see applyStreetTypeDirFilter in lib/civicRange.js.
const $addressType   = document.getElementById('address-type');
const $addressDir    = document.getElementById('address-dir');

// Fixed option lists for the MAO-parity dropdowns. Street type /
// direction and parish lot type are vocabularies owned by the matching
// code (civicRange.js / legalIndex.core.js) — filling them from those
// exports keeps the dropdowns and the matchers in lockstep. Filled
// HERE, before applyUrlStateToInputs() runs further down, so a shared
// URL can restore a selection into them.
function fillStaticOptions(sel, entries) {
  if (!sel) return;
  for (const { value, label } of entries) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    sel.appendChild(opt);
  }
}
fillStaticOptions($addressType, STREET_TYPES.map((t) => ({ value: t, label: t })));
fillStaticOptions($addressDir, STREET_DIRECTIONS.map((d) => ({ value: d, label: d })));
fillStaticOptions($parishLotType, PARISH_LOT_TYPES.map((t) => ({ value: t.code, label: t.name })));
const $zoneCategory  = document.getElementById('zone-category');
const $changedStatus = document.getElementById('changed-status');
const $duMode        = document.getElementById('du-mode');
const $duMin         = document.getElementById('du-min');
// Sales-CSV size-range filter. Visible only when body.sales-mode is set
// (i.e. after a sales-CSV upload). Empty Low → 0; empty High → ∞. The
// `_uom` state lives on the pill container; toggleSizeUom() flips both
// buttons' .active class and updates the dataset attribute.
const $sizeLow       = document.getElementById('size-low');
const $sizeHigh      = document.getElementById('size-high');
const $sizeUom = document.getElementById('size-uom');
const SIZE_UOMS = ['acres', 'sf', 'ff'];

/** Which unit the two size boxes are read in. The select's own value is
 *  the single source of truth. */
function getSizeUom() {
  const uom = $sizeUom?.value;
  return SIZE_UOMS.includes(uom) ? uom : 'acres';
}

/**
 * Apply a change of size unit: acres, square feet, or frontage feet.
 *
 * The typed values are deliberately NOT converted — the boxes are read
 * in whichever unit is selected, so switching re-interprets what is
 * already there. Converting instead would turn a round "5" into
 * "217,800" and leave the user editing a number they never entered. The
 * placeholders move so the active unit is visible on an empty box.
 *
 * FF is a different KIND of measure, not another area unit: it reads the
 * roll's stated frontage, which only about 37% of parcels carry.
 *
 * `previous` is passed in because the select's value has already changed
 * by the time the change event fires, so it cannot be read back here.
 */
function setSizeUom(uom, previous) {
  if (!SIZE_UOMS.includes(uom)) return;
  if ($sizeUom) $sizeUom.value = uom;
  const label = uom === 'sf' ? 'SF' : uom === 'ff' ? 'FF' : 'Ac';
  if ($sizeLow)  $sizeLow.placeholder  = `Lo ${label}`;
  if ($sizeHigh) $sizeHigh.placeholder = `Hi ${label}`;
  // Always re-filter when FF is involved (selected or just left), since
  // FF alone changes the row set regardless of the boxes. Otherwise only
  // when a bound is set — switching Ac/SF with both boxes empty should
  // not disturb anything.
  if (uom === 'ff' || previous === 'ff' || $sizeLow?.value !== '' || $sizeHigh?.value !== '') {
    refilterCsvIfActive();
  }
}
// Track the outgoing value so setSizeUom can tell whether FF was just
// left, which changes the row set even with both boxes empty.
let lastSizeUom = getSizeUom();
$sizeUom?.addEventListener('change', () => {
  const previous = lastSizeUom;
  lastSizeUom = $sizeUom.value;
  setSizeUom($sizeUom.value, previous);
});
// Sales-CSV vacant/improved selector (All Sales / Vacant Land Only /
// Improved Only) — strict group semantics. Vacant reads
// _saleGroupAllVacant (every member known vacant), Improved reads
// _saleGroupAnyImproved (at least one member KNOWN to carry buildings);
// both stamped by computeSaleGroupTotals after the per-parcel
// assessment-index lookup runs in handleSalesUpload. Groups with
// missing assessment data satisfy neither, so they drop out of both
// narrowed modes rather than being guessed into one.
const $vacantImproved = document.getElementById('vacant-improved');
$vacantImproved?.addEventListener('change', () => setSalesView($vacantImproved.value));
const $saleAsmtMax   = document.getElementById('sale-asmt-max');
// Sales-CSV sale-date range. Both inputs accept HTML5 date strings
// (YYYY-MM-DD); empty values are interpreted as "no minimum"/"no
// maximum" respectively. Sale-date strings from the CSV go through
// parseSaleDate() to be compared apples-to-apples.
const $saleDateFrom  = document.getElementById('sale-date-from');
const $saleDateTo    = document.getElementById('sale-date-to');
// Sales-CSV assessment-class filter. Options are populated post-upload
// from the matched parcels' dominant class (assessmentIndex.js's
// uniqueClassesAndStatuses helper). Nothing ticked = no filter.
//
// The tax-status twin that used to sit beside this one is gone: the
// EXEMPT / SCHOOL TAX EXEMPT / TAXABLE split never narrowed a comp
// search in practice, and it cost a four-row list box to say so. Tax
// status is still stamped on every parcel (_asmtStatus), still shown
// in the map popup and still exported — it just isn't a filter.
const $asmtClass     = document.getElementById('asmt-class');
const asmtClassFilter = initMultiSelect($asmtClass, {
  placeholder: 'Any Assessment Class',
  noun: 'classes',
  emptyLabel: 'No values yet — upload sales first.',
});
// Zoning filter. Unlike the Property tab's Zoning Category dropdown —
// which lists every category in the municipality's by-law — this lists
// only the zone codes the current result set actually contains, so
// ticking one always leaves rows behind. Needs the zoning overlay join
// to have run; on a result set past the enrichment threshold that only
// happens once the user presses "Load zoning + dev-plan".
const $zoningFilterEl = document.getElementById('zoning-filter');
const zoningFilter = initMultiSelect($zoningFilterEl, {
  placeholder: 'Any zoning',
  noun: 'zones',
  emptyLabel: 'No zoning loaded for these results yet.',
});
// Zoning TYPE — the cross-muni companion to the code picker above. Zone
// codes are municipality-specific, so on a multi-muni sales set the code
// filter cannot express "every commercial sale"; ZONE_CATEGORY can. Same
// enrichment dependency: needs the zoning join to have run.
const $zoneCatFilterEl = document.getElementById('zonecat-filter');
const zoneCatFilter = initMultiSelect($zoneCatFilterEl, {
  placeholder: 'Any zoning type',
  noun: 'types',
  emptyLabel: 'No zoning loaded for these results yet.',
});
// Primary Property — what actually stands on the parcel, per MAO. Grouped
// rather than flat (lib/primaryProperty.js explains the taxonomy): the
// descriptor runs to 565 distinct values province-wide, so the family
// (Residential / ICI / Farm, taken from the sale's own Sale Type Group)
// carries the top layer and the structure type sits under it. Unlike the
// two zoning pickers this needs no overlay join — the values ride in on
// the sales data itself, so the filter works the moment an upload lands.
const $primaryPropEl = document.getElementById('primaryprop-filter');
const primaryPropFilter = initMultiSelect($primaryPropEl, {
  placeholder: 'Any Structure Type',
  noun: 'structure types',
  emptyLabel: 'No values yet — upload sales first.',
});
// Sale type, in the Search form: which Sale Type Groups a database Search
// loads, municipality or province-wide. None ticked = any. The values are
// the export's own "Sale Type Group" strings — the EFFECTIVE category, with
// condos already reclassified out of ICI — and the labels are the readable
// form. A load control, not a filter on the table, so it is not in
// JOB_MULTIS: a job file carries the sales themselves.
const salesTypeFilter = initMultiSelect(document.getElementById('sales-db-type'), {
  placeholder: 'Any sale type',
  noun: 'sale types',
});
salesTypeFilter.setOptions([
  { value: 'RESIDENTIAL LAND AND BUILDINGS', label: 'Residential land & buildings' },
  { value: 'RESIDENTIAL BARE LAND', label: 'Residential bare land' },
  { value: 'RESIDENTIAL CONDOMINIUM UNITS', label: 'Residential condominium units' },
  { value: 'RESIDENTIAL CONDOMINIUM BARE LAND', label: 'Residential condominium bare land' },
  { value: 'ICI LAND AND BUILDINGS', label: 'ICI land & buildings' },
  { value: 'ICI BARE LAND', label: 'ICI bare land' },
  { value: 'FARM LAND AND BUILDINGS', label: 'Farm land & buildings' },
  { value: 'FARM BARE LAND', label: 'Farm bare land' },
  { value: 'UNCATEGORIZED', label: 'Uncategorized' },
]);
// Total-consideration bounds. Distinct from the $/Ac pair: this is the
// whole transaction, so a multi-parcel sale passes or fails as one.
const $salesPriceLow  = document.getElementById('sales-price-low');
const $salesPriceHigh = document.getElementById('sales-price-high');
// Subject parcel comparison — paste a roll # to highlight a subject
// property on the map and compute centroid-to-centroid distance from
// every sale parcel. The current subject Feature lives on
// `subjectFeature`; centroid (lng/lat) lives on `subjectCentroid`.
const $subjectRoll   = document.getElementById('subject-roll');
const $subjectApply  = document.getElementById('subject-apply');
const $subjectClear  = document.getElementById('subject-clear');
// Subject muni picker. Populated by handleSalesUpload with the matched
// muni list when an upload spans 2+ munis; hidden for single-muni
// uploads where the answer is unambiguous.
const $subjectMuniRow = document.getElementById('subject-muni-row');
const $subjectMuni    = document.getElementById('subject-muni');
// Distance-from-subject filter input.
const $distanceMax   = document.getElementById('distance-max');
// Sales-mode Plan # filter — case-insensitive substring match against
// each parcel's _plan (stamped from the legal-index in
// attachLegalMetadata). Separate from the regular-search $plan input
// (#plan) because the sales filter runs post-upload, client-side,
// while the regular search drives a server-side legal-index query.
const $salesPlan     = document.getElementById('sales-plan');
// Sales-mode Street Name filter — case-insensitive substring match
// against Property_Address. Same client-side post-filter pattern as
// $salesPlan; complementary because Plan # narrows by plat/legal
// while Street Name narrows by civic address.
const $salesStreetName = document.getElementById('sales-street-name');
// N1 match filter — any / matched / unmatched against the export's
// "N1 ID" column. "Unmatched" is the working mode: it turns the site
// into the browsable queue of sales not yet entered in N1.
const $salesN1 = document.getElementById('sales-n1-filter');
const $salesOutline = document.getElementById('sales-outline-filter');
// Condo units — Any / Only / Exclude, from the legal index's plan-unit
// signature stamped by attachLegalMetadata (lib/condoUnit.js).
const $salesCondo = document.getElementById('sales-condo-filter');
// Parcels-per-sale filter — 'any' | 'single' | 'multi', tested against the
// _saleGroupSize stamped by computeSaleGroupTotals. Shares a row with the N1
// filter. Separates assemblies (one price, several rolls) from ordinary
// single-roll sales, which read completely differently as comps: an assembly's
// $/Acre is spread across land the buyer took as one deal.
const $salesGroupSize = document.getElementById('sales-groupsize-filter');
// Sales-mode $/Acre filter — pair of bounds against the
// _saleGroupPpa stamped by computeSaleGroupTotals. Useful for
// flushing out development-land sales that trade at a much higher
// rate per acre than rural / farm comps.
const $salesPpaLow   = document.getElementById('sales-ppa-low');
const $salesPpaHigh  = document.getElementById('sales-ppa-high');
// Nominal-sale exclusion (Sales Analysis, beside Sales Coverage). Drops
// sales whose whole consideration is under NOMINAL_SALE_MAX — the $0/$1
// family and corrective transfers that carry no market evidence. The
// predicate + threshold live in lib/saleGroups.js beside isFarFlungSale,
// the other "remove whole sales" rule.
const $excludeNominal = document.getElementById('exclude-nominal');
const $farFlungKm      = document.getElementById('far-flung-km');
const $farFlungCount   = document.getElementById('far-flung-count');
const $farFlungExclude = document.getElementById('far-flung-exclude');
const $search        = document.getElementById('search');
const $clear         = document.getElementById('clear');
const $clearRollAddress = document.getElementById('clear-roll-address');
const $export        = document.getElementById('export');
// Parcel numbering — the "Number parcels" toggle (leader-line callouts
// on the map + the "#" column in the grid). Off by default; the row is
// revealed only for multi-parcel result sets.
const $numberingRow    = document.getElementById('numbering-row');
const $numberingToggle = document.getElementById('numbering-toggle');
const $numberingLabel  = document.getElementById('numbering-toggle-label');
// "Locator: Shape | Pin" — numbering's counterpart for a one-parcel result.
const $pinToggle       = document.getElementById('pin-toggle');
const $pinLabel        = document.getElementById('pin-toggle-label');
// Dimensions — side lengths in feet on the result parcels (Parcel layers).
const $dimsToggle      = document.getElementById('dims-toggle');
// "Entry order" — number by the sequence the rolls were typed rather than
// by muni + Roll #. Only offered when the results came from a typed list.
const $numberingOrderToggle = document.getElementById('numbering-order-toggle');
const $numberingOrderLabel  = document.getElementById('numbering-order-label');
// Every Capture Map image is exactly this size: 6.5 x 3.5 in at 300 dpi, the
// same as the Sales Charts PNGs (Jason, 2026-10-07). The on-screen map is the
// same shape, and the capture redraws it at a higher pixel ratio rather than
// upscaling, so a small laptop map still gives a sharp full-size image.
const CAPTURE_W = 1950;
const CAPTURE_H = 1050;
// The raw (legend-free, credit-free) frame of the last capture, kept so the
// panel's "Include legend" box can recompose without re-shooting the map.
let captureFrame = null;
// True while a capture is composing. The capture button is disabled for the
// duration so a second click (or Alt+C) can't start one on top of the first.
let captureInFlight = false;
// How long a capture waits for the map to go idle before giving up and
// shooting the frame that is on screen. Shorter than the bulk snapshot
// export's 9 s: this one is a button the user is watching, and it counts
// visible time only (waitForMapIdle stops its clock on a hidden tab).
const STATIC_MAP_IDLE_TIMEOUT_MS = 6000;
const $zoningToggle  = document.getElementById('zoning-toggle');
const $devplanToggle = document.getElementById('devplan-toggle');
const $muniWebsiteBtn = document.getElementById('muni-website-btn');
const $pdWebsiteBtn   = document.getElementById('pd-website-btn');
const $contamToggle  = document.getElementById('contam-toggle');
const $flowToggle    = document.getElementById('flow-toggle');
const $stationsToggle = document.getElementById('stations-toggle');
const $highwaysToggle = document.getElementById('highways-toggle');
const $priorOutlinesToggle = document.getElementById('prior-outlines-toggle');
const $muniParcelsToggle = document.getElementById('muni-parcels-toggle');
const $mascToggle    = document.getElementById('masc-toggle');
const $riskAreaToggle = document.getElementById('riskarea-toggle');
const $mlsToggle = document.getElementById('mls-toggle');
const $unitLabelsToggle = document.getElementById('unit-labels-toggle');
const $spaToggle = document.getElementById('spa-toggle');
const $spaLegend = document.getElementById('spa-legend');
const $newPlansToggle = document.getElementById('new-plans-toggle');
const $dwellingUnitsToggle = document.getElementById('dwelling-units-toggle');
const $newPlansLegend = document.getElementById('new-plans-legend');
const $newPlansSince = document.getElementById('new-plans-since');
const $newPlansLotsMin = document.getElementById('new-plans-lots-min');
const $newPlansLotsMax = document.getElementById('new-plans-lots-max');
const $newPlansOthers = document.getElementById('new-plans-others');
// Flood zones (src/lib/flood.js). Five buttons of identical shape, so they
// are looked up, wired and registered from FLOOD_GROUPS rather than spelled
// out five times — the group list is the single source of truth.
const $floodToggles = new Map(
  FLOOD_GROUPS.map((g) => [g.key, document.getElementById(`flood-${g.key}-toggle`)]),
);
const $floodLegend = document.getElementById('flood-legend');
// WALLAS water-rights overlays (src/wallas.js).
const $tileToggle        = document.getElementById('tile-toggle');
const $tileNetworkToggle = document.getElementById('tile-network-toggle');
const $irrigationToggle  = document.getElementById('irrigation-toggle');
const $tileOnly          = document.getElementById('tile-only');
const $irrigationOnly    = document.getElementById('irrigation-only');
const $waterfrontOnly    = document.getElementById('waterfront-only');
const $nearWaterOnly     = document.getElementById('near-water-only');
// Changes pill (Off / Show / Filter) under the Zoning / Development Plan
// buttons. `.active` marks the pressed segment; getChangesMode() is the
// single reader so the map highlight, the two grid filter passes and the
// status line can never disagree about which mode is on.
const $changesModePill   = document.querySelector('.changes-mode-pill');
function getChangesMode() {
  return $changesModePill?.querySelector('.changes-mode-btn.active')?.dataset.mode || 'off';
}
// Repaint functions for the checkbox-backed pills (Water / Tile drainage /
// Irrigation / Numbering), keyed by data-pill; filled in by bindBackedPill.
// Declared up here so any init-time caller (updateNumberingAvailability)
// finds it initialised.
const pillPainters = {};
const $cliToggle     = document.getElementById('cli-toggle');
const $cliLegend     = document.getElementById('cli-legend');
const $landcoverToggle = document.getElementById('landcover-toggle');
const $waterToggle     = document.getElementById('water-toggle');
const $landcoverLegend = document.getElementById('landcover-legend');
const $landfactsToggle = document.getElementById('landfacts-toggle');
const $landfactsLegend = document.getElementById('landfacts-legend');
const $mfnbToggle      = document.getElementById('mfnb-toggle');
const $mfnbLegend      = document.getElementById('mfnb-legend');
const $condoToggle     = document.getElementById('condodev-toggle');
const $condoLegend     = document.getElementById('condodev-legend');
const $mfinvToggle     = document.getElementById('mfinv-toggle');
const $mfinvLegend     = document.getElementById('mfinv-legend');
const $mfinvMinDu      = document.getElementById('mfinv-min-du');
const $gridToggle    = document.getElementById('grid-toggle');
const $historicalToggle   = document.getElementById('historical-toggle');
const $historicalYear     = document.getElementById('historical-year');
const $historicalYearWrap = document.getElementById('historical-year-wrap');
const $historicalBanner   = document.getElementById('historical-banner');
// Per-layer sub-toggles, keyed to map.js's HISTORICAL_LAYER_IDS.
const $historicalLayersWrap = document.getElementById('historical-layers-wrap');
const $historicalZoningLegend  = document.getElementById('historical-zoning-legend');
const $historicalDevplanLegend = document.getElementById('historical-devplan-legend');
const $historicalLayerBtns = {
  parcels: document.getElementById('historical-layer-parcels'),
  zoning:  document.getElementById('historical-layer-zoning'),
  devplan: document.getElementById('historical-layer-devplan'),
};
const $count         = document.getElementById('count');
const $tbody         = document.querySelector('#results tbody');
const $mapEl         = document.getElementById('map');
const $flowLegend    = document.getElementById('flow-legend');
const $mascLegend    = document.getElementById('masc-legend');
const $zoningLegend  = document.getElementById('zoning-legend');

/**
 * Refresh the zoning-code legend AND the corresponding map paint
 * expression. Called after every search once the zoning enrichment FC
 * has landed, so the legend reflects only the codes actually visible
 * on screen — much more useful than a static category list when the
 * user is looking at one specific muni.
 */
function rebuildZoningLegend(zoningFc, { subjectCodes = null } = {}) {
  if (!$zoningLegend) return;
  const ul = $zoningLegend.querySelector('ul');
  const head = $zoningLegend.querySelector('strong');
  if (head) head.textContent = 'Zoning code';
  if (!ul) return;
  const { matchPairs, legend } = buildZoneCodePaint(zoningFc);
  // Mirror the colour assignment into the live paint expression so the
  // map and legend can never drift.
  mapReady.then(() => setZoningPaint(map, matchPairs));
  ul.innerHTML = '';
  if (legend.length === 0) {
    const li = document.createElement('li');
    li.style.color = '#888';
    li.textContent = '— no zoning data for this search —';
    ul.appendChild(li);
    return;
  }
  for (const { code, label, color } of legend) {
    const li = document.createElement('li');
    li.dataset.code = code;
    // The subject's zones on the Addenda Pack zoning map: the capture draws
    // them bold in an outline box (lib/mapLegend.js).
    if (subjectCodes?.has(code)) { li.dataset.subject = '1'; li.classList.add('legend-subject'); }
    const sw = document.createElement('span');
    sw.className = 'swatch';
    sw.style.background = color;
    li.appendChild(sw);
    li.appendChild(document.createTextNode(label));
    ul.appendChild(li);
  }
  // On the live map (no capture asking for its own set), box the zones the
  // searched parcels are in, so the subject's code is findable in a long
  // list (Jason, 2026-12-08).
  if (!subjectCodes) markZoningLegendSubject();
}

/**
 * Bold-and-box the live zoning legend's rows for the result parcels' own
 * zone codes (the grid's Zoning column, `_zoneCode`). Skipped when that
 * would mark every row, as on a whole-municipality search or in the
 * selection mode, whose legend is only those codes. Re-run once the
 * search's zoning join has stamped the codes.
 */
function markZoningLegendSubject() {
  const items = [...($zoningLegend?.querySelectorAll('li[data-code]') || [])];
  if (!items.length) return;
  const codes = new Set(resultZoneCodes());
  const marked = items.filter((li) => codes.has(li.dataset.code));
  const on = marked.length > 0 && marked.length < items.length;
  for (const li of items) {
    const subject = on && codes.has(li.dataset.code);
    li.classList.toggle('legend-subject', subject);
    if (subject) li.dataset.subject = '1'; else delete li.dataset.subject;
  }
}

const EMPTY_FC = { type: 'FeatureCollection', features: [] };

/**
 * Municipality website URLs, keyed on the Muni_Name_With_Typ value
 * Roll_Entry returns (e.g. "STONEWALL (TOWN)", "BRANDON (CITY)",
 * "ROCKWOOD (RM)"). Compiled from the province's official Municipal
 * Contact Directory. A muni with no entry here shows "Muni N/A".
 *
 * A MISSING ENTRY IS BETTER THAN A WRONG ONE. An absent key degrades
 * honestly to "Muni N/A"; a rotted URL lights the button and then opens a
 * browser error, a router login, or — in one case found 2026-08-05 — a
 * HugeDomains for-sale page, all of which read as this app's bug. So when
 * a URL can't be confirmed, delete it rather than leave it hopeful.
 *
 * These are hand-curated and nothing refreshes them. A full check on
 * 2026-08-05 found 15 of 153 URLs dead (6.6% of munis, 26% of planning
 * districts); the ones with findable replacements were repointed and the
 * rest removed, each with a note saying why. Note that half the failures
 * returned HTTP 200 — a squatter page, a bare "Index of /", a 390-byte
 * stub — so a status-code checker would have passed them. That, plus the
 * many municipalities that legitimately brand off-name
 * (discoverminnedosa.com, whereyoubelong.ca for Niverville,
 * ourhomeyourhome.ca for Brokenhead), is why there is no automated link
 * checker here: measured against this list, one would flag more good
 * entries than bad. Re-derive from the province's directory instead —
 * the next refresh follows the October 2026 municipal elections.
 *
 * The lookupMuniWebsite() helper below tolerates dash/diacritic
 * variants the data layer might use (e.g. en-dash vs hyphen, accented
 * É vs plain E), so a single canonical key here covers minor
 * formatting drift on the source side.
 */
const MUNI_WEBSITES = {
  // Cities
  'BRANDON (CITY)':              'https://www.brandon.ca/',
  'DAUPHIN (CITY)':              'https://www.dauphin.ca/',
  'FLIN FLON (CITY)':            'https://www.cityofflinflon.ca/',
  'MORDEN (CITY)':               'https://www.mymorden.ca/',
  'PORTAGE LA PRAIRIE (CITY)':   'https://www.city-plap.com/',
  'SELKIRK (CITY)':              'https://www.myselkirk.ca/',
  'STEINBACH (CITY)':            'https://www.steinbach.ca/',
  'THOMPSON (CITY)':             'https://www.thompson.ca/',
  'WINKLER (CITY)':              'https://www.winkler.ca/',
  'WINNIPEG (CITY)':             'https://www.winnipeg.ca/',

  // Towns
  'ALTONA (TOWN)':               'https://www.altona.ca/',
  'ARBORG (TOWN)':               'https://www.townofarborg.com/',
  'BEAUSEJOUR (TOWN)':           'https://www.townofbeausejour.com/',
  'CARBERRY (TOWN)':             'https://www.townofcarberry.ca/',
  // Carman and Dufferin share one amalgamated site. The old
  // carmandufferin.ca / carmanmanitoba.ca domains no longer resolve.
  'CARMAN (TOWN)':               'https://carmandufferin.com/',
  'CHURCHILL (TOWN)':            'https://www.churchill.ca/',
  'GILLAM (TOWN)':               'https://www.townofgillam.com/',
  // GRAND RAPIDS (TOWN) — no entry: townofgrandrapidsmb.ca stopped resolving
  // and no replacement was findable. An absent entry reads "Muni N/A", which
  // is honest; a dead one opens a browser error and looks like our bug.
  'LAC DU BONNET (TOWN)':        'https://www.townoflacdubonnet.com/',
  // LEAF RAPIDS (TOWN) — no entry: leafrapids.com is now a HugeDomains
  // for-sale page. Worst case in the whole list, since it returns HTTP 200
  // and so looks alive to any status-code check.
  'LYNN LAKE (TOWN)':            'https://www.lynnlake.ca/',
  'MELITA (TOWN)':               'https://www.melitamb.ca/',
  'MINNEDOSA (TOWN)':            'https://www.discoverminnedosa.com/',
  'MORRIS (TOWN)':               'https://www.townofmorris.ca/',
  'NEEPAWA (TOWN)':              'https://www.neepawa.ca/',
  'NIVERVILLE (TOWN)':           'https://www.whereyoubelong.ca/',
  'POWERVIEW-PINE FALLS (TOWN)': 'https://www.powerview-pinefalls.com/',
  'SNOW LAKE (TOWN)':            'https://www.snowlake.com/',
  'STE. ANNE (TOWN)':            'https://www.steannemb.ca/',
  'STONEWALL (TOWN)':            'https://www.stonewall.ca/',
  'SWAN RIVER (TOWN)':           'https://www.swanrivermanitoba.ca/',
  'TEULON (TOWN)':               'https://www.teulon.ca/',
  'THE PAS (TOWN)':              'https://www.townofthepas.ca/',
  'VIRDEN (TOWN)':               'https://www.virden.ca/',
  'WINNIPEG BEACH (TOWN)':       'https://www.winnipegbeach.ca/',

  // Rural Municipalities
  'ALEXANDER (RM)':              'https://www.rmalexander.com/',
  'ALONSA (RM)':                 'https://www.rmofalonsa.com/',
  'ARGYLE (RM)':                 'https://www.rmofargyle.ca/',
  'ARMSTRONG (RM)':              'https://www.rmofarmstrong.com/',
  'BROKENHEAD (RM)':             'https://www.ourhomeyourhome.ca/',
  'CARTIER (RM)':                'https://www.rmofcartier.ca/',
  'COLDWELL (RM)':               'https://www.lundar.ca/',
  'CORNWALLIS (RM)':             'https://www.gov.cornwallis.mb.ca/',
  'DAUPHIN (RM)':                'https://www.rmofdauphin.ca/',
  'DE SALABERRY (RM)':           'https://www.rmdesalaberry.mb.ca/',
  'DUFFERIN (RM)':               'https://carmandufferin.com/',
  'EAST ST. PAUL (RM)':          'https://www.eaststpaul.com/',
  'ELLICE-ARCHIE (RM)':          'https://www.rmofellicearchie.ca/',
  'ELTON (RM)':                  'https://www.elton.ca/',
  'FISHER (RM)':                 'https://www.rmoffisher.com/',
  'GIMLI (RM)':                  'https://www.gimli.ca/',
  'GRAHAMDALE (RM)':             'https://www.grahamdale.ca/',
  'GREY (RM)':                   'https://www.rmofgrey.ca/',
  'HANOVER (RM)':                'https://www.hanovermb.ca/',
  'HEADINGLEY (RM)':             'https://www.rmofheadingley.ca/',
  'KELSEY (RM)':                 'https://www.rmofkelsey.ca/',
  'LA BROQUERIE (RM)':           'https://www.labroquerie.com/',
  'LAC DU BONNET (RM)':          'https://www.rmoflacdubonnet.com/',
  'LAKESHORE (RM)':              'https://www.rmoflakeshore.ca/',
  'MACDONALD (RM)':              'https://www.rmofmacdonald.com/',
  'MINTO-ODANAH (RM)':           'https://www.discoverminnedosa.com/',
  'MONTCALM (RM)':               'https://www.rmofmontcalm.com/',
  'MORRIS (RM)':                 'https://www.rmofmorris.com/',
  'MOUNTAIN (RM)':               'https://www.rmofmountain.com/',
  'OAKVIEW (RM)':                'https://www.rmofoakview.ca/',
  'PINEY (RM)':                  'https://www.rmofpiney.mb.ca/',
  'PIPESTONE (RM)':              'https://www.rmofpipestone.com/',
  'PORTAGE LA PRAIRIE (RM)':     'https://www.rmofportage.ca/',
  'PRAIRIE LAKES (RM)':          'https://www.rmofprairielakes.ca/',
  'REYNOLDS (RM)':               'https://www.rmofreynolds.com/',
  'RIDING MOUNTAIN WEST (RM)':   'https://www.rmwest.ca/',
  'RITCHOT (RM)':                'https://www.ritchot.com/',
  'ROCKWOOD (RM)':               'https://www.rockwood.ca/',
  'ROLAND (RM)':                 'https://rmofroland.ca/',
  'ROSEDALE (RM)':               'https://www.rmrosedale.com/',
  'ROSSER (RM)':                 'https://www.rmofrosser.com/',
  'SIFTON (RM)':                 'https://www.rmofsifton.com/',
  'SPRINGFIELD (RM)':            'https://www.rmofspringfield.ca/',
  'ST. ANDREWS (RM)':            'https://www.rmofstandrews.com/',
  'ST. CLEMENTS (RM)':           'https://www.rmofstclements.com/',
  'ST. FRANCOIS XAVIER (RM)':    'https://www.rm-stfrancois.mb.ca/',
  'ST. LAURENT (RM)':            'https://www.rmstlaurent.com/',
  'STANLEY (RM)':                'https://www.rmofstanley.ca/',
  'STE. ANNE (RM)':              'https://www.rmofsteanne.com/',
  'STUARTBURN (RM)':             'https://www.rmofstuartburn.com/',
  'TACHE (RM)':                  'https://www.rmtache.ca/',
  'THOMPSON (RM)':               'https://www.rmofthompson.com/',
  'VICTORIA (RM)':               'https://www.rmofvictoria.com/',
  'VICTORIA BEACH (RM)':         'https://www.rmofvictoriabeach.ca/',
  'WALLACE-WOODWORTH (RM)':      'https://www.wallace-woodworth.com/',
  'WEST INTERLAKE (RM)':         'https://www.rmofwestinterlake.com/',
  'WEST ST. PAUL (RM)':          'https://www.weststpaul.com/',
  'WHITEHEAD (RM)':              'https://www.rmofwhitehead.ca/',
  'WHITEMOUTH (RM)':             'https://www.rmwhitemouth.com/',
  'WOODLANDS (RM)':              'https://www.rmwoodlands.ca/',
  'YELLOWHEAD (MUNICIPALITY)':   'https://www.yellowheadmunicipality.ca/',

  // Municipalities (post-amalgamation single-tier)
  'BIFROST-RIVERTON (MUNICIPALITY)':       'https://www.bifrostriverton.ca/',
  'BOISSEVAIN-MORTON (MUNICIPALITY)':      'https://www.boissevain.ca/',
  'BRENDA-WASKADA (MUNICIPALITY)':         'https://brendawaskada.ca/',
  'CARTWRIGHT-ROBLIN (MUNICIPALITY)':      'https://cartwrightroblin.com/',
  // http only — the host's TLS handshake fails, but the site serves fine
  // over http. safeExternalUrl() permits http, so the link works; a plain
  // https entry here was silently unreachable.
  'CLANWILLIAM-ERICKSON (MUNICIPALITY)':   'http://www.ericksonmb.ca/',
  'DELORAINE-WINCHESTER (MUNICIPALITY)':   'https://www.delowin.ca/',
  'EMERSON-FRANKLIN (MUNICIPALITY)':       'https://www.emersonfranklin.com/',
  'ETHELBERT (MUNICIPALITY)':              'https://www.ethelbert.ca/',
  'GILBERT PLAINS (MUNICIPALITY)':         'https://www.gilbertplains.com/',
  'GLENBORO-SOUTH CYPRESS (MUNICIPALITY)': 'https://www.glenboro.com/',
  'GLENELLA-LANSDOWNE (MUNICIPALITY)':     'https://www.glenella.ca/',
  'GRANDVIEW (MUNICIPALITY)':              'https://grandviewmanitoba.com/',
  'GRASSLAND (MUNICIPALITY)':              'https://www.grasslandmunicipality.ca/',
  'HAMIOTA (MUNICIPALITY)':                'https://www.hamiota.com/',
  'HARRISON PARK (MUNICIPALITY)':          'https://www.harrisonpark.ca/',
  'KILLARNEY TURTLE MOUNTAIN (MUNICIPALITY)': 'https://www.killarney.ca/',
  'LORNE (MUNICIPALITY)':                  'https://www.lornemb.ca/',
  'LOUISE (MUNICIPALITY)':                 'https://www.louisemb.com/',
  'MCCREARY (MUNICIPALITY)':               'https://www.exploremccreary.com/',
  'MINITONAS-BOWSMAN (MUNICIPALITY)':      'https://www.minitonas-bowsman.ca/',
  'MOSSEY RIVER (MUNICIPALITY)':           'https://www.mosseyrivermunicipality.com/',
  'NORFOLK TREHERNE (MUNICIPALITY)':       'https://www.treherne.ca/',
  // NORTH CYPRESS-LANGFORD — no entry: rmofnorthcypress.ca stopped resolving
  // and the obvious amalgamated spellings do not exist either.
  'NORTH NORFOLK (MUNICIPALITY)':          'https://www.northnorfolk.ca/',
  'OAKLAND-WAWANESA (MUNICIPALITY)':       'https://www.oakland-wawanesa.ca/',
  'PEMBINA (MUNICIPALITY)':                'https://www.pembina.ca/',
  'PRAIRIE VIEW (MUNICIPALITY)':           'https://www.myprairieview.ca/',
  'RHINELAND (MUNICIPALITY)':              'https://www.rmofrhineland.com/',
  'RIVERDALE (MUNICIPALITY)':              'https://www.riversdaly.ca/',
  'ROBLIN (MUNICIPALITY)':                 'https://www.roblinmanitoba.com/',
  'ROSSBURN (MUNICIPALITY)':               'https://www.rossburn.ca/',
  'RUSSELL-BINSCARTH (MUNICIPALITY)':      'https://www.russellbinscarth.com/',
  'SOURIS-GLENWOOD (MUNICIPALITY)':        'https://www.sourismanitoba.com/',
  'STE. ROSE (MUNICIPALITY)':              'https://www.sterose.ca/',
  // SWAN VALLEY WEST — no entry: munswanvalleywest.ca now answers with a
  // self-signed cert fronting a router admin login, not a municipal site.
  'TWO BORDERS (MUNICIPALITY)':            'https://www.twoborders.ca/',
  'WESTLAKE-GLADSTONE (MUNICIPALITY)':     'https://www.westlake-gladstone.ca/',

  // Villages
  'DUNNOTTAR (VILLAGE)':                   'https://www.dunnottar.ca/',
  'ST. PIERRE-JOLYS (VILLAGE)':            'https://www.villagestpierrejolys.ca/',

  // Local Government Districts
  'MYSTERY LAKE (LGD)':                    'https://www.lgdofmysterylake.ca/',
  'PINAWA (LGD)':                          'https://www.pinawa.com/',
};

/** Normalize a Muni_Name_With_Typ for tolerant lookup: uppercase, strip
 *  diacritics (é → e), normalize en-/em-dashes to hyphen-minus, strip
 *  periods, collapse whitespace. Used on both sides of the lookup so
 *  punctuation/accent drift in the source data doesn't break the match.
 *
 *  Roll_Entry stores muni names WITHOUT periods ("ST CLEMENTS (RM)",
 *  "EAST ST PAUL (RM)", "STE ANNE (RM)") but the MUNI_WEBSITES dict
 *  spells them with periods ("ST. CLEMENTS (RM)", etc.) to match how
 *  appraisers and Manitoba's municipal directory format the names.
 *  Without the period strip, every St./Ste. muni misses the lookup
 *  and the Muni Website button reads "N/A" — the bug the user spotted
 *  on St. Clements / St. Andrews / St. François Xavier.
 *
 *  The CSV-side normalizer (normalizeMuniFromCsv, line ~2840) already
 *  strips periods for the same reason. */
function normalizeMuniKey(name) {
  if (!name) return '';
  return String(name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')   // strip combining diacritics
    .toUpperCase()
    .replace(/[‐-―−]/g, '-') // any unicode dash → hyphen-minus
    .replace(/\./g, '')      // strip periods: "ST." → "ST", "STE." → "STE"
    .replace(/\s+/g, ' ')
    .trim();
}

/** Look up the website URL for a given Muni_Name_With_Typ. Tries exact
 *  match first, then a normalized match against a normalized index of
 *  the MUNI_WEBSITES keys. Returns null when nothing matches. */
let _muniIndex = null;
function lookupMuniWebsite(muniNameWithTyp) {
  if (!muniNameWithTyp) return null;
  if (MUNI_WEBSITES[muniNameWithTyp]) return MUNI_WEBSITES[muniNameWithTyp];
  if (_muniIndex === null) {
    _muniIndex = new Map();
    for (const [k, v] of Object.entries(MUNI_WEBSITES)) {
      _muniIndex.set(normalizeMuniKey(k), v);
    }
  }
  return _muniIndex.get(normalizeMuniKey(muniNameWithTyp)) || null;
}

/**
 * Planning District website URLs. Keyed on a normalized form of the
 * PLANNINGDISTRICT value: uppercased, with any trailing
 * " PLANNING DISTRICT" suffix stripped, whitespace collapsed. The
 * lookup helper (lookupPdWebsite below) does the normalization on the
 * incoming value too, so the map keeps short canonical names.
 *
 * Sourced from the province's official PD contact directory. PDs whose
 * contact information is only an email at a generic host (mymts.net,
 * gmail.com) or whose communications are routed through a member RM
 * are intentionally omitted — those would need a separate phone/email
 * UI rather than a "website" button. Extend as more come online.
 */
const PD_WEBSITES = {
  // Verified live 2026-09-07. Two kinds of entry live here: PDs with a
  // site of their own, and PDs that publish through a member
  // municipality's site — usually a /m/ or /p/ sub-site carrying the
  // PD's own name and contact. Both count as "the PD's website" for the
  // button; a link to a member RM's generic home page does not, and goes
  // in the member-RM section further down.
  //
  // Read the omission notes below as claims about a DOMAIN, not about a
  // PD: five PDs this list used to write off as siteless turned out to
  // have a real site somewhere else. Re-check the PD by name before
  // trusting a stale "no website" note.

  // BROKENHEAD RIVER's site is the /m/brpd/ sub-site on the member RM's
  // domain, not the brpd.ca this list used to look for — that domain no
  // longer resolves at all (it was registered for M365 email only, and
  // has since lapsed). The sub-site carries the PD's own permit forms,
  // zoning memoranda and Beausejour office address.
  'BROKENHEAD RIVER':                  'https://rmofbrokenhead.ca/m/brpd/',
  // CARMAN-DUFFERIN and GREY-ST. CLAUDE are two separate PLANNINGDISTRICT
  // values in the dev-plan layer (older, pre-amalgamation development
  // plans) but ONE planning district today: "Our office provides planning
  // and permitting services for the Town of Carman, RM of Dufferin and RM
  // of Grey." St. Claude amalgamated into the RM of Grey in 2015, so it
  // is inside that same office. Both point at the one CDG PD site.
  //
  // This replaces a 'CARMAN-DUFFERIN-GREY' key that matched nothing — the
  // data never produced that spelling — and that pointed at
  // cdgplanning.com, which is now a Hover parking page ("is a totally
  // awesome idea still being worked on"). Prefer the carmandufferin.com
  // vanity host over the carmanmb.web.catalisgov.ca vendor host it
  // aliases; the RM of Grey links the vendor host, but both serve the
  // identical page and the vanity name is the one that survives a CMS
  // change.
  'CARMAN-DUFFERIN':                   'https://carmandufferin.com/cdg-planning',
  'GREY-ST. CLAUDE':                   'https://carmandufferin.com/cdg-planning',
  // Belt-and-braces: normalizePdKey does NOT strip periods (unlike
  // normalizeMuniKey), so a future period-less spelling would miss.
  'GREY-ST CLAUDE':                    'https://carmandufferin.com/cdg-planning',
  'CYPRESS':                           'https://www.cypressplanningdistrict.com/',
  // DENNIS COUNTY (Grassland, Pipestone, Sifton) is run out of the RM of
  // Pipestone office — its directory email is @rmofpipestone.com, an RM
  // domain rather than the generic host the old blanket note assumed.
  'DENNIS COUNTY':                     'https://www.rmofpipestone.com/p/dennis-county-planning-district',
  // EASTERN INTERLAKE's site is at interlakeplanning.com, NOT the eipd.ca
  // this list used to look for and reject as email-only — that domain no
  // longer resolves at all. The EIPD is the planning authority for
  // Bifrost-Riverton, Arborg, Gimli and Winnipeg Beach, and serves a real
  // site (36 KB, 2025 template), not the stub pages the omissions above
  // are about. Reaching it also needed normalizePdKey taught to drop the
  // "(E.I.P.D.)" the dev-plan polygons append; see below.
  // (interlakeplanning.ca resolves too, but 301s to the .com — keep .com.)
  'EASTERN INTERLAKE':                 'https://interlakeplanning.com/',
  // INLAND PORT SPECIAL PLANNING AREA is an area name, not a PD, but it
  // out-votes SOUTH INTERLAKE 17-to-7 in RM of Rosser's dev-plan polygons
  // and updatePdWebsiteButton takes the most frequent PLANNINGDISTRICT
  // value — so without an entry here the button dead-ends. Rosser is a
  // South Interlake member, hence the same URL. MUNI_TO_PD can't rescue
  // it; that fallback only fires when the dev-plan layer returns nothing.
  'INLAND PORT SPECIAL PLANNING AREA': 'https://www.sipd.ca/',
  'KEYSTONE':                          'https://www.keystonepd.ca/',
  'MID-WEST':                          'https://www.midwestplanning.ca/',
  // Only 'MSTW' is ever produced by the dev-plan layer; the two spelled-out
  // spellings are kept as harmless aliases.
  'MORDEN/STANLEY/THOMPSON/WINKLER':   'https://www.mstw.ca/',
  'M.S.T.W':                           'https://www.mstw.ca/',
  'MSTW':                              'https://www.mstw.ca/',
  // Was keyed 'NEEPAWA & AREA', which the data never produces — the
  // dev-plan layer spells it out as "NEEPAWA AND AREA PLANNING DISTRICT".
  'NEEPAWA AND AREA':                  'https://www.neepawaareaplanning.com/',
  // PELICAN - ROCK LAKE (Cartwright-Roblin, Argyle, Prairie Lakes) does
  // have its own site, despite prlpd*@gmail.com contact addresses — the
  // generic-host email was never evidence that no site exists. NOTE the
  // spaces around the hyphen: the dev-plan layer writes
  // "PELICAN - ROCK LAKE PLANNING DISTRICT", and normalizePdKey collapses
  // runs of whitespace but does not delete space around a hyphen, so the
  // spaced form is the one that actually matches.
  'PELICAN - ROCK LAKE':               'https://www.pelicanrocklakeplanningdistrict.com/',
  'PELICAN-ROCK LAKE':                 'https://www.pelicanrocklakeplanningdistrict.com/',
  'PORTAGE LA PRAIRIE':                'https://www.ptgplanningdistrict.ca/',
  'RED RIVER':                         'https://www.rrpd.ca/',
  // RHINELAND, PLUM COULEE, GRETNA, ALTONA — rpgamb.ca is still a bare
  // "Index of /" listing (one 2017 cgi-bin entry, HTTP 200, so only a
  // content check catches it) and stays rejected. But the RPGA Planning
  // District itself is real and publishes on the member municipality's
  // site, with its own Altona office address and permit process. The
  // source value ends in "P.D."; normalizePdKey strips that suffix.
  'RHINELAND, PLUM COULEE, GRETNA, ALTONA': 'https://www.rmofrhineland.com/p/rpga-planning-district',
  'SOUTH CENTRAL':                     'https://www.scpd.ca/',
  'SOUTH INTERLAKE':                   'https://www.sipd.ca/',
  // TANNER'S CROSSING has a full PD site of its own at tcpd.ca (Minnedosa,
  // Minto-Odanah, plus building inspection for Clanwilliam-Erickson),
  // last modified 2026-04. The old blanket "generic-host email only" note
  // covered it; that was wrong.
  "TANNER'S CROSSING":                 'https://tcpd.ca/',
  // TRANS CANADA WEST — tcwpd.ca is NOT the stub the old note called it.
  // Its 390-byte body is a <frameset> whose single frame loads the PD's
  // real page on the RM of Wallace-Woodworth site (the PD is a
  // Wallace-Woodworth / Town of Virden partnership). Link the framed page
  // directly: framesets break under X-Frame-Options and give the button
  // no usable address bar. The trailing hyphen in the path is real.
  'TRANS CANADA WEST':                 'https://wallace-woodworth.com/m/trans-canada-west-planning-district-',
  'TRI-ROADS':                         'https://www.triroads.ca/',
  // WESTERN INTERLAKE (St. Laurent, Coldwell, West Interlake) publishes at
  // /wipd on the RM of West Interlake site. Grahamdale carries a WIPD page
  // too; the West Interlake one is the district's own.
  'WESTERN INTERLAKE':                 'https://rmofwestinterlake.com/wipd',
  // WHITEMOUTH REYNOLDS is run out of the RM of Whitemouth office and its
  // directory email is @rmwhitemouth.com — an RM domain, not the generic
  // host the old note claimed. This page names the PD explicitly.
  'WHITEMOUTH REYNOLDS':               'https://rmwhitemouth.com/building-construction',

  // PDs administered through a member RM rather than their own site —
  // pointed at the RM's planning/permits page (or its home page where the
  // RM publishes no planning page) so the button still reaches the right
  // office:
  // FISHER ARMSTRONG takes permit applications at either member office;
  // the RM of Fisher's zoning page is the fuller of the two.
  'FISHER ARMSTRONG':                  'https://rmoffisher.com/zoning',
  'KELSEY':                            'https://www.townofthepas.ca/',
  'LAC DU BONNET':                     'https://www.lacdubonnet.com/',
  'LAKESHORE':                         'https://www.rmofdauphin.ca/',
  // The dev-plan layer produces the no-space spelling; the spaced key is
  // kept as a harmless alias.
  'MACDONALD - RITCHOT':               'https://www.ritchot.com/',
  'MACDONALD-RITCHOT':                 'https://www.ritchot.com/',
  // Was keyed 'MOUNTAIN VIEW' (two words), which the data never produces.
  // The PD is Ethelbert / Gilbert Plains / Grandview; its own contact is a
  // gmail address, so this stays a member-RM pointer.
  'MOUNTAINVIEW':                      'https://www.gilbertplains.com/',
  // NOR-MAC is North Norfolk + MacGregor, amalgamated into the
  // Municipality of North Norfolk in 2015; that office issues the permits
  // and hosts the Nor-Mac development plan.
  'NOR-MAC':                           'https://www.northnorfolk.ca/p/building-permits',
  // PEMBINA MANITOU: the Municipality of Pembina now routes building
  // permits through MSTW in Morden, but its own zoning page is the page
  // that explains that, so link it rather than mstw.ca.
  'PEMBINA MANITOU':                   'https://pembina.ca/p/zoning-information-building-permits',
  'ROSSBURN':                          'https://rossburn.ca/planningandzoning',
  'SWAN VALLEY':                       'https://www.swanrivermanitoba.ca/p/building-permits',
  'THOMPSON':                          'https://www.thompson.ca/',
  'WHITE HORSE PLAINS':                'https://www.rmofcartier.ca/',
  'WINNIPEG RIVER':                    'https://www.rmalexander.com/',

  // Still no entry after the 2026-09-07 re-check — each was chased to the
  // member municipality, not just to a guessed PD domain:
  //   AGASSIZ — the member (Municipality of McCreary) site is real, at
  //     exploremccreary.com, but publishes no planning, zoning or permit
  //     page at all, and 403s non-browser clients. Nothing to link.
  //   SOUTHWEST — directory contact is still a bare gmail address. Melita
  //     (a member town) has a building-permit page, but it never names the
  //     Southwest Planning District, so it is a town page, not the PD's.
  //   STE. ROSE — sterose.ca is a real municipal site with no planning or
  //     zoning section anywhere in its navigation.
  // Three PLANNINGDISTRICT values are not planning districts at all — they
  // are MUNICIPALITY names sitting in the column, confirmed against
  // mb-municipalities.geojson. They are keyed here rather than in
  // MUNI_TO_PD because MUNI_TO_PD cannot reach them: that fallback only
  // fires when the dev-plan layer returns NO features
  // (updatePdWebsiteButton's `if (!best)`), and these three ARE features,
  // so `best` is set and the fallback is skipped. Keyed here they resolve;
  // keyed there they would never be consulted.
  //
  // Two of the three genuinely administer their own planning, so the
  // municipality IS the planning authority and its planning page is the
  // right destination — the same reasoning as the member-RM pointers
  // above, with the member and the district being one body:
  'YELLOWHEAD':                        'https://www.yellowheadmunicipality.ca/p/building-permit',
  // Yellowhead is NOT a Neepawa & Area member (the NAPD names only
  // Neepawa, Rosedale and Glenella-Lansdowne); it administers permits from
  // its own Shoal Lake office under By-Law #12/23.
  'MUNICIPALITY OF ROBLIN':            'https://roblin.ca/planning-development',
  'ROBLIN':                            'https://roblin.ca/planning-development',
  // Both spellings: normalizePdKey does not strip a leading "MUNICIPALITY
  // OF", so the value as written is the key that actually matches; the
  // bare name guards the spelling the province could switch to. Note
  // roblinmanitoba.com (still in MUNI_WEBSITES) now redirects to roblin.ca.
  //
  // Oakland-Wawanesa is the odd one out: the column names the
  // municipality, but the municipality has DELEGATED planning to Keystone
  // — its own site says "administration of all planning functions
  // including building permits will be received and available at the RM of
  // Cornwallis office", a Keystone member, and it uses Keystone's
  // CityReporter portal. So this points at the PD, not the muni.
  // keystonepd.ca's own member list (Elton, Cornwallis, Souris-Glenwood,
  // Whitehead) has simply not caught up; the municipality is the better
  // authority on who does its planning.
  'OAKLAND-WAWANESA':                  'https://www.keystonepd.ca/',
};

/** Normalize a PLANNINGDISTRICT value the way PD_WEBSITES is keyed.
 *  Uppercase, collapse whitespace, drop a trailing acronym in brackets,
 *  then drop the district suffix in either spelling. Returns the empty
 *  string for nullish input so the lookup fall-through is uniform.
 *
 *  The province does not write these values consistently. Four of the 42
 *  distinct PLANNINGDISTRICT values in the dev-plan layer don't end in a
 *  bare " PLANNING DISTRICT": two append their own acronym ("EASTERN
 *  INTERLAKE PLANNING DISTRICT (E.I.P.D.)", "WESTERN INTERLAKE PLANNING
 *  DISTRICT (W.I.P.D)") and two abbreviate the suffix itself ("Brokenhead
 *  River P.D.", "RHINELAND, PLUM COULEE, GRETNA, ALTONA P.D."). All four
 *  used to normalize to themselves and so could never match a key, which
 *  is why Eastern Interlake dead-ended at "N/A" no matter what was added
 *  to PD_WEBSITES. */
function normalizePdKey(name) {
  if (!name) return '';
  return String(name)
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()
    // Acronym first, so the suffix strip below still sees a trailing suffix.
    .replace(/\s*\([^()]*\)$/, '')
    .replace(/\s+(?:PLANNING\s+DISTRICT|P\.?\s*D\.?)$/, '')
    .trim();
}

/** Try the normalized key first, then the raw value as a fallback for
 *  any PD whose name we happen to have in the source format. */
function lookupPdWebsite(pdName) {
  if (!pdName) return null;
  const norm = normalizePdKey(pdName);
  return PD_WEBSITES[norm] || PD_WEBSITES[pdName] || null;
}

// Most recent table rows, kept around for CSV export.
let currentRows = [];

// Minimum coverage share for a parcel's SECONDARY zoning to count as
// real rather than boundary-digitization slop. Read by BOTH the grid's
// Zoning 2 cell and the sales zoning-code filter — one constant so the
// screen and the filter can never disagree about whether a sliver zone
// exists (they once did: the filter matched a sub-1% commercial sliver
// the grid correctly hid, and the row looked like a filter bug).
const ZONE2_MIN_RATIO = 0.01;

// Page size + current pagination index for the results grid. Big
// result sets (200+ comp uploads, muni-wide overlay searches) are
// paginated client-side so the DOM stays light. Declared at module
// top rather than inline near renderTable so renderTable (and any
// other early code path) can read them without hitting TDZ.
const PAGE_SIZE = 100;
let currentPage = 0;
const $paginator = document.getElementById('results-paginator');

// row key -> the Feature whose geometry we should fly to when the user
// clicks that row. Cleared on every renderTable.
const rowFeatureMap = new Map();

// Cached overlay FCs from the most recent search, so toggling the zoning
// or dev-plan layer on doesn't require re-running the spatial enrichment.
let lastZoningFc = EMPTY_FC;
let lastDevPlanFc = EMPTY_FC;
// Most recent parcel result set pushed to the map — drives the Parcel
// Snapshots (ZIP) export. Updated by every setMapData() call.
let lastResultFc = EMPTY_FC;
// What the last setMapData() push did to the highlight geometry under an
// active as-of date: {swapped, missing, missingRolls}, or null when no
// Historical snapshot is in force. Read by the search's status line.
let lastAsOfHighlight = null;
// Result of the most recent boundary-withholding pass, for the status line —
// same role lastAsOfHighlight plays for the as-of swap. See
// lib/withheldGeometry.js.
let lastWithheldGeometry = null;
// CSV-upload mode state. csvFullRows holds the full enriched row set
// from the last sales-CSV upload (with zoning / dev-plan / risk-area
// data joined in), so changing the Other Searches filters after upload
// can re-filter against the same data without another round-trip.
// null means "not in CSV mode" — Other Searches filter changes do
// nothing in that state, matching the old runSearch-only behaviour.
let csvFullRows = null;
// The sales text behind csvFullRows — what a job file embeds (2026-10-07).
// Set by handleSalesUpload, the one door every sales source comes through.
let lastSalesSource = null;
// The last sales load's parcel-lookup failure, or ''. The sales-database
// panel rewrites the status line after the load, so it reads this back
// rather than let its "Loaded N sales" line hide a failed lookup.
let lastSalesLookupWarning = '';
let csvFullBaseMsg = '';
// The filter waterfall of the last sales filter pass — how many sales each
// filter removed, in SALES_FILTER_STEPS order. Sent to the charts tab with
// the sale records; null until a sales pass has run.
let lastSalesWaterfall = null;
// The near market for the charts tab's ADF Overview page (2026-11-01, the
// land dashboard's ADF tier): every loaded sale that passed the first three
// steps of the last sales pass -- unticked municipality, nominal and far-flung
// sales -- whatever the analysis filters after them did. Exact because those
// three run first (see filterCsvRowsByOtherSearches). null until a pass runs.
let lastAdfRows = null;
// The step indices that define it, by name so a reordering cannot shift them.
const ADF_STEPS = ['Municipality', 'Nominal sales', 'Far-flung sales'];
// The steps of filterCsvRowsByOtherSearches, in the order its tests run.
// Every fail('…') label there must be one of these; a label missing here
// would make indexOf -1 and the row would count as passing.
const SALES_FILTER_STEPS = [
  'Municipality', 'Nominal sales', 'Far-flung sales', 'Water influence',
  'Zoning/Dev Plan changes', 'Plan #', 'Street name', 'N1 match',
  'Outline at sale', 'Condo units',
  'Parcels per sale', '$/Acre range', 'Sale price range', 'Dwelling units',
  'Drawn area', 'Vacant / improved', 'Max Sale/Asmt', 'Size range',
  'Sale date range', 'Assessment class', 'Zoning code', 'Distance from subject',
  'Zoning type', 'Primary property / sale type', 'Zone category',
  'Zoning/Dev Plan status',
];
// Invalidates in-flight sales enrichment when a newer upload or a regular
// property search replaces the displayed parcel set.
let salesEnrichmentGeneration = 0;
/** True once a newer search or sales upload has started since `gen` was
 *  taken. Every async stage of a search checks this after each await and
 *  stops cold. Without it a slow earlier search finishing after a newer one
 *  overwrote the newer table and map with its own parcels and zoning — the
 *  "artifacts after a few searches in a row" Jason reported 2026-10-10. A
 *  superseded run must not touch the status line or the busy state either:
 *  those belong to the search that replaced it. */
function searchSuperseded(gen) { return gen !== salesEnrichmentGeneration; }
// Sales exports are enabled only after Soil Survey enrichment has finished.
// A timeout/partial response must not turn into authoritative-looking blank
// CLI and soil columns in the export.
let salesExportEnrichmentComplete = true;
// Full list of munis matched by the last sales-CSV upload — populated
// in handleSalesUpload, cleared on runSearch. When non-null, the
// MASC and CLI overlay toggles fetch+merge across every muni in this
// list rather than scoping to the single dropdown value. The dropdown
// still drives the dominant-muni affordances (Muni Website, PD
// Website, Roll Layer), but the soil overlays cover the full upload.
let csvMatchedMunis = null;

// Latched by the Agricultural column preset — see wantsTileData(). It
// lives up here with the other module state rather than beside its
// readers because renderTable() reads it (via wantsWaterRightsEnrichment)
// on paths that can run during module init, and a `let` declared further
// down would be in its temporal dead zone at that point.
let waterRightsWantedForGrid = false;

// The same latch for the soil-composition stamp, which is the expensive one:
// the parcel × soil-polygon join runs 30-60s on a modest muni. Kept separate
// from waterRightsWantedForGrid rather than folded into it because the two are
// not the same question — soil has a SECOND legitimate requester in the CLI /
// Soil Productivity overlay (see soilStampWanted()), and water-rights does not.
// They happen to be set from the same preset today; they are not the same idea.
let soilStampWantedForGrid = false;

// Imported parcel list. Populated by the "Import list…" modal once
// the resolver returns parcelKeys; runSearch reads this in front of
// the legal-search branch and feeds the keys straight into
// searchParcels({parcelKeys}). null = not in list mode (normal
// muni/roll/legal flow); non-null Array<{muni_no, roll_no_txt}> means
// the next Search will fetch exactly those parcels across whichever
// munis the resolver identified. Cleared by the pill's × button or by
// a page reload (clearAll() reloads, so it resets implicitly).
let listParcelKeys = null;
// Municipality names represented by the parcels returned for the active
// property-list import. The main municipality picker intentionally stays at
// "Any municipality", so this separate scope lets the MASC and CLI loaders
// cover every municipality in the list without reintroducing a search filter.
let listMatchedMunis = null;
// The unresolved rows from the same import — surfaced in the
// unmatched-records drawer (renderUnmatchedPanel) so the user can see
// at a glance which input rows didn't resolve and why.
let listUnresolvedRows = null;
// Resolver notices from the same import — informational flags on rows
// that DID resolve, currently the one case of a section-township-range
// row matching more than one parcel (a subdivided quarter). Rendered
// as an amber line under the list pill by renderListPill().
let listImportNotices = null;
// Site/Comp # tagging for a parcel-list import: Map("muni_no|roll_no_txt"
// → site label) built from the resolver's output when the import mapped a
// Site column. runSearch stamps _siteNo from this onto the fetched
// parcels so the numbering uses the caller's site labels instead of the
// auto 1..N sequence. null when the import had no Site column.
let listSiteByKey = null;
// Where the active parcel list came from: 'import' (Import parcel list) or
// 'kept' (Kept parcels > Show all). Only the pill's wording differs.
let listSource = 'import';

// Route planner state. routeStart is { lng, lat } once the user has
// clicked the map. routeResult holds the last calculated TSP order +
// geometry + per-leg metrics for both the on-screen panel and the
// print itinerary. routeRoundTrip mirrors the panel toggle. All three
// reset when the import-list pill is cleared.
let routeStart = null;
let routeResult = null;
let routeRoundTrip = true;
// Starred-comps routing ("Route Starred" button). When routeStarredOnly is
// true the planner's stop set is the unique starred parcels instead of every
// row; routeStartExcludeKey drops the parcel doubling as the start point (so
// the Matrix/Directions calls never see two identical coordinates); and
// routeStartLabel replaces the bare start coordinates in the panel with the
// roll that was auto-picked; routeStartParcel keeps that parcel so the
// printed checklist can list it as stop S. All reset by clearRoutePlanner().
let routeStarredOnly = false;
let routeStartExcludeKey = null;
let routeStartLabel = null;
let routeStartParcel = null;

// Subject parcel state. setSubjectParcel() / clearSubjectParcel()
// drive these alongside the map source and re-stamp distances onto
// the current CSV row set whenever they change.
let subjectFeature = null;
let subjectCentroid = null;   // { lng, lat } — bbox midpoint, good enough for km-scale distance

// Recent uploads — last N sales CSVs cached in localStorage. Each
// entry is { name, text, ts } where `text` is the raw CSV content.
// 13–50 KB per CSV is realistic, so 5 entries comfortably fits under
// localStorage's typical 5 MB quota.
const RECENT_STORAGE_KEY = 'mb_recent_sales_csvs_v1';
const RECENT_CAP = 5;
function loadRecentUploads() {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.slice(0, RECENT_CAP) : [];
  } catch { return []; }
}
function saveRecentUploads(list) {
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list.slice(0, RECENT_CAP)));
  } catch { /* quota errors — best-effort */ }
}
function rememberUpload(name, text) {
  if (!name || !text) return;
  // De-dup by name, keep newest at the front. Re-uploading the same
  // file refreshes the timestamp + the cached text (handy when the
  // CSV gets fresh sales between sessions).
  const list = loadRecentUploads().filter((e) => e.name !== name);
  list.unshift({ name, text, ts: Date.now() });
  saveRecentUploads(list);
  populateRecentUploads();
}

// Favourites — persisted in localStorage as a Set of "muni_no|roll_no_txt"
// keys (same shape as parcelLegalKey). Survives reloads so the user
// can star a comp, refresh the page, re-upload the same CSV, and the
// stars come back. Capped at FAV_CAP entries to avoid runaway growth.
const FAV_STORAGE_KEY = 'mb_favorite_sales_v1';
const FAV_CAP = 500;
const favoriteKeys = loadFavorites();
function loadFavorites() {
  try {
    const raw = localStorage.getItem(FAV_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.slice(0, FAV_CAP) : []);
  } catch { return new Set(); }
}
function saveFavorites() {
  try {
    localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify([...favoriteKeys]));
  } catch { /* quota / private mode — best-effort, the in-memory Set still works */ }
}

// Comp tags and exclusion reasons, shared with the Sales Charts page
// (Jason, 2026-10-06: "Star = comp tag"). The star IS the numbered comp: it
// shows ★1, ★2… and starring a sale makes it the next comparable. Tags are
// keyed by sale (rolls + sale date — lib/compTags.js), stars by parcel; the
// star handler and syncStarsFromTags keep the two in step. Both stores are
// the charts page's own localStorage keys, followed through the storage
// event, so a tag or reason set on either page shows on the other.
function readCompTags() {
  try { return normalizeTags(JSON.parse(localStorage.getItem(COMP_TAGS_KEY) || 'null')); } catch { return normalizeTags(null); }
}
function readExclReasons() {
  try { return normalizeReasons(JSON.parse(localStorage.getItem(EXCL_REASONS_KEY) || 'null')); } catch { return {}; }
}
let compTags = readCompTags();
let exclReasons = readExclReasons();
function saveCompTags(next) {
  compTags = next;
  try { localStorage.setItem(COMP_TAGS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
}
function saveExclReason(key, text) {
  const t = String(text ?? '').trim().slice(0, 200);
  exclReasons = { ...exclReasons };
  if (t) exclReasons[key] = t; else delete exclReasons[key];
  try { localStorage.setItem(EXCL_REASONS_KEY, JSON.stringify(exclReasons)); } catch { /* private mode */ }
}
/** A grid row's sale, as the tag key and the facts a tag remembers. */
function rowSaleTag(row) {
  const p = row?.parcel?.properties;
  if (!p || p._saleDate == null) return { key: null, rec: null };
  const rec = saleTagInput(p, parseSaleDate);
  return { key: saleTagKey(rec), rec };
}

// Row selection — the opposite polarity to favourites, and deliberately so.
//
// A star is opt-IN and durable: "this is a comparable", persisted, drives the
// starred-only export and Route starred. Selection is opt-OUT and transient:
// every row arrives checked, and unchecking one drops it from the map, the
// CSV export and the charts for THIS session only. Nothing is persisted —
// a cull belongs to the job in front of you, not to the browser, and a
// remembered exclusion is exactly the silent-row-dropping bug that the
// far-flung exclusion turned out to be (2026-09-13).
//
// Keyed per SALE ROW, not per parcel: a parcel that sold twice is two comps
// and must be cullable one at a time. parcelLegalKey alone would flip both.
let deselectedSaleKeys = new Set();

/**
 * Identity of one grid row: the parcel, plus which of its sales this is.
 *
 * On a property search there is one row per parcel and _saleSeq is absent, so
 * this degrades to the parcel key. On the Sales tab a parcel that sold twice
 * is two rows, and they must be cullable one at a time.
 */
function saleRowKey(props) {
  const base = parcelLegalKey(props || {});
  if (!base) return '';
  return base + '#' + (props?._saleSeq ?? 0);
}

function rowIsSelected(row) {
  const key = saleRowKey(row?.parcel?.properties);
  return !key || !deselectedSaleKeys.has(key);
}

/** How many of the CURRENT rows are culled. Drives the count line and the
 *  export / charts warnings — computed rather than stored so it can never
 *  disagree with the checkboxes on screen. */
function deselectedCount(rows) {
  if (deselectedSaleKeys.size === 0) return 0;
  return (rows || currentRows).filter((r) => !rowIsSelected(r)).length;
}

// Tracks which muni's zoning / dev-plan polygons are currently loaded
// in each map source. Lets a Zoning Layer / Dev Plan Layer toggle
// short-circuit when the displayed muni already matches the dropdown
// (avoiding a redundant refetch), and lets a muni dropdown change
// trigger a refresh when those layers are visible.
let zoningLayerLoadedFor = null;
let devPlanLayerLoadedFor = null;
// True while the current result set was built WITHOUT dev-plan data, so
// its Dev Plan column, popup line and export cells are blank pending an
// explicit load. Set by handleSalesUpload, cleared once backfilled.
let devPlanDeferred = false;

// ---------- Column sort ----------

let currentSort = { col: 'roll', dir: 'asc' };

// Parcel numbering on/off (the "Number parcels" toggle). Off by default
// per the user's choice. Persists across searches within a session so a
// user who wants numbered comp maps keeps them for every subsequent
// multi-parcel search; the "#" values themselves are fixed to each
// parcel at search time (lib/parcelNumbering.js), so re-sorting or
// filtering the grid never renumbers them.
let numberingOn = false;

// "Locator: Pin" — Google-style pins in place of the parcel shapes, which
// vanish at muni or province zoom (Jason, 2026-09-23; the Winnipeg app has
// the same control). Since 2026-11-20 it covers several parcels too: one pin
// per group of parcels that sit together (lib/pinClusters.js), so a two-lot
// subject at municipality zoom reads as one pin. `pinOn` is the user's
// choice and carries across searches like numberingOn; `pinPoints` are the
// pins for the parcels on the map ([] when there are none), and
// `pinFeatureCount` how many parcels they stand for.
let pinOn = false;
let pinPoints = [];
let pinFeatureCount = 0;

// "Dimensions: On" — label every side of the result parcels with its length
// in feet (lib/parcelDimensions.js), in place of measuring each lot by hand.
// A display preference like numberingOn, so it carries across searches. The
// grid's Sides / Perimeter columns are computed regardless of this switch.
let dimsOn = false;

// Number in the order the rolls were TYPED, rather than by muni + roll #
// (the "Entry order" checkbox beside "Number parcels"). Opt-in, and only
// offered when the result set came from an explicit Roll # list — see
// enteredRollOrder below.
let numberingEntryOrder = false;

// Roll → position in the Roll # field, captured at search time.
// `Map<canonicalRoll, rollIndex>`; null whenever the current result set
// didn't come from a typed roll list, which is what hides the checkbox.
//
// One position per roll: every roll typed into the field is its own parcel,
// whichever separator sits between them, so each consumes its own number.
let enteredRollOrder = null;

// Has a search (or an import) put results on the map this session? Gates the
// click-a-municipality picker: Jason's rule is that pointing at the map picks
// a muni only BEFORE any search has run, and Clear is what re-arms it. Clear
// reloads the page, so nothing has to reset this by hand.
let searchHasRun = false;

// The muni picker's handle, so disarmSearchPicker() can reach it.
let muniPicker = null;

/**
 * Trip the "a search has run" gate and drop the picker's hover state in the
 * same breath.
 *
 * The gate alone isn't enough: the hover tint and pointer cursor are cleared
 * by the layer's own mousemove/mouseleave handlers, and neither fires if the
 * search was started without the mouse leaving the map — Enter in the Roll #
 * field with the cursor parked over a municipality, say. That left a
 * municipality lit up and looking clickable when it no longer was.
 */
function disarmSearchPicker() {
  searchHasRun = true;
  muniPicker?.refresh();
}

const SORT_KEYS = {
  // Map # — the stable 1..N callout number (muni then Roll #). Sorting
  // this column returns the grid to the map's numbering order.
  seq:     (r) => finiteOrNeg(r.parcel.properties._seq),
  roll:    (r) => strKey(r.parcel.properties.Roll_No_Txt),
  // Muni # is the MAO authority code (e.g. 600 for RM of Headingley).
  // Numeric sort so 600 lines up between 500 and 700, not between 6
  // and 7 as a string sort would put it.
  municode: (r) => finiteOrNeg(muniNoFromProps(r.parcel.properties)),
  muniname: (r) => strKey(muniNameFromProps(r.parcel.properties)),
  address: (r) => strKey(r.parcel.properties.Property_Address),
  legal:   (r) => strKey(legalDisplay(r.parcel.properties)),
  title:   (r) => strKey(r.parcel.properties._certificatesOfTitle),
  zone1:   (r) => strKey(r.zoning[0]?.feature.properties.ZONE),
  // Sort on the DISPLAYED (normalized) type, so the typo'd polygons sort
  // with their own category rather than into a group of one.
  zonecat: (r) => strKey(
    r.zoning.length ? zoneCategoryLabel(r.zoning[0]?.feature.properties.ZONE_CATEGORY) : '',
  ),
  zone1pct:(r) => finiteOrNeg(r.zoning[0]?.ratio),
  zone2:   (r) => strKey(r.zoning[1]?.feature.properties.ZONE),
  zbl:     (r) => strKey(bylawCellText(r.zoning[0]?.feature.properties, 'ZBL')),
  dev1:    (r) => strKey(r.devPlan[0]?.feature.properties.DES_NAME),
  dpbylaw: (r) => strKey(bylawCellText(r.devPlan[0]?.feature.properties, 'DP_BYLAW')),
  // Sort by MASC rating (A best → J worst). Empty cells go last.
  soil:     (r) => strKey(r.parcel.properties._soilRating),
  riskarea: (r) => finiteOrNeg(r.parcel.properties._soilRiskArea),
  // Tile drainage sorts by coverage share, so the most heavily tiled
  // parcels group at one end. Parcels with a licensed area but no usable
  // ratio still beat parcels with none; both beat "never checked".
  tile:     (r) => {
    const hit = r.parcel.properties._tileDrainage;
    if (!hit) return -1;
    return Number.isFinite(hit.ratio) ? hit.ratio : 0;
  },
  // Irrigation is a yes/no — the column only reports licensed points of
  // use — so this just groups the Yes rows together. Coverage share is a
  // stable tiebreak and nothing more; it is deliberately never shown,
  // because the polygon is a survey quarter (see irrigationCell).
  irrigation: (r) => {
    const hit = r.parcel.properties._irrigation;
    if (!hit) return -1;
    return Number.isFinite(hit.ratio) ? hit.ratio : 0;
  },
  // CLI capability + Soil Type sort by the dominant soil's
  // AGRI_CAP / SOILNAME from the stamped composition. Empty
  // composition (no Soil Survey / CLI overlay loaded) sorts last
  // via the ￿ sentinel in strKey.
  clicls:   (r) => strKey(dominantCliLabel(r.parcel.properties)),
  soiltype: (r) => strKey(dominantSoilTypeLabel(r.parcel.properties)),
  // Slope sorts by steepness rank, not by its label or raw code — see
  // slopeSortRank. The cell shows a RANGE, so the key is its steepest
  // class: that's the limiting factor for farmability and it's a bound
  // the user can actually see in the cell. Ascending is flattest-first,
  // with the unloaded cells last. Falls back to the dominant soil's
  // class when no component carries a real slope.
  slope:    (r) => {
    const range = parcelSlopeRange(r.parcel.properties);
    if (!range) return slopeSortRank(dominantSlopeCode(r.parcel.properties));
    // Flattest bound breaks ties on the steepest class, so two parcels
    // that both top out at 45% order by how much gentler ground they
    // have rather than by whatever the previous sort left behind. min
    // tops out at 100, so /1000 always stays inside one rank step.
    return slopeSortRank(range.steepestCode) + range.min / 1000;
  },
  // Land cover sorts by the dominant bucket's label; Cult % sorts on
  // the numeric cultivated fraction. Both read the HEADLINE source
  // (headlineCover: the crop-inventory mix where present, else the Land
  // Cover Register), so the sort matches what the cell shows; parcels
  // without either sort last (strKey sentinel / finiteOrNeg -1).
  landcover: (r) => strKey(dominantBucket(headlineCover(r.parcel.properties._landfacts, r.parcel.properties._landCover, r.parcel.properties._acres)?.lc)?.label),
  cultpct:   (r) => finiteOrNeg(cultFraction(headlineCover(r.parcel.properties._landfacts, r.parcel.properties._landCover, r.parcel.properties._acres)?.lc)),
  // Water sorts by class severity (Direct first, then Waterfront, Reserve,
  // Road Separated, Corridor Blocked, Unconfirmed), so the frontage parcels
  // group together at the top rather than being scattered alphabetically by
  // water-body name. Unstamped parcels rank last.
  water:     (r) => waterSortRank(r.parcel.properties._water),
  changes: (r) => strKey(formatChanges(r)),
  du:      (r) => finiteOrNeg(r.parcel.properties.Dwelling_Units),
  // Roll Frontage/Area holds two incommensurable things — areas in acres and
  // widths in feet — so a plain numeric sort would interleave 110 feet with
  // 110 acres as though they ranked against each other. Sort by unit first so
  // like groups with like, then numerically inside each group (zero-padded so
  // the string compare orders 9 before 80). Blank rolls sort last via strKey.
  rollsize: (r) => {
    const raw = String(r.parcel.properties.Frontage_or_Area ?? '').trim();
    const m = raw.match(/^([0-9]+(?:\.[0-9]+)?)\s*([A-Za-z]*)/);
    if (!m) return strKey(raw);
    const unit = (m[2] || 'zz').toLowerCase();
    return `${unit}:${Number(m[1]).toFixed(3).padStart(14, '0')}`;
  },
  // Sort on the figure the cell SHOWS — the sale-resolved size on a sales row
  // (lib/saleSize.js), today's acreage everywhere else. Sorting by today's
  // acreage while displaying the at-sale one would shuffle the column out of
  // order for exactly the subdivided parcels this path exists to get right.
  acres:   (r) => finiteOrNeg(rowSizeAcres(r.parcel.properties || {}, parcelAcres(r.parcel))),
  sf:      (r) => finiteOrNeg(rowSizeAcres(r.parcel.properties || {}, parcelAcres(r.parcel))),
  // Sides sorts by perimeter too: a list of lengths has no natural order of
  // its own, and perimeter is the one number that grows with the lot.
  sides:   (r) => finiteOrNeg(rowDimensions(r)?.perimeterFt),
  perim:   (r) => finiteOrNeg(rowDimensions(r)?.perimeterFt),
  // Walkscore column is just a link — sort by whether we have an address
  // to send to walkscore.com (rows without an address sort last).
  walk:    (r) => strKey(r.parcel.properties.Property_Address),
  // Flood column sorts by zone severity, coverage breaking ties inside a
  // zone (lib/flood.js). It used to sort on whether the row could deep-link
  // at all, which was the only thing the cell knew back when it was a bare
  // link; now the cell carries the verdict, so the sort orders by it —
  // statutory encumbrance first, unstamped rows last.
  flood:   (r) => floodSortRank(r.parcel.properties._flood),
  // Land facts — most-cropped first (share of observed years), unstamped last.
  landfacts: (r) => landfactsSortRank(r.parcel.properties._landfacts),
  // MF new construction — most recent on the roll first, unit count breaking
  // ties within a year, unstamped rows last.
  mfnb:    (r) => mfnbSortRank(r.parcel.properties._mfnb),
  // Condo developments — typed ahead of untyped, then most recent, then largest.
  condodev: (r) => condoSortRank(r.parcel.properties._condoDev),
  streetview: (r) => strKey(r.parcel.geometry ? '1' : ''),
  value:   (r) => finiteOrNeg(parseTotalValue(r.parcel.properties.Total_Value)),
  perdu:   (r) => finiteOrNeg(assessmentPerDu(parseTotalValue(r.parcel.properties.Total_Value), r.parcel.properties.Dwelling_Units)),
  report:  (r) => strKey(r.parcel.properties.Asmt_Rpt_Url),
  // Sale Date sorts on the PARSED instant, not the displayed string. The
  // cell renders MAO's `DD-Mmm-YY` form, so a string sort ordered by day
  // of month and then by month NAME alphabetically — Apr before Aug before
  // Dec, with the year ignored entirely. See lib/saleDate.js.
  saledate:    (r) => saleDateSortKey(r.parcel.properties._saleDate),
  saleprice:   (r) => finiteOrNeg(parseTotalValue(r.parcel.properties._salePrice)),
  primaryprop: (r) => strKey(r.parcel.properties._primaryProperty),
  saletype:    (r) => strKey(r.parcel.properties._saleTypeGroup),
  groupsize:    (r) => finiteOrNeg(r.parcel.properties._saleGroupSize),
  grouppricelot:(r) => finiteOrNeg(r.parcel.properties._saleGroupPpl),
  grouppriceac: (r) => finiteOrNeg(r.parcel.properties._saleGroupPpa),
  // Sorts on the raw total even when the cell renders an em-dash for an
  // incomplete group — a partial total is still the right sort position, and
  // parking those rows at the bottom would hide the biggest assemblies, which
  // are exactly the ones most likely to have a member missing its area.
  // Boundary sorts most-changed first, so the rows whose acreage cannot be
  // trusted rise to the top rather than scattering through the set.
  boundary:     (r) => boundaryTrustRank(r.parcel.properties._geomTrust),
  outline:      (r) => Number(r.parcel.properties._histRank ?? 9),
  condo:        (r) => condoSortKey(r.parcel.properties._condoPlan, r.parcel.properties._condoUnits),
  groupacres:   (r) => finiteOrNeg(r.parcel.properties._saleGroupTotalAcres),
  // Group SF is Group Acres × 43,560, so it sorts on the same underlying
  // total — the multiplier is positive and constant, so the ordering is
  // identical and converting first would only add rounding.
  groupsf:      (r) => finiteOrNeg(r.parcel.properties._saleGroupTotalAcres),
  grouppricesf: (r) => finiteOrNeg(r.parcel.properties._saleGroupPpsf),
  grouppriceff: (r) => finiteOrNeg(r.parcel.properties._saleGroupPpff),
  saletoasmt:   (r) => finiteOrNeg(r.parcel.properties._saleGroupSaleToAsmt),
  subjdist:     (r) => finiteOrNeg(r.parcel.properties._distanceKm),
  asmtland:     (r) => finiteOrNeg(r.parcel.properties._asmtLand),
  asmtbldg:     (r) => finiteOrNeg(r.parcel.properties._asmtBuildings),
  asmtpct:      (r) => finiteOrNeg(r.parcel.properties._asmtPctBldg),
  asmtyear:     (r) => finiteOrNeg(r.parcel.properties._asmtYear),
};

function strKey(v) {
  return (v == null || v === '') ? '￿' : String(v).toLowerCase();
}
function finiteOrNeg(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : -Infinity;
}

/**
 * Roll-number display form. Manitoba ROLL_ENTRY stores Roll_No_Txt
 * as <digits>.<3-digit-sub>; the .000 sub is the most common form
 * and visually noisy, so we strip it for display only — actual
 * search/comparison logic continues to use the raw Roll_No_Txt and
 * the canonicalRoll() helper. Sub-rolls like .010 or .500 are kept
 * since those carry information.
 */
function displayRoll(raw) {
  if (raw == null) return '';
  const s = String(raw);
  return s.endsWith('.000') ? s.slice(0, -4) : s;
}

/**
 * Extract the MAO muni code (the integer prefix in the Municipality
 * field) from a parcel's properties. Returns the number or null when
 * the field is missing / malformed.
 * Example: "600 - RM OF HEADINGLEY" → 600.
 */
function muniNoFromProps(props) {
  const m = String(props?.Municipality || '').match(/^\s*(\d+)\s*-/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Display name for the parcel's municipality, in Roll_Entry's
 * name-first format: "HEADINGLEY (RM)". Preferred over the
 * "RM OF HEADINGLEY" half of the Municipality field because it sorts
 * by place rather than by type prefix, and it echoes the search
 * dropdown, which is built from the same Muni_Name_With_Typ values
 * (Jason, 2026-08-17). Falls back to Municipality with its numeric
 * prefix stripped should a record arrive without the field.
 */
function muniNameFromProps(props) {
  const typ = String(props?.Muni_Name_With_Typ || '').trim();
  if (typ) return typ;
  const raw = String(props?.Municipality || '').trim();
  if (!raw) return null;
  return raw.replace(/^\s*\d+\s*-\s*/, '') || raw;
}

function sortRows(rows) {
  const { col, dir } = currentSort;
  const key = SORT_KEYS[col];
  if (!key) return rows;
  const mul = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    const aBlank = ka === '￿' || ka === -Infinity;
    const bBlank = kb === '￿' || kb === -Infinity;
    if (aBlank && bBlank) return 0;
    if (aBlank) return 1;
    if (bBlank) return -1;
    if (ka < kb) return -mul;
    if (ka > kb) return mul;
    return 0;
  });
}

function updateSortIndicators() {
  for (const th of document.querySelectorAll('#results th[data-col]')) {
    if (th.dataset.col === currentSort.col) {
      th.setAttribute('aria-sort', currentSort.dir === 'asc' ? 'ascending' : 'descending');
    } else {
      th.removeAttribute('aria-sort');
    }
  }
}

// ---------- Init ----------

const { map, ready: mapReady } = initMap($mapEl, {
  onFeatureClick: scrollToRow,
  onPlacePick: handlePlacePick,
  getMunis: muniSearchRows,
  onLocate: handleLocate,
});

// Kept parcels: sidebar tray, Keep beside Search, map outlines. After
// initMap, because the tray paints the kept outlines through mapReady.
let keepBtnPainter = null;
wireKeptParcels();

// "Use my location" (lib/locateControl.js) hands the GPS fix here once per
// press, after the map has settled on it. The phone use case is finding
// an address nearby, so: name the municipality under the fix and select
// it (the Assessment Parcels overlay is scoped to the dropdown), switch
// that overlay on so the parcel fabric and its civic labels draw around
// the dot, and peek the sheet so the map has the screen. Nothing opens.
async function handleLocate(lngLat) {
  // Sheet first: the boundary lookup and the overlay load take a moment,
  // and the map should be showing while they do.
  if (isPhone()) setSheetState('peek');
  const muni = await municipalityAt(lngLat);
  if (muni?.listName && $municipality) {
    const has = [...$municipality.options].some((o) => o.value === muni.listName);
    if (has && $municipality.value !== muni.listName) {
      $municipality.value = muni.listName;
      $municipality.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  if ($muniParcelsToggle && !$muniParcelsToggle.disabled
      && !$muniParcelsToggle.classList.contains('active')) {
    $muniParcelsToggle.click();
  }
}
if (import.meta.env?.DEV) window.__handleLocate = handleLocate;   // dev-only handle for driving it without GPS
if (import.meta.env?.DEV) window.__map = map;   // dev-only handle for debugging

// Hide-map toggle. Collapses the map-pane via the .map-collapsed
// class on the workspace so the results table claims the full
// workspace. The user's choice persists to localStorage so a
// refresh keeps it consistent. mapReady gates the map.resize()
// call when the map is restored so MapLibre recomputes its canvas.
const MAP_HIDE_KEY = 'mbps_map_collapsed_v1';
const MAP_EXPAND_KEY = 'mbps_map_expanded_v1';
const $workspaceEl = document.getElementById('workspace');
const $mapToggleBtn = document.getElementById('map-toggle-btn');
const $mapToggleLabel = $mapToggleBtn?.querySelector('.map-toggle-label');
const $mapExpandBtn = document.getElementById('map-expand-btn');
const $mapExpandLabel = $mapExpandBtn?.querySelector('.map-expand-label');

function applyMapCollapsed(collapsed) {
  if (!$workspaceEl || !$mapToggleBtn) return;
  // Hide and Expand are mutually exclusive — hiding implicitly
  // un-expands so we don't leave the workspace carrying two
  // contradictory layout classes.
  if (collapsed && $workspaceEl.classList.contains('map-expanded')) {
    applyMapExpanded(false, { silent: true });
  }
  $workspaceEl.classList.toggle('map-collapsed', collapsed);
  $mapToggleBtn.setAttribute('aria-pressed', String(collapsed));
  if ($mapToggleLabel) $mapToggleLabel.textContent = collapsed ? 'Show Map' : 'Hide Map';
  if (!collapsed) {
    // Restoring the map: MapLibre needs to recompute its canvas
    // size now that the container is back in the layout.
    mapReady.then(() => map.resize());
  }
  try { localStorage.setItem(MAP_HIDE_KEY, collapsed ? '1' : '0'); } catch {}
}

function applyMapExpanded(expanded, { silent = false } = {}) {
  if (!$workspaceEl || !$mapExpandBtn) return;
  // Expand and Hide are mutually exclusive — expanding implicitly
  // un-hides so a refresh that restored both prefs from localStorage
  // doesn't render with the map both hidden AND expanded.
  if (expanded && $workspaceEl.classList.contains('map-collapsed')) {
    applyMapCollapsed(false);
  }
  $workspaceEl.classList.toggle('map-expanded', expanded);
  $mapExpandBtn.setAttribute('aria-pressed', String(expanded));
  if ($mapExpandLabel) $mapExpandLabel.textContent = expanded ? 'Restore Map' : 'Expand Map';
  // MapLibre needs to recompute its canvas size now that the
  // container's aspect-ratio + width-cap have changed.
  mapReady.then(() => map.resize());
  if (!silent) {
    try { localStorage.setItem(MAP_EXPAND_KEY, expanded ? '1' : '0'); } catch {}
  }
}

if ($mapToggleBtn) {
  $mapToggleBtn.addEventListener('click', () => {
    const next = !$workspaceEl.classList.contains('map-collapsed');
    applyMapCollapsed(next);
  });
  try {
    if (localStorage.getItem(MAP_HIDE_KEY) === '1') applyMapCollapsed(true);
  } catch {}
}

if ($mapExpandBtn) {
  $mapExpandBtn.addEventListener('click', () => {
    const next = !$workspaceEl.classList.contains('map-expanded');
    applyMapExpanded(next);
  });
  try {
    if (localStorage.getItem(MAP_EXPAND_KEY) === '1') applyMapExpanded(true);
  } catch {}
}

// Sidebar tabs. Restores the last-active tab from localStorage so a
// refresh keeps the user where they left off.
initSidebarTabs();
// Phone mode (body.phone below 768px). The map container changes size
// when the mode flips — full viewport on a phone, 16:9 pane on desktop —
// so MapLibre has to recompute its canvas each way. The Hide / Expand
// map preferences above still apply their classes; the body.phone CSS
// simply outranks them while the phone layout is on.
initPhoneMode({ onChange: () => { mapReady.then(() => map.resize()); } });
// Data Status dialog (top-bar button) — loads its data on first open.
initDataStatusDialog();

/**
 * Park the map-options toggles (Number parcels, Entry order) at the
 * right-hand end of the active tab's action row, beside its Clear
 * button.
 *
 * Both toggles apply to either kind of result, but there are two
 * action rows — Search + Clear on Property, Clear on Sales — and only
 * one of each toggle can exist, since a duplicated id is a broken
 * checkbox. So the row MOVES with the active tab rather than being
 * copied into both. That keeps a single source of truth for the
 * checked state: switching tabs mid-session carries the toggle's
 * state across with the element itself, no syncing required.
 */
function placeMapOptionsRow(tab) {
  const row = document.getElementById('numbering-row');
  if (!row) return;
  const panel = document.querySelector(`.sidebar-tab-panel[data-tab="${tab}"]`);
  const actionRow = panel?.querySelector(':scope > .action-row');
  if (actionRow && row.parentElement !== actionRow) actionRow.appendChild(row);
}
onTabChange(placeMapOptionsRow);
placeMapOptionsRow(getActiveTab());

// Roll # chip input. The hidden #roll input keeps holding the
// canonical comma-separated string, so existing $roll.value
// reads continue to work. Enter on an empty text input runs
// search (mirrors the legacy Enter-runs-search binding).
const $rollChip = document.querySelector('.chip-input[data-target="roll"]');
if ($rollChip) initChipInput($rollChip, { onEnterEmpty: () => runSearch() });

// Typing a roll # and tabbing out clears the civic-address row (Jason,
// 2026-10-06): a roll is the whole lookup, and a leftover street number or
// name would AND against it and return nothing. Only a freshly TYPED roll
// triggers it — tabbing through a field whose chips are already set leaves
// an address the user may have entered on purpose. `change` (not `input`)
// is what the URL-state writer listens for.
$rollChip?.querySelector('.chip-input-text')?.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || !e.target.value.trim()) return;
  for (const el of [$addressFrom, $addressTo, $addressStreet, $addressType, $addressDir]) {
    if (!el || !el.value) continue;
    el.value = '';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
});

// Roll Entry name→muni_no reconciler for the Import-List "Municipality
// (name)" column (the sales-export shape: "RM OF SPRINGFIELD" + roll).
// Injected into the import modal's resolver so the parser/resolver stay
// free of arcgis.js. Groups the requested rolls by normalized muni name,
// fires one searchParcels({municipality, roll}) per muni (the same path
// handleSalesUpload uses), then maps each matched feature back to its
// input line by canonical roll, emitting {muni_no, roll_no_txt}. Misses
// return a human reason so the unresolved drawer can explain them.
async function resolveMuniNamesForImport(rows) {
  const resolvedByLine = new Map();
  const unresolvedByLine = new Map();
  // The municipality dropdown holds Roll Entry's canonical
  // Muni_Name_With_Typ values — the names searchParcels matches on
  // exactly, and so the candidate list for the fuzzy reconciliation.
  const knownMunis = $municipality
    ? Array.from($municipality.options).map((o) => o.value).filter(Boolean)
    : [];

  // Bucket by candidate municipality; drop rows whose name or roll is bad.
  // A bare name that fits several municipalities ("MORRIS" — both a Town
  // and an RM) is queried against each, and the roll # decides.
  const byMuni = new Map();           // canonical muni name → [{ lineNo, roll }]
  const candidatesByLine = new Map(); // lineNo → canonical names being tried
  for (const r of rows || []) {
    let candidates = matchMuniNameCandidates(r.muniName, knownMunis);
    if (candidates.length === 0) {
      // Nothing matched — either the dropdown hasn't loaded yet or the
      // name isn't one Roll Entry publishes. Fall back to the strict
      // prefix/suffix conversion so a well-formed "RM OF X" still goes
      // out on its own, exactly as it did before fuzzy matching.
      const strict = normalizeMuniFromCsv(r.muniName);
      if (strict) candidates = [strict];
    }
    // MAO's Northern Affairs names (see northernMuniCandidates); several
    // candidates are queried and the roll # decides, as for MORRIS above.
    if (candidates.length === 0) candidates = northernMuniCandidates(r.muniName, knownMunis);
    if (candidates.length === 0) {
      unresolvedByLine.set(r.lineNo, `Municipality not recognised: "${r.muniName}"`);
      continue;
    }
    const roll = canonicalRoll(String(r.roll || ''));
    if (!roll) {
      unresolvedByLine.set(r.lineNo, 'Row has no usable roll #');
      continue;
    }
    candidatesByLine.set(r.lineNo, candidates);
    for (const muni of candidates) {
      if (!byMuni.has(muni)) byMuni.set(muni, []);
      byMuni.get(muni).push({ lineNo: r.lineNo, roll });
    }
  }

  // One live lookup per candidate muni. Hits and misses are collected per
  // line rather than written straight to the output maps — a row with two
  // candidates legitimately misses in one of them.
  const hitsByLine = new Map();   // lineNo → [{ muni, hit }]
  const missByLine = new Map();   // lineNo → first miss reason seen
  await Promise.all([...byMuni.entries()].map(async ([muni, recs]) => {
    const rollList = [...new Set(recs.map((r) => r.roll))].join(',');
    let fc = { features: [] };
    try {
      fc = await searchParcels({ municipality: muni, roll: rollList });
    } catch (err) {
      for (const r of recs) {
        if (!missByLine.has(r.lineNo)) missByLine.set(r.lineNo, `Lookup failed for ${muni}: ${err.message || err}`);
      }
      return;
    }
    // Index returned features by canonical Roll_No_Txt → {muni_no, roll}.
    const byRoll = new Map();
    for (const f of fc.features || []) {
      const key = parcelLegalKey(f.properties || {});
      const rtxt = f.properties?.Roll_No_Txt;
      if (!key || !rtxt) continue;
      byRoll.set(canonicalRoll(String(rtxt)), {
        muni_no: Number(key.split('|')[0]),
        roll_no_txt: String(rtxt),
      });
    }
    for (const r of recs) {
      const hit = byRoll.get(r.roll);
      if (hit) {
        if (!hitsByLine.has(r.lineNo)) hitsByLine.set(r.lineNo, []);
        hitsByLine.get(r.lineNo).push({ muni, hit });
      } else if (!missByLine.has(r.lineNo)) {
        missByLine.set(r.lineNo, `Roll ${displayRoll(r.roll)} not found in Roll Entry for ${muni}`);
      }
    }
  }));

  for (const [lineNo, candidates] of candidatesByLine) {
    const hits = hitsByLine.get(lineNo) || [];
    if (hits.length === 1) {
      resolvedByLine.set(lineNo, hits[0].hit);
    } else if (hits.length > 1) {
      // The roll exists in more than one municipality the bare name fits.
      // Genuinely ambiguous — say so rather than picking one.
      unresolvedByLine.set(
        lineNo,
        `Roll matches ${hits.length} municipalities (${hits.map((h) => h.muni).join(', ')}) — qualify the name or supply a Muni #`,
      );
    } else {
      unresolvedByLine.set(
        lineNo,
        missByLine.get(lineNo) || `Roll not found in ${candidates.join(' or ')}`,
      );
    }
  }

  return { resolvedByLine, unresolvedByLine };
}

// Build the "muni_no|roll_no_txt" → Site-label map from the resolver's
// output. Only entries whose import row carried a Site value are kept;
// returns null when the import had no Site column so runSearch skips the
// stamping pass and the numbering falls back to the auto 1..N sequence.
function buildListSiteKeyMap(resolved) {
  const map = new Map();
  for (const r of resolved || []) {
    if (r.site == null || String(r.site).trim() === '') continue;
    if (!Number.isFinite(Number(r.muniNo)) || !r.roll) continue;
    map.set(`${Number(r.muniNo)}|${String(r.roll)}`, String(r.site).trim());
  }
  return map.size > 0 ? map : null;
}

// Parcel-list import. The trigger link beside the roll chip opens a
// modal that lets the user paste / upload a cross-muni parcel list;
// the resolver returns parcelKeys ready for searchParcels. Stashed
// in listParcelKeys + surfaced as a pill above the action row so a
// subsequent Search uses the imported set instead of muni+roll.
const importModal = initParcelListImport({
  warmIndex: () => warmLegalIndex(),
  canonicalRoll,
  resolveMuniNames: resolveMuniNamesForImport,
  // A municipality selected for an earlier property search would be
  // ANDed with the resolved parcel keys by the live Roll Entry query,
  // silently dropping imported rows from every other municipality.
  // Clear it as soon as the import input is accepted (Next or Recent)
  // and use the normal change event so all municipality-dependent UI
  // state is reset exactly as if the user chose "Any municipality".
  onInputAccepted: () => {
    if (!$municipality.value) return;
    $municipality.value = '';
    $municipality.dispatchEvent(new Event('change', { bubbles: true }));
  },
  onResolved: ({ parcelKeys, resolved, unresolved, notices, stats }) => {
    if (!parcelKeys || parcelKeys.length === 0) {
      // Nothing usable — surface the failure inline and don't enter
      // list mode (the existing muni/roll inputs stay live).
      const reason = unresolved?.[0]?.reason
        || 'No rows could be resolved to a parcel.';
      setCount(`Import: 0 of ${stats?.total ?? 0} rows resolved — ${reason}`);
      listParcelKeys = null;
      listMatchedMunis = null;
      listUnresolvedRows = unresolved || [];
      listImportNotices = null;
      listSiteByKey = null;
      renderListPill();
      renderListUnresolvedDrawer();
      resetMascAndGridToggles();
      resetMuniParcelsToggle();
      return;
    }
    listParcelKeys = parcelKeys;
    listSource = 'import';
    listMatchedMunis = null;
    listUnresolvedRows = unresolved || [];
    listImportNotices = (notices && notices.length > 0) ? notices : null;
    listSiteByKey = buildListSiteKeyMap(resolved);
    renderListPill();
    renderListUnresolvedDrawer();
    // Auto-run the search so the imported list lands on the map +
    // table immediately — matches the sales-upload flow's behaviour.
    runSearch();
  },
});
document.getElementById('parcel-list-import-trigger')
  ?.addEventListener('click', () => importModal.open());
document.getElementById('parcel-list-pill-clear')
  ?.addEventListener('click', () => {
    listParcelKeys = null;
    listMatchedMunis = null;
    listUnresolvedRows = null;
    listImportNotices = null;
    listSiteByKey = null;
    renderListPill();
    renderListUnresolvedDrawer();
    resetMascAndGridToggles();
    // Drops the button back to disabled (the picker is still blank from
    // the import) and turns the fabric off, since its loadKey no longer
    // matches the now-empty scope.
    resetMuniParcelsToggle();
    clearRoutePlanner();
    setCount('Imported list cleared.');
  });

// Route planner — gated on list mode AND on the Mapbox token being
// configured. Without a token the trigger stays disabled with a
// tooltip telling the user how to enable it (matches the import-
// modal feature-degradation pattern).
const $routePlanTrigger = document.getElementById('route-plan-trigger');
if ($routePlanTrigger && !hasMapboxToken()) {
  $routePlanTrigger.disabled = true;
  $routePlanTrigger.title = 'Route planning needs a Mapbox token. Add VITE_MAPBOX_TOKEN to web/.env.local (see .env.example) and restart the dev server, or set it in your Vercel project env vars.';
}
$routePlanTrigger?.addEventListener('click', () => {
  // The generic planner routes EVERY loaded parcel. If a starred route
  // ran earlier, drop its stop filter and auto-start bookkeeping here —
  // otherwise this panel would silently keep routing only the starred
  // subset. The start point itself survives; only its "starred" framing
  // and exclusion go.
  routeStarredOnly = false;
  routeStartExcludeKey = null;
  routeStartLabel = null;
  openRoutePanel();
});
// Starred-comps one-click route. Same token gating as the trigger above.
const $routeStarredBtn = document.getElementById('route-starred');
if ($routeStarredBtn && !hasMapboxToken()) {
  $routeStarredBtn.title = 'Route planning needs a Mapbox token. Add VITE_MAPBOX_TOKEN to web/.env.local (see .env.example) and restart the dev server, or set it in your Vercel project env vars.';
}
$routeStarredBtn?.addEventListener('click', startStarredRoute);
document.getElementById('route-panel-close')
  ?.addEventListener('click', () => { hideRoutePanel(); });
document.getElementById('route-start-btn')
  ?.addEventListener('click', handleSetStart);
document.getElementById('route-calculate-btn')
  ?.addEventListener('click', handleCalculateRoute);
document.getElementById('route-recalc-btn')
  ?.addEventListener('click', handleCalculateRoute);
document.getElementById('route-print-btn')
  ?.addEventListener('click', handlePrintItinerary);
document.getElementById('route-checklist-btn')
  ?.addEventListener('click', handlePrintChecklist);
document.getElementById('route-roundtrip')
  ?.addEventListener('change', (e) => { routeRoundTrip = !!e.target.checked; });

// Info icons. Walks every .field and inserts an "i" button beside
// the existing .tip, then wires hover/click/focus to reveal the
// tip as a popover. Idempotent; safe to re-run if new fields are
// added later.
initInfoIcons();

// Phase 5 column-visibility gear + presets. Reads stored visibility
// from localStorage; falls back to the spec's default-visible set.
initColumns();

// Picking the Agricultural preset is a request for the ag DATA, not just
// the ag columns: CLI, Soil Type, Tile Drainage and Irrigation all need a
// load an ordinary search skips, so kick it off here rather than revealing
// four empty columns. Any other preset drops the water-rights latch again
// so later searches stop paying the WALLAS fetch — that's its off-switch.
// No-op when there's nothing to load or nothing in scope.
// The column preset last picked — what a job file records (2026-10-07), so
// reopening an Agricultural job re-runs the ag soil / water-rights load.
let lastColumnPreset = null;
onPresetApply((name) => {
  lastColumnPreset = name;
  const wasLatched = waterRightsWantedForGrid;
  waterRightsWantedForGrid = name === 'Agricultural';
  // Soil gets the same off-switch. Before this it had none: the stamp was
  // gated only on the soil FC being loaded, and that is cleared solely on a
  // MUNI change — so asking for soil once meant every later search in that
  // municipality paid the 30-60s join again, long after the user had moved
  // back to non-agricultural work. Most work is not agricultural (Jason,
  // 2026-08-20). The cached FC deliberately stays, so re-picking Agricultural
  // is instant, exactly as the water-rights latch above already does.
  soilStampWantedForGrid = name === 'Agricultural';
  if (name === 'Agricultural') {
    ensureAgriculturalGridData();
  } else if (wasLatched && currentRows.length > 0) {
    // Re-render so the .water-mode class drops with the latch. The data
    // stays stamped on the rows, so re-picking Agricultural is instant.
    renderTable(currentRows, { resetPage: false });
  }
});

// Phase 6 URL state — apply on boot, then re-encode the current
// form values on each input change so a copied URL reproduces the
// session. Sales-CSV state is omitted (uploaded files can't be
// encoded in a URL).
const URL_INPUT_BINDINGS = [
  { id: 'municipality',  key: 'muni',          event: 'change' },
  { id: 'roll',          key: 'roll',          event: 'change' },
  { id: 'address-from',  key: 'addressFrom',   event: 'change' },
  { id: 'address-to',    key: 'addressTo',     event: 'change' },
  { id: 'address-street', key: 'addressStreet', event: 'change' },
  { id: 'address-type',  key: 'addressType',   event: 'change' },
  { id: 'address-dir',   key: 'addressDir',    event: 'change' },
  { id: 'legal-text',    key: 'legalText',     event: 'change' },
  { id: 'lot',           key: 'lot',           event: 'change' },
  { id: 'block',         key: 'block',         event: 'change' },
  { id: 'plan',          key: 'plan',          event: 'change' },
  { id: 'condo-plan',    key: 'condoPlan',     event: 'change' },
  { id: 'condo-unit',    key: 'condoUnit',     event: 'change' },
  { id: 'parish',        key: 'parish',        event: 'change' },
  { id: 'parish-lot-type', key: 'parishLotType', event: 'change' },
  { id: 'parish-lot',    key: 'parishLot',     event: 'change' },
  { id: 'parish-plan',   key: 'parishPlan',    event: 'change' },
  { id: 'str-section',   key: 'strSection',    event: 'change' },
  { id: 'str-township',  key: 'strTownship',   event: 'change' },
  { id: 'str-range',     key: 'strRange',      event: 'change' },
  { id: 'str-dir',       key: 'strDir',        event: 'change' },
  { id: 'str-quarter',   key: 'strQuarter',    event: 'change' },
  { id: 'title',         key: 'title',         event: 'change' },
  { id: 'zone-category', key: 'zoneCategory',  event: 'change' },
  { id: 'changed-status', key: 'changedStatus', event: 'change' },
  { id: 'du-mode',       key: 'duMode',        event: 'change' },
  { id: 'du-min',        key: 'duMin',         event: 'change' },
  { id: 'vacant-threshold', key: 'vacantThreshold', event: 'change' },
];

function readCurrentUrlState() {
  const state = {};
  for (const b of URL_INPUT_BINDINGS) {
    const el = document.getElementById(b.id);
    if (!el) continue;
    const raw = el.value ?? '';
    if (raw === '' || raw == null) continue;
    if (b.key === 'duMin') {
      const n = parseInt(raw, 10);
      if (Number.isFinite(n)) state[b.key] = n;
    } else if (b.key === 'vacantThreshold') {
      const n = parseFloat(raw);
      if (Number.isFinite(n)) state[b.key] = n;
    } else {
      state[b.key] = raw;
    }
  }
  if (state.addressStreet && exactStreetPick(document.getElementById('address-street'))) {
    state.addressStreetExact = '1';
  }
  // Tab + selected parcel come from non-input state.
  try {
    const stored = localStorage.getItem('mbps_sidebar_tab_v1');
    if (stored === 'property' || stored === 'sales') state.tab = stored;
  } catch {}
  if (selectedParcelRow?.parcel?.properties?.Roll_No_Txt) {
    state.selectedRoll = selectedParcelRow.parcel.properties.Roll_No_Txt;
  }

  // View state — only carry these into the URL when they differ from
  // the defaults so a fresh session produces a clean URL.
  if (currentSort && currentSort.col && (currentSort.col !== 'roll' || currentSort.dir !== 'asc')) {
    state.sort = { col: currentSort.col, dir: currentSort.dir };
  }
  if (currentPage > 0) state.page = currentPage + 1;  // 1-based in the URL
  const pressedOverlays = [];
  for (const btn of document.querySelectorAll('button.overlay-btn[id$="-toggle"]')) {
    // Binary-toggle only: tri-state secondary modes (aria-pressed="mixed")
    // are deliberately NOT round-tripped — see SCHEMA.overlays comment.
    if (btn.getAttribute('aria-pressed') === 'true') {
      pressedOverlays.push(btn.id.replace(/-toggle$/, ''));
    }
  }
  if (pressedOverlays.length > 0) state.overlays = pressedOverlays;
  // Segmented pills. Read generically off the DOM — every pill marks its
  // selected segment with aria-pressed, the same contract the overlay
  // buttons use — so a pill added later round-trips without touching this.
  // The default segment is skipped so an untouched session still produces a
  // clean URL.
  //
  // "Default" means the state the PAGE LOADS IN, which is usually the first
  // segment but is not the same thing. Nominal sales loads on Exclude while
  // Include is still segment one, and assuming first-means-default there
  // would drop `include` from the URL — so a link shared by someone who had
  // deliberately turned the filter OFF would come back with it ON, filtering
  // comps out of a set the recipient never asked to filter. Silent, and
  // exactly the shape of the shared-link bug the restore path opposite was
  // written to fix. A segment marks itself with `data-default` when it is
  // not the first; everything else keeps the old behaviour untouched.
  const pills = {};
  for (const pill of document.querySelectorAll('[data-pill]')) {
    const name = pill.dataset.pill;
    const segments = [...pill.querySelectorAll('[data-mode]')];
    if (!name || segments.length === 0) continue;
    const selected = segments.find((s) => s.getAttribute('aria-pressed') === 'true');
    if (!selected) continue;
    const mode = selected.dataset.mode;
    const defaultSeg = segments.find((s) => s.hasAttribute('data-default')) || segments[0];
    if (!mode || mode === defaultSeg.dataset.mode) continue;   // default
    pills[name] = mode;
  }
  if (Object.keys(pills).length > 0) state.pills = pills;
  return state;
}

function writeUrlStateToHistory() {
  try {
    const state = readCurrentUrlState();
    const qs = encodeState(state);
    const url = qs ? `${location.pathname}?${qs}` : location.pathname;
    history.replaceState(null, '', url);
  } catch (err) {
    console.warn('writeUrlStateToHistory failed (non-fatal):', err);
  }
}

function applyUrlStateToInputs(state) {
  for (const b of URL_INPUT_BINDINGS) {
    if (!(b.key in state)) continue;
    const el = document.getElementById(b.id);
    if (!el) continue;
    el.value = String(state[b.key]);
    // The Roll # input is a hidden <input> backing a chip-input UI
    // (initChipInput in lib/chipInput.js). Its `values` array is
    // captured in a closure at init time, so a plain `el.value = …`
    // assignment updates the DOM but not the chip layer — meaning
    // a shared URL like `?r=442950` would leave the roll field
    // visually empty. The reseed event tells the chip layer to
    // re-read the hidden value and re-render. Plain (non-chip)
    // inputs have no listener for this event, so it's a no-op
    // there.
    el.dispatchEvent(new CustomEvent('chip-input:reseed', { bubbles: true }));
  }
  if (state.addressStreetExact && state.addressStreet) {
    const $street = document.getElementById('address-street');
    if ($street) $street.dataset.exactStreet = String(state.addressStreet);
  }
  if (state.tab && (state.tab === 'property' || state.tab === 'sales')) {
    try { setActiveTab(state.tab, { skipFocus: true }); } catch {}
  }
  // Restore sort + page — the next renderTable picks both up from
  // module state. SORT_KEYS owns the allowed col allowlist; an unknown
  // col falls through to the default order at render time.
  if (state.sort && state.sort.col && SORT_KEYS[state.sort.col]) {
    currentSort = { col: state.sort.col, dir: state.sort.dir === 'desc' ? 'desc' : 'asc' };
    updateSortIndicators();
  }
  if (Number.isInteger(state.page) && state.page >= 1) {
    currentPage = state.page - 1;  // back to 0-based
  }
  // A shared URL can arrive with advanced criteria already filled in,
  // and none of the assignments above fire an event — badge the group
  // so the restored filters are visible while it's still collapsed.
  renderAdvancedFilterBadge();
}

// Restore overlays only after their click handlers are registered. Keeping
// this separate from applyUrlStateToInputs avoids silently dropping every
// overlay from a shared URL during initial module setup.
function restoreUrlOverlays(state) {
  if (Array.isArray(state.overlays) && state.overlays.length > 0) {
    for (const code of state.overlays) {
      const btn = document.getElementById(`${code}-toggle`);
      if (!btn || btn.disabled) continue;
      if (btn.getAttribute('aria-pressed') !== 'true') btn.click();
    }
  }
  // Pills are restored by CLICKING the segment rather than setting the
  // backing checkboxes directly: the click path is what fires the change
  // handlers the filters actually listen to (the water re-search, the WALLAS
  // roll pre-filter, the numbering sort). Setting state silently would leave
  // the pill looking right and filtering nothing — which is the same shape as
  // the shared-link bug this exists to fix.
  if (state.pills && typeof state.pills === 'object') {
    for (const [name, mode] of Object.entries(state.pills)) {
      const pill = document.querySelector(`[data-pill="${CSS.escape(name)}"]`);
      if (!pill) continue;   // a pill this build doesn't have; ignore quietly
      const seg = pill.querySelector(`[data-mode="${CSS.escape(mode)}"]`);
      if (!seg || seg.disabled) continue;
      if (seg.getAttribute('aria-pressed') !== 'true') seg.click();
    }
  }
}

// Wire input listeners. Throttled via requestAnimationFrame so a
// rapid sequence of edits coalesces into one history.replaceState.
let urlWritePending = false;
function queueUrlWrite() {
  if (urlWritePending) return;
  urlWritePending = true;
  requestAnimationFrame(() => {
    urlWritePending = false;
    writeUrlStateToHistory();
  });
}
for (const b of URL_INPUT_BINDINGS) {
  const el = document.getElementById(b.id);
  if (!el) continue;
  el.addEventListener(b.event, queueUrlWrite);
  if (el.tagName === 'INPUT') el.addEventListener('input', queueUrlWrite);
}

// Phase 7 keyboard shortcuts. Cmd/Ctrl-K focuses the active tab's
// primary input (matches the well-known shortcut of every modern
// search bar). Esc clears the focused input. Enter on a search
// input runs the search (already wired further up).
document.addEventListener('keydown', (e) => {
  // Cmd/Ctrl-K: focus the primary search input on the active tab.
  if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault();
    setActiveTab(getActiveTabName(), { skipFocus: false });
    return;
  }
  // Alt+C: copy the current map view to the clipboard, no panel. e.code so
  // a non-QWERTY layout still finds it; skipped while a dialog is open.
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyC'
      && !document.querySelector('dialog[open]')) {
    e.preventDefault();
    copyMapToClipboard();
    return;
  }
  // Esc: clear the currently-focused text-like input.
  if (e.key === 'Escape') {
    const el = document.activeElement;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.value) {
      const tag = el.type;
      if (tag === 'text' || tag === 'search' || tag === 'number' || tag === 'tel' || tag === 'email' || tag === 'url') {
        el.value = '';
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  }
});

// Local helper to read the active tab from localStorage (the
// canonical store the tabs module writes to).
function getActiveTabName() {
  try {
    const v = localStorage.getItem('mbps_sidebar_tab_v1');
    if (v === 'property' || v === 'sales') return v;
  } catch {}
  return 'property';
}

// Initial decode + apply. The muni dropdown loads asynchronously, so
// re-apply the URL's muni once its option appears in the select.
const initialUrlState = decodeState(location.search);
applyUrlStateToInputs(initialUrlState);

if (initialUrlState.muni) {
  let attempts = 0;
  const targetMuni = initialUrlState.muni;
  const pollId = setInterval(() => {
    attempts += 1;
    const hasOption = Array.from($municipality.options).some((o) => o.value === targetMuni);
    if (hasOption) {
      clearInterval(pollId);
      $municipality.value = targetMuni;
      $municipality.dispatchEvent(new Event('change', { bubbles: true }));
      // Municipality-scoped overlays start disabled. The change handler
      // enables them synchronously, then this retry activates any that the
      // initial province-wide restoration correctly skipped.
      setTimeout(() => restoreUrlOverlays(initialUrlState), 0);
    } else if (attempts > 80) {
      // ~16 s; the muni list is finite and cached, so this is
      // generous. Stop polling if it never arrives.
      clearInterval(pollId);
    }
  }, 200);
}

setExportEnabled(false);
updateSortIndicators();

$search.addEventListener('click', runSearch);
$clear.addEventListener('click', clearAll);
// The button also empties Additional Searches; clearRollAddress() on its own
// (Show all kept) leaves that group alone.
$clearRollAddress?.addEventListener('click', () => {
  clearAdditionalSearches();
  clearRollAddress();
});

// The topbar title is the app's home button: everything Clear does, but
// always landing on Property Search. Clear keeps you on the tab you were
// on; the title is the way back to the start. setActiveTab writes the
// remembered tab, so clearAll's reload comes back on Property Search.
const $topbarHome = document.getElementById('topbar-home');
function goHome() {
  setActiveTab('property', { skipFocus: true });
  clearAll();
}
$topbarHome?.addEventListener('click', goHome);
$topbarHome?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goHome(); }
});
$export.addEventListener('click', exportCsv);

// Sales-CSV upload — Phase 3 wires the dropzone (click + drag/drop)
// instead of the previous button. The hidden <input type="file">
// keeps its id so the change event handler is unchanged. See
// handleSalesUpload() for the parse + per-muni Roll # lookup +
// table/map rendering pipeline.
const $salesDropzone    = document.getElementById('sales-dropzone');
const $salesUploadInput = document.getElementById('sales-upload-input');

async function runSalesUploadFromFile(file) {
  if (!file) return;
  try {
    await handleSalesUpload(file);
    // Switching to the Sales tab on success exposes the filters
    // that just lit up via body.sales-mode, regardless of which
    // tab the user was on when they dropped the file.
    setActiveTab('sales', { skipFocus: true });
  } catch (err) {
    console.error('Sales upload failed', err);
    setCount(`Sales upload failed: ${err.message}`);
  }
}

if ($salesDropzone && $salesUploadInput) {
  $salesDropzone.addEventListener('click', (e) => {
    // Don't re-open the picker if the click landed on the hidden
    // <input> propagating its synthetic event after a file pick.
    if (e.target === $salesUploadInput) return;
    $salesUploadInput.click();
  });
  $salesDropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      $salesUploadInput.click();
    }
  });
  $salesUploadInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { await runSalesUploadFromFile(file); }
    finally { e.target.value = ''; }
  });

  // Drag-and-drop. The drag-over class lights up the dropzone
  // border. dragenter/leave have to be counted (children fire
  // their own enter/leave on hover) so we keep a depth counter.
  let dragDepth = 0;
  const onDragEnter = (e) => {
    e.preventDefault();
    dragDepth += 1;
    $salesDropzone.classList.add('drag-over');
  };
  const onDragLeave = () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) $salesDropzone.classList.remove('drag-over');
  };
  const onDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const onDrop = async (e) => {
    e.preventDefault();
    dragDepth = 0;
    $salesDropzone.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file) await runSalesUploadFromFile(file);
  };
  $salesDropzone.addEventListener('dragenter', onDragEnter);
  $salesDropzone.addEventListener('dragleave', onDragLeave);
  $salesDropzone.addEventListener('dragover', onDragOver);
  $salesDropzone.addEventListener('drop', onDrop);
}

// "Paste data…" modal — the copy-paste alternative to the dropzone.
// onSubmit feeds the pasted/loaded text through the same pipeline as a
// file upload: handleSalesUpload (which caches it under the synthesized
// name for the Recent picker) then a hop to the Sales tab on success.
const salesImportModal = initSalesPasteImport({
  onSubmit: async ({ name, text }) => {
    try {
      await handleSalesUpload({ name, text });
      setActiveTab('sales', { skipFocus: true });
    } catch (err) {
      console.error('Sales paste load failed', err);
      setCount(`Sales load failed: ${err.message}`);
    }
  },
});

// MAO sales database — the locally-imported archive used as a source, instead
// of uploading a CSV every time. It hands us the same { name, text } shape the
// paste and Recent-uploads paths already produce, so everything downstream
// (parse, roll lookup, enrichment, charts) is unchanged. The archive lives only
// in this browser and is never uploaded — see lib/salesStore.js for why.
/*
 * Live municipality narrowing for the Sales Analysis grid.
 *
 * The municipality checkboxes are a SEARCH input: Search reads the chosen
 * shards out of the archive and fetches parcel geometry for every sale it
 * finds. So ticking a municipality that was not loaded cannot be instant -
 * the rows genuinely are not in memory, and the "hit Search to refresh"
 * banner still owns that direction.
 *
 * UNTICKING one is different. Those rows ARE in memory, and removing them is
 * pure narrowing - no fetch, no archive read, nothing to wait for. It is the
 * same kind of operation as every other filter on this tab, so it goes through
 * the same path: refilterCsvIfActive() re-renders the grid, re-narrows the map
 * highlight and repaints the count line.
 *
 * `salesMuniSelection` is the panel's effective selection (explicit picks plus
 * any adjacency additions - the same set Search would load). `salesMuniLoaded`
 * is what the last Search actually put in the table. The narrowing applies
 * ONLY where the selection is a strict subset of what was loaded, which is
 * what keeps the two directions honest: untick and the grid follows
 * immediately; tick and nothing is hidden, because hiding is not the problem
 * there - the missing data is, and only a Search can fix that.
 */
let salesMuniSelection = null;   // Set<string> of muni_no, or null before any pick
let salesMuniLoaded = null;      // Set<string> the last Search actually loaded

/** The muni_no on a parcel row, as the string the picker keys on. */
function rowMuniNo(row) {
  const no = muniNoFromProps(row?.parcel?.properties || {});
  return no == null ? null : String(no);
}

/**
 * The set to narrow the grid to, or null for "do not narrow".
 *
 * Null whenever the selection is not a strict subset of what was loaded: no
 * selection yet, nothing loaded yet, or the user has ticked something new -
 * where the honest answer is the staleness banner, not a hidden row.
 */
function salesMuniNarrowSet() {
  if (!salesMuniSelection || !salesMuniLoaded || !salesMuniLoaded.size) return null;
  for (const no of salesMuniSelection) if (!salesMuniLoaded.has(no)) return null;
  // Unticking the LAST municipality empties the grid rather than snapping
  // every row back. Same rule either way - show the ticked municipalities -
  // and re-ticking is instant, so an empty grid is never a dead end.
  return salesMuniSelection.size < salesMuniLoaded.size ? salesMuniSelection : null;
}

// The Search form's shared window — the date range and the Sale Price pair —
// read by both search panels and by the form's saved searches.
const salesDateWindow = () => ({
  from: ($saleDateFrom?.value || '').trim(),
  to:   ($saleDateTo?.value   || '').trim(),
});
const salesPriceWindow = () => ({
  min: ($salesPriceLow?.value  || '').trim(),
  max: ($salesPriceHigh?.value || '').trim(),
});

const salesDbPanel = initSalesDbPanel({
  setStatus: setSalesPanelStatus,
  // Shade the municipalities the current selection would load. Two tints:
  // explicit picks solid, adjacency-derived ones weaker — the same
  // distinction the checkbox list draws, so map and list never disagree.
  onSelectionChange: (effective, picked) => {
    // Unticking a loaded municipality narrows the grid immediately; see
    // salesMuniNarrowSet() for why ticking a new one deliberately does not.
    salesMuniSelection = new Set([...effective].map(String));
    refilterCsvIfActive();
    mapReady.then(async () => {
      try {
        await showMuniLayer(map, await listShardKeys());
        paintMuniSelection(map, effective, picked);
        fitToSelection(map, effective);
      } catch (err) { console.warn('municipality layer', err); }
    });
  },
  // The sidebar's date range doubles as the LOAD window: sales outside it
  // are never read out of the archive, so they are never parsed and never
  // trigger a parcel-geometry fetch. The shards are written newest-first,
  // so this is a cheap early-exit scan rather than a full pass.
  getDateWindow: salesDateWindow,
  // Sale Price narrows the load the same way when it is set before Search
  // (Jason, 2026-10-22). The sidebar filter still applies afterwards, so the
  // two can never disagree.
  getPriceWindow: salesPriceWindow,
  getTypes: () => salesTypeFilter.getSelected(),
  // Fired once a Search is committed (after the no-date-range confirm) and
  // before anything is read. Drops the previous result set so a search that
  // finds nothing — or fails — can never leave the last one on screen
  // pretending to be the answer. See clearSalesResults.
  onSearchStart: clearSalesResults,
  onLoad: loadSalesDbPayload,
});

/**
 * Hand a sales-database CSV (municipality or province-wide load) to the
 * same pipeline an upload takes. Resolves to `{ warning }` — a failed parcel
 * lookup, or '' — which the panels lead their "Loaded N sales" line with.
 */
/**
 * Status line for the sales-database panels. Their closing "Loaded 1,024 of
 * 3,893 sales …" is written AFTER the upload has run the sidebar filters, so
 * on its own it replaced refilterCsvIfActive's "N of M shown (filtered)" and
 * a Street filter left the table at a handful of rows under a line claiming
 * 1,024 (Jason, 2026-11-23, Headingley / ROCKALL RD). When the table is
 * narrower than the load, lead with what is actually shown and why.
 */
function setSalesPanelStatus(msg) {
  const total = csvFullRows?.length || 0;
  if (total && currentRows.length !== total) {
    const chips = renderSalesFiltersBadge();
    const af = chips.length ? ` (⚠ ${salesFilterChipText(chips)})` : '';
    setCount(`${currentRows.length.toLocaleString()} of ${total.toLocaleString()} loaded sales plotted (filtered)${af} · ${msg}`);
    return;
  }
  setCount(msg);
}

async function loadSalesDbPayload({ name, text, scope }) {
  try {
    await handleSalesUpload({ name, text });
    // The baseline the narrowing is measured against: what is in the table
    // now IS the loaded set, so unticking any of it can narrow and ticking
    // anything else cannot. A province-wide load was not chosen through the
    // municipality ticks at all, so those ticks must not narrow it — null
    // means "never narrow" (salesMuniNarrowSet).
    salesMuniLoaded = scope === 'province' ? null : new Set(salesMuniSelection || []);
    setActiveTab('sales', { skipFocus: true });
    return { warning: lastSalesLookupWarning };
  } catch (err) {
    console.error('Sales database load failed', err);
    setCount(`Sales load failed: ${err.message}`);
    return { warning: `Sales load failed: ${err.message}` };
  }
}

// Province-wide class search: the Search form's other "where". Same load
// path, and the same date range, sale price and sale type controls as the
// municipality side — so what it searched by IS what the table is filtered
// by, with nothing to copy across.
const salesProvincePanel = initSalesProvincePanel({
  setStatus: setSalesPanelStatus,
  onSearchStart: clearSalesResults,
  onLoad: loadSalesDbPayload,
  getDateWindow: salesDateWindow,
  getPriceWindow: salesPriceWindow,
  getTypes: () => salesTypeFilter.getSelected(),
});

// The form itself: the Municipalities / Whole province switch and the saved
// searches, which store the whole form in either mode.
initSalesSearchForm({
  dbPanel: salesDbPanel,
  provPanel: salesProvincePanel,
  typeFilter: salesTypeFilter,
  setStatus: setSalesPanelStatus,
  hasLoadedSales: () => csvFullRows != null,
  // Clear search takes the Refine results group with it.
  onClear: () => resetRefineResults(),
  getWindow: () => ({ ...salesDateWindow(), ...salesPriceWindow() }),
  // Fires 'input' on each box that changes, as typing would, so the table
  // filter, the date presets and both panels' counts all follow.
  applyWindow: ({ from, to, min, max }) => {
    const set = (el, v) => {
      if (!el || el.value === String(v ?? '')) return;
      el.value = String(v ?? '');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    set($saleDateFrom, from);
    set($saleDateTo, to);
    set($salesPriceLow, min);
    set($salesPriceHigh, max);
  },
});

// Municipal boundaries are a Sales-Analysis affordance: they answer "which
// areas am I about to load?". On the Property Search tab they would just be
// clutter over the parcels, so the layer follows the active tab.
//
// Clicking a municipality toggles it in the picker — toggleMuni ignores any
// municipality the archive does not hold, so a click on an un-scraped one is
// a no-op rather than a selection that fails at load time.
mapReady.then(() => {
  // contentAt lets the boundary picker defer to whatever is drawn on top of
  // it — the sale the user actually meant to click, or any overlay. map.js
  // owns the layer ids; muniLayer.js can't import it and stay node-loadable,
  // so the answer is passed in from here, where both are already in scope.
  wireMuniInteractions(map, (no) => salesDbPanel.toggleMuni?.(no), {
    contentAt: (point) => contentLayerOwnsPoint(map, point),
  });
  const syncMuniLayer = async (tab) => {
    try {
      if (tab === 'sales') await showMuniLayer(map, await listShardKeys());
      else hideMuniLayer(map);
    } catch (err) { console.warn('municipality layer', err); }
  };
  onTabChange(syncMuniLayer);
  syncMuniLayer(getActiveTab());
});

// The Property Search counterpart: click a municipality on the ALWAYS-ON
// grey boundary layer to set the dropdown, instead of hunting for it among
// ~180 names. Same gesture as the Sales tab, different target.
//
// Only armed before a search has run. Once results are on the map the
// boundaries sit under parcels, popups and overlays, and a click meant for
// one of those would silently re-scope the search and reset the overlay
// toggles — so the picker stands down until Clear reloads the page. It is
// also Property-Search-only, since the Sales tab has its own muni layer and
// its own meaning for a click.
mapReady.then(() => {
  muniPicker = wireMuniBoundaryPicker(map, {
    isEnabled: () => getActiveTab() === 'property' && !searchHasRun,
    onPick: (name) => {
      // The dropdown carries Roll-Entry's Muni_Name_With_Typ, which can
      // differ from the boundary field in punctuation/accents. Match the
      // option the same tolerant way the rest of the app matches these two
      // fields; bail rather than blanking the dropdown if the muni has no
      // option (it has no parcels to search).
      const key = normalizeMuniKey(name);
      const opt = Array.from($municipality.options)
        .find((o) => o.value && (o.value === name || normalizeMuniKey(o.value) === key));
      if (!opt) return;
      // Clicking the muni that's already selected clears back to "Any
      // municipality" — click on, click off, as on the Sales tab.
      $municipality.value = ($municipality.value === opt.value) ? '' : opt.value;
      // The change event does the rest: overlay resets, the fly-to, the
      // selection outline, and the URL write (URL_INPUT_BINDINGS already
      // watches this select's `change`).
      $municipality.dispatchEvent(new Event('change', { bubbles: true }));
    },
  });
  // Drop a stale hover tint the moment the picker goes inert.
  onTabChange(() => muniPicker?.refresh());
  // The map may already be armed-and-hovered by the time it wires up, and a
  // URL-state boot can auto-run a search before this point.
  muniPicker.refresh();
  muniBoundariesPromise.then(() => paintSelectedMuniBoundary());
});

/**
 * Blue-outline the dropdown's municipality on the map. Resolves the
 * dropdown's Roll-Entry name to the boundary FC's own spelling first, so
 * the punctuation-mismatch munis still light up.
 */
function paintSelectedMuniBoundary() {
  const muni = $municipality.value;
  const feat = muni ? findMuniBoundaryFeature(muni) : null;
  mapReady.then(() => {
    setMuniBoundarySelected(map, feat?.properties?.MUNI_LIST_NAME_WITH_TYPE || null);
    // The muni just loaded stops being hoverable, so a tint left by the
    // cursor parked over it has to go now — the hover handlers only fire
    // on movement, and the pick may have come from the dropdown.
    muniPicker?.refresh();
  });
}

document.getElementById('sales-import-trigger')
  ?.addEventListener('click', () => salesImportModal.open());

// Recent uploads — picker + Forget All button. Lazily populated
// on first page load. Picking an entry replays the cached CSV
// through handleSalesUpload (with a synthetic { name, text } file).
const $recentRow    = document.getElementById('recent-uploads-row');
const $recentSelect = document.getElementById('recent-uploads-select');
const $recentClear  = document.getElementById('recent-uploads-clear');
function populateRecentUploads() {
  if (!$recentSelect || !$recentRow) return;
  const list = loadRecentUploads();
  $recentSelect.innerHTML = '';
  const blank = document.createElement('option');
  blank.value = '';
  blank.textContent = list.length ? 'Pick a recent CSV…' : '—';
  $recentSelect.appendChild(blank);
  for (const e of list) {
    const opt = document.createElement('option');
    opt.value = e.name;
    const dt = new Date(e.ts || 0);
    const ts = Number.isFinite(dt.valueOf()) ? dt.toISOString().slice(0, 10) : '';
    opt.textContent = ts ? `${e.name} (${ts})` : e.name;
    $recentSelect.appendChild(opt);
  }
  $recentRow.hidden = list.length === 0;
}
if ($recentSelect) {
  $recentSelect.addEventListener('change', async () => {
    const name = $recentSelect.value;
    if (!name) return;
    const entry = loadRecentUploads().find((e) => e.name === name);
    if (!entry) return;
    try {
      await handleSalesUpload({ name: entry.name, text: entry.text });
    } catch (err) {
      console.error('Recent upload replay failed', err);
      setCount(`Recent upload replay failed: ${err.message}`);
    }
    $recentSelect.value = '';
  });
}
if ($recentClear) {
  $recentClear.addEventListener('click', () => {
    saveRecentUploads([]);
    populateRecentUploads();
  });
}
populateRecentUploads();

// Favourites: bulk-clear button. Sales-only via the .favourite-row
// class (hidden outside sales mode by the same body.sales-mode rule
// the other sales-only inputs use). Wipes the in-memory Set + the
// localStorage entry and re-renders the table so star cells reset
// to their unstarred glyph.
// "Clear" button to the right of Upload Sales CSV. Performs a full
// reset — same behavior as the sidebar Clear button — so the user
// can wipe an uploaded CSV, search results, subject parcel, filters,
// and all toggled overlays in one click. Routes through clearAll()
// which also strips sessionStorage + mbpsCache localStorage entries
// before reloading the page.
const $salesClear = document.getElementById('sales-clear');
if ($salesClear) $salesClear.addEventListener('click', clearAll);

$zoningToggle.addEventListener('click', () => toggleOverlay('zoning'));
$devplanToggle.addEventListener('click', () => toggleOverlay('devplan'));
$contamToggle.addEventListener('click', () => toggleAuxOverlay('contam'));
$flowToggle.addEventListener('click', () => toggleAuxOverlay('flow'));
$stationsToggle?.addEventListener('click', () => toggleAuxOverlay('stations'));
$highwaysToggle.addEventListener('click', () => toggleAuxOverlay('highways'));
$priorOutlinesToggle?.addEventListener('click', () => toggleAuxOverlay('priorOutlines'));
$riskAreaToggle.addEventListener('click', () => toggleAuxOverlay('riskAreas'));
$mlsToggle?.addEventListener('click', () => toggleAuxOverlay('mlsAreas'));
$unitLabelsToggle?.addEventListener('click', () => toggleAuxOverlay('unitLabels'));
$spaToggle?.addEventListener('click', () => toggleAuxOverlay('spa'));
$newPlansToggle?.addEventListener('click', () => toggleAuxOverlay('newPlans'));
$dwellingUnitsToggle?.addEventListener('click', () => toggleAuxOverlay('dwellingUnits'));
for (const el of [$newPlansSince, $newPlansLotsMin, $newPlansLotsMax, $newPlansOthers]) {
  el?.addEventListener('change', onNewPlansFilterChange);
}
for (const [key, btn] of $floodToggles) {
  btn?.addEventListener('click', () => toggleAuxOverlay(floodAuxKey(key)));
}
$muniParcelsToggle.addEventListener('click', () => toggleAuxOverlay('muniParcels'));
$tileToggle?.addEventListener('click', async () => {
  await toggleAuxOverlay('tileDrainage');
  // Turning the overlay on populates the Tile Drainage column for rows
  // already on screen, so the user doesn't have to re-run the search to
  // see it — same contract the MASC and CLI overlays have.
  restampTileDrainage();
});
$tileNetworkToggle?.addEventListener('click', async () => {
  await toggleAuxOverlay('tileNetwork');
  // This layer holds only what's on screen, so toggleAuxOverlay's
  // "fetched once, keep forever" caching is wrong for it — the user may
  // have panned a county away while it was off. Clear the loaded flag so
  // the next activation re-reads the viewport, and record the key we just
  // fetched so the idle handler doesn't immediately repeat the work.
  auxLoaded.tileNetwork = false;
  tileNetworkLastKey = $tileNetworkToggle.classList.contains('active')
    ? tileNetworkViewportKey()
    : null;
});
$irrigationToggle?.addEventListener('click', async () => {
  await toggleAuxOverlay('irrigation');
  // Same contract as the tile toggle: switching the overlay on fills the
  // Irrigation column for rows already on screen.
  restampIrrigation();
});
// The tile network only ever holds the current viewport, so it has to
// follow the map. `idle` rather than `moveend`: it also covers the
// zoom-driven case where a fetch was skipped below the zoom threshold.
mapReady.then(() => {
  map.on('idle', refreshTileNetworkForViewport);
  // No moveend handler for soil. The overlay renders from province-wide
  // tiles, so panning to a far-flung comp needs no load at all — the
  // scope-extension that used to live here existed only because the paint
  // was fetched per municipality.
});

// ---------- Collapsible overlay groups ----------
//
// The Map layers panel holds six groups and ~20 controls; most sessions
// use two of them. Each group is a native <details>, so the collapse
// behaviour, keyboard handling, and screen-reader semantics are the
// browser's. This adds the two things it can't do for itself: remember
// which groups the user closed, and keep an active-layer count visible
// on a group that's closed — otherwise a layer could be on with no
// on-screen trace, which is the one way this could mislead.
// Open/closed state is NOT persisted. What you expand stays expanded for
// as long as the page is alive — the panel is never re-rendered, so the
// DOM holds it across tab switches and searches by itself — and a reload
// returns to the defaults in the markup.
//
// Persisting it was worse in practice: opening Agricultural once to reach
// a layer meant it was still open on every future visit, so "collapsed by
// default" quietly stopped being true. Any stale keys from that version
// are cleared below.
const LEGACY_OVERLAY_GROUP_KEYS = ['mbps_overlay_groups_v1', 'mbps_overlay_groups_v2'];

function overlayGroupEls() {
  return document.querySelectorAll('#map-layers-section .overlay-group[data-group]');
}

/**
 * Refresh every collapsed group's "N on" badge. Counts pressed toggles,
 * which includes the tri-state overlays' aria-pressed="mixed" secondary
 * modes — those are still ON, just in their second mode.
 *
 * Quick links are excluded: they're navigation, never "active".
 */
function refreshOverlayGroupCounts() {
  for (const el of overlayGroupEls()) {
    const badge = el.querySelector('.overlay-group-count');
    if (!badge) continue;
    if (el.dataset.group === 'links') { badge.textContent = ''; continue; }
    // Pressed layer toggles plus ticked search filters. The filters count
    // because they are exactly the kind of setting that must not go
    // invisible: a collapsed Agricultural group with "Licensed tile
    // drainage only" ticked would otherwise silently narrow every search.
    // 'mixed' is the tri-state overlays' second mode — still on.
    // A pill counts as ONE setting when it is on any segment but Off — Off
    // is a real pressed segment but not an active setting. Counted on the
    // pill, not its hidden backing boxes, so Water Proximity = Both (which ticks both
    // boxes) reads "1 on" like every other pill.
    const on = el.querySelectorAll(
      '.overlay-btn[aria-pressed="true"], .overlay-btn[aria-pressed="mixed"], .overlay-check input:checked, '
      + '.mode-btn.active:not([data-mode="off"])',
    ).length;
    badge.textContent = on > 0 ? `${on} on` : '';
    badge.title = on > 0 ? `${on} active setting${on === 1 ? '' : 's'} in this group` : '';
  }
}

(function initOverlayGroups() {
  const groups = overlayGroupEls();
  if (groups.length === 0) return;
  // Drop state written by the versions that persisted this, so a browser
  // that used them doesn't keep a key around forever.
  for (const key of LEGACY_OVERLAY_GROUP_KEYS) {
    try { localStorage.removeItem(key); } catch { /* storage unavailable */ }
  }
  // Toggle buttons flip aria-pressed from a dozen call sites (and some
  // defensive resets bypass setOverlayPressed entirely), so observe the
  // attribute rather than trying to hook every one of them. The filter
  // checkboxes fire change instead, which no attribute reflects.
  const observer = new MutationObserver(refreshOverlayGroupCounts);
  for (const el of groups) {
    el.addEventListener('toggle', refreshOverlayGroupCounts);
    el.addEventListener('change', refreshOverlayGroupCounts);
    observer.observe(el, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  }
  refreshOverlayGroupCounts();
})();
$mascToggle.addEventListener('click', () => toggleMascOverlay());
if ($landfactsToggle) $landfactsToggle.addEventListener('click', () => toggleLandfactsOverlay());
if ($mfnbToggle) $mfnbToggle.addEventListener('click', () => toggleMfNewbuildOverlay());
if ($condoToggle) $condoToggle.addEventListener('click', () => toggleCondoDevOverlay());
if ($mfinvToggle) $mfinvToggle.addEventListener('click', () => toggleMfInventoryOverlay());
if ($mfinvMinDu) {
  $mfinvMinDu.addEventListener('input', onMfThresholdChange);
  $mfinvMinDu.addEventListener('change', onMfThresholdChange);
}
$cliToggle.addEventListener('click', () => toggleCliOverlay());
if ($landcoverToggle) $landcoverToggle.addEventListener('click', () => toggleLandCoverOverlay());
if ($waterToggle) $waterToggle.addEventListener('click', () => toggleWaterInfluenceOverlay());
if ($changesModePill) {
  $changesModePill.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('.changes-mode-btn');
    if (!btn || !$changesModePill.contains(btn)) return;
    const prev = getChangesMode();
    for (const b of $changesModePill.querySelectorAll('.changes-mode-btn')) {
      const on = b === btn;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    refreshOverlayGroupCounts();
    applyChangesMode(prev);
  });
}

/**
 * Checkbox-backed pills — Water (Off / Waterfront / Near water / Any), Tile
 * drainage, Irrigation, Numbering (Off / By muni / Entry order).
 *
 * The original <input type="checkbox"> elements stay in the DOM, hidden,
 * and remain the source of truth: every handler below (the water-influence
 * re-search, the WALLAS roll pre-filter, the numbering sort + callouts), the
 * URL-state writer and the group badge keep reading them unchanged. A pill
 * is a VIEW: clicking a segment sets the backing boxes to that mode's
 * pattern (lib/pillBinding.js) and fires `change` on the ones that flipped —
 * all boxes are set BEFORE any event fires, so a handler that reads its
 * sibling (the water pair is OR'd) sees the settled state. Any `change` on a
 * backing box repaints the pill, so a programmatic `.checked =` followed by
 * a change event, or a user-driven one, can never leave the pill stale.
 * Programmatic sets WITHOUT an event (updateNumberingAvailability) call the
 * returned painter directly.
 */
function bindBackedPill(pillEl, spec) {
  const inputs = spec.inputs.map((id) => document.getElementById(id));
  const paint = () => {
    const mode = modeFromChecked(spec, inputs.map((el) => !!el?.checked));
    for (const b of pillEl.querySelectorAll('.mode-btn')) {
      const on = b.dataset.mode === mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };
  pillEl.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('.mode-btn');
    if (!btn || !pillEl.contains(btn)) return;
    const want = checkedFromMode(spec, btn.dataset.mode);
    const flipped = [];
    inputs.forEach((el, i) => {
      if (el && el.checked !== !!want[i]) { el.checked = !!want[i]; flipped.push(el); }
    });
    paint();
    for (const el of flipped) el.dispatchEvent(new Event('change', { bubbles: true }));
    refreshOverlayGroupCounts();
  });
  for (const el of inputs) el?.addEventListener('change', paint);
  paint();
  return paint;
}
for (const pillEl of document.querySelectorAll('.mode-pill[data-pill]')) {
  const spec = PILL_SPECS[pillEl.dataset.pill];
  if (spec) pillPainters[pillEl.dataset.pill] = bindBackedPill(pillEl, spec);
  // Keep the URL in step. The pills' backing checkboxes are deliberately NOT
  // in URL_INPUT_BINDINGS (they are hidden implementation, not fields the
  // user types into), so without this the pill state is readable by
  // readCurrentUrlState and nothing ever asks it to write — the filter would
  // round-trip in theory and never appear in a real shared link.
  // Attached per pill rather than per input so a pill added later is covered.
  pillEl.addEventListener('click', queueUrlWrite);
}
if ($historicalToggle) $historicalToggle.addEventListener('click', () => toggleHistoricalOverlay());
if ($historicalYear) $historicalYear.addEventListener('change', () => onHistoricalYearChange());
for (const [key, btn] of Object.entries($historicalLayerBtns)) {
  if (btn) btn.addEventListener('click', () => toggleHistoricalLayer(key));
}
initHistoricalSnapshots();
$gridToggle.addEventListener('click', () => toggleSurveyGridOverlay());
setTimeout(() => restoreUrlOverlays(initialUrlState), 0);

const $staticMapBtn      = document.getElementById('static-map-btn');
// The MB Overall Map pop-up: lib/locationMapPanel.js renders into its body.
const $locationMapModal  = document.getElementById('location-map-modal');
const $locationMapOutput = document.getElementById('location-map-output');
// The Capture Map panel: preview + Include legend + Copy / Download.
const $captureModal      = document.getElementById('map-capture-modal');
const $captureImg        = document.getElementById('map-capture-img');
const $captureNote       = document.getElementById('map-capture-note');
const $captureLegend     = document.getElementById('map-capture-legend');
const $captureCopy       = document.getElementById('map-capture-copy');
const $captureDownload   = document.getElementById('map-capture-download');
const $captureDownloadJpg = document.getElementById('map-capture-download-jpg');
const $captureFurniture  = document.getElementById('map-capture-furniture');
const CAPTURE_LEGEND_KEY = 'mbps.captureLegend';
const CAPTURE_FURNITURE_KEY = 'mbps.captureFurniture';
const $addendaPackBtn    = document.getElementById('addenda-pack-btn');
if ($staticMapBtn) {
  $staticMapBtn.addEventListener('click', () => {
    generateStaticMap().then(openCapturePanel).catch(showCaptureError);
  });
}
if ($addendaPackBtn) {
  $addendaPackBtn.addEventListener('click', () => {
    buildAddendaPack().catch((err) => {
      console.error('addenda pack failed', err);
      window.alert(`Addenda pack failed: ${err?.message || err}`);
    });
  });
}
wireCapturePanel();
if ($locationMapModal) {
  for (const el of $locationMapModal.querySelectorAll('[data-close]')) {
    el.addEventListener('click', () => $locationMapModal.close());
  }
  $locationMapModal.addEventListener('click', (e) => { if (e.target === $locationMapModal) $locationMapModal.close(); });
}
const $locationMapBtn = document.getElementById('location-map-btn');
const LOCATION_MAP_LABEL = $locationMapBtn?.textContent || 'Province Location Map';
if ($locationMapBtn) {
  $locationMapBtn.addEventListener('click', () => generateLocationMap());
}

// Parcel Snapshots (ZIP) — render a 1600×900 satellite JPEG of each result
// subject (highlighted, fit to 16:9) and download them all as one ZIP named
// muniCode-roll.jpg. A multi-parcel comp is one subject: all its parcels
// highlighted in a single frame (see lib/snapshotGroups.js), so the count
// here is frames, not parcels. Enabled whenever the current result set is
// non-empty, so it serves both entry points the user asked for: an imported
// parcel list, and Sales Analysis after importing a list.
const $snapshotBtn = document.getElementById('snapshot-zip-btn');
// Renamed from "Parcel Snapshots (ZIP)" and moved beside the Addenda and
// Parcel Packs, 2026-11-12; the export itself is unchanged.
const AERIAL_PACK_LABEL = $snapshotBtn?.textContent || 'Aerial Pack (ZIP)';
let snapshotRunning = false;
let snapshotAbort = null;
if ($snapshotBtn) $snapshotBtn.addEventListener('click', handleSnapshotExport);

function snapshotResultCount() {
  return countSnapshotFrames(lastResultFc);
}

function updateSnapshotButton() {
  updateParcelPackButton();
  if (!$snapshotBtn) return;
  if (snapshotRunning) return; // mid-run label/handler owns the button
  const n = snapshotResultCount();
  $snapshotBtn.disabled = n === 0;
  $snapshotBtn.textContent = AERIAL_PACK_LABEL;
  $snapshotBtn.classList.toggle('is-empty', n === 0);
  const aerialVs = ' Quick photos for a comparables list or sales grid, any number of parcels; no dimensions, '
    + 'scale bar or north arrow. For report figures use the Addenda Pack (the subject as a whole) or the '
    + 'Parcel Pack (close-up maps of each parcel with dimensions).';
  $snapshotBtn.title = n === 0
    ? 'One plain satellite photo per result parcel. Import a parcel list or run a search first.' + aerialVs
    : `One plain satellite photo per result parcel: ${n} JPEG${n === 1 ? '' : 's'} (1600 × 900, parcel highlighted) `
      + 'in a ZIP, each named muniCode-roll.jpg. A multi-parcel sale is one photo of the whole holding, '
      + 'named for its first 3 rolls plus a parcel count.' + aerialVs;
}

async function handleSnapshotExport() {
  if (snapshotRunning) {
    // Second click acts as Cancel.
    snapshotAbort?.abort();
    return;
  }
  const n = snapshotResultCount();
  if (n === 0) return;

  snapshotRunning = true;
  snapshotAbort = new AbortController();
  const fcSnapshot = lastResultFc;
  $snapshotBtn.disabled = false;
  $snapshotBtn.textContent = `Capturing 0/${n}… (click to cancel)`;
  setCount(`Generating ${n} parcel snapshot${n === 1 ? '' : 's'}…`);

  // Warm the manifest so the PROVENANCE.txt freshness line is populated, then
  // build the evidence record that travels inside the ZIP.
  await getManifest().catch(() => null);
  const snapProvText = provenanceText(buildProvenance({
    rowCount: fcSnapshot?.features?.length ?? n,
    kind: 'parcel-snapshots',
    manifest: getManifestSync(),
    imagery: 'Esri World Imagery (basemap) — credit burned into each frame',
    historical: historicalActive
      ? { active: true, snap: $historicalYear?.value, layerDates: historicalLayerDates($historicalYear?.value) }
      : null,
  }));

  try {
    const { blob, files, count, skipped } = await generateParcelSnapshotsZip(fcSnapshot, {
      signal: snapshotAbort.signal,
      fetchSurveyGrid: buildSurveyGridForSnapshot,
      provenanceText: snapProvText,
      onProgress: ({ done, total }) => {
        $snapshotBtn.textContent = `Capturing ${done}/${total}… (click to cancel)`;
      },
    });
    // Local date, not toISOString() (UTC): an evening's export in Manitoba
    // would otherwise be named after tomorrow.
    const stamp = localDateStamp();
    const zipName = `parcel-snapshots-${stamp}.zip`;
    // Skipped subjects are named rather than merely counted — the whole point
    // is that the user can re-run and know which images they're still missing.
    // They're listed in PROVENANCE.txt too, in case this line scrolls away.
    const missed = skipped?.length
      ? ` ${skipped.length} skipped (imagery didn't load in time): ${skipped.join(', ')} — re-run to fill the gaps.`
      : '';
    // The pack review window, like the Addenda and Parcel Packs (2026-11-25):
    // check the photos, then Download all (ZIP) or just the ones needed.
    if (Array.isArray(files)) {
      openPackReview({
        title: 'Aerial Pack',
        files,
        zipName,
        note: skipped?.length ? `${skipped.length} skipped (imagery didn't load in time)` : '',
      });
      setCount(`Built ${count} parcel snapshot${count === 1 ? '' : 's'}: review them in the pop-up, then download.${missed}`);
    } else {
      downloadBlob(blob, zipName);
      setCount(`Saved ${count} parcel snapshot${count === 1 ? '' : 's'} to ${zipName}.${missed}`);
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      setCount('Parcel snapshot export cancelled.');
    } else {
      console.error('Parcel snapshot export failed', err);
      setCount(`Parcel snapshot export failed: ${err?.message || err}`);
    }
  } finally {
    snapshotRunning = false;
    snapshotAbort = null;
    updateSnapshotButton();
  }
}

/**
 * Resolve a municipality name to its polygon in the loaded boundaries FC:
 * an exact match on MUNI_LIST_NAME_WITH_TYPE, then a tolerant normalized
 * one — the parcel FC and the dropdown carry Roll-Entry's
 * Muni_Name_With_Typ, which can differ in punctuation/accents from the
 * boundary field. Returns null when the FC hasn't loaded yet or the name
 * matches nothing; every caller treats the boundary as optional context.
 */
function findMuniBoundaryFeature(muniName) {
  if (!muniName || !muniBoundariesFc?.features) return null;
  const exact = muniBoundariesFc.features.find(
    (f) => f.properties?.MUNI_LIST_NAME_WITH_TYPE === muniName,
  );
  if (exact) return exact;
  const key = normalizeMuniKey(muniName);
  return muniBoundariesFc.features.find(
    (f) => normalizeMuniKey(f.properties?.MUNI_LIST_NAME_WITH_TYPE) === key,
  ) || null;
}

/**
 * Build the section/township (DLS) grid FC for one muni, for the snapshot
 * export. Fetches the survey grid scoped to that muni's boundary polygon
 * and converts it to section-bbox grid lines — the same per-muni pipeline
 * toggleSurveyGridOverlay() uses. Returns null when the muni can't be
 * matched, in which case that muni's snapshots simply omit the grid.
 */
async function buildSurveyGridForSnapshot(muniName) {
  const feat = findMuniBoundaryFeature(muniName);
  if (!feat) return null;
  const fc = await fetchSurveyGridForMuni(muniName, feat);
  const rows = surveyFcToRows(fc || { features: [] });
  return sectionLinesFromRows(rows);
}

/** Trigger a browser download for an in-memory Blob. */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Burn the live attribution (and, when asked, the visible legends) into a
 * copy of a captured map frame. Without this the saved image would show no
 * basemap / data credit even though the live map does — the WebGL canvas
 * alone doesn't include the AttributionControl DOM overlay.
 *
 * `frame` is the CAPTURE_W x CAPTURE_H frame generateStaticMap() cropped out
 * of the map canvas. It is left untouched so the panel's "Include legend"
 * box can recompose from it. Returns a new canvas of the same size.
 *
 * `furniture` is the capture record ({ metersPerPx, bearing }) when the
 * scale bar and north arrow are wanted, else null.
 */
function composeWithAttribution(frame, { withLegend = false, furniture = null } = {}) {
  const w = frame.width;
  const h = frame.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  // White backing: the JPEG download has no alpha, so any transparent pixel
  // would otherwise encode as black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(frame, 0, 0);

  // Pull the exact text MapLibre shows in its attribution control. This
  // keeps the static image in sync with whatever sources/overlays are
  // currently visible — basemap (Protomaps streets or Esri Imagery), zoning,
  // dev-plan, contam, traffic, etc. — without us having to enumerate them.
  const attribEl = $mapEl.querySelector('.maplibregl-ctrl-attrib-inner') ||
                   $mapEl.querySelector('.maplibregl-ctrl-attrib');
  let text = attribEl ? attribEl.innerText.replace(/\s+/g, ' ').trim() : '';
  if (!text) text = '© Protomaps © OpenStreetMap';

  // Style the credit similar to the live map's bottom-right overlay: small
  // text, semi-transparent white pill, dark text. Size relative to the
  // output width so it stays proportional after the downscale.
  const fontSize = Math.max(11, Math.round(w * 0.011));
  ctx.font = `${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;
  ctx.textBaseline = 'middle';
  // Wrap the attribution onto multiple lines if it's too long for the
  // image width — common when several overlays are active.
  const maxWidth = Math.floor(w * 0.85);
  const lines = wrapToWidth(ctx, text, maxWidth);
  const padX = 8;
  const padY = 5;
  const lineHeight = Math.round(fontSize * 1.25);
  const blockH = lines.length * lineHeight + padY * 2 - (lineHeight - fontSize);
  // Compute pill width as the widest line (plus padding).
  let blockW = 0;
  for (const line of lines) blockW = Math.max(blockW, ctx.measureText(line).width);
  blockW = Math.ceil(blockW + padX * 2);
  const x0 = w - blockW - 6;
  const y0 = h - blockH - 6;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillRect(x0, y0, blockW, blockH);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.15)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x0 + 0.5, y0 + 0.5, blockW - 1, blockH - 1);
  ctx.fillStyle = '#1a1a1a';
  for (let i = 0; i < lines.length; i++) {
    const yMid = y0 + padY + i * lineHeight + Math.round(fontSize / 2);
    ctx.fillText(lines[i], x0 + padX, yMid);
  }

  // Legend, when the user asked for it — stacked upward from just above
  // the credit pill, in the same bottom-right corner it occupies on
  // screen. Drawn last so it sits over the map; the image keeps its
  // normal dimensions.
  if (withLegend) drawMapLegends(ctx, w, h, y0 - 6, fontSize);

  // Scale bar bottom-left, north arrow top-right: the corners the credit,
  // the legend and the on-screen controls leave free (lib/mapFurniture.js).
  // The credit pill's width is passed on so the bottom-left source note
  // wraps short of it instead of running underneath.
  if (furniture) drawCaptureFurniture(ctx, w, h, fontSize, furniture, blockW + 6);

  return out;
}

/** Scale bar + north arrow for a composed capture. */
function drawCaptureFurniture(ctx, w, h, fontSize, { metersPerPx, bearing, scaleNote = '' }, reserveRight = 0) {
  const pad = Math.round(w * 0.008);
  // An optional note (the aerial's survey disclaimer, the zoning source
  // line) sits under the scale bar in its own pill, and the bar moves up to
  // make room for it. It wraps before the credit pill on the right.
  const noteMax = Math.max(w * 0.3, w - pad * 3 - reserveRight);
  const noteH = scaleNote ? drawScaleNote(ctx, { x: pad, y: h - pad, text: scaleNote, font: fontSize, maxWidth: noteMax }) : 0;
  const barBottom = noteH ? h - pad - noteH - Math.round(pad / 2) : h - pad;
  drawScaleBar(ctx, { x: pad, y: barBottom, metersPerPx, maxWidthPx: w * 0.2, font: fontSize });
  const size = Math.round(w * 0.042);
  drawNorthArrow(ctx, { cx: w - pad - size / 2, cy: pad + size / 2, size, bearing });
}

/** Italic text in a white pill, its bottom-left corner at (x, y), styled
 *  like the scale bar's pill. Wraps into up to two balanced lines when it
 *  is wider than `maxWidth` (the pill included), shrinking only if two
 *  lines are not enough (lib/textFit.js). Returns the pill's height. */
function drawScaleNote(ctx, { x, y, text, font, maxWidth = Infinity }) {
  const base = Math.max(11, Math.round(font));
  const padX = Math.round(base * 0.6);
  const padY = Math.round(base * 0.4);
  const family = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const fontOf = (px) => `italic ${px}px ${family}`;
  ctx.save();
  const textMax = Math.max(40, maxWidth - padX * 2);
  const measure = (t, px) => { ctx.font = fontOf(px); return ctx.measureText(t).width; };
  const fit = fitText(text, { font: base, maxWidth: textMax, measure, maxLines: 2, floorScale: 0.8 });
  const fs = Math.max(11, fit.font);
  const lineH = Math.round(fs * 1.22);
  ctx.font = fontOf(fs);
  const widest = Math.min(textMax, Math.max(0, ...fit.lines.map((l) => ctx.measureText(l).width)));
  const w = Math.ceil(widest + padX * 2);
  const h = Math.ceil(fs + lineH * (Math.max(1, fit.lines.length) - 1) + padY * 2);
  const x0 = Math.round(x);
  const y0 = Math.round(y - h);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillRect(x0, y0, w, h);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.15)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
  ctx.fillStyle = '#1a1a1a';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  fit.lines.forEach((line, i) => ctx.fillText(line, x0 + padX, y0 + padY + fs / 2 + i * lineH, textMax));
  ctx.restore();
  return h;
}

/** Legends currently on screen, as plain data. Wraps the lib reader with
 *  this app's map pane. */
function visibleMapLegends() {
  return readMapLegends($mapEl);
}

/**
 * Draw the visible legends onto the export canvas, stacking upward from
 * `bottomY` so the first ends up nearest the credit pill. Sizes derive from
 * the attribution's font size, so the legend stays proportional to the rest
 * of the overlay after the output downscale.
 */
function drawMapLegends(ctx, w, h, bottomY, baseFont) {
  const legends = visibleMapLegends();
  if (legends.length === 0) return;
  const font = Math.max(11, Math.round(baseFont * 0.95));
  const family = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const bodyFont = `${font}px ${family}`;
  const titleFont = `600 ${font + 1}px ${family}`;
  const strongFont = `600 ${font}px ${family}`;
  const boxes = layoutMapLegends(legends, {
    width: w,
    height: h,
    bottomY,
    font,
    measure: (text, weight) => {
      ctx.font = weight === 'title' ? titleFont : weight === 'strong' ? strongFont : bodyFont;
      return ctx.measureText(text).width;
    },
  });
  paintMapLegends(ctx, boxes, { font, bodyFont, titleFont, strongFont });
}

/** Greedy word-wrap: break `text` into lines that each measure ≤ maxWidth
 *  in the canvas' current font. Single words longer than maxWidth pass
 *  through unbroken (rare for attribution text). */
function wrapToWidth(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Capture the current map view as an exact CAPTURE_W x CAPTURE_H frame.
 *
 * The map is redrawn at whatever pixel ratio makes its 1950:1050 window
 * CAPTURE_W device pixels wide, so the image has a fixed size however small
 * the map is on screen — labels and line widths scale with it, so the image
 * looks like the screen, just sharper. The ratio is put back in `finally`.
 * The on-screen map is already 1950:1050; the centre crop only bites when
 * the map is expanded (or on a phone), where the pane has another shape.
 *
 * preserveDrawingBuffer: true (map.js) keeps the framebuffer readable after
 * the frame, which is what lets drawImage() read real pixels.
 *
 * Resolves { frame, staleFrame }; the panel / Alt+C path composes the credit
 * and legend on top. Rejects when a capture is already running.
 *
 * `width` / `height` override the frame size for an Addenda Pack map of
 * another shape (the taller neighbourhood map); the crop takes that shape.
 */
async function generateStaticMap({ width = CAPTURE_W, height = CAPTURE_H } = {}) {
  await mapReady;
  if (captureInFlight) throw new Error('A map capture is already running.');
  const btn = $staticMapBtn;
  const wasDisabled = btn ? btn.disabled : false;
  const originalLabel = btn?.innerHTML;
  captureInFlight = true;
  if (btn) { btn.disabled = true; btn.textContent = 'Capturing…'; }
  const canvas = map.getCanvas();
  const prevRatio = map.getPixelRatio();
  try {
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    const cropCssW = Math.min(cssW, cssH * width / height);
    // Never drop below the screen's own ratio: on a high-DPI screen the
    // map may already have more pixels than the export needs, and the
    // downscale below then only sharpens it.
    map.setPixelRatio(Math.max(prevRatio, width / cropCssW));
    map.triggerRepaint();
    // BOUNDED. 'idle' only fires once every source has finished loading,
    // so one overlay tile that never resolves — a stalled PMTiles range
    // request, an ArcGIS layer retrying — means it never fires at all, and
    // an unbounded wait here hung the button on "Capturing…" with
    // captureInFlight stuck true, i.e. dead until a page reload.
    //
    // waitForMapIdle stops its clock while the page is hidden, so the
    // budget is visible time. A timeout is NOT fatal: preserveDrawingBuffer
    // keeps the last rendered frame readable, and capturing it beats
    // refusing to capture; the only cost is a tile that may still have been
    // loading, which the panel says.
    let staleFrame = false;
    try {
      await waitForMapIdle(map, STATIC_MAP_IDLE_TIMEOUT_MS);
    } catch (err) {
      if (!(err instanceof MapRenderTimeoutError)) throw err;
      staleFrame = true;
      console.warn('static map: map never went idle, capturing current frame', err);
    }
    const sw = canvas.width;
    const sh = canvas.height;
    const cropW = Math.min(sw, sh * width / height);
    const cropH = cropW * height / width;
    const frame = document.createElement('canvas');
    frame.width = width;
    frame.height = height;
    const fctx = frame.getContext('2d');
    fctx.imageSmoothingQuality = 'high';
    fctx.drawImage(canvas, (sw - cropW) / 2, (sh - cropH) / 2, cropW, cropH, 0, 0, width, height);
    // Ground resolution of the frame, for the scale bar: the true distance
    // between two CSS points either side of the map centre, scaled to frame
    // pixels. Measured, not derived from the zoom, so it holds whatever the
    // projection or tile size. A pitched (tilted) map has no single scale,
    // so it gets none rather than a wrong one.
    let metersPerPx = NaN;
    if (map.getPitch() <= 1) {
      const c = map.project(map.getCenter());
      const a = map.unproject([c.x - 50, c.y]);
      const b = map.unproject([c.x + 50, c.y]);
      metersPerPx = (haversineMeters([a.lng, a.lat], [b.lng, b.lat]) / 100) * (cropCssW / width);
    }
    return { frame, staleFrame, metersPerPx, bearing: map.getBearing() };
  } finally {
    map.setPixelRatio(prevRatio);
    captureInFlight = false;
    if (btn) { btn.disabled = wasDisabled; btn.innerHTML = originalLabel; }
  }
}

/** The legend box's remembered choice; on unless the user turned it off. */
function captureLegendWanted() {
  try { return localStorage.getItem(CAPTURE_LEGEND_KEY) !== '0'; } catch { return true; }
}

/** The scale-bar / north-arrow box's remembered choice; on by default. */
function captureFurnitureWanted() {
  try { return localStorage.getItem(CAPTURE_FURNITURE_KEY) !== '0'; } catch { return true; }
}

/** The composed image for the current frame + legend / furniture choices. */
function composedCapture() {
  if (!captureFrame) return null;
  const withLegend = !!$captureLegend && !$captureLegend.disabled && $captureLegend.checked;
  const furniture = ($captureFurniture ? $captureFurniture.checked : captureFurnitureWanted()) ? captureFrame : null;
  return composeWithAttribution(captureFrame.frame, { withLegend, furniture });
}

function canvasToBlob(canvas, mime = 'image/png', quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('image encode failed'))), mime, quality);
  });
}

/** Re-draw the panel preview from the stored frame (legend box changed). */
async function refreshCapturePreview() {
  const out = composedCapture();
  if (!out || !$captureImg) return;
  const blob = await canvasToBlob(out);
  if ($captureImg.src) URL.revokeObjectURL($captureImg.src);
  $captureImg.src = URL.createObjectURL(blob);
}

/** Show a finished capture in the Copy / Download panel. */
async function openCapturePanel(capture) {
  if (!$captureModal) return;
  captureFrame = capture;
  updateLegendAvailability({ sync: true });
  if ($captureNote) {
    $captureNote.hidden = !capture.staleFrame;
    $captureNote.textContent = 'The map was still loading — close and capture again if a layer looks incomplete.';
  }
  await refreshCapturePreview();
  if (!$captureModal.open) $captureModal.showModal();
  $captureCopy?.focus();
}

function showCaptureError(err) {
  console.error('static map capture failed', err);
  if (captureInFlight) return;
  window.alert('Map capture failed — try toggling the satellite basemap and re-trying. If it persists, check the browser console.');
}

/**
 * "<muni>-<rolls>-map-YYYY-MM-DD" for the download: the municipality every
 * result parcel shares, else the dropdown's, else none; then the result
 * rolls, named the way Parcel Snapshots names a multi-parcel frame — the
 * lowest 3 joined on "_", plus "{n}p" when there are more than one
 * (HANOVER-RM-106425-map-…, THOMPSON-CITY-1100_3100-2p-map-…). Rolls added
 * at Jason's request, 2026-10-29.
 */
function captureFilename(ext) {
  const features = lastResultFc?.features || [];
  const munis = new Set(features
    .map((f) => String(f?.properties?.Muni_Name_With_Typ || '').trim())
    .filter(Boolean));
  let muni = munis.size === 1 ? [...munis][0] : '';
  if (!muni) muni = document.getElementById('municipality')?.value || '';
  const slug = muni.replace(/[()]/g, '').trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // Distinct: a parcel sold twice is two sales rows but one parcel on the map.
  const rolls = [...new Set(features
    .map((f) => displayRoll(f?.properties?.Roll_No_Txt))
    .filter(Boolean))]
    .sort((a, b) => (Number(a) - Number(b)) || a.localeCompare(b));
  const rollPart = rolls.length
    ? `${rolls.slice(0, 3).join('_').replace(/[^A-Za-z0-9_.]+/g, '')}${rolls.length > 1 ? `-${rolls.length}p` : ''}-`
    : '';
  const stamp = localDateStamp();
  return `${slug ? `${slug}-` : ''}${rollPart}map-${stamp}.${ext}`;
}

/** Brief label swap on a button to confirm an action. */
function flashButton(btn, text) {
  if (!btn) return;
  const original = btn.dataset.label || btn.textContent;
  btn.dataset.label = original;
  btn.textContent = text;
  clearTimeout(btn._flashTimer);
  btn._flashTimer = setTimeout(() => { btn.textContent = original; }, 1800);
}

/** Small confirmation over the map, for Alt+C (which opens no panel). */
function mapToast(text) {
  const pane = $mapEl?.closest('.map-pane') || $mapEl;
  if (!pane) return;
  let el = pane.querySelector('.map-capture-toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'map-capture-toast';
    el.setAttribute('role', 'status');
    pane.appendChild(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove('show'), 2200);
}

function wireCapturePanel() {
  if (!$captureModal) return;
  if ($captureLegend) {
    $captureLegend.checked = captureLegendWanted();
    $captureLegend.addEventListener('change', () => {
      try { localStorage.setItem(CAPTURE_LEGEND_KEY, $captureLegend.checked ? '1' : '0'); } catch { /* private mode */ }
      refreshCapturePreview().catch((err) => console.error('capture preview failed', err));
    });
  }
  if ($captureFurniture) {
    $captureFurniture.checked = captureFurnitureWanted();
    $captureFurniture.addEventListener('change', () => {
      try { localStorage.setItem(CAPTURE_FURNITURE_KEY, $captureFurniture.checked ? '1' : '0'); } catch { /* private mode */ }
      refreshCapturePreview().catch((err) => console.error('capture preview failed', err));
    });
  }
  $captureCopy?.addEventListener('click', async () => {
    const out = composedCapture();
    if (!out) return;
    try {
      // The Blob PROMISE goes straight into ClipboardItem, so the write is
      // registered inside the click's user activation.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasToBlob(out) })]);
      flashButton($captureCopy, 'Copied ✓');
    } catch (err) {
      console.warn('map capture copy failed', err);
      flashButton($captureCopy, 'Copy blocked — use Download');
    }
  });
  $captureDownload?.addEventListener('click', async () => {
    const out = composedCapture();
    if (out) downloadBlob(await canvasToBlob(out), captureFilename('png'));
  });
  $captureDownloadJpg?.addEventListener('click', async () => {
    const out = composedCapture();
    if (out) downloadBlob(await canvasToBlob(out, OUTPUT_MIME, 0.9), captureFilename(OUTPUT_EXT));
  });
  for (const el of $captureModal.querySelectorAll('[data-close]')) {
    el.addEventListener('click', () => $captureModal.close());
  }
  // Click on the backdrop closes it too.
  $captureModal.addEventListener('click', (e) => { if (e.target === $captureModal) $captureModal.close(); });
}

/**
 * Alt+C: capture and copy straight to the clipboard, no panel. Uses the
 * legend box's remembered choice. ClipboardItem takes the Blob promise so
 * the write is registered inside the keypress's user activation; the
 * capture itself takes a second or two.
 */
function copyMapToClipboard() {
  if (captureInFlight) return;
  const blob = generateStaticMap().then(async (capture) => {
    captureFrame = capture;
    const withLegend = captureLegendWanted() && visibleMapLegends().length > 0;
    const furniture = captureFurnitureWanted() ? capture : null;
    const out = composeWithAttribution(capture.frame, { withLegend, furniture });
    return canvasToBlob(out);
  });
  mapToast('Capturing map…');
  navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    .then(() => mapToast(`Map copied — ${CAPTURE_W} × ${CAPTURE_H} px`))
    .catch((err) => {
      console.warn('Alt+C map copy failed', err);
      mapToast('Copy failed — use 📸 Capture Map instead');
    });
}

/**
 * Where the province location map's SUBJECT arrow points, most specific
 * first: the sales-mode subject parcel, then the parcel open in the
 * summary card, then the middle of the whole result set. Returns
 * { lng, lat, note } or null when nothing is loaded. `note` says which
 * one was used, so a multi-parcel set pointing at its middle is never
 * mistaken for one property's location.
 */
function resolveLocationMapSubject() {
  if (subjectFeature && subjectCentroid) {
    return { ...subjectCentroid, note: 'the subject parcel' };
  }
  if (selectedParcelRow?.parcel?.geometry) {
    const c = computeCentroid(selectedParcelRow.parcel);
    if (c) return { ...c, note: 'the selected parcel' };
  }
  const feats = (lastResultFc?.features || []).filter((f) => f?.geometry);
  if (feats.length === 0) return null;
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const f of feats) {
    try {
      const [a, b, cc, d] = bboxOfFeature(f);
      minLon = Math.min(minLon, a); minLat = Math.min(minLat, b);
      maxLon = Math.max(maxLon, cc); maxLat = Math.max(maxLat, d);
    } catch { /* skip an unreadable geometry */ }
  }
  if (!Number.isFinite(minLon)) return null;
  const c = { lng: (minLon + maxLon) / 2, lat: (minLat + maxLat) / 2 };
  return {
    ...c,
    note: feats.length === 1 ? 'the search result' : `the middle of all ${feats.length} result parcels`,
  };
}

let locationMapState = { label: 'SUBJECT', direction: 'auto', base: 'manitoba', title: true };

/**
 * Location map: a printed base map with a SUBJECT callout at the searched
 * property, rendered as a PNG in a pop-up with Copy / Download, the same
 * shape as the Capture Map panel (lib/locationMapPanel.js, shared with the
 * Winnipeg app, renders the panel body unchanged). The Manitoba
 * overview is the default; a property inside the Winnipeg map's extent can
 * be switched to the Winnipeg map, which adds the downtown inset.
 */
async function generateLocationMap() {
  if (!$locationMapModal || !$locationMapOutput) return;
  const subject = resolveLocationMapSubject();
  $locationMapOutput.innerHTML = '';
  if (!subject) {
    $locationMapOutput.innerHTML = '<p class="static-map-hint">Search for a property first — the location map points at the search result.</p>';
    if (!$locationMapModal.open) $locationMapModal.showModal();
    return;
  }
  const btn = $locationMapBtn;
  if (btn) { btn.disabled = true; btn.textContent = 'Rendering…'; }
  try {
    // The RM map and community plan for this subject, fetched first so the
    // panel's dropdown can offer them.
    const areaMaps = await loadAreaMaps();
    const areaIds = [];
    for (const m of [pickAreaMap(areaMaps, 'rm', subject.lng, subject.lat), pickAreaMap(areaMaps, 'community', subject.lng, subject.lat)]) {
      if (!m) continue;
      try { await prepareAreaMap(m); areaIds.push(m.id); } catch (err) { console.warn(err); }
    }
    await showLocationMapPanel({
      container: $locationMapOutput,
      subject,
      maps: ['manitoba', 'winnipeg', ...CITY_MAP_IDS, ...areaIds],
      state: locationMapState,
      onState: (next) => { locationMapState = next; },
      download: downloadBlob,
    });
    if (!$locationMapModal.open) $locationMapModal.showModal();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = LOCATION_MAP_LABEL; }
  }
}

// ---------- Addenda Pack ----------
//
// One click, one ZIP of the standard report addenda maps for the current
// search (Jason, 2026-10-07; renamed from "Exhibit Pack" 2026-10-08): the
// provincial location map, a neighbourhood map, an aerial of the subject, a
// zoning map and — with more than one parcel — a map of the whole result
// set. Every map is the same 1950 x 1050 Capture Map image with the credit,
// scale bar and north arrow; the legend follows the Capture Map panel's
// remembered choice, except on the zoning map, which always carries it.
// Built by driving the live map (basemap menu, camera, the Locator / Numbering
// / Dimensions / Zoning switches) and putting all of it back afterwards, so
// what is in the pack is exactly what the app would have shown.
//
// Per map (Jason, 2026-10-08): the location map carries the "Subject
// Property Location within Manitoba" title box. The neighbourhood and zoning
// maps mark a lone subject with the Locator pin; when the search holds
// several parcels they get one pin per group if Locator: Pin is on, and
// otherwise keep the shapes and number them. The
// neighbourhood map is taller (6.5 x 5 in), names the municipality top-left,
// and swaps Assessment Parcels for the section grid + Manitoba Highways.
// The aerial carries Dimensions.

// How wide each framed view is at least, in metres. Rural Manitoba needs a
// wider neighbourhood than a city block does (the Winnipeg app uses less).
// The neighbourhood was 6 km; Jason asked for it slightly tighter on the
// community (2026-10-08).
const ADDENDA_NEIGHBOURHOOD_MIN_M = 4500;
// The neighbourhood map shows the whole community when it is no wider or
// taller than this; a bigger city or town (Brandon is 14.4 km) gets a frame
// this wide around the subject instead (Jason, 2026-10-08).
const ADDENDA_COMMUNITY_MAX_M = 10000;
// Most result parcels the neighbourhood and zoning maps will number.
const ADDENDA_NUMBER_MAX = 25;
const ADDENDA_AERIAL_MIN_M = 300;
// The wide aerial shows at least this many times the close-up's width.
// Both frames used to be the subject plus a pad (35% / 20%), so on a
// parcel bigger than the minimums the two came out nearly the same
// (Thompson 233900.101, Jason 2026-10-21). 2.25 is the ratio a small lot
// already got (300 m x 1.35 against 150 m x 1.2), so small lots are
// unchanged and big ones now zoom out as far, relatively.
const ADDENDA_AERIAL_CONTEXT = 2.25;
const ADDENDA_AERIAL_PAD = 0.35;
// The close-up aerial and the site map share one frame: the subject and the
// lots adjoining it (Jason, 2026-10-15).
const ADDENDA_CLOSE_PAD = 0.2;
const ADDENDA_CLOSE_MIN_M = 150;
// Several results with none picked make one subject when there are at most
// ADDENDA_GROUP_MAX of them — a property assessed under more than one roll,
// however far apart its parcels are or which municipalities they are in
// (Jason, 2026-11-11; was one municipality within 2 km). The location maps
// point an arrow at each cluster. The neighbourhood, aerial, site and
// zoning maps frame only the main cluster: the largest parcel and the
// others within ADDENDA_GROUP_SPAN_M of it (a section is 1.6 km, so a farm
// of adjoining quarters fits); the rest go on the results map.
const ADDENDA_GROUP_MAX = 10;
const ADDENDA_GROUP_SPAN_M = 2000;
const ADDENDA_RESULTS_MIN_M = 800;
// The neighbourhood map is taller than the rest: 6.5 x 5 in at 300 dpi.
const ADDENDA_NEIGHBOURHOOD_SIZE = { width: 1950, height: 1500 };

/**
 * The parcel the pack is about, most specific first — the same order as the
 * location map's SUBJECT arrow: the sales subject, the parcel open in the
 * summary card, else the search's only result. `specific` is false when
 * none of those applies (several results, none picked): the neighbourhood,
 * aerial and zoning maps are then left out, because framing "the subject" on
 * a scattered result set produced a 20 km "aerial" that described nothing.
 */
function addendaSubjectFeatures() {
  if (subjectFeature?.geometry) return { feats: [subjectFeature], note: 'the subject parcel', specific: true };
  if (selectedParcelRow?.parcel?.geometry) return { feats: [selectedParcelRow.parcel], note: 'the selected parcel', specific: true };
  const feats = (lastResultFc?.features || []).filter((f) => f?.geometry);
  if (!feats.length) return null;
  if (feats.length === 1) return { feats, note: 'the search result', specific: true };
  // A property made of several rolls (Lac du Bonnet 1200 + 1300, Jason
  // 2026-10-13): a small set of results is the subject as a group. `all`
  // is every parcel (the location maps' arrows); `feats` is the main
  // cluster, largest parcel first (the close-up maps).
  if (feats.length <= ADDENDA_GROUP_MAX) {
    const main = addendaMainCluster(feats);
    const split = main.length < feats.length;
    return {
      feats: main,
      all: feats,
      note: split
        ? `${main.length === 1 ? 'the largest' : `the main ${main.length}`} of the ${feats.length} subject parcels`
        : `the ${feats.length} subject parcels`,
      specific: true,
      group: true,
      split,
    };
  }
  return { feats, note: `all ${feats.length} result parcels`, specific: false };
}

/** Does `box` ([minX, minY, maxX, maxY], degrees) fit within
 *  ADDENDA_GROUP_SPAN_M both ways? */
function addendaBoxFitsSpan(box) {
  if (!box) return false;
  const midLat = (box[1] + box[3]) / 2;
  return haversineMeters([box[0], midLat], [box[2], midLat]) <= ADDENDA_GROUP_SPAN_M
    && haversineMeters([box[0], box[1]], [box[0], box[3]]) <= ADDENDA_GROUP_SPAN_M;
}

/** A group subject's main cluster: the largest parcel, then the others
 *  nearest it for as long as the lot still fits ADDENDA_GROUP_SPAN_M either
 *  way. The largest comes first, so it names the municipality and zoning. */
function addendaMainCluster(feats) {
  const acres = (f) => addendaSubjectAcres([f]) ?? 0;
  const largest = feats.reduce((a, b) => (acres(b) > acres(a) ? b : a));
  const c0 = computeCentroid(largest);
  const others = feats.filter((f) => f !== largest).map((f) => {
    const c = computeCentroid(f);
    return { f, d: c0 && c ? haversineMeters([c0.lng, c0.lat], [c.lng, c.lat]) : Infinity };
  }).sort((a, b) => a.d - b.d);
  const main = [largest];
  for (const { f, d } of others) {
    if (Number.isFinite(d) && addendaBoxFitsSpan(bboxOfFeatures([...main, f]))) main.push(f);
  }
  return main;
}

/** Total acres of the subject features: the stamped _acres where there is
 *  one, else the polygon's own area. Null when no area can be read. */
function addendaSubjectAcres(feats) {
  let total = 0;
  for (const f of feats) {
    let ac = Number(f?.properties?._acres);
    if (!(Number.isFinite(ac) && ac > 0)) {
      try { ac = turfArea(f) / 4046.8564224; } catch { ac = NaN; }
    }
    if (!(Number.isFinite(ac) && ac > 0)) return null;
    total += ac;
  }
  return feats.length ? total : null;
}

/** [minX, minY, maxX, maxY] over several features; null when none read. */
function bboxOfFeatures(feats) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const f of feats) {
    try {
      const [a, b, c, d] = bboxOfFeature(f);
      minX = Math.min(minX, a); minY = Math.min(minY, b);
      maxX = Math.max(maxX, c); maxY = Math.max(maxY, d);
    } catch { /* skip an unreadable geometry */ }
  }
  return Number.isFinite(minX) ? [minX, minY, maxX, maxY] : null;
}

/** The basemap menu's active view, and a way to pick one by its key. The
 *  menu items are clicked rather than the layers flipped directly so the
 *  menu's label and its own side effects stay in step. */
function currentBasemapKey() {
  return document.querySelector('.basemap-menu-item.active')?.dataset.key || 'streets';
}
function setBasemapByKey(key) {
  const item = document.querySelector(`.basemap-menu-item[data-key="${key}"]`);
  if (item && !item.classList.contains('active')) item.click();
}

async function blobBytes(blob) {
  return new Uint8Array(await blob.arrayBuffer());
}

/** The Zoning button's state: 'off', 'all' (every zone in the muni) or
 *  'selected' (only the result parcels, coloured by zone). */
function zoningOverlayMode() {
  if (!$zoningToggle?.classList.contains('active')) return 'off';
  if ($zoningToggle.getAttribute('aria-pressed') === 'mixed') return 'selected';
  return $zoningToggle.dataset.mode === 'labels' ? 'labels' : 'all';
}

/** Click the Zoning button round its cycle until it reads `mode`; four
 *  clicks cover the whole cycle. False when it never got there (no muni to
 *  load zoning for, or the fetch failed). */
async function cycleZoningTo(mode) {
  for (let i = 0; i < 4 && zoningOverlayMode() !== mode; i++) await toggleOverlay('zoning');
  return zoningOverlayMode() === mode;
}

/** Switch the result-parcel marks for one addenda map: the Locator pin,
 *  the number callouts, the side-length labels. */
function setAddendaMarks({ pin, numbers, dims }) {
  setResultPin(map, pin ? pinPoints : null);
  setParcelNumbersVisible(map, numbers);
  setParcelDimensionsVisible(map, dims);
}

/** Frame the live map on `bounds` with `basemap`, north-up, and capture it. */
async function captureAddendaView(bounds, basemap, { withLegend, size = null, cornerLabel = '', cornerScale = 1, prepare = null, scaleNote = '' }) {
  setBasemapByKey(basemap);
  map.jumpTo({ bearing: 0, pitch: 0 });
  // Fit the bounds inside the part of the pane the capture crops out, not
  // the whole pane: a taller frame than the pane's own shape loses its
  // sides to the crop, and with them the context the framing asked for.
  const w = size?.width || CAPTURE_W;
  const h = size?.height || CAPTURE_H;
  const canvas = map.getCanvas();
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  const cropW = Math.min(cssW, cssH * w / h);
  const cropH = cropW * h / w;
  const padX = Math.max(0, (cssW - cropW) / 2);
  const padY = Math.max(0, (cssH - cropH) / 2);
  map.fitBounds(bounds, { padding: { left: padX, right: padX, top: padY, bottom: padY }, animate: false });
  // Anything that depends on the final view (the zoning legend's in-frame
  // zones) runs here, once the camera is where the capture will be.
  if (prepare) prepare();
  const capture = await generateStaticMap(size || undefined);
  if (scaleNote) capture.scaleNote = scaleNote;
  const out = composeWithAttribution(capture.frame, { withLegend, furniture: capture });
  if (cornerLabel) drawCornerLabel(out, cornerLabel, cornerScale);
  return { bytes: await blobBytes(await canvasToBlob(out)), stale: capture.staleFrame };
}

/** The zoning map's label for the zone under the subject's centre: the
 *  subject's municipality, the by-law and, when known, its effective date
 *  (lib/addendaZoning.js). */
function addendaZoningLabel(fc, feat) {
  const c = parcelCentrePoint(feat);
  let hit = null;
  if (c) {
    const pt = [c.lng, c.lat];
    hit = (fc?.features || []).find((z) => {
      try { return z?.geometry && booleanPointInPolygon(pt, z); } catch { return false; }
    }) || null;
  }
  const hp = hit?.properties;
  return addendaZoningLabelText({
    muni: addendaMuniLabel(feat?.properties),
    bylaw: hit ? zoningBylawText(hp).base : null,
    date: hit ? zoningBylawDate(hp) : null,
    // CentrePort and any other Special Planning Area: the regulation, with
    // the amending number when the polygon was rezoned.
    spa: hit ? specialPlanningArea(hp) : null,
    amendedBy: hit ? realStr(hp.ZBL_A) : null,
  });
}

/** The zone codes the subject parcels are in, for the zoning legend's
 *  highlight: the zone under each parcel's centre point, the same test the
 *  zoning map's title uses. */
function addendaSubjectZoneCodes(fc, feats) {
  const codes = new Set();
  for (const feat of feats || []) {
    const c = parcelCentrePoint(feat);
    if (!c) continue;
    const hit = (fc?.features || []).find((z) => {
      try { return z?.geometry && booleanPointInPolygon([c.lng, c.lat], z); } catch { return false; }
    });
    const code = (hit?.properties?.ZONE || '').trim();
    if (code) codes.add(code);
  }
  return codes;
}

/** The zoning polygons whose extent touches the current map view. */
function zoningInView(fc) {
  const b = map.getBounds();
  const [w, s, e, n] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  return {
    type: 'FeatureCollection',
    features: (fc?.features || []).filter((f) => {
      try {
        const [minX, minY, maxX, maxY] = bboxOfFeature(f);
        return minX <= e && maxX >= w && minY <= n && maxY >= s;
      } catch { return false; }
    }),
  };
}

/** A bold boxed label in the top-left corner of a composed map — the
 *  corner the credit, legend, scale bar and north arrow all leave free.
 *  33 px on a 1950 px map (about 8 pt printed at 6.5 in); `scale` enlarges
 *  it, as on the neighbourhood map.
 *
 *  A label that fits between the left edge and the north arrow stays one
 *  line at full size, as before. A longer one (a Special Planning Area's
 *  regulation) first gives up to 10% of its size to stay on one line, then
 *  wraps into balanced lines no wider than CORNER_LABEL_WRAP of the image,
 *  shrinking only if three lines are not enough (lib/textFit.js). It used to be one unbounded line, which
 *  ran off the image (Jason, 2026-11-05). */
const CORNER_LABEL_WRAP = 0.72;
function drawCornerLabel(canvas, text, scale = 1) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const baseFont = Math.max(14, Math.round(w * 0.017 * scale));
  const pad = Math.round(w * 0.008);
  const padX = Math.round(baseFont * 0.6);
  const padY = Math.round(baseFont * 0.4);
  const family = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
  const fontOf = (px) => `600 ${px}px ${family}`;
  // The north arrow sits top-right (drawCaptureFurniture: 0.042 w square,
  // `pad` in from the edge); keep a gap of 2 x pad before it.
  const arrow = Math.round(w * 0.042);
  const maxWidth = Math.max(50, w - pad * 4 - arrow - padX * 2);
  const wrapWidth = Math.max(50, w * CORNER_LABEL_WRAP - padX * 2);
  const measure = (t, px) => { ctx.font = fontOf(px); return ctx.measureText(t).width; };
  const fit = fitText(text, { font: baseFont, maxWidth, wrapWidth, measure, maxLines: 3 });
  if (!fit.lines.length) return;
  const fontSize = fit.font;
  const lineH = Math.round(fontSize * 1.22);
  ctx.font = fontOf(fontSize);
  const widest = Math.min(maxWidth, Math.max(...fit.lines.map((l) => ctx.measureText(l).width)));
  const boxW = Math.ceil(widest + padX * 2);
  const boxH = Math.ceil(fontSize + lineH * (fit.lines.length - 1) + padY * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillRect(pad, pad, boxW, boxH);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pad + 0.75, pad + 0.75, boxW - 1.5, boxH - 1.5);
  ctx.fillStyle = '#1a1a1a';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  // fillText's maxWidth condenses a line rather than letting it spill, the
  // last resort when even the floor size would not fit (fit.fits false).
  fit.lines.forEach((line, i) => {
    ctx.fillText(line, pad + padX, pad + padY + fontSize / 2 + i * lineH, maxWidth);
  });
}

/** The subject's municipality polygon from the boundary file: by its
 *  "NAME (TYPE)" first, else the boundary the subject's centre falls in. */
function addendaMuniFeature(feat) {
  const feats = muniBoundariesFc?.features || [];
  const name = muniNameFromProps(feat?.properties);
  const byName = name && feats.find((f) => f.properties?.MUNI_LIST_NAME_WITH_TYPE === name);
  if (byName) return byName;
  const c = parcelCentrePoint(feat);
  if (!c) return null;
  return feats.find((f) => {
    try { return f?.geometry && booleanPointInPolygon([c.lng, c.lat], f); } catch { return false; }
  }) || null;
}

/**
 * The neighbourhood map's frame (Jason, 2026-10-08):
 *   - the whole community, when it fits within ADDENDA_COMMUNITY_MAX_M —
 *     most towns and villages;
 *   - a city, town or village bigger than that (Brandon): a frame that
 *     wide around the subject;
 *   - an RM or other rural municipality, which is always far bigger: the
 *     ADDENDA_NEIGHBOURHOOD_MIN_M frame around the subject, as before.
 * Returns { bounds, note } — the note goes into the README listing.
 */
function addendaNeighbourhoodFrame(subjectBox, muniFeat) {
  let box = null;
  try { box = muniFeat ? bboxOfFeature(muniFeat) : null; } catch { box = null; }
  if (box) {
    const midLat = (box[1] + box[3]) / 2;
    const span = Math.max(
      haversineMeters([box[0], midLat], [box[2], midLat]),
      haversineMeters([box[0], box[1]], [box[0], box[3]]),
    );
    if (span <= ADDENDA_COMMUNITY_MAX_M) {
      return {
        bounds: framedBounds(box, { padFrac: 0.06, minWidthM: ADDENDA_NEIGHBOURHOOD_MIN_M }),
        note: 'framed on the whole community',
      };
    }
    if (/^(CITY|TOWN|VILLAGE)$/i.test(String(muniFeat.properties?.MUNI_TYPE || '').trim())) {
      return {
        bounds: framedBounds(subjectBox, { padFrac: 0, minWidthM: ADDENDA_COMMUNITY_MAX_M }),
        note: `${ADDENDA_COMMUNITY_MAX_M / 1000} km around the subject (the community is ${(span / 1000).toFixed(1)} km across)`,
      };
    }
  }
  return {
    bounds: framedBounds(subjectBox, { padFrac: 0.1, minWidthM: ADDENDA_NEIGHBOURHOOD_MIN_M }),
    note: 'centred on the subject',
  };
}

/** "PINEY (RM)" -> "Rural Municipality of Piney", for the neighbourhood
 *  map's label. Small joining words stay lower case ("Lac du Bonnet"). */
function addendaMuniLabel(props) {
  const raw = muniNameFromProps(props);
  if (!raw) return '';
  const m = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  const name = (m ? m[1] : raw).trim().toLowerCase()
    .replace(/(^|[\s\-.'])([a-z])/g, (_, sep, c) => sep + c.toUpperCase())
    .replace(/(?!^)\b(Du|De|La|Le|Des|Of|And)\b/g, (w) => w.toLowerCase());
  return m ? `${muniTypeLabel(m[2])} of ${name}` : name;
}

/** The Section/township grid and the auxiliary overlays, driven to a state
 *  and read back. The grid cycles off -> section -> quarter -> off. */
async function cycleGridTo(mode) {
  for (let i = 0; i < 3 && gridMode !== mode; i++) await toggleSurveyGridOverlay();
  return gridMode === mode;
}
function auxOverlayOn(which) {
  return !!AUX_META[which]?.btn()?.classList.contains('active');
}
async function setAuxOverlay(which, on) {
  const btn = AUX_META[which]?.btn();
  if (!btn || (on && btn.disabled) || auxOverlayOn(which) === on) return;
  await toggleAuxOverlay(which);
}

async function buildAddendaPack() {
  const btn = $addendaPackBtn;
  if (!btn || btn.disabled || captureInFlight || parcelPackRunning) return;
  const subject = addendaSubjectFeatures();
  const subjectBox = subject && bboxOfFeatures(subject.feats);
  if (!subjectBox) {
    window.alert('Search for a property first — the addenda pack is built around the search result.');
    return;
  }
  await mapReady;
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = 'Addenda: municipality…';
  await ensureMuniBoundariesForAddenda();
  const camera = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
  const basemap = currentBasemapKey();
  // The user's own marks and zoning, put back in the finally.
  const userMarks = { pin: !!map._resultPinOn, numbers: !!map._parcelNumbers?.visible, dims: dimsOn };
  const zoningWas = zoningOverlayMode();
  const gridWas = gridMode;
  const auxWas = { muniParcels: auxOverlayOn('muniParcels'), highways: auxOverlayOn('highways'), spa: auxOverlayOn('spa') };
  // The neighbourhood map's grid / highways / parcel fabric, back as the
  // user had them — straight after that map, and again in the finally.
  const restoreLayers = async () => {
    if (gridMode !== gridWas) await cycleGridTo(gridWas);
    for (const [which, on] of Object.entries(auxWas)) await setAuxOverlay(which, on);
  };
  const withLegend = captureLegendWanted() && visibleMapLegends().length > 0;
  const allFeats = (lastResultFc?.features || []).filter((f) => f?.geometry);
  // The neighbourhood and zoning maps' marks: the Locator pin on a lone
  // parcel; with several, one pin per group when Locator: Pin is on (Jason,
  // 2026-11-20: the shapes of a two-lot subject were specks on the
  // Headingley neighbourhood map), else numbered shapes when Number parcels
  // is on (Jason, 2026-10-22: off means off in the pack too) — up to
  // ADDENDA_NUMBER_MAX. Past that (a whole-town search with one parcel
  // picked) the callouts bury the map, so the shapes go unnumbered.
  const locatorMarks = pinFeatureCount === 1 || (pinOn && pinPoints.length)
    ? { pin: true, numbers: false, dims: false }
    : { pin: false, numbers: numberingOn && allFeats.length > 1 && allFeats.length <= ADDENDA_NUMBER_MAX, dims: false };
  // A grouped subject the aerial and zoning maps already frame whole gets
  // no separate results map; one spread wider than they frame does.
  const wantResults = allFeats.length > 1 && (!subject.group || subject.split);
  // A group subject's location maps point at every parcel: one arrow per
  // cluster (lib/locationMap.js clusterOnMap). `anchor` is the middle of
  // the main cluster, which picks the RM map and community plan.
  const locPoints = subject.group ? subject.all.map(computeCentroid).filter(Boolean) : null;
  const loc = subject.group
    ? (() => { const b = bboxOfFeatures(subject.feats); return { lng: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2, note: subject.note }; })()
    : resolveLocationMapSubject();
  // How many of the subject's points `m` shows, and the README words for
  // its arrows.
  const onMapCount = (m) => (locPoints
    ? clusterOnMap(m, locPoints).reduce((s, c) => s + c.count, 0)
    : (locateOnMap(m, loc.lng, loc.lat) ? 1 : 0));
  const arrowNote = (m) => {
    if (!locPoints) return `arrow at ${loc.note}`;
    const cl = clusterOnMap(m, locPoints);
    const shown = cl.reduce((s, c) => s + c.count, 0);
    const off = locPoints.length - shown;
    return (cl.length > 1
      ? `arrows at ${cl.length} groups of the ${shown} subject parcels on it`
      : `arrow at the ${shown} subject parcel${shown === 1 ? '' : 's'} on it`)
      + (off ? ` (${off} off this map)` : '');
  };
  // The city location map: a subject inside the limits of a city with a
  // highway-map page gets that page as well as the Manitoba one (Jason,
  // 2026-10-21) — by the subject's municipality, not by being on the page,
  // so a farm just outside Brandon keeps the provincial map alone. A group
  // goes by its largest parcel's municipality.
  const subjectMuni = addendaMuniFeature(subject.feats[0])?.properties?.MUNI_LIST_NAME_WITH_TYPE;
  const cityMap = loc && cityMapForMuni(subjectMuni);
  const wantCity = !!(cityMap && onMapCount(cityMap) > 0);
  // The Winnipeg map for a subject just outside the city, in a municipality
  // that borders it (Jason, 2026-11-20) — when the subject is on that page
  // and the location map above is not already the Winnipeg one.
  const nearWinnipeg = !!(loc && bordersWinnipeg(subjectMuni));
  const winnipegOnPage = nearWinnipeg && onMapCount(BASE_MAPS.winnipeg) > 0;
  // The location map's base: the one the MB Overall Map panel last used.
  const baseId = [locationMapState.base, 'manitoba', 'winnipeg']
    .filter((id) => id === 'manitoba' || id === 'winnipeg')
    // Every subject parcel on it: a group reaching past Winnipeg's page
    // falls back to the Manitoba map rather than lose an arrow.
    .find((id) => BASE_MAPS[id] && loc && onMapCount(BASE_MAPS[id]) === (locPoints ? locPoints.length : 1));
  const wantWinnipeg = winnipegOnPage && baseId !== 'winnipeg';
  // The RM map (subject in that municipality) and the community plan
  // (subject on one of its sheets), from the R2 index — Jason, 2026-10-21.
  const areaMaps = loc ? await loadAreaMaps() : [];
  const areaPicks = loc ? [
    pickAreaMap(areaMaps, 'rm', loc.lng, loc.lat, subjectMuni),
    pickAreaMap(areaMaps, 'community', loc.lng, loc.lat),
  ].filter(Boolean) : [];
  const total = 1 + (wantWinnipeg ? 1 : 0) + (wantCity ? 1 : 0) + areaPicks.length + (subject.specific ? 5 : 0) + (wantResults ? 1 : 0);
  let n = 0;
  const step = (what) => { btn.textContent = `Addenda ${++n}/${total}: ${what}…`; };
  const files = [];
  const listing = [];
  const stale = [];
  const notes = [];
  // Say why a location map is missing rather than leave it to be noticed
  // (Jason, 2026-11-10: a Thompson pack came without its city map and
  // nothing said why).
  if (loc && !subjectMuni) {
    notes.push('The municipality of the subject could not be determined (the boundary layer did not load),',
      'so the city and RM location maps were skipped and the neighbourhood map is centred on the subject.');
  }
  if (subject.split) {
    notes.push(`The ${subject.all.length} subject parcels are spread out: the location maps point at all of them, the neighbourhood,`,
      `aerial, site and zoning maps show ${subject.note} (within ${ADDENDA_GROUP_SPAN_M / 1000} km of the largest), and the results map shows all of them.`);
  }
  if (!(loc && !subjectMuni) && cityMap && !wantCity) {
    notes.push(`The ${cityMap.label} city map was left out: the subject is off the highway map's ${cityMap.label} page, which shows only the built-up area.`);
  }
  // Files are numbered in the order they go in, so a pack that leaves the
  // subject views out still reads 1, 2 rather than 1, 5.
  const add = (base, bytes, what, wasStale = false) => {
    const name = `${files.length + 1}-${base}`;
    files.push({ name, data: bytes });
    listing.push(`${name.padEnd(28)}${what}`);
    if (wasStale) stale.push(name);
  };
  try {
    // Location map — the provincial overview with the SUBJECT callout, on
    // the base map the MB Overall Map panel last used where it applies.
    // A city map picked in the panel does not displace the provincial one
    // here; the city map has its own file below.
    step('location map');
    if (baseId) {
      const canvas = await renderLocationMap({
        map: BASE_MAPS[baseId], lng: loc.lng, lat: loc.lat, points: locPoints,
        label: locationMapState.label, direction: locationMapState.direction, title: true,
      });
      if (canvas) {
        add('location-map.png', await blobBytes(await canvasToBlob(canvas)),
          `${BASE_MAPS[baseId].label} location map, ${arrowNote(BASE_MAPS[baseId])}`);
      }
    }
    if (wantWinnipeg) {
      step('Winnipeg map');
      // Titled "...within the Winnipeg Area": the subject is outside the city.
      // A relabelled copy, because locationMap.js is shared with the
      // Winnipeg app and titles from map.label.
      const canvas = await renderLocationMap({
        map: { ...BASE_MAPS.winnipeg, label: 'the Winnipeg Area' }, lng: loc.lng, lat: loc.lat, points: locPoints,
        label: locationMapState.label, direction: locationMapState.direction, title: true,
      });
      if (canvas) {
        add('winnipeg-location-map.png', await blobBytes(await canvasToBlob(canvas)),
          `Winnipeg location map (subject in a municipality bordering the city), ${arrowNote(BASE_MAPS.winnipeg)}`);
      }
    } else if (nearWinnipeg && !winnipegOnPage) {
      notes.push('The Winnipeg location map was left out: the subject is beyond the edge of that map.');
    }
    if (wantCity) {
      step(`${cityMap.label} map`);
      const canvas = await renderLocationMap({
        map: cityMap, lng: loc.lng, lat: loc.lat, points: locPoints,
        label: locationMapState.label, direction: locationMapState.direction, title: true,
      });
      if (canvas) {
        add('city-location-map.png', await blobBytes(await canvasToBlob(canvas)),
          `${cityMap.label} city map (Manitoba highway map), ${arrowNote(cityMap)}`);
      }
    }
    for (const areaMap of areaPicks) {
      step(`${areaMap.label} map`);
      try {
        await prepareAreaMap(areaMap);
        const canvas = await renderLocationMap({
          map: areaMap, lng: loc.lng, lat: loc.lat, points: locPoints,
          label: locationMapState.label, direction: locationMapState.direction, title: true,
        });
        if (canvas) {
          add(areaMap.kind === 'rm' ? 'municipal-map.png' : 'community-plan.png',
            await blobBytes(await canvasToBlob(canvas)),
            `${areaMap.label} ${areaMap.kind === 'rm' ? 'municipal map (Manitoba Infrastructure, 2017)' : 'community plan (Manitoba Highways)'}, ${arrowNote(areaMap)}`);
        }
      } catch (err) {
        notes.push(`The ${areaMap.label} map was left out: ${err.message}.`);
      }
    }
    if (subject.specific) {
      const marked = locatorMarks.pin ? (pinPoints.length > 1 ? `, ${pinPoints.length} locator pins` : ', locator pin') : locatorMarks.numbers ? ', parcels numbered' : '';
      // Neighbourhood — streets, wide enough to show the surroundings, a
      // taller frame, the municipality named top-left, and highways for
      // bearings in place of the parcel fabric. No section grid (Jason,
      // 2026-10-08: it cluttered the community view).
      step('neighbourhood');
      setAddendaMarks(locatorMarks);
      await setAuxOverlay('muniParcels', false);
      await setAuxOverlay('highways', true);
      await cycleGridTo(null);
      const hoodLabel = addendaMuniLabel(subject.feats[0]?.properties);
      // Light grey outside the community and its limits dashed on top, so
      // the limits survive the highways drawn over them.
      const muniFeat = addendaMuniFeature(subject.feats[0]);
      setCommunityMask(map, muniFeat);
      const hoodFrame = addendaNeighbourhoodFrame(subjectBox, muniFeat);
      const hood = await captureAddendaView(hoodFrame.bounds, 'streets',
        // The municipality label 1.5x the others: 50 px, about 12 pt printed
        // (Jason, 2026-10-08).
        { withLegend, size: ADDENDA_NEIGHBOURHOOD_SIZE, cornerLabel: hoodLabel, cornerScale: 1.5 });
      add('neighbourhood-map.png', hood.bytes,
        `Streets, ${hoodFrame.note}${marked}, ${ADDENDA_NEIGHBOURHOOD_SIZE.width} x ${ADDENDA_NEIGHBOURHOOD_SIZE.height} px`,
        hood.stale);
      setCommunityMask(map, null);
      await restoreLayers();
      // Aerials — satellite imagery twice (Jason, 2026-10-15): the wider one
      // for the setting, then a close-up of the subject and the lots beside
      // it. Neither carries dimensions; the site map below does.
      step('aerial');
      setAddendaMarks({ pin: false, numbers: userMarks.numbers, dims: false });
      const closeBounds = framedBounds(subjectBox, { padFrac: ADDENDA_CLOSE_PAD, minWidthM: ADDENDA_CLOSE_MIN_M });
      const wideMinM = Math.max(ADDENDA_AERIAL_MIN_M,
        (ADDENDA_AERIAL_CONTEXT * frameWidthM(closeBounds)) / (1 + ADDENDA_AERIAL_PAD));
      const aerial = await captureAddendaView(
        framedBounds(subjectBox, { padFrac: ADDENDA_AERIAL_PAD, minWidthM: wideMinM }), 'satellite',
        { withLegend, cornerLabel: 'Aerial View (Subject Highlighted)' });
      add('subject-aerial.png', aerial.bytes, `Satellite imagery of ${subject.note}`, aerial.stale);
      step('close-up aerial');
      const aerialClose = await captureAddendaView(closeBounds, 'satellite',
        { withLegend, cornerLabel: 'Aerial View — Close-up (Subject Highlighted)' });
      add('subject-aerial-close.png', aerialClose.bytes,
        `Satellite close-up of ${subject.note} and the adjoining lots`, aerialClose.stale);
      // Site map — streets with the assessment parcels on, the close-up's
      // frame, and the subject's sides labelled.
      step('site map');
      setAddendaMarks({ pin: false, numbers: userMarks.numbers, dims: true });
      await setAuxOverlay('muniParcels', true);
      await cycleGridTo(null);
      try {
        const site = await captureAddendaView(closeBounds, 'streets',
          { withLegend, cornerLabel: 'Site Map — Assessment Parcels',
            scaleNote: 'Not a legal survey - site dimensions are approximate' });
        add('site-parcel-map.png', site.bytes,
          `Streets and assessment parcels around ${subject.note}, with dimensions`, site.stale);
      } finally {
        await restoreLayers();
      }
      // Zoning — streets with every zone in the municipality, and its legend
      // whatever the Capture Map panel says.
      step('zoning');
      if (await cycleZoningTo('all')) {
        setAddendaMarks(locatorMarks);
        // The legend lists only the zones in the frame. The full municipal
        // list runs alphabetically and the capture cuts it at "+N more",
        // which dropped the very zones on the map (Brandon, 2026-10-08).
        // Colours are per code, so the subset keeps them.
        const muniZoning = lastZoningFc;
        const zoningLabel = addendaZoningLabel(muniZoning, subject.feats[0]);
        // Every zone over 5% of the subject's land, so a split-zoned lot
        // (C3 frontage, DR-1 behind) gets both rows highlighted.
        const subjectCodes = subjectZoneCodesByArea(
          muniZoning?.features, subject.feats,
          { fallback: addendaSubjectZoneCodes(muniZoning, subject.feats) });
        const subjectAcres = addendaSubjectAcres(subject.feats);
        const zoningMinM = zoningMinWidthM(subjectAcres);
        const zoningNote = addendaZoningSourceNote(await fetchZoningLayerUpdatedDate());
        const zoningFrame = framedBounds(subjectBox, { padFrac: 0.2, minWidthM: zoningMinM });
        // The CentrePort SPA outline and its legend row go on whenever the
        // area is in frame, and off when it is not, whatever the toggle says
        // (Jason, 2026-11-05). A failed fetch just leaves the outline off.
        const spaFc = await fetchSpecialPlanningAreas().catch(() => null);
        await setAuxOverlay('spa', !!spaFc && spaInBounds(spaFc, zoningFrame));
        setSubjectPerimeter(map, subject.feats);
        try {
          const zoning = await captureAddendaView(
            zoningFrame, 'streets',
            { withLegend: true, cornerLabel: zoningLabel, scaleNote: zoningNote,
              prepare: () => rebuildZoningLegend(zoningInView(muniZoning), { subjectCodes }) });
          add('zoning-map.png', zoning.bytes, `Zoning around ${subject.note}${marked}, at least ${zoningMinM < 1000 ? `${zoningMinM} m` : `${(zoningMinM / 1000).toFixed(1)} km`} wide`, zoning.stale);
        } finally {
          setSubjectPerimeter(map, null);
          rebuildZoningLegend(muniZoning);
          await setAuxOverlay('spa', auxWas.spa);
        }
      } else {
        notes.push('The zoning map was left out: zoning could not be loaded for this municipality.');
      }
      await cycleZoningTo(zoningWas);
    }
    // Results — every result parcel, when there is more than one, marked
    // the way the user has them.
    if (wantResults) {
      step('results');
      setAddendaMarks(userMarks);
      const results = await captureAddendaView(
        framedBounds(bboxOfFeatures(allFeats), { padFrac: 0.08, minWidthM: ADDENDA_RESULTS_MIN_M }), 'streets', { withLegend });
      add('results-map.png', results.bytes,
        `All ${allFeats.length} result parcels${numberingOn ? ', numbered as in the grid' : ''}`, results.stale);
    }
  } finally {
    // Put the user's map back exactly as it was, whatever happened above.
    if (zoningOverlayMode() !== zoningWas) await cycleZoningTo(zoningWas).catch(() => {});
    setCommunityMask(map, null);
    setSubjectPerimeter(map, null);
    await restoreLayers().catch(() => {});
    setAddendaMarks(userMarks);
    setBasemapByKey(basemap);
    map.jumpTo(camera);
    btn.disabled = false;
    btn.innerHTML = label;
  }
  const attribEl = $mapEl.querySelector('.maplibregl-ctrl-attrib-inner') || $mapEl.querySelector('.maplibregl-ctrl-attrib');
  const credit = attribEl ? attribEl.innerText.replace(/\s+/g, ' ').trim() : '';
  const stamp = localDateStamp();
  const readme = [
    `Manitoba Parcel Search — addenda pack, ${stamp}`,
    '',
    ...listing,
    '',
    `The maps after the location map${wantCity || areaPicks.length ? 's' : ''} are ${CAPTURE_W} x ${CAPTURE_H} px (6.5 x 3.5 in at 300 dpi) -- the`,
    `neighbourhood map ${ADDENDA_NEIGHBOURHOOD_SIZE.width} x ${ADDENDA_NEIGHBOURHOOD_SIZE.height} (6.5 x 5 in) -- with a scale bar`,
    '(measured at the map centre) and a north arrow.',
    ...notes,
    ...(!subject.specific
      ? ['No single subject was picked, so the neighbourhood, aerial, site and zoning maps were left out.',
        'Click a parcel in the grid (or set a subject roll) and build the pack again to include them.'] : []),
    ...(wantResults && !numberingOn
      ? ['Tip: turn on "Number parcels" before building the pack to number the results map.'] : []),
    ...(stale.length ? ['', `Still loading when captured (rebuild if a layer looks incomplete): ${stale.join(', ')}`] : []),
    ...(credit ? ['', `Map data: ${credit}`] : []),
    // The city pages carry this credit in their own bottom band too
    // (tools/city-location-maps/credit.py); OpenMB asks for it.
    ...(wantCity ? ['', `${cityMap.label} city map base: Manitoba Official Highway Map 2026, Manitoba Transportation and Infrastructure.`,
      'Contains information from the Government of Manitoba, licensed under the OpenMB Information and Data Use Licence.'] : []),
    '',
  ].join('\r\n');
  files.push({ name: 'README.txt', data: new TextEncoder().encode(readme) });
  openPackReview({
    title: 'Addenda Pack',
    files,
    zipName: captureFilename('zip').replace(/map-(\d{4}-\d{2}-\d{2})\.zip$/, 'addenda-$1.zip'),
    stale,
  });
}

// ---------- Parcel Pack ----------
//
// Three Addenda-style maps for EACH result parcel (Jason, 2026-11-12): the
// Addenda Pack's site map without dimensions, the same map with them, and
// its close-up aerial — all on the close-up's frame, 1950 x 1050 PNG with
// the credit, scale bar and north arrow. Where the Addenda Pack treats the
// result set as one subject, this goes parcel by parcel, each drawn as the
// only highlighted parcel on its maps. A multi-roll sale is one subject, as
// in the Aerial Pack (lib/snapshotGroups.js).
//
// A sliver beside a quarter is not worth three maps of its own, so with
// more than one subject a dialog first lists them, each with a "Map with"
// choice. Small parcels beside a much larger one start out merged into it
// (lib/parcelPackGroups.js); any choice can be changed, and choices are
// remembered for the session.
//
// Built like the Addenda Pack: the live map is driven and put back after.

const $parcelPackBtn   = document.getElementById('parcel-pack-btn');
const $parcelPackModal = document.getElementById('parcel-pack-modal');
const $parcelPackRows  = document.getElementById('parcel-pack-rows');
const $parcelPackSum   = document.getElementById('parcel-pack-summary');
const $parcelPackBuild = document.getElementById('parcel-pack-build');
const PARCEL_PACK_LABEL = $parcelPackBtn?.innerHTML || 'Parcel Pack (ZIP)';
// Most subjects one pack will map. Each is three captures (about 5 s) and
// some 3 MB of PNG, all held in memory until the ZIP is built; a whole-
// municipality search would run for hours. The Aerial Pack has no cap.
const PARCEL_PACK_MAX = 40;
const PARCEL_PACK_TITLE_ON = 'Close-up maps of EACH parcel, for multi-parcel jobs. Three maps per parcel: '
  + 'a site map (streets and assessment parcels, that parcel highlighted), the same map with its dimensions, '
  + 'and a satellite aerial. 1950 × 1050 PNG with credit, scale bar and north arrow, framed on the parcel and '
  + 'the lots next to it. A list opens first, where a small parcel can be put on another parcel\'s maps. '
  + 'Use it with the Addenda Pack, which maps the subject as a whole (location, neighbourhood, zoning, '
  + 'one aerial) but has no close-up of each parcel.';
const PARCEL_PACK_TITLE_OFF = 'Multi-parcel searches only: needs two or more parcels in the results. '
  + 'For a single parcel, the Addenda Pack\'s aerial with dimensions already covers these maps.';
// How many other parcels each "Map with" list offers, nearest first. A
// parcel mapped with a distant one would only shrink both on the page.
const PARCEL_PACK_NEAREST = 12;
let parcelPackRunning = false;
let parcelPackAbort = false;
/** The dialog's choices this session: frame id -> target frame id, or ''
 *  for "own maps". A frame absent from here takes the suggestion. */
const parcelPackChoices = new Map();

/** The highlight as it is drawn now: the result set after the as-of swap
 *  and the boundary withholding, the same terms setMapData pushes on. */
function currentHighlightFc() {
  const asOf = asOfHighlight(lastResultFc);
  const asOfFc = asOf ? asOf.fc : lastResultFc;
  const withheld = withholdChangedGeometry(asOfFc, { centroid: parcelCentrePoint });
  return withheld.withheld ? withheld.fc : asOfFc;
}

/** The pack's subjects before any merging: one per parcel or multi-roll
 *  sale that has a boundary to frame (a withheld pin has none). */
function parcelPackFrames() {
  const feats = (currentHighlightFc()?.features || [])
    .filter((f) => /Polygon$/.test(f?.geometry?.type || ''));
  return groupParcelsForSnapshots(feats).map((g) => {
    const rolls = g.members.map((f) => displayRoll(f.properties?.Roll_No_Txt) || '?');
    const muni = String(g.members[0]?.properties?.Muni_Name_With_Typ || '').trim();
    return {
      id: `${muni}|${rolls.join('_')}`,
      members: g.members,
      label: rolls.length > 3 ? `${rolls.slice(0, 3).join(', ')} +${rolls.length - 3}` : rolls.join(', '),
      muni,
      acres: addendaSubjectAcres(g.members),
      box: bboxOfFeatures(g.members),
    };
  });
}

function updateParcelPackButton() {
  if (!$parcelPackBtn || parcelPackRunning) return;
  // Multi-parcel searches only (Jason, 2026-11-23): for a single parcel the
  // Addenda Pack's aerial with dimensions already covers what this adds.
  const n = parcelPackFrames().length;
  const off = n < 2;
  $parcelPackBtn.disabled = off;
  $parcelPackBtn.classList.toggle('is-empty', off);
  $parcelPackBtn.title = off ? PARCEL_PACK_TITLE_OFF : PARCEL_PACK_TITLE_ON;
}


if ($parcelPackBtn) $parcelPackBtn.addEventListener('click', handleParcelPack);
if ($parcelPackModal) {
  for (const el of $parcelPackModal.querySelectorAll('[data-close]')) {
    el.addEventListener('click', () => $parcelPackModal.close());
  }
  $parcelPackModal.addEventListener('click', (e) => { if (e.target === $parcelPackModal) $parcelPackModal.close(); });
}

function handleParcelPack() {
  if (parcelPackRunning) { parcelPackAbort = true; return; } // second click cancels
  if (captureInFlight || $addendaPackBtn?.disabled) return;
  const frames = parcelPackFrames();
  if (!frames.length) {
    window.alert('Search for a property or import a parcel list first — the parcel pack maps each result parcel.');
    return;
  }
  if (frames.length > PARCEL_PACK_MAX) {
    window.alert(`The parcel pack maps up to ${PARCEL_PACK_MAX} parcels at a time (three maps each) and there are ${frames.length} in the results. `
      + 'Narrow the search, or untick rows in the grid, and try again. The Aerial Pack has no limit.');
    return;
  }
  if (frames.length === 1 || !$parcelPackModal) {
    runParcelPack(frames.map((f) => f.members)).catch(parcelPackFailed);
    return;
  }
  openParcelPackDialog(frames);
}

function parcelPackFailed(err) {
  console.error('parcel pack failed', err);
  window.alert(`Parcel pack failed: ${err?.message || err}`);
}

/** The effective choice for each frame: the user's, else the suggestion. */
function parcelPackMerges(frames, suggested) {
  const ids = new Set(frames.map((f) => f.id));
  const out = new Map();
  for (const f of frames) {
    const pick = parcelPackChoices.has(f.id) ? parcelPackChoices.get(f.id) : suggested.get(f.id);
    if (pick && ids.has(pick)) out.set(f.id, pick);
  }
  return out;
}

function openParcelPackDialog(frames) {
  const suggested = suggestMerges(frames);
  const fmtAcres = (ac) => (Number.isFinite(ac) ? `${ac < 10 ? ac.toFixed(2) : ac.toFixed(1)} ac` : '');
  const summarise = () => {
    const sets = applyMerges(frames, parcelPackMerges(frames, suggested)).length;
    $parcelPackSum.textContent = `${frames.length} parcels → ${sets} set${sets === 1 ? '' : 's'} of maps, ${sets * 3} images.`;
  };
  $parcelPackRows.replaceChildren();
  const merges = parcelPackMerges(frames, suggested);
  for (const f of frames) {
    const tr = document.createElement('tr');
    const cell = (text, cls) => { const td = document.createElement('td'); td.textContent = text; if (cls) td.className = cls; tr.appendChild(td); return td; };
    cell(f.label);
    cell(f.muni);
    cell(fmtAcres(f.acres), 'num');
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', `Map roll ${f.label} with`);
    sel.add(new Option('Its own maps', ''));
    const picked = merges.get(f.id) || '';
    const nearest = frames.filter((o) => o !== f)
      .map((o) => ({ o, gap: boxGapMeters(f.box, o.box) }))
      .sort((a, b) => a.gap - b.gap)
      .filter(({ o }, i) => i < PARCEL_PACK_NEAREST || o.id === picked);
    for (const { o: other } of nearest) {
      sel.add(new Option(`With ${other.label}${other.muni !== f.muni ? ` (${other.muni})` : ''}`, other.id));
    }
    sel.value = picked;
    const note = document.createElement('span');
    note.className = 'parcel-pack-suggested';
    const showNote = () => { note.textContent = sel.value && sel.value === suggested.get(f.id) ? 'suggested: small, beside it' : ''; };
    showNote();
    sel.addEventListener('change', () => {
      parcelPackChoices.set(f.id, sel.value);
      showNote();
      summarise();
    });
    const td = cell('');
    td.append(sel, note);
    $parcelPackRows.appendChild(tr);
  }
  summarise();
  $parcelPackBuild.onclick = () => {
    $parcelPackModal.close();
    runParcelPack(applyMerges(frames, parcelPackMerges(frames, suggested))).catch(parcelPackFailed);
  };
  if (!$parcelPackModal.open) $parcelPackModal.showModal();
  $parcelPackBuild.focus();
}

/** Capture the three maps for each member list and download the ZIP. */
async function runParcelPack(sets) {
  const btn = $parcelPackBtn;
  if (!btn || parcelPackRunning || captureInFlight || !sets.length) return;
  // Claimed before the wait, so a second click is a cancel rather than a
  // second pack, and the button says something while the map loads.
  parcelPackRunning = true;
  parcelPackAbort = false;
  btn.textContent = 'Parcel Pack: starting…';
  if ($addendaPackBtn) $addendaPackBtn.disabled = true;
  await mapReady;
  const camera = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
  const basemap = currentBasemapKey();
  const userMarks = { pin: !!map._resultPinOn, numbers: !!map._parcelNumbers?.visible, dims: dimsOn };
  const gridWas = gridMode;
  const fabricWas = auxOverlayOn('muniParcels');
  const highlightWas = currentHighlightFc();
  const restoreLayers = async () => {
    if (gridMode !== gridWas) await cycleGridTo(gridWas);
    await setAuxOverlay('muniParcels', fabricWas);
  };
  const withLegend = captureLegendWanted() && visibleMapLegends().length > 0;
  const total = sets.length * 3;
  let n = 0;
  const step = () => {
    if (parcelPackAbort) throw new DOMException('Parcel pack cancelled', 'AbortError');
    btn.textContent = `Parcel Pack ${++n}/${total}… (click to cancel)`;
  };
  // One subject on the map at a time: its parcels are the only highlight
  // and the only ones dimensioned.
  const setSubject = (members) => {
    showResults(map, { type: 'FeatureCollection', features: members }, { fit: false });
    setParcelDimensionData(map, members);
  };
  const used = new Set();
  const subjects = sets.map((members) => ({
    members,
    base: uniqueName(packBaseName(members), used),
    bounds: framedBounds(bboxOfFeatures(members), { padFrac: ADDENDA_CLOSE_PAD, minWidthM: ADDENDA_CLOSE_MIN_M }),
    files: [],
  }));
  const stale = [];
  const keep = (s, suffix, shot) => {
    const name = `${s.base}-${suffix}.png`;
    s.files.push({ name, data: shot.bytes });
    if (shot.stale) stale.push(name);
  };
  let fabricOn = true;
  let cancelled = false;
  try {
    // Streets first for every subject, then satellite for every subject:
    // two basemap changes for the whole pack instead of two per parcel.
    setAddendaMarks({ pin: false, numbers: false, dims: false });
    await setAuxOverlay('muniParcels', true);
    fabricOn = auxOverlayOn('muniParcels');
    await cycleGridTo(null);
    for (const s of subjects) {
      step();
      setSubject(s.members);
      setParcelDimensionsVisible(map, false);
      keep(s, 'site-map', await captureAddendaView(s.bounds, 'streets',
        { withLegend, cornerLabel: 'Site Map — Assessment Parcels' }));
      step();
      setParcelDimensionsVisible(map, true);
      keep(s, 'site-map-dimensions', await captureAddendaView(s.bounds, 'streets',
        { withLegend, cornerLabel: 'Site Map — Assessment Parcels',
          scaleNote: 'Not a legal survey - site dimensions are approximate' }));
    }
    setParcelDimensionsVisible(map, false);
    await restoreLayers();
    for (const s of subjects) {
      step();
      setSubject(s.members);
      keep(s, 'aerial-close', await captureAddendaView(s.bounds, 'satellite',
        { withLegend, cornerLabel: 'Aerial View — Close-up (Subject Highlighted)' }));
    }
  } catch (err) {
    if (err?.name !== 'AbortError') throw err;
    cancelled = true;
  } finally {
    // Put the user's map back exactly as it was, whatever happened above.
    await restoreLayers().catch(() => {});
    showResults(map, highlightWas, { fit: false });
    setParcelDimensionData(map, highlightWas.features || []);
    setAddendaMarks(userMarks);
    setBasemapByKey(basemap);
    map.jumpTo(camera);
    parcelPackRunning = false;
    parcelPackAbort = false;
    if ($addendaPackBtn) $addendaPackBtn.disabled = false;
    btn.innerHTML = PARCEL_PACK_LABEL;
    updateParcelPackButton();
  }
  if (cancelled) { setCount('Parcel pack cancelled.'); return; }
  const attribEl = $mapEl.querySelector('.maplibregl-ctrl-attrib-inner') || $mapEl.querySelector('.maplibregl-ctrl-attrib');
  const credit = attribEl ? attribEl.innerText.replace(/\s+/g, ' ').trim() : '';
  const stamp = localDateStamp();
  const describe = (s) => {
    const rolls = s.members.map((f) => displayRoll(f.properties?.Roll_No_Txt) || '?').join(', ');
    const ac = addendaSubjectAcres(s.members);
    return `${`${s.base}-*.png`.padEnd(36)}Roll${s.members.length > 1 ? 's' : ''} ${rolls}, `
      + `${addendaMuniLabel(s.members[0]?.properties) || s.members[0]?.properties?.Muni_Name_With_Typ || ''}`
      + `${Number.isFinite(ac) ? `, ${ac.toFixed(2)} ac` : ''}`
      + `${s.members.length > 1 ? ` (${s.members.length} parcels on one set of maps)` : ''}`;
  };
  const readme = [
    `Manitoba Parcel Search — parcel pack, ${stamp}`,
    '',
    `${subjects.length} set${subjects.length === 1 ? '' : 's'} of three maps, each framed on its parcel and the lots adjoining it:`,
    '  -site-map.png             Streets and assessment parcels, the parcel highlighted',
    '  -site-map-dimensions.png  The same map with the parcel\'s side lengths (approximate; not a legal survey)',
    '  -aerial-close.png         Satellite close-up, the parcel highlighted',
    '',
    ...subjects.map(describe),
    '',
    `Every map is ${CAPTURE_W} x ${CAPTURE_H} px (6.5 x 3.5 in at 300 dpi) with a scale bar (measured at the map centre)`,
    'and a north arrow.',
    ...(!fabricOn ? ['', 'The Assessment Parcels layer could not be loaded, so the site maps show the highlighted parcel without the lots around it.'] : []),
    ...(stale.length ? ['', `Still loading when captured (rebuild if a layer looks incomplete): ${stale.join(', ')}`] : []),
    ...(credit ? ['', `Map data: ${credit}`] : []),
    '',
  ].join('\r\n');
  const files = subjects.flatMap((s) => s.files);
  files.push({ name: 'README.txt', data: new TextEncoder().encode(readme) });
  const zipName = captureFilename('zip').replace(/map-(\d{4}-\d{2}-\d{2})\.zip$/, 'parcel-pack-$1.zip');
  openPackReview({ title: 'Parcel Pack', files, zipName, stale });
  setCount(`Built ${total} parcel pack maps (${subjects.length} parcel set${subjects.length === 1 ? '' : 's'}): review them in the pop-up, then download.`);
}

// ---------- Pack review ----------
//
// Both packs open here instead of saving the ZIP straight away (Jason,
// 2026-11-25, as in the Winnipeg app): a thumbnail of every map, so a blank
// or half-loaded one is caught before it reaches a report, with Download all
// (ZIP) as the main action and a Download on each map for when only one is
// wanted. Clicking a thumbnail shows it full size. The ZIP is built only when
// asked for; the object URLs are released when the window closes.

function openPackReview({ title, files, zipName, stale = [], note = '' }) {
  const modal = document.getElementById('pack-review-modal');
  if (!modal) {
    packFilesAs(files, packFormat()).then((out) => downloadBlob(buildStoreZip(out), zipName));
    return;
  }
  const grid = document.getElementById('pack-review-grid');
  const sum = document.getElementById('pack-review-summary');
  const zoom = document.getElementById('pack-review-zoom');
  const zoomImg = document.getElementById('pack-review-zoom-img');
  const zoomCap = document.getElementById('pack-review-zoom-cap');
  const allBtn = document.getElementById('pack-review-all');
  document.getElementById('pack-review-title').firstChild.textContent = `${title} `;
  document.getElementById('pack-review-zip').textContent = zipName;
  const staleSet = new Set(stale);
  const images = files.filter((f) => /\.(png|jpe?g)$/i.test(f.name));
  const typeOf = (name) => (/\.jpe?g$/i.test(name) ? 'image/jpeg' : 'image/png');
  const urls = [];
  grid.replaceChildren();
  for (const f of images) {
    const url = URL.createObjectURL(new Blob([f.data], { type: typeOf(f.name) }));
    urls.push(url);
    const card = document.createElement('figure');
    card.className = 'pack-review-card';
    if (staleSet.has(f.name)) card.classList.add('is-stale');
    const thumb = document.createElement('button');
    thumb.type = 'button';
    thumb.className = 'pack-review-thumb';
    thumb.title = 'Show full size';
    const img = document.createElement('img');
    img.src = url;
    img.alt = f.name;
    img.loading = 'lazy';
    thumb.appendChild(img);
    thumb.addEventListener('click', () => {
      zoomImg.src = url;
      zoomCap.textContent = f.name;
      zoom.hidden = false;
    });
    const cap = document.createElement('figcaption');
    const name = document.createElement('span');
    name.className = 'pack-review-name';
    name.textContent = f.name;
    cap.appendChild(name);
    if (staleSet.has(f.name)) {
      const warn = document.createElement('span');
      warn.className = 'pack-review-warn';
      warn.textContent = 'may be incomplete';
      warn.title = 'A layer was still loading when this map was captured. Check it, and rebuild the pack if it looks wrong.';
      cap.appendChild(warn);
    }
    const dl = document.createElement('button');
    dl.type = 'button';
    dl.className = 'parcel-list-modal-btn pack-review-dl';
    dl.textContent = 'Download';
    dl.addEventListener('click', () => packBusy(dl, async () => {
      if (packFormat() === 'jpg' && /\.png$/i.test(f.name)) {
        downloadBlob(new Blob([await pngBytesToJpeg(f.data)], { type: 'image/jpeg' }), jpgName(f.name));
      } else {
        downloadBlob(new Blob([f.data], { type: typeOf(f.name) }), f.name);
      }
    }));
    cap.appendChild(dl);
    card.append(thumb, cap);
    grid.appendChild(card);
  }
  const mb = files.reduce((n, f) => n + (f.data?.length || 0), 0) / 1048576;
  const allJpeg = images.every((f) => /\.jpe?g$/i.test(f.name));
  const noun = allJpeg ? 'photo' : 'map';
  // The Aerial Pack is JPEG already; the Save as choice is only for PNG packs.
  const fmtWrap = document.getElementById('pack-review-format-wrap');
  if (fmtWrap) fmtWrap.hidden = allJpeg;
  sum.textContent = `${images.length} ${noun}${images.length === 1 ? '' : 's'}, ${mb.toFixed(1)} MB${allJpeg ? '' : ' as PNG'}`
    + (stale.length ? ` · ${stale.length} may be incomplete` : '')
    + (note ? ` · ${note}` : '');
  allBtn.onclick = () => packBusy(allBtn, async () => {
    downloadBlob(buildStoreZip(await packFilesAs(files, packFormat())), zipName);
  });
  zoom.hidden = true;
  zoom.onclick = () => { zoom.hidden = true; };
  const release = () => {
    for (const u of urls) URL.revokeObjectURL(u);
    grid.replaceChildren();
    zoomImg.removeAttribute('src');
    modal.removeEventListener('close', release);
  };
  modal.addEventListener('close', release);
  if (!modal.open) modal.showModal();
  allBtn.focus();
}

// JPG (each map under 1 MB) or PNG for the Addenda / Parcel Pack downloads;
// remembered. Same as Winnipeg (2026-12-07, lib/packImageFormat.js).
const PACK_FORMAT_KEY = 'mbps.packImageFormat';
function packFormat() {
  const sel = document.getElementById('pack-review-format');
  return sel?.value === 'png' ? 'png' : 'jpg';
}

/** Run a download that may take a few seconds (JPEG encoding), the button
 *  disabled and saying so meanwhile. */
async function packBusy(btn, fn) {
  if (btn.disabled) return;
  const text = btn.textContent;
  btn.disabled = true;
  if (packFormat() === 'jpg') btn.textContent = 'Converting…';
  try {
    await fn();
  } catch (err) {
    console.error('pack download failed', err);
    alert(`Could not save: ${err?.message || err}`);
  } finally {
    btn.disabled = false;
    btn.textContent = text;
  }
}

function wirePackReview() {
  const modal = document.getElementById('pack-review-modal');
  if (!modal) return;
  const fmt = document.getElementById('pack-review-format');
  if (fmt) {
    try { if (localStorage.getItem(PACK_FORMAT_KEY) === 'png') fmt.value = 'png'; } catch { /* private mode */ }
    fmt.addEventListener('change', () => {
      try { localStorage.setItem(PACK_FORMAT_KEY, fmt.value); } catch { /* private mode */ }
    });
  }
  for (const el of modal.querySelectorAll('[data-close]')) el.addEventListener('click', () => modal.close());
  // Escape closes the full-size view first, then the window.
  modal.addEventListener('cancel', (e) => {
    const zoom = document.getElementById('pack-review-zoom');
    if (zoom && !zoom.hidden) { e.preventDefault(); zoom.hidden = true; }
  });
}
wirePackReview();
/**
 * Empty the Roll # field when a different municipality is picked.
 *
 * A roll number only means anything inside its municipality — roll 3600 is a
 * different property in Woodlands than in Brandon — so rolls left over from
 * the previous selection are not a narrower search, they are the wrong one.
 * They either return nothing or, worse, return somebody else's parcel
 * (Jason, 2026-09-08).
 *
 * Only on picking an actual municipality. Clearing the dropdown back to blank
 * is how you widen a search, and wiping the rolls the user just typed would
 * be taking work away rather than preventing a mistake.
 *
 * The hidden #roll input backs a chip-input UI whose values live in a closure
 * (lib/chipInput.js), so setting .value alone would empty the search while
 * leaving the chips on screen — the reseed event is what makes the two agree.
 */
function clearRollsOnMuniChange() {
  if (!$municipality.value || !$roll || !$roll.value) return;
  $roll.value = '';
  $roll.dispatchEvent(new CustomEvent('chip-input:reseed', { bubbles: true }));
}

$municipality.addEventListener('change', () => {
  clearRollsOnMuniChange();
  refilterCategoryDropdowns();
  resetMuniParcelsToggle();
  resetMascAndGridToggles();
  updateMuniWebsiteButton();
  // Reset the PD button until the next search resolves the planning
  // district from the dev-plan layer's PLANNINGDISTRICT field.
  setExternalLinkButton($pdWebsiteBtn, null, 'PD Website ↗', 'Run a search to detect the planning district');
  // If the Zoning Layer / Dev Plan Layer are currently active, swap
  // their data to match the new muni. Skipped quietly when neither
  // layer is on; doesn't refetch when the new muni already matches.
  refreshOverlayLayersForMuniChange();
  // Blue-outline the selection on the boundary layer, so a muni picked
  // by clicking the map confirms itself where the click landed — and one
  // picked from the list is findable on the map without reading labels.
  paintSelectedMuniBoundary();
  // Zoom the map to the selected muni's bounds so the user lands in
  // the right place before running a search. Skipped if either the
  // boundaries FC hasn't loaded yet or the selection cleared.
  zoomMapToSelectedMuni();
  // With no results, Prior outlines is scoped to this dropdown.
  refreshPriorOutlinesForResults();
});

/**
 * Fly the map to the bounding box of the currently-selected muni in
 * the dropdown. No-op when no muni is selected, when the boundaries
 * FC hasn't loaded yet, or when no matching feature exists.
 */
function zoomMapToSelectedMuni() {
  const feat = findMuniBoundaryFeature($municipality.value);
  if (!feat) return;
  mapReady.then(() => flyToFeature(map, feat));
}

/**
 * The Property Search dropdown option for a municipality name, or null.
 *
 * The dropdown carries Roll-Entry's Muni_Name_With_Typ, which can differ
 * from the boundary file's MUNI_LIST_NAME_WITH_TYPE in punctuation and
 * accents, so an exact match is tried first and a normalized one second —
 * the same tolerant pairing findMuniBoundaryFeature() does in the other
 * direction. A null means the municipality has no parcels in the archive
 * and therefore no option, which every caller treats as "leave the
 * dropdown alone" rather than "blank it".
 */
function findMuniOption(muniName) {
  if (!muniName) return null;
  const key = normalizeMuniKey(muniName);
  return Array.from($municipality.options)
    .find((o) => o.value && (o.value === muniName || normalizeMuniKey(o.value) === key)) || null;
}

/**
 * Municipality rows for the map's search box (lib/placeSearch.js).
 *
 * All 183 boundaries, not just the searchable ones: a municipality with no
 * parcel data is still a real place on the map worth flying to, and telling
 * the user it has no data is a better answer than silently not finding it.
 * The row carries `selectable` so the box can say which is which.
 *
 * The geometry-free half is memoized — the boundary FC never changes within
 * a session — but `selectable` is recomputed on every call, because the
 * dropdown populates asynchronously after boot and a list cached on the
 * first keystroke would mark all 183 unselectable for the rest of the
 * session.
 */
let _muniSearchBase = null;
async function muniSearchRows() {
  if (!_muniSearchBase) {
    const fc = muniBoundariesFc || await muniBoundariesPromise;
    if (!fc?.features) return [];   // not cached: a later keystroke retries
    _muniSearchBase = fc.features
      .map((f) => f.properties || {})
      .filter((p) => p.MUNI_LIST_NAME_WITH_TYPE)
      // No shortName: searchMunis derives it from the name, which is the
      // only form that works on BOTH boundary sources. The checked-in
      // GeoJSON carries MUNI_LIST_NAME, but the live ArcGIS service this
      // actually runs on does not request that field (see arcgis.js
      // fetchMunicipalBoundaries outFields), so reading it here would look
      // right in the test and fall back to "HANOVER (RM)" in the browser.
      .map((p) => ({
        name: p.MUNI_LIST_NAME_WITH_TYPE,
        type: p.MUNI_TYPE || '',
      }));
  }
  return _muniSearchBase.map((m) => ({ ...m, selectable: !!findMuniOption(m.name) }));
}


/**
 * A municipality was chosen in the map's search box.
 *
 * Selecting it in the dropdown is the whole point — the box exists so a
 * municipality can be reached by typing four letters instead of scrolling a
 * 183-row select — and the dropdown's own change handler then does the rest
 * of the work it always does: overlay swap, blue selection outline, URL
 * state, and a fly to the municipality's bounds.
 *
 * The two cases that handler cannot cover are handled here:
 *
 *   * the municipality is ALREADY selected, so no change event fires and
 *     nothing would move — but the user just asked to go there, so fly;
 *   * the municipality has no parcel data and so no dropdown option. The
 *     dropdown is left untouched (blanking a loaded selection because
 *     somebody looked up Aghaming would be worse than doing nothing) and
 *     the fly and the outline are done directly. That leaves the outline
 *     naming a different municipality than the dropdown until the next
 *     muni change repaints it, which is the honest reading: the outline
 *     marks what was just looked up.
 *
 * Any place pin from an earlier search is cleared either way — the pin means
 * "the place you just looked up", and that is now this municipality.
 */
function handleMuniPick(hit) {
  const feat = findMuniBoundaryFeature(hit.name);
  const opt = hit.selectable ? findMuniOption(hit.name) : null;
  clearPlacePin();

  if (opt && $municipality.value !== opt.value) {
    $municipality.value = opt.value;
    $municipality.dispatchEvent(new Event('change', { bubbles: true }));
    return;   // the change handler flies and paints the outline
  }

  if (!feat) return;
  mapReady.then(() => {
    flyToFeature(map, feat);
    if (!opt) setMuniBoundarySelected(map, feat.properties?.MUNI_LIST_NAME_WITH_TYPE || null);
  });
}

/**
 * A place was chosen in the map's search box (lib/placeSearch.js).
 *
 * Three things happen, in this order:
 *
 *   1. The municipality dropdown is set to the RM the place falls in, so
 *      the answer to "what RM is Souris in?" is not just displayed but
 *      *loaded* — Search is one click away without retyping anything.
 *   2. That dispatch runs the normal muni-change side effects (overlay
 *      swap, boundary outline, URL state) — including a fly to the whole
 *      RM's bounds.
 *   3. We then fly to the town itself, which supersedes step 2's wider
 *      framing. Scheduled a macrotask later so it lands after the change
 *      handler's own mapReady continuation; both animations start within
 *      a frame of each other, so the RM flight never visibly begins and
 *      the user sees one smooth flight to the town.
 *
 * Places in unorganized territory carry no muni and skip step 1, as do
 * places whose RM has no dropdown option — the muni picker already treats
 * a missing option as "nothing to select" rather than blanking the field,
 * since a muni with no parcels has nothing to search.
 */
function handlePlacePick(hit, { zoom } = {}) {
  if (!hit) return;
  // Municipality rows come through the same callback and mean something
  // else entirely — no pin, and the frame is the whole municipality.
  if (hit.kind === 'muni') { handleMuniPick(hit); return; }

  if (hit.muni) {
    const opt = findMuniOption(hit.muni);
    if (opt && $municipality.value !== opt.value) {
      $municipality.value = opt.value;
      $municipality.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  mapReady.then(() => setTimeout(() => showPlacePin(map, hit, { zoom }), 0));
}
// The "Min #" number input is only meaningful when Min DU is selected.
// Disable it otherwise so users can't type a value that has no effect.
$duMode.addEventListener('change', () => {
  const enableMin = $duMode.value === 'min';
  $duMin.disabled = !enableMin;
  if (!enableMin) $duMin.value = '';
  if (enableMin && !$duMin.value) $duMin.value = '1';
});

// CSV-upload mode: when csvFullRows is populated, changing any of the
// ---------- Far-flung sale flagging (phase 2: flag only) ----------

// The THRESHOLD is persisted so a value tuned for one job carries into the
// next — the same reasoning as the column presets — because marking alone
// removes nothing. The EXCLUDE toggle is deliberately NOT persisted; the key
// below survives only so an already-stored value can be cleared away. See
// resetFarFlungExclude.
const FAR_FLUNG_STORAGE_KEY = 'mbps_far_flung_km_v1';
const FAR_FLUNG_EXCLUDE_KEY = 'mbps_far_flung_exclude_v1';
// The state every session starts in. Mirrors the `checked` attribute and the
// `data-default` segment in index.html; all three have to agree or the pill,
// the filter and the shared link disagree about what the default is.
const FAR_FLUNG_EXCLUDE_DEFAULT = true;

/** Is the exclude toggle on? Off unless explicitly enabled — an upload
 *  never hides sales until the user asks it to. */
function farFlungExcludeOn() {
  return !!($farFlungExclude?.checked) && farFlungThresholdKm() != null;
}

/** Current threshold in km, or null when flagging is off (blank / 0 /
 *  junk input). Read fresh on every use so the grid and the popup can
 *  never disagree about what counts as far-flung. */
function farFlungThresholdKm() {
  const raw = parseFloat($farFlungKm?.value);
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

function loadFarFlungThreshold() {
  if (!$farFlungKm) return;
  let stored = null;
  try { stored = localStorage.getItem(FAR_FLUNG_STORAGE_KEY); } catch {}
  // A stored empty string is a deliberate "flagging off" and must
  // survive a reload; only a genuinely absent key falls back to the
  // calibrated default.
  $farFlungKm.value = stored == null ? String(DEFAULT_FAR_FLUNG_KM) : stored;
}

function saveFarFlungThreshold() {
  try { localStorage.setItem(FAR_FLUNG_STORAGE_KEY, $farFlungKm?.value ?? ''); } catch {}
}

/**
 * Start every session at the Exclude DEFAULT, never at a remembered value.
 *
 * Exclude ships on since 2026-09-22 (Jason): a portfolio or estate sale
 * spread across a wide area has a blended $/Acre that is not a local
 * comparable, so leaving those out is the normal starting point.
 *
 * What this function is actually for is unchanged by that, and is worth
 * keeping straight because the two look similar and are not. Exclude used to
 * PERSIST under FAR_FLUNG_EXCLUDE_KEY, on the same reasoning as the threshold
 * beside it. That reasoning does not carry: the threshold only MARKS sales,
 * so keeping it between jobs costs nothing, while Exclude REMOVES rows from
 * the table, the map and the CSV export. Persisted, it was a filter that
 * silently dropped comparables months after it was switched on — and it rode
 * into every shared pl= link, so a recipient saw a different set of sales
 * with nothing on screen saying why. Found 2026-09-13 when a production URL
 * carried farflung:exclude that nobody had set that day.
 *
 * A fixed default is not that bug. It is the same every session, the pill
 * shows it, the filter chips name it, and the URL writer records the state
 * when the user moves OFF it — see the `data-default` marking on the Exclude
 * segment. What must never come back is the REMEMBERED value, so the stored
 * key is still removed rather than merely ignored: a browser holding '1' (or
 * '0') from the old build cannot resurrect or suppress the setting.
 */
function resetFarFlungExclude() {
  if (!$farFlungExclude) return;
  try { localStorage.removeItem(FAR_FLUNG_EXCLUDE_KEY); } catch {}
  $farFlungExclude.checked = FAR_FLUNG_EXCLUDE_DEFAULT;
  // Set without a change event, so repaint the Keep / Exclude pill by hand.
  pillPainters.farflung?.();
}

/**
 * Stamp `_farFlungReason` onto every row's parcel and update the
 * "N sales flagged" label beside the threshold input.
 *
 * Stamping happens across the WHOLE row set, not the rendered page:
 * the map source holds every parcel, and its popup reads the same
 * property the grid badge does, so a page-scoped pass would leave most
 * parcels with a stale or missing reason. The reason depends on the
 * user's current threshold rather than on anything intrinsic to the
 * parcel, which is why it's derived per render instead of at upload.
 *
 * Counts distinct SALES, not rows — a 14-parcel portfolio sale is one
 * flagged sale, and reporting 14 would badly overstate the problem.
 * Parcels are reported alongside so the eventual exclude toggle's
 * impact is legible before it exists.
 */
function applyFarFlungFlags(rows) {
  const threshold = farFlungThresholdKm();
  for (const row of rows || []) {
    const p = row?.parcel?.properties;
    if (!p) continue;
    const why = threshold == null ? '' : farFlungReason(p, threshold);
    p._farFlungReason = why || null;
  }
  // The tally counts against the UNFILTERED upload, not the rows being
  // rendered. Once Exclude is ticked the flagged rows are gone from
  // `rows`, and counting those would report "none flagged" at the exact
  // moment six sales are being hidden — the opposite of the truth.
  const tally = countFarFlung(csvFullRows ?? rows, threshold);
  if ($farFlungCount) {
    const source = csvFullRows ?? rows;
    // Silent unless the filter is actually biting. Its controls now live
    // behind the Additional-filters disclosure, so this line is the only
    // thing on screen that can reveal a hidden filter is marking or
    // dropping comps — and a permanent "none flagged" beside no visible
    // control would be noise that trains the eye to skip it.
    //
    // It names itself for the same reason: with the threshold input out
    // of sight, "4 sales flagged" alone doesn't say what flagged them.
    if (threshold == null || !source || source.length === 0 || tally.sales === 0) {
      $farFlungCount.textContent = '';
      $farFlungCount.removeAttribute('title');
      $farFlungCount.classList.remove('has-flagged');
    } else {
      const verb = farFlungExcludeOn() ? 'excluded' : 'flagged';
      $farFlungCount.textContent =
        `⚠ Far-Flung: ${tally.sales} sale${tally.sales === 1 ? '' : 's'} · ${tally.parcels} parcels ${verb}`;
      $farFlungCount.title = farFlungExcludeOn()
        ? `Sales whose parcels lie more than ${threshold} km apart are being REMOVED from the table, map and export. Change the threshold or switch Flagged to Keep under Refine results.`
        : `Sales whose parcels lie more than ${threshold} km apart are marked with a ⚠ on $/Acre. Nothing is removed unless Flagged is set to Exclude under Refine results.`;
      $farFlungCount.classList.add('has-flagged');
    }
  }
  return tally;
}

/** Distinct far-flung SALES and their parcel count across `rows`. Sales
 *  rather than rows because a 14-parcel portfolio sale is one sale, and
 *  reporting 14 would badly overstate how much is being set aside. */
function countFarFlung(rows, threshold) {
  const sales = new Set();
  let parcels = 0;
  if (threshold == null) return { sales: 0, parcels: 0 };
  for (const row of rows || []) {
    const p = row?.parcel?.properties;
    if (!p || !isFarFlungSale(p, threshold)) continue;
    parcels++;
    if (p._saleGroupId != null) sales.add(p._saleGroupId);
  }
  return { sales: sales.size, parcels };
}

if ($farFlungKm) {
  loadFarFlungThreshold();
  resetFarFlungExclude();
  const onFarFlungChange = () => {
    saveFarFlungThreshold();
    // In CSV mode the threshold is a real filter input, so route through
    // the same path every other sales filter uses — it re-filters,
    // re-renders, re-pushes the map source and rewrites the count line.
    if (csvFullRows != null) { refilterCsvIfActive(); return; }
    if (currentRows.length === 0) { applyFarFlungFlags(currentRows); return; }
    // Outside CSV mode there's nothing to filter; just refresh badges.
    renderTable(currentRows, { resetPage: false });
    // renderTable re-stamps _farFlungReason on the feature properties,
    // but MapLibre holds its own copy of the GeoJSON — without pushing
    // the source again the popup would keep quoting the old threshold.
    // `fit: false` so tuning the number doesn't move the camera.
    setMapData(
      { type: 'FeatureCollection', features: currentRows.map((r) => r.parcel) },
      lastZoningFc || EMPTY_FC,
      lastDevPlanFc || EMPTY_FC,
      { fit: false },
    );
  };
  $farFlungKm.addEventListener('input', onFarFlungChange);
  $farFlungKm.addEventListener('change', onFarFlungChange);
  $farFlungExclude?.addEventListener('change', onFarFlungChange);
}

// Other Searches filters re-filters the displayed table + map subset
// against the loaded sales without re-fetching. Outside CSV mode
// these listeners are no-ops (Search button still drives the SQL).
const SALES_REFILTER_INPUTS = [
  $zoneCategory, $changedStatus, $duMode, $duMin, $sizeLow, $sizeHigh, $vacantImproved,
  $saleDateFrom, $saleDateTo, $asmtClass, $zoningFilterEl, $zoneCatFilterEl,
  $primaryPropEl,
  $distanceMax, $salesPlan,
  $salesStreetName, $salesPpaLow, $salesPpaHigh, $saleAsmtMax,
  $salesPriceLow, $salesPriceHigh, $salesN1, $salesOutline, $salesCondo, $salesGroupSize, $excludeNominal,
].filter(Boolean);
for (const el of SALES_REFILTER_INPUTS) {
  el.addEventListener('change', refilterCsvIfActive);
  el.addEventListener('input',  refilterCsvIfActive);
}

/**
 * "Reset filters" on the filtered-to-zero empty state: put every text box and
 * dropdown that narrows the loaded sales back to the value the page ships
 * with, and empty the two zoning pickers. The on/off pills (Exclude nominal,
 * Far-Flung Exclude) are left alone: on IS their default, and the size unit,
 * the ticked municipalities and drawn shapes are not touched either. Whatever
 * still hides sales afterwards is named in the empty state's breakdown.
 */
function resetSalesFilters() {
  const changed = [];
  for (const el of SALES_REFILTER_INPUTS) {
    if (el.tagName === 'SELECT') {
      const def = [...el.options].findIndex((o) => o.defaultSelected);
      const idx = def < 0 ? 0 : def;
      if (el.selectedIndex !== idx) { el.selectedIndex = idx; changed.push(el); }
    } else if (el.tagName === 'INPUT' && el.type !== 'checkbox') {
      if (el.value !== el.defaultValue) { el.value = el.defaultValue; changed.push(el); }
    }
  }
  if (!zoningFilter.isEmpty()) zoningFilter.clear();
  if (!zoneCatFilter.isEmpty()) zoneCatFilter.clear();
  // 'change' rather than a bare refilter: other listeners on these controls
  // (the active-filter badge, the saved URL state) must hear about it too.
  for (const el of changed) el.dispatchEvent(new Event('change', { bubbles: true }));
  refilterCsvIfActive();
}

/**
 * Put the whole Refine results group back to what the page ships with (Jason,
 * 2026-12-14): Clear search calls this so a new search does not start with
 * the last one's size, $/Ac, zoning or structure filters still narrowing it.
 *
 * Differs from resetSalesFilters above in scope. That one covers every input
 * that can hide a loaded sale, wherever it sits; this one is exactly the
 * Refine disclosure, so the subject and its radius are left alone, and it
 * takes in what the other skips: the class and structure pickers, the size
 * unit, the Bldg Threshold and its %/$ pill, and Flagged back to Exclude.
 * Walks the group so a control added later is covered.
 *
 * The Far-Flung km threshold is the one exception. It is a saved preference
 * that only marks sales, and it has no shipped value in the markup to go back
 * to, so it stays as set.
 */
function resetRefineResults() {
  const $group = document.querySelector('details.more-filters');
  if (!$group) return;
  // The pill first: its click handler rewrites the threshold box for the mode.
  const $pct = $group.querySelector('.vacant-mode-btn[data-mode="pct"]');
  if ($pct && !$pct.classList.contains('active')) $pct.click();
  for (const el of $group.querySelectorAll('select, input')) {
    // A multi-select's own tick boxes are cleared through its filter below.
    if (el.closest('.multiselect') || el === $farFlungKm) continue;
    let changed = false;
    if (el.tagName === 'SELECT') {
      const def = [...el.options].findIndex((o) => o.defaultSelected);
      const idx = def < 0 ? 0 : def;
      if (el.selectedIndex !== idx) { el.selectedIndex = idx; changed = true; }
    } else if (el.type === 'checkbox') {
      if (el.checked !== el.defaultChecked) { el.checked = el.defaultChecked; changed = true; }
    } else if (el.value !== el.defaultValue) {
      el.value = el.defaultValue;
      changed = true;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (changed) el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  for (const f of [asmtClassFilter, primaryPropFilter, zoningFilter, zoneCatFilter]) {
    if (!f.isEmpty()) f.clear();
  }
  refilterCsvIfActive();
  renderSalesFiltersBadge();
}

/**
 * The block under an empty grid. Three states: nothing searched yet
 * (Property Search), no sales loaded (Sales Analysis: the two ways to load
 * some), and sales loaded but all hidden by filters, which used to show the
 * "Search by roll number… to begin" prompt as though nothing were loaded.
 */
function renderResultsEmpty(rowCount = currentRows.length) {
  const $el = document.getElementById('results-empty');
  if (!$el) return;
  $el.hidden = rowCount > 0;
  if (rowCount > 0) return;
  const state = csvFullRows != null ? 'filtered'
    : getActiveTab() === 'sales' ? 'sales' : 'property';
  for (const $s of $el.querySelectorAll('[data-empty-state]')) {
    $s.hidden = $s.dataset.emptyState !== state;
  }
  if (state === 'sales') {
    // With a database connected the folder is already chosen; loading from
    // it is the sidebar's Search, so say that instead of offering the picker.
    const dbConnected = !!document.getElementById('sales-db-empty')?.hidden;
    const $folder = document.getElementById('empty-choose-folder');
    const $hint = document.getElementById('empty-sales-db-hint');
    if ($folder) $folder.hidden = dbConnected;
    if ($hint) $hint.hidden = !dbConnected;
  }
  if (state === 'filtered') {
    const wf = lastSalesWaterfall;
    const loaded = wf?.loaded || 0;
    const $n = document.getElementById('empty-filtered-count');
    if ($n) {
      $n.textContent = loaded
        ? `0 of ${loaded} ${loaded === 1 ? 'sale matches' : 'sales match'} these filters`
        : '0 sales match these filters';
    }
    const steps = (wf?.steps || []).filter((s) => s.removed > 0);
    const $why = document.getElementById('empty-filtered-why');
    if ($why) {
      $why.hidden = steps.length === 0;
      $why.textContent = steps.length
        ? `Hidden by: ${steps.map((s) => `${s.label} (${s.removed})`).join(', ')}`
        : '';
    }
  }
}
// The sticky sidebar and the map sizing sit below the top bar by
// --topbar-height. The bar grows when its labels wrap (narrow windows, browser
// zoom), and with a fixed 52px it then covered the sidebar's tab strip; keep
// the variable equal to the bar's real height. Phone mode sets its own value
// on <body>, which still wins there.
{
  const $bar = document.querySelector('.topbar');
  if ($bar && typeof ResizeObserver === 'function') {
    const sync = () => document.documentElement.style.setProperty('--topbar-height', `${$bar.offsetHeight}px`);
    new ResizeObserver(sync).observe($bar);
    sync();
  }
}
// Top-bar menus (Tools, Data): one open at a time, closed by a click
// elsewhere, by Escape, and by choosing something inside the Tools list or
// the Data panel's Property Data Status button.
{
  const menus = [...document.querySelectorAll('.topbar-details')];
  const closeAll = (except) => { for (const m of menus) if (m !== except) m.open = false; };
  for (const m of menus) {
    m.addEventListener('toggle', () => { if (m.open) closeAll(m); });
    m.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !m.open) return;
      m.open = false;
      m.querySelector('summary')?.focus();
    });
  }
  document.addEventListener('click', (e) => {
    const inside = e.target.closest?.('.topbar-details');
    if (!inside) closeAll(null);
    else if (e.target.closest('.topbar-menu-panel a, #data-status-open')) inside.open = false;
  });
}
document.getElementById('empty-upload-sales')?.addEventListener('click', () => {
  document.getElementById('sales-source-tab-manual')?.click();
  $salesUploadInput?.click();
});
document.getElementById('empty-choose-folder')?.addEventListener('click', () => {
  document.getElementById('sales-source-tab-db')?.click();
  document.getElementById('sales-db-import')?.click();
});
document.getElementById('empty-reset-filters')?.addEventListener('click', resetSalesFilters);
// Banners belong to the tab that raised them. With an empty grid the status
// line is only ever a "nothing found" or leftover message from the tab being
// left, so drop it; a line describing rows still on screen stays.
onTabChange(() => {
  if (currentRows.length === 0 && csvFullRows == null && !$search.disabled) setCount('');
  renderResultsEmpty();
});
renderResultsEmpty();

// ---------- "Additional filters" active-filter warning (Sales Analysis) ----------
//
// The disclosure under the far-flung row is collapsed by default, and the
// Far-Flung threshold + Exclude inside it persist between sessions, so a
// filter set there can drop comps with nothing on screen to say so
// (Jason, 2026-09-05). Two places say so now, both fed by
// lib/salesFilterChips.js: a warning badge in the disclosure's summary,
// visible open or closed, naming each control that is set; and a note on
// the count line above the table (refilterCsvIfActive), where the eye is
// when the results look thin.
//
// The Bldg Threshold controls are declared much further down the module
// (Phase 6), so they are looked up per call rather than captured here — a
// module-level const would be in TDZ at this point (see the note above
// refreshVacancyAndRefilter for what that did last time).

function readSalesFilterState() {
  const $thr  = document.getElementById('vacant-threshold');
  const $pill = document.querySelector('.vacant-mode-pill .vacant-mode-btn.active');
  return {
    plan: $salesPlan?.value,
    streetName: $salesStreetName?.value,
    sizeUom: getSizeUom(),
    sizeLow: $sizeLow?.value,
    sizeHigh: $sizeHigh?.value,
    ppaLow: $salesPpaLow?.value,
    ppaHigh: $salesPpaHigh?.value,
    priceLow: $salesPriceLow?.value,
    priceHigh: $salesPriceHigh?.value,
    zoning: zoningFilter.getSelected(),
    zoneCat: zoneCatFilter.getSelected(),
    groupSize: $salesGroupSize?.value,
    n1: $salesN1?.value,
    outline: $salesOutline?.value,
    condo: $salesCondo?.value,
    vacantImproved: $vacantImproved?.value,
    vacantThreshold: $thr?.value,
    vacantMode: $pill?.dataset.mode,
    saleAsmtMax: $saleAsmtMax?.value,
    farFlungKm: $farFlungKm?.value,
    farFlungExclude: !!$farFlungExclude?.checked,
    subjectRoll: $subjectRoll?.value,
    hasSubject: !!subjectCentroid,
    distanceMax: $distanceMax?.value,
  };
}

/** Repaint the summary badge; returns the chips so the count line can reuse them. */
function renderSalesFiltersBadge() {
  const badge = document.getElementById('sales-filters-badge');
  const chips = salesFilterChips(readSalesFilterState());
  if (!badge) return chips;
  if (chips.length === 0) {
    badge.hidden = true;
    badge.textContent = '';
    badge.removeAttribute('title');
    return chips;
  }
  badge.hidden = false;
  badge.textContent = `⚠ ${salesFilterChipText(chips)}`;
  badge.title = `${chips.length} filter${chips.length === 1 ? '' : 's'} set — `
    + chips.map((c) => c.detail).join('; ');
  return chips;
}

// Delegated so every control the badge reports is covered — the text and
// number inputs (`input`); the selects, checkboxes and the two zoning
// pickers, which dispatch a bubbling `change` from their root; and the %/$
// pill, whose buttons only ever `click`. This keeps the badge honest before
// any sales are loaded too, when refilterCsvIfActive's early return would
// otherwise leave it stale. The subject's Set / × are async or reset state
// of their own, so applySubjectFromInput and clearSubjectParcel call the
// repaint themselves.
//
// On the whole Sales panel rather than the Refine disclosure: since the
// 2026-11-23 regroup the Sale Price pair sits in the Search form and the
// subject in its own group, and both are still chips.
const $salesFiltersGroup = document.getElementById('tab-panel-sales');
for (const evt of ['input', 'change', 'click']) {
  $salesFiltersGroup?.addEventListener(evt, () => renderSalesFiltersBadge());
}
renderSalesFiltersBadge();

// Drawn area shapes re-filter whichever mode is live: the sales-CSV
// pass when a CSV is loaded, the shapes-only basic pass otherwise.
// Committing a shape, flipping include/exclude, or erasing all
// re-runs it.
onShapesChanged(() => {
  if (csvFullRows != null) refilterCsvIfActive();
  else refilterBasicByShapes();
});
// Subject-distance ring follows the Max-Distance input in real time
// so the user sees the radius they're choosing without having to wait
// for the table to re-filter. Triggered independently of
// refilterCsvIfActive (which only runs in CSV mode) so the ring works
// in basic-search mode too.
if ($distanceMax) {
  $distanceMax.addEventListener('input',  updateSubjectRadiusRing);
  $distanceMax.addEventListener('change', updateSubjectRadiusRing);
  // Hide the Dist (km) column unless the user has set a Max km
  // value. The column has no meaning without a radius cap; show
  // it only when the filter is engaged.
  const updateMaxKmFlag = () => {
    const n = parseFloat($distanceMax.value);
    document.body.classList.toggle('has-max-km', Number.isFinite(n) && n > 0);
  };
  $distanceMax.addEventListener('input', updateMaxKmFlag);
  $distanceMax.addEventListener('change', updateMaxKmFlag);
  updateMaxKmFlag();
}

// Date-range controls. The two date inputs ARE the filter; the quick
// picks (3/6/12/24 mo) just fill them in, so a preset can be adjusted by
// hand afterwards instead of being an either/or choice. Click × to clear
// both. Today's date comes from new Date() — fine for local-time
// appraisal use, no timezone games.
const isoDate = (d) => {
  const yyyy = d.getFullYear();
  const mm   = String(d.getMonth() + 1).padStart(2, '0');
  const dd   = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};
function applyDatePreset(monthsBack, clear) {
  if (!$saleDateFrom || !$saleDateTo) return;
  if (clear) {
    $saleDateFrom.value = '';
    $saleDateTo.value = '';
  } else {
    const today = new Date();
    const back = new Date(today);
    // setMonth on a day-31 date rolls into the next month (Mar 31 minus
    // one month is "Feb 31" -> Mar 3), which would silently widen the
    // window. Clamp to the last day of the target month instead.
    const targetMonth = back.getMonth() - monthsBack;
    back.setDate(1);
    back.setMonth(targetMonth);
    const lastDay = new Date(back.getFullYear(), back.getMonth() + 1, 0).getDate();
    back.setDate(Math.min(today.getDate(), lastDay));
    // 24 months and up read as "how many YEARS of history", not as an exact
    // anniversary: at that range an appraiser wants whole calendar years, so
    // snap From back to Jan 1 of the year the offset lands in — 24 mo from
    // 2026-08-17 gives 2024-01-01, not 2024-08-17 (Jason, 2026-08-17). Only
    // ever widens the window, so nothing that used to match drops out. The
    // short picks (3/6/12) stay exact: those ARE rolling windows.
    if (monthsBack >= 24) {
      back.setMonth(0);
      back.setDate(1);
    }
    $saleDateFrom.value = isoDate(back);
    $saleDateTo.value = isoDate(today);
  }
  flashDateInputs();
  $saleDateFrom.dispatchEvent(new Event('input', { bubbles: true }));
  $saleDateTo.dispatchEvent(new Event('input', { bubbles: true }));
}
// Brief highlight so a preset click visibly lands in the boxes below —
// without it the two controls read as unrelated.
function flashDateInputs() {
  for (const el of [$saleDateFrom, $saleDateTo]) {
    if (!el) continue;
    el.classList.remove('just-set');
    void el.offsetWidth;            // restart the animation
    el.classList.add('just-set');
  }
}
for (const btn of document.querySelectorAll('.date-preset-btn')) {
  btn.addEventListener('click', () => {
    const monthsBack = parseInt(btn.dataset.months || '0', 10);
    const clear = btn.dataset.clear === '1';
    applyDatePreset(monthsBack, clear);
  });
}
// Typing in either box re-runs the filter (the change event covers the
// picker; input covers typing). A blank box means "open-ended on that
// side", which is what the filter already does with an empty value.
for (const el of [$saleDateFrom, $saleDateTo]) {
  if (el) el.addEventListener('change', () => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

// Size filter is permanently in acres — the Acres/Sq Ft pill was
// removed at the user's request. The Lo Ac / Hi Ac inputs are
// always interpreted as acres; filterCsvRowsByOtherSearches reads
// them directly without unit conversion.

// Subject parcel — Set on button click or Enter in the roll input;
// Clear wipes the highlight + the Distance (km) column data. Both
// flows re-render the table so the distance values appear/disappear
// without needing a CSV re-upload.
if ($subjectApply) $subjectApply.addEventListener('click', applySubjectFromInput);
if ($subjectClear) $subjectClear.addEventListener('click', clearSubjectParcel);
if ($subjectRoll) $subjectRoll.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    applySubjectFromInput();
  }
});
// Filter out any nulls so the keydown wiring tolerates removed inputs
// (legal/lot/block/plan/title are currently absent from the markup).
// When the user tabs into the To field after typing a number into From,
// prefill To with the same value AND select it. Default behaviour is
// then "exact-number search" — start typing to overwrite for a range,
// or press Delete to clear for an open upper bound.
if ($addressFrom && $addressTo) {
  $addressTo.addEventListener('focus', () => {
    if ($addressTo.value === '' && $addressFrom.value.trim() !== '') {
      $addressTo.value = $addressFrom.value.trim();
      // Defer select() so it runs after the focus event finishes
      // claiming the field — without the timeout some browsers
      // re-collapse the selection on the trailing focus tick.
      setTimeout(() => $addressTo.select(), 0);
    }
  });
}

// The meridian side has its own E/W select (2026-10-06), but "4E" typed
// whole into Rge is how the legal is written, so move the letter across
// as it is typed. Done on `input`, not `change`, so the two can never
// disagree when Enter runs the search before the box blurs.
$strRange?.addEventListener('input', () => {
  const m = $strRange.value.trim().match(/^(\d+)\s*([EW])$/i);
  if (!m || !$strDir) return;
  $strRange.value = m[1];
  $strDir.value = m[2].toUpperCase();
  $strDir.dispatchEvent(new Event('change', { bubbles: true }));
});

// $addressStreet is not in this list: its typeahead owns Enter (accept the
// highlighted street, THEN search) — see createStreetSuggest below.
for (const el of [$addressFrom, $addressTo, $roll, $legalText, $lot, $block, $plan, $title,
  $condoPlan, $condoUnit, $parishLot, $parishPlan, $strSection, $strTownship, $strRange].filter(Boolean)) {
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runSearch();
  });
}

// ---------- Street typeahead ----------
//
// Street lists parsed from the Roll Entry snapshot's addresses, one small
// file per municipality in mb-parcel-data/streets/ (built monthly by
// web/scripts/build-street-index.mjs; lib/streetIndex.js has the rules).
// Only the chosen municipality's streets are offered (Jason, 2026-10-22):
// Property Search's Municipality, or the municipalities ticked on Sales
// Analysis. Fetched on first use and kept for the session.
let streetIndexPromise = null;
const streetListCache = new Map();
function loadStreetIndex() {
  if (!streetIndexPromise) {
    streetIndexPromise = fetch(`${MB_PARCEL_DATA_CDN}/streets/_index.json`)
      .then((res) => { if (!res.ok) throw new Error(`streets index HTTP ${res.status}`); return res.json(); })
      .catch((err) => { streetIndexPromise = null; throw err; });
  }
  return streetIndexPromise;
}
function loadStreetFile(file) {
  if (!streetListCache.has(file)) {
    const p = fetch(`${MB_PARCEL_DATA_CDN}/streets/${file}`)
      .then((res) => { if (!res.ok) throw new Error(`streets ${file} HTTP ${res.status}`); return res.json(); })
      .catch((err) => { streetListCache.delete(file); throw err; });
    streetListCache.set(file, p);
  }
  return streetListCache.get(file);
}
/** One municipality's street list by Muni_Name_With_Typ; null when none is chosen. */
async function streetListForMuniName(name) {
  if (!name) return null;
  const entry = (await loadStreetIndex()).munis?.[name];
  return entry ? loadStreetFile(entry.file) : [];
}
/** The ticked Sales municipalities' streets, merged by name (counts summed,
 *  directions unioned); null when nothing is ticked. */
async function streetListForMuniNos(nos) {
  if (!nos || nos.size === 0) return null;
  const index = await loadStreetIndex();
  const files = Object.values(index.munis || {})
    .filter((m) => nos.has(String(m.muni_no)))
    .map((m) => m.file);
  const lists = await Promise.all(files.map(loadStreetFile));
  if (lists.length === 1) return lists[0];
  const byName = new Map();
  for (const e of lists.flat()) {
    const m = byName.get(e.n);
    if (!m) { byName.set(e.n, { n: e.n, c: e.c, d: [...(e.d || [])] }); continue; }
    m.c += e.c;
    for (const d of e.d || []) if (!m.d.includes(d)) m.d.push(d);
  }
  return [...byName.values()];
}
createStreetSuggest({
  inputId: 'address-street',
  listId: 'address-street-suggest',
  getList: () => streetListForMuniName($municipality?.value.trim()),
  noMuniText: 'Pick a municipality to see its streets',
  onSearch: () => runSearch(),
});
createStreetSuggest({
  inputId: 'sales-street-name',
  listId: 'sales-street-suggest',
  getList: () => streetListForMuniNos(salesMuniSelection),
  noMuniText: 'Tick a municipality to see its streets',
});

// ---------- "Additional Searches" active-criteria badge ----------
//
// The advanced group is collapsed by default, so a criterion set in an
// earlier session (or restored from a shared URL) silently narrows the
// next search with nothing on screen to say so. The badge names each
// active criterion beside the summary title, visible open or closed;
// the title attribute carries the actual values.
//
// Deliberately excludes the Import list… action that shares
// the group — a resolved list already announces itself in its own pill
// above the action row.

/** One entry per active advanced criterion: short label + full detail. */
function advancedFilterChips() {
  const chips = [];
  // Street Type moved into this group (2026-10-06), so it needs the badge
  // too: collapsed, nothing else would show it is set. Dir sits on the
  // address row (2026-10-22), always in view, so it needs no chip.
  const streetType = $addressType?.value.trim() || '';
  if (streetType) chips.push({ label: 'Street', detail: `Street type: ${streetType}` });
  const legal = $legalText?.value.trim() || '';
  if (legal) chips.push({ label: 'Legal', detail: `Legal description contains "${legal}"` });
  const ct = $title?.value.trim() || '';
  if (ct) chips.push({ label: 'Title', detail: `Certificate of title contains "${ct}"` });
  // Structured legal searches. Each group collapses to one chip so
  // the badge stays readable when several boxes in a row are filled.
  const lbp = [$lot?.value.trim(), $block?.value.trim(), $plan?.value.trim()];
  if (lbp.some(Boolean)) {
    const parts = ['Lot', 'Block', 'Plan'].map((n, i) => (lbp[i] ? `${n} ${lbp[i]}` : null)).filter(Boolean);
    chips.push({ label: 'Lot/Blk/Plan', detail: parts.join(', ') });
  }
  const condo = [$condoPlan?.value.trim(), $condoUnit?.value.trim()];
  if (condo.some(Boolean)) {
    const parts = ['Condo plan', 'Unit'].map((n, i) => (condo[i] ? `${n} ${condo[i]}` : null)).filter(Boolean);
    chips.push({ label: 'Condo', detail: parts.join(', ') });
  }
  const parishBits = [
    $parish?.value ? ($parish.selectedOptions?.[0]?.textContent?.trim() || $parish.value) : '',
    $parishLotType?.value ? ($parishLotType.selectedOptions?.[0]?.textContent?.trim() || $parishLotType.value) : '',
    $parishLot?.value.trim() ? `Lot ${$parishLot.value.trim()}` : '',
    $parishPlan?.value.trim() ? `Plan ${$parishPlan.value.trim()}` : '',
  ].filter(Boolean);
  if (parishBits.length) chips.push({ label: 'Parish', detail: `Parish lot: ${parishBits.join(', ')}` });
  const strBits = [
    $strQuarter?.value.trim(),
    $strSection?.value.trim() ? `Sec ${$strSection.value.trim()}` : '',
    $strTownship?.value.trim() ? `Twp ${$strTownship.value.trim()}` : '',
    $strRange?.value.trim() ? `Rge ${$strRange.value.trim()}` : '',
    $strDir?.value ? `${$strDir.value} of meridian` : '',
  ].filter(Boolean);
  if (strBits.length) chips.push({ label: 'Sec-Twp-Rge', detail: `Section-township-range: ${strBits.join(' ')}` });
  const zone = $zoneCategory?.value.trim() || '';
  if (zone) chips.push({ label: 'Zoning', detail: `Zoning category: ${zone}` });
  const status = $changedStatus?.value || '';
  if (status) {
    const text = $changedStatus.selectedOptions?.[0]?.textContent?.trim() || status;
    chips.push({ label: 'Amendments', detail: `Amendments: ${text}` });
  }
  const duMode = $duMode?.value || '';
  if (duMode === 'zero') {
    chips.push({ label: '0 DU', detail: 'Dwelling units: 0 only (vacant / non-residential)' });
  } else if (duMode === 'min') {
    const n = parseInt($duMin?.value ?? '', 10);
    chips.push(Number.isFinite(n) && n > 0
      ? { label: `DU ≥ ${n}`, detail: `Dwelling units: at least ${n}` }
      : { label: 'Min DU', detail: 'Dwelling units: minimum set, no count entered yet' });
  }
  return chips;
}

function renderAdvancedFilterBadge() {
  // Looked up per call rather than captured in a module-level const:
  // applyUrlStateToInputs() calls this during boot, well before this
  // point in the module body would have initialized one.
  const badge = document.getElementById('advanced-filters-badge');
  if (!badge) return;
  const chips = advancedFilterChips();
  if (chips.length === 0) {
    badge.hidden = true;
    badge.textContent = '';
    badge.removeAttribute('title');
    return;
  }
  badge.hidden = false;
  badge.textContent = chips.map((c) => c.label).join(' · ');
  badge.title = `${chips.length} additional search criteri${chips.length === 1 ? 'on' : 'a'} set — ${chips.map((c) => c.detail).join('; ')}`;
}

// Delegated so every control in the group is covered, including any
// added later. `input` catches typing in the two text fields; `change`
// catches the selects and the Min # spinner (and fires after the
// du-mode handler above has rewritten $duMin, so the count is current).
const $advancedFiltersGroup = document.querySelector('details.advanced-filters');
$advancedFiltersGroup?.addEventListener('input', renderAdvancedFilterBadge);
$advancedFiltersGroup?.addEventListener('change', renderAdvancedFilterBadge);
renderAdvancedFilterBadge();

for (const th of document.querySelectorAll('#results th[data-col]')) {
  th.addEventListener('click', () => {
    const col = th.dataset.col;
    if (currentSort.col === col) {
      currentSort.dir = currentSort.dir === 'asc' ? 'desc' : 'asc';
    } else {
      currentSort = { col, dir: 'asc' };
    }
    updateSortIndicators();
    if (currentRows.length > 0) renderTable(currentRows);
    queueUrlWrite();
  });
}

// ---------- Parcel numbering toggle ----------

/**
 * Reveal the "Number parcels" control only when there's more than one
 * parcel to number, and keep the checkbox in sync with numberingOn.
 * DOM-only — the map-callout visibility is driven by setMapData (on a
 * result-set change) and by the toggle's own change handler.
 */
function updateNumberingAvailability() {
  const avail = currentRows.length > 1;
  if ($numberingLabel) $numberingLabel.hidden = !avail;
  if ($numberingToggle) $numberingToggle.checked = numberingOn;
  // "Entry order" only makes sense when there IS an entry order — a typed
  // roll list naming more than one subject. A muni-wide or address search
  // has none, so the checkbox stays out of the way rather than sitting
  // there as a no-op.
  const orderAvail = avail && (enteredRollOrder?.rollCount ?? 0) > 1;
  if (!orderAvail && numberingEntryOrder) numberingEntryOrder = false;
  if ($numberingOrderLabel) $numberingOrderLabel.hidden = !orderAvail;
  if ($numberingOrderToggle) $numberingOrderToggle.checked = numberingEntryOrder;
  // The boxes were set without a change event, so repaint the pill by hand.
  pillPainters.numbering?.();
  updateMapOptionsRow();
}

/**
 * Build the roll → typed-position map behind the "Entry order" option.
 *
 * Keyed by the canonical `<digits>.<3-digit-sub>` form the parcels carry in
 * Roll_No_Txt, so a user who types "154350" matches the stored
 * "154350.000". One position per typed roll — `+`, `&` and `|` separate the
 * same way a comma does, so "83100+83200" is two parcels taking two numbers.
 *
 * Returns null for an empty field — that's what hides the checkbox.
 * `rollCount` distinguishes "one roll typed" (no meaningful order) from a
 * real list.
 *
 * @returns {{byRoll: Map<string, number>, rollCount: number} | null}
 */
function buildEnteredRollOrder(rollInput) {
  const rolls = parseRollList(rollInput);
  if (rolls.length === 0) return null;
  const byRoll = new Map();
  rolls.forEach((roll, i) => byRoll.set(canonicalRoll(roll), i));
  return { byRoll, rollCount: rolls.length };
}

/**
 * Is this a plain roll search — rolls plus at most a municipality? Only then
 * may a roll that missed in ROLL_ENTRY come back as an approximate pin. With
 * an address, zoning, drainage or dwelling-unit filter also set, a miss means
 * "doesn't pass the filter" as often as "isn't mapped yet", and a pin the
 * filter never checked would be a false match.
 */
function isRollOnlySearch(inputs) {
  if (!parseRollList(inputs.roll).length) return false;
  return !(inputs.addressFrom || inputs.addressTo || inputs.addressStreet
    || inputs.addressType || inputs.addressDir || inputs.zoneCategory
    || inputs.zoningChanged || inputs.devPlanChanged
    || inputs.tileDrainageOnly || inputs.irrigationOnly || inputs.duMode);
}

/**
 * Approximate pins for rolls in neither ROLL_ENTRY nor the legal index,
 * placed between the nearest-numbered mapped rolls in the same
 * municipality (lib/unmappedRolls.js placeFromNeighbours). A roll with no
 * mapped neighbour within NEIGHBOUR_ROLL_WINDOW gets no pin — a typo would
 * otherwise always produce one.
 */
async function placeByNeighbourRolls(rolls, muniNo, muniFeats, seqBase, window = NEIGHBOUR_ROLL_WINDOW) {
  const near = await lookupNearestRolls(muniNo, rolls, { k: 3, window });
  const keys = [];
  for (const { below, above } of near.values()) {
    for (const rec of [...below, ...above]) keys.push({ muni_no: rec.muni_no, roll_no_txt: rec.roll_no_txt });
  }
  if (keys.length === 0) return [];
  const fc = await searchParcels({ parcelKeys: keys });
  const centres = new Map();
  for (const f of fc?.features || []) {
    const k = parcelLegalKey(f.properties || {});
    const c = parcelCentrePoint(f);
    if (k && c && !centres.has(k)) centres.set(k, c);
  }
  const centreOf = (rec) => centres.get(legalRecordKey(rec)) || null;
  const muniFeature = findMunicipality(muniFeats, muniNo);
  const out = [];
  for (const roll of rolls) {
    const place = placeFromNeighbours(roll, near.get(roll), centreOf);
    if (!place) continue;
    out.push(buildUnmappedFeature(
      { muni_no: muniNo, roll_no_txt: roll }, place, muniFeature, seqBase + out.length + 1,
    ));
  }
  return out;
}

/**
 * Stand-in Point features for rolls that exist in MAO (the legal index) but
 * have no ROLL_ENTRY polygon yet — see lib/unmappedRolls.js. Placed at the
 * quarter / section named in the legal description when MB_LegalDesc has it,
 * otherwise at the middle of the municipality. Never throws: any failure just
 * means fewer pins, and the roll is reported as not found as before.
 */
// Sales-path settings for resolveUnmappedRolls. A roll search keeps the tight
// defaults (MAX_UNMAPPED, NEIGHBOUR_ROLL_WINDOW) because a typed roll may be a
// typo, and a confident-looking pin for a roll that doesn't exist is worse
// than none. A sale confirms the roll exists, so the sales path can reach
// further: rural rolls run in steps of 50-500 (Piney 129500 sits beside
// 129000, past the 100 window), a multi-year upload of a growth area can
// carry more than 25 unmapped lots, and a roll nothing else places still
// belongs somewhere in its municipality.
const SALE_PIN_OPTIONS = { maxPins: 500, neighbourWindow: 1000, muniCentreFallback: true };

async function resolveUnmappedRolls(missingRolls, municipality, {
  fallbackLegal = null, maxPins = MAX_UNMAPPED,
  neighbourWindow = NEIGHBOUR_ROLL_WINDOW, muniCentreFallback = false,
} = {}) {
  if (!missingRolls?.length) return [];
  try {
    const canonical = [...new Set(missingRolls.map((r) => canonicalRoll(r)))];
    const [legalRecs, muniFeats] = await Promise.all([
      lookupLegalRecordsByRollSet(canonical),
      municipalityFeatures().catch(() => []),
    ]);
    const recsByRoll = new Map(legalRecs || []);
    const muniNo = municipality ? muniNoForListName(muniFeats, municipality) : null;
    // A picked municipality the boundary file can't name would otherwise
    // widen the lookup to every municipality — stand down instead.
    if (municipality && muniNo == null) return [];
    // Sales path: the sale record carries its own legal description. A roll
    // the province has not mapped is usually missing from the legal index
    // too (the MAO scrape follows ROLL_ENTRY), so where the sale's legal
    // names a quarter or section, use it. A legal with no survey reference (a
    // lot on a plan) adds nothing a neighbour placement wouldn't do better,
    // so those are left to the neighbour pass below.
    if (fallbackLegal && muniNo != null) {
      for (const r of canonical) {
        if ((recsByRoll.get(r) || []).some((rec) => Number(rec.muni_no) === Number(muniNo))) continue;
        const fb = fallbackLegal.get(r);
        const rec = { muni_no: muniNo, roll_no_txt: r, municipality,
                      legal_description: fb?.legal_description || '', civic_address: fb?.civic_address || '' };
        if (strRefsFromRecord(rec).length) recsByRoll.set(r, [...(recsByRoll.get(r) || []), rec]);
      }
    }
    const recs = selectUnmappedRecords(canonical, recsByRoll, muniNo, maxPins);

    // One MB_LegalDesc query per distinct section across every record.
    const refsByRec = recs.map((rec) => strRefsFromRecord(rec));
    const sections = new Map();
    for (const refs of refsByRec) {
      for (const sec of distinctSections(refs)) {
        sections.set(`${sec.sec}|${sec.twp}|${sec.rge}|${sec.dir}`, sec);
      }
    }
    const surveyBySection = new Map();
    await Promise.all([...sections].map(async ([key, sec]) => {
      let fc = await fetchSectionSurveyPoints(sectionWhere(sec));
      if (!fc?.features?.length) fc = await fetchSectionSurveyPoints(sectionWhere(sec, { quoted: true }));
      if (fc) surveyBySection.set(key, fc);
    }));

    const out = [];
    recs.forEach((rec, i) => {
      const muniFeature = findMunicipality(muniFeats, rec.muni_no);
      let place = placeFromSurvey(refsByRec[i], surveyBySection);
      if (!place) {
        const c = municipalityCentre(muniFeature);
        if (c) place = { ...c, basis: 'municipality' };
      }
      if (place) out.push(buildUnmappedFeature(rec, place, muniFeature, i + 1));
    });

    // Rolls the MAO scrape doesn't have either (newer than the last
    // re-scrape): place by the nearest-numbered mapped rolls. Only with a
    // municipality picked — roll numbers mean nothing across municipalities.
    const found = new Set(recs.map((r) => canonicalRoll(r.roll_no_txt)));
    const unknown = canonical.filter((r) => !found.has(r)).slice(0, maxPins - out.length);
    if (muniNo != null && unknown.length > 0) {
      out.push(...await placeByNeighbourRolls(unknown, muniNo, muniFeats, out.length, neighbourWindow));
    }

    // Last resort (sales path only): a roll a sale confirms exists but that
    // nothing above could place goes to the middle of its municipality, the
    // same 'municipality' basis a lot-on-plan legal gets. Says only
    // "somewhere in here", and the popup says so.
    if (muniCentreFallback && muniNo != null) {
      const placed = new Set(out.map((f) => canonicalRoll(f.properties.Roll_No_Txt)));
      const muniFeature = findMunicipality(muniFeats, muniNo);
      const c = municipalityCentre(muniFeature);
      if (c) {
        for (const r of canonical) {
          if (placed.has(r) || out.length >= maxPins) continue;
          const f = buildUnmappedFeature({ muni_no: muniNo, roll_no_txt: r, municipality },
            { ...c, basis: 'municipality' }, muniFeature, out.length + 1);
          // Nothing but the sale vouches for this roll — a typo in a pasted
          // CSV lands here too — so it reads as unconfirmed, like a
          // neighbour placement, never as a located parcel.
          f.properties._unconfirmed = true;
          out.push(f);
        }
      }
    }
    return out;
  } catch (err) {
    console.warn('Unmapped-roll lookup failed (non-fatal):', err);
    return [];
  }
}

/**
 * The rollOrder to number by right now — null unless the option is on AND
 * there is a real order to follow. The `rollCount > 1` test mirrors
 * updateNumberingAvailability's, so what gets applied can never disagree
 * with what the checkbox says is on offer.
 */
function activeRollOrder() {
  if (!numberingEntryOrder) return null;
  if ((enteredRollOrder?.rollCount ?? 0) < 2) return null;
  return enteredRollOrder.byRoll;
}

/**
 * Enable the Capture Map panel's "Include legend" box only while there's a
 * legend to draw. With none on screen it would change nothing, so it greys
 * out and says why rather than looking broken. The remembered tick stays as
 * it was, so the next capture with a legend gets the user's choice back.
 *
 * The tick is only re-read from storage when availability FLIPS (or the
 * panel opens, `sync`). This runs from the map pane's MutationObserver, and
 * a mouse click on the box itself fires that observer between the click and
 * its 'change' event — re-ticking from storage there silently undid every
 * untick (found 2026-10-07).
 */
function updateLegendAvailability({ sync = false } = {}) {
  if (!$captureLegend) return;
  const has = visibleMapLegends().length > 0;
  const flipped = $captureLegend.disabled !== !has;
  $captureLegend.disabled = !has;
  if (sync || flipped) $captureLegend.checked = has && captureLegendWanted();
  $captureLegend.closest('label')?.setAttribute('title', has
    ? "Draw the map's legend into the image, bottom-right above the credit line — the same corner it sits in on screen. Every legend showing is included, stacked."
    : 'No legend on screen to include — turn on an overlay that has one (zoning, MASC, soil, land cover, traffic flow).');
}

/** The map-options row: always shown (it carries the Hover pill). */
function updateMapOptionsRow() {
  if (!$numberingRow) return;
  // The Hover pill is always on this row, so the row always shows; the
  // numbering and locator pills inside it still come and go.
  $numberingRow.hidden = false;
}

/**
 * Stack the on-screen legends up the map's bottom-right corner instead of
 * letting them pile on one spot.
 *
 * WHY THIS EXISTS. Every legend box is `position:absolute; bottom:12px;
 * right:12px` (the two exceptions had hand-tuned bottoms), so any two showing
 * at once landed on top of each other — the narrower one covering the wider
 * one's title. Jason hit it with the two multi-family layers on together, but
 * it was every pair: MASC + Land Cover, flood + historical, condo + anything.
 * The CSS answer that was there — a `.with-zoning` class that bumped the AADT
 * legend up by one legend's height — only ever fixed the one pair somebody
 * noticed, and needed a new class for the next pair.
 *
 * The static-map export already stacks properly (layoutMapLegends), so this
 * also makes the screen agree with the picture of it.
 *
 * REACHES A FIXED POINT. It runs off the same MutationObserver that watches
 * for legends appearing, and it writes inline styles — which the observer
 * sees. The guard is that a value only gets written when it actually differs:
 * the second pass is a no-op, mutates nothing, and the loop ends there.
 *
 * A legend that scrolls (the zoning list) goes last, at the top of the stack,
 * and is capped to the room left above everything below it — it is the one box
 * that can be taller than the map, so it is the one that must absorb the
 * stack's height rather than push the others off the top.
 */
/**
 * The Sales-by-category legend: one row per category among the sales on
 * screen, then the subject when one is set, so a capture says which outline
 * is the subject. Hidden outside sales mode and when there is nothing to
 * list: an empty legend box is worse than none. Standard legend markup
 * (strong + ul/li + .swatch), so Generate Map captures it like the rest.
 */
function renderSalesCategoryLegend() {
  const box = document.getElementById('sales-category-legend');
  const ul = box?.querySelector('ul');
  if (!box || !ul) return;
  const sales = document.body.classList.contains('sales-mode');
  const rows = sales
    ? categoryLegendRows(currentRows
      .map((r) => r?.parcel?.properties)
      .filter((p) => p && p._catColor)
      .map((p) => p._saleCategory))
    : [];
  if (sales && subjectFeature) rows.push({ label: 'Subject', color: SUBJECT_RED, subject: true });
  ul.textContent = '';
  for (const r of rows) {
    const li = document.createElement('li');
    const sw = document.createElement('span');
    sw.className = r.subject ? 'swatch swatch-subject' : 'swatch';
    sw.style.background = r.color;
    li.append(sw, document.createTextNode(r.label));
    ul.appendChild(li);
  }
  box.hidden = rows.length === 0;
  restackMapLegends();
}

function restackMapLegends() {
  if (!$mapEl) return;
  const GAP = 6;
  const BASE = 12;      // matches .map-legend's own bottom
  const TOP_MARGIN = 12;
  const mapH = $mapEl.clientHeight || 0;

  const showing = [...$mapEl.querySelectorAll('.map-legend')]
    .filter((el) => !el.hidden && el.offsetParent !== null);
  const scrolls = (el) => getComputedStyle(el).overflowY === 'auto';
  const ordered = [...showing.filter((el) => !scrolls(el)), ...showing.filter(scrolls)];

  let bottom = BASE;
  for (const el of ordered) {
    const want = `${Math.round(bottom)}px`;
    if (el.style.bottom !== want) el.style.bottom = want;
    if (scrolls(el) && mapH > 0) {
      // Only the scrollable box gets capped; capping a plain one would clip
      // rows it has no way to scroll to.
      const cap = `${Math.max(80, Math.round(mapH - bottom - TOP_MARGIN))}px`;
      if (el.style.maxHeight !== cap) el.style.maxHeight = cap;
    }
    bottom += el.offsetHeight + GAP;
  }
}

// Legends appear and disappear from a dozen different overlay handlers
// (zoning, MASC, CLI's tri-state cycle, land cover, traffic flow). Rather
// than call updateLegendAvailability from each one — and miss the next one
// somebody adds — watch the map pane for the `hidden` flips that reveal
// them. Attribute-only, so it costs nothing until a legend actually toggles.
if ($mapEl) {
  new MutationObserver(() => { updateLegendAvailability(); restackMapLegends(); })
    .observe($mapEl, { attributes: true, attributeFilter: ['hidden', 'style'], subtree: true });
  updateLegendAvailability();
  restackMapLegends();
  // A legend's height depends on the width it wraps to, and the map's height
  // is what caps the scrolling one — both move with the window.
  window.addEventListener('resize', restackMapLegends);
  // Content changes resize a legend without touching an attribute the
  // observer above watches — raising the "DU ≥" threshold drops bands off the
  // multi-family key, a muni change rewrites the zoning list. Watching the
  // boxes themselves catches every one of those without listening to the
  // whole map pane's DOM, which MapLibre churns constantly.
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => restackMapLegends());
    for (const el of $mapEl.querySelectorAll('.map-legend')) ro.observe(el);
  }
}

if ($numberingToggle) {
  $numberingToggle.addEventListener('change', () => {
    numberingOn = $numberingToggle.checked;
    if (numberingOn && currentRows.length > 1) {
      // Order the grid 1..N so it reads the same as the map. Numbers are
      // glued to each parcel, so the user can re-sort afterwards without
      // the callouts renumbering.
      currentSort = { col: 'seq', dir: 'asc' };
    } else if (!numberingOn && currentSort.col === 'seq') {
      // Turning it off while sorted by the (now-hidden) # column — fall
      // back to the default roll sort.
      currentSort = { col: 'roll', dir: 'asc' };
    }
    updateSortIndicators();
    const active = numberingOn && currentRows.length > 1;
    mapReady.then(() => setParcelNumbersVisible(map, active));
    if (currentRows.length > 0) renderTable(currentRows);
    queueUrlWrite();
  });
}

if ($dimsToggle) {
  $dimsToggle.addEventListener('click', () => {
    dimsOn = !dimsOn;
    setOverlayPressed($dimsToggle, dimsOn);
    mapReady.then(() => setParcelDimensionsVisible(map, dimsOn));
    queueUrlWrite();
  });
}

// Map hover on/off: a browser preference (localStorage), not search state.
// Off by default (Jason, 2026-12-03); on only once ticked ('0' = not off).
const $hoverToggle = document.getElementById('hover-toggle');
const HOVER_OFF_KEY = 'mb.mapHoverOff';
if ($hoverToggle) {
  try { $hoverToggle.checked = localStorage.getItem(HOVER_OFF_KEY) === '0'; } catch { /* storage blocked */ }
  setMapHoverEnabled($hoverToggle.checked);
  $hoverToggle.addEventListener('change', () => {
    setMapHoverEnabled($hoverToggle.checked);
    try { localStorage.setItem(HOVER_OFF_KEY, $hoverToggle.checked ? '0' : '1'); } catch { /* storage blocked */ }
  });
}
if ($pinToggle) {
  $pinToggle.addEventListener('change', () => {
    pinOn = $pinToggle.checked;
    mapReady.then(() => setResultPin(map, pinOn ? pinPoints : null));
  });
}

if ($numberingOrderToggle) {
  $numberingOrderToggle.addEventListener('change', () => {
    numberingEntryOrder = $numberingOrderToggle.checked;
    renumberCurrentResults();
  });
}

/**
 * Re-stamp `_seq` on the parcels currently on screen, then refresh the map
 * callouts and the grid. Used when "Entry order" flips — the numbers are
 * normally assigned once per result set and glued to each parcel, so this
 * is the one place that deliberately renumbers an existing set.
 */
function renumberCurrentResults() {
  const parcels = currentRows.map((r) => r.parcel).filter(Boolean);
  if (parcels.length > 1) assignParcelSeq(parcels, { rollOrder: activeRollOrder() });
  else clearParcelSeq(parcels);
  // The callout anchors were built from the OLD `_seq` values, so re-push
  // the features: setParcelNumberData re-reads `_seq` and re-solves the
  // badge placement. The grid picks the new numbers up on its own, since
  // the "#" cell reads `_seq` at render time.
  mapReady.then(() => {
    setParcelNumberData(map, parcels);
    setParcelNumbersVisible(map, numberingOn && parcels.length > 1);
  });
  if (currentRows.length > 0) renderTable(currentRows);
}

// Overlay toggle clicks — delegate at the document level so all 12
// buttons + any future ones share one listener that writes the URL on
// every aria-pressed change.
document.addEventListener('click', (e) => {
  const btn = e.target?.closest?.('button.overlay-btn[id$="-toggle"]');
  if (!btn) return;
  // Defer one tick so the toggle handler has set aria-pressed by the
  // time we read it inside queueUrlWrite -> readCurrentUrlState.
  queueMicrotask(queueUrlWrite);
});

/*
 * Municipality numbers for the picker's labels.
 *
 * The MAO municipality number (Arborg (Town) = 300) is how a municipality
 * is identified everywhere off this screen — MAO itself, roll lists, the
 * assessment and legal shards — so the picker shows it beside the name:
 * "ARBORG (TOWN) - 300". It is label-only; the option's value stays the
 * name, which is what every query, the URL state and the map picker read.
 *
 * Filled from the Roll Entry snapshot manifest, the one list that carries
 * muni_no. Missing numbers degrade to bare names rather than blocking the
 * paint, because the manifest lands on its own schedule and the picker is
 * deliberately painted from whichever list arrives first.
 */
let muniNumbers = new Map();

/** Adopt a manifest's muni numbers. A manifest without any is ignored, so
 *  a failed probe can't blank numbers that an earlier one supplied. */
function setMuniNumbers(manifest) {
  const next = muniNumberIndex(manifest);
  if (next.size > 0) muniNumbers = next;
}

/** Label mapper for the municipality select — reads whatever numbers are
 *  known at paint time. */
const muniLabel = (name) => muniOptionLabel(name, muniNumbers);

// Populate the three dropdowns in parallel — the muni list is the slow one
// (~190 distinct values), the categories are short and quick.
populateDropdowns().finally(() => {
  // Defensive second probe after a few seconds. populateDropdowns's
  // probeRollEntrySnapshot already retries up to 3x in 2.5s; this catches
  // the worst case where extension interference persists through every
  // boot-time attempt. Quiet no-op once snapshot mode is on (or live is
  // healthy), so it's a free safety net.
  setTimeout(() => recheckRollEntrySnapshotAfterBoot(), 5000);
});

// Pre-warm the legal index in the background. The first search (legal-
// criteria or otherwise) joins the index against the parcel result set
// to populate the Legal + Title columns; without this kickoff, the
// first search would block on a 130 MB cold fetch.
warmLegalIndex();

// Parish list is data-derived — only parishes that occur in the legal
// index are offered, so every option can return parcels. The option
// value is the two-letter code the tokens use; the label is the parish
// name. Riding behind warmLegalIndex(), this pays the index's derived-
// token pass once, in the worker, off the critical path.
(async () => {
  if (!$parish) return;
  try {
    const options = await getParishOptions();
    if (!Array.isArray(options) || options.length === 0) return;
    // A restored URL (or a select the user touched before the list
    // arrived) may already hold a code — re-apply it after the refill.
    const prev = $parish.value || initialUrlState.parish || '';
    fillStaticOptions($parish, options.map((o) => ({ value: o.code, label: o.name })));
    $parish.disabled = false;
    if (prev && Array.from($parish.options).some((o) => o.value === prev)) {
      $parish.value = prev;
      renderAdvancedFilterBadge();
    }
  } catch (err) {
    console.warn('Parish list load failed (dropdown stays disabled):', err);
  }
})();

// Once the legal + assessment shards have loaded (lazy, no block on
// page paint), surface their `generated_at` timestamps in the
// data-refresh footer so the user can tell at a glance how fresh
// the data is. Failures are non-fatal — the footer just doesn't
// show the missing source.
populateDataRefreshFooter();

// Pull municipal boundaries in the background and load them onto the
// map as soon as both the data and the map are ready. Cached for 30
// days so this is a one-time hit per month per browser; on a cache
// hit it lands instantly. Failures are non-fatal — boundaries are
// reference data, not critical to a search.
// Full muni-boundaries FC, cached at module scope so the Sec-Twp Grid
// toggle can hand the un-clipped polygon to the spatial query. Going
// through map.querySourceFeatures returns whatever the render pipeline
// clipped to the current viewport tiles, which truncated large RMs
// like Hanover.
let muniBoundariesFc = null;
const muniBoundariesPromise = (async () => {
  try {
    const fc = await fetchMunicipalBoundaries();
    muniBoundariesFc = fc;
    await mapReady;
    setMuniBoundariesData(map, fc);
    return fc;
  } catch (err) {
    console.warn('muni boundaries fetch failed (non-fatal)', err);
    return null;
  }
})();

/** How long the Addenda Pack waits for the live boundaries before it
 *  reaches for the bundled file. */
const ADDENDA_MUNI_WAIT_MS = 8000;

/**
 * Make sure muniBoundariesFc is filled before the Addenda Pack looks up
 * the subject's municipality. The live fetch at boot is what the rest of
 * the app uses, but the pack read it without waiting, so a slow or failed
 * provincial service silently cost it the city map, the RM map and the
 * community frame (Jason, 2026-11-10: a Thompson pack without its city
 * map). Waits briefly for the live fetch, then falls back to the bundled
 * public/mb-municipalities.geojson, which carries the same
 * MUNI_LIST_NAME_WITH_TYPE and MUNI_TYPE fields. Never throws.
 */
async function ensureMuniBoundariesForAddenda() {
  if (muniBoundariesFc?.features) return;
  await Promise.race([
    muniBoundariesPromise,
    new Promise((resolve) => setTimeout(resolve, ADDENDA_MUNI_WAIT_MS)),
  ]);
  if (muniBoundariesFc?.features) return;
  try {
    const feats = await municipalityFeatures();
    if (feats?.length) muniBoundariesFc = { type: 'FeatureCollection', features: feats };
  } catch (err) {
    console.warn('addenda: municipality boundaries unavailable (live and bundled)', err);
  }
}

async function populateDropdowns() {
  try {
    // Probe live muni list + live record count + the local snapshot
    // manifest in parallel. The snapshot is the static dump produced by
    // r/build_rollentry_snapshot.R; main.js flips into snapshot mode
    // (parcel queries routed to per-muni shards by arcgis.js) when live
    // is incomplete AND the snapshot is available.
    //
    // The four probes settle INDEPENDENTLY. They span two provincial
    // FeatureServers plus the CDN, and a plain Promise.all rejects on the
    // first failure — so a blip on the ZONING service, which feeds nothing
    // but the zone-category dropdown, used to blank the municipality picker
    // with "Failed to load" and leave it that way for the session. Each
    // probe now degrades to null on its own and is handled below.
    // (probeRollEntrySnapshot and fetchRollEntryCount already self-catch.)
    const muniProbe = fetchMunicipalityList().catch((err) => {
      console.warn('Live municipality list unavailable', err);
      return null;
    });
    const zoneProbe = fetchZoneCategoryList().catch((err) => {
      console.warn('Zone-category list unavailable (affects the zoning dropdown only)', err);
      return null;
    });
    const snapshotProbe = probeRollEntrySnapshot();
    // Adopt the muni numbers the moment the manifest lands (rather than
    // after all four probes settle) so the early paint below can carry
    // them when the manifest is what won the race.
    snapshotProbe.then(setMuniNumbers);
    const countProbe = fetchRollEntryCount();

    // Early paint. The municipality picker is the one control every search
    // goes through, and waiting for all four probes held it hostage to the
    // slowest one — the zoning service or the record-count probe could
    // park a picker whose own list had been sitting in cache for a week.
    // Paint it from whichever list lands first (cached live list, or the
    // snapshot manifest's names on a cold cache); the full resolution
    // below repaints only if it settles on a different list.
    firstNonEmptyList([
      muniProbe,
      snapshotProbe.then((m) => (m?.munis ? Object.keys(m.munis).sort() : null)),
    ]).then((early) => {
      if (early && $municipality.disabled) repaintSelect($municipality, early, MUNI_PLACEHOLDER, muniLabel);
    });

    const [liveMunis, zoneCats, snapshotManifest, liveRecordCount] = await Promise.all([
      muniProbe, zoneProbe, snapshotProbe, countProbe,
    ]);
    const liveCount = Array.isArray(liveMunis) ? liveMunis.length : 0;
    const snapshotMunis = snapshotManifest?.munis
      ? Object.keys(snapshotManifest.munis).sort()
      : [];
    // A token refusal is not a blip (dropdownSources rule 3 is about blips):
    // every live parcel query would fail identically, so it counts as
    // "incomplete" and flips to snapshot mode like a partial republish.
    const liveLocked = isRollEntryLiveLocked();
    const incomplete = liveLocked
      || liveRollEntryIncomplete(liveCount, liveRecordCount, snapshotManifest);

    // Degradation rules live in lib/dropdownSources.js, where node can pin
    // them — which of the two lists each dropdown ends up with, and whether
    // this is a real partial-republish (flip to snapshot mode) or just a
    // failed probe (borrow the snapshot's muni names, leave parcel querying
    // alone).
    const sources = resolveDropdownSources({ liveMunis, zoneCats, snapshotMunis, incomplete });
    setRollEntrySnapshot(sources.useSnapshot ? snapshotManifest : null);
    if (sources.muniSource === 'snapshot-fallback') {
      console.warn('Municipality list served from the snapshot manifest — the live probe failed.');
    }
    // repaintSelect (not fillSelect): the early paint above may already
    // have filled the picker AND the user may have chosen from it.
    setMuniNumbers(snapshotManifest);
    repaintSelect($municipality, sources.munis, sources.muniPlaceholder, muniLabel);
    fillSelect($zoneCategory, sources.zoneCats, sources.zonePlaceholder);
    updateRollEntryBanner({
      liveCount, liveRecordCount, snapshotManifest, liveLocked,
      snapshotActive: !!getRollEntrySnapshot(),
    });
  } catch (err) {
    // Backstop for a genuine programming error — every network path above
    // degrades on its own, so reaching here is not an upstream problem.
    console.error('Failed to load filter dropdowns', err);
    fillSelect($municipality, [], 'Failed to load — type to filter parcels another way');
  }
}

// Manitoba normally publishes ~180 munis / ~437k parcels on the ROLL_ENTRY
// FeatureServer. When the province is mid-republishing the service
// (observed 2026-06-03, which dropped to 18 munis / 50,724 records), the
// live query returns a small fraction of that.
//
// Two independent incompleteness signals — either trips snapshot mode:
//   - muni count < 150: catches "whole munis missing" (the 18-of-186 case).
//   - record count < 50% of the snapshot's total: catches "most munis
//     present but records sparse", which the muni-count signal alone would
//     miss. The snapshot holds ~431k parcels, healthy live is ~437k, and
//     the mid-rebuild low was ~51k (12%) — so 50% cleanly separates
//     healthy from broken with a wide margin either way.
const ROLL_ENTRY_MIN_HEALTHY_MUNIS = 150;
const ROLL_ENTRY_MIN_RECORD_RATIO = 0.5;
const ROLL_ENTRY_NORMAL_MUNIS = 180;

/** Sum of per-muni parcel counts in the snapshot manifest (the snapshot's
 *  total record count), or 0 when unavailable. */
function snapshotTotalRecords(manifest) {
  if (!manifest?.munis) return 0;
  let total = 0;
  for (const entry of Object.values(manifest.munis)) {
    const c = Number(entry?.count);
    if (Number.isFinite(c)) total += c;
  }
  return total;
}

/** True when the live Roll_Entry service looks partial on EITHER signal:
 *  too few munis, or a record count far below the snapshot total. Needs a
 *  snapshot manifest for the record-ratio check; falls back to muni-count
 *  alone when the snapshot total or live count is unknown. */
function liveRollEntryIncomplete(liveMuniCount, liveRecordCount, snapshotManifest) {
  const muniSignal = liveMuniCount > 0 && liveMuniCount < ROLL_ENTRY_MIN_HEALTHY_MUNIS;
  const snapTotal = snapshotTotalRecords(snapshotManifest);
  const recordSignal =
    Number.isFinite(liveRecordCount) && liveRecordCount > 0 && snapTotal > 0 &&
    liveRecordCount < snapTotal * ROLL_ENTRY_MIN_RECORD_RATIO;
  return muniSignal || recordSignal;
}
// Served from the mb-parcel-data repo via raw.githubusercontent (pinned
// commit — see MB_PARCEL_DATA_CDN in arcgis.js), not from web/public/data/.
const ROLL_ENTRY_SNAPSHOT_MANIFEST_URL = `${MB_PARCEL_DATA_CDN}/rollentry-snapshot/_index.json`;

/** Fetch the snapshot manifest; null on any failure (so the call site
 *  falls through to live-only mode without an error).
 *
 *  Retries up to `retries` more times on failure, with 500ms/1000ms/1500ms
 *  backoff. Browser extensions (LastPass, Grammarly, recorders, etc.) can
 *  inject content scripts mid-load and break concurrent fetches — the
 *  "A listener indicated an asynchronous response by returning true, but
 *  the message channel closed before a response was received" error class.
 *  A single retry after a short wait clears this in the vast majority of
 *  cases; the user-facing symptom is the snapshot fallback not activating
 *  despite an incomplete live muni list. */
async function probeRollEntrySnapshot(retries = 2) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(ROLL_ENTRY_SNAPSHOT_MANIFEST_URL, { cache: 'no-cache' });
      if (res.ok) {
        const m = await res.json();
        if (m && m.snapshot_date && m.munis && typeof m.munis === 'object') return m;
      }
    } catch {
      // fall through to retry
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  return null;
}

/** A few seconds after boot, if we ended up in legacy "live-incomplete" mode
 *  without snapshot activation despite the snapshot existing, try once more
 *  and swap in if it works. Catches the case where every boot-time retry
 *  failed (e.g., aggressive extension interference) but later attempts
 *  succeed. Re-evaluates BOTH the muni-count and record-count signals. */
async function recheckRollEntrySnapshotAfterBoot() {
  // Already in snapshot mode? Nothing to do.
  if (getRollEntrySnapshot()) return;
  const liveMuniCount = $municipality ? $municipality.options.length - 1 : 0;
  const [manifest, liveRecordCount] = await Promise.all([
    probeRollEntrySnapshot(),
    fetchRollEntryCount(),
  ]);
  if (!manifest || Object.keys(manifest.munis || {}).length === 0) return;
  const liveLocked = isRollEntryLiveLocked();
  if (!liveLocked && !liveRollEntryIncomplete(liveMuniCount, liveRecordCount, manifest)) return;
  setRollEntrySnapshot(manifest);
  setMuniNumbers(manifest);
  repaintSelect($municipality, Object.keys(manifest.munis).sort(), MUNI_PLACEHOLDER, muniLabel);
  updateRollEntryBanner({
    liveCount: liveMuniCount, liveRecordCount, snapshotManifest: manifest, liveLocked,
    snapshotActive: true,
  });
}

/**
 * Render the Roll Entry status banner across three states:
 *   - healthy (neither incompleteness signal trips): hidden.
 *   - incomplete + snapshot active: amber banner explaining the app has
 *     swapped to the dated snapshot and will revert when live is back.
 *   - incomplete + no snapshot available: the legacy "mid-update" banner
 *     telling the user to wait it out.
 * The shortfall sentence adapts to whichever signal tripped (too few
 * munis, or too few records).
 */
function updateRollEntryBanner({ liveCount, liveRecordCount, snapshotManifest, snapshotActive, liveLocked = false }) {
  const banner = document.getElementById('roll-entry-banner');
  if (!banner) return;
  if (liveLocked) {
    const link = '<a href="https://geoportal.gov.mb.ca/datasets/manitoba::roll-entry/about" target="_blank" rel="noreferrer" style="color:inherit;text-decoration:underline">Check status ↗</a>';
    banner.classList.remove('data-staleness-red');
    banner.classList.add('data-staleness-amber');
    banner.innerHTML = (snapshotActive && snapshotManifest?.snapshot_date)
      ? '<strong>DataMB\'s live Roll Entry service is temporarily asking for a sign-in token</strong>; ' +
        'this should clear in a day or two. ' +
        `Showing snapshot data from <strong>${snapshotManifest.snapshot_date}</strong>; ` +
        `zoning and development-plan filters are unavailable. ${link}`
      : '<strong>DataMB\'s live Roll Entry service is temporarily asking for a sign-in token</strong> ' +
        'and the snapshot could not be loaded, so parcel searches will fail. ' +
        `This should clear in a day or two; reload to retry. ${link}`;
    banner.hidden = false;
    return;
  }
  if (!liveRollEntryIncomplete(liveCount, liveRecordCount, snapshotManifest)) {
    banner.hidden = true;
    banner.textContent = '';
    banner.classList.remove('data-staleness-amber', 'data-staleness-red');
    return;
  }
  banner.classList.remove('data-staleness-red');
  banner.classList.add('data-staleness-amber');

  // Describe whichever signal tripped. Muni shortfall is the more legible
  // headline; fall back to the record shortfall when munis look fine but
  // the record count is low.
  const muniSignal = liveCount > 0 && liveCount < ROLL_ENTRY_MIN_HEALTHY_MUNIS;
  const recFmt = Number.isFinite(liveRecordCount) ? liveRecordCount.toLocaleString('en-US') : liveRecordCount;
  const shortfall = muniSignal
    ? `Only ${liveCount} of the usual ~${ROLL_ENTRY_NORMAL_MUNIS} municipalities are currently published live`
    : `Live data currently holds only ${recFmt} parcels (well below the usual ~437,000)`;
  const link = '<a href="https://geoportal.gov.mb.ca/datasets/manitoba::roll-entry/about" target="_blank" rel="noreferrer" style="color:inherit;text-decoration:underline">Check Roll Entry status ↗</a>';

  if (snapshotActive && snapshotManifest?.snapshot_date) {
    banner.innerHTML =
      '<strong>Manitoba Roll Entry source data appears to be mid-update.</strong> ' +
      `${shortfall}. Showing snapshot data from <strong>${snapshotManifest.snapshot_date}</strong> ` +
      `(reload to revert to live data once the upstream rebuild completes — typically hours to a day). ${link}`;
  } else {
    banner.innerHTML =
      '<strong>Manitoba Roll Entry source data appears to be mid-update.</strong> ' +
      `${shortfall}; the listed municipalities work normally, but other searches may return ` +
      `no results until the upstream rebuild completes (typically hours to a day). ${link}`;
  }
  banner.hidden = false;
}

/**
 * On muni change, narrow the Zone Category and Dev-Plan Category dropdowns
 * to only the categories that actually appear inside that muni. Both
 * overlay layers carry MUNI_NAME (without the "(TOWN)"-style suffix), so
 * the API client strips that suffix before filtering. Any preselection
 * that's no longer valid in the narrowed list is reset.
 */
async function refilterCategoryDropdowns() {
  // Sales-CSV mode pulls categories from EVERY matched muni so the
  // user can filter on any category present in their upload, not just
  // the dominant muni's. Normal mode uses the dropdown's single muni.
  const munis = (csvMatchedMunis && csvMatchedMunis.length > 0)
    ? csvMatchedMunis.slice()
    : ($municipality.value ? [$municipality.value] : [null]);
  const prevZone = $zoneCategory.value;
  $zoneCategory.disabled = true;
  try {
    // Per-muni list fetches in parallel, then union + sort. Cached
    // per-muni in fetchZoneCategoryList so a re-run with the same
    // muni set is instant. `null` (province-wide) is treated as a
    // single fetch to preserve the original startup behaviour.
    const perMuniLists = await Promise.all(munis.map((m) => fetchZoneCategoryList(m)));
    const zoneCats = [...new Set(perMuniLists.flat())].sort();
    fillSelect($zoneCategory, zoneCats, 'Any zoning category');
    // Restore prior selection if it's still valid in the (potentially
    // narrowed/widened) list.
    if (zoneCats.includes(prevZone)) $zoneCategory.value = prevZone;
    // Refilling the select can drop a category the new muni doesn't
    // have, and that assignment fires no change event — refresh the
    // summary badge by hand so it never claims a zoning filter that
    // is no longer selected.
    renderAdvancedFilterBadge();
  } catch (err) {
    console.warn('Failed to refilter category dropdowns', err);
    $zoneCategory.disabled = false;
  }
}

function fillSelect(sel, values, blankLabel, labelFor = null) {
  sel.innerHTML = '';
  // Multi-select dropdowns don't get a "blank" option — the empty
  // selection itself is the no-filter state, so a blank entry would
  // be a no-op the user can't visually distinguish from "deselected".
  // Single-select dropdowns keep the existing "Any zoning category"
  // sentinel placeholder.
  if (!sel.multiple) {
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = blankLabel;
    sel.appendChild(blank);
  }
  for (const v of values) {
    const opt = document.createElement('option');
    opt.value = v;
    // The VALUE is always the raw list entry — every read of this select
    // is a .value, and the municipality picker's value is the query key.
    // labelFor only changes what the option reads as on screen.
    opt.textContent = labelFor ? labelFor(v) : v;
    sel.appendChild(opt);
  }
  sel.disabled = false;
  // Initial markup paints the loading dropdown with a .skeleton pulse;
  // strip it now that real options are rendered. Cheap no-op for
  // selects that were never in the loading state.
  sel.classList.remove('skeleton');
  sel.removeAttribute('aria-label');
}

/**
 * fillSelect for a select that may already be populated and in use: a
 * no-op when the options already match `values`, otherwise a refill that
 * keeps the user's current choice if it survives. The municipality
 * picker is painted early (first list to arrive) and again when the boot
 * probes fully settle; without this the second paint would throw away
 * a selection made in between.
 */
function repaintSelect(sel, values, blankLabel, labelFor = null) {
  const offset = sel.multiple ? 0 : 1;
  // Labels are compared as well as values: the municipality picker is
  // painted early from whichever list lands first, before the snapshot
  // manifest has supplied the muni numbers. That early paint has the same
  // values as the final one, so a value-only comparison would call it
  // "same" and the numbers would never appear.
  const same = !sel.disabled
    && sel.options.length === values.length + offset
    && values.every((v, i) => sel.options[i + offset].value === v
      && sel.options[i + offset].textContent === (labelFor ? labelFor(v) : v));
  if (same) return;
  const prev = sel.value;
  fillSelect(sel, values, blankLabel, labelFor);
  if (prev && values.includes(prev)) sel.value = prev;
}

// ---------- Search ----------

async function runSearch() {
  // Results are about to land on the map, so the click-a-municipality
  // picker stands down until Clear. Done before the first await so a click
  // during a slow search can't slip through.
  disarmSearchPicker();
  const searchGeneration = ++salesEnrichmentGeneration;
  salesExportEnrichmentComplete = true;
  // The grid's parcel-scoped soil belongs to the result set that asked for
  // it. Its key would miss on a new set anyway, so this is about not
  // holding tens of megabytes of the previous search's polygons — the very
  // thing the scoped fetch exists to avoid.
  gridSoilFc = null;
  gridSoilKey = null;
  // Drop the sales-mode column reveal if a previous run came from a
  // sales CSV upload — a normal search shouldn't carry those columns.
  if ($resultsTable) $resultsTable.classList.remove('sales-mode');
  // Hide the size-range + vacant-only filter rows since they're CSV-only.
  document.body.classList.remove('sales-mode');
  renderSalesCategoryLegend();
  // The at-sale outlines belong to the sales that were on screen.
  mapReady.then(() => setSalePriorOutlinesData(map, null));
  // Reset the sales-only filter inputs so the next upload starts
  // unfiltered. clearAll already does a full page reload, but a
  // regular Search reuses the page — explicit reset matches existing
  // pattern.
  if ($vacantImproved) $vacantImproved.value = 'all';
  setSalesView('all');
  clearMapShapes();
  invalidateBasicShapeSnapshot();
  if ($saleDateFrom)  $saleDateFrom.value = '';
  if ($saleDateTo)    $saleDateTo.value = '';
  if ($distanceMax)   $distanceMax.value = '';
  if ($salesPlan)     $salesPlan.value = '';
  if ($salesStreetName) $salesStreetName.value = '';
  if ($salesN1)       $salesN1.value = 'any';
  if ($salesOutline)  $salesOutline.value = 'any';
  if ($salesCondo)    $salesCondo.value = 'any';
  if ($salesGroupSize) $salesGroupSize.value = 'any';
  if ($salesPpaLow)   $salesPpaLow.value = '';
  if ($salesPpaHigh)  $salesPpaHigh.value = '';
  if ($salesPriceLow)  $salesPriceLow.value = '';
  if ($salesPriceHigh) $salesPriceHigh.value = '';
  // Multi-selects: untick everything so the filters go back to "any"
  // rather than carrying over the last upload's picks. Zoning also
  // drops its options — they described the previous result set.
  asmtClassFilter.clear();
  zoningFilter.setOptions([]);
  zoneCatFilter.setOptions([]);
  // Same reasoning as zoning: the groups described the previous upload's
  // sales, so they go rather than lingering as options that match nothing.
  primaryPropFilter.setGroups([]);
  // Drop the subject parcel — a fresh Search shouldn't inherit a
  // previous upload's subject highlight on the map.
  clearSubjectParcel();
  // Drop the Parcel Summary panel with it. Without this the panel kept
  // showing a parcel from the PREVIOUS result set: its "export this parcel"
  // button exported that parcel, and readCurrentUrlState put its roll in the
  // shared link, both while a different search sat in the table.
  // clearSelectedParcel() existed for this and had never been called from
  // anywhere — it was dead code, which is why nothing caught it.
  clearSelectedParcel();
  // The Changes pill stashes the count line it wrote over so turning Show
  // off can put it back. Across a search that restore reinstated the PREVIOUS
  // result set's tally ("47 of 166 carry an amendment") over the new one —
  // the exact staleness the stash exists to prevent, one scope up.
  changesShowPrevMsg = null;
  // Row culling belongs to the result set it was done on. Carrying it into
  // the next search would hide rows the user never looked at, and the keys
  // (muni|roll#seq) can collide across sets — so a stale cull would not even
  // hide a predictable row. Not persisted anywhere, so this is the whole
  // reset.
  deselectedSaleKeys = new Set();
  // Hide the subject muni picker since it's CSV-only.
  if ($subjectMuniRow) $subjectMuniRow.hidden = true;
  // Hide the unmatched-records panel — sales-upload-specific. When
  // we're entering runSearch from list-import mode the panel may
  // already be holding the resolver's unresolved rows; preserve it.
  if (!(Array.isArray(listParcelKeys) && listParcelKeys.length > 0)) {
    renderUnmatchedPanel([]);
  }
  // Clear the CSV-mode state so the Other Searches filter listeners
  // stop trying to re-filter the previous upload's row set. Also
  // drop the multi-muni overlay scope so MASC/CLI fall back to the
  // dropdown's single-muni value for non-CSV searches.
  csvFullRows = null;
  lastSalesSource = null;
  loadedSalesRecords = null;
  csvFullBaseMsg = '';
  csvMatchedMunis = null;
  lastSalesWaterfall = null;
  lastAdfRows = null;
  lastSalesLookupWarning = '';
  // The narrowing baseline goes with the rows it described. Left standing,
  // it would let the next result set be narrowed against a municipality set
  // that search never loaded.
  salesMuniLoaded = null;
  // A new result set is landing — the stashed pre-filter rows belong to
  // the old one, and unticking must not resurrect them.
  resetWaterFilterBase();
  const status = $changedStatus.value;
  const legalInputs = {
    legalText:      $legalText?.value.trim() ?? '',
    lot:            $lot?.value.trim()       ?? '',
    block:          $block?.value.trim()     ?? '',
    plan:           $plan?.value.trim()      ?? '',
    title:          $title?.value.trim()     ?? '',
    condoPlan:      $condoPlan?.value.trim()   ?? '',
    condoUnit:      $condoUnit?.value.trim()   ?? '',
    parish:         $parish?.value.trim()      ?? '',
    parishLotType:  $parishLotType?.value.trim() ?? '',
    parishLot:      $parishLot?.value.trim()   ?? '',
    parishPlan:     $parishPlan?.value.trim()  ?? '',
    strSection:     $strSection?.value.trim()  ?? '',
    strTownship:    $strTownship?.value.trim() ?? '',
    strRange:       $strRange?.value.trim()    ?? '',
    strDir:         $strDir?.value.trim()      ?? '',
    strQuarter:     $strQuarter?.value.trim()  ?? '',
  };
  const inputs = {
    addressFrom:    $addressFrom?.value.trim()   ?? '',
    addressTo:      $addressTo?.value.trim()     ?? '',
    addressStreet:  $addressStreet?.value.trim() ?? '',
    addressStreetExact: exactStreetPick($addressStreet),
    addressType:    $addressType?.value.trim()   ?? '',
    addressDir:     $addressDir?.value.trim()    ?? '',
    municipality:    $municipality.value.trim(),
    roll:            $roll.value.trim(),
    zoneCategory:    $zoneCategory.value.trim(),
    zoningChanged:   status === 'zoning'  || status === 'both',
    devPlanChanged:  status === 'devplan' || status === 'both',
    tileDrainageOnly: !!$tileOnly?.checked,
    irrigationOnly:   !!$irrigationOnly?.checked,
    duMode:          $duMode.value,
    duMin:           $duMin.value,
  };
  const hasLegalSearch = hasLegalCriteria(legalInputs);
  const hasList = Array.isArray(listParcelKeys) && listParcelKeys.length > 0;

  // Capture the order the rolls were TYPED, for the "Entry order" numbering
  // option. Read here, from the raw field, because the water pre-filter below
  // overwrites inputs.roll with its own generated list — that list is the
  // shard's order, not the user's, and must never drive the numbering.
  enteredRollOrder = buildEnteredRollOrder(inputs.roll);

  if (!Object.values(inputs).some(Boolean) && !hasLegalSearch && !hasList) {
    setCount('Enter at least one search field.');
    clearTable();
    setMapData(EMPTY_FC, EMPTY_FC, EMPTY_FC);
    return;
  }

  setBusy(true);
  // No municipality (and no imported list or roll numbers to aim the query)
  // is the slow case, around 15 seconds: name it, and say what is faster.
  const anyMuni = !inputs.municipality && !hasList && !inputs.roll;
  setCount(anyMuni ? 'Searching all municipalities…' : 'Searching Roll Entry…');
  showSearchProgress(anyMuni);
  clearTable();
  // After clearTable (which drops it): this result set is a Property Search,
  // so Historical being switched on, off or to another date re-runs it.
  propertySearchShown = true;
  setMapData(EMPTY_FC, EMPTY_FC, EMPTY_FC);

  // Resolve a ticked water-influence box into a roll list BEFORE the query
  // runs, so it constrains the search rather than trimming its results.
  //
  // As a post-filter this was actively misleading: a muni-wide search caps at
  // MAX_RESULTS (1,000), and Niverville's 378 waterfront parcels sit mostly
  // above that cut — so "Waterfront only" returned 1 and looked authoritative.
  // The shard already names exactly which rolls have water, so feeding them in
  // as a roll list reuses the existing chunked roll-search path (which the
  // sales-CSV import already leans on) and the cap then applies to waterfront
  // parcels rather than to the muni at large.
  const waterPre = await resolveWaterRollPrefilter(inputs);
  if (searchSuperseded(searchGeneration)) return;
  if (waterPre?.applied) {
    if (waterPre.rolls.length === 0) {
      setBusy(false);
      // Distinguish "this muni has none" from "the roll you asked for isn't
      // one" — saying Niverville has no waterfront parcels when it has 378
      // and the typed roll simply isn't among them would be plainly wrong.
      setCount(waterPre.narrowedByRoll
        ? `That roll is not ${waterFilterNames()} — ${inputs.municipality} has ${waterPre.muniTotal} such parcel${waterPre.muniTotal === 1 ? '' : 's'}. Clear the roll to see them.`
        : `No ${waterFilterNames()} parcels in ${inputs.municipality}.`);
      clearTable();
      setMapData(EMPTY_FC, EMPTY_FC, EMPTY_FC);
      return;
    }
    inputs.roll = waterPre.rolls.join(',');
  }

  try {
    let legalResult = null;
    // List-import takes precedence. The resolved parcelKeys already
    // identify (muni, roll) for every imported row, so we skip the
    // legal-search round-trip and feed searchParcels directly. Other
    // filters (zone category, du, address) still apply on top via
    // buildParcelClauses inside searchParcels.
    if (hasList) {
      inputs.parcelKeys = listParcelKeys;
      setCount(`Fetching ${listParcelKeys.length} parcel${listParcelKeys.length === 1 ? '' : 's'} from the ${listSource === 'kept' ? 'kept parcels' : 'imported list'}…`);
    } else if (hasLegalSearch) {
      setCount('Searching legal index…');
      try {
        legalResult = await searchLegalIndex({
          ...legalInputs,
          municipality: inputs.municipality,
        });
        if (searchSuperseded(searchGeneration)) return;
      } catch (err) {
        console.error(err);
        setCount(err.message);
        return;
      }
      if (legalResult.matches.length === 0) {
        setCount('No legal-description matches found.');
        return;
      }
      inputs.parcelKeys = legalResult.matches;
      const legalCap = legalResult.truncated ? '+' : '';
      setCount(`${legalResult.matches.length}${legalCap} legal matches · fetching live parcels…`);
    }

    let parcelFc;
    try {
      parcelFc = await searchParcels(inputs);
      if (searchSuperseded(searchGeneration)) return;
    } catch (err) {
      console.error(err);
      // A cancelled or replaced search must not report its failure over the
      // status of whatever replaced it.
      if (searchSuperseded(searchGeneration)) return;
      setCount(`Search failed: ${err.message}`);
      return;
    }
    // With the Historical overlay on, Search covers the as-of date too: rolls
    // and addresses the snapshot has but today's roll does not (retired since)
    // join the results as the snapshot recorded them. Before the unmapped-roll
    // step, so a retired roll is not also given an approximate pin.
    if (!hasList && !hasLegalSearch && !waterPre?.applied) {
      const asOfOnly = snapshotOnlyMatches(inputs, parcelFc);
      if (asOfOnly.length > 0) {
        parcelFc = { ...parcelFc, features: [...(parcelFc.features || []), ...asOfOnly] };
      }
    }
    // ...and answers for that date only: a roll created since (the lot a
    // subdivision added) did not exist then, so it is left out rather than
    // drawn with today's boundary beside the as-of ones. Every kind of
    // search, within the municipality the snapshot is loaded for.
    let createdSince = [];
    if (historicalActive && historicalGeomByKey) {
      const asOf = existedAsOf(parcelFc, historicalGeomByKey, { canonicalRoll });
      if (asOf.dropped.length) {
        createdSince = asOf.dropped;
        parcelFc = { ...parcelFc, features: asOf.features };
      }
    }
    const createdSinceNote = createdSince.length
      ? `${createdSince.length} left out, created after ${historicalLoadedSnap}`
        + ` (roll ${createdSince.slice(0, 3).map(displayRoll).join(', ')}${createdSince.length > 3 ? ` +${createdSince.length - 3} more` : ''})`
      : '';
    // A roll MAO knows but ROLL_ENTRY hasn't mapped yet (a new subdivision,
    // a fresh split) comes back as an approximate pin rather than "not
    // found" — see lib/unmappedRolls.js. Added before the legal join below so
    // the stand-in rows get their Legal / Title cells like any other parcel.
    // Not under an as-of date for this municipality: a pin placed from
    // today's roll says nothing about the snapshot.
    const asOfScoped = historicalActive && historicalLoadedMuni === inputs.municipality;
    if (!hasList && !hasLegalSearch && !waterPre?.applied && !asOfScoped && isRollOnlySearch(inputs)) {
      const stillMissing = missingRollsFromResults(inputs.roll, parcelFc);
      if (stillMissing.length > 0) {
        setCount('Checking the assessment roll for parcels not yet mapped…');
        const unmapped = await resolveUnmappedRolls(stillMissing, inputs.municipality);
        if (searchSuperseded(searchGeneration)) return;
        if (unmapped.length > 0) {
          parcelFc = { ...parcelFc, features: [...(parcelFc.features || []), ...unmapped] };
        }
      }
    }
    // Always enrich the result table's Legal + Title columns from the
    // legal index, even when the user didn't type a legal-search
    // criterion. Previously only the explicit legal-search path
    // populated those cells, so a roll- or address-only search like
    // 'Steinbach 160200' would render Legal/Title blank even though
    // the index had a row for the parcel. We now look up the parcels'
    // (muni_no, roll_no_txt) keys directly and merge with any explicit
    // legal-search matches; the index is module-cached after first
    // load and warmLegalIndex() pre-fetches it on page init so this
    // join is effectively free after the first search.
    const parcelKeys = [];
    for (const f of parcelFc.features || []) {
      const k = parcelLegalKey(f.properties || {});
      if (k) parcelKeys.push(k);
    }
    let perParcelLegalRecs = [];
    try {
      perParcelLegalRecs = await lookupLegalRecordsByParcelKeys(parcelKeys);
      if (searchSuperseded(searchGeneration)) return;
    } catch (err) {
      console.warn('Legal lookup by parcel keys failed (non-fatal):', err);
    }
    const combinedLegalRecs = [
      ...(legalResult?.matches || []),
      ...perParcelLegalRecs,
    ];
    if (combinedLegalRecs.length > 0) {
      attachLegalMetadata(parcelFc, combinedLegalRecs);
    }
    // Land / Buildings / Total and tax status on the result hover.
    try {
      await stampAssessmentOnFc(parcelFc);
      if (searchSuperseded(searchGeneration)) return;
    } catch (err) {
      console.warn('Assessment stamp for search results failed (non-fatal):', err);
    }

    // The civic-number boxes decide client-side (ArcGIS SQL can't
    // cleanly CAST the leading digits of Property_Address) — contains
    // for a lone box, exact for From == To, range for two different
    // numbers. Both blank and the FC passes through. The street-name
    // substring, and every civic mode except a true range, already
    // narrowed the SQL fetch via buildParcelClauses, so this is
    // operating on at most a few hundred rows in the typical case. A
    // bare RANGE with no street name is the exception: it post-filters
    // whatever the muni query returned, which MAX_RESULTS caps at 1000.
    applyCivicNumberFilter(parcelFc, inputs.addressFrom, inputs.addressTo);
    // Street Type + Direction decide here too, for the same reason the
    // civic number does: ArcGIS SQL can't express "in type position",
    // so the dropdowns never narrow the fetch — they only filter it.
    applyStreetTypeDirFilter(parcelFc, inputs.addressType, inputs.addressDir);
    // A street PICKED from the typeahead means that one street: the SQL
    // substring fetched CHARLES ST and ST CHARLES ST alike, and this keeps
    // only the addresses that parse to the picked name.
    if (inputs.addressStreetExact) {
      parcelFc.features = (parcelFc.features || []).filter(
        (f) => addressOnStreet(f?.properties?.Property_Address, inputs.addressStreetExact),
      );
    }

    // Under an as-of date the grid answers for that date: each roll the
    // snapshot holds shows the snapshot's address, frontage or area, dwelling
    // units, assessed value and outline. After the address filters, which
    // matched on today's address: the row for the land that answers the
    // search stays, reading as it did then.
    if (historicalActive && historicalParcelsFc && historicalLoadedMuni === inputs.municipality) {
      parcelFc = applySnapshotRecord(parcelFc, historicalParcelsFc, {
        snapshot: historicalLoadedSnap, canonicalRoll, geomByKey: historicalGeomByKey,
      }).fc;
    }

    // Property Search never groups parcels — not from Roll # punctuation
    // ("83100+83200" is two parcels, not one subject), and not from a
    // parcel-list import row that carried several rolls in one cell. Every
    // parcel here keeps its own badge number, its own map highlight and its
    // own Parcel Snapshot.
    //
    // Grouping exists only for sales work, where the combined $/acre across
    // a multi-parcel transaction is the number that matters, so it lives on
    // the Sales tab and is stamped by handleSalesUpload alone. This search
    // path deliberately stamps no _saleGroupId of its own.

    // Site/Comp # from a parcel-list import: stamp the caller's label onto
    // each fetched parcel so assignParcelSeq uses it as the map/grid
    // number instead of the auto 1..N sequence. No-op unless the import
    // mapped a Site column.
    if (hasList && listSiteByKey) {
      for (const f of parcelFc.features || []) {
        const key = parcelLegalKey(f.properties || {});
        const site = key ? listSiteByKey.get(key) : null;
        if (site != null) f.properties._siteNo = site;
      }
    }

    const n = parcelFc.features.length;

    // Preserve the municipality scope resolved by a property-list import
    // without putting it back into the main picker (which would filter a
    // multi-municipality list). Agricultural datasets use these names to
    // fetch every relevant MASC/CLI shard in parallel.
    if (hasList) {
      listMatchedMunis = [...new Set(
        (parcelFc.features || [])
          .map((f) => f.properties?.Muni_Name_With_Typ)
          .filter(Boolean),
      )].sort();
      if (listMatchedMunis.length > 0) {
        inputs.municipalities = listMatchedMunis.slice();
      }
      resetMascAndGridToggles();
      // Same re-evaluation for the Assessment Parcels fabric — the
      // import cleared the picker, so this is the only point where the
      // button learns the list's municipality scope. Enables the button
      // only; the auto-toggle below stays gated on a picked muni.
      resetMuniParcelsToggle();
    }

    // Bulk roll-list diagnostics. When the user pasted a comma-separated
    // list of rolls, compare what came back against what they asked for
    // and surface any rolls that didn't match. List up to 10 inline; the
    // rest collapse into a "and N others" tail so a 50-roll typo doesn't
    // produce a 200-character count badge.
    const rollList = parseRollList(inputs.roll);
    const isBulkRollSearch = rollList.length > 1;
    let missingRolls = [];
    if (isBulkRollSearch) {
      // A roll left out as created since the as-of date was found; it is
      // reported by its own note, not as "not found".
      const sinceSet = new Set(createdSince.map(canonicalRoll));
      missingRolls = missingRollsFromResults(inputs.roll, parcelFc)
        .filter((r) => !sinceSet.has(canonicalRoll(r)));
    }

    if (n === 0) {
      if (createdSinceNote) {
        setCount(`No parcels found as of ${historicalLoadedSnap}: ${createdSinceNote}. Turn Historical off to search today’s roll.`);
      } else if (hasList) {
        setCount(`No parcels returned from Roll Entry for any of the ${listParcelKeys.length} ${listSource === 'kept' ? 'kept parcels' : 'imported list rows'}. Check that the rolls are current in MAO.`);
      } else if (isBulkRollSearch) {
        setCount(`No parcels found. None of the ${rollList.length} rolls matched in this municipality. Try removing filters or changing municipality.`);
      } else {
        setCount('No parcels found. Try removing filters or changing municipality.');
      }
      return;
    }

    const capNotes = [];
    if (legalResult?.truncated) capNotes.push('legal index cap reached — refine legal search');
    if (parcelFc._truncated) capNotes.push('server cap reached — refine your search');
    if (isBulkRollSearch && missingRolls.length > 0) {
      const inline = missingRolls.slice(0, 10).join(', ');
      const tail = missingRolls.length > 10 ? ` and ${missingRolls.length - 10} others` : '';
      capNotes.push(`${missingRolls.length} of ${rollList.length} not found: ${inline}${tail}`);
    }
    const unmappedNote = unmappedCountNote(parcelFc.features);
    if (unmappedNote) capNotes.push(unmappedNote);
    const asOfOnlyNote = snapshotOnlyNote(parcelFc.features);
    if (asOfOnlyNote) capNotes.push(asOfOnlyNote);
    if (createdSinceNote) capNotes.push(createdSinceNote);
    // List-import mode gets its own label that frames N as
    // "of the imported list", folding the resolver's unresolved
    // count into the tail so the user sees the full pipeline at a
    // glance: how many input rows resolved, then plotted.
    let countLabel;
    if (hasList) {
      countLabel = listImportCountLabel(n);
    } else {
      countLabel = isBulkRollSearch
        ? `${n} of ${rollList.length} rolls matched`
        : `${n} ${n === 1 ? 'parcel' : 'parcels'} found`;
    }
    // `let`: an active as-of date appends its highlight note once the first
    // setMapData push below reports what it swapped.
    let baseMsg = capNotes.length
      ? `${countLabel} (${capNotes.join('; ')})`
      : countLabel;
    // Stamp _rowKey so map clicks can find the matching table row,
    // plus _rollDisplay (.000 stripped) so the hover popup matches
    // the table cell. The muni-parcels FC stamps _rollDisplay in
    // arcgis.js's fetchAllParcelsInMunicipality; mirror it here for
    // search-result parcels so both feature sources read the same.
    // Also stamp _acres on properties so the hover popup can show
    // Acres / SF without round-tripping through the feature object.
    // OBJECTID is lifted to feature.id so setFeatureState() works
    // for the sales-CSV multi-parcel sibling highlight.
    for (const f of parcelFc.features) {
      const oid = f.properties?.OBJECTID;
      if (oid != null) {
        f.properties._rowKey = `p:${oid}`;
        f.id = oid;
      }
      const rd = rollDisplay(f.properties?.Roll_No_Txt);
      if (rd !== null) f.properties._rollDisplay = rd;
      const ac = parcelAcres(f);
      if (Number.isFinite(ac) && ac > 0) f.properties._acres = ac;
    }

    // Assign the stable map-numbering sequence for this fresh result set
    // (muni then Roll #, or the typed order when "Entry order" is on).
    // Done once, here — re-sorting / filtering the grid later never
    // renumbers, because the number is stamped on the feature.
    // Single-parcel results carry no number.
    if (parcelFc.features.length > 1) {
      assignParcelSeq(parcelFc.features, { rollOrder: activeRollOrder() });
    } else clearParcelSeq(parcelFc.features);

    // Show parcels-only rows immediately so the user sees something.
    renderTable(parcelFc.features.map((p) => ({ parcel: p, zoning: [], devPlan: [] })));
    setMapData(parcelFc, EMPTY_FC, EMPTY_FC);
    // Every later status line is built from baseMsg, so folding the as-of note
    // in here carries it through enrichment, water and soil stages alike.
    baseMsg += asOfHighlightNote(lastAsOfHighlight, $historicalYear?.value);
    // …and how many parcels were reduced to a pin because they changed after
    // the sale. Folded in at the same point and for the same reason: every
    // later status line is rebuilt from baseMsg.
    const withheldMsg = withheldNote(lastWithheldGeometry);
    if (withheldMsg) baseMsg += ` ${withheldMsg}.`;

    // The muni-wide parcel fabric (Assessment Parcels) is a manual
    // toggle only — it used to auto-show here on every muni-scoped
    // search for context, but turning a layer on that the user didn't
    // ask for costs a per-muni fetch and clutters the map.

    // Threshold rule: small/medium result sets auto-enrich so the
    // zoning + dev-plan columns are there as soon as the search
    // lands. Only very large result sets (above the threshold) skip
    // auto-enrichment because the per-parcel area-weighted join
    // (joinTopNByArea via @turf/intersect) gets slow on the main
    // thread; in that case we render the parcel rows now and offer
    // a "Load zoning + dev-plan" button on the count line.
    //
    // Threshold matches MAX_RESULTS so any normal muni-scoped
    // search auto-enriches — the previous 250-parcel cap surfaced
    // confusing empty Zoning columns for searches like "Springfield
    // (RM) + Zoning Changed" (708 parcels). turf.intersect on
    // ~1000 parcels × ~500 overlay polygons takes a few seconds,
    // which the busy spinner already covers.
    if (parcelFc.features.length > ENRICHMENT_THRESHOLD) {
      // A ticked water-rights filter must still be honoured when the
      // zoning / dev-plan enrichment is deferred, or the grid renders
      // unfiltered and the checkbox reads as inert. Only the WALLAS half
      // runs here: it is what the filter depends on, and it is far
      // cheaper than the overlay joins this branch exists to skip.
      //
      // This is the real snapshot-mode exposure. searchParcelsFromSnapshot
      // has no server-side OBJECTID pre-filter to lean on (live OBJECTIDs
      // don't map onto shard features) and returns the whole muni
      // uncapped, so a big muni lands here far more often than it does
      // against the live service.
      let deferredMsg = baseMsg;
      // Water influence always runs, filter ticked or not — a muni-wide search
      // caps at exactly ENRICHMENT_THRESHOLD and so ALWAYS lands in this
      // branch, and leaving it out rendered an empty Water column for every
      // such search. It is a pre-baked per-muni JSON, not an overlay join, so
      // it costs a fraction of what this branch exists to defer.
      const waterRows = parcelFc.features.map((p) => ({ parcel: p, zoning: [], devPlan: [] }));
      // Flood zones ride along for the same reason and at the same cost —
      // another pre-baked per-muni dictionary, one lookup per row.
      await Promise.all([stampWaterInfluence(waterRows), stampFloodZones(waterRows), stampLandfacts(waterRows), stampMfNewbuild(waterRows), stampCondoDev(waterRows)]);
      if (searchSuperseded(searchGeneration)) return;
      if (waterFilterActive()) {
        setCount(`${baseMsg} · Checking water-rights licences…`);
        const rows = waterRows;
        await Promise.all([stampTileDrainage(rows), stampIrrigation(rows)]);
        if (searchSuperseded(searchGeneration)) return;
        lastWaterFilterDropped = dropSliverOnlyMatches(rows, parcelFc);
        renderTable(rows);
        setMapData(parcelFc, EMPTY_FC, EMPTY_FC);
        deferredMsg = hasList
          ? listImportCountLabel(parcelFc.features.length)
          : (lastWaterFilterDropped > 0 ? `${baseMsg} · ${waterFilterDropNote()}` : baseMsg);
      } else {
        // Re-render so the freshly stamped Water column is visible without
        // the user having to click "Load zoning + dev-plan".
        renderTable(waterRows);
        setMapData(parcelFc, EMPTY_FC, EMPTY_FC);
      }
      renderEnrichButton(parcelFc, inputs, deferredMsg);
    } else {
      await enrichOverlays(parcelFc, inputs, baseMsg);
      if (searchSuperseded(searchGeneration)) return;
      // Changes = Filter is a view filter over the enriched rows, so it is
      // applied here, once the `_changesText` stamps exist — the same
      // moment the waterfront boxes' post-search view filter would run.
      if (getChangesMode() === 'filter') await onChangesFilterToggle();
      if (searchSuperseded(searchGeneration)) return;
      // Property-list imports should arrive with the same agricultural
      // analysis fields as Sales Analysis. Load Manitoba Soil Survey/CLI
      // polygons for every represented municipality, stamp the dominant
      // CLI capability + soil type onto each parcel, and cache the polygons
      // so either CLI map mode turns on immediately when requested.
      // Same gate as the sales path: the soil join is the expensive step and
      // an imported property list is no more agricultural by default than a
      // sales search. The Agricultural preset backfills it on demand.
      if (hasList && listMatchedMunis?.length && agSoilRequested()) {
        setCount(`${baseMsg} · Loading soil survey data…`);
        const soilResult = await enrichImportedSoilComposition(
          parcelFc,
          listMatchedMunis,
          searchGeneration,
          'list',
        );
        if (soilResult.superseded) return;
        if (soilResult.featureCount > 0) {
          refreshResultsTableAfterCompositionStamp();
          // Same late-push rule as the sales tail below: push what is on the
          // map now, not the set captured before a soil load that can run for
          // tens of seconds. The stamps are on the shared parcel objects, so
          // a narrowed view carries them.
          setMapData(
            currentRows.length > 0
              ? { type: 'FeatureCollection', features: currentRows.map((r) => r.parcel) }
              : parcelFc,
            lastZoningFc, lastDevPlanFc, { fit: false },
          );
        }
        // Recompute against what actually survived. enrichOverlays runs
        // dropSliverOnlyMatches after baseMsg was built, so the original
        // string can claim more parcels than the grid is showing — the
        // same trap the sales path sidesteps via lastWaterFilterDropped.
        const finalMsg = hasList
          ? listImportCountLabel(parcelFc.features.length)
          : baseMsg;
        if (soilResult.complete) {
          setCount(finalMsg);
        } else {
          const failedMunis = soilResult.failures.map((failure) => failure.muni).join(', ');
          setCount(`${finalMsg} · Soil data failed for ${failedMunis}; run Search again to retry.`);
        }
      }
    }
    autoEnableMuniParcels();
  } finally {
    if (!searchSuperseded(searchGeneration)) setBusy(false);
  }
}

// A search over more municipalities than this leaves Assessment Parcels to
// a deliberate click: the fabric is one fetch per muni, and a wide list
// import would otherwise pull dozens of them unasked.
const AUTO_MUNI_PARCELS_MAX_MUNIS = 3;

/**
 * Turn Assessment Parcels on after a search lands, so the results sit on
 * the grey parcel fabric by default (Jason, 2026-10-07). Goes through the
 * layer's own toggle so its button state stays honest. Not awaited: the
 * fabric loads behind the finished results rather than holding the busy
 * spinner. Property Search only — Sales Analysis keeps its own layer
 * choices. Skipped when the layer is already on, has no muni scope
 * (button disabled), or the scope is wider than the cap above.
 */
function autoEnableMuniParcels() {
  if (getActiveTabName() !== 'property') return;
  if (!$muniParcelsToggle || $muniParcelsToggle.disabled) return;
  if ($muniParcelsToggle.classList.contains('active')) return;
  if (scopedOverlayMunis().length > AUTO_MUNI_PARCELS_MAX_MUNIS) return;
  toggleAuxOverlay('muniParcels')
    .catch((err) => console.warn('auto Assessment Parcels failed', err));
}

/**
 * Count line for a property-list import.
 *
 * `plotted` must be how many parcels are actually on the grid, so the
 * line can never claim more than the user can see — the licensed
 * tile/irrigation filters remove parcels in two separate places (the
 * server-side OBJECTID clause before the fetch, then dropSliverOnlyMatches
 * after enrichment), and both shrink the visible set.
 *
 * Everything those filters removed is reported as ONE figure. Split into
 * two notes it reads like two unrelated problems; folded into `plotted`
 * with no note at all it's indistinguishable from rolls that failed to
 * resolve, which is the ambiguity this exists to kill.
 */
function listImportCountLabel(plotted) {
  const importedTotal = (listParcelKeys?.length || 0) + (listUnresolvedRows?.length || 0);
  const unresolvedTail = listUnresolvedRows?.length
    ? ` · ${listUnresolvedRows.length} unresolved (see panel)`
    : '';
  const excluded = waterFilterActive()
    ? (listParcelKeys?.length || 0) - plotted
    : 0;
  const filterTail = excluded > 0
    ? ` · ${excluded} excluded by the ${waterFilterNames()} filter`
    : '';
  return `${plotted} of ${importedTotal} ${listSource === 'kept' ? 'kept' : 'imported'} parcels plotted${filterTail}${unresolvedTail}`;
}

const ENRICHMENT_THRESHOLD = 1000;

// ---------- Sales-CSV upload ----------

const $resultsTable = document.getElementById('results');

/**
 * Read a sales CSV (Sale Date, Consideration, Municipality, Roll
 * Number, [Street Address, Legal Description, Primary Property]),
 * group by municipality, fetch matching ROLL_ENTRY parcels per muni,
 * stamp the sale info onto each matched feature, then route
 * everything through the same display pipeline as a regular search.
 *
 * The table picks up a `sales-mode` class on #results so the Sale
 * Date / Sale Price columns reveal themselves; popups render the
 * sale info inline. Munis that don't normalize cleanly or rolls that
 * don't match anything in ROLL_ENTRY get reported in the count line
 * so the user sees what was lost.
 */
// The parseSalesCsv records behind the set on the Sales tab, kept for the
// Sales history dialog (salesHistoryDialog.js) to fall back on.
let loadedSalesRecords = null;
initSalesHistory({ getLoadedSales: () => loadedSalesRecords });
document.getElementById('sales-history-open')?.addEventListener('click', () => openSalesHistory());

async function handleSalesUpload(file) {
  lastSalesLookupWarning = '';
  // Same rule as runSearch: parcels on the map disarm the muni picker.
  disarmSearchPicker();
  // Drop the narrowing baseline for the set being replaced. Every entry
  // point lands here - dropzone, paste, Recent uploads, and the sales-database
  // panel - but only the panel knows a municipality selection, and it re-sets
  // this AFTER awaiting us. So a pasted CSV correctly ends up with no baseline
  // and is never narrowed by checkboxes that do not describe it.
  salesMuniLoaded = null;
  // …and the same rule for the snapshot: a new upload is a new result set, so
  // any image on the page is of the previous one. Covers every entry point
  // into this function — dropzone, paste modal and Recent uploads alike.
  // A CSV has its own row order, which is the vendor's sort rather than
  // anything the user chose — "Entry order" is a typed-Roll#-list option
  // only, so drop any order left over from an earlier search.
  enteredRollOrder = null;
  const uploadGeneration = ++salesEnrichmentGeneration;
  salesExportEnrichmentComplete = false;
  setExportEnabled(false);
  setBusy(true);
  try {
    setCount('Reading CSV…');
    // Kick off the assessment-index pre-warm immediately — it's a
    // ~3.5 MiB gzipped fetch + ~430k-row Map build, and overlapping
    // it with the per-muni parcel lookups means the stamping pass
    // below pays no extra latency on a warm shard. Failure is
    // non-fatal (warmAssessmentIndex itself swallows the error and
    // logs a warning); the per-parcel lookup helper short-circuits
    // to null so _isVacantLand simply stays undefined when the
    // shard isn't reachable, which the filter treats as 'unknown'.
    warmAssessmentIndex();
    // Accept both a File (from the upload input) and a pre-loaded
    // { name, text } object (from the Recent uploads picker). Lets
    // the same pipeline drive either entry point without copying.
    const text = (typeof file?.text === 'function') ? await file.text() : (file?.text || '');
    const fileName = file?.name || 'sales.csv';
    // Cache this CSV for the Recent uploads picker — only when the
    // text actually parsed to records (failed parses skip the cache
    // entirely so a malformed file doesn't pollute the history).
    const { records, skipped: parserSkipped } = parseSalesCsvWithReport(text);
    // The fallback source for the Sales history dialog (no database imported).
    loadedSalesRecords = records;
    if (records.length === 0) {
      setCount('No usable rows in CSV. Expecting Roll Number + Municipality columns.');
      return;
    }
    rememberUpload(fileName, text);
    lastSalesSource = { name: fileName, text };

    // Group by normalized muni. Track each unmatched record alongside
    // a human-readable `reason` so the unmatched-records panel can
    // surface why a row dropped out — three buckets, in priority
    // order: empty Roll/Muni in the CSV, Muni didn't normalise to
    // a Roll_Entry-style 'NAME (TYPE)' value, or made it through but
    // the roll wasn't in Roll_Entry (added later, after the API match).
    const byMuni = new Map();
    // Group key -> Roll Entry names to query, for keys that stand for several
    // (see northernMuniCandidates). Absent = the key is itself the one name.
    const muniCandidates = new Map();
    const knownMuniNames = $municipality
      ? Array.from($municipality.options).map((o) => o.value).filter(Boolean)
      : [];
    const unmatchedRecords = [];
    for (const r of records) {
      if (!r.rollNumber || !r.municipality) {
        unmatchedRecords.push({ ...r, reason: 'Roll # or Municipality blank in CSV row' });
        continue;
      }
      let muni = normalizeMuniFromCsv(r.municipality);
      if (!muni) {
        // MAO's Northern Affairs names ("HARWILL-NORTHERN AFFAIRS ACT",
        // "MUNICIPAL AND NORTHERN RELATIONS") — see northernMuniCandidates.
        // Several candidates (the four 700-703 districts) are all queried
        // and the roll decides, under one combined group key.
        const north = northernMuniCandidates(r.municipality, knownMuniNames);
        if (north.length === 1) muni = north[0];
        else if (north.length > 1) {
          muni = north.join(' / ');
          muniCandidates.set(muni, north);
        }
      }
      if (!muni) {
        unmatchedRecords.push({ ...r, reason: `Municipality not recognised: "${r.municipality}"` });
        continue;
      }
      if (!byMuni.has(muni)) byMuni.set(muni, []);
      byMuni.get(muni).push(r);
    }
    const dropped = unmatchedRecords.length;
    // The upload report: every row of the file is either loaded or listed in
    // the panel with why. Rows the parser dropped never became records, so
    // they join the panel here, after `dropped`, and stay out of the sale
    // counts on the status line.
    const uploadReport = { totalRows: records.length + parserSkipped.length };
    const panelRows = () => [
      ...unmatchedRecords,
      ...parserSkipped.map((s) => ({ ...s, reason: 'Roll # or Municipality blank in CSV row' })),
    ];

    if (byMuni.size === 0) {
      setCount(`Couldn't normalize any of the ${records.length} CSV rows to a known municipality.`);
      renderUnmatchedPanel(panelRows(), uploadReport);
      return;
    }

    setCount(`Looking up ${records.length - dropped} sales across ${byMuni.size} municipalities…`);

    // Per-muni Roll # lookups in parallel. searchParcels treats the
    // comma-separated roll list and the muni dropdown together.
    // Capture per-muni fetch errors so we can surface them in the
    // count message instead of pretending every row was "not in
    // Roll_Entry" — used to be a silent failure mode on rate-limit
    // (ArcGIS returns 429, searchParcels throws, every record got
    // tagged "Roll # not found" with no signal to the user).
    const fetchErrors = [];
    const fetches = [...byMuni.entries()].map(async ([muni, recs]) => {
      const rolls = recs.map((r) => r.rollNumber).filter(Boolean).join(',');
      let fc = { type: 'FeatureCollection', features: [] };
      // Usually one Roll Entry name; several when one CSV name maps to more
      // (MAO's "MUNICIPAL AND NORTHERN RELATIONS" -> districts 700-703).
      const cands = muniCandidates.get(muni) || [muni];
      let lookupError = null;
      try {
        if (cands.length === 1) {
          fc = await searchParcels({ municipality: muni, roll: rolls });
        } else {
          const parts = await Promise.all(cands.map((c) => searchParcels({ municipality: c, roll: rolls })));
          fc = { type: 'FeatureCollection',
                 features: parts.flatMap((p) => p?.features || []),
                 _truncated: parts.some((p) => p?._truncated === true) };
        }
      } catch (err) {
        console.warn(`searchParcels failed for ${muni}`, err);
        lookupError = err.message || String(err);
        fetchErrors.push({ muni, message: lookupError });
      }
      // A lookup that stopped short has established NOTHING about the rolls it
      // never reached, so the "not in Roll_Entry" reason below would be a plain
      // falsehood for them. Carried out to the summary line too — a silently
      // short result set is the one failure the user cannot see in the grid.
      const lookupTruncated = fc._truncated === true;
      // A lookup that FAILED has established nothing about any of them. Left
      // to fall through, every roll reached the approximate-pin fallback
      // below and the whole municipality came back "(not mapped)" with no
      // error shown — Thompson's 68 ICI sales, 2026-10-29.
      const notLookedUp = lookupTruncated || lookupError != null;
      // Reconcile this muni's CSV rows down to distinct SALES before
      // stamping. A MAO export repeats a portfolio sale's block once
      // per member, so the same (roll, date, price) can appear several
      // times — those collapse. A roll sold twice on different dates
      // is two comps and both survive; each becomes its own feature
      // below. See lib/salesDedupe.js for the identity rules (muni is
      // part of the key: roll 300.000 exists in most RMs).
      const { salesByRoll, duplicateRows } = dedupeSalesByRoll(recs, {
        canonicalRoll,
        saleDateValue: parseSaleDate,
      });

      // Expand to one feature per SALE (see lib/salesDedupe.js), so a
      // repeat-sold parcel gets its own table row, sale-group rollup and
      // export line per transaction. Only the _saleSeq 0 feature is
      // drawn on the map — see dedupeParcelFeaturesForMap().
      // Named so the parcels drawn from the change history (below) get
      // exactly the same sale stamping as the ones Roll_Entry returned.
      const stampSale = (p, sale, saleSeq, sales) => {
          // Group date/price: parseSalesCsv already copied the
          // primary's saleDate + consideration onto every member of
          // the group, so reading them here works regardless of
          // whether this row was the primary or a continuation.
          p._saleDate        = sale.saleDate || null;
          p._salePrice       = sale.consideration || null;
          p._primaryProperty = sale.primaryProperty || null;
          // MAO's own Residential / ICI / Farm classification, which is the
          // top layer of the Primary Property filter. Present only on the
          // database export — a hand-pasted MAO block is the seven-column
          // grid with no type column — so null is normal, not a fault, and
          // primaryProperty.js infers the family from the descriptor when
          // it is missing.
          p._saleTypeGroup   = sale.saleTypeGroup || null;
          // The sale's category (its family) and the colour the map fills
          // it with; the legend is built from the same pair.
          p._saleCategory    = saleCategoryOf(p);
          p._catColor        = colorForCategory(p._saleCategory);
          // N1 comp-database ID from the crosswalk column. Null (not '')
          // when absent so the N1 filter's truthiness test reads clean.
          p._n1Id            = sale.n1Id || null;
          // CSV's raw "Legal Description" cell. Lives alongside the
          // legal-index-derived _plan/_legalDescription so the Plan #
          // filter can fall back to substring-matching against the
          // CSV-supplied text when the legal-index has no record for
          // this roll (e.g. Headingley sales 6163 / 6165 carry
          // "6--66600" / "4--66600" in the CSV but no legal-index hit
          // → _plan is null and the filter would otherwise miss them).
          p._csvLegal        = sale.legalDescription || null;
          // At-sale parcel size + how far this sale's evidence supports the
          // boundary we are about to draw, from the MAO database export's
          // Parcel Size / Parcel Size Unit / Parcel Change columns.
          //
          // The pipeline has already decided which size is safe to analyse
          // from — the PDF's at-sale figure, today's figure where the parcel
          // is verified unchanged, or nothing at all — so this only carries
          // that verdict onto the feature. See lib/saleSize.js for why a
          // blank must never fall back to today's acreage, and why a pasted
          // comp set (which has none of these columns) keeps the old
          // behaviour instead.
          Object.assign(p, saleSizeStamp(sale));
          // Group identity for the on-hover sibling-highlight + the
          // group price-per-acre / price-per-sf table columns. Used
          // by handleSalesUpload's group-totals pass below.
          p._saleGroupId  = sale.groupId;
          p._saleIsPrimary = sale.isPrimary;
          // Pre-formatted history for the map popup. Only the most
          // recent sale's feature reaches the map source, so without
          // this the popup would present a repeat-sold parcel as if it
          // had transacted once. A plain string (not an array) because
          // MapLibre stringifies non-scalar feature properties on the
          // way through the GeoJSON source.
          if (sales.length > 1) {
            p._saleHistoryText = sales
              .map((s) => [s.saleDate || 'undated', s.consideration || ''].join(' ').trim())
              .join(' · ');
          }
      };
      const expanded = expandFeaturesBySale(fc.features, salesByRoll, stampSale);
      const features = expanded.features;
      const matchedRolls = expanded.matchedRolls;
      let matchedSales = expanded.matchedSales;

      // Rolls Roll_Entry no longer has: draw them from their last outline in
      // the parcel change history instead of leaving the sale unplottable.
      // Skipped when the lookup was truncated (those rolls were never asked
      // about, so they are not known to be missing).
      let fromHistory = 0;
      const missing = notLookedUp ? [] : [...salesByRoll.keys()].filter((r) => !matchedRolls.has(r));
      if (missing.length) {
        try {
          const hist = (await Promise.all(cands.map((c) => historicalRollFeaturesForMuni(c, missing)))).flat();
          if (hist.length) {
            const more = expandFeaturesBySale(hist, salesByRoll, stampSale);
            features.push(...more.features);
            for (const r of more.matchedRolls) matchedRolls.add(r);
            matchedSales += more.matchedSales;
            fromHistory = more.matchedSales;
          }
        } catch (err) {
          console.warn(`Parcel history lookup for ${muni}'s missing rolls failed (non-fatal)`, err);
        }
      }

      // Still missing: rolls MAO has assessed (and sold) but the province has
      // not mapped yet — newly registered subdivision lots, split rolls,
      // Northern Affairs land. Same stand-in as a roll search: an approximate
      // pin from the legal description's quarter/section, the municipality,
      // or the nearest-numbered mapped rolls (lib/unmappedRolls.js). Never
      // throws; a roll it cannot place stays unmatched as before.
      let unmappedSales = 0;
      const stillMissing = notLookedUp ? [] : [...salesByRoll.keys()].filter((r) => !matchedRolls.has(r));
      if (stillMissing.length) {
        const fallbackLegal = new Map(stillMissing.map((r) => {
          const s = salesByRoll.get(r)?.[0] || {};
          return [canonicalRoll(r), { legal_description: s.legalDescription || '', civic_address: s.streetAddress || '' }];
        }));
        const pins = await resolveUnmappedRolls(stillMissing, muni, { fallbackLegal, ...SALE_PIN_OPTIONS });
        // Re-key to the sale's own roll spelling, and give each pin an id that
        // is unique across municipalities (resolveUnmappedRolls numbers from 1
        // per call, which the per-parcel dedupe would merge across munis).
        const byCanon = new Map(stillMissing.map((r) => [canonicalRoll(r), r]));
        for (const f of pins) {
          const k = byCanon.get(canonicalRoll(f.properties.Roll_No_Txt));
          if (k) f.properties.Roll_No_Txt = k;
          f.properties.OBJECTID = nextSalePinOid();
        }
        if (pins.length) {
          const more = expandFeaturesBySale(pins, salesByRoll, stampSale);
          features.push(...more.features);
          for (const r of more.matchedRolls) matchedRolls.add(r);
          matchedSales += more.matchedSales;
          unmappedSales = more.matchedSales;
        }
      }
      fc = { ...fc, features };

      return {
        muni,
        fc,
        total: recs.length,
        matched: matchedSales,
        parcels: matchedRolls.size,
        fromHistory,
        unmappedSales,
        duplicateRows,
        lookupTruncated,
        lookupError,
        // Roll_No_Txt simply not in Roll_Entry for this muni (most
        // common cause: typo / old roll / wrong muni assignment in the
        // source CSV) — unless the lookup itself failed or stopped short,
        // in which case these rolls were never queried and the miss is ours.
        unmatched: unmatchedSales(
          salesByRoll,
          matchedRolls,
          lookupError != null
            ? `${muni} parcel lookup failed (${lookupError}) — not a Roll_Entry miss; search again`
            : lookupTruncated
              ? `${muni} roll lookup stopped at its ceiling before reaching this roll — not a Roll_Entry miss`
              : `Roll # not found in Roll_Entry for ${muni}`,
        ),
      };
    });
    const results = await Promise.all(fetches);
    if (searchSuperseded(uploadGeneration)) return;

    // Merge all FCs into one parcelFc. Per-muni unmatched buckets fold
    // into the global unmatchedRecords list so the panel surfaces all
    // three reasons (empty / muni-unrecognised / not-in-Roll-Entry) in
    // a single place.
    const parcelFc = { type: 'FeatureCollection', features: [] };
    let totalMatched = 0;
    // Counts for the summary line. `totalMatched` is now distinct SALES
    // plotted (a parcel sold twice contributes 2), so it needs its own
    // parcel count alongside it — the two differ whenever the upload
    // holds a repeat sale, and reporting only one of them against a
    // raw CSV row count is what made the old line unreadable.
    let totalParcels = 0;
    let totalDuplicateRows = 0;
    let totalFromHistory = 0;
    let totalUnmappedSales = 0;
    for (const r of results) {
      parcelFc.features.push(...(r.fc.features || []));
      totalMatched += r.matched;
      totalParcels += r.parcels || 0;
      totalDuplicateRows += (r.duplicateRows || []).length;
      totalFromHistory += r.fromHistory || 0;
      totalUnmappedSales += r.unmappedSales || 0;
      unmatchedRecords.push(...(r.unmatched || []));
    }
    // Munis whose roll lookup stopped short. This has to be said out loud: a
    // truncated result set looks exactly like a complete one in the grid, and
    // before this the only trace was an unmatched panel blaming Roll_Entry.
    const truncatedMunis = results.filter((r) => r.lookupTruncated).map((r) => r.muni);
    // Distinct sales the CSV actually described, after collapsing exact
    // re-listings: everything that plotted plus everything whose roll
    // wasn't in Roll_Entry. This is the honest denominator — `records`
    // counts rows, and rows are not sales.
    const totalSales = totalMatched + unmatchedRecords.length;

    if (parcelFc.features.length === 0) {
      // Distinguish a clean "no matches" (CSV rows don't exist in
      // Roll_Entry) from a fetch-side failure (the most common cause
      // of zero matches in practice: ArcGIS rate-limited the bulk
      // query). Surface the error so the user can retry instead of
      // chasing imagined CSV problems.
      if (fetchErrors.length > 0) {
        const rateLimited = fetchErrors.some((e) => /429|rate-limited/i.test(e.message));
        if (rateLimited) {
          lastSalesLookupWarning = `Upload failed: ArcGIS rate-limited. Wait ~60s and try again. (${fetchErrors.length} muni fetch${fetchErrors.length === 1 ? '' : 'es'} failed)`;
        } else {
          lastSalesLookupWarning = `Upload failed: ${fetchErrors[0].message}. Retry or check Roll_Entry for ${fetchErrors[0].muni}.`;
        }
        setCount(lastSalesLookupWarning);
      } else {
        setCount(`No matching parcels found for the ${records.length} CSV rows. ` +
                 `Check that municipality names and roll numbers match Roll_Entry.`);
      }
      renderUnmatchedPanel(panelRows(), uploadReport);
      return;
    }

    // Stamp _rowKey + _rollDisplay + _acres so the table/map pipeline
    // behaves the same as a regular search. Also lift OBJECTID up to
    // the GeoJSON feature.id so MapLibre's setFeatureState() can
    // address each parcel by id (used for the multi-parcel-sale
    // sibling highlight on hover).
    for (const f of parcelFc.features) {
      const oid = f.properties?.OBJECTID;
      if (oid != null) {
        // _rowKey addresses a TABLE ROW, so it must be unique per sale —
        // a repeat-sold parcel has one row per sale. The most recent
        // sale (_saleSeq 0) keeps the bare `p:<oid>` key so a map click,
        // which can only resolve to the one drawn polygon, still scrolls
        // to that parcel's primary row exactly as before.
        const seq = f.properties._saleSeq;
        f.properties._rowKey = seq ? `p:${oid}#${seq}` : `p:${oid}`;
        f.id = oid;
      }
      const rd = rollDisplay(f.properties?.Roll_No_Txt);
      if (rd !== null) f.properties._rollDisplay = rd;
      const ac = parcelAcres(f);
      if (Number.isFinite(ac) && ac > 0) f.properties._acres = ac;
    }

    // Always-on legal enrichment: same path runSearch uses.
    const parcelKeys = [];
    for (const f of parcelFc.features || []) {
      const k = parcelLegalKey(f.properties || {});
      if (k) parcelKeys.push(k);
    }
    try {
      const recs2 = await lookupLegalRecordsByParcelKeys(parcelKeys);
      if (recs2.length > 0) attachLegalMetadata(parcelFc, recs2);
    } catch (err) {
      console.warn('Legal lookup for sales upload failed (non-fatal):', err);
    }

    // Per-parcel vacant-land enrichment from the MAO-derived assessment
    // index. Each matched parcel gets its latest-year land/buildings/
    // total stamped onto the feature, plus a boolean _isVacantLand
    // flag computed via the strict isVacantLand() predicate (land > 0
    // AND buildings/total < 2%). Parcels missing from the shard get
    // _isVacantLand = undefined — the filter treats that as 'not
    // known to be vacant' so they drop out of "Vacant land only"
    // results. Non-fatal: any error here just leaves the flags off
    // and the filter degrades gracefully.
    //
    // Prefetch every muni's assessment shard up front so the loop
    // below hits an in-memory cache for every lookup. Without this
    // the per-parcel lookupAssessment calls would fan out as one
    // shard fetch per muni serially — fine in steady state thanks
    // to the in-flight Promise dedup, but slower than firing them
    // all in parallel here. When shards aren't available (older
    // builds without the per-muni JSONs), prefetch is a no-op and
    // the loop falls back to the full-index worker path.
    await stampAssessmentOnFc(parcelFc, { vacantFlag: true });

    // Outline at sale: which outline each sale's roll had on its sale date,
    // from the weekly parcel change history. Bounded and non-fatal — the
    // history is context, and a slow or missing shard must not hold up or
    // fail the upload.
    setCount('Checking parcel history…');
    await stampSaleHistory(parcelFc);
    if (searchSuperseded(uploadGeneration)) return;

    // Activate the Sale Date / Sale Price columns.
    if ($resultsTable) $resultsTable.classList.add('sales-mode');
    // Reveal the sidebar's size-range filter row (gated by CSS on
    // body.sales-mode). Toggling on body rather than the sidebar
    // alone keeps the rule shape simple and lets future sales-only
    // affordances anywhere in the layout share the same gate.
    document.body.classList.add('sales-mode');

    // Assign the stable map-numbering sequence (muni then Roll #) for
    // this uploaded sales set, so the "Number parcels" toggle works on
    // comp maps the same way it does for a roll-list search.
    //
    // Numbering is per PARCEL, not per sale row: a parcel that sold
    // twice is one polygon and must carry one badge, so the number is
    // assigned on the deduped list and then copied onto that parcel's
    // other sale rows. Both of its table rows therefore show the same
    // "#", which reads correctly — they are the same parcel on the map.
    const uniqueParcels = uniqueParcelFeatures(parcelFc.features);
    if (uniqueParcels.length > 1) assignParcelSeq(uniqueParcels);
    else clearParcelSeq(parcelFc.features);
    if (uniqueParcels.length !== parcelFc.features.length) {
      const seqByOid = new Map();
      for (const f of uniqueParcels) seqByOid.set(f.properties?.OBJECTID, f.properties?._seq);
      for (const f of parcelFc.features) {
        const s = seqByOid.get(f.properties?.OBJECTID);
        if (s != null) f.properties._seq = s;
      }
    }

    // Render parcels-only rows immediately, then run the same
    // overlay enrichment pipeline runSearch uses (respecting the same
    // ENRICHMENT_THRESHOLD threshold).
    renderTable(parcelFc.features.map((p) => ({ parcel: p, zoning: [], devPlan: [] })));
    // A sales export must never race ahead of the full parcel enrichment.
    // It is re-enabled by the final render after every requested dataset
    // has either loaded or reported that no coverage is available.
    setExportEnabled(false);
    setMapData(parcelFc, EMPTY_FC, EMPTY_FC);

    // Single combined "N unmatched" suffix that pairs with the panel
    // below the count line — the panel surfaces the per-row reasons
    // (empty, muni-unrecognised, not-in-Roll-Entry) so the count text
    // doesn't have to break it down inline.
    const nSkipped = unmatchedRecords.length + parserSkipped.length;
    const unmatchedNote = nSkipped > 0
      ? ` · ${nSkipped} ${nSkipped === 1 ? 'row' : 'rows'} skipped (see panel)`
      : '';
    // Sales, parcels and CSV rows are three different numbers and the
    // line now says so. The old text read "459 of 556 sales plotted",
    // comparing parcels found against rows read — which looked like ~90
    // missing sales when nothing was missing at all.
    //
    //   sales   distinct (parcel, date, price) events after collapsing
    //           the export's repeated portfolio blocks
    //   parcels distinct rolls those sales touched — fewer than sales
    //           whenever something sold more than once
    //
    // The merged-duplicates note is what lets the user reconcile back to
    // the raw CSV: sales + duplicates merged = rows they uploaded. Each
    // note is omitted when it would be a no-op, so a plain upload with
    // no repeats and no duplicates reads exactly as it always did.
    const parcelNote = totalParcels !== totalMatched
      ? ` across ${totalParcels} parcels`
      : '';
    const dupeNote = totalDuplicateRows > 0
      ? ` · ${totalDuplicateRows} duplicate row${totalDuplicateRows === 1 ? '' : 's'} merged`
      : '';
    const truncNote = truncatedMunis.length > 0
      ? ` · ⚠ roll lookup incomplete for ${truncatedMunis.join(', ')} — sales are MISSING, not absent`
      : '';
    // Some munis plotted and some failed outright. The all-failed case never
    // reaches here (the zero-features branch above reports it).
    const failNote = fetchErrors.length > 0
      ? ` · ⚠ parcel lookup FAILED for ${fetchErrors.map((e) => e.muni).join(', ')} (${fetchErrors[0].message}) — search again`
      : '';
    lastSalesLookupWarning = failNote ? failNote.replace(/^ · /, '') : '';
    // Parcels reduced to a pin because they changed after their sale. This is
    // the path where that actually happens (setMapData above has already run,
    // so the count is in hand), and it needs saying out loud: a pin among
    // polygons otherwise reads as a rendering glitch rather than a finding.
    const withheldMsg = withheldNote(lastWithheldGeometry);
    const withheldNoteText = withheldMsg ? ` · ${withheldMsg}` : '';
    // Sales on retired rolls, plotted from their last outline in the change history.
    const historyNote = totalFromHistory > 0
      ? ` · ${totalFromHistory} on retired roll${totalFromHistory === 1 ? '' : 's'}, drawn from prior outlines`
      : '';
    const unmappedSaleNote = totalUnmappedSales > 0
      ? ` · ${totalUnmappedSales} not yet on the parcel map, shown at an approximate location`
      : '';
    const baseMsg = `${totalMatched} of ${totalSales} sales plotted${parcelNote}`
                  + `${historyNote}${unmappedSaleNote}${dupeNote}${unmatchedNote}${failNote}${truncNote}${withheldNoteText}`;
    renderUnmatchedPanel(panelRows(), uploadReport);

    // Auto-set the muni dropdown to a "dominant" muni — the one with
    // the most matched parcels in the upload. Single-muni uploads
    // continue to behave exactly the same (their only muni is the
    // dominant). Multi-muni uploads now also get a dominant muni
    // set so the muni-scoped affordances (MASC Rating, CLI Soil,
    // Muni Website, PD Website, the Other-Searches category dropdown,
    // and the size/vacant filter sales-only rows) all enable
    // themselves instead of staying disabled until the user manually
    // picks a muni. The dropdown stays interactive so the user can
    // switch to a different muni in the upload to view its overlays.
    //
    // Two things stay scoped to truly-single-muni uploads, marked
    // with the `isSingleMuni` flag below: (a) the `inputsMuni` passed
    // to enrichOverlays — multi-muni needs the per-parcel spatial
    // query path so zoning/dev-plan reach every parcel, not just the
    // dominant's; (b) the Roll Layer auto-toggle — Roll Layer renders
    // one muni's parcel fabric at a time, and surfacing only the
    // dominant's would mislead in a multi-muni context.
    // Ranked by PARCEL count, not sale count — "dominant muni" means the
    // one holding most of the upload's geography, and a single parcel
    // that sold three times shouldn't outweigh three separate parcels.
    const matchedByMuni = results
      .filter((r) => r.parcels > 0)
      .slice()
      .sort((a, b) => b.parcels - a.parcels || a.muni.localeCompare(b.muni));
    const matchedMuniSet = new Set(matchedByMuni.map((r) => r.muni));
    const matchedMuniCount = matchedMuniSet.size;
    const isSingleMuni = matchedMuniCount === 1;
    // Stash the full matched-muni list BEFORE the dropdown dispatch
    // below so resetMascAndGridToggles (which reads csvMatchedMunis to
    // decide the overlay loadKey) sees the new sales-mode value when
    // its 'change' handler runs. Sorted so loadKey comparison is stable.
    csvMatchedMunis = [...matchedMuniSet].sort();
    let dominantMuni = '';
    if (matchedByMuni.length > 0) {
      dominantMuni = matchedByMuni[0].muni;
      if ($municipality.value !== dominantMuni) {
        $municipality.value = dominantMuni;
        $municipality.dispatchEvent(new Event('change'));
      }
    }
    // Subject muni picker — populated for EVERY upload, including
    // single-muni ones.
    //
    // It used to hide itself below two munis, on the reasoning that a
    // one-option dropdown says nothing. But a roll number does not
    // identify a parcel on its own — the same roll exists in many
    // municipalities — so on a single-muni upload the picker was the
    // only thing that would have shown WHICH muni the roll was being
    // fetched from, and it was exactly the case where it was hidden.
    // A one-option dropdown answering that is worth its row.
    //
    // Filled HERE, as soon as the matched municipalities are known (moved
    // 2026-12-14). It used to be filled at the end of this function, after
    // the overlay and soil loads, so the row stayed hidden for as long as
    // those took: a subject set in that gap on a multi-muni import fell back
    // to the main Municipality dropdown, and a load cut short by a newer
    // search never showed the row at all.
    //
    // Defaults to the dominant muni (most matched parcels), so typing a
    // roll without touching the picker gets the likeliest match.
    if ($subjectMuni && $subjectMuniRow) {
      const munis = Array.isArray(csvMatchedMunis) ? csvMatchedMunis : [];
      $subjectMuni.innerHTML = '';
      for (const m of munis) {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        $subjectMuni.appendChild(opt);
      }
      // dominantMuni is the highest-matched-count muni captured earlier
      // in this function — fall back to the first matched muni if it's
      // not in scope here for any reason.
      const defaultMuni = dominantMuni || munis[0];
      if ([...$subjectMuni.options].some((o) => o.value === defaultMuni)) {
        $subjectMuni.value = defaultMuni;
      }
      // Only hidden when there is nothing at all to pick from, which
      // would leave an empty select claiming to name a municipality.
      $subjectMuniRow.hidden = munis.length === 0;
    }
    // Only pass the muni to enrichOverlays when the upload is truly
    // single-muni — multi-muni gets the matched-muni list so
    // enrichOverlays can fan out per-muni bulk overlay fetches in
    // parallel (one fetch per muni) instead of the per-parcel
    // envelope query path (one fetch per parcel × N).
    const inputsMuni = isSingleMuni ? dominantMuni : '';
    const fakeInputs = isSingleMuni
      ? { municipality: inputsMuni }
      : { municipalities: csvMatchedMunis.slice() };

    // Deliberately NOT mirroring runSearch's auto-toggle of the
    // Assessment Parcels layer here. A Property Search is a "where is
    // this parcel" question, so the surrounding grey fabric is context
    // worth having for free. A sales import is the opposite: the comps
    // ARE the subject of the map, and burying them under every parcel in
    // the municipality is noise the user then has to switch off. The
    // toggle is still one click away in Map layers > Parcel layers.

    // Sales Analysis is an appraisal-data workflow, so a completed import
    // means the parcel rows are fully enriched—not merely plotted. Load the
    // same zoning, development-plan, risk-area, MASC-rating, and land-cover
    // data as Property Search, then load and compose the Manitoba Soil
    // Survey polygons for every municipality represented in the import.
    // Development-plan designations are NOT loaded here. Joining them was
  // ~70 s of a ~100 s import — the single largest cost — because the
  // layer carries polygons an order of magnitude more complex than
  // zoning (35,729 vertices at the top end vs 2,893). They aren't part
  // of the sales workflow, so the Dev Plan Layer toggle loads them on
  // demand and backfills the grid, popup and export columns.
  devPlanDeferred = true;
  await enrichOverlays(parcelFc, fakeInputs, baseMsg, { skipDevPlan: true });
  if (searchSuperseded(uploadGeneration)) return;
    setExportEnabled(false);
    // Soil only when it has been asked for. This used to run on EVERY sales
    // search, on the reasoning that a completed import should be "fully
    // enriched, not merely plotted" — but the soil half of that is a 30-60s
    // parcel × polygon join, and most appraisal work here is not agricultural
    // (Jason, 2026-08-20/21). The rest of the enrichment above is cheap and
    // still unconditional; this is the expensive one.
    //
    // Nothing is lost by deferring it: picking the Agricultural preset later
    // runs ensureAgriculturalGridData(), which loads the survey and backfills
    // these same columns for the rows already on screen.
    // null when soil was not asked for — distinct from a soil FAILURE, which
    // is what salesExportEnrichmentComplete guards against.
    let soilResult = null;
    if (agSoilRequested()) {
      setCount(`${baseMsg} · Loading soil survey data…`);
      soilResult = await enrichImportedSoilComposition(
        parcelFc,
        csvMatchedMunis,
        uploadGeneration,
        'sales',
      );
      if (soilResult.superseded) return;
      salesExportEnrichmentComplete = soilResult.complete;
    } else {
      // Export stays ENABLED. The flag means "the enrichment that ran, ran
      // clean" — it exists to stop a half-written export after a retryable
      // soil failure. Declining to load soil is not a failure, and disabling
      // the CSV on every non-agricultural search would be a far worse
      // regression than blank soil columns.
      salesExportEnrichmentComplete = true;
      // The pre-baked soil shards ARE cheap, though (Jason, 2026-09-23: soil
      // name and productivity without toggling the map first): one ~200 KB
      // per-muni dictionary and a lookup per parcel — not the 30 ms/parcel
      // polygon clip the comment above defers. So every sales load stamps
      // soil for the parcels the shards cover (rural, >= 20 ac, 130 munis),
      // and only the MISSES — town lots, small parcels, the north — still
      // wait for the Agricultural preset's live join. A miss stays
      // unstamped, which the grid and charts read as "not loaded", never as
      // "no soil".
      try {
        setCount(`${baseMsg} · Loading soil…`);
        await stampSoilFromShards(parcelFc);
        if (searchSuperseded(uploadGeneration)) return;
      } catch (err) {
        console.warn('soil shard pass failed (non-fatal):', err);
      }
      // A newer upload started while the shards loaded: leave the rest to it.
      if (uploadGeneration !== salesEnrichmentGeneration) return;
    }

    // Compute multi-parcel sale group totals AFTER the enrichment
    // pipeline has stamped _acres on every parcel. Each parcel in a
    // group gets _saleGroupSize, _saleGroupTotalAcres, _saleGroupPpa
    // (price/acre), _saleGroupPpsf (price/sf), and a list of sibling
    // OBJECTIDs for the on-hover highlight. _saleGroupAcresIncomplete
    // flips true if any group member's acreage is missing — popups
    // then surface 'insufficient data' rather than a misleading
    // partial-acreage rate.
    computeSaleGroupTotals(parcelFc);

    // Subject parcel comparison — stamp centroid-to-centroid distance
    // from the subject (if one is set) onto every parcel. Re-runs on
    // every upload so a newly-uploaded CSV inherits distances from
    // the existing subject without the user having to re-Set it.
    if (subjectCentroid) {
      for (const f of parcelFc.features) {
        const c = computeCentroid(f);
        if (c) f.properties._distanceKm = haversineKm(subjectCentroid, c);
      }
    }

    // Populate the Class filter from the upload's matched parcels.
    // Re-run on every upload since the available values depend on
    // which parcels matched; setOptions keeps any ticked class that
    // still exists in the new list, so refiltering across uploads
    // doesn't silently reset. (`statuses` is still returned by the
    // helper and still feeds the popup / export — there's just no
    // status filter control to fill any more.)
    const { classes } = uniqueClassesAndStatuses(parcelFc);
    asmtClassFilter.setOptions(classes);

    // Runtime debugging — expose the post-stamp parcelFc + parcelHtml so the
    // tooltip / hover path can be inspected from the console without
    // re-running the upload pipeline.
    window.__parcelFc = parcelFc;
    window.__parcelHtml = parcelHtml;
    window.__csvMatchedMunis = csvMatchedMunis;

    // Re-push the parcels source to MapLibre so the hover handler can
    // see _saleGroupRollIds + per-group totals on the rendered features.
    // setMapData() was already called pre-enrichment (line ~1229) and
    // again inside enrichOverlays (after the zoning/dev-plan join lands),
    // but both fired BEFORE computeSaleGroupTotals stamped the group
    // properties — so the source still held the pre-stamp shape and the
    // multi-parcel-sale sibling highlight never fired on hover. Pushing
    // again here syncs the map source with the now-stamped features;
    // `fit: false` keeps the viewport where the user already is.
    //
    // Push what is on the map NOW, not the `parcelFc` captured when the
    // upload began. The enrichment tail runs for tens of seconds, which is
    // plenty of time for the user to set a subject, type a radius or tick a
    // filter — and handing the captured full set back silently undid it,
    // leaving the grid on the shortlist and the map on every sale, with the
    // count line still reading "123 of 1375 sales shown (filtered)" over it
    // (Jason, 2026-09-22, a 20 km radius around roll 141300). `fit: false`
    // is what makes it invisible: the camera never moves, so nothing on
    // screen says the map stopped agreeing with the table.
    //
    // This is the same bug scheduleSoilCompositionStamp documents a few
    // hundred lines down and fixed for its own re-push — Lac du Bonnet,
    // Exclude Nominal Sales, map correct at 6.2 s and back to the full set
    // at 27.2 s. Same shape, same cause, one site missed.
    //
    // Nothing is lost by narrowing: a filtered view reuses the SAME parcel
    // objects, so computeSaleGroupTotals' stamps are already on them and the
    // hover highlight this push exists to fix works either way. Clearing the
    // filter re-pushes from csvFullRows and the rest come back stamped.
    const livePushFc = currentRows.length > 0
      ? { type: 'FeatureCollection', features: currentRows.map((r) => r.parcel) }
      : parcelFc;
    if (searchSuperseded(uploadGeneration)) return;
    setMapData(livePushFc, lastZoningFc || EMPTY_FC, lastDevPlanFc || EMPTY_FC, { fit: false });

    // Re-apply starred feature-state for any parcels in the existing
    // favourites Set. Lets a user re-upload a CSV they've already
    // starred and have the stars surface immediately on both the
    // map (dark-red fill) and the table (pink shading).
    applyStarredFromFavorites(parcelFc);

    // Lock in the enriched row set so post-upload Other-Searches
    // filter changes can re-filter without another fetch. We snapshot
    // currentRows (set by renderTable inside enrichOverlays) rather
    // than recomputing — that way zoning/dev-plan joins aren't lost.
    csvFullRows = currentRows.slice();
    csvFullBaseMsg = baseMsg;
    // The zoning join is in by now (enrichOverlays ran above), so the
    // Zoning picker can offer exactly the codes these results carry.
    syncZoningFilterOptions();
    // csvFullRows is the live filter's base from here on; drop any stash
    // captured against the pre-upload rows.
    resetWaterFilterBase();
    // Render once more so the new group columns / popup data show
    // up immediately. A no-op for the table if already rendered, but
    // updates the Group Size / $/ac / $/sf cells that depend on the
    // group totals just computed.
    renderTable(currentRows);
    // If the user typed filter values BEFORE the upload finished
    // (e.g. set Lo Ac while the network round-trip was still in flight),
    // refilterCsvIfActive's early-return on csvFullRows==null swallowed
    // those edits. Run one final pass now that csvFullRows is locked
    // in so any pre-set filters apply immediately instead of needing
    // the user to bump the input again to retrigger the listener.
    refilterCsvIfActive();
    setExportEnabled(salesExportEnrichmentComplete && currentRows.length > 0);
    // Carry the water-rights filter note through — enrichOverlays folded it
    // into its own copy of baseMsg, which these lines replace.
    //
    // Same for the sidebar filters: refilterCsvIfActive just wrote "N of M
    // shown (filtered)", and these lines replace that too. Without this a
    // default-on filter (Exclude nominal sales) could hide most of an upload
    // under a status line reading "8 of 8 sales plotted".
    const hiddenNote = filteredSalesNote(lastSalesWaterfall);
    if (!soilResult) {
      // Soil was not requested. Say so rather than claiming "all available
      // parcel data loaded", which would be untrue while the CLI, Soil Type
      // and Slope columns sit empty — and would leave the user hunting for a
      // fault instead of reading the one sentence that explains the blanks.
      const filtered = lastWaterFilterDropped > 0 ? ` · ${waterFilterDropNote()}` : '';
      setCount(`${baseMsg}${hiddenNote}${filtered} · soil data not loaded — pick the Agricultural preset to add it`);
    } else if (soilResult.complete) {
      const filtered = lastWaterFilterDropped > 0 ? ` · ${waterFilterDropNote()}` : '';
      setCount(`${baseMsg}${hiddenNote}${filtered} · all available parcel data loaded`);
    } else {
      const failedMunis = soilResult.failures.map((failure) => failure.muni).join(', ');
      setCount(
        `${baseMsg}${hiddenNote} · Soil data failed for ${failedMunis}; export disabled. Retry the import.`,
      );
    }
  } finally {
    if (!searchSuperseded(uploadGeneration)) setBusy(false);
  }
}

/**
 * Walk the post-enrichment parcel FC and compute per-group rollups
 * for multi-parcel sales:
 *   _saleGroupSize          — N parcels in this sale
 *   _saleGroupTotalAcres    — sum of _acres across the group
 *   _saleGroupTotalPriceNum — parsed numeric of consideration
 *   _saleGroupPpa           — total price / total acres
 *   _saleGroupPpsf          — total price / (total acres × 43560)
 *   _saleGroupTotalFrontageFt — sum of roll-stated frontage feet
 *   _saleGroupPpff          — total price / total frontage feet, null
 *                             unless EVERY member states a frontage
 *   _saleGroupRollIds       — array of sibling OBJECTIDs (for the
 *                             hover-highlight feature-state lookup)
 *   _saleGroupAcresIncomplete — true if any group member is missing
 *                               _acres; ppa/ppsf left null and the
 *                               popup says 'insufficient data'
 * Single-parcel sales (groupId unique to one parcel) get the same
 * stamps but with size=1; UI then shows just the per-parcel price.
 */
/**
 * Render the unmatched-records panel below the search count. Hidden
 * when the input list is empty; otherwise mounts a sortable / scrollable
 * table of dropped CSV rows alongside their reason and a Download CSV
 * button. The panel state is held in DOM only — no module-level state,
 * so re-rendering with an empty array fully resets it.
 *
 * Three reason buckets surface here:
 *   - 'Roll # or Municipality blank in CSV row'  (caught pre-API)
 *   - 'Municipality not recognised: "<raw>"'    (normalizeMuniFromCsv → '')
 *   - 'Roll # not found in Roll_Entry for <muni>'  (API returned no match)
 */
/** Open the skipped / unmatched rows panel and scroll it into view. */
function revealUnmatchedPanel() {
  const $panel = document.getElementById('unmatched-panel');
  if (!$panel || $panel.hidden) return;
  if (!$panel.classList.contains('nothing-skipped')) $panel.open = true;
  $panel.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  $panel.querySelector('.unmatched-summary')?.focus({ preventScroll: true });
}

function renderUnmatchedPanel(unmatched, report = null) {
  const $panel = document.getElementById('unmatched-panel');
  const $summary = $panel?.querySelector('.unmatched-summary');
  const $tbody = $panel?.querySelector('.unmatched-table tbody');
  const $download = document.getElementById('unmatched-download');
  if (!$panel || !$summary || !$tbody || !$download) return;
  // A sales upload passes `report` and always gets its line, skipped rows or
  // not: "55 of 55 rows loaded" is the confirmation that nothing was left out.
  $panel.classList.toggle('nothing-skipped', !!report && (!unmatched || unmatched.length === 0));
  if (!unmatched || unmatched.length === 0) {
    $tbody.innerHTML = '';
    $panel.open = false;
    $panel.hidden = !report;
    if (report) $summary.textContent = `${report.totalRows} of ${report.totalRows} rows loaded · 0 skipped`;
    return;
  }
  if (report) {
    // Reasons grouped by kind ("Municipality not recognised: "X"" counts
    // under its part before the colon) so the line stays one line.
    const kinds = new Map();
    for (const u of unmatched) {
      const kind = String(u.reason || 'no reason given').split(':')[0].trim();
      kinds.set(kind, (kinds.get(kind) || 0) + 1);
    }
    const why = [...kinds].map(([k, n]) => `${n} ${k.charAt(0).toLowerCase()}${k.slice(1)}`).join('; ');
    $summary.textContent = `${report.totalRows - unmatched.length} of ${report.totalRows} rows loaded · `
      + `${unmatched.length} skipped (${why}) — click to see them`;
  } else {
    $summary.textContent = `${unmatched.length} unmatched record${unmatched.length === 1 ? '' : 's'} — click to expand`;
  }
  // Build the body as one big string instead of per-row appendChild —
  // the unmatched lists are usually small (<20) but this stays fast at
  // the top of the range too. esc() keeps the source CSV's quirks
  // (ampersands, angle brackets, quotes) from breaking the markup.
  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  const td = (s) => `<td>${esc(s)}</td>`;
  const rows = unmatched.map((u) =>
    // `reason-col` class on the <td> mirrors the <th> class so the
    // CSS rule that hides the Reason column for now still finds
    // every cell to hide. Flip the rule in style.css to bring it
    // back; the data is always present.
    `<tr>${td(u.rollNumber)}${td(u.municipality)}${td(u.saleDate)}${td(u.consideration)}${td(u.legalDescription)}<td class="reason reason-col">${esc(u.reason)}</td></tr>`
  ).join('');
  $tbody.innerHTML = rows;
  $panel.hidden = false;
  // Wire Download CSV — re-bind every render so the latest list is
  // captured. Older bindings get garbage-collected with the closure.
  $download.onclick = () => downloadUnmatchedCsv(unmatched);
}

/**
 * Render the resolved-list pill above the action row. Shows the
 * count + spanning muni count once a list has been imported, plus a
 * × button that drops back to normal Property Search mode.
 *
 * Also flips the .list-mode-active class on the Property Search tab
 * panel so CSS can mute the muni dropdown + roll chip while the
 * imported list takes precedence (the panel-level class is a single
 * point for style adjustments rather than per-element disabled state,
 * which would be harder to undo on Clear).
 */
function renderListPill() {
  const $row = document.getElementById('parcel-list-pill-row');
  const $label = document.getElementById('parcel-list-pill-label');
  const $notice = document.getElementById('parcel-list-notice');
  const $panel = document.getElementById('tab-panel-property');
  if (!$row || !$label) return;
  if (!Array.isArray(listParcelKeys) || listParcelKeys.length === 0) {
    $row.hidden = true;
    $label.textContent = '';
    if ($notice) { $notice.hidden = true; $notice.textContent = ''; }
    $panel?.classList.remove('list-mode-active');
    $resultsTable?.classList.remove('list-import-mode');
    applyColumnVisibility();
    return;
  }
  const munis = new Set(listParcelKeys.map((k) => Number(k.muni_no)));
  const n = listParcelKeys.length;
  const m = munis.size;
  $label.textContent = `${listSource === 'kept' ? 'Kept parcels' : 'Imported list'}: ${n} parcel${n === 1 ? '' : 's'} across ${m} municipalit${m === 1 ? 'y' : 'ies'}`;
  $row.hidden = false;
  // Multi-match flags from the resolver — a section-township-range row
  // that landed on more than one parcel. Shown under the pill so a
  // quarters list that quietly grew stays explained on screen.
  if ($notice) {
    const notes = listImportNotices || [];
    if (notes.length === 0) {
      $notice.hidden = true;
      $notice.textContent = '';
    } else {
      $notice.textContent = notes.map((nt) => nt.message).join(' · ');
      $notice.title = 'A section-township-range row can match several parcels when the quarter has been subdivided (or a parcel spans quarters). Every match is imported.';
      $notice.hidden = false;
    }
  }
  $panel?.classList.add('list-mode-active');
  $resultsTable?.classList.add('list-import-mode');
  applyParcelImportDefaults();
}

/**
 * Reuse renderUnmatchedPanel for the import flow's unresolved rows.
 * Maps the resolver's row shape ({lineNo, roll, muniNo, legal, title,
 * raw, reason}) into the panel's expected shape so the existing
 * markup stays unchanged. Toggles a list-import-mode class on the
 * panel so the Sale Date / Sale Price columns hide for imports —
 * the sales-only column visibility on the unmatched table is per-
 * panel, not per-row, so the class lives on the panel itself.
 */
function renderListUnresolvedDrawer() {
  const $panel = document.getElementById('unmatched-panel');
  if (!$panel) return;
  const rows = listUnresolvedRows || [];
  if (rows.length === 0) {
    $panel.classList.remove('list-import-mode');
    // Defer to the sales path's own panel state — calling
    // renderUnmatchedPanel([]) hides cleanly. Only safe to do when
    // the sales path hasn't populated its own unmatched set.
    if (csvFullRows == null) renderUnmatchedPanel([]);
    return;
  }
  $panel.classList.add('list-import-mode');
  const adapted = rows.map((u) => ({
    rollNumber: u.raw?.roll || (typeof u.roll === 'string' ? u.roll : ''),
    municipality: u.raw?.muni || (u.muniNo != null ? String(u.muniNo) : ''),
    saleDate: '',
    consideration: '',
    legalDescription: u.raw?.legal || (u.legal?.raw || ''),
    reason: u.reason || 'unresolved',
  }));
  renderUnmatchedPanel(adapted);
}

// ====================================================================
// Route planner
// ====================================================================

/** Build the cluster-id vector for fetchDrivingMatrixClustered. The
 *  start point inherits the cluster of its nearest parcel (by
 *  haversine), so the start-leg can land within a real-matrix block
 *  instead of always being a cross-cluster haversine pair. Parcels
 *  cluster by their muni_no. Points without a muni get a unique
 *  per-index cluster so they fall into the cross-cluster bucket. */
function buildClusterIds(startLngLat, parcels) {
  // start = index 0; parcels start at index 1.
  const haversine = (a, b) => {
    const R = 6371, toRad = (d) => d * Math.PI / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 +
              Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  // Pick the parcel closest to the start; the start joins that
  // parcel's muni cluster.
  let nearest = -1;
  let best = Infinity;
  for (let i = 0; i < parcels.length; i++) {
    const d = haversine(startLngLat, parcels[i]);
    if (d < best) { best = d; nearest = i; }
  }
  const startCluster = nearest >= 0 && parcels[nearest].muniNo != null
    ? parcels[nearest].muniNo
    : 'orphan-start';
  const ids = [startCluster];
  for (let i = 0; i < parcels.length; i++) {
    const muni = parcels[i].muniNo;
    ids.push(muni != null ? muni : `orphan-${i}`);
  }
  return ids;
}

/** Walk currentRows (the post-search table rows) and pull each parcel's
 *  centroid + display info for the route planner. Rows without geometry
 *  drop silently — the resolver shouldn't produce keys without geometry,
 *  but the guard keeps the planner robust against future shape drift. */
function collectRouteableParcels() {
  const out = [];
  const seen = new Set();
  for (const row of currentRows || []) {
    const f = row?.parcel;
    if (!f?.geometry) continue;
    const p = f.properties || {};
    const key = parcelLegalKey(p);
    if (routeStarredOnly) {
      // Starred subset: favourited parcels only, once each — a repeat-sold
      // parcel contributes several sale rows but is one physical stop —
      // minus the parcel serving as the start point, so the start never
      // appears twice in the Matrix/Directions coordinate list.
      if (!key || !favoriteKeys.has(key)) continue;
      if (key === routeStartExcludeKey || seen.has(key)) continue;
      seen.add(key);
    }
    const bb = bboxOfFeature(f);
    if (!Number.isFinite(bb[0])) continue;
    const lng = (bb[0] + bb[2]) / 2;
    const lat = (bb[1] + bb[3]) / 2;
    out.push({
      lng,
      lat,
      key,
      roll: p._rollDisplay || (typeof p.Roll_No_Txt === 'string'
        ? (p.Roll_No_Txt.endsWith('.000') ? p.Roll_No_Txt.slice(0, -4) : p.Roll_No_Txt)
        : ''),
      muniNo: muniNoFromProps(p),
      muniName: p.Muni_Name_With_Typ || String(p.Municipality || '').replace(/^\d+\s*-\s*/, ''),
      address: p.Property_Address || '',
      // In MAO but not on the parcel map yet — pinned at an approximate spot.
      approx: !!p._unmapped,
    });
  }
  return out;
}

/** Reveal the route-planner panel. If a token is missing, the trigger
 *  is already disabled — this is defensive. */
function openRoutePanel() {
  if (!hasMapboxToken()) return;
  const $panel = document.getElementById('route-panel');
  if (!$panel) return;
  $panel.hidden = false;
  refreshRouteStartStatus();
  // Re-evaluate the calculate button gating in case currentRows or
  // routeStart changed since the last open.
  refreshCalculateEnabled();
}

function hideRoutePanel() {
  const $panel = document.getElementById('route-panel');
  if ($panel) $panel.hidden = true;
}

/** Clear all route state + UI. Called by the pill clear button and on
 *  any "exit list mode" path so route artefacts don't survive into a
 *  new context. */
function clearRoutePlanner() {
  routeStart = null;
  routeResult = null;
  routeStarredOnly = false;
  routeStartExcludeKey = null;
  routeStartLabel = null;
  routeStartParcel = null;
  setRouteStart(map, null);
  setRouteData(map, [], null);
  setRouteVisible(map, true);  // empty data renders nothing, but visibility stays on
  hideRoutePanel();
  // Reset the panel back to stage 1 so the next open is fresh.
  const $setup  = document.querySelector('#route-panel [data-stage="setup"]');
  const $result = document.querySelector('#route-panel [data-stage="result"]');
  if ($setup)  $setup.hidden  = false;
  if ($result) $result.hidden = true;
  const $err = document.getElementById('route-panel-error');
  if ($err) { $err.hidden = true; $err.textContent = ''; }
  refreshRouteStartStatus();
  refreshCalculateEnabled();
}

function refreshRouteStartStatus() {
  const $status = document.getElementById('route-start-status');
  const $btn = document.getElementById('route-start-btn');
  if (!$status || !$btn) return;
  if (routeStart) {
    // Auto-picked starred start shows its roll, not bare coordinates —
    // "Roll 12345 — most outlying starred" tells the user WHY the route
    // begins there. Built from the roll number, but escaped anyway.
    const label = routeStartLabel
      ? routeStartLabel.replace(/[<>&]/g, '')
      : `${routeStart.lng.toFixed(5)}, ${routeStart.lat.toFixed(5)}`;
    $status.innerHTML = `Start: <strong>${label}</strong>`;
    $btn.textContent = 'Change Start';
  } else {
    $status.innerHTML = 'Start: <em>not set</em>';
    $btn.textContent = 'Set Start (Click Map)';
  }
}

function refreshCalculateEnabled() {
  const $btn = document.getElementById('route-calculate-btn');
  if (!$btn) return;
  const parcels = collectRouteableParcels();
  const canCalc = !!routeStart && parcels.length >= 1 && hasMapboxToken();
  $btn.disabled = !canCalc;
  if (!routeStart) {
    $btn.title = 'Set a start point first.';
  } else if (parcels.length === 0) {
    $btn.title = 'No parcels with geometry on the map — try a fresh Search.';
  } else {
    $btn.title = `Calculate the best route through the ${parcels.length} loaded parcel${parcels.length === 1 ? '' : 's'}.`;
  }
}

async function handleSetStart() {
  // Make sure the panel doesn't intercept the map click — temporarily
  // hide it so the user can pick anywhere on the map. Re-show on
  // resolve/cancel.
  const $panel = document.getElementById('route-panel');
  const wasHidden = $panel?.hidden;
  if ($panel) $panel.hidden = true;
  setCount('Click the map to set the start point (Esc to cancel).');
  const picked = await pickStartFromMap(map);
  if ($panel) $panel.hidden = wasHidden ?? false;
  if (!picked) {
    setCount('Start-point pick cancelled.');
    return;
  }
  routeStart = picked;
  // A manual pick supersedes an auto-picked starred start: drop the label
  // (it named a parcel this start no longer is) and un-exclude that parcel
  // so it rejoins the stop list.
  routeStartLabel = null;
  routeStartExcludeKey = null;
  routeStartParcel = null;
  setRouteStart(map, routeStart);
  refreshRouteStartStatus();
  refreshCalculateEnabled();
  setCount(`Start set at ${routeStart.lng.toFixed(5)}, ${routeStart.lat.toFixed(5)}.`);
}

/**
 * One-click driving route through every starred comp (the ★ column).
 *
 * Start = the most outlying starred parcel, so the route enters the
 * cluster from its far edge and sweeps across once instead of starting
 * mid-cluster and backtracking. That parcel is excluded from the stop
 * list (it IS the start), which also keeps the Matrix/Directions calls
 * free of duplicate coordinates. One-way by construction — an efficient
 * sweep, not a loop back to the far edge — though the panel's
 * round-trip toggle still works for a recalculate.
 *
 * Everything downstream is the existing route planner: Matrix costs
 * (tiled to 50 stops, clustered past that), TSP solver, Directions polyline,
 * on-screen itinerary and print.
 */
async function startStarredRoute() {
  if (!hasMapboxToken()) return;
  routeStarredOnly = true;
  routeStartExcludeKey = null;   // collect ALL starred first to pick the start
  const stops = collectRouteableParcels();
  if (stops.length < 2) {
    routeStarredOnly = false;
    setCount('Star at least two parcels (★ column) to route them.');
    return;
  }
  const start = stops[mostOutlyingIndex(stops)];
  routeStart = { lng: start.lng, lat: start.lat };
  routeStartExcludeKey = start.key;
  routeStartParcel = start;
  routeStartLabel = `Roll ${start.roll} — most outlying starred`;
  setRouteStart(map, routeStart);
  routeRoundTrip = false;
  const $rt = document.getElementById('route-roundtrip');
  if ($rt) $rt.checked = false;
  openRoutePanel();
  await handleCalculateRoute();
}

/** Enable the Route Starred button only when it can actually route:
 *  a Mapbox token plus at least two unique starred parcels with
 *  geometry in the current rows. Called from the star toggles and
 *  after every render that re-applies starred state. */
function refreshRouteStarredBtn() {
  // Every change to starred state calls this, so the Number starred button
  // rides along rather than being wired to each call site separately.
  refreshNumberStarredBtn();
  const $btn = document.getElementById('route-starred');
  if (!$btn) return;
  if (!hasMapboxToken()) {
    $btn.disabled = true;
    $btn.title = 'Route planning needs a Mapbox token — see route planner setup.';
    return;
  }
  const seen = new Set();
  for (const row of currentRows || []) {
    if (!row?.parcel?.geometry) continue;
    const k = parcelLegalKey(row.parcel.properties || {});
    if (k && favoriteKeys.has(k)) seen.add(k);
  }
  $btn.disabled = seen.size < 2;
  $btn.title = seen.size < 2
    ? 'Star at least two parcels (★ column in sales mode) to route them.'
    : `Driving route through the ${seen.size} starred parcels, starting at the most outlying one.`;
}

async function handleCalculateRoute() {
  if (!routeStart) return;
  const parcels = collectRouteableParcels();
  if (parcels.length === 0) return;

  const $err = document.getElementById('route-panel-error');
  if ($err) { $err.hidden = true; $err.textContent = ''; }

  const $calcBtn = document.getElementById('route-calculate-btn');
  const $recBtn  = document.getElementById('route-recalc-btn');
  const prevLabel = $calcBtn?.textContent;
  if ($calcBtn) { $calcBtn.disabled = true; $calcBtn.textContent = 'Calculating…'; }
  if ($recBtn)  $recBtn.disabled = true;
  setBusy(true);
  setCount(`Routing ${parcels.length} stop${parcels.length === 1 ? '' : 's'}…`);

  try {
    // Stop 0 is the start; subsequent indexes are the parcels in
    // input order. The TSP solver returns the index permutation.
    const points = [routeStart, ...parcels];

    // Build the cost matrix. Mapbox Matrix v1 driving caps at 25
    // coordinates per call. Three paths:
    //   ≤ MATRIX_TILED_MAX_COORDS points (50 stops + start): the full
    //     N×N matrix, tiled over sources/destinations subsets so every
    //     pair is a real road time (16 requests / 2,601 elements at 51).
    //   more than that: cluster-aware path — real driving costs within
    //     each muni, haversine between munis — so one huge list can't
    //     eat the free-tier element budget.
    //   any Matrix failure (after retries): haversine for the whole
    //     ordering; Directions still supplies the real km / time.
    let duration = null;
    let distance = null;
    let matrixMode = 'real';   // 'real' | 'clustered' | 'haversine'
    let clusterStats = null;
    let matrixStats = null;
    const useHaversine = (why) => {
      console.warn('Matrix failed, falling back to haversine:', why);
      const hav = haversineMatrix(points);
      distance = hav.map((row) => row.map((v) => v * 1000));
      duration = distance;
      matrixMode = 'haversine';
    };
    if (points.length <= MATRIX_TILED_MAX_COORDS) {
      try {
        const matrix = await fetchDrivingMatrixTiled(points);
        duration = matrix.duration;
        distance = matrix.distance;
        matrixStats = matrix.stats;
        console.info(`Route matrix: ${points.length} points, ` + (matrix.stats.cached
          ? 'reused cached matrix (0 elements)'
          : `${matrix.stats.requests} Matrix request(s), ${matrix.stats.elements} elements` +
            (matrix.stats.retries ? `, ${matrix.stats.retries} retried` : '')));
      } catch (err) {
        if (/auth failed/.test(err?.cause?.message || err?.message || '')) throw err;
        useHaversine(err);
      }
    } else {
      // Cluster by muni — parcels carry their muniNo; the start
      // joins the cluster of its nearest parcel by haversine.
      const clusterIds = buildClusterIds(routeStart, parcels);
      try {
        const matrix = await fetchDrivingMatrixClustered({
          points,
          clusterIds,
        });
        duration = matrix.duration;
        distance = matrix.distance;
        matrixMode = 'clustered';
        clusterStats = {
          clusters: new Set(clusterIds).size,
          realCalls: matrix.realCalls,
          crossClusterPairs: matrix.crossClusterCount,
          anyCallFailed: matrix.anyCallFailed,
        };
      } catch (clusterErr) {
        useHaversine(clusterErr);
      }
    }
    const usedHaversine = matrixMode === 'haversine';
    const usedClusterMatrix = matrixMode === 'clustered';

    // Solver runs on whichever matrix we have. With Mapbox driving it
    // optimises drive time; with haversine it optimises great-circle
    // distance — close enough to road-optimal in Manitoba's mostly-
    // grid rural network.
    const solved = solveRoute(duration, { start: 0, roundTrip: routeRoundTrip });

    // Real driving polyline + authoritative totals. Pass the solved
    // ordered points so the polyline traces the route the planner
    // chose. The Directions response also carries per-leg distance +
    // duration, which we use for the result panel so the cumulative
    // sum matches the reported total (the matrix-derived per-leg
    // values can disagree with the Directions total because of
    // cross-cluster haversine substitution).
    const orderedPoints = solved.order.map((idx) => points[idx]);
    const directions = await fetchDrivingRoute(orderedPoints);

    // Per-leg metrics straight from Directions — authoritative road
    // distance and time per waypoint pair. Fall back to matrix values
    // only if Directions came back with fewer legs than expected
    // (defensive; shouldn't happen).
    const legMeters = [];
    const legSeconds = [];
    for (let k = 0; k < solved.order.length - 1; k++) {
      const leg = directions.legs?.[k];
      if (leg) {
        legMeters.push(leg.distanceMeters);
        legSeconds.push(leg.durationSeconds);
      } else {
        const i = solved.order[k];
        const j = solved.order[k + 1];
        legMeters.push(distance[i][j]);
        legSeconds.push(usedHaversine ? null : duration[i][j]);
      }
    }

    routeResult = {
      orderedIndices: solved.order,
      orderedPoints,
      parcels,
      legMeters,
      legSeconds,
      geometry: directions.geometry,
      polyline: directions.polyline,
      // Totals come from the per-leg sums by construction — same
      // source as the panel's cumulative column, so the two always
      // agree even when one leg was a cluster boundary.
      totalMeters: legMeters.reduce((a, b) => a + (b || 0), 0),
      totalSeconds: legSeconds.reduce((a, b) => a + (b || 0), 0),
      roundTrip: routeRoundTrip,
      usedHaversine,
      usedClusterMatrix,
      clusterStats,
      matrixStats,
    };

    // Paint stops on the map, in visit order (excluding the start).
    const mapStops = [];
    solved.order.forEach((idx, k) => {
      if (idx === 0) return;                            // skip the start
      if (k === solved.order.length - 1 && idx === 0) return;  // skip the closing-back-to-start dup
      const p = parcels[idx - 1];
      mapStops.push({ lng: p.lng, lat: p.lat, label: String(mapStops.length + 1) });
    });
    setRouteData(map, mapStops, directions.geometry);

    renderRouteResult();
    setCount(formatRouteSummary(routeResult));
  } catch (err) {
    console.error('Route calculation failed:', err);
    if ($err) {
      $err.textContent = `Route calculation failed: ${err.message || err}`;
      $err.hidden = false;
    }
    setCount(`Route calculation failed: ${err.message || err}`);
  } finally {
    if ($calcBtn) { $calcBtn.disabled = false; $calcBtn.textContent = prevLabel || 'Calculate Route'; }
    if ($recBtn)  $recBtn.disabled = false;
    setBusy(false);
    refreshCalculateEnabled();
  }
}

/** Render the result section of the route panel. */
function renderRouteResult() {
  if (!routeResult) return;
  const $setup  = document.querySelector('#route-panel [data-stage="setup"]');
  const $result = document.querySelector('#route-panel [data-stage="result"]');
  const $summary = document.getElementById('route-panel-summary');
  const $stops = document.getElementById('route-panel-stops');
  if ($setup)  $setup.hidden  = true;
  if ($result) $result.hidden = false;
  if ($summary) $summary.textContent = formatRouteSummary(routeResult);
  if ($stops) {
    const r = routeResult;
    let cumM = 0;
    let html = '';
    // Stop 0 is the start. Indices 1..N are the visit-order stops;
    // when round-trip, the final index revisits the start.
    for (let k = 1; k < r.orderedIndices.length; k++) {
      const idx = r.orderedIndices[k];
      const isReturnToStart = (idx === 0);
      const leg = r.legMeters[k - 1] || 0;
      cumM += leg;
      const legText = formatKm(leg / 1000);
      const cumText = formatKm(cumM / 1000) + ' cum';
      if (isReturnToStart) {
        html += `<li>
          <span class="rank">↩</span>
          <span class="body"><span class="roll">Return to start</span></span>
          <span class="leg">${escHtmlSafe(legText)}<span class="cum">${escHtmlSafe(cumText)}</span></span>
        </li>`;
      } else {
        const parcel = r.parcels[idx - 1];
        const rank = k; // 1-based stop number, return-to-start handled above
        html += `<li>
          <span class="rank">${rank}</span>
          <span class="body">
            <span class="roll">Roll ${escHtmlSafe(parcel.roll || '—')}</span>
            ${parcel.address ? `<br><span class="addr">${escHtmlSafe(parcel.address)}</span>` : ''}
          </span>
          <span class="leg">${escHtmlSafe(legText)}<span class="cum">${escHtmlSafe(cumText)}</span></span>
        </li>`;
      }
    }
    $stops.innerHTML = html;
  }
}

function formatRouteSummary(r) {
  const km = (r.totalMeters / 1000);
  const mins = r.totalSeconds / 60;
  const stops = r.parcels.length;
  // Append a small honest tail describing how the matrix was built.
  // - `usedHaversine` is the catastrophic fallback (whole matrix from
  //   straight-line); always surfaced.
  // - `usedClusterMatrix` means real road costs WITHIN each muni
  //   cluster and straight-line BETWEEN clusters — the standard
  //   high-quality path for multi-muni lists. We don't tail-tag this
  //   because the within-cluster real data dominates the ordering
  //   and the cross-cluster haversine is close to road on rural MB
  //   highways.
  let tail = '';
  if (r.usedHaversine) tail = ' · order via straight-line (matrix fallback)';
  return `${stops} stop${stops === 1 ? '' : 's'} · ${formatKm(km)} · ${formatDuration(mins)} · ${r.roundTrip ? 'round trip' : 'one-way'}${tail}`;
}

function formatKm(km) {
  if (!Number.isFinite(km)) return '—';
  return km >= 100 ? `${km.toFixed(0)} km` : `${km.toFixed(1)} km`;
}

function formatDuration(minutes) {
  if (!Number.isFinite(minutes)) return '—';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes - h * 60);
  return `${h} h ${m.toString().padStart(2, '0')} min`;
}

function escHtmlSafe(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Printable checklist (modelled on the local route-optimizer's sheet):
 * page 1 is the whole route on one map, zoomed so the outermost stops sit
 * just inside the printable area, portrait or landscape to suit; then one
 * page per 25 stops with a check box, stop #, address, notes and a blank
 * Time column for the photo time. Numbers match the on-screen route.
 *
 * Opens in its own tab (so it prints as a clean document, not this page
 * with everything hidden). The tab is opened synchronously from the click
 * so popup blockers allow it, then filled in.
 */
function handlePrintChecklist() {
  if (!routeResult || !routeStart) return;
  const w = window.open('', '_blank');
  if (!w) {
    setCount('Pop-up blocked — allow pop-ups for this site to open the printable checklist.');
    return;
  }
  const r = routeResult;
  const markers = [{ lng: routeStart.lng, lat: routeStart.lat, text: 'S', kind: 'start' }];
  const rows = [];
  if (routeStartParcel) {
    rows.push({
      num: 'S',
      start: true,
      address: routeStartParcel.address || `Roll ${routeStartParcel.roll || '—'}`,
      notes: checklistNotes(routeStartParcel, 'start'),
      approx: routeStartParcel.approx,
    });
  }
  for (let k = 1; k < r.orderedIndices.length; k++) {
    const idx = r.orderedIndices[k];
    if (idx === 0) continue;                  // return to start
    const parcel = r.parcels[idx - 1];
    markers.push({ lng: parcel.lng, lat: parcel.lat, text: String(k), kind: 'stop' });
    rows.push({
      num: String(k),
      address: parcel.address || `Roll ${parcel.roll || '—'}`,
      notes: checklistNotes(parcel),
      approx: parcel.approx,
    });
  }
  const view = planMapView(markers);
  let mapImageUrl = '';
  try {
    mapImageUrl = staticBasemapUrl({ center: view.center, zoom: view.zoom, width: view.width, height: view.height });
  } catch (err) {
    console.warn('Checklist map image unavailable:', err);
  }
  const title = `Route ${new Date().toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}`;
  const html = buildChecklistHtml({
    title,
    summary: formatRouteSummary(r),
    view,
    mapImageUrl,
    markers,
    line: r.geometry?.coordinates || [],
    rows,
  });
  w.document.open();
  w.document.write(html);
  w.document.close();
  // The app's CSP blocks inline handlers, so wire the tab's controls from
  // here: Print, and an edited map-page title copied to the list pages.
  const doc = w.document;
  doc.getElementById('print-btn')?.addEventListener('click', () => w.print());
  const titles = [...doc.querySelectorAll('.title')];
  titles[0]?.addEventListener('input', () => {
    const t = titles[0].textContent.trim();
    for (const el of titles.slice(1)) el.textContent = t;
    doc.title = t;
  });
}

/** Notes column for a checklist row: roll + municipality. */
function checklistNotes(parcel, role) {
  const bits = [];
  if (parcel.address && parcel.roll) bits.push(`Roll ${parcel.roll}`);
  if (parcel.muniName) bits.push(parcel.muniName);
  if (role === 'start') bits.push('start');
  return bits.join(' · ');
}

async function handlePrintItinerary() {
  if (!routeResult || !routeStart) return;
  const $it = document.getElementById('route-itinerary');
  if (!$it) return;

  // Group the ordered stops by cluster (muni). Each cluster gets its
  // own static map so neither the URL-length nor the overlay-count
  // cap on Mapbox Static Images bites. The visit-order rank stays
  // continuous across clusters so the printed list and the maps use
  // the same numbering.
  const clusters = buildPrintClusters(routeStart, routeResult);

  $it.innerHTML = buildPrintItineraryHtml(routeStart, routeResult, clusters);

  // Wait for the cluster maps to load (or 6 s timeout) before
  // calling print() so the browser embeds the images cleanly.
  const imgs = [...$it.querySelectorAll('img.route-itinerary-map')];
  if (imgs.length > 0) {
    await new Promise((r) => {
      let pending = imgs.length;
      const done = () => { if (--pending <= 0) r(); };
      for (const img of imgs) {
        if (img.complete) { done(); continue; }
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      }
      setTimeout(r, 6000);
    });
  }
  window.print();
}

/**
 * Group the route's ordered stops by cluster for the print itinerary.
 * Clustering is by parcel.muniNo — Manitoba RMs comfortably fit
 * inside a ~50 km radius for printable scale, which is the resolution
 * the appraiser wants on the page. The route's start point is rendered
 * on the cluster containing its nearest stop (matches the matrix
 * clustering done at calculate time).
 *
 * Returns an array of clusters in visit order, each:
 *   {
 *     muniNo,
 *     stops: [{ parcel, rank }],       // rank = 1-based visit order
 *     bbox: [west, south, east, north],
 *     includesStart: boolean,
 *   }
 *
 * @param {{lng,lat}} startLngLat
 * @param {RouteResult} r
 */
function buildPrintClusters(startLngLat, r) {
  const clusters = new Map();
  const order = [];
  let nearestStartRank = -1;
  let nearestStartDist = Infinity;

  // Step through orderedIndices and bucket by muni in visit order.
  // Each stop's rank reflects its position in the full visit
  // sequence (excluding the closing return-to-start when round-trip).
  for (let k = 1; k < r.orderedIndices.length; k++) {
    const idx = r.orderedIndices[k];
    if (idx === 0) continue; // return-to-start handled below
    const parcel = r.parcels[idx - 1];
    const muniKey = parcel.muniNo != null ? String(parcel.muniNo) : 'unknown';
    if (!clusters.has(muniKey)) {
      clusters.set(muniKey, { muniNo: parcel.muniNo, stops: [], includesStart: false });
      order.push(muniKey);
    }
    clusters.get(muniKey).stops.push({ parcel, rank: k });
    // Track which cluster the start should appear on (the one with
    // the parcel geographically closest to the start).
    const dx = parcel.lng - startLngLat.lng;
    const dy = parcel.lat - startLngLat.lat;
    const d2 = dx * dx + dy * dy;
    if (d2 < nearestStartDist) {
      nearestStartDist = d2;
      nearestStartRank = order.length - 1;
    }
  }
  if (nearestStartRank >= 0) {
    clusters.get(order[nearestStartRank]).includesStart = true;
  }

  // Compute bbox for each cluster so the Static Images "auto" zoom
  // levels the pins nicely without too much surrounding empty map.
  return order.map((k) => {
    const c = clusters.get(k);
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    for (const { parcel } of c.stops) {
      if (parcel.lng < west)  west  = parcel.lng;
      if (parcel.lng > east)  east  = parcel.lng;
      if (parcel.lat < south) south = parcel.lat;
      if (parcel.lat > north) north = parcel.lat;
    }
    if (c.includesStart) {
      if (startLngLat.lng < west)  west  = startLngLat.lng;
      if (startLngLat.lng > east)  east  = startLngLat.lng;
      if (startLngLat.lat < south) south = startLngLat.lat;
      if (startLngLat.lat > north) north = startLngLat.lat;
    }
    return { ...c, bbox: [west, south, east, north] };
  });
}

function buildPrintItineraryHtml(start, r, clusters) {
  const stamp = new Date().toLocaleString();
  const startTxt = `${start.lng.toFixed(5)}, ${start.lat.toFixed(5)}`;

  // Build the stop list (same layout as before, single chronological
  // list — the cluster maps are an additional visual aid, not a
  // restructuring of the itinerary). cumM tracks cumulative distance
  // across the WHOLE route so each row carries an accurate total.
  let cumM = 0;
  let stopsHtml = '';
  for (let k = 1; k < r.orderedIndices.length; k++) {
    const idx = r.orderedIndices[k];
    const leg = r.legMeters[k - 1] || 0;
    cumM += leg;
    if (idx === 0) {
      stopsHtml += `<li>
        <span class="rank">↩</span>
        <span class="body"><span class="roll">Return to start</span></span>
        <span class="leg">${escHtmlSafe(formatKm(leg / 1000))}<span class="cum">${escHtmlSafe(formatKm(cumM / 1000))} cum</span></span>
      </li>`;
    } else {
      const parcel = r.parcels[idx - 1];
      stopsHtml += `<li>
        <span class="rank">${k}</span>
        <span class="body">
          <span class="roll">Roll ${escHtmlSafe(parcel.roll || '—')}</span>${parcel.muniNo != null ? ` · muni ${parcel.muniNo}` : ''}
          ${parcel.address ? `<br><span class="addr">${escHtmlSafe(parcel.address)}</span>` : ''}
        </span>
        <span class="leg">${escHtmlSafe(formatKm(leg / 1000))}<span class="cum">${escHtmlSafe(formatKm(cumM / 1000))} cum</span></span>
      </li>`;
    }
  }

  // One map per cluster. Each map only carries its own pins, so the
  // URL stays well within Mapbox's 8 KB cap and the 100-overlay cap.
  // Stops are numbered using their global visit-order rank so the
  // printed list and the maps line up.
  const clusterMapsHtml = clusters.map((c, idx) => {
    const pins = c.stops.map(({ parcel, rank }) => ({
      lng: parcel.lng,
      lat: parcel.lat,
      label: String(Math.min(99, rank)),
    }));
    const imgUrl = staticClusterImageUrl({
      start: c.includesStart ? start : null,
      pins,
      width: 1100,
      height: 700,
    });
    const head = `Cluster ${idx + 1}${c.muniNo != null ? ` — muni ${c.muniNo}` : ''} · ${c.stops.length} stop${c.stops.length === 1 ? '' : 's'}${c.includesStart ? ' · includes start' : ''}`;
    return `
      <section class="route-itinerary-cluster">
        <h2 class="route-itinerary-cluster-title">${escHtmlSafe(head)}</h2>
        <img class="route-itinerary-map" src="${escHtmlSafe(imgUrl)}" alt="${escHtmlSafe(head)}" />
      </section>`;
  }).join('');

  return `
    <div class="route-itinerary-header">
      <h1 class="route-itinerary-title">Parcel route itinerary</h1>
      <div class="route-itinerary-meta">Generated ${escHtmlSafe(stamp)} · Start ${escHtmlSafe(startTxt)}</div>
    </div>
    <p class="route-itinerary-totals">${escHtmlSafe(formatRouteSummary(r))}</p>
    ${clusterMapsHtml}
    <ol class="route-itinerary-stops">${stopsHtml}</ol>
  `;
}

/** Build a small static-image URL for a single cluster — only pins,
 *  no polyline. Lets Mapbox auto-fit to the pin set so each cluster
 *  prints at a sensible zoom. */
function staticClusterImageUrl({ start, pins, width = 1100, height = 700 }) {
  const overlays = [];
  if (start && Number.isFinite(start.lng) && Number.isFinite(start.lat)) {
    overlays.push(`pin-l-s+16a34a(${start.lng.toFixed(6)},${start.lat.toFixed(6)})`);
  }
  for (const p of pins) {
    overlays.push(`pin-l-${escapeStaticLabel(p.label)}+2563eb(${p.lng.toFixed(6)},${p.lat.toFixed(6)})`);
  }
  const overlay = overlays.join(',');
  const token = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_MAPBOX_TOKEN) || '';
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${overlay}/auto/${width}x${height}@2x?access_token=${token}`;
}

/** Mapbox pin labels can be 1–99 digits, a-z, or maki icon names.
 *  Numbers are clamped at 99 (the docs limit); everything else is
 *  URL-escaped. */
function escapeStaticLabel(label) {
  const n = Number(label);
  if (Number.isFinite(n)) return String(Math.min(99, Math.max(1, Math.round(n))));
  return encodeURIComponent(String(label));
}

/**
 * Generate a CSV blob from the unmatched-records list and trigger a
 * download. Columns mirror the panel table: Roll #, Municipality,
 * Sale Date, Consideration, Street Address, Legal Description,
 * Primary Property, Reason. Filename includes the local-date timestamp
 * so multiple downloads from one session don't clobber each other.
 */
function downloadUnmatchedCsv(unmatched) {
  if (!Array.isArray(unmatched) || unmatched.length === 0) return;
  const header = [
    'Roll #', 'Municipality', 'Sale Date', 'Consideration',
    'Street Address', 'Legal Description', 'Primary Property', 'Reason',
  ];
  const cell = (v) => {
    const s = csvGuardFormula(v == null ? '' : String(v));
    // Quote when the value contains a comma, quote, or newline; double
    // any embedded quotes per RFC 4180.
    return /[,"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [header.map(cell).join(',')];
  for (const u of unmatched) {
    lines.push([
      u.rollNumber, u.municipality, u.saleDate, u.consideration,
      u.streetAddress, u.legalDescription, u.primaryProperty, u.reason,
    ].map(cell).join(','));
  }
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = csvExportFilename('unmatched-sales');
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Free the blob URL on the next tick — Chrome holds the reference
  // until the download dialog closes, but other browsers free it
  // immediately so a delayed revoke is the safer cross-browser path.
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function computeSaleGroupTotals(parcelFc) {
  const features = parcelFc?.features || [];
  // All the rollup math (acres/assessed sums, $/acre, $/sf, $/lot,
  // sale-to-assessed ratio, vacancy roll-up) lives in the pure,
  // tested lib/saleGroups.js; main.js just stamps the result onto
  // each member feature's properties. The three app-state-dependent
  // helpers are injected so the lib stays pure.
  const stamps = computeSaleGroups(features, {
    parsePrice: parseTotalValue,
    displayRoll,
    isVacant: parcelIsVacantDynamic,
    // Same centre point the export's Lat/Lon and the popup's GPS
    // Coordinates link use, so a sale's reported spread is measured
    // between the exact points the user can read off each parcel.
    centroid: parcelCentrePoint,
    // haversineKm takes {lat, lng} — parcelCentrePoint's shape.
    distanceKm: haversineKm,
  });
  let stampedCount = 0;
  for (const f of features) {
    const gid = f.properties?._saleGroupId;
    if (gid == null) continue;
    const stamp = stamps.get(gid);
    if (!stamp) continue;
    Object.assign(f.properties, stamp);
    stampedCount++;
  }
  console.info(`Sales upload: stamped group totals on ${stampedCount} parcels `
             + `across ${stamps.size} sale groups.`);
}

/**
 * Every zone code present in a row set, sorted, for the Zoning
 * filter's option list.
 *
 * Reads both of a parcel's zoning matches rather than just the
 * dominant one, so a code is listed whenever it appears in either the
 * Zoning or Zoning 2 column — the filter matches on either too, and a
 * tickable value that can never match anything visible would be worse
 * than a slightly longer list.
 *
 * Built from the FULL row set, never the filtered one: a list that
 * shrank as you ticked boxes would strand you with no way back.
 */
function zoningCodesInRows(rows) {
  const codes = new Set();
  for (const row of rows || []) {
    for (const z of row.zoning || []) {
      const code = formatZoneCode(z.feature?.properties);
      if (code) codes.add(String(code).trim());
    }
  }
  return [...codes].filter(Boolean).sort();
}

/** Refresh the Zoning filter's options from the current upload. Safe
 *  to call repeatedly — setOptions keeps any ticked code that still
 *  exists, so a re-render mid-session doesn't reset the filter. */
function syncZoningFilterOptions() {
  zoningFilter.setOptions(zoningCodesInRows(csvFullRows));
  // The type list is derived from the same rows, so it can never offer a
  // type the current upload doesn't hold.
  zoneCatFilter.setOptions(zoneCategoriesInRows(csvFullRows));
  // Primary Property rides in on the sales data rather than on an overlay
  // join, so unlike the two zoning pickers this is populated for every
  // upload the moment it lands — no "Load zoning + dev-plan" needed.
  primaryPropFilter.setGroups(primaryPropertyTree(csvFullRows, {
    saleTypeOf: (r) => r.parcel?.properties?._saleTypeGroup,
    primaryOf:  (r) => r.parcel?.properties?._primaryProperty,
  }));
}

/**
 * Re-apply the Other Searches filters (Zone Category, Status, DU)
 * to the currently-loaded CSV row set. Called whenever the filter
 * inputs change while csvFullRows is set. No-op outside CSV mode —
 * runSearch results are already SQL-filtered, so changing a filter
 * after a regular search shouldn't reshape the table.
 */
function refilterCsvIfActive() {
  if (csvFullRows == null) return;
  const filtered = filterCsvRowsByOtherSearches(csvFullRows);
  const total = csvFullRows.length;
  // Name the far-flung exclusion explicitly. A bare "(filtered)" would
  // leave the user guessing which control removed the rows, and this is
  // the one filter that fires without them touching it on this upload
  // (the toggle persists between sessions).
  const ff = farFlungExcludeOn()
    ? countFarFlung(csvFullRows, farFlungThresholdKm())
    : { sales: 0, parcels: 0 };
  const ffNote = ff.sales > 0
    ? ` · ${ff.sales} far-flung sale${ff.sales === 1 ? '' : 's'} excluded`
    : '';
  // A ticked water-influence box with no resolved shard passes every row
  // through (unknown ≠ excluded), which without a note reads as "every
  // sale qualifies" — same honesty rule renderWaterFilteredView applies.
  const waterNote = waterInfluenceFilterInert(csvFullRows)
    ? " · water-influence data hasn't loaded for these municipalities, so that filter was not applied"
    : '';
  // Same rule for Changes = Filter before the zoning join has run.
  const changesNote = changesFilterInert(csvFullRows.map((r) => r?.parcel?.properties), getChangesMode())
    ? ' · zoning not loaded for these sales yet, so the Changes filter was not applied — use "Load zoning + dev-plan"'
    : getChangesMode() === 'filter' ? ' · Zoning/Dev Plan Changes: Filter (amended parcels only)' : '';
  // Name the Additional filters that are set, for the same reason: the
  // disclosure is collapsed and the eye is up here when the results look
  // thin. The badge in the summary repeats the list (repainted here so
  // the two can never disagree). Far-Flung is left to ffNote once it is
  // actually removing sales — that line already says how many.
  const setChips = renderSalesFiltersBadge()
    .filter((c) => !(c.key === 'farFlung' && ff.sales > 0));
  const afNote = setChips.length
    ? ` · ⚠ Filters set: ${salesFilterChipText(setChips)}`
    : '';
  // `total` is grid rows (one per parcel per sale). With nothing left, the
  // empty state below counts SALES ("0 of 50 sales match"), so lead with the
  // same figure; otherwise call rows rows when the two numbers differ.
  const loadedSales = lastSalesWaterfall?.loaded || 0;
  const distinctSales = new Set(csvFullRows.map((r, i) => r?.parcel?.properties?._saleGroupId ?? `row:${i}`)).size;
  const lead = filtered.length === 0 && loadedSales
    ? `0 of ${loadedSales} sales plotted (filtered)`
    : `${filtered.length} of ${total} ${distinctSales !== total ? 'sale rows' : 'sales'} plotted (filtered)`;
  const msg = (filtered.length === total
    ? `${csvFullBaseMsg}${ffNote}`
    : `${lead}${ffNote}`) + afNote + waterNote + changesNote;
  setCount(msg);
  renderTable(filtered);
  // The status line's row-derived notes (unticked, rows vs sales) were
  // computed by setCount from the rows of the PREVIOUS render; repaint now
  // that the grid holds the filtered set.
  renderResultsStatus();
  // Re-narrow the map's parcel highlight to the filtered subset.
  // Overlay sources (zoning / dev-plan) keep their full data so the
  // category fills still cover the whole muni context.
  const fc = {
    type: 'FeatureCollection',
    features: filtered.map((r) => r.parcel),
  };
  // When the filter narrows to zero rows, don't re-fit the map. The
  // empty-FC branch in showResults flies to MB_CENTER (province-wide
  // default), which looks like a bug — e.g. setting Max Distance to
  // 1 km with no comps within that radius zooms out from Headingley
  // to all of Manitoba. Keeping the previous viewport leaves the
  // subject and surrounding context on screen so the user can see
  // "0 of N sales shown" with geographic anchor intact.
  setMapData(fc, lastZoningFc, lastDevPlanFc, { fit: filtered.length > 0 });
  // setData() doesn't carry feature-state from before the re-tile,
  // so re-apply starred state from favoriteKeys after the source
  // refresh. mapReady gate is inside setStarredOnMap.
  applyStarredFromFavorites(fc);
}

// ---------------------------------------------------------------------------
// Area-shape narrowing for plain Property Search results. Sales-CSV
// mode runs shapes inside its full filter pass above; this is the
// basic-mode counterpart, shapes only. The full rendered set is
// snapshotted on first use so erasing shapes (or drawing a wider one)
// restores rows without a re-search; a fresh Search invalidates the
// snapshot alongside clearing the shapes themselves.
// ---------------------------------------------------------------------------

let basicFullRows = null;
let basicFullMsg = '';

function invalidateBasicShapeSnapshot() {
  basicFullRows = null;
  basicFullMsg = '';
}

function refilterBasicByShapes() {
  if (csvFullRows != null) return;   // sales-CSV path owns its filtering
  const shapes = getMapShapes();
  if (basicFullRows == null) {
    if (shapes.length === 0 || currentRows.length === 0) return;
    basicFullRows = currentRows;
    basicFullMsg = $count.textContent || '';
  }
  const total = basicFullRows.length;
  const filtered = shapes.length === 0
    ? basicFullRows
    : basicFullRows.filter((row) => passesShapeFilter(computeCentroid(row.parcel), shapes));
  renderTable(filtered);
  const fc = { type: 'FeatureCollection', features: filtered.map((r) => r.parcel) };
  // Same no-refit-on-zero reasoning as the sales refilter above.
  setMapData(fc, lastZoningFc, lastDevPlanFc, { fit: filtered.length > 0 });
  applyStarredFromFavorites(fc);
  if (shapes.length === 0) {
    setCount(basicFullMsg);
    invalidateBasicShapeSnapshot();
  } else {
    setCount(`${filtered.length} of ${total} parcels shown (area filter)`);
  }
}

function filterCsvRowsByOtherSearches(rows) {
  // Vacant Land Only brings its own column set (lib/columns.js). Synced
  // here as well as on the picker's change event, because a job file or a
  // saved search sets the picker without firing one.
  setSalesView($vacantImproved?.value);
  // Drawn area shapes (radius/rectangle/polygon, include/exclude) —
  // read once per pass; the per-row test is a centroid point-in-shape.
  const drawnShapes = getMapShapes();
  const zoneCat = $zoneCategory?.value || '';
  const status  = $changedStatus?.value || '';
  const duMode  = $duMode?.value || '';
  const duMin   = parseInt($duMin?.value || '', 10);

  // Waterfront / near-water boxes — OR'd with each other, AND'd with
  // everything else, exactly rowPassesWaterFilter's semantics so the
  // sales pass and the property-search view filter can never disagree
  // about what qualifies. Gated per-row on _waterLoaded: a row whose
  // muni shard never resolved is UNKNOWN, not excluded (see
  // rowPassesWaterFilter for the Niverville incident that rule encodes).
  const wantFront = !!$waterfrontOnly?.checked;
  const wantNear  = !!$nearWaterOnly?.checked;

  // Size range — the boxes are read in whichever unit the Ac/SF pill
  // has lit, and converted to acres here because parcelAcres() returns
  // acres. Empty Lo → 0; empty Hi → ∞. The filter only fires when at
  // least one bound is a finite number; both empty is a no-op so users
  // who haven't touched the inputs aren't surprised by parcels
  // disappearing.
  const sizeLoRaw = parseFloat($sizeLow?.value);
  const sizeHiRaw = parseFloat($sizeHigh?.value);
  const sizeUom = getSizeUom();
  // FF is a frontage, not an area, so it is compared in feet against the
  // roll's own figure rather than converted to acres. Ac and SF both
  // resolve to acres because parcelAcres() returns acres.
  const toAcres = sizeUom === 'sf' ? (v) => v / 43560 : (v) => v;
  // Ac and SF are just units for the numbers typed below, so with both
  // boxes empty they filter nothing. FF is not only a unit — it also
  // names a cohort, since roughly 63% of parcels state an area and have
  // no frontage at all. Selecting it is therefore a filter in its own
  // right: it drops the area rows immediately rather than waiting for a
  // bound, because an area row has nothing to show in a frontage view.
  const sizeActive = sizeUom === 'ff'
    || Number.isFinite(sizeLoRaw) || Number.isFinite(sizeHiRaw);
  const sizeLo = Number.isFinite(sizeLoRaw) ? sizeLoRaw : 0;
  const sizeHi = Number.isFinite(sizeHiRaw) ? sizeHiRaw : Infinity;
  const sizeLoAc = sizeUom === 'ff' ? sizeLo : toAcres(sizeLo);
  const sizeHiAc = sizeUom === 'ff' ? sizeHi : toAcres(sizeHi);

  // Sale-date range. Empty from = -Infinity, empty to = +Infinity. The
  // HTML5 date input gives us YYYY-MM-DD strings — parseSaleDate() in
  // lib/saleDate.js handles those AND both of the CSV's month-name forms,
  // all at local midnight, so the two ends of the comparison are always
  // JS Dates on the same clock (or null when unparseable; null sale dates
  // fail the active filter, mirroring the size-range "missing data
  // excluded" behaviour).
  const dateFrom = parseSaleDate($saleDateFrom?.value);
  const dateTo   = parseSaleDate($saleDateTo?.value);
  const dateActive = !!(dateFrom || dateTo);
  const dateFromMs = dateFrom ? dateFrom.getTime() : -Infinity;
  // Inclusive 'to' — bump by 24h - 1ms so a sale on the 'to' day passes.
  const dateToMs   = dateTo   ? dateTo.getTime() + 86399999 : Infinity;

  // Class filter — multi-select. Read the ticked values into a Set for
  // O(1) lookup. Empty set = no filter. A parcel missing assessment
  // data is excluded when at least one class is ticked, matching the
  // original single-select behaviour.
  const classFilterSet = new Set(asmtClassFilter.getSelected());
  // Zoning codes ticked in the sales-tab picker. Separate from the
  // Property tab's zoneCat below: that one filters on ZONE_CATEGORY
  // chosen from the by-law, this one on the ZONE codes present in
  // these results.
  const zoneCodeFilterSet = new Set(zoningFilter.getSelected());
  // Zoning TYPE ticks. Independent of both the code picker above and the
  // Property tab's single zoneCat below: this one is multi-select and its
  // options come from the current upload, which is what makes it usable on
  // a multi-muni set where no single code spans the whole thing.
  const zoneCatFilterSet = new Set(zoneCatFilter.getSelected());

  // Primary Property ticks, resolved to SALE GROUPS in one pass up front
  // rather than tested per row.
  //
  // Group semantics, like the far-flung / size / price filters: a
  // multi-parcel sale passes or fails as one transaction. Ticking "One
  // storey" on a sale that bundles a house and a bare lot has to keep both
  // rows, because dropping the lot would leave the group's $/Acre and $/SF
  // describing land no longer on screen. That cannot be decided row by
  // row, hence the pre-pass; null means nothing is ticked.
  const primaryPropAccessors = {
    saleTypeOf: (r) => r.parcel?.properties?._saleTypeGroup,
    primaryOf:  (r) => r.parcel?.properties?._primaryProperty,
    groupIdOf:  (r) => r.parcel?.properties?._saleGroupId,
  };
  const primaryPropGroups = matchingSaleGroupIds(
    rows, new Set(primaryPropFilter.getSelected()), primaryPropAccessors);

  // Max distance from subject. Only fires when (a) a subject is set
  // and (b) the input parses to a positive number. Sales without a
  // computed distance (no subject, or subject geometry unparseable)
  // are passed through unchanged when the filter is off, dropped
  // when it's on.
  const distMaxRaw = parseFloat($distanceMax?.value);
  const distActive = subjectCentroid && Number.isFinite(distMaxRaw) && distMaxRaw > 0;

  // Plan # substring filter — case-insensitive match against each
  // parcel's _plan (stamped from the legal-index). Trimmed-empty
  // input disables the filter; any non-empty input is searched as
  // a substring so "32457" matches "32457", "1032457", etc.
  const planFilter = ($salesPlan?.value || '').trim().toUpperCase();
  // N1 match filter — 'any' is off. Matched/unmatched is a plain
  // truthiness test on the stamped _n1Id; a pasted comp set (no N1 ID
  // column at all) reads as entirely unmatched, which is the truth.
  const n1Mode = $salesN1?.value || 'any';
  // Outline-at-sale filter — 'any' is off. Group-level: a sale's status is
  // read across all its parcels (groupOutlineStatus), so an assembly is kept
  // or dropped whole. A sale with no claim (history not loaded, approximate
  // pin, or a sale before the history began) passes neither option.
  const outlineMode = $salesOutline?.value || 'any';
  const outlineOfSale = new Map();
  if (outlineMode !== 'any') {
    const bySale = new Map();
    rows.forEach((r, i) => {
      const q = r.parcel?.properties || {};
      const key = q._saleGroupId != null ? `g:${q._saleGroupId}` : `r:${i}`;
      if (!bySale.has(key)) bySale.set(key, []);
      bySale.get(key).push(q._histStatus ?? null);
    });
    for (const [key, list] of bySale) outlineOfSale.set(key, groupOutlineStatus(list));
  }
  // Condo units filter — 'any' is off. Group-level like Outline: a sale is a
  // condo sale when any of its parcels is a unit on a condominium plan, so an
  // assembly is kept or dropped whole. A roll the legal index has no record
  // for is not known to be a unit: it passes Exclude and fails Only.
  const condoMode = $salesCondo?.value || 'any';
  const condoSales = condoMode !== 'any' ? condoSaleKeys(rows) : null;
  // Parcels-per-sale filter — 'any' is off. See the predicate below for why
  // the two live options are not symmetrical.
  const groupSizeMode = $salesGroupSize?.value || 'any';
  // Street Name substring filter — case-insensitive match against
  // Property_Address. Same semantics as Plan #: missing addresses
  // fail when the filter is active. Expanded through the civic-number
  // spacing variants so it agrees with the regular search's clause.
  const streetVariants = addressSearchVariants($salesStreetName?.value || '');
  // Picked from the typeahead → that one street only (addressOnStreet).
  const streetExact = exactStreetPick($salesStreetName);
  // $/Acre filter — Min / Max bounds against _saleGroupPpa.
  // Either bound is optional; empty = unbounded on that side. Rows
  // missing _saleGroupPpa (no acres data on the group, or single-
  // parcel sale without acreage) fail when the filter is active —
  // same "missing = exclude" rule as the size filter.
  const ppaLoRaw = parseFloat($salesPpaLow?.value);
  const ppaHiRaw = parseFloat($salesPpaHigh?.value);
  const ppaActive = Number.isFinite(ppaLoRaw) || Number.isFinite(ppaHiRaw);
  const ppaLo = Number.isFinite(ppaLoRaw) ? ppaLoRaw : 0;
  const ppaHi = Number.isFinite(ppaHiRaw) ? ppaHiRaw : Infinity;

  // Total sale price filter — bounds against the sale's whole
  // consideration, not a per-parcel share. _saleGroupTotalPriceNum is
  // the parsed Consideration stamped on every member of the group by
  // computeSaleGroupTotals, so a multi-parcel sale passes or fails as
  // one transaction — the same reasoning as the size filter using
  // group acres rather than per-parcel acres.
  const priceLoRaw = parseFloat($salesPriceLow?.value);
  const priceHiRaw = parseFloat($salesPriceHigh?.value);
  const priceActive = Number.isFinite(priceLoRaw) || Number.isFinite(priceHiRaw);
  const priceLo = Number.isFinite(priceLoRaw) ? priceLoRaw : 0;
  const priceHi = Number.isFinite(priceHiRaw) ? priceHiRaw : Infinity;

  // Far-flung exclusion. Off unless the user ticked the box AND a
  // threshold is set. Because the span is a GROUP property stamped on
  // every member, dropping flagged rows removes the whole sale — never
  // part of one, which would silently corrupt its $/Acre.
  const farFlungThreshold = farFlungExcludeOn() ? farFlungThresholdKm() : null;

  // Nominal-sale exclusion — the ticked box beside Sales Coverage.
  const excludeNominal = !!$excludeNominal?.checked;

  // Municipality ticks, applied only in the narrowing direction.
  const muniNarrow = salesMuniNarrowSet();

  // Which step dropped each row, for the filter waterfall. Labels are the
  // SALES_FILTER_STEPS names, in the order the tests below run.
  const stepOfRow = new Array(rows.length).fill(-1);
  const kept = rows.filter((row, rowIdx) => {
    const p = row.parcel?.properties || {};
    const fail = (label) => { stepOfRow[rowIdx] = SALES_FILTER_STEPS.indexOf(label); return false; };

    // Unticked municipality. First test in the pass because it is the
    // cheapest and the most decisive - a whole municipality's worth of rows
    // leaves before any of the geometry-touching filters below look at them.
    // A row whose muni_no cannot be read is KEPT: unknown is not excluded,
    // the same rule the water filter follows.
    if (muniNarrow) {
      const no = rowMuniNo(row);
      if (no != null && !muniNarrow.has(no)) return fail('Municipality');
    }

    // Nominal sales — $0 / $1 family and corrective transfers, no market
    // evidence in them. Group-level like the price-range filter, so a
    // multi-parcel conveyance drops whole. Deliberately fails OPEN on an
    // unparseable consideration: "SEE DOCUMENT" is unknown, not nominal,
    // and silently dropping unknowns from a comp set would be worse than
    // leaving one nominal sale in view.
    if (excludeNominal && isNominalSale(p)) return fail('Nominal sales');

    // Far-flung sales — a portfolio or estate transaction whose blended
    // rate isn't a local comparable. isFarFlungSale fails open on an
    // unmeasurable span, so a parcel whose geometry didn't load is
    // never dropped by this filter.
    if (farFlungThreshold != null && isFarFlungSale(p, farFlungThreshold)) return fail('Far-flung sales');

    // Water influence — cheap stamped-property test, no fetch.
    if ((wantFront || wantNear) && p._waterLoaded) {
      const ok = (wantFront && isWaterfront(p._water))
              || (wantNear  && isNearWater(p._water));
      if (!ok) return fail('Water influence');
    }

    // Changes = Filter — same stamped-property shape as water influence,
    // ANDed with it and with everything else here. Unknown (never joined
    // to zoning) passes; refilterCsvIfActive says so in the count line.
    if (!rowPassesChangesFilter(p, getChangesMode())) return fail('Zoning/Dev Plan changes');

    // Plan # filter — runs before the other CSV-mode checks because
    // it's the cheapest predicate. Substring-matches against both
    // sources of plan info: the legal-index's _plan field (the
    // structured plan identifier, when available) AND the CSV's raw
    // _csvLegal text (the "Legal Description" column the user
    // uploaded — typically formatted "lot--plan" or "lot-block-plan",
    // so a plain "66600" substring catches "4--66600", "6--66600",
    // etc). Only rows missing BOTH sources fail the filter.
    if (planFilter) {
      const plan = String(p._plan || '').toUpperCase();
      const csvLegal = String(p._csvLegal || '').toUpperCase();
      if (!plan.includes(planFilter) && !csvLegal.includes(planFilter)) return fail('Plan #');
    }

    // Street Name filter — same shape as the Plan # filter above.
    if (streetVariants.length > 0) {
      if (streetExact
        ? !addressOnStreet(p.Property_Address, streetExact)
        : !addressMatchesVariants(p.Property_Address, streetVariants)) return fail('Street name');
    }

    // N1 match filter — row-level, not group-level: a multi-parcel sale
    // can be matched on some rolls only (partial crosswalk coverage),
    // and the unmatched rows are exactly the queue being asked for.
    if (n1Mode !== 'any') {
      const hasN1 = !!p._n1Id;
      if (n1Mode === 'matched' ? !hasN1 : hasN1) return fail('N1 match');
    }

    if (outlineMode !== 'any') {
      const key = p._saleGroupId != null ? `g:${p._saleGroupId}` : `r:${rowIdx}`;
      if (outlineOfSale.get(key) !== outlineMode) return fail('Outline at sale');
    }

    if (condoSales && !passesCondoFilter(condoMode, condoSales.has(saleKeyOf(p, rowIdx)))) {
      return fail('Condo units');
    }

    // Parcels-per-sale filter. Group-level by construction: _saleGroupSize is
    // identical on every member of a sale, so a whole assembly is kept or
    // dropped together and its $/Acre keeps describing the land the price
    // actually bought — the same rule the size and far-flung filters follow.
    //
    // Deliberately NOT the usual "missing = exclude": 'multi' asserts
    // something positive and demands proof (>1), while 'single' is its exact
    // complement, so a row whose group size never got stamped counts as
    // single rather than falling out of both options. Calling an unstamped
    // row an assembly would be the wrong way to be wrong, and between them
    // the two options always account for every sale on the table.
    if (groupSizeMode !== 'any') {
      const isMulti = Number(p._saleGroupSize) > 1;
      if (groupSizeMode === 'multi' ? !isMulti : isMulti) return fail('Parcels per sale');
    }

    // $/Acre filter — bounds against the sale-group rate. Rows
    // missing _saleGroupPpa (no acres data, or sale rate couldn't
    // be computed) drop out when the filter is active, mirroring
    // the size-range and date "missing = exclude" semantics.
    if (ppaActive) {
      const ppa = Number(p._saleGroupPpa);
      if (!Number.isFinite(ppa) || ppa < ppaLo || ppa > ppaHi) return fail('$/Acre range');
    }

    // Total sale price filter. A sale whose Consideration didn't parse
    // to a number (blank cell, "$1", "SEE DOCUMENT") drops out while
    // either bound is set — same "missing = exclude" rule the size,
    // date and $/Acre filters use, and the honest answer when the
    // user has asked for a price range.
    if (priceActive) {
      const price = Number(p._saleGroupTotalPriceNum);
      if (!Number.isFinite(price) || price < priceLo || price > priceHi) return fail('Sale price range');
    }

    // DU filter — directly on the parcel field, no enrichment needed.
    if (duMode === 'zero') {
      const du = Number(p.Dwelling_Units);
      if (!(Number.isFinite(du) && du === 0)) return fail('Dwelling units');
    } else if (duMode === 'min' && Number.isFinite(duMin) && duMin > 0) {
      const du = Number(p.Dwelling_Units);
      if (!(Number.isFinite(du) && du >= duMin)) return fail('Dwelling units');
    }

    // Drawn-shape area filter. A row must have a placeable centroid
    // once any shape exists — leaking unplaceable rows into an
    // area-narrowed comp set would be silently wrong (see
    // passesShapeFilter for the include/exclude semantics).
    if (drawnShapes.length > 0) {
      const c = computeCentroid(row.parcel);
      if (!passesShapeFilter(c, drawnShapes)) return fail('Drawn area');
    }

    // Vacant/improved selector (sales-CSV mode only — the control is
    // hidden outside sales-mode but the predicate works regardless).
    // Strict group semantics, and the two narrowed modes are NOT
    // complements: Vacant requires _saleGroupAllVacant (every parcel
    // has assessment data AND passes the vacancy predicate); Improved
    // requires _saleGroupAnyImproved (at least one parcel KNOWN to
    // fail it — one building in the sale is decisive). A sale with
    // missing assessment data satisfies neither and drops out of both,
    // rather than being guessed into one side.
    const vacantMode = $vacantImproved?.value || 'all';
    if (vacantMode === 'vacant') {
      if (p._saleGroupAllVacant !== true) return fail('Vacant / improved');
      // Max Sale/Asmt ratio cap. Gated by Vacant Land Only because
      // the use-case is "buildings sold before the assessment
      // caught up", which is part of the vacant-proxy workflow.
      const saleAsmtMaxRaw = $saleAsmtMax?.value;
      const saleAsmtMax = saleAsmtMaxRaw == null || saleAsmtMaxRaw === ''
        ? null
        : parseFloat(saleAsmtMaxRaw);
      if (saleAsmtMax != null && Number.isFinite(saleAsmtMax) && saleAsmtMax > 0) {
        const ratio = Number(p._saleGroupSaleToAsmt);
        if (Number.isFinite(ratio) && ratio > saleAsmtMax) return fail('Max Sale/Asmt');
      }
    } else if (vacantMode === 'improved') {
      if (p._saleGroupAnyImproved !== true) return fail('Vacant / improved');
    }

    // Size range filter (sales-CSV mode only — the row is hidden by
    // CSS otherwise, but harmless to keep the check unconditional).
    // Compares against the SALE-GROUP total acres (the sum of every
    // parcel in the same sale, stamped by computeSaleGroupTotals as
    // _saleGroupTotalAcres) rather than the per-parcel acres — a
    // 5,227,900 sale that bundles a 79.78 ac NE quarter and a 42 ac
    // SE quarter is meaningfully a 121.78 ac transaction, and the
    // user-typed range expresses interest in the deal size, not the
    // individual lot size. Both rows of the multi-parcel sale share
    // _saleGroupTotalAcres so they pass-or-fail together. Falls back
    // to per-parcel parcelAcres() only when the row isn't tagged
    // with a sale group at all (defensive — sales-CSV uploads always
    // stamp _saleGroupId on every matched feature).
    if (sizeActive && sizeUom === 'ff') {
      // Frontage is a PER-PARCEL figure the assessor states, with no
      // group equivalent — summing the frontages of a 3-parcel assembly
      // would describe a shape nobody bought. So this compares each
      // parcel's own roll frontage, and a parcel whose roll states an
      // area instead (about 63% of them) drops out entirely, which is
      // the point: an area row has no frontage to filter on.
      const ff = parseRollFrontageFeet(p.Frontage_or_Area);
      if (ff == null || ff < sizeLoAc || ff > sizeHiAc) return fail('Size range');
    } else if (sizeActive) {
      const groupAc = Number(p._saleGroupTotalAcres);
      const parcelAc = Number.isFinite(groupAc) && groupAc > 0
        ? groupAc
        : parcelAcres(row.parcel);
      if (p._saleGroupAcresIncomplete) return fail('Size range');
      if (!Number.isFinite(parcelAc) || parcelAc < sizeLoAc || parcelAc > sizeHiAc) return fail('Size range');
    }

    // Sale-date range. Parses the CSV's date string fresh each time;
    // could be cached on the feature properties later but the parsing
    // is cheap enough that the post-filter pass on 200-row CSVs is
    // imperceptible.
    if (dateActive) {
      const d = parseSaleDate(p._saleDate);
      if (!d) return fail('Sale date range');  // missing/malformed date excluded when filter is on
      const t = d.getTime();
      if (t < dateFromMs || t > dateToMs) return fail('Sale date range');
    }

    // Class filter (multi-select). Drops rows whose dominant class
    // isn't in the selected Set; rows with no assessment data fail
    // when at least one class is selected.
    if (classFilterSet.size > 0) {
      if (!p._asmtClass || !classFilterSet.has(p._asmtClass)) return fail('Assessment class');
    }

    // Zoning-code filter (multi-select). Matches on EITHER of the
    // parcel's zoning matches, so a sale whose second zone is the one
    // you're after still shows. A row with no zoning join at all fails
    // while the filter is active — same "missing = exclude" rule the
    // other filters use, and here it also means the enrichment simply
    // hasn't run, which is worth seeing rather than silently passing.
    //
    // Secondary zones only count at >= ZONE2_MIN_RATIO coverage — the
    // SAME gate the grid's Zoning 2 cell renders with. Without it the
    // filter matched sub-1% digitization slivers the grid deliberately
    // hides, so a row could pass a "C1/C2/C3 only" filter while
    // showing RMD and a blank Zoning 2 — a filter the screen cannot
    // explain (found via Steinbach roll 32560, 11B Ellice Ave).
    if (zoneCodeFilterSet.size > 0) {
      const codes = (row.zoning || [])
        .filter((z, i) => i === 0
          || (Number.isFinite(z.ratio) && z.ratio >= ZONE2_MIN_RATIO))
        .map((z) => formatZoneCode(z.feature?.properties))
        .filter(Boolean);
      if (!codes.some((c) => zoneCodeFilterSet.has(String(c).trim()))) return fail('Zoning code');
    }

    // Distance-from-subject filter. Sales without a computed
    // _distanceKm are dropped when the filter is active — they'd be
    // ambiguous and the safe default is "exclude unknown."
    if (distActive) {
      const d = Number(p._distanceKm);
      if (!Number.isFinite(d) || d > distMaxRaw) return fail('Distance from subject');
    }

    // Zoning Type ticks (the sales-tab multi-select). Any of the row's
    // zones matching is enough — a parcel straddling two zones genuinely
    // is both. Rows with no zoning join read as "(no category)", so they
    // are findable rather than silently dropped.
    if (!rowMatchesZoneCategories(row.zoning, zoneCatFilterSet)) return fail('Zoning type');

    // Primary Property ticks. The work was done in the pre-pass above;
    // this is a Set membership test on the row's sale group. Sales with no
    // descriptor are not dropped — they are bare land, 56.4% of the
    // archive, and reachable via their family's "(no primary structure)".
    if (!rowPassesPrimaryProperty(row, primaryPropGroups, primaryPropAccessors)) return fail('Primary property / sale type');

    // Zone category — needs zoning enrichment. If the row has no
    // zoning matches at all (enrichment skipped via the >250 button
    // that the user never clicked), filter behaves as "exclude" so
    // the user gets a hint that they need to enrich first.
    if (zoneCat) {
      const cats = (row.zoning || [])
        .map((z) => z.feature?.properties?.ZONE_CATEGORY)
        .filter(Boolean);
      if (!cats.includes(zoneCat)) return fail('Zone category');
    }

    // Status filter — same realStr / different-bylaw logic the SQL
    // path uses in arcgis.js's resolveOverlayFilter. Reads off the
    // top zoning / dev-plan polygon of each row.
    if (status === 'zoning' || status === 'both') {
      if (!isZoningChanged(row.zoning?.[0]?.feature?.properties || {})) return fail('Zoning/Dev Plan status');
    }
    if (status === 'devplan' || status === 'both') {
      if (!isDevPlanChanged(row.devPlan?.[0]?.feature?.properties || {})) return fail('Zoning/Dev Plan status');
    }

    return true;
  });
  lastSalesWaterfall = buildSalesWaterfall(rows, (i) => stepOfRow[i], SALES_FILTER_STEPS,
    (r) => r.parcel?.properties?._saleGroupId);
  {
    const adfFail = new Set(ADF_STEPS.map((l) => SALES_FILTER_STEPS.indexOf(l)));
    if (adfFail.has(-1)) throw new Error('ADF_STEPS names a step SALES_FILTER_STEPS does not have');
    // The ADF steps must be the FIRST steps, or "failed at a later step"
    // would not imply "passed these".
    if (Math.max(...adfFail) !== adfFail.size - 1) throw new Error('ADF_STEPS must be the first sales filter steps');
    lastAdfRows = rows.filter((_, i) => !adfFail.has(stepOfRow[i]));
  }
  return kept;
}

function isZoningChanged(z) {
  const realStr = (v) => v != null && String(v).trim() !== '' && String(v).trim() !== '<Null>';
  return (realStr(z.ZBL_A) && z.ZBL_A !== z.ZBL) || realStr(z.AMENDMENT_DESCRIPTION);
}
function isDevPlanChanged(d) {
  const realStr = (v) => v != null && String(v).trim() !== '' && String(v).trim() !== '<Null>';
  return realStr(d.DPA_BYLAW) && d.DPA_BYLAW !== d.DP_BYLAW;
}

/** Filter an overlay FeatureCollection to only the features whose
 *  properties satisfy the supplied `changed` predicate. Returns a
 *  GeoJSON-shaped object suitable for handing to joinTopNByArea. */
function filterFcForChanged(fc, isChanged) {
  if (!fc?.features?.length) return { type: 'FeatureCollection', features: [] };
  return {
    type: 'FeatureCollection',
    features: fc.features.filter((f) => isChanged(f.properties || {})),
  };
}

/** Convert a CSV-style muni string ('CITY OF WINKLER', 'RM OF
 *  HANOVER', 'RURAL MUNICIPALITY OF EMERSON-FRANKLIN') into the
 *  Roll_Entry Muni_Name_With_Typ format ('WINKLER (CITY)', 'HANOVER
 *  (RM)', 'EMERSON-FRANKLIN (MUNICIPALITY)'). Returns the empty
 *  string for inputs that don't match any known prefix. */
function normalizeMuniFromCsv(raw) {
  if (!raw) return '';
  // Uppercase, collapse whitespace, AND strip periods. Roll_Entry's
  // Muni_Name_With_Typ never carries a period — it stores "EAST ST
  // PAUL (RM)" / "STE ANNE (RM)" / "ST FRANCOIS XAVIER (RM)" — but
  // appraiser-supplied CSVs commonly use the formal/typographic form
  // ("RM OF EAST ST. PAUL", "RM OF STE. ANNE"). Without the strip,
  // the resulting normalized value contains a period and the
  // searchParcels exact-match `Muni_Name_With_Typ = '…'` clause
  // silently fails for every row in that muni. Found via a 1044-row
  // industrial-comps CSV that came back with 480 unmatched — 467 of
  // them were just the period mismatch on East/West St. Paul +
  // Ste. Anne.
  const s = String(raw).trim().toUpperCase().replace(/\./g, '').replace(/\s+/g, ' ');
  const patterns = [
    [/^CITY\s+OF\s+(.+)$/,                                           'CITY'],
    [/^TOWN\s+OF\s+(.+)$/,                                           'TOWN'],
    [/^VILLAGE\s+OF\s+(.+)$/,                                        'VILLAGE'],
    [/^RM\s+OF\s+(.+)$/,                                             'RM'],
    [/^RURAL\s+MUNICIPALITY\s+OF\s+(.+)$/,                           'RM'],
    [/^MUNICIPALITY\s+OF\s+(.+)$/,                                   'MUNICIPALITY'],
    [/^LGD\s+OF\s+(.+)$/,                                            'LGD'],
    [/^LOCAL\s+GOVERNMENT\s+DISTRICT\s+OF\s+(.+)$/,                  'LGD'],
    [/^NORTHERN\s+COMMUNITY\s+OF\s+(.+)$/,                           'NORTHERN COMMUNITY'],
  ];
  for (const [re, type] of patterns) {
    const m = s.match(re);
    if (m) return `${m[1].trim()} (${type})`;
  }
  // Already in 'NAME (TYPE)' form? Pass through.
  if (/\([A-Z][A-Z ]*\)\s*$/.test(s)) return s;
  return '';
}

/**
 * Show the search-count line with an inline "Load zoning + dev-plan"
 * button. Used when a search returns more parcels than the auto-
 * enrichment threshold — the table already shows parcel rows, the
 * button triggers the same overlay-fetch + area-weighted join when
 * the user actually wants those columns populated.
 */
function renderEnrichButton(parcelFc, inputs, baseMsg) {
  const n = parcelFc.features.length;
  $count.innerHTML = '';
  $count.appendChild(document.createTextNode(`${baseMsg} · `));
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'inline-action';
  btn.textContent = `Load zoning + dev-plan (${n} parcels)`;
  btn.title = 'Skipped automatically because the result set is larger than '
            + `${ENRICHMENT_THRESHOLD} parcels. Click to fetch overlay polygons `
            + 'and compute the area-weighted top-2 zoning + dev-plan per parcel.';
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = 'Loading zoning + dev-plan…';
    try {
      await enrichOverlays(parcelFc, inputs, baseMsg);
      // Stamps exist now, so a pending Changes = Filter can finally cut.
      if (getChangesMode() === 'filter') await onChangesFilterToggle();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = `Retry zoning + dev-plan (${err.message})`;
    }
  });
  $count.appendChild(btn);
}

/**
 * Run the zoning + dev-plan + risk-area + parcel-MASC enrichment
 * pipeline against an already-fetched parcelFc. Both runSearch and
 * the on-demand button feed into this. Mirrors the original inline
 * sequence: fetch overlays in parallel, area-weighted top-2 join,
 * stamp risk areas + soil rating, refresh the assessment-year header,
 * then re-render table + map.
 */
/**
 * Stamp `_water` / `_waterLoaded` on every row from the per-muni water shards.
 *
 * DELIBERATELY NOT INSIDE enrichOverlays. That function is skipped above
 * ENRICHMENT_THRESHOLD (1,000 parcels) in favour of a "Load zoning + dev-plan"
 * button, because the zoning/dev-plan work is an expensive polygon fetch plus
 * an area-weighted join. Water influence is nothing of the sort — one
 * pre-baked ~33 KB JSON per municipality and an O(1) dictionary hit per
 * parcel. Leaving it behind that gate meant a muni-wide search (which caps at
 * exactly 1,000 and so always trips the threshold) showed an empty Water
 * column, which is precisely the case where filtering to waterfront matters
 * most. Observed on Niverville: 1,000 rows, every Water cell blank.
 *
 * Munis come from the RESULT SET, not the dropdown, so this covers a
 * single-muni search, a selected muni, and an imported list spanning several
 * munis (sales analysis included).
 *
 * `_waterLoaded` marks every parcel whose muni shard RESOLVED, even when that
 * parcel has no water. It separates "checked, nothing within 164 ft" from "never
 * looked" — the shards only carry non-"None" parcels, so a missing stamp alone
 * cannot distinguish the two, and the waterfront filter gates on it so an
 * unreachable CDN can't silently empty the grid.
 *
 * Non-fatal throughout: water is supplementary and must never break a search.
 */
/**
 * Resolve a ticked water-influence box to the roll numbers that satisfy it, so
 * the constraint can be pushed into the Roll_Entry query instead of trimming
 * the capped result set afterwards.
 *
 * Returns `{ applied: false }` — leaving the search untouched — in every case
 * where a roll list would be wrong or unobtainable:
 *
 *   - no water box ticked
 *   - a list import is active: `parcelKeys` already pins the exact parcels and
 *     takes precedence over `roll`, so the post-filter handles those rows
 *   - NO municipality selected: a province-wide sweep would mean fetching all
 *     180 shards and emitting ~54,000 rolls, which is far worse than letting
 *     the cap bite. The user is told to pick a municipality.
 *   - the shard is unreachable: filtering on data we failed to load would read
 *     as "nothing qualifies". `_waterLoaded` gating in rowPassesWaterFilter
 *     then keeps the grid honest.
 *
 * A roll the user typed themselves is INTERSECTED with, never replaced — a
 * search for one roll plus "Waterfront only" must answer "is this parcel
 * waterfront", not silently widen to every waterfront parcel in the muni.
 */
/**
 * Changes pill — Off / Show / Filter.
 *
 * SHOW: amber highlight on every result parcel that carries a zoning or
 * development-plan amendment, and the Zoning / Dev Plan overlays (live and
 * historical) narrowed to their amended polygons. A visibility + filter flip,
 * like Water Influence, not a search: `_changesText` is stamped on every row
 * by enrichOverlays during the search (it is what the Changes column reads),
 * and `_amended` on every overlay polygon in setZoningData / setDevPlanData.
 * No fetch, no municipality dependency, and it works on an imported sales
 * list. The status line reports how many parcels lit up, so an empty map
 * reads as "none of these changed" rather than as a broken layer. Above
 * ENRICHMENT_THRESHOLD the stamp only exists once "Load zoning + dev-plan"
 * has run, and the status line says so.
 *
 * FILTER: everything Show does, plus the grid keeps only amended rows —
 * through the same two passes the waterfront boxes use (rowPassesWaterFilter
 * for a property search, filterCsvRowsByOtherSearches for a sales import),
 * so it ANDs with Waterfront / Near water and with the sales filters. Filter
 * implies Show: what reads amber on the map is exactly what is in the grid.
 */
// Count-line text from before Show overwrote it; restored on Off.
let changesShowPrevMsg = null;

function applyChangesMode(prev = 'off') {
  const mode = getChangesMode();
  const on = mode !== 'off';
  mapReady.then(() => {
    setChangesHighlightVisible(map, on);
    setOverlayChangesOnly(map, on);
  });
  // Entering or leaving Filter re-runs the grid pass; Off <-> Show only
  // changes the map and the status line.
  if (mode === 'filter' || prev === 'filter') {
    onChangesFilterToggle();
    if (mode === 'filter') { setColumnVisible('changes', true); return; }
  }
  if (!on) {
    // Off after Show: put back whatever the count line said before Show
    // wrote over it, so a stale "47 of 166 carry an amendment" doesn't
    // outlive the highlight it described.
    if (prev === 'show' && changesShowPrevMsg != null) setCount(changesShowPrevMsg);
    changesShowPrevMsg = null;
    return;
  }
  setColumnVisible('changes', true);
  const rows = currentRows || [];
  const n = rows.filter((r) => r.parcel?.properties?._changesText).length;
  const stamped = rows.some((r) => r.parcel?.properties && '_changesText' in r.parcel.properties);
  const cur = $count.textContent || '';
  if (!cur.startsWith('Changes: Show')) changesShowPrevMsg = cur;
  if (!rows.length) {
    setCount('Zoning/Dev Plan Changes: Show — run a search to highlight parcels with a zoning / development-plan amendment.');
  } else if (!stamped) {
    setCount(`Zoning/Dev Plan Changes: Show — zoning / dev-plan not loaded for these ${rows.length} parcels yet; use "Load zoning + dev-plan" to find the amended ones.`);
  } else if (n > 0) {
    setCount(`Zoning/Dev Plan Changes: Show — ${n} of ${rows.length} parcel${rows.length === 1 ? '' : 's'} carry a zoning / development-plan amendment (amber). Hover or click a parcel for the by-law number.`);
  } else {
    setCount(`Zoning/Dev Plan Changes: Show — none of these ${rows.length} parcels carry a zoning / development-plan amendment on record.`);
  }
}

/**
 * Re-run whichever grid pass owns the rows in hand. Sales-CSV mode: the
 * loaded sales are the universe, so the pill joins the sales filter pass
 * (never a re-search, which would destroy the upload). Otherwise the
 * stash-based live view filter the tile / irrigation boxes use — a view
 * filter, never a re-search, because amendments have no per-roll shard to
 * push into the query (the Amendments dropdown is the server-side route).
 */
function onChangesFilterToggle() {
  if (csvFullRows != null) { refilterCsvIfActive(); return; }
  return onWaterFilterToggle();
}

// Whether the Water Influence map overlay is currently on.
let waterOverlayOn = false;

/**
 * Toggle the Water Influence map overlay — result parcels painted by
 * waterfront class (dark blue = frontage, pale blue = near water without frontage).
 *
 * No fetch and no municipality dependency, unlike MASC / CLI / Land Cover:
 * `_waterColor` is already stamped on every row by stampWaterInfluence during
 * the search, so this is a pure visibility flip. That also means it works
 * identically on an imported sales list.
 *
 * The status line reports how many parcels actually took colour, so an empty
 * map reads as "none of these are near water" rather than as a broken layer.
 */
function toggleWaterInfluenceOverlay() {
  waterOverlayOn = !waterOverlayOn;
  setWaterInfluenceVisible(map, waterOverlayOn);
  setOverlayPressed($waterToggle, waterOverlayOn);
  if (!waterOverlayOn) return;

  setColumnVisible('water', true);
  const rows = currentRows || [];
  const painted = rows.filter((r) => r.parcel?.properties?._waterColor).length;
  const loaded  = rows.filter((r) => r.parcel?.properties?._waterLoaded).length;
  if (!rows.length) {
    // Name the action that actually works from here. With a municipality
    // selected, ticking either box below IS the whole workflow - it runs the
    // roll pre-filter and fills the grid without anything being typed or the
    // Search button being pressed (Selkirk: 145 waterfront rolls). Telling the
    // user to "run a search" instead points them at the long way round for
    // something that is one click away and forty pixels below.
    const muni = $municipality?.value?.trim();
    setCount(muni
      ? `Water Influence on — tick Waterfront only or Near water below to list them for ${muni}, or run a search.`
      : 'Water Influence on — select a municipality and tick Waterfront only or Near water below, or run a search.');
  } else if (!loaded) {
    setCount('Water Influence on — water data has not loaded for these municipalities yet.');
  } else {
    setCount(painted > 0
      ? `Water Influence on — ${painted} of ${rows.length} parcel${rows.length === 1 ? '' : 's'} coloured (dark blue = frontage, pale blue = near water without frontage).`
      : `Water Influence on — none of these ${rows.length} parcels are within 164 ft of mapped water.`);
  }
}

async function resolveWaterRollPrefilter(inputs) {
  const wantFront = !!$waterfrontOnly?.checked;
  const wantNear  = !!$nearWaterOnly?.checked;
  if (!wantFront && !wantNear) return { applied: false };
  if (Array.isArray(listParcelKeys) && listParcelKeys.length) return { applied: false };

  const muni = inputs?.municipality?.trim();
  if (!muni) {
    setCount('Select a municipality to use the waterfront filter — a province-wide waterfront search is too large to resolve.');
    return { applied: false };
  }

  const dict = await fetchWaterForMuni(muni).catch(() => null);
  if (!dict) return { applied: false };

  let rolls = [];
  for (const [roll, w] of Object.entries(dict)) {
    if ((wantFront && isWaterfront(w)) || (wantNear && isNearWater(w))) rolls.push(roll);
  }

  // Intersect with a typed roll rather than overriding it.
  const typed = (inputs?.roll || '').trim();
  const muniTotal = rolls.length;
  if (typed) {
    const wanted = new Set(
      typed.split(/[\s,;|+&]+/).map((s) => s.trim()).filter(Boolean)
        .map((s) => (Number.isFinite(Number(s)) ? Number(s).toFixed(3) : s)),
    );
    rolls = rolls.filter((r) => wanted.has(r) || wanted.has(String(Number(r))));
  }
  return { applied: true, rolls, narrowedByRoll: !!typed, muniTotal };
}

async function stampWaterInfluence(rows) {
  try {
    const muniNames = [...new Set(
      (rows || []).map((r) => r?.parcel?.properties?.Muni_Name_With_Typ).filter(Boolean),
    )];
    if (!muniNames.length) return;
    const dicts = await Promise.all(
      muniNames.map((m) => fetchWaterForMuni(m).catch(() => null)),
    );
    const byMuni = new Map();
    muniNames.forEach((m, i) => { if (dicts[i]) byMuni.set(m, dicts[i]); });
    for (const row of rows) {
      const p = row?.parcel?.properties;
      const dict = p?.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
      if (!dict) continue;
      p._waterLoaded = true;
      const hit = p?.Roll_No_Txt ? dict[p.Roll_No_Txt] : null;
      if (hit) {
        p._water = hit;
        const color = waterColor(hit);
        if (color) p._waterColor = color;
      }
    }
  } catch (err) {
    console.warn('water-influence enrichment failed (non-fatal):', err);
  }
}

/**
 * Stamp `_flood` / `_floodLoaded` on every row from the per-muni flood shards.
 *
 * Same shape as stampWaterInfluence, and for the same reason: the join is
 * pre-baked (r/build_flood.R, full-resolution geometry), so the client only
 * has to look each roll up in a dictionary.
 *
 * `_floodLoaded` marks every parcel whose muni shard RESOLVED — including
 * the parcels the shard does not mention, which is exactly the population
 * that is genuinely outside every zone. Without that flag the cell cannot
 * tell "outside every flood zone" from "we never checked", and on a hazard
 * column those must never collapse into one another.
 *
 * Non-fatal throughout: a missing shard leaves the column blank, which is
 * the honest rendering of not knowing.
 */
/**
 * Stamp `_landfacts` / `_landfactsLoaded` on every row from the per-muni
 * land-facts shards (r/build_landfacts.R). Same shape and reasons as
 * stampFloodZones: the join is pre-baked, the client only looks each
 * roll up. `_landfactsLoaded` marks parcels whose muni shard RESOLVED so
 * the cell can tell "below the farmland gate" from "never checked".
 */
async function stampLandfacts(rows) {
  try {
    const muniNames = [...new Set(
      (rows || []).map((r) => r?.parcel?.properties?.Muni_Name_With_Typ).filter(Boolean),
    )];
    if (!muniNames.length) return;
    const dicts = await Promise.all(
      muniNames.map((m) => fetchLandfactsForMuni(m).catch(() => null)),
    );
    const byMuni = new Map();
    muniNames.forEach((m, i) => { if (dicts[i]) byMuni.set(m, dicts[i]); });
    for (const row of rows) {
      const p = row?.parcel?.properties;
      const dict = p?.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
      if (!dict) continue;
      p._landfactsLoaded = true;
      const hit = p?.Roll_No_Txt ? dict[p.Roll_No_Txt] : null;
      if (hit) p._landfacts = hit;
      // Fill colour for the Crop History overlay, same rule as the fabric.
      const color = landfactsColorFor(hit);
      if (color) p._lfColor = color;
      else if (p._lfColor) delete p._lfColor;
      // The Land Cover headline may now be this stamp's mix rather than the
      // register stamped earlier in enrichment — recolour the overlay fill
      // so map and grid name the same dominant bucket.
      const hc = headlineCover(hit, p._landCover, p._acres);
      const lcColor = hc ? dominantBucket(hc.lc)?.color : null;
      if (lcColor) p._lcColor = lcColor;
    }
  } catch (err) {
    console.warn('land-facts enrichment failed (non-fatal):', err);
  }
}

/**
 * Stamp `_mfnb` / `_mfnbLoaded` on every row from the per-muni multi-family
 * new-construction shards (r/build_mf_newbuild.R). Same shape and reasons as
 * stampLandfacts: the join is pre-baked, the client only looks each roll up.
 *
 * `_mfnbLoaded` matters more here than on the other overlays. Most munis have
 * NO shard at all and most rolls inside a shard's muni are absent from it —
 * about 600 rolls province-wide qualify. Without the loaded flag every one of
 * those would be indistinguishable from a failed fetch, and "no multi-family
 * construction here" would read the same as "we never looked".
 */
async function stampMfNewbuild(rows) {
  try {
    const muniNames = [...new Set(
      (rows || []).map((r) => r?.parcel?.properties?.Muni_Name_With_Typ).filter(Boolean),
    )];
    if (!muniNames.length) return;
    const dicts = await Promise.all(
      muniNames.map((m) => fetchMfNewbuildForMuni(m).catch(() => null)),
    );
    const byMuni = new Map();
    muniNames.forEach((m, i) => { if (dicts[i]) byMuni.set(m, dicts[i]); });
    for (const row of rows) {
      const p = row?.parcel?.properties;
      const dict = p?.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
      if (!dict) continue;
      p._mfnbLoaded = true;
      const hit = p?.Roll_No_Txt ? dict[p.Roll_No_Txt] : null;
      // Unlike the fabric path, `_mfnb` is stamped for every hit: this is the
      // search-result enrichment, and the grid's New MF column describes the
      // roll whether or not the current view paints it.
      if (hit) p._mfnb = hit;
      paintMfnbFeature(p, hit);
    }
  } catch (err) {
    console.warn('MF new-build enrichment failed (non-fatal):', err);
  }
}

/**
 * Stamp `_condoDev` / `_condoDevLoaded` on every row from the per-muni condo
 * development shards (r/build_condo_dev.R). Same shape and reasons as
 * stampMfNewbuild. Only 22 municipalities have a shard at all, so the loaded
 * flag is what keeps "not a condo development" apart from "never looked".
 */
async function stampCondoDev(rows) {
  try {
    const muniNames = [...new Set(
      (rows || []).map((r) => r?.parcel?.properties?.Muni_Name_With_Typ).filter(Boolean),
    )];
    if (!muniNames.length) return;
    const dicts = await Promise.all(
      muniNames.map((m) => fetchCondoDevForMuni(m).catch(() => null)),
    );
    const byMuni = new Map();
    muniNames.forEach((m, i) => { if (dicts[i]) byMuni.set(m, dicts[i]); });
    for (const row of rows) {
      const p = row?.parcel?.properties;
      const dict = p?.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
      if (!dict) continue;
      p._condoDevLoaded = true;
      const hit = p?.Roll_No_Txt ? dict[p.Roll_No_Txt] : null;
      if (hit) p._condoDev = hit;
      const color = condoColorFor(hit);
      if (color) p._condoColor = color;
      else if (p._condoColor) delete p._condoColor;
    }
  } catch (err) {
    console.warn('condo-development enrichment failed (non-fatal):', err);
  }
}

async function stampFloodZones(rows) {
  try {
    const muniNames = [...new Set(
      (rows || []).map((r) => r?.parcel?.properties?.Muni_Name_With_Typ).filter(Boolean),
    )];
    if (!muniNames.length) return;
    const dicts = await Promise.all(
      muniNames.map((m) => fetchFloodForMuni(m).catch(() => null)),
    );
    const byMuni = new Map();
    muniNames.forEach((m, i) => { if (dicts[i]) byMuni.set(m, dicts[i]); });
    for (const row of rows) {
      const p = row?.parcel?.properties;
      const dict = p?.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
      if (!dict) continue;
      p._floodLoaded = true;
      const hit = p?.Roll_No_Txt ? dict[p.Roll_No_Txt] : null;
      if (hit) p._flood = hit;
    }
  } catch (err) {
    console.warn('flood-zone enrichment failed (non-fatal):', err);
  }
}

// The Water Influence overlay is OFF until the user turns it on, like every
// other map layer. An earlier version auto-armed it whenever a waterfront /
// near-water filter was ticked, because the toggle was then buried in the
// collapsed Agricultural group and filtering appeared to do nothing to the
// map. That was solved better by moving the button into Parcel layers with the
// two filters directly beneath it — the control is now visible at the moment
// you would want it, so arming it on the user's behalf just takes away a
// choice.
//
// If the "filtered but the map is still yellow" complaint ever returns, the
// fix is discoverability, not re-arming: setMapData already re-asserts
// visibility from `waterOverlayOn`, so a one-line flag flip would bring the
// old behaviour back, and it would take the same choice away again.

async function enrichOverlays(parcelFc, inputs, baseMsg, { skipDevPlan = false } = {}) {
  setCount(`${baseMsg} · Loading zoning overlay…`);
  // Taken before the first await: see searchSuperseded().
  const gen = salesEnrichmentGeneration;

  let zoningFc = EMPTY_FC;
  let devPlanFc = EMPTY_FC;
  let riskAreaFc = EMPTY_FC;
  const riskAreaPromise = fetchMascRiskAreas().catch((err) => {
    console.warn('official MASC risk-area fetch failed (non-fatal):', err);
    return EMPTY_FC;
  });
  // Multi-muni CSV uploads pass a `municipalities` array so the
  // overlay fetches take the per-muni bulk path (one fetch per muni
  // in parallel) instead of the per-parcel envelope path. For a
  // 2100-sale upload across 20 munis that's ~20 fetches in ~3-5s
  // versus ~2100 fetches at 16-way concurrency in 30+ seconds. The
  // matched-muni list is set in csvMatchedMunis at upload time;
  // basic searches fall through to the single-muni or per-parcel
  // path as before.
  const overlayOpts = inputs.municipality
    ? { municipality: inputs.municipality }
    : (Array.isArray(inputs.municipalities) && inputs.municipalities.length > 0
        ? { municipalities: inputs.municipalities }
        : {});
  try {
    // Development-plan designations are deferred on sales imports — see
    // handleSalesUpload. Fetching and joining them was ~70 s of a ~100 s
    // import, on a layer that isn't part of the sales workflow. The Dev
    // Plan Layer toggle loads it on demand and backfills the columns.
    [zoningFc, devPlanFc, riskAreaFc] = await Promise.all([
      fetchZoningOverlap(parcelFc, overlayOpts),
      skipDevPlan ? Promise.resolve(EMPTY_FC) : fetchDevPlanOverlap(parcelFc, overlayOpts),
      riskAreaPromise,
    ]);
  } catch (err) {
    console.warn('overlay fetch failed', err);
    setCount(`${baseMsg} · zoning/dev-plan enrichment failed: ${err.message}`);
    throw err;
  }
  if (searchSuperseded(gen)) return [];
  lastZoningFc = zoningFc;
  lastDevPlanFc = devPlanFc;
  // When the search is muni-scoped, fetchZoningOverlap /
  // fetchDevPlanOverlap take the bulk-by-muni path (see arcgis.js),
  // so the overlay FCs already cover the entire muni. Stamp the
  // loaded-for state so the Zoning Layer / Dev Plan Layer toggles
  // can short-circuit when the user clicks them next.
  const overlayLoadKey = inputs.municipality
    || (Array.isArray(inputs.municipalities)
      ? inputs.municipalities.slice().filter(Boolean).sort().join('|')
      : '');
  zoningLayerLoadedFor = overlayLoadKey || null;
  // Leaving this null when skipped is what makes the Dev Plan Layer
  // toggle actually fetch rather than assume it already has the data.
  devPlanLayerLoadedFor = skipDevPlan ? null : (overlayLoadKey || null);
  rebuildZoningLegend(zoningFc);
  updatePdWebsiteButton(devPlanFc);

  // Off the main thread. These four joins are the heaviest synchronous
  // work in the app — on a multi-muni sales import they used to freeze
  // the tab outright, so the results table wouldn't scroll and the map
  // wouldn't pan while zoning loaded. The worker doesn't make them
  // cheaper (tiling did that); it stops them blocking the UI. Each pair
  // runs concurrently since they're independent.
  if (!skipDevPlan) devPlanDeferred = false;
  // Under an as-of date the rows' Zoning, Dev-Plan and Changes columns are
  // joined against the snapshot's own layers, over the as-of outlines the
  // rows already carry. The map's Zoning / Dev Plan layers above stay
  // today's; the as-of ones are Historical > Layers.
  const asOfJoin = !!(historicalActive && inputs.municipality
    && historicalLoadedMuni === inputs.municipality);
  if (asOfJoin) {
    zoningFc = historicalZoningFc || EMPTY_FC;
    devPlanFc = skipDevPlan ? EMPTY_FC : (historicalDevPlanFc || EMPTY_FC);
  }
  const [zoningTop2, devPlanTop2] = await Promise.all([
    joinTopNByAreaAsync(parcelFc, zoningFc, 2),
    joinTopNByAreaAsync(parcelFc, devPlanFc, 2),
  ]);
  if (searchSuperseded(gen)) return [];
  // Per-parcel "changed-polygons" join, computed against a filtered
  // overlay FC containing only polygons that actually carry an
  // amendment (ZBL_A != ZBL, AMENDMENT_DESCRIPTION set, etc.). The
  // server-side Zoning-Changed / Dev-Plan-Changed filters use a
  // spatial intersect — so a parcel can land in the result set on a
  // tiny sliver overlap with a changed polygon whose code never
  // makes the top-2 area-weighted display join. Without this second
  // pass, the Changes column reads as empty for those parcels even
  // though they ARE the changed ones the filter surfaced.
  const zoningChangedFc = filterFcForChanged(zoningFc, isZoningChanged);
  const devPlanChangedFc = filterFcForChanged(devPlanFc, isDevPlanChanged);
  const [zoningChanges, devPlanChanges] = await Promise.all([
    joinTopNByAreaAsync(parcelFc, zoningChangedFc, 3),
    joinTopNByAreaAsync(parcelFc, devPlanChangedFc, 3),
  ]);
  if (searchSuperseded(gen)) return [];
  // Touch-level fallback: ArcGIS's server-side intersect counts
  // edge-touching polygons as a match, so a parcel can land in the
  // Zoning-Changed result on a sliver overlap that @turf/intersect
  // silently rejects (returns null because there's no area overlap).
  // touchOverlapJoin mirrors the server's looser semantics. We prefer
  // joinTopNByArea results and only consult it when those are empty —
  // keeps the Changes text accurate when turf succeeds, and surfaces
  // the candidate amendment when turf fails.
  //
  // It tests a REAL intersection, not bbox overlap. Because this fallback
  // is consulted for every parcel whose changed-join is empty — i.e.
  // every parcel WITHOUT an amendment — a bbox test handed each of
  // them the nearest amendment inside a bounding box, which is how roll
  // 15650 in Woodlands came to report a "RG to CG" belonging to a
  // property 112 m away (Jason, 2026-09-07). See touchOverlapJoin.
  const zoningChangesTouch  = touchOverlapJoin(parcelFc, zoningChangedFc, 3);
  const devPlanChangesTouch = touchOverlapJoin(parcelFc, devPlanChangedFc, 3);

  const rows = parcelFc.features.map((p) => {
    const oid = p.properties.OBJECTID;
    const zc = zoningChanges.get(oid);
    const dc = devPlanChanges.get(oid);
    return {
      parcel: p,
      zoning:  zoningTop2.get(oid) || [],
      devPlan: devPlanTop2.get(oid) || [],
      zoningChanges:  (zc && zc.length) ? zc : (zoningChangesTouch.get(oid) || []),
      devPlanChanges: (dc && dc.length) ? dc : (devPlanChangesTouch.get(oid) || []),
    };
  });

  // Stamp primary-zoning code AND any amendment-change text onto
  // each parcel feature so the map's hover/click popups (which only
  // see the parcel-fill feature, not the row object) can render
  // them without re-running the spatial join client-side. The
  // changes text mirrors what the Changes column in the table shows,
  // formatted by formatChanges(row); null when neither zoning nor
  // dev-plan has a pending amendment, so popup builders can simply
  // skip the line.
  for (const row of rows) {
    const z = row.zoning[0]?.feature.properties;
    if (z) row.parcel.properties._zoneCode = z.ZONE || z.ZONE_NAME || null;
    row.parcel.properties._changesText = formatChanges(row);
    if (asOfJoin && row.parcel.properties._asOfSnapshot) row.parcel.properties._asOfZoning = true;
  }

  stampOfficialRiskAreas(rows, riskAreaFc);

  // Licensed tile drainage + irrigation (WALLAS). Both self-gate on
  // their overlay being on (tile also on its search filter), so they
  // cost nothing on a search that doesn't care about water rights.
  // Both self-gate on their overlay being on (or their search filter), so
  // they cost nothing on a search that doesn't care about water rights.
  // Run concurrently: they're independent, and the clip is the slowest
  // thing left in enrichment on an irrigation-heavy municipality.
  // Cleared every pass, not just when the filters run — otherwise a
  // count from an earlier filtered search would be appended to a later
  // unfiltered one.
  lastWaterFilterDropped = 0;
  if (wantsWaterRightsEnrichment()) {
    setCount(`${baseMsg} · Checking water-rights licences…`);
    await Promise.all([stampTileDrainage(rows), stampIrrigation(rows)]);
    if (searchSuperseded(gen)) return [];
    // Record it rather than only folding it into baseMsg: the sales-CSV
    // path overwrites the count line after enrichment returns, which
    // otherwise left "5 of 5 sales plotted" above a grid showing 3.
    lastWaterFilterDropped = dropSliverOnlyMatches(rows, parcelFc);
    if (lastWaterFilterDropped > 0) baseMsg = `${baseMsg} · ${waterFilterDropNote()}`;
  }

  // Attach the pre-baked dominant MASC soil rating for each parcel
  // (per-muni shard built by r/build_parcel_masc.R). Derive munis from
  // the result rows so multi-municipality sales imports receive the same
  // data as single-muni Property Searches. Urban-only munis may have no
  // shard; those rows remain blank without blocking the import.
  try {
    const mascMunis = [...new Set(
      rows.map((row) => row.parcel.properties?.Muni_Name_With_Typ).filter(Boolean),
    )];
    const dicts = await Promise.all(
      mascMunis.map((muni) => fetchParcelMascForMuni(muni).catch(() => null)),
    );
    if (searchSuperseded(gen)) return [];
    const byMuni = new Map();
    mascMunis.forEach((muni, i) => { if (dicts[i]) byMuni.set(muni, dicts[i]); });
    for (const row of rows) {
      const p = row.parcel.properties;
      const dict = p?.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
      const hit = (dict && p?.Roll_No_Txt) ? dict[p.Roll_No_Txt] : null;
      if (hit) {
        p._soilRating = mascRatingLabel(hit) || null;
        p._soilRatingCode = mascDisplayRating(hit) || null;
        p._soilQuarter = soilSourceLabel(hit);
      }
    }
  } catch (err) {
    console.warn('parcel-MASC enrichment failed (non-fatal):', err);
  }

  // Attach the pre-baked land-cover summary (farmland buckets) for each
  // parcel — per-muni shard built by r/build_landcover.R from the
  // mao-assembly Parquet. Only parcels over LAND_COVER_MIN_ACRES are in the shards, so
  // urban/residential rolls simply find no hit and stay undefined; the
  // popup + grid suppress the field on small parcels anyway.
  //
  // Munis are derived from the RESULT SET itself (each parcel carries
  // Muni_Name_With_Typ), NOT the single muni dropdown — so land cover
  // auto-loads for single-muni searches, a selected muni, AND imported
  // lists spanning several munis. Per-muni shards fetch in parallel and
  // cache. Each match is stamped with its _landCover fractions plus a
  // _lcColor for the Land Cover map overlay. Non-fatal throughout.
  try {
    const muniNames = [...new Set(
      rows.map((r) => r.parcel.properties?.Muni_Name_With_Typ).filter(Boolean),
    )];
    if (muniNames.length) {
      const dicts = await Promise.all(
        muniNames.map((m) => fetchLandCoverForMuni(m).catch(() => null)),
      );
      if (searchSuperseded(gen)) return [];
      const byMuni = new Map();
      muniNames.forEach((m, i) => { if (dicts[i]) byMuni.set(m, dicts[i]); });
      for (const row of rows) {
        const p = row.parcel.properties;
        const dict = p?.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
        const hit = (dict && p?.Roll_No_Txt) ? dict[p.Roll_No_Txt] : null;
        if (hit) {
          p._landCover = hit;
          const color = dominantBucket(hit)?.color;
          if (color) p._lcColor = color;
        }
      }
    }
  } catch (err) {
    console.warn('land-cover enrichment failed (non-fatal):', err);
  }

  await Promise.all([stampWaterInfluence(rows), stampFloodZones(rows), stampLandfacts(rows), stampMfNewbuild(rows), stampCondoDev(rows)]);
  if (searchSuperseded(gen)) return [];

  // Stamp the most-common assessment year into the Total Value column
  // header so users can tell which assessment cycle the dollar figure
  // is anchored to.
  updateAssessmentYearHeader(rows);

  renderTable(rows);
  setMapData(parcelFc, zoningFc, devPlanFc);
  // The rows carry their zone codes now; box the subject's in the legend.
  markZoningLegendSubject();
  // A search with no municipality chosen fetched only the zones touching
  // the parcels. If the Zoning / Dev Plan layer is already on (shaded or
  // labels, not the parcel-only selection mode), widen it to the results'
  // whole municipality, the same as toggling it on would (overlayMuniScope).
  if (!overlayLoadKey && $zoningToggle.getAttribute('aria-pressed') !== 'mixed') {
    refreshOverlayLayersForMuniChange();
  }
  setCount(baseMsg);
  return rows;
}

function attachLegalMetadata(parcelFc, legalMatches) {
  const byKey = new Map();
  for (const rec of legalMatches || []) {
    const key = legalRecordKey(rec);
    if (key && !byKey.has(key)) byKey.set(key, rec);
  }
  for (const feature of parcelFc.features || []) {
    const p = feature.properties || {};
    const rec = byKey.get(parcelLegalKey(p));
    if (!rec) continue;
    p._extrctPropId = rec.extrct_prop_id || null;
    p._legalDescription = rec.legal_description || null;
    p._legalDetail = rec.legal_detail || null;
    p._lot = rec.lot || null;
    p._block = rec.block || null;
    p._plan = rec.plan || null;
    // Condo plan + unit(s), from the detail's leading plan-unit pair. Units
    // are a comma string, not an array: feature properties cross to the map
    // as JSON and come back flattened.
    const condo = condoUnitOf(rec.legal_description, rec.legal_detail);
    p._condoPlan = condo ? condo.plan : null;
    p._condoUnits = condo ? condo.units.join(',') : null;
    p._certificatesOfTitle = rec.certificates_of_title || null;
    p._legalSourceUrl = rec.source_url || null;
  }
}

/**
 * Stamp one assessment-index record onto a feature's properties: latest-year
 * land / buildings / total, dominant class and tax status, and, for the few
 * rolls carrying more than one status, the per-status split as a
 * "STATUS=total;STATUS=total" string (feature properties cross to the map as
 * JSON, so a string survives where an array would be flattened).
 */
function stampAssessmentProps(props, rec) {
  props._asmtLand      = rec.land;
  props._asmtBuildings = rec.buildings;
  props._asmtTotal     = rec.total;
  props._asmtYear      = rec.year;
  props._asmtPctBldg   = rec.pctBuildings;
  props._asmtClass     = rec.class || '';
  props._asmtStatus    = rec.tax_status || '';
  props._asmtStatusSplit = (rec.statusSplit || []).map((x) => `${x.status}=${x.total}`).join(';');
}

/**
 * Stamp the latest-year assessment onto every feature of an FC. Prefetches
 * each municipality's shard in parallel first, so the per-parcel lookups are
 * in-memory. Used by the sales upload (with the vacant-land flag), Property
 * Search results and the Assessment Parcels fabric, so all three hovers can
 * show Land / Buildings / Total and tax status. Non-fatal throughout.
 */
async function stampAssessmentOnFc(fc, { vacantFlag = false } = {}) {
  const feats = fc?.features || [];
  const muniNos = new Set();
  for (const f of feats) {
    const key = parcelLegalKey(f.properties || {});
    if (key) muniNos.add(Number(key.split('|')[0]));
  }
  if (muniNos.size === 0) return;
  try { await prefetchAssessmentShards([...muniNos]); } catch { /* non-fatal */ }
  for (const f of feats) {
    const key = parcelLegalKey(f.properties || {});
    if (!key) continue;
    const [muniStr, rollStr] = key.split('|');
    const rec = await lookupAssessment({ muni_no: Number(muniStr), roll_no_txt: rollStr }).catch(() => null);
    if (!rec) continue;
    stampAssessmentProps(f.properties, rec);
    if (vacantFlag) f.properties._isVacantLand = isVacantLand(rec);
  }
}

/**
 * Convenience wrapper: build a parcelLegalKey list from any FC, look
 * up the matching legal-index records, and stamp them onto each
 * feature's properties via attachLegalMetadata. Used by the muni-
 * parcels load (so the Roll Layer hover/click popup can show the
 * legal description) and any future bulk-parcel enrichment caller.
 */
async function enrichFcWithLegals(fc) {
  // The fabric from the Roll Entry snapshot carries Muni_Name_With_Typ but no
  // "129 - RM OF GIMLI" Municipality field, and parcelLegalKey reads the
  // number off that field, so every key came back null and neither the legal
  // nor the assessment stamp ever reached the Assessment Parcels popup.
  // Fill it from the picker's name -> number table (2026-12-03).
  for (const f of fc?.features || []) {
    const p = f?.properties;
    if (!p || p.Municipality || !p.Muni_Name_With_Typ) continue;
    const no = muniNumbers.get(p.Muni_Name_With_Typ);
    if (Number.isFinite(no)) p.Municipality = `${no} - ${p.Muni_Name_With_Typ}`;
  }
  const keys = [];
  for (const f of fc?.features || []) {
    const k = parcelLegalKey(f?.properties || {});
    if (k) keys.push(k);
  }
  if (keys.length === 0) return;
  const recs = await lookupLegalRecordsByParcelKeys(keys);
  if (recs.length > 0) attachLegalMetadata(fc, recs);
  // Land / Buildings / Total and tax status for the Assessment Parcels
  // hover and click popup. Separate try: a missing assessment shard must
  // not undo the legal stamp above.
  try { await stampAssessmentOnFc(fc); } catch (err) {
    console.warn('Assessment stamp for parcel fabric failed (non-fatal):', err);
  }
}

// ---------- Map / overlay helpers ----------

function setMapData(parcelFc, zoningFc, devPlanFc, opts = {}) {
  // Render map FIRST, then stamp composition. The composition pass
  // does a joinTopNByArea against every loaded soil polygon (up to
  // ~3000 on a busy muni like St Clements) — running it synchronously
  // here used to block the map paint for several seconds and made the
  // overlay toggle feel like it was hanging. The parcel popup reads
  // `_soilComposition` lazily on click; deferring the stamp means the
  // map appears immediately and the composition section fills in
  // shortly after.
  // Drop culled sale rows before the per-parcel dedupe, not after. A parcel
  // that sold twice contributes two features here; unchecking ONE of those
  // sales must not remove the parcel while its other sale is still on the
  // grid. Filtering first and deduping second gives that for free: the
  // parcel survives as long as any of its sales is still checked.
  const selectedFc = deselectedSaleKeys.size === 0 ? parcelFc : {
    type: 'FeatureCollection',
    features: (parcelFc?.features || []).filter(
      (f) => !deselectedSaleKeys.has(saleRowKey(f?.properties)),
    ),
  };
  // Geometry is drawn once per parcel even when the result set carries
  // one feature per sale — see dedupeParcelFeaturesForMap().
  const mapFc = dedupeParcelFeaturesForMap(selectedFc);
  // Under an active as-of date the highlight must trace the parcel as it stood
  // THEN, not now — see asOfHighlight(). Applied here so both pushes a search
  // makes (the immediate one and the post-enrichment repush) get it.
  const asOf = asOfHighlight(mapFc);
  const asOfFc = asOf ? asOf.fc : mapFc;
  // Then withhold the boundary of any parcel this sale's own evidence says
  // changed after it sold — today's polygon there is a different piece of
  // land, so it becomes a pin instead. Runs AFTER the as-of swap on purpose:
  // a real historical boundary beats a pin, so a feature that pass redrew is
  // left alone (see shouldWithhold()).
  const withheld = withholdChangedGeometry(asOfFc, { centroid: parcelCentrePoint });
  const highlightFc = withheld.withheld ? withheld.fc : asOfFc;
  // Stashed for the search's status line, which is composed before this push
  // reports back. Null whenever no as-of date is in force.
  lastAsOfHighlight = asOf;
  lastWithheldGeometry = withheld;
  // Parcels on the map: offer the locator pins, one per group. Taken from
  // the HIGHLIGHT set, so an as-of boundary or a withheld one pins where it
  // is actually drawn, and a culled or filtered-out parcel takes its pin away.
  const pinFeats = (highlightFc.features || []).filter((f) => f?.geometry);
  pinFeatureCount = pinFeats.length;
  pinPoints = pinFeats.length === 1
    ? [parcelCentrePoint(pinFeats[0])].filter(Boolean)
    : clusterPinPoints(pinFeats);
  if ($pinLabel) $pinLabel.hidden = !pinPoints.length;
  updateMapOptionsRow();
  renderSalesCategoryLegend();
  mapReady.then(() => {
    showResults(map, highlightFc, opts);
    setParcelDimensionData(map, highlightFc.features || []);
    setParcelDimensionsVisible(map, dimsOn);
    setResultPin(map, pinOn ? pinPoints : null);
    setZoningData(map, zoningFc);
    setDevPlanData(map, devPlanFc);
    // Parcel-number callouts. The `_seq` values are assigned once per
    // new result set (runSearch / sales upload); here we just push the
    // current features' anchors and toggle visibility to match. Passing
    // a filtered subset shows only those parcels' (fixed) numbers, with
    // gaps — the number stays glued to the parcel, never renumbers.
    const numberable = (highlightFc.features?.length || 0) > 1;
    // Anchored off the HIGHLIGHT features so a callout's leader stays glued to
    // the outline actually drawn — an as-of boundary can sit well away from
    // today's centroid (Brandon 562264's moved ~120 m when it lost 8.4 acres).
    setParcelNumberData(map, highlightFc.features || []);
    setParcelNumbersVisible(map, numberingOn && numberable);
    // Re-assert the water overlay. Its layers are declared with
    // `visibility: 'none'` at style-build time, so any path that rebuilds the
    // style (a basemap switch, a re-run of the setup) silently resets them
    // while the button and `waterOverlayOn` still say the overlay is on —
    // observed as a status line reading "Water Influence on — 151 of 151
    // parcels coloured" over a map showing none of them. Re-applying on every
    // data push keeps the layer state and the UI state agreeing.
    setWaterInfluenceVisible(map, waterOverlayOn);
    // Same for the Changes highlight (Show / Filter), for the same reason.
    setChangesHighlightVisible(map, getChangesMode() !== 'off');
  });
  // Stamps run on the FULL set (every sale row), not the deduped map
  // set, so a repeat sale's extra rows carry soil data into the table
  // and the CSV export too.
  scheduleSoilCompositionStamp(parcelFc);
  // Stash the current result set so the Parcel Snapshots export can render
  // each parcel without re-querying. Covers both entry points the user
  // asked for: imported-list searches and sales-CSV uploads both funnel
  // their parcelFc through here.
  // Deduped: Parcel Snapshots renders one image per parcel, so a
  // repeat-sold parcel must not produce two identical captures.
  // Deliberately the UNSWAPPED set: the satellite snapshots and the evidence
  // exports are of today's parcel, and it is also what a Historical toggle
  // re-derives its as-of highlight from (see refreshAsOfHighlight).
  lastResultFc = mapFc;
  // Keep the SELECTED-ONLY zoning colouring tied to the parcels actually
  // on the map. Must come after lastResultFc is updated — it reads the new
  // set's zone codes — and is a no-op in every other overlay state.
  refreshZoningSelectionColoring();
  updateSnapshotButton();
}

// Track in-flight CLI/soil work so the toggle button + legend can
// reflect "still loading" even AFTER the synchronous toggle function
// returns. Without this the deferred composition stamp ran with no UI
// signal, so the button flipped back to its idle label while the
// spatial join was still chewing through the parcel set — making the
// page feel unresponsive for no obvious reason.
let cliPendingOps = 0;
function beginCliOp(label = 'Loading…') {
  cliPendingOps += 1;
  // Also mark the RESULTS status busy. The toggle button and legend below
  // already reflect this, but they are elsewhere on the page — someone
  // reading the counts under the table had no way to know the map was still
  // being rebuilt underneath them. 'Composing…' on a button means something
  // next to that button; under the counts it needs to name what is moving.
  beginResultsSettling(label === 'Composing…' ? 'Still adding soil data to the map…' : label);
  refreshCliLoadingIndicator(label);
}
function endCliOp() {
  cliPendingOps = Math.max(0, cliPendingOps - 1);
  endResultsSettling();
  refreshCliLoadingIndicator();
}
function refreshCliLoadingIndicator(busyLabel = 'Loading…') {
  const busy = cliPendingOps > 0;
  if ($cliToggle) {
    $cliToggle.classList.toggle('overlay-busy', busy);
    $cliToggle.disabled = busy;
    if (busy) {
      setOverlayBtnLabel($cliToggle, busyLabel);
    } else {
      setOverlayBtnLabel($cliToggle, cliButtonLabelFor(cliMode));
    }
  }
  if ($cliLegend) {
    $cliLegend.classList.toggle('legend-busy', busy);
  }
}

/**
 * Defer stampSoilCompositionOnParcels off the synchronous map-data
 * pipeline so the map paints before the join runs. After the stamp
 * lands, re-push the supplied parcel source so the click handler
 * reads the enriched `_soilComposition`. Uses requestIdleCallback
 * when available (browsers' idle slot — runs only when the main
 * thread is free); falls back to setTimeout(0) otherwise.
 *
 * Gated on soilStampWanted(), NOT on merely holding the soil FC.
 *
 * It used to be the latter, and the original reasoning was sound as far as
 * it went: once the polygons are loaded for a scope, every subsequent
 * search should stamp too, or the CLI / Soil Type columns go blank on the
 * next search for the same muni. That still holds — and it still happens,
 * because the Agricultural preset keeps its latch across searches.
 *
 * What the old test missed is the way OUT. `lastCliFc` is cleared only on a
 * muni change, so a single visit to the Agricultural preset committed every
 * later search in that municipality to the 30-60s join, with no way to stop
 * short of switching munis. Most appraisal work here is not agricultural, so
 * that was the common case paying for the rare one.
 *
 * `lastCliFc` being cleared on a muni change still matters: it is what stops
 * this stamping a parcel against some other municipality's soils.
 *
 * `repush` defaults to re-pushing through showResults (the search-
 * results parcel source); callers driving a different source (e.g.
 * the Roll Layer's muni-parcels source) pass their own re-push fn.
 */
/**
 * Is a parcel-level soil stamp actually wanted right now?
 *
 * Holding the soil FC is not the same as wanting every future search
 * re-joined against it — that was the old test, and it made the join
 * unstoppable short of changing municipality.
 *
 * Two requesters, either of which is a real request:
 *   - the Agricultural column preset, which shows CLI / Soil Type and puts
 *     the soil fields in the CSV export;
 *   - the CLI / Soil Productivity overlay, because with soil drawn on the
 *     map a parcel popup that cannot describe its soil is the odd one out.
 * Neither active means nobody is looking at soil, so the join is pure cost.
 */
function agSoilRequested() {
  return soilStampWantedForGrid || cliMode != null;
}

function soilStampWanted() {
  return agSoilRequested();
}

/**
 * The soil polygons to join a given parcel set against.
 *
 * Two suppliers, and which one answers is the whole point of the split:
 *
 *   - The OVERLAY, when it is on. It has already loaded whole
 *     municipalities because it paints across the RM, and that is a
 *     superset of anything these parcels need — so this costs nothing.
 *   - A PARCEL-SCOPED fetch otherwise. The grid columns only ever need
 *     soil where the result parcels are, and a farm-sales search touches
 *     a small fraction of a municipality's ground. Fetching whole munis
 *     to fill four columns was 55 MB per muni for a few hundred parcels.
 *
 * Deliberately does NOT write `lastCliFc` on the scoped path. That
 * variable is the overlay's whole-muni cache; letting a partial set
 * masquerade as it would paint soil in patches around the comps the next
 * time the overlay was switched on, with nothing to say why.
 *
 * Memoised on the parcel set, so the preset, a later search and an
 * export don't each refetch the same ground.
 */
let gridSoilFc = null;
let gridSoilKey = null;

function parcelSetKey(parcelFc) {
  const oids = (parcelFc?.features || [])
    .map((f) => f?.properties?.OBJECTID)
    .filter((v) => v != null)
    .sort((a, b) => a - b);
  return oids.length ? `${oids.length}:${oids[0]}:${oids[oids.length - 1]}` : '';
}

async function soilFcForParcels(parcelFc, { onProgress } = {}) {
  const key = parcelSetKey(parcelFc);
  if (key && key === gridSoilKey && gridSoilFc?.features?.length) return gridSoilFc;

  // Deliberately does NOT reuse the overlay's `lastCliFc`, and no longer
  // reuses the IDB municipal cache either. Both were true supersets and
  // both were tempting, and both are wrong here for the same two reasons:
  //
  //   Measurement. The overlay's fetch is display-simplified now (see
  //   fetchCliAgrForMuni). Simplified boundaries are fine to paint and
  //   wrong to measure, and a composition percentage quoted in an
  //   appraisal must come from the survey's own geometry.
  //
  //   Memory. Macdonald plus its five neighbours is 4,693 municipal soil
  //   polygons / ~1.58M vertices; the comps under 1,141 sales are a few
  //   hundred. joinTopNByAreaAsync structured-clones every overlay
  //   geometry into the worker, so handing it the municipal set was tens
  //   of megabytes of clone for polygons no parcel touches — which is
  //   where a big multi-municipality run was dying (Jason, 2026-09-22:
  //   "soil draws, then it dies").
  const fc = await fetchSoilSurveyForParcels(parcelFc, { onProgress });
  if (!fc) return null;
  // An incomplete set is not worth remembering: memoising it would pin the
  // gap in place for every later caller instead of letting a retry close it.
  if (!fc._failedBatches) {
    gridSoilFc = fc;
    gridSoilKey = key;
  }
  return fc;
}

function scheduleSoilCompositionStamp(parcelFc, { repush } = {}) {
  if (!soilStampWanted()) return;
  // Re-push whatever is on the map NOW — not the set captured when this was
  // scheduled.
  //
  // The stamp runs in an idle slot and the join can take twenty seconds on a
  // busy muni. That is plenty of time for the user to change a filter, and
  // pushing the captured `parcelFc` then silently puts the pre-filter set
  // back. Measured on the live site, Lac du Bonnet, ticking Exclude Nominal
  // Sales: the map correctly narrowed to 461 parcels at 6.2s, then jumped
  // back to 1,300 at 27.2s while the status line still read "1046 of 1302
  // sales shown (filtered)". It does not self-correct, and because the
  // re-push is `fit: false` the camera never moves, so nothing signals it.
  //
  // lastResultFc is written by setMapData on every push, so it IS the current
  // set. The stamp itself does not care which FC it is handed back — it
  // mutates each feature's properties in place, and a filtered set reuses the
  // same feature objects, so the enrichment is already on them either way.
  // All the re-push has to do is make the source re-read them.
  //
  // Re-push through the as-of swap AND the boundary withholding, on the same
  // terms setMapData uses. Either one omitted here is the same bug in a
  // different coat: a stamp landing while Historical is on would put today's
  // boundary back, and one landing after a withheld parcel became a pin would
  // hand it back the polygon that is not what sold.
  const defaultRepush = () => mapReady.then(() => {
    const fc = lastResultFc?.features?.length ? lastResultFc : parcelFc;
    const asOf = asOfHighlight(fc);
    const asOfFc = asOf ? asOf.fc : fc;
    const withheld = withholdChangedGeometry(asOfFc, { centroid: parcelCentrePoint });
    showResults(map, withheld.withheld ? withheld.fc : asOfFc, { fit: false });
  });
  const doRepush = repush || defaultRepush;
  beginCliOp('Composing…');
  const run = async () => {
    try {
      // Whole-muni when the overlay is on, parcel-scoped otherwise. The
      // fetch is what used to be "already loaded or nothing happens" —
      // with the scoped path a later search in a latched Agricultural
      // preset can fill its own columns without the overlay ever being on.
      const soilFc = await soilFcForParcels(parcelFc);
      if (!soilFc?.features?.length) return;
      await stampSoilCompositionOnParcels(parcelFc, soilFc);
      doRepush();
      // Re-render the results table so the CLI / Soil Type columns
      // pick up the freshly-stamped _soilComposition[0]. The cells
      // read dominantCliLabel / dominantSoilTypeLabel from each
      // parcel's properties at render time, and without this
      // refresh they'd show their initial empty state until the
      // next search.
      refreshResultsTableAfterCompositionStamp();
    } finally {
      endCliOp();
    }
  };
  if (typeof window !== 'undefined' && window.requestIdleCallback) {
    window.requestIdleCallback(run, { timeout: 2000 });
  } else {
    setTimeout(run, 0);
  }
}

/**
 * Re-renders the results table without resetting pagination so the
 * CLI / Soil Type columns reflect newly-stamped _soilComposition.
 * Safe to call at any point — no-op when currentRows is empty.
 * Defined here near scheduleSoilCompositionStamp so the call site is
 * obvious; both stamping paths (CLI overlay load and CLI mode swap)
 * funnel through this helper.
 */
/**
 * Fill in the dev-plan data a sales import deliberately skipped.
 *
 * handleSalesUpload defers the development-plan join because it cost
 * ~70 s of a ~100 s import — the layer's polygons are an order of
 * magnitude more complex than zoning's — and it isn't part of the sales
 * workflow. Turning on the Dev Plan Layer is the user asking for it, so
 * this runs the same joins enrichOverlays would have, stamps the rows,
 * and re-renders so the Dev Plan column, the Changes text, the popup
 * line and the CSV export all populate.
 *
 * Operates on csvFullRows (the unfiltered set) so rows currently hidden
 * by a filter are backfilled too — otherwise clearing a filter would
 * reveal rows that are still blank.
 */
async function backfillDevPlanColumns(devPlanFc) {
  const rows = csvFullRows || currentRows;
  if (!rows?.length || !devPlanFc?.features?.length) { devPlanDeferred = false; return; }
  const parcelFc = { type: 'FeatureCollection', features: rows.map((r) => r.parcel) };
  setCount(`${csvFullBaseMsg || ''} · Loading development plan…`.trim());
  try {
    const changedFc = filterFcForChanged(devPlanFc, isDevPlanChanged);
    const [top2, changes] = await Promise.all([
      joinTopNByAreaAsync(parcelFc, devPlanFc, 2),
      joinTopNByAreaAsync(parcelFc, changedFc, 3),
    ]);
    const changesTouch = touchOverlapJoin(parcelFc, changedFc, 3);
    for (const row of rows) {
      const oid = row.parcel?.properties?.OBJECTID;
      if (oid == null) continue;
      const dc = changes.get(oid);
      row.devPlan = top2.get(oid) || [];
      row.devPlanChanges = (dc && dc.length) ? dc : (changesTouch.get(oid) || []);
      // Changes text mixes zoning and dev-plan amendments, so it has to
      // be recomputed now that the dev-plan half exists.
      row.parcel.properties._changesText = formatChanges(row);
    }
    updatePdWebsiteButton(devPlanFc);
    devPlanDeferred = false;
    renderTable(currentRows, { resetPage: false });
    setCount(csvFullBaseMsg || '');
    // The stamp just changed, so a Changes = Filter grid has to be re-cut:
    // a sale amended only by its development plan joins the set now.
    if (getChangesMode() === 'filter') onChangesFilterToggle();
  } catch (err) {
    console.warn('dev-plan backfill failed', err);
    setCount(`${csvFullBaseMsg || ''} · Development plan failed to load: ${err.message}`.trim());
  }
}

function refreshResultsTableAfterCompositionStamp() {
  if (!currentRows || currentRows.length === 0) return;
  try { renderTable(currentRows, { resetPage: false }); }
  catch (err) { console.warn('table refresh after composition stamp failed', err); }
}

// NOTE: the Assessment Parcels overlay no longer pushes a fetched
// FeatureCollection at all — its fabric is the PMTiles archive, and the
// toggle is a filter change (see AUX_META.muniParcels). What went away
// with the push is the popup enrichment that rode on it: the legal
// description (enrichFcWithLegals) and the soil composition
// (scheduleSoilCompositionStamp) were stamped onto the fetched features,
// and a static tile cannot carry either. Both need to become lookups
// performed when a parcel is actually clicked — the legal index and the
// soil polygons are already module-cached, so it is one Map get per
// popup rather than a bulk pre-pass over the whole muni. Until that
// lands, the overlay popup shows Roll / Address / DU / land size but not
// Legal or Soil. The search-result popup is unaffected: it still runs on
// the GeoJSON 'parcels' source and keeps both.

/**
 * Toggle Zoning Layer / Dev Plan Layer visibility, lazy-fetching the
 * full-muni overlay polygons when the layer is being turned on with a
 * municipality selected and the currently-loaded muni doesn't match.
 *
 * Lets a user select a muni and click Zoning Layer (or Dev Plan Layer)
 * to see the entire muni's zoning without first running a parcel
 * search — the most natural workflow for "show me what zones exist
 * here". Searching afterwards still works the same; the in-memory
 * overlay FC stays valid for the same muni.
 *
 * Without a muni selected, the toggle uses whatever data the previous
 * search loaded; if there's nothing cached, it gently reverts and
 * nudges the user to pick a muni.
 */
/**
 * Load Manitoba Soil Survey/CLI polygons covering a sales or property-list
 * import's parcels and stamp the area-weighted top soil components onto
 * each one.
 *
 * Scoped to the PARCELS, not to their municipalities. This used to fan out
 * one whole-municipality fetch per represented muni — RM of Ritchot alone
 * is 2,715 polygons / 55 MB — to fill four columns for a few hundred
 * comps. The map overlay still loads whole municipalities when it is
 * switched on, because it paints across the RM; the grid never needed to.
 *
 * `munis` is now only used to name the scope in a failure message.
 *
 * Returns a structured completion result so callers can distinguish valid
 * zero-coverage from a failed fetch and avoid exporting silent blanks.
 */
async function enrichImportedSoilComposition(parcelFc, munis, generation, mode) {
  const emptyResult = {
    complete: false,
    superseded: false,
    failures: [],
    featureCount: 0,
  };
  if (!parcelFc?.features?.length) return emptyResult;
  const scopeLabel = Array.isArray(munis) && munis.length
    ? munis.join(', ')
    : 'the imported parcels';

  let soilFc;
  try {
    // Through soilFcForParcels rather than the raw fetch, so an import
    // reuses the overlay's in-memory or IDB-cached municipal soil when it
    // is there and only pays a scoped fetch when it isn't.
    soilFc = await soilFcForParcels(parcelFc);
  } catch (err) {
    console.warn('Imported soil enrichment failed:', err);
    return {
      ...emptyResult,
      failures: [{ muni: scopeLabel, message: err.message || String(err) }],
    };
  }

  const modeStillActive = () => mode === 'sales'
    ? document.body.classList.contains('sales-mode')
    : Array.isArray(listParcelKeys) && listParcelKeys.length > 0;
  if (generation !== salesEnrichmentGeneration || !modeStillActive()) {
    return { ...emptyResult, superseded: true };
  }
  if (!soilFc) return { ...emptyResult, complete: true };

  // A batch that failed its ID query leaves a hole in the soil set with no
  // outward sign — those parcels simply stamp as "no soil". That is the
  // silent blank the export guard exists to catch, so it counts as
  // incomplete even though features did come back for everything else.
  const failures = soilFc._failedBatches > 0
    ? [{
      muni: scopeLabel,
      message: `${soilFc._failedBatches} of ${soilFc._batchCount} parcel groups could not be queried`,
    }]
    : [];

  // soilFcForParcels has already memoised this for the grid (and
  // deliberately NOT as lastCliFc / cliLoadedFor — a parcel-shaped subset
  // masquerading as the overlay's municipal cache would paint soil in
  // patches around the comps the next time the overlay was turned on).
  await stampSoilCompositionOnParcels(parcelFc, soilFc);
  if (generation !== salesEnrichmentGeneration || !modeStillActive()) {
    return { ...emptyResult, superseded: true };
  }
  return {
    complete: failures.length === 0,
    superseded: false,
    failures,
    featureCount: soilFc.features.length,
  };
}

/** The distinct zone codes carried by the parcels currently on the map,
 *  sorted. Empty when the zoning join hasn't run for this result set. */
function resultZoneCodes() {
  return [...new Set(
    (lastResultFc?.features || [])
      .map((f) => f.properties?._zoneCode)
      .filter((c) => c != null && String(c).trim() !== ''))].sort();
}

/** Paint the parcels by zone code and rebuild the legend to match. The
 *  palette comes from the overlay's own builder, so parcel colours and
 *  legend swatches are one assignment rather than two that can drift. */
function paintZoningSelection(codes) {
  const pseudoFc = {
    type: 'FeatureCollection',
    features: codes.map((c) => ({ type: 'Feature', properties: { ZONE: c } })),
  };
  setParcelZoneColoring(map, buildZoneCodePaint(pseudoFc).matchPairs);
  rebuildZoningLegend(pseudoFc);
}

/**
 * Re-derive the SELECTED-ONLY zoning colouring for whatever is on the map
 * now. No-op unless the zoning toggle is actually in that state.
 *
 * Called from setMapData, so it fires twice per search and both firings
 * are wanted. The pre-enrichment call finds no `_zoneCode` yet and CLEARS
 * the colouring; the post-enrichment call repaints from the new parcels'
 * own codes.
 *
 * Without this the paint expression outlived the result set that built it:
 * a new search while the toggle sat in SELECTED-ONLY left the previous
 * search's `match` on parcel-fill, so every zone code absent from the old
 * palette fell through to the `#cccccc` fallback and the new parcels came
 * up grey (Jason, 2026-08-12). Clearing on the way through is the point —
 * a stale palette is worse than no palette, because grey reads as a real
 * answer rather than as "not loaded yet".
 */
function refreshZoningSelectionColoring() {
  if ($zoningToggle?.getAttribute('aria-pressed') !== 'mixed') return;
  const codes = resultZoneCodes();
  if (!codes.length) {
    setParcelZoneColoring(map, null);
    // The legend describes the colouring, so it goes with it — otherwise
    // it sits there listing the previous search's codes against parcels
    // that no longer carry any of them. rebuildZoningLegend renders its
    // own "no zoning data for this search" line on an empty set.
    rebuildZoningLegend(EMPTY_FC);
    return;
  }
  paintZoningSelection(codes);
}

async function toggleOverlay(which) {
  const btn = which === 'zoning' ? $zoningToggle : $devplanToggle;
  const label = which === 'zoning' ? 'Zoning' : 'Development plan';
  const wasActive = btn.classList.contains('active');
  const wasSelectedOnly = btn.getAttribute('aria-pressed') === 'mixed';
  // LABELS ONLY reads aria-pressed="true" like ALL (it is the same polygons,
  // and a shared link restores it as ALL), so data-mode tells them apart.
  const wasLabelsOnly = which === 'zoning' && wasActive && btn.dataset.mode === 'labels';

  // Zoning cycles through FOUR states, because the whole-municipality
  // fabric buries the parcels being analysed (Jason, 2026-08-11):
  //
  //   off -> ALL (whole muni, the long-standing behaviour)
  //       -> SELECTED ONLY (just the zones under the loaded parcels)
  //       -> LABELS ONLY (zone lines and codes, no shading; ported from
  //          the Winnipeg app, 2026-12-02)
  //       -> off
  //
  // 'mixed' is the codebase's existing convention for an overlay's
  // secondary mode (grid section/quarter, landcover, CLI) — see
  // lib/overlayToggle.js — so the button styling and the URL-state
  // writer already understand it. Dev plan keeps the plain on/off cycle:
  // its designations are broad by nature, so clipping them to parcels
  // hides the surrounding context that makes one readable.
  const triState = which === 'zoning';
  // SELECTED ONLY needs both a loaded selection AND zoning joined to it —
  // see nextOverlayToggleState for why that has to be decided before the
  // click is acted on rather than discovered partway through it.
  const canSelectOnly = triState
    && (lastResultFc?.features?.length || 0) > 0
    && resultZoneCodes().length > 0;
  const { visible, selectedOnly, labelsOnly, pressed } =
    nextOverlayToggleState({ triState, wasActive, wasSelectedOnly, canSelectOnly, wasLabelsOnly });
  setOverlayPressed(btn, pressed);
  if (which === 'zoning') btn.dataset.mode = labelsOnly ? 'labels' : 'shaded';

  await mapReady;

  if (!visible) {
    setOverlayBtnLabel(btn, label);
    applyOverlayVisibility(which, false);
    // Cycling OFF lands here, and the third click of the zoning cycle
    // arrives from the SELECTED-ONLY state — which paints the parcels
    // themselves with their zone colours rather than drawing polygons.
    // applyOverlayVisibility only hides the polygon layers, so without
    // this the parcels kept their zone colouring with the overlay
    // switched off, and no further click could clear it: the next cycle
    // goes off -> ALL, which repaints rather than resets (Jason,
    // 2026-08-12). Unconditional for zoning — restoring the plain
    // highlight fill when it is already the plain highlight fill is a
    // no-op, and that is cheaper than tracking which state we came from.
    if (which === 'zoning') setParcelZoneColoring(map, null);
    return;
  }

  // Determine the muni scope for the layer fetch. Sales-CSV mode
  // covers EVERY matched muni; outside sales mode it's the dropdown's
  // single value. The cache key is the joined muni list so a dropdown
  // change within sales mode doesn't trigger a refetch.
  const munis = overlayMuniScope();
  // Selected-only keys its cache on the parcel set, not the muni list —
  // filtering the table changes what "selected" means, and the layer has
  // to follow. Without the distinct prefix the two modes would share a
  // cache entry and the second click would show the first mode's data.
  const parcelCount = lastResultFc?.features?.length || 0;
  const loadKey = selectedOnly ? `sel:${munis.join('|')}:${parcelCount}` : munis.join('|');
  const loadedFor = which === 'zoning' ? zoningLayerLoadedFor : devPlanLayerLoadedFor;
  const cachedFc  = which === 'zoning' ? lastZoningFc        : lastDevPlanFc;
  const haveData  = (cachedFc?.features?.length || 0) > 0;
  // SELECTED ONLY colours the parcels themselves by their zoning code and
  // draws no zoning polygons at all. Fetching the polygons that intersect
  // the parcels (what this did first) shades whole blocks around them,
  // which is not "zoning for my selection" — and each parcel already
  // carries _zoneCode from the enrichment join, so the answer is on hand
  // with no request at all.
  if (selectedOnly && parcelCount > 0 && which === 'zoning') {
    // canSelectOnly already proved there are codes; this cannot be empty.
    const codes = resultZoneCodes();
    paintZoningSelection(codes);
    applyOverlayVisibility('zoning', false);  // no polygons in this state
    if ($zoningLegend) $zoningLegend.hidden = false;
    btn.disabled = false;
    setOverlayBtnLabel(btn, `${label} (selection)`);
    setCount(`Zoning shown on the ${parcelCount} selected parcel(s): ${codes.length} zone code(s).`);
    return;
  }
  // Leaving the selection state: parcels go back to the highlight fill.
  if (which === 'zoning') setParcelZoneColoring(map, null);

  const needFetch = (selectedOnly || munis.length > 0) && loadedFor !== loadKey;

  if (needFetch) {
    btn.disabled = true;
    setOverlayBtnLabel(btn, 'Loading…');
    try {
      // Two fetch shapes. SELECTED ONLY runs the per-parcel spatial
      // query (esriSpatialRelIntersects — a true intersection, so the
      // result is exactly the zones the parcels sit in). ALL does the
      // per-muni bulk fetch in parallel, so the user sees overlay
      // coverage across the entire sales-CSV upload rather than just
      // the dominant municipality's parcels.
      const fcs = selectedOnly
        ? [await (which === 'zoning'
            ? fetchZoningOverlap(lastResultFc)
            : fetchDevPlanOverlap(lastResultFc))]
        : await Promise.all(munis.map((m) => (
            which === 'zoning'
              ? fetchZoningOverlap(EMPTY_FC, { municipality: m })
              : fetchDevPlanOverlap(EMPTY_FC, { municipality: m })
          )));
      const merged = {
        type: 'FeatureCollection',
        features: fcs.flatMap((fc) => fc?.features || []),
      };
      if (which === 'zoning') {
        setZoningData(map, merged);
        lastZoningFc = merged;
        rebuildZoningLegend(merged);
        zoningLayerLoadedFor = loadKey;
      } else {
        setDevPlanData(map, merged);
        lastDevPlanFc = merged;
        devPlanLayerLoadedFor = loadKey;
        // Sales imports skip the dev-plan join entirely (see
        // handleSalesUpload). Turning the layer on is the user asking
        // for that data, so fill in the columns they were missing.
        if (devPlanDeferred) await backfillDevPlanColumns(merged);
      }
    } catch (err) {
      console.warn(`${label} fetch failed`, err);
      setOverlayPressed(btn, false);
      btn.disabled = false;
      setOverlayBtnLabel(btn, label);
      setCount(`Failed to load ${label}: ${err.message}`);
      return;
    }
    btn.disabled = false;
  } else if (!selectedOnly && munis.length === 0 && !haveData) {
    // No muni selected and nothing cached from a previous search —
    // revert the toggle and tell the user what to do.
    setOverlayPressed(btn, false);
    setOverlayBtnLabel(btn, label);
    setCount(`Select a municipality to load the ${label}.`);
    return;
  }

  // Name the mode on the button itself. Without it the two ON states are
  // distinguishable only by the pressed shade, which is not enough to
  // tell "no zoning here" from "zoning hidden outside the selection".
  setOverlayBtnLabel(btn, selectedOnly ? `${label} (selection)` : labelsOnly ? `${label} (labels)` : label);
  applyOverlayVisibility(which, true);
}

/**
 * The municipalities the Zoning / Dev Plan layers load in full: every
 * matched muni of a sales import, else the dropdown's muni, else the
 * municipalities of the current results. The last case is a roll or
 * address search run with "Any municipality": the search itself only
 * fetches the zones touching the parcels (fetchSpatialOverlap), so without
 * it the layer showed just the subject's own zone (roll 244340 in
 * St Clements showed CH alone, Jason 2026-12-08).
 */
function overlayMuniScope() {
  let raw = (csvMatchedMunis && csvMatchedMunis.length > 0)
    ? csvMatchedMunis.slice()
    : ($municipality.value ? [$municipality.value] : []);
  if (raw.length === 0) {
    raw = (lastResultFc?.features || [])
      .map((f) => String(f?.properties?.Muni_Name_With_Typ || '').trim());
  }
  return [...new Set(raw.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/** Apply the visible/hidden styling for the zoning or dev-plan overlay
 *  layers, including the floating zoning legend. Where that legend sits
 *  relative to the others is restackMapLegends()' job — this only decides
 *  whether it is on screen. */
function applyOverlayVisibility(which, visible) {
  if (which === 'zoning') {
    // LABELS ONLY: lines and codes without the wash, so no colour legend.
    const labelsOnly = visible && $zoningToggle?.dataset.mode === 'labels';
    setZoningVisible(map, visible, { labelsOnly });
    if ($zoningLegend) $zoningLegend.hidden = !visible || labelsOnly;
  } else {
    setDevPlanVisible(map, visible);
    // Mirror the Dev Plan Layer's visibility on the table so the
    // Dev-Plan Designation + DP By-law columns show only while the
    // overlay is on. CSS rule .devplan-only / .devplan-mode picks
    // it up.
    if ($resultsTable) $resultsTable.classList.toggle('devplan-mode', visible);
  }
}

/**
 * When the muni dropdown changes, refresh any currently-active Zoning
 * Layer / Dev Plan Layer to the new muni's polygons. Avoids the user
 * having to toggle off-then-on after picking a new muni. If the muni
 * is cleared, the layers are emptied.
 */
async function refreshOverlayLayersForMuniChange() {
  // Same dual-mode scope as toggleOverlay: sales-CSV mode covers every
  // matched muni; otherwise just the dropdown's value. The loadKey is
  // the joined muni list so a dropdown change inside sales mode is a
  // no-op (the multi-muni overlay stays loaded).
  const munis = overlayMuniScope();
  const loadKey = munis.join('|');
  await mapReady;

  if ($zoningToggle.classList.contains('active') && zoningLayerLoadedFor !== loadKey) {
    if (munis.length > 0) {
      try {
        const fcs = await Promise.all(munis.map((m) => (
          fetchZoningOverlap(EMPTY_FC, { municipality: m })
        )));
        const merged = {
          type: 'FeatureCollection',
          features: fcs.flatMap((fc) => fc?.features || []),
        };
        setZoningData(map, merged);
        lastZoningFc = merged;
        rebuildZoningLegend(merged);
        zoningLayerLoadedFor = loadKey;
      } catch (err) {
        console.warn('zoning layer refresh failed on muni change', err);
      }
    } else {
      setZoningData(map, EMPTY_FC);
      lastZoningFc = EMPTY_FC;
      rebuildZoningLegend(EMPTY_FC);
      zoningLayerLoadedFor = null;
    }
  }

  if ($devplanToggle.classList.contains('active') && devPlanLayerLoadedFor !== loadKey) {
    if (munis.length > 0) {
      try {
        const fcs = await Promise.all(munis.map((m) => (
          fetchDevPlanOverlap(EMPTY_FC, { municipality: m })
        )));
        const merged = {
          type: 'FeatureCollection',
          features: fcs.flatMap((fc) => fc?.features || []),
        };
        setDevPlanData(map, merged);
        lastDevPlanFc = merged;
        devPlanLayerLoadedFor = loadKey;
      } catch (err) {
        console.warn('dev-plan layer refresh failed on muni change', err);
      }
    } else {
      setDevPlanData(map, EMPTY_FC);
      lastDevPlanFc = EMPTY_FC;
      devPlanLayerLoadedFor = null;
    }
  }
}


/**
 * Toggle one of the province-wide auxiliary overlays:
 *   contam  — Manitoba Contaminated Sites Registry (CSV → coloured points)
 *   flow    — MHTIS Traffic Flow 2025 (FeatureServer polylines, AADT-coloured)
 *   highways — Manitoba Road Network 2023 (FeatureServer polylines)
 *   riskAreas — official MASC crop-insurance risk-area polygons
 *
 * These are lazily fetched on first activation and cached through the
 * shared localStorage cache. Loading the flow layer also opportunistically joins
 * AADT onto the already-loaded stations so the station popup can show
 * the segment AADT inline (and vice-versa: loading stations after flow
 * triggers the same join). Failures are non-fatal — the button reverts.
 */
const auxLoaded = { contam: false, stations: false, flow: false, highways: false, riskAreas: false, muniParcels: false, tileDrainage: false, tileNetwork: false, irrigation: false, priorOutlines: false };
auxLoaded.newPlans = false;
auxLoaded.dwellingUnits = false;
const auxData   = { contam: null, stations: null, flow: null, highways: null, riskAreas: null, muniParcels: null, tileDrainage: null, tileNetwork: null, irrigation: null, priorOutlines: null };
auxData.newPlans = null;
auxData.dwellingUnits = null;
// Tracks which muni's parcels are currently in the muni-parcels source so
// we know whether to refetch when the user switches munis.
let muniParcelsLoadedFor = null;

// ---------- Traffic counts on the Manitoba Highways popup ----------
//
// Clicking a highway should answer "how busy is this road?", not just name
// it. The counts live on a separate layer under a separate toggle (Traffic
// Flow), which is easy to miss — a road popup that says only "Government of
// Manitoba road network, current to 2023" reads like a statement ABOUT
// traffic and sends people looking for counts that aren't there.
//
// So the highways popup resolves the count itself, whether or not Traffic
// Flow is switched on. map.js asks; this owns the fetching and the cache.

/** The Traffic Flow FC, fetched at most once per session. */
let trafficFlowFcPromise = null;
function trafficFlowFc() {
  if (auxData.flow) return Promise.resolve(auxData.flow);
  if (!trafficFlowFcPromise) {
    // fetchFlowWithHistory, NOT the bare fetchTrafficFlow: this feeds the
    // Manitoba Highways popup, and the bare service columns would put a
    // different number there than the flow segment and the station dot on
    // the same road already show. Same slot as the Traffic Flow overlay's
    // own load, so whichever happens first serves both.
    trafficFlowFcPromise = fetchFlowWithHistory()
      .then((fc) => { auxData.flow = fc; return fc; })
      .catch((err) => {
        // Let a later click retry rather than caching the failure forever.
        trafficFlowFcPromise = null;
        throw err;
      });
  }
  return trafficFlowFcPromise;
}

// Manitoba Road Network RteType → the Traffic Flow layer's ROAD_IDENT.
// Only these two carry published volumes; access, service, winter roads,
// ramps and loops are counted, if at all, under a town station rather than
// a flow segment, so they correctly resolve to "no published count".
const RTE_TYPE_TO_ROAD_IDENT = {
  '-PTH': 'Provincial Trunk Highway',
  '-PR': 'Provincial Road',
};

/** Smallest distance in km from `pt` to any vertex of a Line/MultiLineString.
 *  Vertex-wise rather than true point-to-segment: MHTIS polylines are dense
 *  enough that the difference is far below the spacing between the candidate
 *  segments we're choosing among. Uses this module's own haversineKm, which
 *  is hoisted from further down the file. */
function minVertexDistanceKm(geometry, pt) {
  const parts = geometry?.type === 'MultiLineString' ? geometry.coordinates
              : geometry?.type === 'LineString' ? [geometry.coordinates]
              : [];
  let best = Infinity;
  for (const line of parts) {
    for (const [lng, lat] of line) {
      const d = haversineKm(pt, { lng, lat });
      if (d < best) best = d;
    }
  }
  return best;
}

// Beyond this, the nearest same-road segment is somewhere else entirely —
// a different stretch of the same highway tens of km away — and reporting
// its count as this road's would be worse than reporting nothing.
const HIGHWAY_AADT_MAX_KM = 3;

/**
 * AADT for the road the user clicked: nearest flow segment carrying the same
 * road number and class. Returns null when the road has no published volume,
 * when nothing matching sits within HIGHWAY_AADT_MAX_KM, or when the flow
 * layer can't be fetched.
 */
function findHighwayAadt(fc, props, lngLat) {
  const roadIdent = RTE_TYPE_TO_ROAD_IDENT[props?.RteType];
  const roadNo = Number(String(props?.CommonRoadName_004 ?? '').trim());
  if (!roadIdent || !Number.isFinite(roadNo)) return null;

  const pt = { lng: lngLat.lng, lat: lngLat.lat };
  let best = null;
  for (const f of fc?.features || []) {
    const p = f.properties;
    if (Number(p?.ROAD_NO) !== roadNo || p?.ROAD_IDENT !== roadIdent) continue;
    // The count joinFlowHistory() stamped, falling back to the service's own
    // columns for a station the reports don't carry — the same precedence
    // the segment's own paint, label and popup use.
    const aadt = Number(p?._aadt) > 0 ? Number(p._aadt) : currentAadt(p);
    if (aadt == null) continue;
    const year = p?._aadt != null ? Number(p._aadtYear) : currentAadtYear(p);
    const km = minVertexDistanceKm(f.geometry, pt);
    if (km > HIGHWAY_AADT_MAX_KM) continue;
    if (!best || km < best.km) {
      best = { km, aadt, year, stationNum: p.StationNum ?? null };
    }
  }
  return best;
}

async function highwayAadtAt(props, lngLat) {
  return findHighwayAadt(await trafficFlowFc(), props, lngLat);
}

/**
 * The same lookup, synchronously, for the hover popup.
 *
 * Hover must never await — the cursor has moved on by the time a fetch
 * resolves, and a "loading…" line that flickers under a moving pointer is
 * worse than no line. So this answers only from data already in hand, the
 * way the muni-parcels hover peeks rather than resolving.
 *
 * Three distinct answers, and the difference matters to what the popup says:
 *   undefined — not loaded yet, so we have not looked. Say nothing.
 *   null      — looked, and MHTIS publishes no count for this road.
 *   object    — the count.
 *
 * The first hover also primes the fetch, unawaited. It is memoised, so this
 * costs one request per session — the same one a click would make a moment
 * later — and every hover after it answers immediately.
 */
function highwayAadtPeek(props, lngLat) {
  if (!auxData.flow) {
    trafficFlowFc().catch(() => {});   // prime; failures retry on click
    return undefined;
  }
  return findHighwayAadt(auxData.flow, props, lngLat);
}

setMbHighwayAadtProvider(highwayAadtAt);
setMbHighwayAadtPeek(highwayAadtPeek);

/**
 * Label the AADT legend with the vintage it is actually showing.
 *
 * This layer is NOT one year, which is the thing the old hardcoded
 * "AADT (2019)" title concealed twice over. Measured 2026-09-10 across all
 * 2,067 segments, the year of each segment's CURRENT count breaks down as
 * 2024: 805, 2023: 663, 2019: 448, 2016: 100, and a tail of ~47 reaching
 * back to 1995 — station 77 on PTH 101 is still serving a 2004 count of
 * 16,650 as current. A third of the network is therefore five years stale
 * or worse, and for an appraisal that is a fact about the evidence, not a
 * detail to round away.
 *
 * So: the title says the counts are per-segment latest rather than naming
 * one year, the note under the swatches gives the real span, and the
 * per-segment year lives in the popup where a specific number can be
 * dated. (Those counts were for the layer retired 2026-09-23; its
 * replacement spreads 2025: 660, 2024: 695, 2023: 661, ~50 older to 1995.)
 */
function updateFlowLegendTitle(fc) {
  const el = document.getElementById('flow-legend-title');
  const note = document.getElementById('flow-legend-note');
  if (!el) return;
  let lo = Infinity;
  let hi = -Infinity;
  for (const f of fc?.features || []) {
    const p = f.properties;
    // Read the same stamped values the paint and labels use, so the legend
    // can never describe a vintage range the map isn't drawing.
    const aadt = Number(p?._aadt) > 0 ? Number(p._aadt) : currentAadt(p);
    if (aadt == null) continue;
    const y = p?._aadt != null ? Number(p._aadtYear) : currentAadtYear(p);
    if (!Number.isFinite(y) || y <= 1900) continue;
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  if (!Number.isFinite(lo)) {
    el.textContent = 'AADT';
    if (note) note.textContent = '';
    return;
  }
  el.textContent = 'AADT (latest per segment)';
  if (note) {
    // The map only prints the year from zoom 11, so say where to find it
    // rather than implying every label already carries one.
    note.textContent = lo === hi
      ? `All counts ${hi}. Click a segment for its details.`
      : `Counts date ${lo}–${hi}. Zoom in for the year on each label, or click a segment.`;
  }
}

/**
 * Traffic-count stations, with their published AADT series joined on.
 *
 * Two sources: the station POINTS come from the MHTIS FeatureServer, which
 * carries no counts at all; the COUNTS come from traffic-history.json, built
 * from the annual report PDFs by r/build_traffic_history.R. Neither is
 * useful alone — the layer sat unwired for exactly that reason — so the
 * fetch is the join.
 *
 * The history is the smaller and more likely to fail (it is our own build
 * artefact, not a live service), so a missing one degrades to plain dots
 * that say "no published counts" rather than failing the whole overlay.
 */
/**
 * Traffic Flow segments, with each segment's count taken from the published
 * report history rather than the service's own AADT columns.
 *
 * The two sources disagreed on 497 of 1,670 stations because the service
 * stops at 2024 and the reports carry 2025 for 604 of them — so a segment
 * and the station dot sitting on it showed different numbers for the same
 * road. See joinFlowHistory().
 */
async function fetchFlowWithHistory() {
  const [flow, history] = await Promise.all([
    fetchTrafficFlow(),
    fetchTrafficHistory().catch((err) => {
      console.warn('traffic history unavailable; flow falls back to service columns', err);
      return null;
    }),
  ]);
  return joinFlowHistory(flow, history);
}

async function fetchStationsWithHistory() {
  const [stations, history] = await Promise.all([
    fetchTrafficStations(),
    fetchTrafficHistory().catch((err) => {
      console.warn('traffic history unavailable; stations will show no counts', err);
      return null;
    }),
  ]);
  return joinTrafficHistory(stations, history);
}

const AUX_META = {
  contam:      { btn: () => $contamToggle,      on: 'Environmental sites', off: 'Environmental sites', busy: 'Loading…',
                 fetch: () => fetchContaminatedSites(),       setData: (m, fc) => setContamData(m, fc),      setVis: setContamVisible },
  // Label matches index.html's casing exactly, so the button doesn't
  // silently re-case itself on first click the way its neighbours do.
  stations:    { btn: () => $stationsToggle,    on: 'Traffic Counts', off: 'Traffic Counts', busy: 'Loading…',
                 fetch: () => fetchStationsWithHistory(),
                 setData: (m, fc) => setTrafficData(m, fc),
                 setVis: setTrafficVisible },
  flow:        { btn: () => $flowToggle,        on: 'Traffic flow', off: 'Traffic flow', busy: 'Loading…',
                 fetch: () => fetchFlowWithHistory(),
                 setData: (m, fc) => { setTrafficFlowData(m, fc); updateFlowLegendTitle(fc); },
                 setVis: setTrafficFlowVisible },
  highways:    { btn: () => $highwaysToggle,    on: 'Manitoba Highways', off: 'Manitoba Highways', busy: 'Loading…',
                 fetch: () => fetchManitobaHighways(),         setData: (m, fc) => setMbHighwaysData(m, fc), setVis: setMbHighwaysVisible },
  riskAreas:   { btn: () => $riskAreaToggle,    on: 'MASC risk areas', off: 'MASC risk areas', busy: 'Loading…',
                 fetch: () => fetchMascRiskAreas(),            setData: (m, fc) => setMascRiskAreasData(m, fc), setVis: setMascRiskAreasVisible },
  // MLS area boundaries, a static same-origin file (lib/mlsAreas.js).
  mlsAreas:    { btn: () => $mlsToggle,          on: 'MLS Areas', off: 'MLS Areas', busy: 'Loading…',
                 fetch: () => fetchMlsAreas(),                 setData: (m, fc) => setMlsAreasData(m, fc), setVis: setMlsAreasVisible },
  // Unit labels (lib/unitLabels.js): Esri Canada vector tiles already wired
  // as a hidden source, so like muniParcels there is nothing to fetch.
  unitLabels:  { btn: () => $unitLabelsToggle,   on: 'Unit Labels', off: 'Unit Labels', busy: 'Loading…',
                 fetch: async () => null,                      setData: () => {}, setVis: setUnitLabelsVisible },
  // Special Planning Area outline (CentrePort, M.R. 48/2016), a static
  // same-origin file (lib/specialPlanningAreas.js), plus CentrePort's City
  // of Winnipeg part in teal. Their legend rows ride along.
  spa:         { btn: () => $spaToggle,          on: 'CentrePort SPA', off: 'CentrePort SPA', busy: 'Loading…',
                 fetch: async () => {
                   const [spa, wpg] = await Promise.all([fetchSpecialPlanningAreas(), fetchWinnipegCentrePort()]);
                   return { spa, wpg };
                 },
                 setData: (m, d) => setSpaData(m, d.spa, d.wpg),
                 setVis: (m, v) => { setSpaVisible(m, v); if ($spaLegend) $spaLegend.hidden = !v; } },
  // Dwelling Units (lib/dwellingUnits.js): counts baked into the parcel
  // tiles, so nothing to fetch, but an archive built before the layer
  // existed has no `parcels-du` and would draw an empty map. Ask it first;
  // toggleAuxOverlay's catch reverts the button and says why.
  dwellingUnits: { btn: () => $dwellingUnitsToggle, on: 'Dwelling Units', off: 'Dwelling Units', busy: 'Loading…',
                 fetch: async () => {
                   const probe = await parcelTilesHaveLayer(parcelTilesUrl(), DU_SOURCE_LAYER);
                   if (!probe.ok) throw new Error(`parcel tiles unavailable at ${parcelTilesUrl()} — ${probe.reason}`);
                   if (!probe.has) throw new Error('the parcel tiles on this site were built before the layer was added; it appears after the next monthly tile build');
                   return null;
                 },
                 setData: () => {},
                 setVis: setDwellingUnitsVisible },
  // New Plans (lib/newPlans.js): a static same-origin file, fetched once and
  // stamped with age bins; the Seen / Lots / Other controls filter it in
  // place (applyNewPlans), so setData ignores the collection it is handed.
  newPlans:    { btn: () => $newPlansToggle,     on: 'New Plans', off: 'New Plans', busy: 'Loading…',
                 fetch: async () => withAgeBins(await fetchNewPlans(), toIsoDay(new Date())),
                 setData: () => applyNewPlans(),
                 setVis: (m, v) => { setNewPlansVisible(m, v); renderNewPlansLegend(v); } },
  // Assessment Parcels is the one overlay with nothing to fetch. Its fabric
  // is the province-wide PMTiles archive, already on the map as a vector
  // source that MapLibre range-requests per viewport, so turning the layer
  // on is a filter change — see setMuniParcelsScope in map.js. This used to
  // page ~17k features out of the live FeatureServer (or pull a 5-12 MB
  // GeoJSON shard), parse it on the main thread and clone it into the
  // MapLibre worker, which is what made a big RM take seconds to appear.
  muniParcels: { btn: () => $muniParcelsToggle, on: 'Assessment Parcels', off: 'Assessment Parcels', busy: 'Loading…',
                 // Nothing to fetch, but the archive still has to BE there.
                 // A missing one renders an empty layer that looks exactly
                 // like a municipality with no parcels, so probe once and
                 // fail loudly instead. toggleAuxOverlay's catch reverts the
                 // button; the muniParcels branch there surfaces the reason.
                 fetch: async () => {
                   const probe = await probeParcelTiles();
                   if (!probe.ok) {
                     throw new Error(`parcel tiles unavailable at ${parcelTilesUrl()} — ${probe.reason}`);
                   }
                   return null;
                 },
                 setData: () => setMuniParcelsScope(map, scopedOverlayMunis()),
                 setVis: setMuniParcelsVisible },
  // WALLAS. Tile drainage is province-wide and cached, so it loads once
  // and stays; the tile network is viewport-scoped and refetches on map
  // idle (see refreshTileNetworkForViewport).
  tileDrainage: { btn: () => $tileToggle, on: 'Tile Drainage', off: 'Tile Drainage', busy: 'Loading…',
                 fetch: () => fetchTileDrainageAreas(),
                 setData: (m, fc) => setTileDrainageData(m, fc), setVis: setTileDrainageVisible },
  tileNetwork: { btn: () => $tileNetworkToggle, on: 'Tile Lines & Outlets', off: 'Tile Lines & Outlets', busy: 'Loading…',
                 fetch: () => fetchTileNetworkForViewport(),
                 setData: (m, data) => setTileNetworkData(m, data), setVis: setTileNetworkVisible },
  irrigation:  { btn: () => $irrigationToggle, on: 'Irrigation Licences', off: 'Irrigation Licences', busy: 'Loading…',
                 fetch: () => fetchIrrigationLicences(),
                 setData: (m, fc) => setIrrigationData(m, fc), setVis: setIrrigationVisible },
  // Parcel change history: superseded outlines in the result municipalities.
  // Scoped to the results, so turning it on re-scopes if the search changed
  // since it last loaded (refreshPriorOutlinesForResults).
  priorOutlines: { btn: () => $priorOutlinesToggle, on: 'Prior outlines', off: 'Prior outlines', busy: 'Loading…',
                 fetch: () => fetchPriorOutlinesForResults(),
                 setData: (m, fc) => setPriorOutlinesData(m, fc),
                 setVis: (m, v) => { setPriorOutlinesVisible(m, v); if (v) refreshPriorOutlinesForResults(); } },
};

// ---------- New Plans ----------
// What the overlay draws after its three filters. `straddling` counts plans
// whose window crosses the Seen cutoff (kept whole: dated to a window, not a day).
function newPlansShown() {
  const all = auxData.newPlans;
  if (!all) return { shown: null, straddling: 0 };
  const days = Number($newPlansSince?.value);
  const cutoff = Number.isFinite(days) && days > 0 ? daysBefore(toIsoDay(new Date()), days) : null;
  const { fc, straddling } = filterByCutoff(filterByKind(all, !!$newPlansOthers?.checked), cutoff);
  return { shown: filterByLots(fc, $newPlansLotsMin?.value, $newPlansLotsMax?.value), straddling };
}

function applyNewPlans() {
  const { shown } = newPlansShown();
  if (!shown || !map) return;
  setNewPlansData(map, shown);
  renderNewPlansLegend();
}

function onNewPlansFilterChange() {
  // A typed bound that is not a whole number 1..9999 means "no limit": clear
  // it so the box shows what is applied.
  for (const el of [$newPlansLotsMin, $newPlansLotsMax]) {
    if (el && el.value !== '' && cleanLotBound(el.value) == null) el.value = '';
  }
  if (auxLoaded.newPlans) applyNewPlans();
}

function renderNewPlansLegend(visible = auxOverlayOn('newPlans')) {
  if (!$newPlansLegend) return;
  const { shown, straddling } = newPlansShown();
  $newPlansLegend.hidden = !visible || !shown;
  if ($newPlansLegend.hidden) return;
  const ul = $newPlansLegend.querySelector('ul');
  const rows = newPlanLegendRows(shown).map((r) => {
    const li = document.createElement('li');
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = r.color;
    li.appendChild(swatch);
    li.appendChild(document.createTextNode(`${r.label} (${r.count})`));
    return li;
  });
  if (!rows.length) {
    const li = document.createElement('li');
    li.textContent = 'Nothing matches the Seen and Lots filters';
    rows.push(li);
  }
  ul.replaceChildren(...rows);
  const meta = auxData.newPlans?._meta || {};
  $newPlansLegend.title = `Parcel map compared from ${meta.first_snapshot || '?'} to ${meta.last_snapshot || '?'}.`
    + (straddling ? ` ${straddling} shown plan${straddling === 1 ? '' : 's'} appeared in a window that crosses the Seen cutoff.` : '');
}

// ---------- Flood zones ----------
// The five groups are the same aux overlay five times over — a static
// same-origin GeoJSON fetched once, pushed into its own source, shown or
// hidden — so their registry entries are generated rather than written out.
// Anything that differs between them (label, file, palette, layer ids)
// already lives in FLOOD_GROUPS.
//
// The `flood:` prefix keeps the keys from colliding with a future plain
// `flood` entry and makes the legend hook below a one-line test.

/** Registry key for a flood group: 'dfa' -> 'flood:dfa'. */
function floodAuxKey(groupKey) { return `flood:${groupKey}`; }

for (const g of FLOOD_GROUPS) {
  const key = floodAuxKey(g.key);
  auxLoaded[key] = false;
  auxData[key] = null;
  AUX_META[key] = {
    btn: () => $floodToggles.get(g.key),
    on: g.label,
    off: g.label,
    busy: 'Loading…',
    fetch: () => fetchFloodOverlay(g.key),
    setData: (m, fc) => setFloodData(m, g.key, fc),
    setVis: (m, visible) => setFloodVisible(m, g.key, visible),
  };
}

/**
 * Redraw the flood legend from whichever groups are currently on.
 *
 * Only active groups are listed: all five at once is nine rows, taller than
 * the map is worth giving up, and a legend entry for a layer that isn't
 * drawn invites the reader to look for something that isn't there.
 *
 * Each row carries its legal character ("Statutory", "Observed") because
 * the colours alone would suggest these are five flavours of the same
 * thing. They are not — see lib/flood.js.
 */
function renderFloodLegend() {
  if (!$floodLegend) return;
  const zones = FLOOD_GROUPS
    .filter((g) => $floodToggles.get(g.key)?.classList.contains('active'))
    .flatMap((g) => g.zones);
  if (zones.length === 0) {
    $floodLegend.hidden = true;
    $floodLegend.innerHTML = '';
    return;
  }
  const rows = zones.map((z) => {
    const li = document.createElement('li');
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = z.color;
    li.appendChild(swatch);
    li.appendChild(document.createTextNode(`${z.short} — ${z.kind.toLowerCase()}`));
    return li;
  });
  $floodLegend.replaceChildren();
  const title = document.createElement('strong');
  title.textContent = 'Flood zones';
  const ul = document.createElement('ul');
  ul.replaceChildren(...rows);
  $floodLegend.appendChild(title);
  $floodLegend.appendChild(ul);
  $floodLegend.hidden = false;
}

// ---------- Tile network (viewport-scoped) ----------
// 85,000 tile lines exist province-wide, so this layer only ever holds
// what's on screen. The upstream service draws these from ~1:100,000 in;
// below that zoom a fetch would return thousands of features that render
// as an unreadable smear, so we skip it and leave the source empty.
const TILE_NETWORK_MIN_ZOOM = 11;

function fetchTileNetworkForViewport() {
  if (!map || map.getZoom() < TILE_NETWORK_MIN_ZOOM) {
    return Promise.resolve({
      lines: { type: 'FeatureCollection', features: [] },
      outlets: { type: 'FeatureCollection', features: [] },
    });
  }
  const b = map.getBounds();
  return fetchTileNetwork([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
}

/**
 * Refetch the tile network for the current viewport. Wired to map idle,
 * so it fires after a pan/zoom settles rather than during it.
 *
 * `tileNetworkSeq` guards against out-of-order responses: a slow fetch
 * for a view the user has already panned away from must not overwrite a
 * newer one that landed first.
 */
let tileNetworkSeq = 0;
let tileNetworkLastKey = null;

/** Identity of the current view for tile-network purposes. `idle` fires
 *  on plenty of things that aren't a viewport change — a source finishing
 *  its load, a style repaint, a popup opening — so rounding the bounds to
 *  ~100 m collapses those into one key and we only hit the service when
 *  the user has actually moved. */
function tileNetworkViewportKey() {
  const b = map.getBounds();
  const zoomBand = map.getZoom() < TILE_NETWORK_MIN_ZOOM ? 'out' : 'in';
  return `${[b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((v) => v.toFixed(3)).join(',')}@${zoomBand}`;
}

async function refreshTileNetworkForViewport() {
  if (!$tileNetworkToggle?.classList.contains('active')) return;
  const key = tileNetworkViewportKey();
  if (key === tileNetworkLastKey) return;
  tileNetworkLastKey = key;
  const seq = ++tileNetworkSeq;
  try {
    const data = await fetchTileNetworkForViewport();
    if (seq !== tileNetworkSeq) return;
    auxData.tileNetwork = data;
    setTileNetworkData(map, data);
  } catch (err) {
    console.warn('tile network viewport refresh failed', err);
    // Clear the key so the next idle retries rather than treating the
    // failed view as already fetched.
    tileNetworkLastKey = null;
  }
}

// ---------- Assessment Parcels popup resolver ----------
//
// The overlay's fabric is a vector-tile archive carrying only OBJECTID,
// Muni_Name_With_Typ and Roll_No_Txt; everything else the popup shows is
// resolved by OBJECTID on click. The logic lives in lib/muniParcelRecords.js
// so it can be tested without the network; this just supplies the app's
// real data access.
const muniParcelPopupResolver = createMuniParcelResolver({
  fetchFabric: (muniName) => fetchAllParcelsInMunicipality(muniName),
  enrichLegals: (fc) => enrichFcWithLegals(fc),
  // Zoning for one clicked parcel, when the zoning overlay is off and the
  // popup therefore has nothing to read off a rendered layer.
  //
  // Two steps because ArcGIS spatial queries here take an ENVELOPE: the
  // parcel's bbox can overlap neighbouring zones, so the query is a coarse
  // filter and the point-in-polygon test picks the zone actually under the
  // click. Falls back to the first result when the click lands in a gap
  // (rounding at a shared boundary), which beats showing nothing.
  fetchZoningAt: async (feature, lngLat) => {
    const fc = await fetchZoningOverlap({ type: 'FeatureCollection', features: [feature] });
    const zones = fc?.features || [];
    if (!zones.length) return null;
    const hit = zones.find((z) => {
      try { return booleanPointInPolygon(lngLat, z); } catch { return false; }
    });
    return (hit || zones[0]).properties || null;
  },
  // Prefer a fabric an overlay already loaded and stamped — land-cover and
  // soil-composition mutate those properties in place, so reusing them is
  // how _lcColor and _soilComposition reach the popup.
  getLoadedFabric: () => auxData.muniParcels,
  onWarn: (msg, err) => console.warn(`${msg} (non-fatal):`, err),
});

// Soil composition for ONE clicked Assessment Parcel, on demand.
//
// The fabric is a vector-tile archive, so nothing can be pre-stamped on it
// (see the NOTE above toggleOverlay). Instead the click resolves the parcel's
// full feature — geometry included, because the tile polygon under the
// cursor is clipped at tile edges — and runs the same worker join +
// rollup the search-result stamp uses (stampSoilCompositionOnParcels,
// top 3 + "Other"), against the soil polygons the CLI / Soil Type overlay
// has loaded for the municipality. Gated on that overlay being ON: with no
// soil drawn there is nothing to join against and nothing the user asked
// to see. Cached per parcel until the loaded soil set changes (a muni
// switch), so re-clicking is free.
//
// Returns undefined when not wanted, null when the survey has no polygon
// over the parcel, else the composition rows.
/**
 * What a cached per-parcel soil composition belongs to.
 *
 * A composition is measured against the survey for one municipality scope;
 * change the scope and a cached answer may be from ground the user has left.
 * Municipality is the granularity that matters — the parcel itself does not
 * move — so the scope key is the painted municipality list.
 */
function cliCompositionScopeKey() {
  return soilPaintMunis().join('|');
}

const soilCompositionByParcel = new Map();
// Soil is available whenever the overlay is on. This used to also require
// lastCliFc to hold features, because the overlay's own municipal fetch was
// what made a composition possible. The paint comes from tiles now and
// lastCliFc is never populated, so keeping that clause would have left this
// false forever — the popup would quietly stop showing soil with the overlay
// plainly on. The composition itself is fetched per clicked parcel below.
muniParcelPopupResolver.soilWanted = () => cliMode != null;
// Synchronous peek for the hover tooltip: undefined when not wanted
// (overlay off), { composition } when this parcel has been composed against
// the CURRENT soil set, null when it has not — the hover then shows a
// placeholder and schedules the join once the cursor rests.
muniParcelPopupResolver.peekSoilComposition = (props) => {
  if (!muniParcelPopupResolver.soilWanted()) return undefined;
  const key = recordKey(props);
  const cached = key ? soilCompositionByParcel.get(key) : null;
  return cached && cached.scope === cliCompositionScopeKey() ? cached.soil : null;
};
// Resolves to `{ composition, cliRollup }` (either may be null when the
// survey has nothing here), or undefined when not wanted.
muniParcelPopupResolver.resolveSoilComposition = async (props) => {
  if (!muniParcelPopupResolver.soilWanted()) return undefined;
  const key = recordKey(props);
  const cached = key ? soilCompositionByParcel.get(key) : null;
  if (cached && cached.scope === cliCompositionScopeKey()) return cached.soil;
  const feature = await muniParcelPopupResolver.resolveFeature?.(props);
  if (!feature?.geometry) return { composition: null, cliRollup: null };
  // Measured against survey geometry for THIS parcel, not against the
  // overlay's display-simplified municipal set — a popup that reports
  // "62% Red River clay" is a measurement like any other. One clicked
  // parcel is one small scoped fetch. The cache still keys on lastCliFc
  // because that is what a muni change replaces, and it is the signal
  // that a cached composition belongs to a scope the user has left.
  const soilFc = await soilFcForParcels({ type: 'FeatureCollection', features: [feature] });
  if (!soilFc?.features?.length) return { composition: null, cliRollup: null };
  applyCliColorsTo(soilFc);
  // The stamp mutates feature.properties in place; the fabric feature is
  // cached by the resolver, so the result stays on it too.
  await stampSoilCompositionOnParcels({ type: 'FeatureCollection', features: [feature] }, soilFc);
  const soil = {
    composition: feature.properties._soilComposition ?? null,
    cliRollup: feature.properties._cliRollup ?? null,
  };
  // Keyed on the SCOPE the composition was measured for, not on the set that
  // measured it. It has to be something that changes exactly when the answer
  // would — a municipality change — and storing the scoped set itself would
  // never match the read above, so every hover would silently refetch and
  // rejoin. This was lastCliFc until the paint moved to tiles and that stopped
  // being populated.
  if (key) soilCompositionByParcel.set(key, { scope: cliCompositionScopeKey(), soil });
  return soil;
};

// Installed at module scope, immediately after the const it needs — the
// map's click handler reads it through a module variable in map.js, so it
// only has to be in place before the first click, not before initMap.
setMuniParcelResolver(muniParcelPopupResolver);

/** Fetch the Roll Layer's parcel fabric, scoped to either import
 *  workflow's matched-muni list or the dropdown's single muni.
 *  Per-muni fetches run in parallel and merge into one FC — same
 *  pattern as the MASC/CLI/Grid/Zoning/DevPlan overlays. Returns an
 *  empty FC when nothing is in scope (toggleAuxOverlay catches that
 *  upstream via the disabled-button gate). */
async function fetchMuniParcelsForCurrentScope() {
  const munis = scopedOverlayMunis();
  if (munis.length === 0) {
    return { type: 'FeatureCollection', features: [] };
  }
  const fcs = await Promise.all(munis.map((m) => fetchAllParcelsInMunicipality(m)));
  return {
    type: 'FeatureCollection',
    features: fcs.flatMap((fc) => fc?.features || []),
  };
}

/** Resolve the muni-parcels loadKey for the current scope. Mirrors
 *  the joined-list pattern the other overlay toggles use so a
 *  dropdown change inside either import mode doesn't trigger a
 *  refetch. Empty scope collapses to '' — the falsy "never loaded"
 *  sentinel the reset below compares against. */
function muniParcelsLoadKey() {
  return scopedOverlayMunis().join('|');
}

/**
 * Enable / disable the Muni Parcels toggle based on whether a muni is
 * selected. When the muni changes, force a clean refetch the next time
 * the user toggles the layer on (the previous muni's parcels stay in the
 * map source until then so a no-op change doesn't blank the overlay).
 */
function resetMuniParcelsToggle() {
  // Button enabled when a muni is selected OR either import workflow
  // (sales CSV, property list) has resolved a multi-muni scope. The
  // fabric fetch is one request per muni, so a wide import stays a
  // deliberate click — nothing here auto-toggles the layer on.
  const inScope = scopedOverlayMunis().length > 0;
  $muniParcelsToggle.disabled = !inScope;
  // Historical compare is single-muni: enable only when a muni is picked.
  // If the muni changed while historical is on, drop it (it's another muni).
  if ($historicalToggle) {
    $historicalToggle.disabled = !$municipality.value;
    if (historicalActive && historicalLoadedMuni && historicalLoadedMuni !== $municipality.value) {
      deactivateHistorical();
    }
  }
  // If the scope changed (different dropdown muni, or sales mode just
  // ended), mark the layer as needing a refetch and turn it off so we
  // don't keep showing another scope's parcels on screen. Inside sales
  // mode the loadKey is the joined matched-muni list, so a dropdown
  // change while sales mode is active is a no-op.
  const desiredKey = muniParcelsLoadKey();
  if (muniParcelsLoadedFor && muniParcelsLoadedFor !== desiredKey) {
    auxLoaded.muniParcels = false;
    muniParcelsLoadedFor = null;
    if ($muniParcelsToggle.classList.contains('active')) {
      setOverlayPressed($muniParcelsToggle, false);
      setOverlayBtnLabel($muniParcelsToggle, 'Assessment Parcels');
      mapReady.then(() => setMuniParcelsVisible(map, false));
    }
  }
}

// ---------- Parcel change history (weekly) ----------
//
// Two consumers of mb-parcel-history/changes/ (lib/parcelHistory.js):
//   1. stampSaleHistory — every loaded sale gets an "Outline at sale" verdict,
//      and a sale whose parcel was an EARLIER outline gets that outline drawn
//      dashed on the map (sale-prior-outlines). This is the point of the
//      history: matching a sale to the parcel as it was on the sale date.
//   2. The "Prior outlines" overlay — every superseded outline in the
//      municipalities of the current results, for context.
//
// "No claim" is kept distinct from "unchanged" throughout: if the index or a
// listed muni's shard fails to load, the affected sales get no verdict at
// all rather than a "Same as today" nobody checked.

const SALE_HISTORY_BUDGET_MS = 8000;

async function stampSaleHistory(parcelFc) {
  const feats = parcelFc?.features || [];
  const outlines = [];
  let expired = false;
  const work = (async () => {
    const index = await fetchChangeIndex();
    if (!index || expired) return;              // history unavailable: no claim
    setPriorOutlineIndex(index);
    const munis = new Set();
    for (const f of feats) {
      const n = muniNoFromProps(f.properties || {});
      if (n != null) munis.add(n);
    }
    const shards = new Map(await Promise.all(
      [...munis].map(async (n) => [n, await fetchChangeShard(n).catch(() => null)])));
    if (expired) return;
    for (const f of feats) {
      const p = f.properties || {};
      const n = muniNoFromProps(p);
      if (n == null) continue;
      // An approximate pin has no outline to compare: no claim (the row's
      // own "not on the parcel map" tag already says what it is).
      if (p._unmapped) continue;
      const shard = shards.get(n);
      // Listed in the index but the shard did not arrive: no claim. Not
      // listed: the muni has no recorded change, so every roll is current.
      if (index.munis?.[String(n)] && !shard) continue;
      const m = matchSaleToHistory(shard?.rolls || {}, p.Roll_No_Txt, toIsoDay(parseSaleDate(p._saleDate)), index);
      const label = historyLabel(m);
      if (!label) continue;
      p._histState = m.state;
      p._histLabel = label;
      p._histRank  = historyRank(m);
      p._histMatch = JSON.stringify(m);
      p._histStatus = outlineStatus(m);           // the Outline filter
      p._histCsv   = outlineCsvCells(m, index);   // export: label, window, acres
      if (shard) outlines.push(...saleOutlineFeatures(shard, p.Roll_No_Txt, m, { _rowKey: p._rowKey ?? null }));
    }
  })().catch((err) => console.warn('Parcel history lookup failed (non-fatal):', err));
  await Promise.race([work, new Promise((r) => setTimeout(r, SALE_HISTORY_BUDGET_MS))]);
  expired = true;
  // Not awaited: the grid must not wait on the map (a background tab never
  // finishes loading it), and the outlines land whenever it is ready.
  mapReady.then(() => setSalePriorOutlinesData(map, { type: 'FeatureCollection', features: outlines }));
}

/**
 * Parcel features for `rolls` of `muniName` (Roll Entry's "RITCHOT (RM)")
 * that are absent from Roll_Entry but present in the change history — i.e.
 * retired rolls, drawn from their last outline. [] when the history or the
 * muni's shard is unavailable: the sales then stay unmatched, as before.
 */
async function historicalRollFeaturesForMuni(muniName, rolls) {
  const index = await fetchChangeIndex();
  const muniNo = historyMuniNoForName(index, muniName);
  if (muniNo == null) return [];
  const shard = await fetchChangeShard(muniNo);
  if (!shard) return [];
  return historicalRollFeatures(shard, rolls, { muniNo, muniName });
}

// Ids for approximate sale pins: unique across a whole upload and clear of
// ROLL_ENTRY's (~450k) and the history-drawn parcels' (2,000,000,000+) ranges.
let salePinOidSeq = 0;
function nextSalePinOid() { return 2_100_000_000 + (++salePinOidSeq); }

/** Municipality numbers of the rows currently in the grid. */
function resultMuniNos() {
  const s = new Set();
  for (const r of currentRows || []) {
    const n = muniNoFromProps(r?.parcel?.properties || {});
    if (n != null) s.add(n);
  }
  return [...s].sort((a, b) => a - b);
}

let priorOutlinesLoadedFor = null;

/**
 * Which municipalities the "Prior outlines" overlay covers: those of the
 * rows in the results, or, with no results, the one selected in the
 * dropdown. The fallback is for a municipality picked with nothing
 * searched yet, where there are no rows to take the scope from.
 * Returns { munis, name }: `name` is the dropdown municipality when it is
 * the scope, for the status line.
 */
async function priorOutlineScope(index) {
  const fromResults = resultMuniNos();
  if (fromResults.length) return { munis: fromResults, name: null };
  const name = $municipality.value || null;
  if (!name) return { munis: [], name: null };
  const no = historyMuniNoForName(index, name);
  return { munis: no == null ? [] : [no], name };
}

/** The "Prior outlines" overlay's data: superseded outlines in its scope. */
async function fetchPriorOutlinesForResults() {
  const index = await fetchChangeIndex();
  if (!index) throw new Error('the parcel change history could not be loaded');
  const { munis, name } = await priorOutlineScope(index);
  if (!munis.length && !name) {
    throw new Error('run a search or select a municipality first; it shows earlier parcel shapes for the municipalities in the results');
  }
  setPriorOutlineIndex(index);
  const shards = await Promise.all(munis.map((n) => fetchChangeShard(n).catch(() => null)));
  priorOutlinesLoadedFor = munis.join('|') || `none:${name}`;
  // A map realignment is the same parcel redrawn, not a prior parcel.
  const features = shards.flatMap((s) => s?.outlines?.features || []).filter((f) => f.properties?.c !== 'realigned');
  // Say what loaded: the lines are thin and often off screen, so a silent
  // success reads the same as a button that did nothing.
  const where = name || `${munis.length} result municipalit${munis.length === 1 ? 'y' : 'ies'}`;
  const since = index.first_snapshot ? ` since ${index.first_snapshot}` : '';
  if (features.length) {
    const retired = features.filter((f) => f.properties?.c === 'retired').length;
    setCount(`Prior outlines: ${features.length.toLocaleString('en-US')} earlier parcel shape${features.length === 1 ? '' : 's'} in ${where}${since}`
      + ` (dashed pink = later reshaped, ${retired.toLocaleString('en-US')} purple = roll retired). Hover a line for the dates and what covers the land now.`);
  } else {
    setCount(`Prior outlines: no parcel in ${where} has been reshaped or retired${since}.`);
  }
  return { type: 'FeatureCollection', features };
}

/** Re-scope the overlay when its municipalities change while it is on. */
async function refreshPriorOutlinesForResults() {
  if (!$priorOutlinesToggle?.classList.contains('active')) return;
  try {
    const index = await fetchChangeIndex();
    const { munis, name } = await priorOutlineScope(index);
    const key = munis.join('|') || (name ? `none:${name}` : '');
    if (!key || key === priorOutlinesLoadedFor) return;
    priorOutlinesLoadedFor = key;
    const fc = await fetchPriorOutlinesForResults();
    await mapReady;
    setPriorOutlinesData(map, fc);
  } catch (err) {
    console.warn('Prior outlines refresh failed (non-fatal):', err);
  }
}

// ---------- Historical (as-of-year) compare overlay ----------
// Overlays an earlier year's parcels (dashed amber), zoning + dev-plan for
// the selected muni, fetched on demand from the mb-parcel-history CDN. The
// data is fully self-describing (root index.json → per-year manifest →
// per-muni shards), so adding a year needs no code change here.
let historicalActive = false;
let historicalLoadedMuni = null;
// The snapshot and parcel shard the overlay is showing: Search reads them
// for the rows only the snapshot has (snapshotOnlyMatches).
let historicalLoadedSnap = null;
let historicalParcelsFc = null;
// changes/<muni_no>.json's `rolls` for the loaded municipality: says which
// snapshot rolls have since been retired, for the rows Search takes from the
// snapshot. Null when the change history did not load.
let historicalChangeRolls = null;
// The snapshot's zoning and development-plan layers for the loaded
// municipality: what the grid's Zoning / Dev-Plan columns are joined
// against under an as-of date (enrichOverlays). Null when the snapshot has
// none for this municipality.
let historicalZoningFc = null;
let historicalDevPlanFc = null;
// True while the grid holds a Property Search's results (set by runSearch,
// dropped by clearTable, so a sales result set never counts).
let propertySearchShown = false;
let historicalIndexCache = null;
// (muni|roll) → as-of geometry for the snapshot currently loaded, built from
// the same shard the dashed-amber overlay draws. Non-null only while the
// overlay is on; drives the search-result highlight (see asOfHighlight).
//
// Built whether or not the Parcels sub-layer below is switched on: the
// searched parcel's as-of boundary is the ONE thing an active snapshot always
// shows, and it is independent of the muni-wide context layers.
let historicalGeomByKey = null;

// Which historical context layers are showing. All OFF on first activation —
// each blankets the whole municipality, and switching the three on together
// buried the searched parcel under the wash (Jason, 2026-08-13). Deliberately
// NOT reset when the overlay is toggled off or the As-of date changes: once
// you have asked for historical zoning, walking through the snapshot dates
// should keep showing it rather than making you re-tick it each time.
const historicalLayersOn = { parcels: false, zoning: false, devplan: false };

/** Push `historicalLayersOn` to the map and to the three buttons' pressed state. */
function applyHistoricalLayers() {
  const live = historicalActive;
  for (const [key, on] of Object.entries(historicalLayersOn)) {
    // Nothing shows while the overlay is off, whatever the remembered state.
    mapReady.then(() => setHistoricalLayerVisible(map, key, live && on));
    const btn = $historicalLayerBtns[key];
    if (!btn) continue;
    btn.disabled = !live;
    setOverlayPressed(btn, live && on);
  }
  if ($historicalLayersWrap) $historicalLayersWrap.hidden = !live;
  renderHistoricalLegends();
  refreshOverlayGroupCounts();
}

/**
 * Swatch keys for the historical zoning / dev-plan fills, each shown only
 * while its own layer is drawing.
 *
 * These layers used to be one flat colour apiece, which is what made the
 * whole city read as a single zone. Colouring by category fixes the map; a
 * key is what makes the colours mean anything without clicking every polygon.
 * Deliberately separate boxes from #zoning-legend (the live Zoning Layer's) so
 * the as-of and current-day keys can sit side by side — comparing the two is
 * the reason to be in this view at all. Both draw from the same palette, so a
 * code that appears in both boxes carries the same colour.
 */
function renderHistoricalLegends() {
  const render = ($el, which, title) => {
    if (!$el) return;
    const show = historicalActive && historicalLayersOn[which];
    const rows = show ? getHistoricalLegend(which) : [];
    if (!rows.length) { $el.hidden = true; $el.innerHTML = ''; return; }
    const snap = $historicalYear?.value || '';
    const items = rows
      .map((r) => `<li><span class="swatch" style="background:${escapeHtmlText(r.color)}"></span>${escapeHtmlText(r.code)}</li>`)
      .join('');
    $el.innerHTML = `<strong>${title}${snap ? ` (${escapeHtmlText(snap)})` : ''}</strong><ul>${items}</ul>`
      + '<small style="display:block;margin-top:4px;color:#6b7280;font-style:italic">Pointer only — verify against the by-law / planning district.</small>';
    $el.hidden = false;
  };
  render($historicalZoningLegend,  'zoning',  'Historical zoning');
  render($historicalDevplanLegend, 'devplan', 'Historical dev plan');
}

function toggleHistoricalLayer(key) {
  if (!historicalActive || !(key in historicalLayersOn)) return;
  historicalLayersOn[key] = !historicalLayersOn[key];
  applyHistoricalLayers();
}

const HISTORICAL_LAYER_LABELS = { parcels: 'Parcels', zoning: 'Zoning', devplan: 'Dev Plan' };

/**
 * Status-line clause naming which context layers are drawing. With none on —
 * the default — it says so and points at the control, so an empty-looking
 * historical map reads as a setting rather than as a failed load.
 */
function historicalLayerNote() {
  const on = Object.entries(historicalLayersOn)
    .filter(([, v]) => v)
    .map(([k]) => HISTORICAL_LAYER_LABELS[k]);
  return on.length
    ? ` Context layers on: ${on.join(', ')}. Click one for its as-of details.`
    : ' Only your search result is drawn, with its as-of boundary — switch on Parcels / Zoning / Dev Plan under Layers for muni-wide context.';
}

/**
 * As-of geometry for a result set, or null when no as-of date is in force.
 *
 * With the Historical overlay on, a search has to highlight the parcel as it
 * stood at the snapshot date. Brandon roll 562264 (1501 BRAECREST DR) is the
 * reported case: 12.23 acres on 2025-02-12, 3.78 acres today after roll 562314
 * was carved off it. Highlighting today's remnant under a banner reading
 * "HISTORICAL as of 2025-02-12" asserts the wrong boundary for the date on
 * screen — and fitBounds then framed the wrong extent as well.
 *
 * Only the map highlight is swapped. The results table, the CSV/evidence
 * exports and the Parcel Snapshots images stay on today's record — those are
 * live-enriched (legal, assessment, MASC, land cover) and the shards carry none
 * of it. The popup says which boundary it is drawing (`_asOfGeom`), and the
 * status line reports the count.
 *
 * Returns null (caller uses today's geometry unchanged) when the overlay is off
 * or still loading, and when nothing in the result set is in its scope. Scope is
 * enforced per feature by the (muni, roll) key rather than by a dropdown check,
 * so a multi-muni result set keeps today's geometry on the parcels the loaded
 * snapshot says nothing about.
 */
function asOfHighlight(parcelFc) {
  if (!historicalActive || !historicalGeomByKey) return null;
  if (!(parcelFc?.features?.length)) return null;
  const r = applyHistoricalGeometry(parcelFc, historicalGeomByKey, {
    snapshot: $historicalYear?.value || null,
    canonicalRoll,
  });
  return r.swapped > 0 || r.missing > 0 ? r : null;
}

/**
 * Re-draw the current result set's highlight after the as-of date is turned
 * on, changed, or turned off, so the outline follows without re-running the
 * search. Re-fits the camera only when the swap actually moved geometry — an
 * as-of parcel can be an order of magnitude larger than today's remnant, and
 * leaving the old frame would put most of it off-screen.
 *
 * @returns {{swapped:number, missing:number, missingRolls:string[]}|null}
 *   null when there is no result set on the map, or nothing to swap.
 */
function refreshAsOfHighlight() {
  const fc = lastResultFc;
  if (!(fc?.features?.length)) return null;
  const asOf = asOfHighlight(fc);
  lastAsOfHighlight = asOf;   // keep in step with what setMapData would have stashed
  // Re-apply the boundary withholding on the same terms setMapData uses.
  // Without this, turning the as-of date off would hand every changed parcel
  // its current polygon back — the one thing the withholding exists to stop.
  const asOfFc = asOf ? asOf.fc : fc;
  const withheld = withholdChangedGeometry(asOfFc, { centroid: parcelCentrePoint });
  lastWithheldGeometry = withheld;
  const pushFc = withheld.withheld ? withheld.fc : asOfFc;
  renderSalesCategoryLegend();
  mapReady.then(() => {
    showResults(map, pushFc, { fit: !!asOf?.swapped });
    setParcelNumberData(map, pushFc.features || []);
    setParcelDimensionData(map, pushFc.features || []);
  });
  return asOf;
}

/**
 * Parcels this search matches in the loaded snapshot that today's search did
 * not return. [] unless the Historical overlay is showing the searched
 * municipality and the search is by roll and/or address: the snapshot cannot
 * answer a zoning, amendment or water filter, and a search with neither a
 * roll nor an address would add every parcel retired since.
 */
function snapshotOnlyMatches(inputs, liveFc) {
  if (!historicalActive || !historicalParcelsFc || !inputs.municipality
    || historicalLoadedMuni !== inputs.municipality) return [];
  if (inputs.zoneCategory || inputs.zoningChanged || inputs.devPlanChanged
    || inputs.tileDrainageOnly || inputs.irrigationOnly) return [];
  const rolls = new Set(parseRollList(inputs.roll).map(canonicalRoll));
  const hasAddress = !!(inputs.addressFrom || inputs.addressTo || inputs.addressStreet
    || inputs.addressType || inputs.addressDir);
  if (!rolls.size && !hasAddress) return [];
  // The same tests the live results go through, in the same order.
  const streetVariants = inputs.addressStreet ? addressSearchVariants(inputs.addressStreet) : null;
  const duMin = Math.max(1, Math.floor(Number(inputs.duMin) || 1));
  const matches = (p) => {
    if (rolls.size && !rolls.has(canonicalRoll(p.Roll_No_Txt))) return false;
    if (streetVariants && !addressMatchesVariants(p.Property_Address, streetVariants)) return false;
    if (inputs.duMode === 'zero' && Number(p.Dwelling_Units) !== 0) return false;
    if (inputs.duMode === 'min' && !(Number(p.Dwelling_Units) >= duMin)) return false;
    if (hasAddress) {
      const one = { features: [{ properties: p }] };
      applyCivicNumberFilter(one, inputs.addressFrom, inputs.addressTo);
      applyStreetTypeDirFilter(one, inputs.addressType, inputs.addressDir);
      if (!one.features.length) return false;
      if (inputs.addressStreetExact && !addressOnStreet(p.Property_Address, inputs.addressStreetExact)) return false;
    }
    return true;
  };
  return snapshotOnlyFeatures(historicalParcelsFc, liveFc, matches, {
    snapshot: historicalLoadedSnap, canonicalRoll,
    geomByKey: historicalGeomByKey, changeRolls: historicalChangeRolls,
  });
}

/** Status-line clause for the rows Search took from the snapshot, or ''. */
function snapshotOnlyNote(features) {
  const rows = (features || []).filter((f) => f?.properties?._asOfOnly);
  if (!rows.length) return '';
  const snap = rows[0].properties._asOfSnapshot;
  const retired = rows.filter((f) => f.properties._asOfRetired).length;
  return `${rows.length} found only in the ${snap} snapshot`
    + (retired ? `, ${retired === rows.length ? 'roll' : `${retired} with the roll`} since retired` : '');
}

/** Status-line note for what the as-of highlight did, or '' when it did nothing. */
function asOfHighlightNote(asOf, snap) {
  if (!asOf?.swapped && !asOf?.missing) return '';
  const parts = [];
  if (asOf.swapped) {
    parts.push(`${asOf.swapped} highlighted parcel${asOf.swapped === 1 ? '' : 's'} redrawn`
      + ` as of ${snap} (display geometry simplified — verify against the archived source)`);
  }
  if (asOf.missing) {
    const shown = asOf.missingRolls.slice(0, 3).map(displayRoll).join(', ');
    const extra = asOf.missingRolls.length > 3 ? ` +${asOf.missingRolls.length - 3} more` : '';
    parts.push(`${asOf.missing} had no parcel at that date (roll ${shown}${extra})`
      + ' — still showing today\'s boundary');
  }
  return ` Highlight: ${parts.join('; ')}.`;
}

// Populate the "As of" picker from the CDN discovery index — snapshot dates
// (YYYY-MM-DD), grouped by year via <optgroup>. Self-describing: adding a
// snapshot needs no code change here.
async function initHistoricalSnapshots() {
  if (!$historicalYear) return;
  const idx = await fetchHistoricalIndex().catch(() => null);
  historicalIndexCache = idx;
  const snaps = idx?.snapshots
    ? Object.keys(idx.snapshots).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)).sort().reverse()
    : [];
  $historicalYear.innerHTML = '';
  let curYear = null, grp = null;
  for (const s of snaps) {
    const yr = s.slice(0, 4);
    if (yr !== curYear) { grp = document.createElement('optgroup'); grp.label = yr; $historicalYear.appendChild(grp); curYear = yr; }
    const opt = document.createElement('option');
    opt.value = s; opt.textContent = s;   // value = snapshot_id (YYYY-MM-DD)
    grp.appendChild(opt);
  }
  if (snaps.length && $historicalYearWrap) $historicalYearWrap.hidden = false;
}

// Per-layer source dates for a snapshot (from the discovery index).
function historicalLayerDates(snap) {
  const layers = historicalIndexCache?.snapshots?.[snap]?.layers || {};
  return {
    roll: layers.parcels?.source_date || null,
    zoning: layers.zoning?.source_date || null,
    devplan: layers.devplan?.source_date || null,
  };
}

// Newest snapshot > 12 months old? snapshot_ids are dates, so take the max.
function historicalIsStale() {
  const snaps = historicalIndexCache?.snapshots;
  const keys = snaps ? Object.keys(snaps).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)) : [];
  if (!keys.length) return false;
  const newest = keys.sort().reverse()[0];
  return (Date.now() - Date.parse(newest)) > 365 * 24 * 60 * 60 * 1000;
}

async function resolveHistoricalMuniNo(snap, muniName) {
  const m = await fetchHistoricalManifest(snap).catch(() => null);
  if (!m?.munis) return null;
  const norm = (s) => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const target = norm(muniName);
  for (const [no, info] of Object.entries(m.munis)) {
    if (info?.name === muniName || norm(info?.name) === target) return Number(no);
  }
  return null;
}

async function toggleHistoricalOverlay() {
  if (!$historicalToggle) return;
  await mapReady;
  if (historicalActive) { deactivateHistorical(); rerunSearchForAsOf(); return; }
  if (!$municipality.value) { setCount('Historical: select a municipality first.'); return; }
  const snap = $historicalYear?.value;
  if (!snap) { setCount('Historical: no snapshots available.'); return; }
  await loadHistorical(snap, $municipality.value);
  rerunSearchForAsOf();
}

async function onHistoricalYearChange() {
  if (!historicalActive || !$municipality.value || !$historicalYear?.value) return;
  await loadHistorical($historicalYear.value, $municipality.value);
  rerunSearchForAsOf();
}

/**
 * Re-run the Property Search on screen after Historical was switched on,
 * off or to another date. The rows are that date's record (which rolls
 * existed, what they read, how they were zoned), so a result set left from
 * the other state would mix two dates in one grid. Only a Property Search:
 * a sales result set is not a search of the roll, and its outlines follow
 * the date through refreshAsOfHighlight instead. Not called when a change
 * of municipality drops the overlay, since that search is for another place.
 */
function rerunSearchForAsOf() {
  if (!propertySearchShown) return;
  if ($resultsTable?.classList.contains('sales-mode')) return;
  runSearch();
}

// Match historical-snapshot parcels to today's parcels (same muni, by roll)
// and stamp each historical feature with its size-change band so the map can
// colour it and the popup can show old→new acres. Best-effort: returns the
// change summary, or null when current data can't be loaded. The current muni
// fabric fetch is cached (also used by the snapshot export).
async function stampHistoricalSizeChanges(parcels, muniName) {
  try {
    const histByRoll = new Map();
    for (const f of parcels.features || []) {
      const roll = f.properties?.Roll_No_Txt;
      const a = parcelAcres(f);
      if (roll && a > 0) histByRoll.set(roll, a);
    }
    const cur = await fetchAllParcelsInMunicipality(muniName).catch((e) => {
      console.warn(`[historical] size-change: current-parcel fetch threw for muni "${muniName}" — highlight disabled.`, e);
      return null;
    });
    const curFeatureCount = cur?.features?.length || 0;
    const curByRoll = new Map();
    // roll → today's MAO assessment-report URL, harvested from the SAME current
    // fetch. Lets the historical popup link a parcel's roll (and its lineage
    // "→ became" rolls) to the CURRENT MAO page. The URL is keyed by internal
    // MAO ids, not the roll, so it can't be synthesized — it must come from
    // today's parcel record.
    const curUrlByRoll = new Map();
    for (const f of cur?.features || []) {
      const roll = f.properties?.Roll_No_Txt;
      if (!roll) continue;
      const a = parcelAcres(f);
      if (a > 0) curByRoll.set(roll, a);
      const url = f.properties?.Asmt_Rpt_Url;
      if (url && !curUrlByRoll.has(roll)) curUrlByRoll.set(roll, url);
    }
    // Diagnostic: distinguish "genuinely no current data" from a name/roll-key
    // FORMAT MISMATCH (the failure mode flagged at review). If the muni name
    // doesn't resolve to current parcels, or the rolls don't overlap at all
    // despite both sides having data, the highlight silently no-ops — so say so
    // loudly in the console with the values needed to diagnose.
    if (curByRoll.size === 0) {
      console.warn(
        `[historical] size-change: no current parcels to compare for muni "${muniName}" `
        + `(fetch returned ${curFeatureCount} feature(s)). `
        + (curFeatureCount === 0
            ? 'Likely a municipality-name format mismatch with fetchAllParcelsInMunicipality — highlight disabled.'
            : 'Features returned but none had a roll + positive acreage — highlight disabled.'),
      );
      return null;
    }
    const { byRoll, summary } = computeSizeChanges(histByRoll, curByRoll);
    const matched = histByRoll.size - summary.gone;   // hist rolls that found a current match
    if (histByRoll.size > 0 && matched === 0) {
      const sample = (m) => Array.from(m.keys()).slice(0, 3).join(', ') || '(none)';
      console.warn(
        `[historical] size-change: ${histByRoll.size} historical and ${curByRoll.size} current parcels, `
        + `but ZERO roll overlap for muni "${muniName}" — likely a Roll_No_Txt key-format mismatch. `
        + `hist sample: [${sample(histByRoll)}] · current sample: [${sample(curByRoll)}]`,
      );
    } else {
      console.info(
        `[historical] size-change "${muniName}": ${histByRoll.size} hist / ${curByRoll.size} current rolls, `
        + `${matched} matched, ${summary.gone} gone, ${summary.appeared} new · `
        + `changed: ${summary.major} major, ${summary.minor} minor.`,
      );
    }
    for (const f of parcels.features || []) {
      if (!f.properties) continue;
      const roll = f.properties.Roll_No_Txt;
      // Current MAO page for this parcel's own roll (if it still exists today).
      const curUrl = roll ? curUrlByRoll.get(roll) : null;
      if (curUrl) f.properties._curAsmtUrl = curUrl;
      const rec = byRoll.get(roll);
      if (!rec) continue;
      f.properties._sizeBand = rec.band;
      if (rec.histAcres != null) f.properties._histAcres = rec.histAcres;
      if (rec.curAcres  != null) f.properties._curAcres  = rec.curAcres;
      if (rec.deltaPct  != null) f.properties._deltaPct  = rec.deltaPct;
    }
    return { summary, curUrlByRoll };
  } catch (err) {
    console.warn('historical size-change stamp failed', err);
    return null;
  }
}

// Stamp each as-of parcel with its assessed total in the snapshot's roll
// year and in the latest year, from the assessment-history shard, so the
// as-of popup can say "then -> now". Best-effort: no shard, no stamp.
async function stampHistoricalAssessment(parcels, muniNo, snap) {
  try {
    const shard = await fetchAssessmentHistoryForMuni(muniNo);
    if (!shard?.rolls) return;
    for (const f of parcels.features || []) {
      const p = f.properties;
      const series = p?.Roll_No_Txt ? expandHistory(shard.rolls[p.Roll_No_Txt]) : [];
      if (series.length < 2) continue;
      const then = valueInYear(series, rollYear(p.Asmt_Roll, snap));
      const now = series.at(-1);
      if (!then || !now) continue;
      p._asmtThen = then.total; p._asmtThenYear = then.year;
      p._asmtNow = now.total; p._asmtNowYear = now.year;
    }
  } catch (err) {
    console.warn('historical assessment stamp failed', err);
  }
}

async function loadHistorical(snap, muniName) {
  $historicalToggle.disabled = true;
  setOverlayBtnLabel($historicalToggle, 'Loading…');
  try {
    const muniNo = await resolveHistoricalMuniNo(snap, muniName);
    if (muniNo == null) { setCount(`Historical: no ${snap} data for ${muniName}.`); deactivateHistorical(); return; }
    // Lineage comes from the weekly change history (the same data the sales
    // Outline at sale column reads), at the version alive on this snapshot.
    const [parcels, zoning, devplan, changeIndex, changeShard] = await Promise.all([
      fetchHistoricalShard(snap, 'parcels', muniNo),
      fetchHistoricalShard(snap, 'zoning', muniNo),
      fetchHistoricalShard(snap, 'devplan', muniNo),
      fetchChangeIndex().catch(() => null),
      fetchChangeShard(muniNo).catch(() => null),
    ]);
    if (!parcels) { setCount(`Historical: couldn't load ${snap} parcels for ${muniName}.`); deactivateHistorical(); return; }
    // Stamp size-change bands + current-MAO links BEFORE setHistoricalData so
    // the colour expression and popups see them on the first render.
    const [enrich] = await Promise.all([
      stampHistoricalSizeChanges(parcels, muniName),
      stampHistoricalAssessment(parcels, muniNo, snap),
    ]);
    const sizeSummary = enrich?.summary || null;
    setHistoricalData(map, {
      parcels, zoning, devplan, year: snap,
      lineage: lineageByRoll(changeShard, snap, changeIndex),
      currentUrls: enrich?.curUrlByRoll || null,   // roll → today's MAO URL for the popup links
    });
    historicalActive = true;
    historicalLoadedMuni = muniName;
    historicalLoadedSnap = snap;
    historicalParcelsFc = parcels;
    historicalZoningFc = zoning || null;
    historicalDevPlanFc = devplan || null;
    historicalChangeRolls = changeShard?.rolls || null;
    // Apply the remembered per-layer state rather than showing everything.
    // First activation = all three off, so an as-of date on its own draws only
    // the searched parcel's as-of boundary.
    applyHistoricalLayers();
    // Index the same shard by (muni, roll) so a search under this as-of date
    // highlights the parcel as it stood then. Built before the highlight is
    // refreshed below, and again on every snapshot change.
    historicalGeomByKey = indexHistoricalGeometry(parcels, { canonicalRoll });
    setOverlayPressed($historicalToggle, true);
    updateHistoricalBanner(snap);
    // An as-of date turned on (or changed) over an existing result set redraws
    // that highlight immediately — no need to re-run the search.
    const asOf = refreshAsOfHighlight();
    const n = parcels.features?.length || 0;
    let changeNote = '';
    if (sizeSummary) {
      const parts = [];
      if (sizeSummary.major) parts.push(`${sizeSummary.major} major`);
      if (sizeSummary.minor) parts.push(`${sizeSummary.minor} minor`);
      if (sizeSummary.gone)  parts.push(`${sizeSummary.gone} gone`);
      // The colour key only means anything while the Parcels layer is drawing;
      // the counts themselves are worth stating either way.
      if (parts.length) {
        changeNote = ` Size changes since: ${parts.join(', ')}`
          + (historicalLayersOn.parcels ? ' (red >25%, orange >5%, grey = roll gone).' : '.');
      }
    }
    setCount(`Historical as of ${snap} — ${muniName}, ${n} parcel${n === 1 ? '' : 's'} in the snapshot.`
      + `${asOfHighlightNote(asOf, snap)}${changeNote}${historicalLayerNote()}`
      + ' Verify against by-law/title records.');
  } catch (err) {
    console.warn('historical load failed', err);
    setCount('Historical: load failed.');
    deactivateHistorical();
  } finally {
    $historicalToggle.disabled = !$municipality.value;
    setOverlayBtnLabel($historicalToggle, 'Show');
  }
}

function deactivateHistorical() {
  const wasActive = historicalActive;
  historicalActive = false;
  historicalLoadedMuni = null;
  historicalLoadedSnap = null;
  historicalParcelsFc = null;
  historicalZoningFc = null;
  historicalDevPlanFc = null;
  historicalChangeRolls = null;
  historicalGeomByKey = null;
  mapReady.then(() => setHistoricalVisible(map, false));
  // Hides + disables the three sub-toggles. historicalLayersOn itself is NOT
  // cleared — switching the overlay back on restores the layers you had chosen.
  applyHistoricalLayers();
  if ($historicalToggle) {
    setOverlayPressed($historicalToggle, false);
    setOverlayBtnLabel($historicalToggle, 'Show');
  }
  if ($historicalBanner) $historicalBanner.hidden = true;
  // Put today's boundary back under the highlight. Guarded on wasActive so the
  // no-op calls (a failed load, a muni change with the overlay already off)
  // don't touch the map.
  if (wasActive) refreshAsOfHighlight();
}

function updateHistoricalBanner(snap) {
  if (!$historicalBanner) return;
  const d = historicalLayerDates(snap);
  const parts = [];
  if (d.roll) parts.push(`Roll ${d.roll}`);
  if (d.zoning) parts.push(`Zoning ${d.zoning}`);
  if (d.devplan) parts.push(`Dev Plan ${d.devplan}`);
  const stale = historicalIsStale();
  $historicalBanner.classList.toggle('is-stale', stale);
  $historicalBanner.innerHTML =
    `HISTORICAL as of ${snap}${parts.length ? ' · ' + parts.join(' · ') : ''}`
    + ' · <span class="hb-verify">verify vs by-law / title</span>'
    + (stale ? '<span class="hb-stale-tag">archive &gt; 12 mo old</span>' : '');
  $historicalBanner.hidden = false;
}

// MASC + Sec-Twp Grid state. Tracks which muni's data is currently
// loaded into each source so a toggle off-then-on doesn't refetch and
// a muni-change can prompt a refetch when the layer is active.
let mascLoadedFor = null;
let surveyGridLoadedFor = null;
let cliLoadedFor = null;
// Which soil load is actually sitting in the map's 'cli-agr' source.
// Distinct from cliLoadedFor, which only says what has been FETCHED.
//
// Pushing an FC at a MapLibre GeoJSON source is not free: the source
// re-tiles it in the worker and caches every tile it builds (see
// SOIL_SURVEY_MAP_SOURCE_OPTIONS). A soil load that nobody asked to see
// on the map — the Agricultural column preset, and the sales/list import
// enrichment — used to pay that anyway. Now the push is deferred until
// the overlay is actually turned on, and this records what got pushed so
// turning it on later knows whether it still has to.
// Land Cover overlay state. Tri-state cycle when the raster pyramid is
// available, dominant↔off when it isn't (probed once at boot):
//   null      → off
//   'dominant' → per-parcel fill (one colour per parcel = dominant bucket)
//   'detailed' → pixel-level raster overlay from build_landcover_tiles.R
// The fabric stamp scope is muni-scoped, so a muni change resets via the
// existing landCoverLoadedFor key (same pattern as CLI/MASC).
let landCoverMode = null;          // null | 'dominant' | 'detailed'
let landCoverLoadedFor = null;
let landCoverRasterAvailable = false; // set true after the manifest probe
let landCoverOpacity = 0.65;       // mirrors the layer's initial paint
// CLI tri-state cycle: null (off) → 'capability' → 'identity' → null.
// Cycle progression and button labels:
//   null       → "Soil Productivity/Soil Name" (idle invitation label)
//   capability → "Soil Productivity" (AGCAP_CLS1 1-7 + O + $ paint)
//   identity   → "Soil Type" (top-20-by-area soil-association palette,
//                recalculated for each selected municipality)
let cliMode = null;
// Centralized setter so every cliMode mutation broadcasts to map.js's
// popup builder. map.js's readOverlaysAt reads currentCliPaintMode to
// decide whether the muni-parcel popup should print the capability
// code or the soil-association name on the line under Total Value.
function setCliMode(value) {
  cliMode = value;
  setCliPaintMode(value);
  // Ensure the CLI + Soil Type results-grid columns are visible
  // whenever the CLI overlay is active (either capability or identity
  // mode). The user explicitly asked that those two columns light up
  // by default in the grid when Soil Productivity / Soil Type is on
  // — they're in DEFAULT_VISIBLE so first-time visitors already see
  // them, but a user who hid them via the Columns gear would expect
  // turning the overlay on to bring them back. No-op when the
  // columns are already visible (setColumnVisible is idempotent).
  if (value !== null) {
    setColumnVisible('clicls', true);
    setColumnVisible('soiltype', true);
    // Slope comes from the same stamped composition, so the overlay that
    // fills the other two fills this one — reveal it in step rather than
    // leaving a column the user has to hunt for in the gear.
    setColumnVisible('slope', true);
  }
}
// Last loaded CLI FC, kept so cycling between modes can re-rank the
// palette / re-stamp _paintColor without re-fetching.

/**
 * Categorical palette used by the CLI "Soil Type" mode to colour
 * polygons by SOIL_CODE1. Designed to read as distinct soil-TYPE
 * colours so the user sees Red River vs Osborne vs Scanterbury at
 * a glance, rather than the agricultural-capability scale (1=prime
 * → 7=no capability) which lives on the "Soil Productivity" mode.
 *
 * Cap of 20 colours: assigned to the top-20 soil associations by
 * area within the selected municipality's loaded FC. The palette
 * is computed PER MUNI — the 20 most common soils in St. Clements
 * get colours; the same SOIL_CODE1 in a different muni may map to
 * a different palette slot. Any soil outside the muni's top-20
 * falls through to SOIL_SURVEY_FALLBACK_COLOR (light grey), and
 * the legend appends an "Other soils" row when needed.
 *
 * Tableau-20 inspired, with the muddy greys removed so the fallback
 * grey stays unambiguous and the brown stays distinct from the
 * organic-soil chip colour used elsewhere.
 */
const SOIL_SURVEY_PALETTE = [
  '#4e79a7', '#f28e2c', '#e15759', '#76b7b2', '#59a14f',
  '#edc949', '#af7aa1', '#ff9da7', '#9c755f', '#7f7fbf',
  '#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd',
  '#bcbd22', '#17becf', '#aec7e8', '#98df8a', '#c5b0d5',
];
const SOIL_SURVEY_FALLBACK_COLOR = '#bfbfbf';


// SOIL_CODE1 -> swatch colour for the CLI overlay's identity mode, or null
// when identity mode is off. Set by applyCliIdentityMode.
let cliIdentityColorByCode = null;

/**
 * Identity ("Soil Type") palette for the TILED soil overlay.
 *
 * applyIdentityPalette ranks SOIL_CODE1 by area over a loaded
 * FeatureCollection and stamps `_paintColor` on each polygon. A vector-tile
 * source only ever holds the viewport, so there is nothing to rank and
 * nothing to stamp — the ranking has to arrive precomputed and the colour
 * has to be decided by the paint expression instead.
 *
 * The ranking is per municipality, not province-wide: the legend says "top 20
 * in selected municipality" and that is the useful statement for an
 * appraiser. r/build_soil_palette.R computes it from the same basis
 * applyIdentityPalette used — full polygon area per SOIL_CODE1 over the
 * polygons intersecting the municipality — so the legend does not silently
 * reorder against an older screenshot.
 *
 * Several municipalities in scope means several rankings, so they are merged
 * by summed rank position: a soil that is second in two RMs outranks one
 * that is first in neither. Codes beyond the palette take the fallback grey,
 * exactly as they did before.
 */
async function applyTiledIdentityPalette(munis) {
  const palette = await fetchSoilPalette().catch(() => null);
  const scoped = (munis || []).map((m) => palette?.[m]).filter(Boolean);
  if (!scoped.length) {
    // No ranking for these municipalities. Paint everything the fallback and
    // say so in the legend rather than showing twenty arbitrary colours.
    cliIdentityColorByCode = null;
    if (map.getLayer('cli-agr-fill')) {
      map.setPaintProperty('cli-agr-fill', 'fill-color', SOIL_SURVEY_FALLBACK_COLOR);
    }
    renderIdentityLegend($cliLegend, [], new Map(), false, {
      title: 'Soil Type',
      sub: 'No soil ranking published for this municipality',
    });
    return;
  }

  const score = new Map();
  const nameByCode = new Map();
  for (const list of scoped) {
    list.forEach((entry, i) => {
      const code = entry?.c;
      if (!code) return;
      // Lower is better; a code absent from a list is charged the full length
      // of that list so it cannot win on a single appearance.
      score.set(code, (score.get(code) ?? 0) + i);
      if (!nameByCode.has(code) && entry.n) nameByCode.set(code, entry.n);
    });
  }
  for (const code of score.keys()) {
    const absent = scoped.filter((l) => !l.some((e) => e.c === code)).length;
    score.set(code, score.get(code) + absent * SOIL_SURVEY_PALETTE.length);
  }

  const ranked = [...score.entries()]
    .sort((a, b) => a[1] - b[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, SOIL_SURVEY_PALETTE.length);

  cliIdentityColorByCode = new Map();
  const match = ['match', ['coalesce', ['get', 'SOIL_CODE1'], '']];
  ranked.forEach(([code], i) => {
    cliIdentityColorByCode.set(code, SOIL_SURVEY_PALETTE[i]);
    match.push(code, SOIL_SURVEY_PALETTE[i]);
  });
  match.push(SOIL_SURVEY_FALLBACK_COLOR);
  if (map.getLayer('cli-agr-fill')) {
    map.setPaintProperty('cli-agr-fill', 'fill-color', match);
  }

  // Identity-mode labels show the soil-survey map-unit symbol (e.g.
  // "ALMv-S2") rather than the capability code ("2W"). The GeoJSON path did
  // this too; dropping it would have left identity mode painted by soil and
  // labelled by capability, which reads as a bug.
  if (map.getLayer('cli-agr-label')) {
    map.setLayoutProperty('cli-agr-label', 'text-field', CLI_IDENTITY_LABEL_FIELD);
  }

  renderIdentityLegend(
    $cliLegend,
    ranked.map(([code]) => [code, 0]),
    nameByCode,
    score.size > ranked.length,
    {
      title: munis.length === 1
        ? 'Soil Type — top 20 in selected municipality'
        : `Soil Type — top 20 across ${munis.length} municipalities`,
      sub: 'Coloured by dominant soil association',
    },
  );
}

/**
 * Put the identity palette's colours on an arbitrary soil FC, so the popup's
 * per-soil swatches match the map.
 *
 * componentsForFeature reads `_paintColor` off each soil polygon at rollup
 * time. The painted polygons and the measured polygons used to be the same
 * objects, so the stamp came free; now that paint and measurement have
 * separate sources, the colour has to be carried across by soil code.
 * No-op outside identity mode, where the popup shows a capability chip
 * rather than an association swatch.
 */
function applyCliColorsTo(fc) {
  if (!cliIdentityColorByCode || !fc?.features?.length) return;
  for (const f of fc.features) {
    const code = f.properties?.SOIL_CODE1;
    f.properties._paintColor = cliIdentityColorByCode.get(code) || SOIL_SURVEY_FALLBACK_COLOR;
  }
}

function renderIdentityLegend(legendEl, ranked, nameByCode, hasOther, { title, sub }) {
  if (!legendEl) return;
  const lis = ranked.map(([code], i) => {
    const name  = nameByCode.get(code) || code;
    const color = SOIL_SURVEY_PALETTE[i];
    return `<li><span class="swatch" style="background:${color}"></span>${escapeHtmlText(name)}</li>`;
  });
  if (hasOther) {
    lis.push(`<li><span class="swatch" style="background:${SOIL_SURVEY_FALLBACK_COLOR}"></span>Other soils</li>`);
  }
  if (!lis.length) {
    lis.push('<li><em>No soil associations in this muni.</em></li>');
  }
  legendEl.innerHTML =
    `<strong>${escapeHtmlText(title)}</strong>` +
    `<div class="legend-sub">${escapeHtmlText(sub)}</div>` +
    `<ul>${lis.join('')}</ul>`;
}

// Local HTML-escape helper used by the legend builder. main.js doesn't
// import the one from map.js; cheap to duplicate.
function escapeHtmlText(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

/** Municipality scope for muni-wide overlays (the Assessment Parcels
 * fabric plus the agricultural layers). Sales imports and property-list
 * imports both span arbitrary municipalities while the main picker may be
 * blank; ordinary searches continue to use the picker. */
function scopedOverlayMunis() {
  const imported = (csvMatchedMunis && csvMatchedMunis.length > 0)
    ? csvMatchedMunis
    : (listMatchedMunis && listMatchedMunis.length > 0 ? listMatchedMunis : null);
  return imported ? imported.slice() : ($municipality.value ? [$municipality.value] : []);
}

/**
 * Municipalities the SOIL overlay should paint.
 *
 * Not scopedOverlayMunis(), and the difference is the whole point.
 * csvMatchedMunis is fixed at IMPORT time from every municipality that had a
 * matched parcel, and nothing narrows it afterwards — not the far-flung
 * exclude, not the date range, not any filter. So one stray sale in a distant
 * RM made the overlay load and paint that entire RM, and kept painting it
 * after the sale had been filtered off the screen (Jason, 2026-09-22: "the
 * soils layer still is painting a lot more than the main munis ... maybe this
 * is due to far-flung sales").
 *
 * The visible rows are the honest scope: paint what the user is looking at.
 * Plus anywhere they have since panned to, because a comp you scroll the map
 * to is one you are looking at too — see the moveend handler.
 *
 * Falls back to the import scope when there are no rows yet, so turning the
 * overlay on before a search still paints the picked municipality.
 */
function soilPaintMunis() {
  const fromRows = new Set();
  for (const row of currentRows || []) {
    const m = row?.parcel?.properties?.Muni_Name_With_Typ;
    if (m) fromRows.add(m);
  }
  if (fromRows.size === 0) return scopedOverlayMunis();
  // Sorted so the loadKey is stable across re-renders that reorder rows.
  return [...fromRows].sort();
}

/** Enable/disable MASC and Sec-Twp Grid toggles based on whether a
 *  muni is selected, and clear stale data + active state if the muni
 *  changed since the layers were last loaded. Mirrors the
 *  resetMuniParcelsToggle pattern. */
function resetMascAndGridToggles() {
  // Enabled when the picker has a municipality or either import workflow
  // has retained the municipalities represented by its matched parcels.
  const scopedMunis = scopedOverlayMunis();
  const inScope = scopedMunis.length > 0;
  $mascToggle.disabled = !inScope;
  if ($cliToggle) $cliToggle.disabled = !inScope;
  // Sec-Twp Grid stays enabled with or without a muni — without a muni
  // selected it falls back to the pre-baked province-wide static file.
  $gridToggle.disabled = false;
  // The MASC + CLI overlays cache against a `loadKey` that is:
  //   - the joined+sorted list of matched munis in sales-CSV mode
  //   - the dropdown's single value in normal-search mode
  // So a dropdown change inside sales-CSV mode is a no-op for the
  // cache check (the multi-muni overlay stays loaded). Outside sales
  // mode, the dropdown value drives the key as before.
  const desiredOverlayKey = scopedMunis.join('|');
  if (mascLoadedFor && mascLoadedFor !== desiredOverlayKey) {
    mascLoadedFor = null;
    if ($mascToggle.classList.contains('active')) {
      setOverlayPressed($mascToggle, false);
      setOverlayBtnLabel($mascToggle, 'MASC rating');
      mapReady.then(() => {
        setMascVisible(map, false);
        if ($mascLegend) $mascLegend.hidden = true;
      });
    }
  }
  // CLI: same off-on-muni-change logic as MASC, but against the SOIL scope
  // (the visible rows plus wherever the user has panned), not the import
  // scope — see soilPaintMunis. Comparing against the import scope here
  // would tear the overlay down every time a filter changed which
  // municipalities are on screen.
  if (cliLoadedFor && cliLoadedFor !== soilPaintMunis().join('|')) {
    cliLoadedFor = null;
    setCliMode(null);
    // Nothing to drop out of a map source any more. This used to push an
    // empty FC because the GeoJSON source kept the previous municipality's
    // full-vertex tile index alive in the worker for the rest of the
    // session. The overlay renders from the province-wide PMTiles archive
    // now, so there is no per-municipality payload to strand — MapLibre
    // evicts tiles on its own.
    //
    // What still matters here is the composition SCOPE: a municipality
    // change invalidates cached per-parcel compositions, which
    // cliCompositionScopeKey() keys on.
    if ($cliToggle && $cliToggle.classList.contains('active')) {
      setOverlayPressed($cliToggle, false);
      setOverlayBtnLabel($cliToggle, cliButtonLabelFor(null));
      mapReady.then(() => {
        setCliAgrVisible(map, false);
        if ($cliLegend) $cliLegend.hidden = true;
      });
    }
  }
  // Land Cover: same off-on-muni-change logic as MASC/CLI. Both modes
  // reset together — the Dominant fill is muni-scoped (would otherwise
  // leave the previous muni's colours up), and Detailed is province-wide
  // but its label belongs to a stale active state on the button.
  if (landCoverLoadedFor && landCoverLoadedFor !== desiredOverlayKey) {
    landCoverLoadedFor = null;
    landCoverMode = null;
    if ($landcoverToggle && $landcoverToggle.classList.contains('active')) {
      setOverlayPressed($landcoverToggle, false);
      setOverlayBtnLabel($landcoverToggle, landCoverButtonLabelFor(null));
      mapReady.then(() => {
        setLandCoverVisible(map, false);
        setLandCoverRasterVisible(map, false);
        if ($landcoverLegend) $landcoverLegend.hidden = true;
      });
    }
  }
  // Crop History: muni-scoped fill like Land Cover (Dominant), so it drops
  // with the scope rather than leaving the previous muni's colours up.
  if (landfactsLoadedFor && landfactsLoadedFor !== desiredOverlayKey) {
    landfactsLoadedFor = null;
    if (landfactsOverlayOn) mapReady.then(() => turnLandfactsOff());
  }
  // New Multi-Family: muni-scoped the same way, for the same reason — the
  // previous municipality's flagged blocks must not stay painted over a
  // scope that no longer contains them.
  if (mfnbLoadedFor && mfnbLoadedFor !== desiredOverlayKey) {
    mfnbLoadedFor = null;
    if (mfnbOverlayOn) mapReady.then(() => turnMfnbOff());
  }
  // New Condos: muni-scoped for the same reason.
  if (condoLoadedFor && condoLoadedFor !== desiredOverlayKey) {
    condoLoadedFor = null;
    if (condoOverlayOn) mapReady.then(() => turnCondoOff());
  }
  // Multi-Family inventory: likewise.
  if (mfInvLoadedFor && mfInvLoadedFor !== desiredOverlayKey) {
    mfInvLoadedFor = null;
    if (mfInvOverlayOn) mapReady.then(() => turnMfInvOff());
  }
  // Survey grid: same cache key as Zoning / Dev Plan / MASC / CLI in
  // sales-CSV mode — the joined matched-muni list, or the dropdown's
  // value, or the __PROVINCE__ sentinel for "any muni" loads. A
  // dropdown change inside sales-CSV mode is a no-op so the multi-
  // muni grid stays loaded.
  const desiredKey = (csvMatchedMunis && csvMatchedMunis.length > 0)
    ? csvMatchedMunis.join('|')
    : ($municipality.value || '__PROVINCE__');
  if (surveyGridLoadedFor && surveyGridLoadedFor !== desiredKey) {
    surveyGridLoadedFor = null;
    surveyGridDataCache = null;
    // Reset the tri-state too — nextGridMode(null, …) returns 'section'
    // on the next click, the canonical "fresh start" entry point. Without
    // this, the post-muni-change re-toggle below would advance past
    // section into quarter (or off) and surprise the user.
    const wasMode = gridMode;
    gridMode = null;
    if ($gridToggle.classList.contains('active')) {
      // Flip active off, drop the stale layer, then re-toggle which
      // re-enters the active branch and runs the fetch path. Re-toggling
      // restores the previous mode (section / quarter) on the new muni
      // rather than dropping the user back to off.
      setOverlayPressed($gridToggle, false);
      setOverlayBtnLabel($gridToggle, gridButtonLabelFor(null));
      mapReady.then(() => {
        setSurveyGridVisible(map, false);
        toggleSurveyGridOverlay();
        // If they were in quarter mode before, advance once more so the
        // overlay lands in quarter mode for the new scope too.
        if (wasMode === 'quarter') toggleSurveyGridOverlay();
      });
    }
  }
}

/**
 * Toggle the MASC Soil layer. Lazy-loads the muni's MASC shard from
 * /data/masc/<MUNI>.json, builds quarter-section polygons via
 * masc.js's quartersToFc(), and pushes them onto the map's `masc`
 * source. The shard's per-muni cache is 30 days. Layer absence (a
 * muni with no MASC ratings — typically urban munis without crop
 * insurance) reverts the toggle and posts an explanatory count
 * message so the failure mode is informative, not silent.
 */
async function toggleMascOverlay() {
  // Import modes load MASC across every matched municipality. Ordinary
  // searches fall back to the picker. Import scopes are sorted when stored,
  // so the joined loadKey remains stable across repeated toggles.
  const munis = scopedOverlayMunis();
  if (munis.length === 0) {
    setOverlayPressed($mascToggle, false);
    return;
  }
  const loadKey = munis.join('|');
  const wasActive = $mascToggle.classList.contains('active');
  const visible = !wasActive;
  setOverlayPressed($mascToggle, visible);
  await mapReady;

  if (!visible) {
    setOverlayBtnLabel($mascToggle, 'MASC rating');
    setMascVisible(map, false);
    if ($mascLegend) $mascLegend.hidden = true;
    return;
  }

  if (mascLoadedFor !== loadKey) {
    $mascToggle.disabled = true;
    setOverlayBtnLabel($mascToggle, 'Loading…');
    try {
      // Quarter-section + river-lot ratings load in parallel. Quarter
      // sections are per-muni; river-lots are a single province-wide
      // FC filtered per muni client-side, so we only fetch them once
      // regardless of how many munis are in scope. Per-muni quarter
      // fetches run together via Promise.all + a single quartersFc at
      // the end.
      const riverlotsAllPromise = fetchMascRiverlots();
      const rowsArrays = await Promise.all(munis.map((m) => fetchMascRatingsForMuni(m)));
      const riverlotsAll = await riverlotsAllPromise;
      const allRows = rowsArrays.flat().filter(Boolean);
      // Per-muni filter on the global river-lot FC, deduped by the
      // feature's first-vertex coordinate string — adequate de-dupe
      // key since each river lot is a single polygon and the same
      // polygon shouldn't return twice across munis except in the
      // boundary-tagged-vs-actual case the filter helper handles.
      const allRiverlots = [];
      const seenRiverlots = new Set();
      for (const m of munis) {
        for (const f of filterMascRiverlotsForMuni(riverlotsAll?.features || [], m)) {
          const dedupeKey = JSON.stringify(f.geometry?.coordinates?.[0]?.[0] ?? f.properties?.OBJECTID ?? Math.random());
          if (seenRiverlots.has(dedupeKey)) continue;
          seenRiverlots.add(dedupeKey);
          allRiverlots.push(f);
        }
      }
      if (allRows.length === 0 && allRiverlots.length === 0) {
        setOverlayPressed($mascToggle, false);
        $mascToggle.disabled = false;
        setOverlayBtnLabel($mascToggle, 'MASC rating');
        const label = munis.length === 1 ? munis[0] : `${munis.length} matched munis (${munis.join(', ')})`;
        setCount(`No MASC ratings on file for ${label}.`);
        return;
      }
      setMascData(map, allRows.length > 0 ? quartersToFc(allRows) : { type: 'FeatureCollection', features: [] });
      setMascRiverlotsData(map, { type: 'FeatureCollection', features: allRiverlots });
      mascLoadedFor = loadKey;
    } catch (err) {
      console.warn('MASC fetch failed', err);
      setOverlayPressed($mascToggle, false);
      $mascToggle.disabled = false;
      setOverlayBtnLabel($mascToggle, 'MASC rating');
      setCount(`Failed to load MASC soil ratings: ${err.message}`);
      return;
    }
    $mascToggle.disabled = false;
  }
  setOverlayBtnLabel($mascToggle, 'MASC rating');
  setMascVisible(map, true);
  if ($mascLegend) $mascLegend.hidden = false;
  // No column plumbing here: MASC Rating and Risk Area are both stamped
  // during enrichment, so the gear alone decides whether they show.
}

/**
 * Toggle the Canada Land Inventory — Soil Capability for Agriculture
 * overlay. Live-fetched per-muni from AAFC's hosted FeatureServer
 * scoped by the cached muni boundary polygon. 30-day localStorage
 * cache means subsequent toggles for the same muni are instant.
 * Off-state hides the layer; on-state lazy-loads (if the muni
 * changed) and shows the legend.
 */
// Capability-mode paint expression + label expression for the CLI
// fill layer. Kept here as constants so the tri-state cycle can
// swap back to capability after the identity-mode paint mutation.
// Mirrors the initial paint set in map.js at layer-add time —
// keep both in sync if the palette changes.
const CLI_CAPABILITY_FILL_COLOR = [
  'match',
  ['slice', ['coalesce', ['get', 'AGCAP_CLS1'], '?'], 0, 1],
  '1', '#1a6b26',
  '2', '#4fab57',
  '3', '#a6e29f',
  '4', '#f2d640',
  '5', '#f4a040',
  '6', '#a8754f',
  '7', '#9c27b0',
  'O', '#5e3b1a',
  '$', '#cfd6dd',
  '#cccccc',
];
const CLI_CAPABILITY_LABEL_FIELD = ['coalesce', ['get', 'AGRI_CAP1'], ''];
const CLI_IDENTITY_LABEL_FIELD   = ['coalesce', ['get', 'MAPUNITNOM'], ''];

const CLI_CAPABILITY_LEGEND_HTML = (
  '<strong>Soil Productivity (CLI)</strong>' +
  '<div class="legend-sub">Manitoba Soil Survey · AGCAP_CLS1</div>' +
  '<ul>' +
    '<li><span class="swatch" style="background:#1a6b26"></span>1 — prime</li>' +
    '<li><span class="swatch" style="background:#4fab57"></span>2</li>' +
    '<li><span class="swatch" style="background:#a6e29f"></span>3</li>' +
    '<li><span class="swatch" style="background:#f2d640"></span>4</li>' +
    '<li><span class="swatch" style="background:#f4a040"></span>5</li>' +
    '<li><span class="swatch" style="background:#a8754f"></span>6</li>' +
    '<li><span class="swatch" style="background:#9c27b0"></span>7 — no agric.</li>' +
    '<li><span class="swatch" style="background:#5e3b1a"></span>O — organic</li>' +
    '<li><span class="swatch" style="background:#cfd6dd"></span>$ — urban / water</li>' +
  '</ul>'
);

function applyCliCapabilityMode() {
  // Capability mode paints from AGCAP_CLS1, not from a per-polygon colour,
  // so there is no identity palette in force and nothing to carry over to
  // the composition set.
  cliIdentityColorByCode = null;
  if (map.getLayer('cli-agr-fill')) {
    map.setPaintProperty('cli-agr-fill', 'fill-color', CLI_CAPABILITY_FILL_COLOR);
  }
  if (map.getLayer('cli-agr-label')) {
    map.setLayoutProperty('cli-agr-label', 'text-field', CLI_CAPABILITY_LABEL_FIELD);
  }
  if ($cliLegend) $cliLegend.innerHTML = CLI_CAPABILITY_LEGEND_HTML;
}



function nextCliMode(current) {
  if (current === null)         return 'capability';
  if (current === 'capability') return 'identity';
  return null; // identity → off
}

function cliButtonLabelFor(mode) {
  // Tri-state labels as cycled by toggleCliOverlay:
  //   off       → "Soil Productivity/Soil Name" (idle label inviting either mode)
  //   capability → "Soil Productivity" (1-7 + O + $ capability paint)
  //   identity   → "Soil Type" (top-20 soil-association palette)
  if (mode === 'capability') return 'Soil Productivity';
  if (mode === 'identity')   return 'Soil Type';
  return 'Soil Productivity/Soil Name';
}




/**
 * Run the parcel × soil-polygon join over `rows`, then re-push the map
 * source and re-render the grid so the CLI / Soil Type columns (and the
 * parcel popup) read the freshly-stamped `_soilComposition`.
 *
 * Awaits the join before re-rendering — the join runs in a worker, so
 * refreshing the table synchronously after kicking it off would re-render
 * the same empty cells and leave the columns looking broken until the
 * user happened to sort or page.
 *
 * Stamps the FULL row set (csvFullRows when a sales CSV is loaded) rather
 * than what's on screen, so clearing a filter later doesn't reveal blank
 * rows — same reasoning as backfillDevPlanColumns.
 *
 * `soilFc` defaults to the overlay's whole-muni set, which is what the
 * overlay toggle hands it. The Agricultural preset passes its own
 * parcel-scoped set instead — see soilFcForParcels.
 */
// Parcels per composition pass. The join is ~30 ms per parcel against the
// survey's larger polygons, so a thousand-sale run is half a minute of work
// no amount of indexing removes — measured, and the reason this is chunked
// rather than tuned. One page's worth lands in about three seconds, which is
// the difference between a grid that fills and one that looks hung.
const SOIL_STAMP_CHUNK = PAGE_SIZE;

/**
 * Order rows so the ones the user is looking at are composed first.
 * Everything still gets stamped; this only decides what fills in first.
 */
function rowsVisibleFirst(rows) {
  const onScreen = new Set(
    currentRows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE)
      .map((r) => r?.parcel).filter(Boolean),
  );
  if (onScreen.size === 0) return rows;
  const first = []; const rest = [];
  for (const row of rows) (onScreen.has(row?.parcel) ? first : rest).push(row);
  return first.concat(rest);
}

async function stampSoilCompositionForRows(rows, soilFc = null) {
  if (!rows?.length) return;
  const parcelFc = { type: 'FeatureCollection', features: rows.map((r) => r.parcel) };

  // Pre-baked shards first. On a farmland comp set in built municipalities
  // this covers everything and the fetch and join below never run at all.
  let pending = parcelFc;
  if (!soilFc) {
    const shardPass = await stampSoilFromShards(parcelFc);
    pending = shardPass.missFc;
    if (shardPass.hit > 0) refreshResultsTableAfterCompositionStamp();
    if (!pending.features.length) {
      if (currentRows.length > 0) {
        const visibleFc = { type: 'FeatureCollection', features: currentRows.map((r) => r.parcel) };
        setMapData(visibleFc, lastZoningFc || EMPTY_FC, lastDevPlanFc || EMPTY_FC, { fit: false });
      }
      refreshResultsTableAfterCompositionStamp();
      return;
    }
  }

  // Default to the parcel-scoped set, NOT the overlay's municipal one. The
  // overlay's geometry is display-simplified and covers whole
  // municipalities; this needs survey geometry over these parcels only.
  // Scoped to what the shards could NOT cover.
  const soil = soilFc || await soilFcForParcels(pending);
  if (!soil?.features?.length) return;
  applyCliColorsTo(soil);

  const pendingSet = soilFc ? null : new Set(pending.features);
  const ordered = rowsVisibleFirst(rows)
    .filter((r) => !pendingSet || pendingSet.has(r.parcel));
  const total = ordered.length;
  for (let i = 0; i < total; i += SOIL_STAMP_CHUNK) {
    const slice = ordered.slice(i, i + SOIL_STAMP_CHUNK);
    await stampSoilCompositionOnParcels(
      { type: 'FeatureCollection', features: slice.map((r) => r.parcel) },
      soil,
    );
    // Re-render after each pass so the columns fill visibly rather than all
    // at the end. The rows share parcel objects with currentRows, so this
    // picks up whatever has been stamped so far.
    refreshResultsTableAfterCompositionStamp();
    if (i + SOIL_STAMP_CHUNK < total) {
      setCount(`Matching soils to parcels… ${Math.min(i + SOIL_STAMP_CHUNK, total)} of ${total}`);
      // Yield to the event loop between passes. The join runs in a worker,
      // but the rollup and the re-render do not, and a thousand parcels of
      // them back to back is what made the tab stop answering.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  if (currentRows.length > 0) {
    // Only the visible rows go back to the map source; the stamp above
    // covered the superset and both share the same parcel objects.
    const visibleFc = { type: 'FeatureCollection', features: currentRows.map((r) => r.parcel) };
    setMapData(visibleFc, lastZoningFc || EMPTY_FC, lastDevPlanFc || EMPTY_FC, { fit: false });
  }
  refreshResultsTableAfterCompositionStamp();
}

/**
 * Load whatever the Agricultural column preset shows but an ordinary
 * search doesn't already stamp. Two gaps, both between "the preset
 * revealed the columns" and "the columns have data in them":
 *
 *   1. CLI + Soil Type — need the soil-survey fetch + parcel join.
 *   2. Tile Drainage + Irrigation — need the WALLAS fetch + clip, which
 *      an ordinary search skips because it's 1.3 MB nobody asked for.
 *
 * MASC Rating, Risk Area and Land Cover need nothing here: all three are
 * stamped by normal enrichment.
 *
 * Deliberately does NOT paint the map: picking a column preset is a
 * request about the grid, not the map. Which is also why the soil half
 * now fetches only the ground the RESULT PARCELS sit on rather than
 * whole municipalities — see soilFcForParcels. It does not warm the
 * overlay's cache, because a partial set is not what the overlay needs;
 * turning the overlay on afterwards still loads its municipalities. The
 * WALLAS collections are IDB-cached for a week, so the water-rights
 * overlays do still render with no second fetch.
 *
 * The two halves are independent — a muni with no CLI coverage still
 * gets its water-rights columns, and vice versa.
 */
async function ensureAgriculturalGridData() {
  const rows = csvFullRows || currentRows;
  if (!rows?.length) return;
  const stamped = (key) => rows.every((r) => r?.parcel?.properties?.[key] !== undefined);
  // A stamped value of null still counts as done — it means "checked,
  // nothing here", which is exactly what the cells render.
  // Soil no longer needs a municipality to fetch against: the result
  // parcels ARE the scope now. That lifts a real limitation — an imported
  // list spanning municipalities the picker can't express used to get no
  // soil columns at all. The overlay button stays muni-gated, because
  // painting across an RM does still need to know which RM.
  const needsSoil = !stamped('_soilComposition');
  const needsWater = !stamped('_tileDrainage') || !stamped('_irrigation');
  if (!needsSoil && !needsWater) return;

  // Restore whatever the count line said rather than assuming the sales
  // base message — this runs after plain searches and list imports too.
  const priorCount = $count.textContent;
  const withNote = (note) => setCount(`${priorCount || ''} · ${note}`.trim().replace(/^· /, ''));
  beginCliOp('Loading ag data…');
  try {
    if (needsSoil) {
      // A soil problem must not abort the water-rights half — the two
      // datasets are unrelated — so this stays inside its own try.
      try {
        const parcelFc = { type: 'FeatureCollection', features: rows.map((r) => r.parcel) };
        const soilFc = await soilFcForParcels(parcelFc, { onProgress: withNote });
        if (soilFc?.features?.length) {
          withNote('Matching soils to parcels…');
          await stampSoilCompositionForRows(rows, soilFc);
        } else {
          withNote('No soil-survey coverage over these parcels.');
        }
      } catch (err) {
        console.warn('Agricultural preset soil load failed', err);
        withNote(`Soil survey failed to load: ${err.message}`);
      }
    }
    if (needsWater) {
      withNote('Checking water-rights licences…');
      // Both self-gate on waterRightsWantedForGrid, latched by the caller
      // before we got here. Concurrent: independent fetches + joins.
      await Promise.all([stampTileDrainage(rows), stampIrrigation(rows)]);
      // No dropSliverOnlyMatches here — that belongs to the tile-only /
      // irrigation-only search FILTERS. A column preset reveals data; it
      // must never silently remove comps from the grid.
      renderTable(currentRows, { resetPage: false });
    }
    setCount(priorCount);
  } catch (err) {
    console.warn('Agricultural preset data load failed', err);
    withNote(`Agricultural data failed to load: ${err.message}`);
  } finally {
    endCliOp();
  }
}

/**
 * Tri-state cycle:
 *   off  →  capability  →  identity  →  off  →  ...
 *
 * The capability mode is the original CLI behaviour (paint by the
 * AGCAP_CLS1 1-7 + organic + urban/water scale). The identity mode
 * paints by SOIL_CODE1 using the same top-N palette as the Soil
 * Survey overlay. Both come from the same fetched FC; switching
 * between them is a paint-expression + legend swap with no network
 * traffic, so the second click feels instant.
 */
async function toggleCliOverlay() {
  if (!$cliToggle) return;
  const munis = soilPaintMunis();
  if (munis.length === 0) {
    setCliMode(null);
    setOverlayPressed($cliToggle, false);
    return;
  }
  const loadKey = munis.join('|');
  const targetMode = nextCliMode(cliMode);
  await mapReady;

  // Off branch: hide layer + legend, clear active state, no fetch.
  if (targetMode === null) {
    setCliMode(null);
    setCliAgrVisible(map, false);
    if ($cliLegend) $cliLegend.hidden = true;
    setOverlayPressed($cliToggle, false);
    setOverlayBtnLabel($cliToggle, cliButtonLabelFor(null));
    return;
  }

  // No fetch for the PAINT any more. The overlay renders from the
  // province-wide PMTiles archive, so the polygons arrive as tiles for
  // whatever is on screen — there is nothing to load per municipality and
  // nothing to go stale. What remains is the COMPOSITION for the grid
  // columns, which is a different dataset at a different resolution
  // (soilfacts shards, or the parcel-scoped survey fetch) and is what the
  // work below kicks off.
  if (cliLoadedFor !== loadKey) {
    // Probe the archive before claiming the overlay is on. Same contract as
    // the Assessment Parcels tiles: a tiled layer that cannot reach its
    // archive renders nothing, and an overlay button reading "Soil
    // Productivity" over an empty map is the failure this avoids.
    const probe = await probeSoilTiles();
    if (!probe.ok) {
      setCliMode(null);
      setOverlayPressed($cliToggle, false);
      setOverlayBtnLabel($cliToggle, cliButtonLabelFor(null));
      setCount(`Soil tiles unavailable at ${soilTilesUrl()} — ${probe.reason}`);
      return;
    }
    cliLoadedFor = loadKey;
    const rows = csvFullRows || currentRows;
    if (rows.length > 0) {
      // Composition join stays off the paint path — the helper awaits the
      // worker, then re-pushes the source and re-renders the grid so the
      // CLI / Soil Type columns fill in when the join actually lands.
      beginCliOp('Composing…');
      stampSoilCompositionForRows(rows)
        .catch((err) => console.warn('soil composition stamp failed', err))
        .finally(endCliOp);
    }
  }

  // Apply the new mode. Both paint straight off tile attributes now, so
  // neither needs anything pushed at a source: capability matches on
  // AGCAP_CLS1, identity on SOIL_CODE1 against the precomputed per-muni
  // ranking. Verified against the published archive — a z12 tile over
  // Macdonald carries both fields on 61 of 61 features.
  setCliMode(targetMode);
  if (targetMode === 'capability') {
    applyCliCapabilityMode();
  } else {
    await applyTiledIdentityPalette(munis);
  }
  setCliAgrVisible(map, true);
  setOverlayPressed($cliToggle, true);
  setOverlayBtnLabel($cliToggle, cliButtonLabelFor(targetMode));
  if ($cliLegend) $cliLegend.hidden = false;
}

// Land Cover overlay tri-state cycle: off → Dominant → Detailed → off.
// (When the raster pyramid hasn't been built, Detailed is skipped and the
// cycle collapses to Dominant ↔ off. Probed once at boot — see
// probeLandCoverRaster below.)
//
//   Dominant — muni-scoped per-parcel fill, one colour per parcel (the
//              dominant bucket). Loads the whole municipal parcel fabric
//              and stamps every parcel from the land-cover shard, so ALL
//              parcels in the selected muni(s) colour (not just the
//              search results), gated to farmland over the threshold. Result-source
//              colouring (landcover-fill) also covers imported lists with
//              no single-muni scope.
//   Detailed — pixel-level mosaic from the static XYZ tile pyramid produced
//              by r/build_landcover_tiles.R. Shows what's ACTUALLY on the
//              ground (not the per-parcel headline). Pure visual layer —
//              no fetch on toggle, no muni dependency. Hides the Dominant
//              fill while on so the two don't compete; flipping back to
//              Dominant restores it without a refetch.
// ---- Crop History overlay --------------------------------------------
// One button that cycles, the way Land Cover does:
//   Off -> Years Cropped -> Land Use -> Off
// Years Cropped shades each parcel by the share of observed years at least
// half annual crop (gold ramp); Land Use colours it by the cover group of
// its last observed year (annual crop / grass / trees / water / built).
// Both read the same `_landfacts` stamp, so switching views is a recolour,
// not a fetch. Mirrors Land Cover (Dominant) for the load: muni-wide fabric
// for the current scope, `_lfColor` from the land-facts shard, fill layers
// flipped, Land Facts column surfaced. The two overlays paint the same
// parcels, so turning either on turns the other off.
let landfactsOverlayOn = false;
let landfactsMode = null;          // null | 'years' | 'landuse'
let landfactsLoadedFor = null;

/** Fill colour for a land-facts stamp under the CURRENT view (Years
 *  Cropped while the overlay is off, so a later first turn-on needs no
 *  recolour). null when nothing was observed. */
function landfactsColorFor(hit) {
  return hit ? landfactsFillColor(hit, landfactsMode) : null;
}

function nextLandfactsMode(current) {
  if (current === null)    return 'years';
  if (current === 'years') return 'landuse';
  return null; // 'landuse' -> off
}

function landfactsButtonLabelFor(mode) {
  return mode ? `Crop History (${LANDFACTS_MODES[mode].label})` : 'Crop History';
}

/** Re-derive `_lfColor` under the current view for everything already
 *  stamped -- the muni fabric and the search-result parcels -- and push
 *  both sources again. No fetch: the stamp holds the whole series. */
function recolorLandfacts() {
  const recolor = (fc) => {
    let painted = 0;
    for (const f of fc?.features || []) {
      const p = f.properties;
      if (!p?._landfacts) continue;
      const color = landfactsColorFor(p._landfacts);
      if (color) { p._lfColor = color; painted += 1; } else if (p._lfColor) delete p._lfColor;
    }
    return painted;
  };
  let painted = 0;
  if (auxData.muniParcels?.features?.length) {
    painted = recolor(auxData.muniParcels);
    setMuniParcelsData(map, auxData.muniParcels);
  }
  // The result layer's source holds the features setMapData last pushed
  // (same property objects the table rows carry), so recolour in place.
  const src = map.getSource('parcels');
  const resultFc = src?._data;
  if (resultFc && typeof resultFc === 'object' && Array.isArray(resultFc.features)) {
    recolor(resultFc);
    src.setData(resultFc);
  }
  return painted;
}

/** Stamp `_lfColor` (+ `_landfacts`) on every fabric parcel from each muni's
 *  land-facts shard. Returns how many parcels got a colour. */
async function stampLandfactsOnFabric(fabricFc, munis) {
  if (!fabricFc?.features?.length) return 0;
  // Land facts and the parcel-MASC rating together: the fabric popup
  // shows both, and a coloured parcel you can click but that says nothing
  // about its soil is only half an answer on farmland.
  const [dicts, mascDicts] = await Promise.all([
    Promise.all(munis.map((m) => fetchLandfactsForMuni(m).catch(() => null))),
    Promise.all(munis.map((m) => fetchParcelMascForMuni(m).catch(() => null))),
  ]);
  const byMuni = new Map();
  const mascByMuni = new Map();
  munis.forEach((m, i) => {
    if (dicts[i]) byMuni.set(m, dicts[i]);
    if (mascDicts[i]) mascByMuni.set(m, mascDicts[i]);
  });
  let painted = 0;
  for (const f of fabricFc.features) {
    const p = f.properties || (f.properties = {});
    const dict = p.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
    const hit = (dict && p.Roll_No_Txt) ? dict[p.Roll_No_Txt] : null;
    const mdict = p.Muni_Name_With_Typ ? mascByMuni.get(p.Muni_Name_With_Typ) : null;
    const mhit = (mdict && p.Roll_No_Txt) ? mdict[p.Roll_No_Txt] : null;
    if (mhit) {
      p._soilRating = mascRatingLabel(mhit) || null;
      p._soilRatingCode = mascDisplayRating(mhit) || null;
      p._soilQuarter = soilSourceLabel(mhit);
      if (mhit.ra != null) p._soilRiskArea = mhit.ra;
    }
    const color = landfactsColorFor(hit);
    if (color) {
      p._landfacts = hit;
      p._lfColor = color;
      painted += 1;
    } else if (p._lfColor) {
      delete p._lfColor;
    }
  }
  return painted;
}

function renderLandfactsLegend(mode) {
  if (!$landfactsLegend) return;
  const entries = mode === 'landuse' ? Object.values(COVER_GROUPS) : CROP_RAMP;
  const items = entries
    .map((b) => `<li><span class="swatch" style="background:${b.color}"></span>${b.label}</li>`)
    .join('');
  const title = (LANDFACTS_MODES[mode] || LANDFACTS_MODES.years).legend;
  $landfactsLegend.innerHTML =
    `<strong>${title}</strong><ul>${items}</ul>`
    + `<small style="display:block;margin-top:4px;color:#6b7280;font-style:italic">`
    + `Parcels >${LANDFACTS_MIN_ACRES} acres with a MASC rating · AAFC Annual Crop Inventory, satellite classification</small>`;
}

function turnLandfactsOff() {
  landfactsOverlayOn = false;
  landfactsMode = null;
  setLandfactsVisible(map, false);
  if ($landfactsToggle) {
    setOverlayPressed($landfactsToggle, false);
    setOverlayBtnLabel($landfactsToggle, landfactsButtonLabelFor(null));
  }
  if ($landfactsLegend) $landfactsLegend.hidden = true;
}

async function toggleLandfactsOverlay() {
  if (!$landfactsToggle) return;
  await mapReady;
  const targetMode = nextLandfactsMode(landfactsMode);
  if (targetMode === null) { turnLandfactsOff(); return; }

  // Already on: the next view is a recolour of what is stamped, no load.
  if (landfactsOverlayOn) {
    landfactsMode = targetMode;
    recolorLandfacts();
    setOverlayBtnLabel($landfactsToggle, landfactsButtonLabelFor(targetMode));
    renderLandfactsLegend(targetMode);
    return;
  }
  landfactsMode = targetMode;

  const munis = (csvMatchedMunis && csvMatchedMunis.length > 0)
    ? csvMatchedMunis.slice()
    : ($municipality.value ? [$municipality.value] : []);
  const scopeKey = muniParcelsLoadKey();
  let fabricPainted = 0;
  if (munis.length > 0 && landfactsLoadedFor !== scopeKey) {
    $landfactsToggle.disabled = true;
    setOverlayBtnLabel($landfactsToggle, 'Loading…');
    try {
      if (!auxData.muniParcels?.features?.length || muniParcelsLoadedFor !== scopeKey) {
        const fc = await fetchMuniParcelsForCurrentScope();
        await enrichFcWithLegals(fc).catch((err) => {
          console.warn('Legal enrichment for crop-history fabric failed (non-fatal):', err);
        });
        auxData.muniParcels = fc;
        auxLoaded.muniParcels = true;
        muniParcelsLoadedFor = scopeKey;
        // Claiming auxLoaded.muniParcels means a later Assessment Parcels
        // toggle skips its own setData, which is what scopes the vector-tile
        // fabric to the municipality. Without this the tile layers keep the
        // empty boot filter: nothing renders and no click or hover fires,
        // even with the button pressed (Jason, 2026-09-02).
        setMuniParcelsScope(map, scopedOverlayMunis());
      }
      fabricPainted = await stampLandfactsOnFabric(auxData.muniParcels, munis);
      setMuniParcelsData(map, auxData.muniParcels);
      landfactsLoadedFor = scopeKey;
    } catch (err) {
      console.warn('Crop History fabric load failed', err);
      landfactsMode = null;
      setOverlayBtnLabel($landfactsToggle, landfactsButtonLabelFor(null));
      $landfactsToggle.disabled = false;
      return;
    } finally {
      $landfactsToggle.disabled = false;
    }
  } else if (munis.length > 0) {
    // Already stamped for this scope, but under whichever view was showing
    // when the overlay last went off (Land Use, at the end of a full
    // cycle). Recolour for the view coming on, or the second pass round
    // the cycle shows Years Cropped in Land Use colours and the next click
    // visibly changes nothing (Jason, 2026-09-02).
    fabricPainted = recolorLandfacts();
  }

  // The fabric click and hover handlers only fire while the Assessment
  // Parcels layer is visible. A coloured parcel that does not answer a
  // click is a trap, so switch the fabric on through its own toggle (which
  // keeps that button's state honest) if it is not already.
  //
  // Unlike the three multi-family overlays, this one needs it: Crop History
  // paints the whole fabric rather than a handful of flagged rolls, and does
  // not put what it paints into the results, so the fabric's own handlers are
  // the only thing that answers a click here.
  if ($muniParcelsToggle && !$muniParcelsToggle.classList.contains('active')) {
    await toggleAuxOverlay('muniParcels');
  }

  // The two overlays paint the same parcels: Land Cover (Dominant) yields.
  if (landCoverMode === 'dominant') {
    landCoverMode = null;
    setLandCoverVisible(map, false);
    if ($landcoverToggle) {
      setOverlayPressed($landcoverToggle, false);
      setOverlayBtnLabel($landcoverToggle, landCoverButtonLabelFor(null));
    }
    if ($landcoverLegend) $landcoverLegend.hidden = true;
  }

  landfactsOverlayOn = true;
  setLandfactsVisible(map, true);
  setOverlayPressed($landfactsToggle, true);
  setOverlayBtnLabel($landfactsToggle, landfactsButtonLabelFor(landfactsMode));
  setColumnVisible('landfacts', true);
  renderLandfactsLegend(landfactsMode);
  if ($landfactsLegend) $landfactsLegend.hidden = false;
}

// ---------------------------------------------------------------------------
// Multi-family new construction (r/build_mf_newbuild.R + lib/mfNewbuild.js).
//
// Same lifecycle as Crop History — muni-wide fabric for the current scope,
// `_mfnbColor` from the shard, fill layers flipped, column surfaced — and the
// same two-view cycle: Year on the roll, then Units, then off. Both views read
// the one `_mfnb` stamp, so switching is a recolour and never a fetch.
//
// It does NOT fight Crop History or Land Cover for the fabric. Those two paint
// every parcel and so must yield to each other; this paints roughly 600 rolls
// province-wide, and an appraiser comparing a new apartment block against the
// farmland around it has a real reason to run it over either. Leaving them all
// on is legible because this layer is sparse and outlined.
// ---------------------------------------------------------------------------
let mfnbOverlayOn = false;
let mfnbMode = null;          // null | 'year' | 'units'
let mfnbLoadedFor = null;

/** Fill colour under the CURRENT view (Year while the overlay is off, so a
 *  later first turn-on needs no recolour). null when the roll has no events. */
function mfnbColorFor(hit) {
  if (!mfnbPasses(hit, mfMinDu())) return null;
  return mfnbFillColor(hit, mfnbMode || 'year');
}

/**
 * Stamp - or clear - everything this overlay draws for one parcel: the fill
 * colour and the dwelling-unit count map.js labels the polygon with. Same
 * contract as paintMfInvFeature, and for the same reason: the colour and the
 * number are one claim about one parcel, and written from two places they
 * drift into a highlight with no count or a count with no highlight.
 *
 * The count can legitimately be missing where the colour is not - a roll
 * flagged by its building-value history that carries no unit count is painted
 * in Year and Type view and simply not labelled. Better an unlabelled parcel
 * than a confident "NaN".
 *
 * Returns whether the parcel is painted.
 */
function paintMfnbFeature(p, hit) {
  const color = mfnbColorFor(hit);
  if (color) {
    p._mfnbColor = color;
    const du = mfnbDu(hit);
    if (du === null) { if (p._mfnbDu !== undefined) delete p._mfnbDu; }
    else p._mfnbDu = du;
    return true;
  }
  if (p._mfnbColor !== undefined) delete p._mfnbColor;
  if (p._mfnbDu !== undefined) delete p._mfnbDu;
  return false;
}

function nextMfnbMode(current) {
  if (current === null)    return 'year';
  if (current === 'year')  return 'units';
  if (current === 'units') return 'type';
  return null; // 'type' -> off
}

function mfnbButtonLabelFor(mode) {
  return mode ? `New Multi-Family (${MFNB_MODES[mode].label})` : 'New Multi-Family';
}

/** Re-derive `_mfnbColor` under the current view for everything already
 *  stamped — the muni fabric and the search-result parcels — and push both
 *  sources again. No fetch: the stamp holds every event. */
function recolorMfnb() {
  const recolor = (fc) => {
    let painted = 0;
    for (const f of fc?.features || []) {
      const p = f.properties;
      if (!p?._mfnb) continue;
      if (paintMfnbFeature(p, p._mfnb)) painted += 1;
    }
    return painted;
  };
  let painted = 0;
  if (auxData.muniParcels?.features?.length) {
    painted = recolor(auxData.muniParcels);
    setMuniParcelsData(map, auxData.muniParcels);
  }
  const src = map.getSource('parcels');
  const resultFc = src?._data;
  if (resultFc && typeof resultFc === 'object' && Array.isArray(resultFc.features)) {
    recolor(resultFc);
    src.setData(resultFc);
  }
  return painted;
}

/** Stamp `_mfnbColor` (+ `_mfnb`) on every fabric parcel from each muni's
 *  MF new-build shard. Returns how many parcels got a colour. */
async function stampMfNewbuildOnFabric(fabricFc, munis) {
  if (!fabricFc?.features?.length) return 0;
  const dicts = await Promise.all(munis.map((m) => fetchMfNewbuildForMuni(m).catch(() => null)));
  const byMuni = new Map();
  munis.forEach((m, i) => { if (dicts[i]) byMuni.set(m, dicts[i]); });
  let painted = 0;
  for (const f of fabricFc.features) {
    const p = f.properties || (f.properties = {});
    const dict = p.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
    if (dict) p._mfnbLoaded = true;
    const hit = (dict && p.Roll_No_Txt) ? dict[p.Roll_No_Txt] : null;
    // Every hit is stamped, painted or not, because the "DU ≥" bar moves BOTH
    // ways: a roll below the current bar has to still be here when the user
    // lowers it, or recolouring could only ever shrink the set and lowering
    // the bar would need a refetch to undo. What is on the map is
    // `_mfnbColor`, and that is what the grid filters on.
    if (hit) p._mfnb = hit;
    if (paintMfnbFeature(p, hit)) painted += 1;
  }
  return painted;
}

/** Swatch rows as `<li>`s, from either layer's legend steps. */
function mfLegendRows(steps) {
  return steps
    .map((b) => `<li><span class="swatch" style="background:${b.color}"></span>${b.label}</li>`)
    .join('');
}

/**
 * Are the two multi-family legends about to print the same thing?
 *
 * New Multi-Family's "Units" view and the standing inventory share ONE colour
 * ramp on purpose — a 24-unit building must not change colour between them —
 * so with both layers on, their two legends were the identical six swatches
 * twice, stacked one above the other. Two keys for one ramp reads as two
 * different scales until you compare them row by row and find they aren't.
 *
 * Only when the rows actually match: raise the "DU ≥" threshold and the
 * inventory drops the bands below it, at which point the two keys really do
 * describe different things and both earn their place.
 */
function mfLegendsShareOneRamp() {
  if (!(mfnbOverlayOn && mfInvOverlayOn && mfnbMode === 'units')) return false;
  const min = mfMinDu();
  return sameLegendSteps(mfnbLegendSteps('units', min), mfInvLegendSteps(min));
}

/**
 * Render both multi-family legends as a pair, and decide which boxes show.
 *
 * Together rather than one each, because whether either can print its own
 * swatch list depends on what the other is doing — see mfLegendsShareOneRamp.
 * Every place that used to call one of the two render functions calls this.
 */
function renderMfLegends() {
  const merged = mfLegendsShareOneRamp();
  renderMfnbLegend(mfnbMode, merged);
  renderMfInvLegend(merged);
  if ($mfnbLegend) $mfnbLegend.hidden = !mfnbOverlayOn;
  // When the two share a ramp the new-build box carries both, so the second
  // box would be a duplicate of it — it stands down rather than repeat itself.
  if ($mfinvLegend) $mfinvLegend.hidden = !mfInvOverlayOn || merged;
}

function renderMfnbLegend(mode, merged = false) {
  if (!$mfnbLegend) return;
  const min = mfMinDu();
  // Only what is new is drawn. An "existing multi-family" outline used to sit
  // under this layer as context; Jason asked for the new buildings alone, and
  // the standing stock is one click away on the Multi-Family button.
  const items = mfLegendRows(mfnbLegendSteps(mode, min));
  const title = (MFNB_MODES[mode] || MFNB_MODES.year).legend;
  $mfnbLegend.innerHTML =
    `<strong>${title}</strong>`
    // Says whose ramp this is when it is standing in for both layers, so the
    // reader is not left wondering where the Multi-Family key went.
    + (merged ? `<div class="legend-sub">New Multi-Family and Multi-Family — one ramp</div>` : '')
    + `<ul>${items}</ul>`
    // Three lines, not one run-on. As a single line the footnote was wider
    // than the swatch list by a long way and it, not the legend, set the box
    // width - which pushed the panel across the map on a narrow window.
    + `<small style="display:block;margin-top:4px;color:#6b7280;font-style:italic">`
    + `${min}+ dwelling units (excluding colonies)<br>`
    + (mode === 'type'
        ? `type is hand-labelled in mf-type-overrides.csv, never inferred<br>`
        : `new buildings from assessed building value ${MFNB_FROM_YEAR}+<br>`
          + `hover a parcel for the year it landed on the roll<br>`)
    + `years are assessment years and trail completion by about a year<br>`
    + `unit count labels each parcel (zoom in to read them)`
    + (merged ? `<br>Multi-Family is the standing inventory over the same ramp` : '')
    + `</small>`;
}

/**
 * Put the municipality's flagged multi-family rolls into the results grid.
 *
 * Costs no fetch. stampMfNewbuildOnFabric has already hung `_mfnb` on the
 * muni-wide fabric features, and those ARE parcel features - same shape the
 * search path renders - so the grid is just the subset carrying a stamp.
 *
 * Deliberately parcels-only (`zoning: []`, `devPlan: []`), like the immediate
 * render in the search path before enrichment runs. Zoning, flood, land facts
 * and water are not stamped on the fabric, so those columns stay blank, which
 * is the honest rendering of not having loaded them - running the full
 * enrichment pipeline for a browse action would be minutes of work nobody
 * asked for. Searching normally still enriches as always.
 *
 * Returns the number of rows shown.
 */
function showMfNewbuildResults(munis) {
  const feats = (auxData.muniParcels?.features || []).filter((f) => f.properties?._mfnbColor);
  const fc = { type: 'FeatureCollection', features: feats };

  if (feats.length > 1) {
    assignParcelSeq(feats, { rollOrder: activeRollOrder() });
  } else {
    clearParcelSeq(feats);
  }

  // Most recent construction first - that is what the layer is for. Only when
  // the grid is still on its default sort, so a sort the user chose on purpose
  // survives toggling the overlay.
  if (currentSort.col === 'roll' && currentSort.dir === 'asc') {
    currentSort = { col: 'mfnb', dir: 'desc' };
    updateSortIndicators();
  }

  renderTable(fc.features.map((f) => ({ parcel: f, zoning: [], devPlan: [] })));
  setMapData(fc, EMPTY_FC, EMPTY_FC);

  const where = munis.length === 1 ? munis[0] : `${munis.length} municipalities`;
  setCount(feats.length
    ? `${feats.length} multi-family construction record${feats.length === 1 ? '' : 's'} in ${where} · assessed ${MFNB_FROM_YEAR}+ · years are assessment years and trail completion by about a year`
    : `No multi-family construction found in ${where} since ${MFNB_FROM_YEAR} (${MFNB_MIN_DU}+ dwelling units (excluding colonies))`);
  overlayGridOwner = 'mfnb';
  return feats.length;
}

function turnMfnbOff() {
  mfnbOverlayOn = false;
  mfnbMode = null;
  setMfNewbuildVisible(map, false);
  syncActiveOverlays();
  if ($mfnbToggle) {
    setOverlayPressed($mfnbToggle, false);
    setOverlayBtnLabel($mfnbToggle, mfnbButtonLabelFor(null));
  }
  renderMfLegends();
  regrantResultsGrid('mfnb');
}

async function toggleMfNewbuildOverlay() {
  if (!$mfnbToggle) return;
  await mapReady;
  const targetMode = nextMfnbMode(mfnbMode);
  if (targetMode === null) { turnMfnbOff(); return; }

  // Already on: the next view is a recolour of what is stamped, no load.
  if (mfnbOverlayOn) {
    mfnbMode = targetMode;
    recolorMfnb();
    setOverlayBtnLabel($mfnbToggle, mfnbButtonLabelFor(targetMode));
    renderMfLegends();
    return;
  }
  mfnbMode = targetMode;

  const munis = overlayResultMunis();
  const scopeKey = muniParcelsLoadKey();
  if (munis.length > 0 && mfnbLoadedFor !== scopeKey) {
    $mfnbToggle.disabled = true;
    setOverlayBtnLabel($mfnbToggle, 'Loading…');
    try {
      if (!auxData.muniParcels?.features?.length || muniParcelsLoadedFor !== scopeKey) {
        const fc = await fetchMuniParcelsForCurrentScope();
        await enrichFcWithLegals(fc).catch((err) => {
          console.warn('Legal enrichment for MF new-build fabric failed (non-fatal):', err);
        });
        auxData.muniParcels = fc;
        auxLoaded.muniParcels = true;
        muniParcelsLoadedFor = scopeKey;
        // Same reason as the Crop History path: claiming auxLoaded.muniParcels
        // is what scopes the vector-tile fabric to the municipality, and
        // without it nothing renders and no click fires.
        setMuniParcelsScope(map, scopedOverlayMunis());
      }
      await stampMfNewbuildOnFabric(auxData.muniParcels, munis);
      setMuniParcelsData(map, auxData.muniParcels);
      mfnbLoadedFor = scopeKey;
    } catch (err) {
      console.warn('New Multi-Family fabric load failed', err);
      mfnbMode = null;
      setOverlayBtnLabel($mfnbToggle, mfnbButtonLabelFor(null));
      $mfnbToggle.disabled = false;
      return;
    } finally {
      $mfnbToggle.disabled = false;
    }
  } else if (munis.length > 0) {
    // Already stamped for this scope, but under whichever view was showing
    // when the overlay last went off (Units, at the end of a full cycle).
    recolorMfnb();
    setMuniParcelsData(map, auxData.muniParcels);
  }

  // The Assessment Parcels fabric is deliberately NOT switched on here.
  // It used to be, so that clicking a coloured parcel answered - but every
  // parcel this overlay paints is also put into the results (see the
  // show*Results call below), and the results source has its own click
  // handling, so the click was never actually at risk. What forcing the
  // fabric on DID do was bury the highlight under every other parcel in the
  // municipality. Jason asked for it off; the button is still there to turn
  // on by hand.

  mfnbOverlayOn = true;
  setMfNewbuildVisible(map, true);
  syncActiveOverlays();
  setOverlayPressed($mfnbToggle, true);
  setOverlayBtnLabel($mfnbToggle, mfnbButtonLabelFor(mfnbMode));
  setColumnVisible('mfnb', true);
  renderMfLegends();

  // Fill the grid with the flagged rolls. Only on the transition INTO the
  // overlay, never on the Year -> Units recolour: that is a repaint of the
  // same rolls, and re-rendering there would throw away the user's paging and
  // any sort they had set since.
  if (munis.length > 0) showMfNewbuildResults(munis);
}

// ---------------------------------------------------------------------------
// The standing multi-family inventory (r/build_mf_newbuild.R + lib/mfInventory.js).
//
// "What multi-family is standing here", against New Multi-Family's "what was
// built recently". Both come from one definition emitted by one script, so the
// two are directly comparable - that is the whole reason to have the pair.
//
// A plain on/off toggle rather than a mode cycle: there is one view, coloured
// by unit count, and the DU threshold beside the button is what varies. The
// threshold re-filters in place with no fetch, because the shard holds every
// qualifying roll and the bar only ever moves up from its floor.
// ---------------------------------------------------------------------------
let mfInvOverlayOn = false;
let mfInvLoadedFor = null;

/**
 * The active dwelling-unit threshold, clamped to the shards' own floor.
 *
 * ONE BOX FOR BOTH multi-family layers (Jason, 2026-09-15): "show me 20+ unit
 * buildings" is a question about buildings, not about which layer happens to
 * be switched on, and two thresholds that could disagree would be a trap. The
 * two shards publish the same floor (MFINV_MIN_DU === MFNB_MIN_DU === 3), so
 * the clamp means the same thing on either side.
 */
function mfMinDu() {
  return clampMinDu($mfinvMinDu?.value);
}

/** Colour for a stamp under the CURRENT threshold — null when it does not
 *  clear the bar, which is how raising the threshold un-paints parcels. */
function mfInvColorFor(hit) {
  if (!mfInvPasses(hit, mfMinDu())) return null;
  return mfInvFillColor(hit);
}

/**
 * Tell the map which themed overlays are painting, so the yellow selection
 * highlight yields under them.
 *
 * Every one of these overlays puts what it paints into the results, so its
 * parcels wear the selection kit as well as the ramp — and over the pale end
 * of a ramp that yellow is not invisible, it is the colour you see. Re-asked
 * on every on/off transition rather than derived from the stamps, which
 * outlive their overlay on purpose.
 */
function syncActiveOverlays() {
  const keys = [];
  if (mfInvOverlayOn) keys.push('mfinv');
  if (mfnbOverlayOn) keys.push('mfnb');
  if (condoOverlayOn) keys.push('condo');
  setActiveOverlays(map, keys);
}

/** The municipalities the themed overlays are scoped to: the sales-CSV
 *  matched list when an import is driving, otherwise the dropdown. */
function overlayResultMunis() {
  return (csvMatchedMunis && csvMatchedMunis.length > 0)
    ? csvMatchedMunis.slice()
    : ($municipality.value ? [$municipality.value] : []);
}

/**
 * Which themed overlay filled the results grid, if any — 'mfinv' | 'mfnb' |
 * 'condo' | null.
 *
 * renderTable() clears it on every fresh fill and each show*Results() sets it
 * back on the next line, so anything else that fills the grid (a search, a CSV
 * import, a filter change) owns it by default and is left alone below.
 */
let overlayGridOwner = null;

/**
 * Hand the results grid back when the overlay that filled it is switched off.
 *
 * THE BUG THIS FIXES (Jason, 2026-09-15). Turning an overlay on takes the
 * grid; turning it off used to leave its rolls sitting there. With New
 * Multi-Family on, switching Multi-Family on and off again left the whole
 * standing inventory in the results — and a result parcel wears the yellow
 * selection kit, which only yields where an overlay is PAINTING (see
 * lib/overlayHighlight.js). So every inventory parcel the new-build layer had
 * not painted came back yellow, on a map where no such layer was on. The
 * unit-count labels had already stopped following those parcels, so they were
 * yellow blanks beside the coloured, numbered ones.
 *
 * The grid goes to whichever themed overlay is still on — the inventory
 * first, because it is the superset (every new build is standing inventory)
 * and the same precedence the "DU ≥" change uses. Its rolls are exactly the
 * rolls that overlay paints, so nothing in the results is unpainted and the
 * yellow has nothing to land on.
 *
 * ONLY WHEN THE OFF-GOING OVERLAY OWNED THE GRID. A search run while two
 * overlays were on owns its own results, and handing those to the survivor
 * would throw away what the user actually asked for.
 *
 * ONLY FOR A SURVIVOR LOADED FOR THIS SCOPE. A municipality change switches
 * these overlays off one by one after clearing their load keys, and a grid
 * full of the previous muni's parcels is not an improvement on a stale one.
 *
 * With no survivor the results stand as they are: no overlay is painting, so
 * the list reads as what it now is — an ordinary set of search results, all
 * of it highlighted, which is honest.
 */
function regrantResultsGrid(offKey) {
  if (overlayGridOwner !== offKey) return;
  const munis = overlayResultMunis();
  if (munis.length === 0) return;
  const scopeKey = muniParcelsLoadKey();
  if (mfInvOverlayOn && mfInvLoadedFor === scopeKey) { showMfInventoryResults(munis); return; }
  if (mfnbOverlayOn && mfnbLoadedFor === scopeKey) { showMfNewbuildResults(munis); return; }
  if (condoOverlayOn && condoLoadedFor === scopeKey) { showCondoDevResults(munis); }
}

/**
 * Stamp — or clear — everything the overlay draws for one parcel: the fill
 * colour and the dwelling-unit count map.js labels the polygon with.
 *
 * ONE FUNCTION ON PURPOSE. The colour and the label are the same claim about
 * the same parcel, and they are written from two places (the initial stamp and
 * every threshold change). Set separately they could drift by one edit, and a
 * parcel wearing "24" with no highlight — or a highlight with no count — is a
 * map saying two different things at once.
 *
 * Returns whether the parcel is painted.
 */
function paintMfInvFeature(p, hit) {
  const color = mfInvColorFor(hit);
  if (color) {
    p._mfInvColor = color;
    p._mfInvDu = mfInvDu(hit);
    return true;
  }
  if (p._mfInvColor !== undefined) delete p._mfInvColor;
  if (p._mfInvDu !== undefined) delete p._mfInvDu;
  return false;
}

function recolorMfInv() {
  const recolor = (fc) => {
    let painted = 0;
    for (const f of fc?.features || []) {
      const p = f.properties;
      if (!p?._mfInv) continue;
      if (paintMfInvFeature(p, p._mfInv)) painted += 1;
    }
    return painted;
  };
  let painted = 0;
  if (auxData.muniParcels?.features?.length) {
    painted = recolor(auxData.muniParcels);
    setMuniParcelsData(map, auxData.muniParcels);
  }
  const src = map.getSource('parcels');
  const resultFc = src?._data;
  if (resultFc && typeof resultFc === 'object' && Array.isArray(resultFc.features)) {
    recolor(resultFc);
    src.setData(resultFc);
  }
  return painted;
}

async function stampMfInventoryOnFabric(fabricFc, munis) {
  if (!fabricFc?.features?.length) return 0;
  const dicts = await Promise.all(munis.map((m) => fetchMfInventoryForMuni(m).catch(() => null)));
  const byMuni = new Map();
  munis.forEach((m, i) => { if (dicts[i]) byMuni.set(m, dicts[i]); });
  let painted = 0;
  for (const f of fabricFc.features) {
    const p = f.properties || (f.properties = {});
    const dict = p.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
    if (dict) p._mfInvLoaded = true;
    const hit = (dict && p.Roll_No_Txt) ? dict[p.Roll_No_Txt] : null;
    if (hit) p._mfInv = hit;
    if (paintMfInvFeature(p, hit)) painted += 1;
  }
  return painted;
}

function renderMfInvLegend(merged = false) {
  if (!$mfinvLegend) return;
  // Nothing to build when the New Multi-Family box is carrying this ramp for
  // both layers — renderMfLegends() hides this one in the same pass.
  if (merged) return;
  const min = mfMinDu();
  const items = mfLegendRows(mfInvLegendSteps(min));
  $mfinvLegend.innerHTML =
    `<strong>Multi-family, ${min}+ dwelling units</strong><ul>${items}</ul>`
    + `<small style="display:block;margin-top:4px;color:#6b7280;font-style:italic">`
    + `standing inventory, not new construction<br>`
    + `current unit counts (excluding colonies)<br>`
    // The map prints the count on each highlighted parcel from zoom 12 — say
    // so, or the numbers vanishing on zoom-out reads as a glitch.
    + `unit count labels each parcel (zoom in to read them)</small>`;
}

function turnMfInvOff() {
  mfInvOverlayOn = false;
  setMfInventoryVisible(map, false);
  syncActiveOverlays();
  if ($mfinvToggle) setOverlayPressed($mfinvToggle, false);
  renderMfLegends();
  regrantResultsGrid('mfinv');
}

/** Put the municipality's qualifying multi-family rolls into the grid. No new
 *  column: the grid already has DU straight off the parcel record, and a
 *  second one repeating it would be noise. */
function showMfInventoryResults(munis) {
  const feats = (auxData.muniParcels?.features || []).filter((f) => f.properties?._mfInvColor);
  const fc = { type: 'FeatureCollection', features: feats };
  if (feats.length > 1) {
    assignParcelSeq(feats, { rollOrder: activeRollOrder() });
  } else {
    clearParcelSeq(feats);
  }
  // Largest first — the useful read for an inventory, and the DU column is
  // already a sort key. Only from the default sort, so a chosen sort survives.
  if (currentSort.col === 'roll' && currentSort.dir === 'asc') {
    currentSort = { col: 'du', dir: 'desc' };
    updateSortIndicators();
  }
  renderTable(fc.features.map((f) => ({ parcel: f, zoning: [], devPlan: [] })));
  setMapData(fc, EMPTY_FC, EMPTY_FC);

  const min = mfMinDu();
  const units = feats.reduce((n, f) => n + (Number(f.properties._mfInv?.du) || 0), 0);
  const where = munis.length === 1 ? munis[0] : `${munis.length} municipalities`;
  setCount(feats.length
    ? `${feats.length} multi-family parcel${feats.length === 1 ? '' : 's'} in ${where} · ${units.toLocaleString()} dwelling units · ${min}+ per parcel, colonies excluded`
    : `No parcels with ${min}+ dwelling units in ${where} (colonies excluded)`);
  overlayGridOwner = 'mfinv';
  return feats.length;
}

async function toggleMfInventoryOverlay() {
  if (!$mfinvToggle) return;
  await mapReady;
  if (mfInvOverlayOn) { turnMfInvOff(); return; }

  const munis = overlayResultMunis();
  const scopeKey = muniParcelsLoadKey();
  if (munis.length > 0 && mfInvLoadedFor !== scopeKey) {
    $mfinvToggle.disabled = true;
    setOverlayBtnLabel($mfinvToggle, 'Loading…');
    try {
      if (!auxData.muniParcels?.features?.length || muniParcelsLoadedFor !== scopeKey) {
        const fc = await fetchMuniParcelsForCurrentScope();
        await enrichFcWithLegals(fc).catch((err) => {
          console.warn('Legal enrichment for multi-family fabric failed (non-fatal):', err);
        });
        auxData.muniParcels = fc;
        auxLoaded.muniParcels = true;
        muniParcelsLoadedFor = scopeKey;
        setMuniParcelsScope(map, scopedOverlayMunis());
      }
      await stampMfInventoryOnFabric(auxData.muniParcels, munis);
      setMuniParcelsData(map, auxData.muniParcels);
      mfInvLoadedFor = scopeKey;
    } catch (err) {
      console.warn('Multi-Family fabric load failed', err);
      setOverlayBtnLabel($mfinvToggle, 'Multi-Family');
      $mfinvToggle.disabled = false;
      return;
    } finally {
      $mfinvToggle.disabled = false;
      setOverlayBtnLabel($mfinvToggle, 'Multi-Family');
    }
  } else if (munis.length > 0) {
    recolorMfInv();
  }

  // The Assessment Parcels fabric is deliberately NOT switched on here.
  // It used to be, so that clicking a coloured parcel answered - but every
  // parcel this overlay paints is also put into the results (see the
  // show*Results call below), and the results source has its own click
  // handling, so the click was never actually at risk. What forcing the
  // fabric on DID do was bury the highlight under every other parcel in the
  // municipality. Jason asked for it off; the button is still there to turn
  // on by hand.

  mfInvOverlayOn = true;
  setMfInventoryVisible(map, true);
  syncActiveOverlays();
  setOverlayPressed($mfinvToggle, true);
  renderMfLegends();
  if (munis.length > 0) showMfInventoryResults(munis);
}

/** Threshold changed. Re-filter in place — no fetch, the shard already holds
 *  every qualifying roll. Debounced because a number input fires `input` on
 *  every keystroke, and re-rendering the grid per digit is visibly janky. */
let mfInvThresholdTimer = null;
function onMfThresholdChange() {
  if (!$mfinvMinDu) return;
  const clamped = clampMinDu($mfinvMinDu.value);
  if (String(clamped) !== $mfinvMinDu.value) $mfinvMinDu.value = String(clamped);
  if (!mfInvOverlayOn && !mfnbOverlayOn) return;
  if (mfInvThresholdTimer) clearTimeout(mfInvThresholdTimer);
  mfInvThresholdTimer = setTimeout(() => {
    mfInvThresholdTimer = null;
    // Whichever of the two is on gets repainted — the bar governs both, so
    // leaving the other showing its old set would be the inconsistency this
    // single control exists to avoid.
    if (mfInvOverlayOn) recolorMfInv();
    if (mfnbOverlayOn) recolorMfnb();
    renderMfLegends();
    const munis = overlayResultMunis();
    if (munis.length === 0) return;
    // One grid, one owner. The inventory wins when both are on: it is the
    // superset (every new build is standing inventory), so its list contains
    // the other's, and re-rendering twice would just flicker.
    if (mfInvOverlayOn) showMfInventoryResults(munis);
    else showMfNewbuildResults(munis);
  }, 250);
}

// ---------------------------------------------------------------------------
// New condo developments (r/build_condo_dev.R + lib/condoDev.js).
//
// The companion to New Multi-Family, not a variant of it. That layer gates on
// dwelling_units >= 3, which row housing never satisfies: 92% of the rolls MAO
// labels row housing carry dwelling_units = 1, because row housing is
// condo-titled. This layer reassembles those single-unit rolls into projects
// by their shared condo plan, which is the only handle that does it.
//
// Two views off the one stamp, so switching is a recolour: Type (row housing /
// apartment / mixed / not typed) then Year. Type leads because seeing the
// types side by side in contrasting colours is the whole point - a toggle that
// showed one type at a time would be worse for comparing them.
//
// Runs happily alongside New Multi-Family; the palettes are deliberately
// different hues so the two never read as one dataset.
// ---------------------------------------------------------------------------
let condoOverlayOn = false;
let condoMode = null;          // null | 'type' | 'year'
let condoLoadedFor = null;

function condoColorFor(hit) {
  return hit ? condoFillColor(hit, condoMode || 'type') : null;
}

/**
 * Rebuild the condo plan-total labels from whatever is currently painted.
 *
 * Grouped by condo plan, one point per development, because a development is
 * one project spread over N single-unit rolls - see condoDuLabelPoints() for
 * the why. Called after every stamp and recolour, and with the overlay off it
 * clears the source rather than leaving last municipality's totals floating
 * over an empty map.
 *
 * Reads the muni fabric, not the results source: the fabric is the complete
 * set of painted rolls for the scope, so a development does not drift its
 * label because half its units fell off a paged grid.
 */
function refreshCondoDuLabels() {
  if (!condoOverlayOn) {
    setCondoDuLabelData(map, EMPTY_FC);
    return 0;
  }
  const entries = [];
  for (const f of auxData.muniParcels?.features || []) {
    const p = f.properties;
    if (!p?._condoColor || !p._condoDev) continue;
    const center = polygonBboxMidpoint(f.geometry);
    if (!center) continue;
    entries.push({ plan: p._condoDev.p, units: p._condoDev.u, center });
  }
  const points = condoDuLabelPoints(entries);
  setCondoDuLabelData(map, {
    type: 'FeatureCollection',
    features: points.map((pt) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: pt.center },
      properties: { plan: pt.plan, du: pt.du, rolls: pt.rolls },
    })),
  });
  return points.length;
}

function nextCondoMode(current) {
  if (current === null)   return 'type';
  if (current === 'type') return 'year';
  return null; // 'year' -> off
}

function condoButtonLabelFor(mode) {
  return mode ? `New Condos (${CONDO_MODES[mode].label})` : 'New Condos';
}

/** Re-derive `_condoColor` under the current view for everything already
 *  stamped. No fetch: the stamp holds the whole development. */
function recolorCondo() {
  const recolor = (fc) => {
    let painted = 0;
    for (const f of fc?.features || []) {
      const p = f.properties;
      if (!p?._condoDev) continue;
      const color = condoColorFor(p._condoDev);
      if (color) { p._condoColor = color; painted += 1; } else if (p._condoColor) delete p._condoColor;
    }
    return painted;
  };
  let painted = 0;
  if (auxData.muniParcels?.features?.length) {
    painted = recolor(auxData.muniParcels);
    setMuniParcelsData(map, auxData.muniParcels);
  }
  const src = map.getSource('parcels');
  const resultFc = src?._data;
  if (resultFc && typeof resultFc === 'object' && Array.isArray(resultFc.features)) {
    recolor(resultFc);
    src.setData(resultFc);
  }
  return painted;
}

/** Stamp `_condoColor` (+ `_condoDev`) on every fabric parcel from each muni's
 *  condo-development shard. Returns how many parcels got a colour. */
async function stampCondoDevOnFabric(fabricFc, munis) {
  if (!fabricFc?.features?.length) return 0;
  const dicts = await Promise.all(munis.map((m) => fetchCondoDevForMuni(m).catch(() => null)));
  const byMuni = new Map();
  munis.forEach((m, i) => { if (dicts[i]) byMuni.set(m, dicts[i]); });
  let painted = 0;
  for (const f of fabricFc.features) {
    const p = f.properties || (f.properties = {});
    const dict = p.Muni_Name_With_Typ ? byMuni.get(p.Muni_Name_With_Typ) : null;
    if (dict) p._condoDevLoaded = true;
    const hit = (dict && p.Roll_No_Txt) ? dict[p.Roll_No_Txt] : null;
    const color = condoColorFor(hit);
    if (color) {
      p._condoDev = hit;
      p._condoColor = color;
      painted += 1;
    } else if (p._condoColor) {
      delete p._condoColor;
    }
  }
  return painted;
}

function renderCondoLegend(mode) {
  if (!$condoLegend) return;
  const items = condoLegendSteps(mode)
    .map((b) => `<li><span class="swatch" style="background:${b.color}"></span>${b.label}</li>`)
    .join('');
  const title = (CONDO_MODES[mode] || CONDO_MODES.type).legend;
  $condoLegend.innerHTML =
    `<strong>${title}</strong><ul>${items}</ul>`
    + `<small style="display:block;margin-top:4px;color:#6b7280;font-style:italic">`
    + `${CONDO_MIN_UNITS}+ unit developments, first assessed ${CONDO_FROM_YEAR}+<br>`
    + `type is MAO's own descriptor, never inferred<br>`
    + `years are assessment years and trail completion by about a year<br>`
    + `unit count labels each development, grouped by condo plan</small>`;
}

function turnCondoOff() {
  condoOverlayOn = false;
  condoMode = null;
  setCondoDevVisible(map, false);
  refreshCondoDuLabels();
  syncActiveOverlays();
  if ($condoToggle) {
    setOverlayPressed($condoToggle, false);
    setOverlayBtnLabel($condoToggle, condoButtonLabelFor(null));
  }
  if ($condoLegend) $condoLegend.hidden = true;
  regrantResultsGrid('condo');
}

/** Put the municipality's condo-development unit rolls into the grid. Same
 *  shape and reasons as showMfNewbuildResults - no fetch, parcels-only rows. */
function showCondoDevResults(munis) {
  const feats = (auxData.muniParcels?.features || []).filter((f) => f.properties?._condoDev);
  const fc = { type: 'FeatureCollection', features: feats };
  if (feats.length > 1) {
    assignParcelSeq(feats, { rollOrder: activeRollOrder() });
  } else {
    clearParcelSeq(feats);
  }
  if (currentSort.col === 'roll' && currentSort.dir === 'asc') {
    currentSort = { col: 'condodev', dir: 'desc' };
    updateSortIndicators();
  }
  renderTable(fc.features.map((f) => ({ parcel: f, zoning: [], devPlan: [] })));
  setMapData(fc, EMPTY_FC, EMPTY_FC);

  // Count DEVELOPMENTS, not rolls. One development is 122 rolls in Brandon's
  // case, and "471 records" would say nothing about how much was actually
  // built.
  const plans = new Set(feats.map((f) => f.properties._condoDev?.p).filter(Boolean));
  const where = munis.length === 1 ? munis[0] : `${munis.length} municipalities`;
  setCount(feats.length
    ? `${plans.size} new condo development${plans.size === 1 ? '' : 's'} in ${where} · ${feats.length} unit${feats.length === 1 ? '' : 's'} · first assessed ${CONDO_FROM_YEAR}+`
    : `No new condo developments found in ${where} since ${CONDO_FROM_YEAR} (${CONDO_MIN_UNITS}+ units)`);
  overlayGridOwner = 'condo';
  return feats.length;
}

async function toggleCondoDevOverlay() {
  if (!$condoToggle) return;
  await mapReady;
  const targetMode = nextCondoMode(condoMode);
  if (targetMode === null) { turnCondoOff(); return; }

  if (condoOverlayOn) {
    condoMode = targetMode;
    recolorCondo();
    refreshCondoDuLabels();
    setOverlayBtnLabel($condoToggle, condoButtonLabelFor(targetMode));
    renderCondoLegend(targetMode);
    return;
  }
  condoMode = targetMode;

  const munis = overlayResultMunis();
  const scopeKey = muniParcelsLoadKey();
  if (munis.length > 0 && condoLoadedFor !== scopeKey) {
    $condoToggle.disabled = true;
    setOverlayBtnLabel($condoToggle, 'Loading…');
    try {
      if (!auxData.muniParcels?.features?.length || muniParcelsLoadedFor !== scopeKey) {
        const fc = await fetchMuniParcelsForCurrentScope();
        await enrichFcWithLegals(fc).catch((err) => {
          console.warn('Legal enrichment for condo-development fabric failed (non-fatal):', err);
        });
        auxData.muniParcels = fc;
        auxLoaded.muniParcels = true;
        muniParcelsLoadedFor = scopeKey;
        setMuniParcelsScope(map, scopedOverlayMunis());
      }
      await stampCondoDevOnFabric(auxData.muniParcels, munis);
      setMuniParcelsData(map, auxData.muniParcels);
      condoLoadedFor = scopeKey;
    } catch (err) {
      console.warn('New Condos fabric load failed', err);
      condoMode = null;
      setOverlayBtnLabel($condoToggle, condoButtonLabelFor(null));
      $condoToggle.disabled = false;
      return;
    } finally {
      $condoToggle.disabled = false;
    }
  } else if (munis.length > 0) {
    recolorCondo();
  }

  // The Assessment Parcels fabric is deliberately NOT switched on here.
  // It used to be, so that clicking a coloured parcel answered - but every
  // parcel this overlay paints is also put into the results (see the
  // show*Results call below), and the results source has its own click
  // handling, so the click was never actually at risk. What forcing the
  // fabric on DID do was bury the highlight under every other parcel in the
  // municipality. Jason asked for it off; the button is still there to turn
  // on by hand.

  condoOverlayOn = true;
  setCondoDevVisible(map, true);
  refreshCondoDuLabels();
  syncActiveOverlays();
  setOverlayPressed($condoToggle, true);
  setOverlayBtnLabel($condoToggle, condoButtonLabelFor(condoMode));
  setColumnVisible('condodev', true);
  renderCondoLegend(condoMode);
  if ($condoLegend) $condoLegend.hidden = false;

  if (munis.length > 0) showCondoDevResults(munis);
}

function nextLandCoverMode(current) {
  if (current === null)       return 'dominant';
  if (current === 'dominant') return landCoverRasterAvailable ? 'detailed' : null;
  return null; // 'detailed' → off
}

async function toggleLandCoverOverlay() {
  if (!$landcoverToggle) return;
  await mapReady;
  const targetMode = nextLandCoverMode(landCoverMode);

  // Off branch: hide everything, clear active state.
  if (targetMode === null) {
    landCoverMode = null;
    landCoverLoadedFor = null;
    setLandCoverVisible(map, false);
    setLandCoverRasterVisible(map, false);
    setOverlayPressed($landcoverToggle, false);
    setOverlayBtnLabel($landcoverToggle, landCoverButtonLabelFor(null));
    if ($landcoverLegend) $landcoverLegend.hidden = true;
    return;
  }

  // Dominant: load + stamp the muni-wide fabric if we haven't already
  // for this scope. Cheap re-entry path when cycling Detailed→Dominant.
  if (targetMode === 'dominant') {
    const munis = (csvMatchedMunis && csvMatchedMunis.length > 0)
      ? csvMatchedMunis.slice()
      : ($municipality.value ? [$municipality.value] : []);
    let fabricPainted = 0;

    // Only fetch / stamp if scope changed (or first turn-on). Detailed→
    // Dominant on the SAME scope skips this entirely.
    const scopeKey = muniParcelsLoadKey();
    const stampNeeded = munis.length > 0 && landCoverLoadedFor !== scopeKey;
    if (stampNeeded) {
      $landcoverToggle.disabled = true;
      setOverlayBtnLabel($landcoverToggle, 'Loading…');
      try {
        if (!auxData.muniParcels?.features?.length
            || muniParcelsLoadedFor !== scopeKey) {
          const fc = await fetchMuniParcelsForCurrentScope();
          await enrichFcWithLegals(fc).catch((err) => {
            console.warn('Legal enrichment for land-cover fabric failed (non-fatal):', err);
          });
          auxData.muniParcels = fc;
          auxLoaded.muniParcels = true;
          muniParcelsLoadedFor = scopeKey;
          // Claiming auxLoaded.muniParcels means a later Assessment Parcels
          // toggle skips its own setData, which is what scopes the vector-tile
          // fabric to the municipality. Without this the tile layers keep the
          // empty boot filter: nothing renders and no click or hover fires,
          // even with the button pressed (Jason, 2026-09-02).
          setMuniParcelsScope(map, scopedOverlayMunis());
        }
        fabricPainted = await stampLandCoverOnFabric(auxData.muniParcels, munis);
        setMuniParcelsData(map, auxData.muniParcels);
        landCoverLoadedFor = scopeKey;
      } catch (err) {
        console.warn('Land Cover fabric load failed', err);
      } finally {
        $landcoverToggle.disabled = false;
      }
    } else if (munis.length > 0) {
      // Recount painted parcels on a no-fetch turn-on so the status line
      // is still accurate.
      fabricPainted = (auxData.muniParcels?.features || [])
        .filter((f) => f?.properties?._lcColor).length;
    }

    landCoverMode = 'dominant';
    if (landfactsOverlayOn) turnLandfactsOff();
    setLandCoverVisible(map, true);
    setLandCoverRasterVisible(map, false);
    setOverlayPressed($landcoverToggle, true);
    setOverlayBtnLabel($landcoverToggle, landCoverButtonLabelFor('dominant'));
    setColumnVisible('landcover', true);
    setColumnVisible('cultpct', true);
    if ($landcoverLegend) { renderLandCoverLegend('dominant'); $landcoverLegend.hidden = false; }

    const resultPainted = (currentRows || []).filter((r) => r.parcel?.properties?._lcColor).length;
    if (munis.length) {
      const label = munis.length === 1 ? munis[0] : `${munis.length} municipalities`;
      const tail = landCoverRasterAvailable
        ? ' (click again for Detailed pixel view).'
        : '.';
      setCount(fabricPainted > 0
        ? `Land Cover on for ${label} — ${fabricPainted} parcel${fabricPainted === 1 ? '' : 's'} over ${LAND_COVER_MIN_ACRES} acres coloured by dominant land cover${tail}`
        : `Land Cover on for ${label} — no farmland parcels over ${LAND_COVER_MIN_ACRES} acres found to colour.`);
    } else if (resultPainted === 0) {
      setCount('Land Cover: select a municipality (or run/import a search with rural parcels) to load land cover.');
    }
    return;
  }

  // Detailed: pure visual swap — hide the per-parcel fill, show the
  // raster pyramid. No fetch, no muni dependency.
  landCoverMode = 'detailed';
  setLandCoverVisible(map, false);
  setLandCoverRasterVisible(map, true);
  setLandCoverRasterOpacity(map, landCoverOpacity);
  setOverlayPressed($landcoverToggle, true);
  setOverlayBtnLabel($landcoverToggle, landCoverButtonLabelFor('detailed'));
  if ($landcoverLegend) { renderLandCoverLegend('detailed'); $landcoverLegend.hidden = false; }
  setCount('Land Cover (Detailed) — pixel-level 2020 mosaic. Use the opacity slider in the legend to dial in vs the basemap.');
}

/**
 * Probe whether the Detailed raster archive is reachable. Called once during
 * init — a 16-byte range read of the PMTiles header (r/pack_landcover_pmtiles.R
 * publishes it); when it answers with the PMTiles magic, the toggle's
 * tri-state cycle includes Detailed, otherwise it stays Dominant↔off.
 * Non-fatal — a miss just leaves the button in its default 2-state mode.
 */
async function probeLandCoverRaster() {
  try {
    const res = await fetch(LANDCOVER_TILES_URL, { headers: { Range: 'bytes=0-15' } });
    if (!res.ok) return;
    const head = new Uint8Array(await res.arrayBuffer());
    // "PMTiles" magic — a 200 HTML error page shouldn't flip the cycle on.
    if (String.fromCharCode(...head.slice(0, 7)) === 'PMTiles') {
      landCoverRasterAvailable = true;
    }
  } catch {
    // Silent — the button degrades to dominant↔off without it.
  }
}
probeLandCoverRaster();

function landCoverButtonLabelFor(mode) {
  if (mode === 'dominant') return 'Land Cover (Dominant)';
  if (mode === 'detailed') return 'Land Cover (Detailed)';
  return 'Land Cover';
}

/** Stamp `_lcColor` (+ `_landCover` / `_landfacts`) on every fabric parcel
 *  from each muni's land-cover AND land-facts shards, matched by
 *  Muni_Name_With_Typ + Roll_No_Txt, coloured by the same headlineCover()
 *  rule as the grid so the Dominant overlay and the Land Cover column can
 *  never name different buckets. Returns the count of parcels that got a
 *  colour (farmland over the threshold). */
async function stampLandCoverOnFabric(fabricFc, munis) {
  if (!fabricFc?.features?.length) return 0;
  const [lcDicts, lfDicts] = await Promise.all([
    Promise.all(munis.map((m) => fetchLandCoverForMuni(m).catch(() => null))),
    Promise.all(munis.map((m) => fetchLandfactsForMuni(m).catch(() => null))),
  ]);
  const lcByMuni = new Map(); const lfByMuni = new Map();
  munis.forEach((m, i) => {
    if (lcDicts[i]) lcByMuni.set(m, lcDicts[i]);
    if (lfDicts[i]) lfByMuni.set(m, lfDicts[i]);
  });
  let painted = 0;
  for (const f of fabricFc.features) {
    const p = f.properties || (f.properties = {});
    const muni = p.Muni_Name_With_Typ; const roll = p.Roll_No_Txt;
    const lc = (muni && roll) ? lcByMuni.get(muni)?.[roll] : null;
    const lf = (muni && roll) ? lfByMuni.get(muni)?.[roll] : null;
    const hc = headlineCover(lf, lc, p._acres);
    const color = hc ? dominantBucket(hc.lc)?.color : null;
    if (color) {
      if (lc) p._landCover = lc;
      if (lf && !p._landfacts) p._landfacts = lf;
      p._lcColor = color;
      painted += 1;
    } else if (p._lcColor) {
      delete p._lcColor; // clear any stale colour from a prior scope
    }
  }
  return painted;
}

/** Render the Land Cover legend from the shared bucket palette so the map,
 *  popup, and legend colours can never drift. Mode-aware:
 *    'dominant' — notes the over-threshold fill scope.
 *    'detailed' — shows an opacity slider for the raster overlay. */
function renderLandCoverLegend(mode) {
  if (!$landcoverLegend) return;
  const items = LAND_COVER_BUCKETS
    .map((b) => `<li><span class="swatch" style="background:${b.color}"></span>${b.label}</li>`)
    .join('');
  const title = mode === 'detailed'
    ? 'Land cover (2020) · pixel-level'
    : 'Dominant land cover (2020)';
  const footnote = mode === 'detailed'
    ? '' // opacity slider replaces it
    : `<small style="display:block;margin-top:4px;color:#6b7280;font-style:italic">Farmland parcels over ${LAND_COVER_MIN_ACRES} acres · fill shows dominant cover only</small>`;
  const opacityCtl = mode === 'detailed'
    ? `<label class="landcover-opacity" style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:11px;color:#374151">
         <span>Opacity</span>
         <input type="range" id="landcover-opacity-slider" min="20" max="100" step="5" value="${Math.round(landCoverOpacity * 100)}" style="flex:1">
         <span id="landcover-opacity-readout" style="font-variant-numeric:tabular-nums;min-width:32px;text-align:right">${Math.round(landCoverOpacity * 100)}%</span>
       </label>`
    : '';
  $landcoverLegend.innerHTML =
    `<strong>${title}</strong><ul>${items}</ul>${opacityCtl}${footnote}`;

  if (mode === 'detailed') {
    const slider = document.getElementById('landcover-opacity-slider');
    const readout = document.getElementById('landcover-opacity-readout');
    if (slider) {
      slider.addEventListener('input', () => {
        landCoverOpacity = Number(slider.value) / 100;
        setLandCoverRasterOpacity(map, landCoverOpacity);
        if (readout) readout.textContent = `${slider.value}%`;
      });
    }
  }
}

/**
 * Toggle the Sec-Twp Grid layer. Lazy-fetches the Manitoba Original
 * Survey FeatureServer scoped to the active muni's boundary polygon,
 * adapts the resulting points into the row shape sectionLinesFromRows
 * expects, and renders the section bounding boxes as a dashed-line
 * grid. Cached 30 days per-muni.
 */
// Survey-grid tri-state cycle. River lots ride along on both grid modes.
//   null    → off
//   section → section/township grid (1 line feature per 1-mile section).
//             Available with or without a muni — the province-wide fallback
//             is a pre-baked ~215k section bounding boxes.
//   quarter → quarter-section grid (4 line features per section — the
//             ~800m × 800m squares each rated quarter sits in). REQUIRES a
//             muni scope; the equivalent province-wide pyramid would be
//             ~860k features, too heavy for a client-side overlay.
let gridMode = null;
// Raw fetched data — cached so a mode swap on the same scope is a
// re-render rather than a re-fetch.
let surveyGridDataCache = null;

function nextGridMode(current, hasMuniScope) {
  if (current === null)     return 'section';
  if (current === 'section') return hasMuniScope ? 'quarter' : null;
  return null; // quarter → off
}

function gridButtonLabelFor(mode) {
  if (mode === 'section') return 'Section/township grid';
  if (mode === 'quarter') return 'Quarter section grid';
  return 'Section/township grid';
}

async function toggleSurveyGridOverlay() {
  // In sales-CSV mode load the grid for EVERY matched muni and merge.
  // Outside sales mode use the dropdown's single value (or the province-
  // wide fallback when nothing is selected).
  const munisFromCsv = (csvMatchedMunis && csvMatchedMunis.length > 0)
    ? csvMatchedMunis.slice()
    : null;
  const muni = $municipality.value;
  const munis = munisFromCsv || (muni ? [muni] : []);
  const hasMuniScope = munis.length > 0;
  const targetMode = nextGridMode(gridMode, hasMuniScope);
  await mapReady;

  // Off branch.
  if (targetMode === null) {
    gridMode = null;
    setSurveyGridVisible(map, false);
    setOverlayPressed($gridToggle, false);
    setOverlayBtnLabel($gridToggle, gridButtonLabelFor(null));
    return;
  }

  setOverlayPressed($gridToggle, true);

  // Cache key: joined muni list (sales-CSV mode), single muni (normal
  // mode with a muni selected), or '__PROVINCE__' (nothing selected,
  // province-wide fallback). Same shape as before — re-rendering between
  // section ↔ quarter on the same scope doesn't refetch.
  const loadKey = munis.length > 0 ? munis.join('|') : '__PROVINCE__';
  if (surveyGridLoadedFor !== loadKey) {
    $gridToggle.disabled = true;
    setOverlayBtnLabel($gridToggle, 'Loading…');
    try {
      if (munis.length === 0) {
        // No muni selected — the sections render from the province-wide
        // PMTiles archive (map.js section-grid-tiles), so only the river-
        // lots overlay is fetched here. River lots are optional — if the
        // file is missing we just render the section grid alone.
        const riverFc = await fetchRiverLots();
        surveyGridDataCache = {
          provinceTiles: true,
          quarterRows: null,
          riverFeatures: riverFc?.features || [],
        };
      } else {
        // Resolve every muni's boundary feature up front. Any miss is
        // a hard error for that muni (we can't fetch a survey grid
        // without the polygon to scope the spatial query). Surface the
        // names so the user can act, rather than silently dropping a muni.
        const muniBoundaries = munis.map((m) => ({
          muni: m,
          feat: muniBoundariesFc?.features?.find(
            (f) => f.properties?.MUNI_LIST_NAME_WITH_TYPE === m,
          ) || null,
        }));
        const missing = muniBoundaries.filter((mb) => !mb.feat).map((mb) => mb.muni);
        if (missing.length > 0) {
          gridMode = null;
          setOverlayPressed($gridToggle, false);
          $gridToggle.disabled = false;
          setOverlayBtnLabel($gridToggle, gridButtonLabelFor(null));
          setCount(`Couldn't locate boundary for ${missing.join(', ')}; can't load the section-township grid.`);
          return;
        }
        // Per-muni quarter centroids in parallel + a single shared river-
        // lots fetch (province-wide, browser-cached after first hit).
        // Each muni's centroids feed both the section-bounding-box pass
        // and the quarter-line pass; rendering picks which to use.
        const [perMuniFcs, riverFc] = await Promise.all([
          Promise.all(muniBoundaries.map((mb) => fetchSurveyGridForMuni(mb.muni, mb.feat))),
          fetchRiverLots(),
        ]);
        const quarterRows = [];
        for (const fc of perMuniFcs) {
          quarterRows.push(...surveyFcToRows(fc || { features: [] }));
        }
        // River-lot filtering: keep features whose bbox intersects ANY
        // matched muni's bbox. Bbox checks are cheap; union semantics
        // keep parishes that straddle multiple munis in scope.
        const muniBboxes = muniBoundaries.map((mb) => bboxOfFeature(mb.feat));
        const riverInMunis = (riverFc?.features || []).filter((f) => {
          try {
            const fb = bboxOfFeature(f);
            return muniBboxes.some((mbBbox) => bboxesIntersect(mbBbox, fb));
          } catch {
            return false;
          }
        });
        surveyGridDataCache = {
          provinceTiles: false,
          quarterRows,
          riverFeatures: riverInMunis,
        };
      }
      surveyGridLoadedFor = loadKey;
    } catch (err) {
      console.warn('Sec-Twp Grid fetch failed', err);
      gridMode = null;
      setOverlayPressed($gridToggle, false);
      $gridToggle.disabled = false;
      setOverlayBtnLabel($gridToggle, gridButtonLabelFor(null));
      setCount(`Failed to load section-township grid: ${err.message}`);
      return;
    }
    $gridToggle.disabled = false;
  }

  // Render lines for the target mode + river lots, both pulled from the
  // cache so a mode swap is a cheap setData call.
  renderSurveyGridForMode(targetMode);
  gridMode = targetMode;
  setSurveyGridVisible(map, true);
  setOverlayBtnLabel($gridToggle, gridButtonLabelFor(targetMode));
}

/** Build the merged FC for the active grid mode (section bounding boxes
 *  vs quarter rectangles) plus river lots, then push it to the map. */
function renderSurveyGridForMode(mode) {
  if (!surveyGridDataCache) return;
  const { provinceTiles, quarterRows, riverFeatures } = surveyGridDataCache;
  // Province-wide: sections come from the PMTiles layers, always in
  // section mode (quarter rendering needs the per-muni centroids that
  // aren't fetched here). The GeoJSON source carries river lots only.
  setSectionGridTilesActive(map, !!provinceTiles);
  let lineFeatures;
  if (provinceTiles) {
    lineFeatures = [];
  } else if (mode === 'quarter' && Array.isArray(quarterRows)) {
    lineFeatures = quarterLinesFromRows(quarterRows).features;
  } else if (Array.isArray(quarterRows)) {
    lineFeatures = sectionLinesFromRows(quarterRows).features;
  } else {
    lineFeatures = [];
  }
  const merged = {
    type: 'FeatureCollection',
    features: [...lineFeatures, ...(riverFeatures || [])],
  };
  setSurveyGridData(map, dedupSectionLabels(merged));
}

/** Convert a MapLibre rendered Feature (which has lazily-evaluated
 *  geometry) into a plain GeoJSON Feature so polygonToEsriGeometry
 *  in arcgis.js can read its `coordinates`. */
function toGeoJsonFeature(f) {
  return {
    type: 'Feature',
    geometry: f.geometry,
    properties: f.properties || {},
  };
}

// ---------- Phase 6: vacant-land proxy thresholds ----------

const $vacantThreshold = document.getElementById('vacant-threshold');
const $vacantModePill  = document.querySelector('.vacant-mode-pill');

/**
 * Read the current vacant-land proxy threshold + mode from the
 * sidebar. The user picks one mode (% or $) and one value via
 * the pill toggle; the unselected dimension reads as null so the
 * filter ignores it.
 *
 * Defaults: 2% (matches the legacy hard-coded behaviour).
 */
function getVacancyThresholds() {
  const raw = $vacantThreshold?.value;
  const num = raw == null || raw === '' ? NaN : parseFloat(raw);
  const mode = $vacantModePill?.querySelector('.vacant-mode-btn.active')?.dataset.mode || 'pct';
  if (mode === 'dollar') {
    const max = Number.isFinite(num) && num >= 0 ? num : null;
    return { pctFraction: null, max };
  }
  let pct = Number.isFinite(num) ? num : 5;
  if (pct < 0) pct = 0;
  return { pctFraction: pct / 100, max: null };
}

// Wire the pill toggle so click flips the active segment, updates
// aria-pressed, and refreshes the vacancy roll-up.
if ($vacantModePill) {
  for (const btn of $vacantModePill.querySelectorAll('.vacant-mode-btn')) {
    btn.addEventListener('click', () => {
      for (const sib of $vacantModePill.querySelectorAll('.vacant-mode-btn')) {
        const on = sib === btn;
        setOverlayPressed(sib, on);
      }
      // Default the input to a sensible starting value when the
      // mode changes from one shape to the other.
      if ($vacantThreshold) {
        if (btn.dataset.mode === 'dollar' && (!$vacantThreshold.value || parseFloat($vacantThreshold.value) <= 10)) {
          $vacantThreshold.value = '20000';
        } else if (btn.dataset.mode === 'pct' && parseFloat($vacantThreshold.value) > 10) {
          $vacantThreshold.value = '5';
        }
      }
      refreshVacancyAndRefilter();
    });
  }
}

/**
 * Vacancy predicate using the live thresholds. Reads each parcel's
 * stamped `_asmtBuildings` / `_asmtTotal` and returns true / false
 * / null (null = no assessment data available).
 */
function parcelIsVacantDynamic(props) {
  const { pctFraction, max } = getVacancyThresholds();
  const buildings = Number(props?._asmtBuildings);
  const total = Number(props?._asmtTotal);
  if (!Number.isFinite(total) || total <= 0) return null;
  if (!Number.isFinite(buildings) || buildings < 0) return null;
  if ((buildings / total) < pctFraction) return true;
  if (max != null && buildings < max) return true;
  return false;
}

// Refresh group-vacancy roll-ups when the threshold inputs change,
// then refilter so the table + map update without needing a fresh
// CSV re-upload. No-op outside sales mode.
function refreshVacancyAndRefilter() {
  if (csvFullRows == null) return;
  const fc = { type: 'FeatureCollection', features: csvFullRows.map((r) => r.parcel) };
  computeSaleGroupTotals(fc);
  refilterCsvIfActive();
}

// Wire the threshold input. The mode-pill click handler already fires
// refreshVacancyAndRefilter directly (see the pill loop above), so we
// don't need a separate listener for it here. (Pre-refactor, this list
// referenced $vacantPct + $vacantMax — two separate inputs that were
// merged into a single $vacantThreshold + pill toggle. The stale names
// threw an uncaught ReferenceError that halted module init partway
// through, so every const declared later in the file landed in TDZ —
// notably the sale-date regex (since moved to lib/saleDate.js),
// which silently broke the Sale-Date range filter.)
for (const el of [$vacantThreshold].filter(Boolean)) {
  el.addEventListener('input', refreshVacancyAndRefilter);
  el.addEventListener('change', refreshVacancyAndRefilter);
}

// ---------- Phase 5: selected-parcel summary card ----------

/**
 * Track the row that's currently shown in the parcel-summary card.
 * Lets "Export selected" build a one-row CSV without having to walk
 * the DOM. Null when no card is showing.
 */
let selectedParcelRow = null;

const $parcelSummary = document.getElementById('parcel-summary');
const $psRoll        = document.getElementById('ps-roll');
const $psAddress     = document.getElementById('ps-address');
const $psMuni        = document.getElementById('ps-muni');
const $psAcres       = document.getElementById('ps-acres');
const $psSf          = document.getElementById('ps-sf');
const $psRollsize    = document.getElementById('ps-rollsize');
const $psDu          = document.getElementById('ps-du');
const $psAsmt        = document.getElementById('ps-asmt');
const $psZoning      = document.getElementById('ps-zoning');
const $psDevplan     = document.getElementById('ps-devplan');
const $psTitle       = document.getElementById('ps-title');
const $psN1          = document.getElementById('ps-n1');
const $psN1Row       = document.getElementById('ps-n1-row');
const $psOpenMao     = document.getElementById('ps-open-mao');
const $psOpenMuni    = document.getElementById('ps-open-muni');
const $psCopySource  = document.getElementById('ps-copy-source');
const $psExportSel   = document.getElementById('ps-export-selected');
const $psReport      = document.getElementById('ps-report');
const $psClose       = document.getElementById('ps-close');
const $psVerify      = document.getElementById('ps-verify');
const $psVerifyList  = document.getElementById('ps-verify-list');

// Phase 6 verify-this state. Keyed by `muni|roll` so the same
// parcel restores its ticks across visits. Persisted to
// localStorage so the user's review progress survives refreshes.
const VERIFY_STORAGE_KEY = 'mbps_verify_state_v1';
function loadVerifyState() {
  try { return JSON.parse(localStorage.getItem(VERIFY_STORAGE_KEY) || '{}') || {}; }
  catch { return {}; }
}
function saveVerifyState(state) {
  try { localStorage.setItem(VERIFY_STORAGE_KEY, JSON.stringify(state)); } catch {}
}
function verifyKeyForParcel(p) {
  const muni = muniNoFromProps(p);
  const roll = p?.Roll_No_Txt;
  if (muni == null || !roll) return null;
  return `${muni}|${roll}`;
}
function populateVerifyChecklist(p) {
  if (!$psVerifyList) return;
  const key = verifyKeyForParcel(p);
  const state = loadVerifyState();
  const parcelState = (key && state[key]) || {};
  for (const cb of $psVerifyList.querySelectorAll('input[type="checkbox"]')) {
    cb.checked = !!parcelState[cb.dataset.key];
    cb.disabled = !key;
  }
}
if ($psVerifyList) {
  $psVerifyList.addEventListener('change', (e) => {
    const cb = e.target;
    if (!(cb instanceof HTMLInputElement) || cb.type !== 'checkbox') return;
    if (!selectedParcelRow) return;
    const key = verifyKeyForParcel(selectedParcelRow.parcel?.properties || {});
    if (!key) return;
    const state = loadVerifyState();
    const parcelState = state[key] || {};
    parcelState[cb.dataset.key] = cb.checked;
    state[key] = parcelState;
    saveVerifyState(state);
  });
}

function clearSelectedParcel() {
  selectedParcelRow = null;
  if ($parcelSummary) $parcelSummary.hidden = true;
}

// Summary card "History" row: a compact land/buildings chart by tax year
// and a one-line trend, from the assessment-history shard for the parcel's
// municipality. Async and best-effort: the row stays hidden until a series
// arrives, and a late answer for a parcel no longer shown is dropped.
let summaryHistoryToken = 0;
async function fillSummaryAssessmentHistory(p) {
  const $row = document.getElementById('ps-asmt-hist-row');
  const $dd = document.getElementById('ps-asmt-hist');
  if (!$row || !$dd) return;
  const token = ++summaryHistoryToken;
  $row.hidden = true;
  const key = parcelLegalKey(p);
  if (!key) return;
  const [muniNo, roll] = key.split('|');
  try {
    const shard = await fetchAssessmentHistoryForMuni(muniNo);
    if (token !== summaryHistoryToken) return;
    const series = expandHistory(shard?.rolls?.[roll]);
    if (series.length < 2) return;
    $dd.innerHTML = `${historySvg(series, { width: 220, height: 36, compact: true })}`
      + `<div class="ps-hist-note">${escapeHtmlText(`${series[0].year}-${series.at(-1).year}: ${historySummary(series)}`)}</div>`;
    $row.hidden = false;
  } catch (err) {
    console.warn('assessment history unavailable', err);
  }
}

function populateSelectedParcel(row) {
  if (!$parcelSummary) return;
  selectedParcelRow = row;
  const p = row?.parcel?.properties || {};
  const z1 = row?.zoning?.[0]?.feature?.properties || {};
  const z1Ratio = row?.zoning?.[0]?.ratio;
  const z2 = row?.zoning?.[1]?.feature?.properties || {};
  const z2Ratio = row?.zoning?.[1]?.ratio;
  const d1 = row?.devPlan?.[0]?.feature?.properties || {};
  const ac = parcelAcres(row?.parcel);

  // A row Search took from the Historical snapshot says so in its title:
  // everything in the panel is that date's record.
  const asOfTitle = (p._asOfOnly || p._asOfRow)
    ?` (as of ${p._asOfSnapshot || 'snapshot'}${p._asOfRetired ? ', roll since retired' : ''})` : '';
  if ($psRoll) $psRoll.textContent = p.Roll_No_Txt ? `Roll # ${p.Roll_No_Txt}${asOfTitle}` : 'Selected parcel';
  if ($psAddress) $psAddress.textContent = p.Property_Address || '—';
  if ($psMuni) $psMuni.textContent = p.Muni_Name_With_Typ || '—';
  if ($psAcres) $psAcres.textContent = (() => {
    const a = formatAcres(ac);
    return a ? `${a} ac` : '—';
  })();
  // Land SF, roll frontage/area and DU mirror the table's cells of the same
  // name, so the card never disagrees with the row it was opened from.
  if ($psSf) $psSf.textContent = formatSf(ac) || '—';
  if ($psRollsize) $psRollsize.textContent = formatRollSizeField(p.Frontage_or_Area) || '—';
  if ($psDu) $psDu.textContent = formatDu(p.Dwelling_Units) ?? '—';
  if ($psAsmt) {
    const total = parseTotalValue(p.Total_Value);
    $psAsmt.textContent = fmtCurrency(total) || '—';
  }
  fillSummaryAssessmentHistory(p);
  if ($psZoning) {
    const z1Code = formatZoneCode(z1);
    const z2Code = formatZoneCode(z2);
    const parts = [];
    if (z1Code) {
      const pct = z1Ratio != null ? ` (${Math.round(z1Ratio * 100)}%)` : '';
      parts.push(`${z1Code}${pct}`);
    }
    if (z2Code && z2Ratio != null && z2Ratio >= 0.01) {
      parts.push(`${z2Code} (${Math.round(z2Ratio * 100)}%)`);
    }
    $psZoning.textContent = parts.length ? parts.join(' · ') : '—';
  }
  if ($psDevplan) {
    const des = formatDes(d1);
    $psDevplan.textContent = des || '—';
  }
  if ($psTitle) $psTitle.textContent = p._certificatesOfTitle || '—';
  // N1 ID — present only on sales rows that the crosswalk has matched, so the
  // whole row comes and goes rather than sitting empty. See the markup note.
  if ($psN1Row) {
    const n1 = p._n1Id || '';
    $psN1Row.hidden = !n1;
    if ($psN1) $psN1.textContent = n1 || '—';
  }

  // Action targets.
  if ($psOpenMao) {
    if (p.Asmt_Rpt_Url) {
      $psOpenMao.href = p.Asmt_Rpt_Url;
      $psOpenMao.hidden = false;
    } else {
      $psOpenMao.hidden = true;
    }
  }
  if ($psOpenMuni) {
    const url = lookupMuniWebsite(p.Muni_Name_With_Typ);
    if (url) {
      $psOpenMuni.href = url;
      $psOpenMuni.hidden = false;
    } else {
      $psOpenMuni.hidden = true;
    }
  }
  if ($psReport) {
    const ok = p.Muni_Name_With_Typ && p.Roll_No_Txt;
    $psReport.hidden = !ok;
    if (ok) $psReport.href = reportUrl(p.Muni_Name_With_Typ, p.Roll_No_Txt);
  }
  // Phase 6 verify-this state: restore the user's prior ticks for
  // this parcel from localStorage, keyed by muni|roll.
  populateVerifyChecklist(p);

  $parcelSummary.hidden = false;
}

if ($psClose) $psClose.addEventListener('click', clearSelectedParcel);
if ($psExportSel) {
  $psExportSel.addEventListener('click', () => {
    if (!selectedParcelRow) return;
    exportCsv([selectedParcelRow]);
  });
}
if ($psCopySource) {
  // Phase 6 wires the real source-note builder. For now we surface
  // a basic citation so the button is functional rather than dead.
  $psCopySource.addEventListener('click', async () => {
    if (!selectedParcelRow) return;
    const p = selectedParcelRow.parcel?.properties || {};
    const note = `Parcel data reviewed using Manitoba Open Data (Roll Entry, Zoning By-Laws, Development Plan Designations) on ${today()}. Roll #${p.Roll_No_Txt || '—'}, ${p.Muni_Name_With_Typ || '—'}. Zoning and development plan designations were matched by spatial overlap and should be verified with the applicable municipality, planning district, or Manitoba Assessment Online.`;
    try {
      await navigator.clipboard.writeText(note);
      const prev = $psCopySource.textContent;
      $psCopySource.textContent = 'Copied';
      setTimeout(() => { $psCopySource.textContent = prev; }, 1500);
    } catch (err) {
      console.warn('Copy source note failed', err);
    }
  });
}

/**
 * Set the visible text of an overlay toggle button without nuking
 * the coloured dot or any other inner markup. The Phase 3 markup
 * wraps the label in `<span class="overlay-btn-label">`; if that
 * span exists, write to it. Falls back to plain textContent for
 * buttons that don't follow the convention (defensive, shouldn't
 * happen in current markup).
 */
function setOverlayBtnLabel(btn, text) {
  if (!btn) return;
  const label = btn.querySelector(':scope > .overlay-btn-label');
  if (label) {
    label.textContent = text;
  } else {
    btn.textContent = text;
  }
}

async function toggleAuxOverlay(which) {
  const meta = AUX_META[which];
  const btn = meta.btn();
  const wasActive = btn.classList.contains('active');
  const visible = !wasActive;
  setOverlayPressed(btn, visible);
  setOverlayBtnLabel(btn, visible ? meta.on : meta.off);
  await mapReady;
  if (visible && !auxLoaded[which]) {
    btn.disabled = true;
    setOverlayBtnLabel(btn, meta.busy);
    try {
      const fc = await meta.fetch();
      auxData[which] = fc;
      meta.setData(map, fc);
      auxLoaded[which] = true;
      if (which === 'muniParcels') muniParcelsLoadedFor = muniParcelsLoadKey();
    } catch (err) {
      console.warn(`${which} fetch failed`, err);
      setOverlayPressed(btn, false);
      setOverlayBtnLabel(btn, meta.off);
      btn.disabled = false;
      // The parcel fabric is the one overlay whose failure is otherwise
      // indistinguishable from an empty result, so say so on screen rather
      // than only in the console. See AUX_META.muniParcels.fetch.
      if (which === 'muniParcels') {
        setCount(`Assessment Parcels could not load: ${err.message}`);
      }
      if (which === 'dwellingUnits') {
        setCount(`Dwelling Units cannot be shown: ${err.message}`);
      }
      if (which === 'priorOutlines') {
        setCount(`Prior outlines cannot be shown: ${err.message}.`);
      }
      return;
    }
    btn.disabled = false;
    setOverlayBtnLabel(btn, meta.on);
  }
  meta.setVis(map, visible);
  // The AADT-colour legend rides along with the Flow toggle so the user
  // can read what each segment colour means. Only one place toggles it.
  if (which === 'flow' && $flowLegend) $flowLegend.hidden = !visible;
  // Traffic Counts ('stations') has no legend on purpose: the highway/town
  // marker distinction is covered by the toggle tooltip and the station
  // popup, and a key for it added little (removed 2026-09-14).
  // The flood legend lists every ACTIVE group, so any one of the five
  // changing state redraws the whole box rather than toggling a row.
  if (which.startsWith('flood:')) renderFloodLegend();
}

// ---------- UI helpers ----------

// Phase 7: status messages mirror to the new results-status bar
// above the table so the user sees search progress next to the
// table even when the sidebar has scrolled off-screen. Lookup is
// lazy inside the call rather than module-scope const so setCount
// (a hoisted function declaration) can be invoked from any code
// path during module init without a TDZ error — the const form
// of the same lookup tripped TDZ when setCount was reached before
// its declaration line during sales upload boot-strapping.
// ---------------------------------------------------------------------------
// "The results are still settling" signal
//
// A search writes its counts as soon as it has them, but work keeps changing
// the map and the grid afterwards: the zoning and soil fetches, and above all
// the soil-composition join, which is deferred into an idle slot and takes
// twenty-odd seconds on a busy muni. For that whole window the status line
// reads as a finished result — "1302 of 1302 sales plotted across 538 parcels
// · 2 duplicate rows merged · …" — while the map underneath is still moving.
// Jason (2026-08-20): "results seem wrong for a minute or more … some
// indication that refresh of results on map and grid is still happening would
// be helpful."
//
// Two sources feed it. Some call sites already end their message with
// "· Loading …", the established convention, so the trailing ellipsis is
// honoured directly. The composition join had NO status signal at all — it
// only relabelled the CLI toggle button, which is somewhere else on the page
// entirely — so beginCliOp/endCliOp now drive this counter too.
//
// Errors win: a failed search is not "still working", and showing a spinner
// on one would be a lie that never resolves.
let resultsSettlingOps = 0;
let resultsSettlingLabel = '';
let lastCountText = '';

function beginResultsSettling(label = 'Still updating the map…') {
  resultsSettlingOps += 1;
  resultsSettlingLabel = label;
  renderResultsStatus();
}
function endResultsSettling() {
  resultsSettlingOps = Math.max(0, resultsSettlingOps - 1);
  if (resultsSettlingOps === 0) resultsSettlingLabel = '';
  renderResultsStatus();
}

/** Repaint #results-status from the last count text plus the busy state.
 *  Split out of setCount so the busy state can change without a caller
 *  having to re-send the same message. */
function renderResultsStatus() {
  updateRollSummary();
  const el = document.getElementById('results-status');
  if (!el) return;
  const base = lastCountText.trim();
  const looksLikeError = /failed|error|rate-limit|couldn't|no parcels|no usable|no matching/i.test(base);
  // A trailing ellipsis is the existing convention for "this message is not
  // the final word" — several call sites already end theirs that way.
  const saysSoAlready = /…\s*$/.test(base);
  const busy = !looksLikeError && (resultsSettlingOps > 0 || saysSoAlready);
  // Say it in WORDS, not only with the spinner. Jason's browser reports
  // prefers-reduced-motion, so for him the spinner is a static ring — and a
  // static ring next to a finished-looking sentence is decoration, not a
  // signal. The label also names the work rather than making the reader
  // guess how long a bare spinner means.
  let text = busy && !saysSoAlready && base && resultsSettlingLabel
    ? `${base} · ${resultsSettlingLabel}`
    : base;
  // Culled rows are stated, always. The grid still lists them (dimmed), so
  // without this line the map, the export and the charts would all be
  // quietly narrower than the row count sitting right next to them.
  const culled = deselectedCount(currentRows);
  if (culled > 0 && text) {
    // Name only the consumers actually in play: a property search has no
    // charts, and listing one would send the reader looking for a tab that
    // is not there.
    const where = $resultsTable?.classList.contains('sales-mode')
      ? 'map/export/charts'
      : 'map/export';
    text += ` · ${culled} unticked, hidden from ${where}`;
  }
  // The grid has one row per parcel per sale, so a multi-parcel sale is
  // several rows here and ONE sale on the Sales Charts page. Say so whenever
  // the two numbers differ, or "55 sales" here sits beside "50 sales" there.
  // The wording rule holds while overlays are still loading too (the busy
  // line used to say "55 of 55 sales" and then switch); only the longer
  // explanation waits for the finished line.
  if (text && !looksLikeError && $resultsTable?.classList.contains('sales-mode')) {
    const ticked = currentRows.filter(rowIsSelected);
    const ids = new Set(ticked.map((r, i) => r?.parcel?.properties?._saleGroupId ?? `row:${i}`));
    if (ids.size > 0 && ids.size !== ticked.length) {
      // The lead count is grid rows; call it that here, where it differs.
      text = text.replace(/^(\d+ of \d+) sales (plotted|shown)/, '$1 sale rows $2');
      if (!busy) text += ` · ${ticked.length} rows are ${ids.size} sales on the charts (a multi-parcel sale has one row per parcel)`;
    }
  }
  el.textContent = text;
  // "(see panel)" points at the skipped-rows panel at the foot of the
  // sidebar; make the words a button that opens it and brings it into view.
  const cut = text.indexOf('see panel');
  const $panel = document.getElementById('unmatched-panel');
  if (cut >= 0 && $panel && !$panel.hidden) {
    const $btn = document.createElement('button');
    $btn.type = 'button';
    $btn.className = 'results-status-link';
    $btn.textContent = 'see panel';
    $btn.addEventListener('click', revealUnmatchedPanel);
    el.textContent = '';
    el.append(text.slice(0, cut), $btn, text.slice(cut + 'see panel'.length));
  }
  el.classList.toggle('is-empty', text === '');
  el.classList.toggle('results-status-error', looksLikeError);
  el.classList.toggle('results-status-busy', busy);
}

// ---------- Roll summary (toolbar) ----------
// Distinct roll numbers among the rows the grid shows AND has ticked (the
// same set the map and the export carry), their total area, and a Copy rolls
// button that joins them with | (Winnipeg parity, 2026-11-25). Deduped on
// municipality + roll so a parcel that sold twice counts its land once, while
// the same roll number in two municipalities stays two parcels. The area is
// the grid's own Acres figure (rowSizeAcres), so the total matches the column.

function rollSummaryRows() {
  const seen = new Map();
  for (const r of currentRows || []) {
    if (!rowIsSelected(r)) continue;
    const p = r.parcel?.properties || {};
    const roll = displayRoll(p.Roll_No_Txt ?? p.TaxID ?? '').trim();
    if (!roll) continue;
    const key = `${p.Municipality ?? p.Muni_Name_With_Typ ?? ''}|${roll}`;
    if (seen.has(key)) continue;
    let acres = NaN;
    try { acres = Number(rowSizeAcres(p, parcelAcres(r.parcel))); } catch { /* no area */ }
    seen.set(key, {
      roll,
      acres,
      du: Number(p.Dwelling_Units),
      value: Number(parseTotalValue(p.Total_Value)),
    });
  }
  return seen;
}

function updateRollSummary() {
  const box = document.getElementById('roll-summary');
  const text = document.getElementById('roll-summary-text');
  keepBtnPainter?.();
  if (!box || !text) return;
  const rows = [...rollSummaryRows().values()];
  if (!rows.length) { box.hidden = true; return; }
  let ac = 0;
  let missing = 0;
  let du = 0;
  let value = 0;
  for (const r of rows) {
    if (Number.isFinite(r.acres) && r.acres > 0) ac += r.acres;
    else missing += 1;
    if (Number.isFinite(r.du) && r.du > 0) du += r.du;
    if (Number.isFinite(r.value) && r.value > 0) value += r.value;
  }
  const n = rows.length;
  // "parcels", the word the status line uses for the same distinct rolls
  // (2026-12-02: one vocabulary; the Copy button still copies roll numbers).
  const parts = [`${n} parcel${n === 1 ? '' : 's'}`];
  if (ac > 0) {
    const sf = Math.round(ac * 43560).toLocaleString('en-CA');
    parts.push(`land ${sf} sf (${ac < 10 ? ac.toFixed(2) : ac.toFixed(1)} ac)`);
  }
  if (missing > 0) parts.push(`${missing} without an area`);
  // Dwelling units and total assessed value of the same rolls (Jason,
  // 2026-11-25), as the grid's DU and Assessment columns have them.
  parts.push(`${du.toLocaleString('en-CA')} DU`);
  if (value > 0) parts.push(`assessed ${fmtCurrency(value)}`);
  text.textContent = parts.join(' · ');
  text.title = missing > 0
    ? `Total area of ${n - missing} of ${n} parcels (distinct rolls), as the grid's Acres column shows it; ${missing} have none.`
    : `Total area of the ${n} parcels (distinct rolls) in the ticked rows, as the grid's Acres column shows it.`;
  text.title += ' Dwelling units and assessed value are the totals of the same parcels.';
  box.hidden = false;
}

// ---------- Kept parcels ----------
// A cart built up one search at a time (lib/keptParcels.js has the why;
// ported from Winnipeg, 2026-12-08). Keep beside Search adds the ticked
// rows, with their outlines; Keep in a popup (result, sale or fabric
// parcel) adds municipality + roll alone and the outline is fetched here.
// The tray lists them; Show all runs them as one parcel-key search, the
// same path Import list takes. This visit only, so a reload asks first.

/** The kept key of a grid row's parcel, or '' when it has no muni/roll. */
function rowKeptKey(r) {
  const p = r?.parcel?.properties || {};
  return keptKey(muniNoFromProps(p), p.Roll_No_Txt);
}

/**
 * Draw the kept outlines, minus any kept parcel that is in the current
 * results: there it already has the results' own shading, and magenta on
 * top reads as a second style (Winnipeg, Jason 2026-12-08). So magenta
 * marks only kept parcels OUTSIDE this search; after Show all there is none.
 */
function refreshKeptLayer() {
  const shown = new Set();
  for (const r of currentRows || []) {
    const k = rowKeptKey(r);
    if (k) shown.add(k);
  }
  const fc = keptParcels.toFeatureCollection();
  fc.features = fc.features.filter((f) => !shown.has(f.properties.kept_key));
  mapReady.then(() => setKeptData(map, fc));
}

/** Show all: the kept set as one Import-list-style search. */
function showAllKept() {
  const keys = keptParcels.parcelKeys();
  if (!keys.length) return;
  if (getActiveTab() !== 'property') setActiveTab('property', { skipFocus: true });
  // The live query ANDs the roll / address fields and a picked
  // municipality onto the parcel keys, which would drop kept parcels from
  // every other RM; clear them, as Import list does.
  clearRollAddress();
  if ($municipality.value) {
    $municipality.value = '';
    $municipality.dispatchEvent(new Event('change', { bubbles: true }));
  }
  listParcelKeys = keys;
  listSource = 'kept';
  listMatchedMunis = null;
  listUnresolvedRows = [];
  listImportNotices = null;
  listSiteByKey = null;
  renderListPill();
  renderListUnresolvedDrawer();
  runSearch();
}

function wireKeptParcels() {
  const $tray = document.getElementById('kept-tray');
  const $title = document.getElementById('kept-tray-title');
  const $list = document.getElementById('kept-tray-list');
  const $keep = document.getElementById('roll-keep-btn');

  /** The ticked rows' parcels, one per municipality + roll. */
  const tickedParcels = () => {
    const out = new Map();
    for (const r of currentRows || []) {
      if (!rowIsSelected(r)) continue;
      const k = rowKeptKey(r);
      if (!k || out.has(k)) continue;
      const p = r.parcel.properties;
      out.set(k, {
        muniNo: muniNoFromProps(p),
        roll: p.Roll_No_Txt,
        muni: muniNameFromProps(p) || '',
        address: p.Property_Address || '',
        geometry: r.parcel.geometry || null,
      });
    }
    return [...out.values()];
  };

  const paintKeepBtn = () => {
    refreshKeptLayer();
    if (!$keep) return;
    const sales = document.body.classList.contains('sales-mode');
    const list = sales ? [] : tickedParcels();
    const fresh = list.filter((p) => !keptParcels.has(p.muniNo, p.roll)).length;
    // Nothing to keep until a Property Search has results; and a set
    // already kept says so rather than offering to keep it again.
    $keep.disabled = fresh === 0;
    // 📌 + label + count. The label hides when the row is too narrow for
    // four buttons on one line (style.css container query), leaving 📌 2.
    const done = list.length && !fresh;
    $keep.innerHTML = '<span class="keep-pin" aria-hidden="true">📌</span>'
      + `<span class="keep-label">${done ? 'Kept' : 'Keep'}</span>`
      + (done ? '<span class="keep-n">✓</span>' : fresh > 1 ? `<span class="keep-n">${fresh}</span>` : '');
    $keep.setAttribute('aria-label', done ? 'Kept' : `Keep${fresh > 1 ? ` ${fresh}` : ''}`);
    $keep.title = sales
      ? 'Keep adds Property Search results. In Sales Analysis, use Keep in a sale\'s map popup.'
      : 'Add this search\'s ticked parcels to Kept parcels, so the next search can be mapped together with them';
  };
  // updateRollSummary / clearTable call this so the button and the magenta
  // layer follow the grid.
  keepBtnPainter = paintKeepBtn;

  const paintTray = () => {
    const items = keptParcels.list();
    if ($tray) $tray.hidden = items.length === 0;
    if ($title) $title.textContent = `Kept parcels (${items.length})`;
    if ($list) {
      $list.textContent = '';
      for (const p of items) {
        const li = document.createElement('li');
        const addr = document.createElement('span');
        addr.className = 'kept-tray-addr';
        addr.textContent = p.address || (p.geometry ? '(no civic address)' : '(address pending)');
        addr.title = [p.address, p.muni].filter(Boolean).join(', ') || addr.textContent;
        const roll = document.createElement('span');
        roll.className = 'kept-tray-roll';
        roll.textContent = displayRoll(p.roll);
        roll.title = p.muni ? `Roll ${displayRoll(p.roll)}, ${p.muni}` : `Roll ${displayRoll(p.roll)}`;
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'kept-tray-remove';
        x.textContent = '×';
        x.title = `Remove ${addr.textContent} from Kept parcels`;
        x.addEventListener('click', () => keptParcels.remove(p.muniNo, p.roll));
        li.append(addr, roll, x);
        $list.appendChild(li);
      }
    }
    paintKeepBtn();
  };

  // Outlines (and addresses) for popup Keeps, which arrive as a key alone.
  let fetching = false;
  const fillMissing = async () => {
    if (fetching) return;
    const need = keptParcels.missingGeometry();
    if (!need.length) return;
    fetching = true;
    try {
      const fc = await searchParcels({
        parcelKeys: need.map((p) => ({ muni_no: p.muniNo, roll_no_txt: p.roll })),
      });
      keptParcels.add((fc?.features || []).map((f) => ({
        muniNo: muniNoFromProps(f.properties),
        roll: f.properties?.Roll_No_Txt,
        muni: muniNameFromProps(f.properties) || '',
        address: f.properties?.Property_Address || '',
        geometry: f.geometry,
      })));
    } catch (err) {
      console.warn('Kept parcels: outline lookup failed', err);
    } finally {
      fetching = false;
    }
    // Anything kept while that was in flight.
    const asked = new Set(need.map((p) => p.key));
    if (keptParcels.missingGeometry().some((p) => !asked.has(p.key))) fillMissing();
  };

  keptParcels.onChange(() => { paintTray(); fillMissing(); });

  $keep?.addEventListener('click', () => keptParcels.add(tickedParcels()));
  document.getElementById('kept-show-all')?.addEventListener('click', showAllKept);
  document.getElementById('kept-clear')?.addEventListener('click', () => {
    if (keptParcels.size > 1 && !confirm(`Clear all ${keptParcels.size} kept parcels?`)) return;
    keptParcels.clear();
  });
  const $copy = document.getElementById('kept-copy');
  $copy?.addEventListener('click', async () => {
    const text = keptParcels.rollsText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      $copy.textContent = 'Copied ✓';
    } catch {
      $copy.textContent = 'Copy failed';
    }
    setTimeout(() => { $copy.textContent = 'Copy rolls'; }, 1400);
  });

  // This visit only: a reload or tab close would silently lose the list.
  window.addEventListener('beforeunload', (e) => {
    if (keptParcels.size === 0) return;
    e.preventDefault();
    e.returnValue = '';
  });

  paintTray();
}

function wireRollSummary() {
  const btn = document.getElementById('roll-copy-btn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const rolls = [...new Set([...rollSummaryRows().values()].map((v) => v.roll))];
    if (!rolls.length) return;
    const textOut = rolls.join('|');
    const flash = (msg) => {
      btn.textContent = msg;
      setTimeout(() => { btn.textContent = 'Copy rolls'; }, 1400);
    };
    const legacy = () => {
      const ta = document.createElement('textarea');
      ta.value = textOut;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok;
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
      flash(ok ? `Copied ${rolls.length}` : 'Copy failed');
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(textOut).then(() => flash(`Copied ${rolls.length}`), legacy);
    } else {
      legacy();
    }
  });
}
wireRollSummary();

function setCount(text) {
  lastCountText = text ?? '';
  $count.textContent = text;
  renderResultsStatus();
}
/** The Cancel row under the status line, for a running Property Search. */
function showSearchProgress(anyMuni) {
  const $row = document.getElementById('search-progress');
  const $hint = document.getElementById('search-progress-hint');
  if (!$row) return;
  if ($hint) {
    $hint.textContent = anyMuni
      ? 'A province-wide search can take 15 seconds or more. Picking a municipality first is much faster.'
      : '';
  }
  $row.hidden = false;
}
// Soft cancel: the requests already sent run to completion in the background,
// but bumping the generation makes the search drop their results at its next
// step (searchSuperseded), exactly as starting a newer search would. A
// superseded run leaves the busy state alone, so it is cleared here.
document.getElementById('search-cancel')?.addEventListener('click', () => {
  salesEnrichmentGeneration += 1;
  setBusy(false);
  // Rows may already be in the grid, with only the zoning and soil lookups
  // still running; say what is on screen rather than a bare "cancelled".
  const n = currentRows.length;
  setCount(n > 0
    ? `Search cancelled · ${n} ${n === 1 ? 'parcel' : 'parcels'} shown, zoning and other lookups not finished`
    : 'Search cancelled.');
});
function setBusy(busy) {
  if (!busy) {
    const $row = document.getElementById('search-progress');
    if ($row) $row.hidden = true;
  }
  $search.disabled = busy;
  // The idle label carries the same glyph index.html ships with; resetting
  // to bare 'Search' dropped the magnifier after the first search.
  $search.textContent = busy ? 'Searching…' : 'Search';  // icon drawn from data-icon
}

/** Hard-reset the page. A full reload + cache clear guarantees every
 *  piece of state — inputs, table, sort, map zoom, overlay toggles,
 *  in-flight requests, AND every cached overlay/dropdown — goes back
 *  to first-load. Walks every storage type the app touches: IDB
 *  (current primary), localStorage (fallback + legacy), and
 *  sessionStorage (older builds). The IDB pass is best-effort and
 *  intentionally doesn't block the reload — the page is going away
 *  anyway, and IDB wipes complete in the background. */
function clearAll() {
  // Fire-and-forget IDB clear. clearAllCache is async; we don't await
  // because the page reload below will tear down the IDB connection
  // gracefully and any in-flight delete completes server-side.
  try { clearAllCacheModule().catch(() => {}); } catch { /* ignore */ }
  try { sessionStorage.clear(); } catch { /* private mode quota errors etc. */ }
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('mbpsCache.')) localStorage.removeItem(k);
    }
  } catch { /* private mode etc. */ }
  // Reload onto the clean path with NO query string + NO hash. Earlier
  // versions appended `window.location.search`, which carried the
  // encoded URL-state params (muni, roll, address, vacant-threshold,
  // etc.) into the reload — `applyUrlStateToInputs(initialUrlState)`
  // then re-populated every form field at boot, so the page came back
  // looking like the search had just been re-run. The user's complaint
  // was exactly this: Clear didn't actually clear.
  //
  // The ONE thing carried over is which tab you were on. Clear empties the
  // work; it is not a request to be moved to a different part of the app,
  // and landing back on Property Search after clearing a sales set meant
  // navigating back every time. `t` is the URL-state schema's own tab
  // param, so this reuses the existing round-trip rather than inventing a
  // second mechanism.
  const tab = getActiveTab() === 'sales' ? '?t=sales' : '';
  window.location.href = window.location.pathname + tab;
}

/**
 * Clear Roll/Address (Jason, 2026-10-06): empty the Roll # chips, the whole
 * civic-address row and the results, but keep the municipality — the way to
 * move on to the next property in the same muni without Clear All's reload
 * throwing away the selection, overlays and map position.
 *
 * The chips live in lib/chipInput.js's closure, so the hidden value needs the
 * reseed event to take the chips with it, plus `change` for the URL-state
 * writer; any half-typed roll in the text box goes too. The map is emptied
 * without a refit so the view stays where the user left it.
 */
function clearRollAddress() {
  if ($roll) {
    $roll.value = '';
    $roll.dispatchEvent(new CustomEvent('chip-input:reseed', { bubbles: true }));
    $roll.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const $rollText = $rollChip?.querySelector('.chip-input-text');
  if ($rollText) $rollText.value = '';
  for (const el of [$addressFrom, $addressTo, $addressStreet, $addressType, $addressDir]) {
    if (!el || !el.value) continue;
    el.value = '';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  clearTable();
  setMapData(EMPTY_FC, EMPTY_FC, EMPTY_FC, { fit: false });
  setCount('');
  $rollText?.focus();
}

/**
 * Empty every control in the Additional Searches group (Jason, 2026-12-14):
 * the Clear Roll/Addy button takes these with it, since a legal, condo or
 * section-township-range criterion left behind in the collapsed group would
 * silently narrow the next property's search. Walks the group rather than a
 * list of ids so a control added later is covered. `change` drives each
 * field's own handler (du-mode disabling its # box, the URL-state writer) and
 * the summary badge.
 */
function clearAdditionalSearches() {
  if (!$advancedFiltersGroup) return;
  for (const el of $advancedFiltersGroup.querySelectorAll('input, select')) {
    if (el.type === 'file' || el.type === 'checkbox' || el.type === 'radio') continue;
    if (!el.value) continue;
    el.value = '';
    if (el.tagName === 'INPUT') el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  renderAdvancedFilterBadge();
}

function clearTable() {
  $tbody.innerHTML = '';
  currentRows = [];
  // Whatever an overlay had put here is gone, so it no longer has a grid to
  // hand back when it is switched off (regrantResultsGrid).
  overlayGridOwner = null;
  propertySearchShown = false;
  setExportEnabled(false);
  keepBtnPainter?.();
}

/**
 * Drop the loaded sales result set — table, map and the filter option lists
 * derived from it — WITHOUT touching the sales-database panel's municipality
 * selection or any sidebar filter the user typed.
 *
 * Exists because a sales-database Search had no way to fail loudly. Every
 * early exit on that path — the date/type window excluding every sale, a CSV
 * that parsed to no usable rows, a thrown lookup — just set a status line and
 * returned, leaving the PREVIOUS search's rows sitting on the table and the
 * map. Switching Sale type from ICI to Residential bare land and hitting
 * Search therefore looked like the button had done nothing, when in fact it
 * had run and found nothing to show (Jason, 2026-08-19).
 *
 * Called at the start of every sales-DB search rather than only on the empty
 * paths, so no future early return can reintroduce the same class of bug.
 * Deliberately NOT a Clear: the selection is what the user is iterating on.
 */
function clearSalesResults() {
  clearTable();
  csvFullRows = null;
  loadedSalesRecords = null;
  csvFullBaseMsg = '';
  csvMatchedMunis = null;
  lastSalesWaterfall = null;
  lastAdfRows = null;
  lastSalesLookupWarning = '';
  // The narrowing baseline goes with the rows it described. Left standing,
  // it would let the next result set be narrowed against a municipality set
  // that search never loaded.
  salesMuniLoaded = null;
  // These lists were derived from the results just dropped, so leaving them
  // up would offer zone codes and structure types nothing can match. Same
  // reasoning — and the same three calls — as runSearch's reset.
  zoningFilter.setOptions([]);
  zoneCatFilter.setOptions([]);
  primaryPropFilter.setGroups([]);
  resetWaterFilterBase();
  renderUnmatchedPanel([]);
  setMapData(EMPTY_FC, EMPTY_FC, EMPTY_FC, { fit: false });
}

// $paginator + PAGE_SIZE + currentPage all live near the top of the
// module so renderTable / paginator helpers can read them without
// hitting TDZ during early code paths (sales-CSV upload via the
// recent-uploads dropdown, etc).

function renderTable(rows, { resetPage = true } = {}) {
  $tbody.innerHTML = '';
  // Reveal the two water-rights columns exactly while a WALLAS overlay
  // (or one of its search filters) is active — same mode-class pattern
  // the MASC Risk Area column uses. Re-evaluated on every render so the
  // columns appear and disappear with the toggles.
  if ($resultsTable) $resultsTable.classList.toggle('water-mode', wantsWaterRightsEnrichment());
  currentRows = rows;
  updateRollSummary();
  // Prior outlines follow the result munis while that overlay is on (no-op
  // when it is off or the munis are unchanged).
  refreshPriorOutlinesForResults();
  rowFeatureMap.clear();
  // A fresh fill takes the grid away from whichever overlay had it, so
  // switching that overlay off no longer hands these rows to another one (see
  // regrantResultsGrid). The show*Results() paths claim it back on the line
  // after their own render. A re-render in place — a sort, a page, an
  // enrichment pass — is not a new set and leaves ownership where it is.
  if (resetPage) { overlayGridOwner = null; currentPage = 0; }
  // A new result set on a phone: the sheet may be peeked down to show the
  // map, and results that land under a 64px strip look like no results at
  // all. No-op on desktop and on a sort/page re-render in place.
  if (resetPage && rows.length) ensureSheetVisible();
  const sorted = sortRows(rows);
  // Clamp currentPage in case the row set shrank below it (filter
  // change, sales-CSV reload, etc).
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  if (currentPage >= pageCount) currentPage = pageCount - 1;
  if (currentPage < 0) currentPage = 0;
  const pageStart = currentPage * PAGE_SIZE;
  const pageEnd   = Math.min(pageStart + PAGE_SIZE, sorted.length);
  const pageRows  = sorted.slice(pageStart, pageEnd);
  // Stamp far-flung reasons across the FULL sorted set (not the page
  // slice) so the map popups match the grid and the sidebar tally
  // doesn't change as the user pages.
  applyFarFlungFlags(sorted);
  // Outlier detection on $/Acre — compute mean + σ across the FULL
  // sorted set (not the page slice) so thresholds don't shift as the
  // user pages. Quietly skips when fewer than 3 rows have a real
  // $/Acre value (too few for a meaningful σ). The .outlier class
  // adds a subtle background so the appraiser can spot likely
  // outliers at a glance without it dominating the table.
  const outlierThresholds = computePpaOutlierThresholds(sorted);
  const frag = document.createDocumentFragment();
  for (let pageIdx = 0; pageIdx < pageRows.length; pageIdx++) {
    const row = pageRows[pageIdx];
    const p = row.parcel.properties || {};
    const tr = document.createElement('tr');
    if (p._rowKey != null) {
      tr.dataset.rowKey = String(p._rowKey);
      if (row.parcel.geometry) rowFeatureMap.set(String(p._rowKey), row.parcel);
    }
    // Multi-parcel sale grouping. When a sale group has more than one
    // parcel AND the sibling rows happen to be adjacent in the
    // current sort order, mark first/middle/last/solo so the table
    // can connect them visually (left stripe + tint). Solo means the
    // group has >1 parcel but the row's adjacent neighbours are
    // different sales — still part of a group, but not adjacent.
    const gid = p._saleGroupId;
    const gsize = Number(p._saleGroupSize) || 0;
    if (gid != null && gsize > 1) {
      const prevGid = pageIdx > 0 ? pageRows[pageIdx - 1].parcel.properties?._saleGroupId : null;
      const nextGid = pageIdx < pageRows.length - 1 ? pageRows[pageIdx + 1].parcel.properties?._saleGroupId : null;
      tr.dataset.groupPos = groupPosition(prevGid, gid, nextGid);
      tr.dataset.groupSize = String(gsize);
      // Tooltip hint when the row has unique sibling info.
      if (!tr.title && Array.isArray(p._saleGroupRolls) && p._saleGroupRolls.length > 1) {
        tr.title = `Part of a ${gsize}-parcel sale (rolls: ${p._saleGroupRolls.join(', ')})`;
      }
    }
    // Outlier tag — only fires in sales-mode and only on rows whose
    // $/Acre exists. CSS rules in style.css gate visibility on
    // body.sales-mode so non-sales searches don't get flagged.
    if (outlierThresholds && p._saleGroupPpa != null) {
      const ppa = Number(p._saleGroupPpa);
      if (Number.isFinite(ppa) && (ppa < outlierThresholds.lo || ppa > outlierThresholds.hi)) {
        tr.classList.add('outlier');
        tr.title = `Outlier: $/Acre ${fmtCurrency(ppa)} is more than 2σ from the filtered mean ${fmtCurrency(outlierThresholds.mean)}`;
      }
    }
    // Starred row shading. The row click handler keeps the in-memory
    // Set in sync; this branch pre-applies the class at render time
    // so an upload-with-existing-favourites (page reloaded, CSV
    // re-uploaded) lights up its starred rows immediately. The map
    // feature-state is re-applied by applyStarredFromFavorites after
    // the FC reaches the source.
    const favKey = parcelLegalKey(p);
    if (favKey && favoriteKeys.has(favKey)) tr.classList.add('starred');
    if (!rowIsSelected(row)) tr.classList.add('deselected');
    tr.classList.add('clickable');
    if (!tr.title) tr.title = 'Click to zoom map to this parcel';
    tr.addEventListener('click', () => {
      const f = rowFeatureMap.get(tr.dataset.rowKey);
      if (!f) return;
      // Phase 5: populate the parcel summary card above the table so
      // the user sees the full attribute payload without having to
      // scroll the wide row.
      populateSelectedParcel(row);
      mapReady.then(() => {
        flyToFeature(map, f);
        // Scroll the map back into view so the user actually sees the
        // parcel they clicked. Without this, large result sets push
        // the table well below the map and flyToFeature animates
        // off-screen. block:'start' aligns the top of the map with
        // the top of the viewport; smooth keeps it from being jarring.
        const mapEl = document.getElementById('map');
        if (mapEl) mapEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    const z1 = row.zoning[0]?.feature.properties || {};
    const z2 = row.zoning[1]?.feature.properties || {};
    const d1 = row.devPlan[0]?.feature.properties || {};
    const ac = parcelAcres(row.parcel);
    // Size columns follow the sale, not the current parcel; `ac` stays today's
    // figure for the polygon-sampled columns further down (land cover,
    // cultivation, soil), which measure the shape that is actually there.
    const acSize = rowSizeAcres(p, ac);

    // Zoning 2 only shown when its coverage is ≥ ZONE2_MIN_RATIO —
    // sub-1% slivers are usually GIS noise (boundary digitization
    // slop) and clutter the table. The zoning-code FILTER applies the
    // same gate; if either side changes threshold, change the shared
    // constant so the screen and the filter can never disagree.
    const z2ratio = row.zoning[1]?.ratio;
    const z2Show = Number.isFinite(z2ratio) && z2ratio >= ZONE2_MIN_RATIO;

    // Favourites star — sales-only column. The cell is always emitted
    // (so the table column count stays stable across modes); the CSS
    // .sales-only class hides it outside sales-mode. Click toggles
    // the in-memory Set + persists to localStorage; the cell's
    // appearance flips immediately via the class swap.
    // Map # — the leftmost callout number, hidden by CSS unless
    // #results carries .numbering-on. Must stay the FIRST cell so it
    // lines up with the first <th> (columns.js matches columns by
    // position).
    const seqCellEl = td(p._seq != null ? String(p._seq) : null, 'num');
    seqCellEl.classList.add('seq-col');
    tr.appendChild(seqCellEl);
    tr.appendChild(selectCell(row));
    tr.appendChild(favoriteCell(row));
    tr.appendChild(rollNumberCell(p));
    // Muni code (the integer authority prefix in Municipality, e.g.
    // 600 for "600 - RM OF HEADINGLEY"). Useful for joining external
    // spreadsheets keyed by muni_no without re-parsing the
    // human-readable name.
    const muniNo = muniNoFromProps(p);
    tr.appendChild(td(muniNo != null ? String(muniNo) : null, 'num'));
    // Municipality name — positional, in step with the data-col="muniname"
    // <th> right after Muni #.
    tr.appendChild(td(muniNameFromProps(p)));
    // Sale Date / Sale Price cells — always emitted, hidden by CSS
    // unless #results carries the sales-mode class (toggled by
    // handleSalesUpload). Lets the columns appear/disappear without
    // re-renders when the user uploads a CSV.
    const saleDateCell = td(p._saleDate || null);
    saleDateCell.classList.add('sales-only');
    // Repeat sale — this parcel transacted more than once in the upload
    // and so occupies more than one row. Without a marker the rows read
    // as an accidental duplicate rather than a second transaction of the
    // same land, which is exactly the comparison an appraiser wants.
    const saleCount = Number(p._saleCount);
    if (Number.isFinite(saleCount) && saleCount > 1) {
      const badge = document.createElement('span');
      badge.className = 'repeat-sale-badge';
      badge.textContent = `${Number(p._saleSeq ?? 0) + 1}/${saleCount}`;
      badge.title = `Sale ${Number(p._saleSeq ?? 0) + 1} of ${saleCount} for this parcel `
                  + '(most recent first)';
      saleDateCell.appendChild(document.createTextNode(' '));
      saleDateCell.appendChild(badge);
    }
    tr.appendChild(saleDateCell);
    const salePriceCell = td(p._salePrice || null);
    salePriceCell.classList.add('sales-only', 'num');
    tr.appendChild(salePriceCell);
    // Sale Type Group — MAO's category for the sale. Must stay positionally
    // in step with its th (between Sale Price and Primary Property): the
    // visibility pass matches tds to ths by index, not by name.
    const saleTypeCell = td(p._saleTypeGroup || null);
    saleTypeCell.classList.add('sales-only');
    tr.appendChild(saleTypeCell);
    // Primary Property. Positional, like every other cell here — the tds
    // carry no data-col of their own, so this must stay in step with the
    // <th> order in index.html.
    const primaryPropCell = td(p._primaryProperty || null);
    primaryPropCell.classList.add('sales-only');
    tr.appendChild(primaryPropCell);
    // N1 ID — positional like every cell here; must stay in step with the
    // data-col="n1id" <th> right after Primary Property.
    const n1Cell = n1IdCell(p);
    n1Cell.classList.add('sales-only');
    tr.appendChild(n1Cell);
    // Multi-parcel-sale group columns. Identical for every parcel
    // in the same sale. Empty (single-cell dash) for non-grouped
    // single-parcel sales / no-sale rows.
    const groupSize = Number(p._saleGroupSize);
    const groupSizeCell = td(
      Number.isFinite(groupSize) && groupSize > 0 ? String(groupSize) : null,
      'num',
    );
    groupSizeCell.classList.add('sales-only');
    tr.appendChild(groupSizeCell);
    // NOTE: $/Lot is NOT emitted here any more — it moved down to close
    // the rate group after $/SF. The thead order changed to match.
    // Address + Zoning right after $/Lot so the appraiser sees
    // identifying info before the wide numeric block. These cells
    // are emitted in every mode (no sales-only class); the table's
    // thead order matches.
    tr.appendChild(td(p.Property_Address));
    tr.appendChild(td(badge(formatZoneCode(z1), 'badge-zone')));
    // Zoning Type. Blank rather than "(no category)" when there is no
    // zoning join at all — an empty cell reads as "not loaded", which is
    // the truth, whereas the label would assert the polygon was checked
    // and found blank. The filter still treats the two alike.
    tr.appendChild(td(row.zoning.length ? zoneCategoryLabel(z1.ZONE_CATEGORY) : null));
    // Sales-mode position for the Acres column. The basic-mode
    // Acres cell below carries the same value but with .basic-only
    // so only one is visible at a time.
    const rollSizeSalesCell = td(formatRollSize(p), 'num');
    rollSizeSalesCell.classList.add('sales-only');
    tr.appendChild(rollSizeSalesCell);
    const acresSalesCell = td(formatAcres(acSize), 'num');
    acresSalesCell.classList.add('sales-only');
    markAreaCheck(acresSalesCell, p);
    markMeasuredSize(acresSalesCell, p);
    tr.appendChild(acresSalesCell);
    // Boundary — is today's polygon still what sold? Sits immediately after
    // Acres because it qualifies that number: on a "Changed" row the at-sale
    // size could not be recovered, which is why Acres is often blank there.
    // The map already says this by drawing those parcels as pins; the grid
    // had no way to say it at all. Positional like every cell here — must
    // stay in step with the data-col="boundary" <th> between Acres and
    // Group Acres.
    const boundaryCell = td(boundaryTrustLabel(p._geomTrust), null, BOUNDARY_EMPTY_HINT);
    boundaryCell.classList.add('sales-only');
    if (p._geomTrust === 'withheld') boundaryCell.classList.add('boundary-changed');
    tr.appendChild(boundaryCell);
    // Outline at sale — the change-history verdict (stampSaleHistory). Same
    // positional rule: in step with the data-col="outline" <th> after Boundary.
    const outlineCell = td(p._histLabel || null, null, OUTLINE_EMPTY_HINT);
    outlineCell.classList.add('sales-only');
    if (p._histState === 'prior' || p._histState === 'ambiguous') outlineCell.classList.add('boundary-changed');
    tr.appendChild(outlineCell);
    // Group Acres sits between Acres and $/Acre: per-parcel size, then the
    // sale's total, then the rate that divides by it. Reading left to right
    // now shows where the rate comes from.
    const groupAcresCell = td(formatGroupAcres(p), 'num');
    groupAcresCell.classList.add('sales-only');
    // Mark the total when it differs from this parcel's own acreage, i.e. the
    // sale bought more land than the row describes. That is the whole reason
    // the column exists, and it is invisible on a row-by-row read otherwise.
    if (Number.isFinite(groupSize) && groupSize > 1) groupAcresCell.classList.add('group-total');
    tr.appendChild(groupAcresCell);
    // Group SF — same total, square feet. Positional like every cell here;
    // must stay in step with the data-col="groupsf" <th> between Group Acres
    // and $/Acre.
    const groupSfCell = td(formatGroupSf(p), 'num');
    groupSfCell.classList.add('sales-only');
    if (Number.isFinite(groupSize) && groupSize > 1) groupSfCell.classList.add('group-total');
    tr.appendChild(groupSfCell);
    const ppaCell = td(formatGroupPpa(p), 'num');
    ppaCell.classList.add('sales-only');
    // Far-flung marker rides on $/Acre deliberately: that's the number a
    // portfolio or estate sale distorts, so the warning belongs on the
    // figure it invalidates rather than on a group-size column the
    // Agricultural preset doesn't even show. Flag only — the row stays.
    if (p._farFlungReason) {
      const badge = document.createElement('span');
      badge.className = 'far-flung-badge';
      badge.textContent = `⚠ ${Math.round(p._saleGroupSpanKm)} km`;
      badge.title = p._farFlungReason;
      ppaCell.appendChild(document.createTextNode(' '));
      ppaCell.appendChild(badge);
    }
    tr.appendChild(ppaCell);
    const ppsfCell = td(formatGroupPpsf(p), 'num');
    ppsfCell.classList.add('sales-only');
    tr.appendChild(ppsfCell);
    const ppffCell = td(formatGroupPpff(p), 'num');
    ppffCell.classList.add('sales-only');
    tr.appendChild(ppffCell);
    // $/Lot closes the rate group, so the unit rates read together.
    const pplCell = td(formatGroupPpl(p), 'num');
    pplCell.classList.add('sales-only');
    tr.appendChild(pplCell);
    const distCell = td(formatDistanceKm(p), 'num');
    distCell.classList.add('sales-only', 'subj-col');
    tr.appendChild(distCell);
    const saleToAsmtCell = td(formatSaleToAsmt(p), 'num');
    saleToAsmtCell.classList.add('sales-only');
    tr.appendChild(saleToAsmtCell);
    // Per-parcel assessment block (Land $, Bldg $, Bldg %, Asmt Yr).
    // All four cells always emit so the sales-only column count stays
    // stable; values fall through to empty strings when the assessment
    // index didn't have the parcel.
    const landCell = td(formatCurrencyNumber(p._asmtLand), 'num');
    landCell.classList.add('sales-only');
    tr.appendChild(landCell);
    const bldgCell = td(formatCurrencyNumber(p._asmtBuildings), 'num');
    bldgCell.classList.add('sales-only');
    tr.appendChild(bldgCell);
    const bldgPctCell = td(formatBuildingPct(p._asmtPctBldg), 'num');
    bldgPctCell.classList.add('sales-only');
    tr.appendChild(bldgPctCell);
    const yearCell = td(formatAsmtYear(p._asmtYear), 'num');
    yearCell.classList.add('sales-only');
    tr.appendChild(yearCell);
    tr.appendChild(markTodayOnAsOfRow(legalCell(p), p));
    // Condo plan - unit. Positional: in step with the data-col="condo" <th>
    // between Legal and Title.
    tr.appendChild(td(condoUnitLabel(p._condoPlan, p._condoUnits) || null));
    tr.appendChild(markTodayOnAsOfRow(titleCell(p), p));
    tr.appendChild(td(formatPercent(row.zoning[0]?.ratio), 'num'));
    tr.appendChild(td(z2Show ? badge(formatZoneCode(z2), 'badge-zone') : null));
    tr.appendChild(td(bylawCellText(z1, 'ZBL')));
    // Dev-Plan cells get the .devplan-only class so they show/hide
    // with the Dev Plan Layer overlay toggle (CSS in style.css).
    const devNameCell = td(formatDes(d1));
    devNameCell.classList.add('devplan-only');
    tr.appendChild(devNameCell);
    const devBylawCell = td(bylawCellText(d1, 'DP_BYLAW'));
    devBylawCell.classList.add('devplan-only');
    tr.appendChild(devBylawCell);
    // MASC Rating and Risk Area are both stamped during enrichment
    // whether or not the MASC map overlay is on, so neither hides behind
    // the overlay toggle — the Columns gear governs them like any other
    // column.
    tr.appendChild(soilCell(p));
    tr.appendChild(td(p._soilRiskArea != null ? String(p._soilRiskArea) : null, 'num'));
    // CLI capability + Soil Type for the dominant (highest area-share)
    // soil — read directly from the stamped composition array. Empty
    // until the soil-survey join has run for this muni; the empty-cell
    // hint tells the user how to load it.
    tr.appendChild(td(dominantCliLabel(p), null, CLI_EMPTY_HINT));
    tr.appendChild(td(dominantSoilTypeLabel(p), null, SOIL_EMPTY_HINT));
    // Slope, as the numeric span across every soil class on the parcel
    // ("0 – 15%") rather than only the dominant soil's class — a quarter
    // that is half level and half moderately sloping should not read as
    // uniformly level. The per-soil breakdown goes on the title so the
    // cell stays narrow; td() only titles EMPTY cells, hence setting it
    // here. Empty string from slopeRangeText becomes null so td() renders
    // the em-dash + not-loaded hint.
    const slopeRange = parcelSlopeRange(p);
    const slopeCell = td(slopeRangeText(slopeRange) || null, null, SLOPE_EMPTY_HINT);
    if (slopeRange) slopeCell.title = slopeSummaryText(p, '\n');
    tr.appendChild(slopeCell);
    // Land Cover (dominant farmland bucket + share) and Cult % — both read
    // the headline source (headlineCover: the crop-inventory mix where the
    // parcel has one, else the Land Cover Register); blank otherwise.
    // Cult % is right-aligned numeric so it sorts/scans with the other rate
    // columns. Both carry the cross-check on hover and the ⚠ class when the
    // two sources disagree past COVER_DISAGREE_MIN. When the parcel IS over
    // the acreage threshold but neither stamp is present, the empty-cell
    // hint explains how land cover loads.
    const hc = headlineCover(p._landfacts, p._landCover, ac);
    tr.appendChild(landCoverCell(p, ac, hc));
    const cultPct = hc ? cultFraction(hc.lc) : null;
    const cultHint = (cultPct == null && Number(ac) > LAND_COVER_MIN_ACRES) ? LANDCOVER_EMPTY_HINT : undefined;
    const cultCell = td(cultPct != null ? formatPercent(cultPct) : null, 'num', cultHint);
    if (hc) {
      cultCell.title = coverCellTitle(hc);
      if (hc.flagged) cultCell.classList.add('lc-flagged');
    }
    tr.appendChild(cultCell);
    // Water influence is a pre-baked per-muni shard like land cover, NOT an
    // overlay-gated live fetch — so no .water-only class here. That class
    // belongs to the WALLAS tile/irrigation pair below, which really is gated
    // on their overlays being switched on.
    tr.appendChild(waterCell(p));
    const tileCell = tileDrainageCell(p);
    tileCell.classList.add('water-only');
    tr.appendChild(tileCell);
    const irrCell = irrigationCell(p);
    irrCell.classList.add('water-only');
    tr.appendChild(irrCell);
    tr.appendChild(td(badge(formatChanges(row), 'badge-amend')));
    tr.appendChild(td(formatDu(p.Dwelling_Units), 'num'));
    // Basic-mode position for Acres — hidden in sales mode (the
    // sales-only Acres cell above takes its place after $/Lot).
    const rollSizeBasicCell = td(formatRollSize(p), 'num');
    rollSizeBasicCell.classList.add('basic-only');
    tr.appendChild(rollSizeBasicCell);
    const acresBasicCell = td(formatAcres(acSize), 'num');
    acresBasicCell.classList.add('basic-only');
    markAreaCheck(acresBasicCell, p);
    markMeasuredSize(acresBasicCell, p);
    tr.appendChild(acresBasicCell);
    const sfCell = td(formatSf(acSize), 'num');
    markMeasuredSize(sfCell, p);
    tr.appendChild(sfCell);
    // Sides / Perimeter — positional, in step with the data-col="sides" and
    // data-col="perim" <th>s right after SF.
    const dims = rowDimensions(row);
    const sidesCell = td(formatSidesForGrid(dims) || null, 'dims-cell', DIMS_EMPTY_HINT);
    // The full list rides in the tooltip, so a summarised irregular parcel
    // still has its numbers one hover away (and in the CSV).
    if (dims) sidesCell.title = [formatSides(dims), rollFrontageNote(dims)].filter(Boolean).join('\n');
    tr.appendChild(sidesCell);
    tr.appendChild(td(dims ? formatFeet(dims.perimeterFt) : null, 'num', DIMS_EMPTY_HINT));
    tr.appendChild(assessmentCell(p));
    // Asmt $/DU — positional, in step with the data-col="perdu" <th> right
    // after Assessment.
    tr.appendChild(td(fmtCurrency(assessmentPerDu(parseTotalValue(p.Total_Value), p.Dwelling_Units)), 'num'));
    tr.appendChild(walkCell(row));
    tr.appendChild(floodCell(row));
    tr.appendChild(landfactsCell(row));
    tr.appendChild(mfnbCell(row));
    tr.appendChild(condoDevCell(row));
    tr.appendChild(streetViewCell(row));
    frag.appendChild(tr);
  }
  $tbody.appendChild(frag);
  // Phase 5: re-stamp column visibility after the rows are in the
  // DOM so hidden columns stay collapsed on every re-render (sort,
  // pagination, filter change, fresh search).
  applyColumnVisibility();
  // Phase 7: toggle the empty-table state. Shown only when no rows
  // are rendered AND the user hasn't run a search yet (treated as
  // sorted.length === 0).
  renderResultsEmpty(sorted.length);
  renderPaginator(sorted.length);
  const salesExportAllowed = !document.body.classList.contains('sales-mode')
    || salesExportEnrichmentComplete;
  setExportEnabled(rows.length > 0 && salesExportAllowed);
  // Parcel numbering: gate the "#" column on numbering being on AND
  // there being more than one parcel, and reveal the toggle when it's
  // applicable. The map callouts are driven separately (setMapData /
  // toggle handler); this just keeps the grid column + control in sync
  // on every re-render.
  $resultsTable?.classList.toggle('numbering-on', numberingOn && rows.length > 1);
  updateNumberingAvailability();
  // Keep the Sales Charts tab in step with the grid. renderTable is the
  // single funnel every filter change, sort and re-search passes through,
  // so publishing here is what makes that tab track the filters rather
  // than freeze at whatever was on screen when it opened.
  publishSalesCharts();
  // The header tick reflects the whole result set, so it has to be recomputed
  // whenever the set changes — a filter that removes the only unticked row
  // should leave the header solidly checked, not stuck indeterminate.
  syncSelectAllBox();
}

/**
 * Update the pagination control row below the table. Hidden when
 * everything fits on one page. Buttons are disabled at the boundaries
 * (first/prev on page 0, next/last on the final page) so the user
 * can't navigate off the ends. The visible page-range label uses
 * 1-based row numbers because that's what humans expect.
 */
function renderPaginator(total) {
  if (!$paginator) return;
  if (total <= PAGE_SIZE) {
    $paginator.hidden = true;
    $paginator.innerHTML = '';
    return;
  }
  const pageCount = Math.ceil(total / PAGE_SIZE);
  const start = currentPage * PAGE_SIZE + 1;
  const end   = Math.min(start + PAGE_SIZE - 1, total);
  const onFirst = currentPage === 0;
  const onLast  = currentPage >= pageCount - 1;
  $paginator.hidden = false;
  $paginator.innerHTML =
    `<button type="button" class="paginator-btn" data-page="first" ${onFirst ? 'disabled' : ''}>« First</button>` +
    `<button type="button" class="paginator-btn" data-page="prev"  ${onFirst ? 'disabled' : ''}>‹ Prev</button>` +
    `<span class="paginator-info">${start}–${end} of ${total.toLocaleString('en-CA')} · Page ${currentPage + 1} of ${pageCount}</span>` +
    `<button type="button" class="paginator-btn" data-page="next" ${onLast ? 'disabled' : ''}>Next ›</button>` +
    `<button type="button" class="paginator-btn" data-page="last" ${onLast ? 'disabled' : ''}>Last »</button>`;
}

if ($paginator) {
  $paginator.addEventListener('click', (e) => {
    const btn = e.target.closest('.paginator-btn');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.page;
    const pageCount = Math.max(1, Math.ceil(currentRows.length / PAGE_SIZE));
    if (action === 'first')      currentPage = 0;
    else if (action === 'prev')  currentPage = Math.max(0, currentPage - 1);
    else if (action === 'next')  currentPage = Math.min(pageCount - 1, currentPage + 1);
    else if (action === 'last')  currentPage = pageCount - 1;
    queueUrlWrite();
    // resetPage:false so renderTable doesn't bounce back to page 0.
    renderTable(currentRows, { resetPage: false });
    // Scroll the table's top into view so the new page lands where
    // the user is looking, not below the fold.
    const wrap = document.getElementById('results-wrap');
    if (wrap) wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

/**
 * Soil rating cell. Renders the dominant MASC rating letter (A→J) as a
 * coloured chip matching the overlay's A→J palette. Tooltip carries the
 * source quarter-section label so the user can verify which quarter
 * dominated a multi-quarter parcel. Empty cell when the parcel falls
 * outside MASC coverage (typical of urban lots).
 */
/**
 * Dominant CLI capability rating for the parcel — AGRI_CAP of the
 * top-share soil from the stamped composition (e.g. "2W"). Empty
 * when no Soil Survey / CLI overlay has been loaded for this muni.
 * Falls back to AGCAP_CLS if AGRI_CAP is missing.
 */
/**
 * Build the detailed CSV cells for the top three mapped soils. Reads
 * `_soilComposition[0..2]` (rolled-up by
 * soil association, each entry already carries the largest-contributing
 * polygon's descriptor codes per soilSurveyComponentsFromMatches),
 * decodes each code to its human-readable label via map.js's domain
 * tables, and returns the cells in CSV order. Missing composition
 * entries (parcel has fewer than 3 soil associations) emit empty cells
 * so the column count stays fixed across rows.
 */
/**
 * Report-ready sentence for the parcel's slope — every class present with
 * its share, plus the unclassified remainder when there is one:
 *
 *   "0 – 0.5% (level to nearly level) — 62%; >9 – 15% (moderately
 *    sloping) — 31%; not classified — 7%"
 *
 * Ordered primary-first (parcelSlopeRange sorts parts by descending
 * share), so it reads the way an appraiser would write it. Lives in
 * main.js rather than cellFormat.js because the class labels come from
 * map.js's domain tables; `sep` lets the grid tooltip break on newlines
 * while the CSV keeps it to one line.
 *
 * The unclassified tail is deliberately stated rather than dropped: the
 * composition is capped at three soil associations, so a mixed parcel can
 * legitimately have a share this range says nothing about.
 */
/**
 * The four Slope CSV cells, in the header order above: Range, Min %,
 * Max % and Summary. Min/Max stay unformatted numbers so a spreadsheet
 * reads them as numeric — no "%" suffix, that's in the header. Max is
 * blank for the open-ended top class rather than a fake ceiling.
 */
function slopeCsvCells(p) {
  const range = parcelSlopeRange(p);
  if (!range) return ['', '', '', ''];
  return [
    slopeRangeText(range),
    range.min,
    range.max ?? '',
    slopeSummaryText(p),
  ];
}

function slopeSummaryText(p, sep = '; ') {
  const range = parcelSlopeRange(p);
  if (!range) return '';
  const bits = range.parts.map(
    (part) => `${decodeSoilDescriptor('topo', part.code)} — ${Math.round(part.pct)}%`,
  );
  // Sub-1% remainders are rounding noise, not a real gap in coverage.
  if (range.unclassifiedPct >= 1) {
    bits.push(`not classified — ${Math.round(range.unclassifiedPct)}%`);
  }
  return bits.join(sep);
}

const SOIL_CSV_DOMAINS_PER_SOIL = [
  ['topo',      'Slope'],
  ['stone',     'Stones'],
  ['salinity',  'Salinity'],
  ['erosion',   'Erosion'],
  ['drainage',  'Drainage'],
  ['surftextm', 'Surface Mod'],
  ['mancon',    'Mgmt'],
  ['genRatin',  'Irrigation'],
  ['spudRtng',  'Potato'],
];
function soilCsvHeaders() {
  const cols = [];
  for (const idx of ['1', '2', '3']) {
    cols.push(`Soil ${idx} Name`);
    cols.push(`Soil ${idx} Code`);
    cols.push(`Soil ${idx} % of Parcel`);
    cols.push(`Soil ${idx} Acres`);
    cols.push(`Soil ${idx} CLI Capability`);
    cols.push(`Soil ${idx} CLI Class`);
    cols.push(`Soil ${idx} Surface Texture`);
    cols.push(`Soil ${idx} Map Units`);
    for (const [, label] of SOIL_CSV_DOMAINS_PER_SOIL) cols.push(`Soil ${idx} ${label}`);
  }
  return cols;
}
function soilCsvCells(p) {
  const comp = Array.isArray(p?._soilComposition) ? p._soilComposition : [];
  const out = [];
  for (let i = 0; i < 3; i++) {
    const c = comp[i];
    if (!c) {
      out.push('', '', '', '', '', '', '', '');
      for (let j = 0; j < SOIL_CSV_DOMAINS_PER_SOIL.length; j++) out.push('');
      continue;
    }
    out.push(c.soilName || '');
    out.push(c.soilCode || '');
    out.push(Number.isFinite(c.parcelPct) ? c.parcelPct.toFixed(1) : '');
    out.push(Number.isFinite(c.areaAcres) ? c.areaAcres.toFixed(3) : '');
    out.push(c.agriCap || '');
    out.push(c.agcapCls || '');
    out.push(c.surfaceText || '');
    out.push(Array.isArray(c.mapUnits) ? c.mapUnits.join(' | ') : (c.mapUnit || ''));
    for (const [field] of SOIL_CSV_DOMAINS_PER_SOIL) {
      out.push(decodeSoilDescriptor(field, c[field]));
    }
  }
  return out;
}

function soilCell(p) {
  const cell = document.createElement('td');
  const rating = p?._soilRating;
  if (!rating) {
    cell.textContent = '';
    return cell;
  }
  const swatch = document.createElement('span');
  swatch.className = 'soil-chip';
  swatch.textContent = rating;
  const displayCode = p?._soilRatingCode || mascDisplayRating({ ratings: rating });
  swatch.style.backgroundColor = masccolor(displayCode);
  // Legibility rule lives beside the palette in masc.js so this cell and the
  // map popup's MASC box can't drift apart.
  swatch.style.color = mascTextColor(displayCode);
  const titleParts = [];
  if (rating.includes('/')) titleParts.push(`Multiple MASC ratings: ${rating}`);
  if (p._soilQuarter) titleParts.push(`Source: ${p._soilQuarter}`);
  if (titleParts.length) cell.title = titleParts.join('\n');
  cell.appendChild(swatch);
  return cell;
}

/**
 * "Land Cover" grid cell — a colour-dot + dominant bucket + its share
 * (e.g. "● Cultivated 78%"). Empty for parcels ≤ LAND_COVER_MIN_ACRES
 * or with no `_landCover` stamp (the shards only carry farmland over
 * the threshold; the webapp gates on its own computed acreage too
 * for consistency).
 */
function landCoverCell(p, ac, hc = headlineCover(p?._landfacts, p?._landCover, ac)) {
  const cell = document.createElement('td');
  const eligible = Number(ac) > LAND_COVER_MIN_ACRES;
  const dom = hc ? dominantBucket(hc.lc) : null;
  if (!dom) {
    if (eligible) {
      // Over the threshold but no land-cover stamp → show the em-dash +
      // hint so the blank reads as "not loaded" rather than "no data".
      cell.textContent = '—';
      cell.classList.add('empty', 'empty-hint');
      cell.title = LANDCOVER_EMPTY_HINT;
    } else {
      cell.textContent = '';
    }
    return cell;
  }
  const dot = document.createElement('span');
  dot.className = 'lc-dot';
  dot.style.backgroundColor = dom.color;
  cell.appendChild(dot);
  cell.appendChild(document.createTextNode(`${dom.label} ${Math.round(dom.pct * 100)}%`));
  if (hc.flagged) {
    const flag = document.createElement('span');
    flag.className = 'lc-flag';
    flag.textContent = ' ⚠';
    flag.setAttribute('aria-label', 'sources disagree');
    cell.appendChild(flag);
    cell.classList.add('lc-flagged');
  }
  cell.title = coverCellTitle(hc);
  return cell;
}

/**
 * Hover text shared by the Land Cover and Cult % cells: which source the
 * numbers come from, the register's cultivated share as the cross-check, and
 * a plain warning when the two are far enough apart that neither should be
 * relied on without looking at the imagery.
 */
function coverCellTitle(hc) {
  const src = LAND_COVER_SOURCES[hc.source];
  const lines = [`Source: ${src.detail}`];
  if (hc.other) {
    const oc = Number(hc.other.cult);
    const d = hc.disagreement;
    lines.push(`Cross-check, ${LAND_COVER_SOURCES.lcr.detail}: cultivated ${Math.round(oc * 100)}%`
      + (d ? ` (largest gap ${d.label} ${Math.round(d.diff * 100)} pp)` : ''));
    if (hc.flagged) lines.push(`⚠ The two sources disagree by ${Math.round(d.diff * 100)} pp on ${d.label} — neither is authoritative here; verify on imagery.`);
  } else if (hc.source === 'lcr') {
    lines.push('No crop-inventory mix for this parcel (under 20 acres, no MASC rating, or the shard predates the mix).');
  }
  return lines.join('\n');
}

/**
 * "Water" grid cell — a colour dot plus the water body name, e.g.
 * "● Red River" or "● Retention pond".
 *
 * Three states, and the difference is the whole point (same reasoning as the
 * Tile Drainage cell below):
 *   - shard never loaded (`_waterLoaded` falsy) → blank. We genuinely do not
 *     know; rendering "No water" here would be a confident lie.
 *   - shard loaded, no stamp                    → "No water" in the empty
 *     style. The detection ran and found nothing within 164 ft.
 *   - stamp present                             → dot + body name, class and
 *     caveats on hover.
 *
 * The dot colour carries the frontage-vs-near-water distinction (blues vs
 * ambers, see lib/water.js), so a scan down the column separates parcels
 * WITH frontage from parcels merely near water without reading a word.
 */
function waterCell(p) {
  const cell = document.createElement('td');
  const w = p?._water;
  if (!w) {
    if (p?._waterLoaded) {
      cell.textContent = 'No water';
      cell.classList.add('empty');
      cell.title = 'No mapped water feature within 164 ft of this parcel.';
    } else {
      cell.textContent = '';
    }
    return cell;
  }
  const dot = document.createElement('span');
  dot.className = 'lc-dot';
  dot.style.backgroundColor = waterColor(w) || '#9aa0a6';
  cell.appendChild(dot);
  cell.appendChild(document.createTextNode(waterCellText(w)));
  const tip = waterTooltip(w);
  if (tip) cell.title = tip;
  return cell;
}

/**
 * Tile Drainage cell — coverage share plus the licence number.
 *
 * Three distinct states, and the difference matters enough to an
 * appraiser to be worth the extra branch:
 *   - not loaded  → em-dash + hint pointing at the overlay toggle
 *   - loaded, no overlap → blank (a real "nothing licensed here")
 *   - overlap → "78% · 17-WCW-0078"
 */
function tileDrainageCell(p) {
  const hit = p?._tileDrainage;
  if (hit === undefined) return td(null, null, TILE_EMPTY_HINT);
  if (hit === null) return noLicenceCell(NO_TILE_HINT);
  // Leads with "Yes" so a column of sales comps scans at a glance; the
  // licence number moves to the tooltip, since it's the coverage share
  // that matters when comparing parcels and the licence that matters
  // when chasing one down.
  const parts = ['Yes'];
  if (Number.isFinite(hit.ratio)) parts.push(formatPercent(hit.ratio));
  const cell = td(parts.join(' · '));
  // The detail fields are populated on well under 10% of records, so the
  // tooltip carries whatever exists rather than a fixed layout.
  const detail = [
    hit.licence ? `Licence ${hit.licence}` : null,
    hit.client,
    hit.status,
    hit.date ? `Applied ${hit.date}` : null,
    hit.area ? `${hit.area} ac licensed` : null,
    hit.depth ? `${hit.depth}″ deep` : null,
    hit.spacing ? `${hit.spacing}′ lateral spacing` : null,
    hit.count > 1 ? `${hit.count} licensed areas overlap this parcel` : null,
  ].filter(Boolean);
  if (detail.length) cell.title = detail.join('\n');
  return cell;
}

/**
 * Clip licensed tile-drainage footprints to each parcel and stamp the
 * best match onto the parcel's properties.
 *
 * Uses the same area-weighted join as the zoning / dev-plan columns, so a
 * percentage in the Tile column means what it means everywhere else:
 * share of THIS parcel's area, not of the tiled area.
 *
 * Only runs when the data is already warranted — see wantsTileData().
 * Otherwise an ordinary search would pull 1.3 MB nobody asked for.
 * fetchTileDrainageAreas is IDB-cached for a week, so repeat calls
 * inside a session are local.
 *
 * `undefined` (never touched) and `null` (checked, nothing found) are
 * deliberately different — see tileDrainageCell.
 */
async function stampTileDrainage(rows) {
  if (!wantsTileData() || !rows?.length) return;
  let tileFc;
  try {
    tileFc = auxData.tileDrainage || await fetchTileDrainageAreas();
  } catch (err) {
    console.warn('tile-drainage enrichment failed (non-fatal):', err);
    return;
  }
  if (!tileFc?.features?.length) return;
  const parcelFc = { type: 'FeatureCollection', features: rows.map((r) => r.parcel) };
  const scoped = clipWallasToParcels(tileFc, parcelFc);
  let join;
  try {
    join = await joinTopNByAreaAsync(parcelFc, scoped, 2);
  } catch (err) {
    console.warn('tile-drainage join failed (non-fatal):', err);
    return;
  }
  for (const row of rows) {
    const parcel = row.parcel;
    const oid = parcel?.properties?.OBJECTID;
    const matches = significantMatches(join.get(oid), oid);
    if (matches.length === 0) {
      parcel.properties._tileDrainage = null;
      continue;
    }
    const top = matches[0].feature.properties || {};
    parcel.properties._tileDrainage = {
      licence: top.LICENCE_NO || top.FILE_NO || null,
      status:  top.APPLICATION_STATUS || null,
      date:    top.APPLICATION_DATE || null,
      client:  top.CLIENT_NAME || null,
      area:    top.TILE_AREA || null,
      depth:   top.TILE_DEPTH || null,
      spacing: top.TILE_SPACING_OF_LATERAL_PIPE || null,
      ratio:   Number.isFinite(matches[0].ratio) ? matches[0].ratio : null,
      count:   matches.length,
    };
  }
}

/**
 * Re-run the tile join against the rows already on screen and repaint,
 * so flipping the overlay on fills the column without a fresh search.
 * No-op when there's nothing rendered.
 */
async function restampTileDrainage() {
  if (!currentRows || currentRows.length === 0) return;
  await stampTileDrainage(currentRows);
  renderTable(currentRows, { resetPage: false });
}

/**
 * Irrigation cell — which side of the licence touches this parcel, the
 * coverage share, and the licence number.
 *
 * Point of Use leads when both are present: "water is applied here" is
 * the irrigated-land signal an appraiser is actually pricing, while a
 * point of diversion only says the parcel holds the intake or well.
 * States mirror tileDrainageCell — undefined is "never checked", null is
 * a real "nothing licensed here".
 */
function irrigationCell(p) {
  const hit = p?._irrigation;
  if (hit === undefined) return td(null, null, IRRIGATION_EMPTY_HINT);
  if (hit === null) return noLicenceCell(NO_IRRIGATION_HINT);
  // A bare "Yes", deliberately — no percentage, no location, no
  // diversion.
  //
  // WALLAS's Point of Use polygons are DLS quarter sections, not watered
  // areas: 92% are four-corner quadrilaterals with a median footprint of
  // 803 × 804 m and 158 acres, against a quarter section's 805 × 805 m
  // and 160 acres. Once the quarter covers the parcel, everything that
  // geometry can tell you is "this parcel falls under a licensed
  // irrigation location" — so that is the whole answer, and any number
  // beside it would only invite a false reading. Licence, licensee,
  // supply and location live in the tooltip and the CSV.
  const cell = td('Yes');
  const detail = [
    hit.licence ? `Licence ${hit.licence}` : null,
    hit.client,
    hit.status,
    // Groundwater vs surface, and the works type, are what decide how
    // secure the supply behind an irrigated valuation actually is.
    [hit.subProgram, hit.projectType].filter(Boolean).join(' · ') || null,
    hit.source ? `Source: ${hit.source}` : null,
    hit.location ? `Location ${hit.location}` : null,
    hit.date ? `Applied ${hit.date}` : null,
    hit.count > 1 ? `${hit.count} licensed points of use overlap this parcel` : null,
    'Location is the survey quarter the licence names, not a mapped watered area.',
  ].filter(Boolean);
  if (detail.length) cell.title = detail.join('\n');
  return cell;
}

/**
 * Cell for "we checked, and Manitoba has no licensed record here".
 *
 * Deliberately "No record" rather than a bare "No". WALLAS holds LICENSED
 * works only, and its tile-drainage polygons lag their own application
 * tracker by a year or more, so the absence of a record is genuinely not
 * the same claim as "this land is not tiled" — and a Yes/No column gets
 * pasted into reports, where that distinction stops being academic. The
 * cell says what we actually know; the tooltip says why.
 */
function noLicenceCell(hintText) {
  const cell = document.createElement('td');
  cell.textContent = 'No record';
  cell.classList.add('empty', 'empty-hint');
  cell.title = hintText;
  return cell;
}

/**
 * True when the tile / irrigation column should be populated for this
 * search — its overlay is on, its search filter is ticked, or the
 * Agricultural preset asked for the whole ag picture.
 *
 * `waterRightsWantedForGrid` (declared with the module state up top) is
 * that preset's latch: the preset lists Tile Drainage + Irrigation, so
 * picking it is the user asking for the data, the same way ticking a
 * filter or lighting the overlay is. Session-only and cleared by any
 * other preset — otherwise every later search would keep paying the
 * WALLAS fetch for columns the user has moved on from.
 */
function wantsTileData() {
  return !!($tileToggle?.classList.contains('active')
    || $tileOnly?.checked
    || waterRightsWantedForGrid);
}
function wantsIrrigationData() {
  return !!($irrigationToggle?.classList.contains('active')
    || $irrigationOnly?.checked
    || waterRightsWantedForGrid);
}

/** True when EITHER water-rights column should be populated. Lets the
 *  caller skip the status message (and the await) entirely otherwise,
 *  and drives the .water-mode class that reveals both columns. */
function wantsWaterRightsEnrichment() {
  return wantsTileData() || wantsIrrigationData();
}

/**
 * Narrow a province-wide WALLAS collection to the footprints whose bbox
 * could touch the current result set, before handing it to the join.
 *
 * The join is bbox-indexed and would reach the same answer either way —
 * this is purely about not paying to structured-clone ~5,300 irrigation
 * polygons into the worker and index them, when a search in one corner of
 * the province is only near a handful. A bbox test is conservative, so
 * nothing that could intersect is ever dropped.
 *
 * Returns the original collection untouched when nothing can be pruned,
 * so the join core's WeakMap-cached bbox index still gets reused across
 * repeat searches in that case.
 */
function clipWallasToParcels(fc, parcelFc) {
  const features = fc?.features || [];
  const parcels = parcelFc?.features || [];
  if (features.length === 0 || parcels.length === 0) return fc;

  // bboxOfFeature takes a single Feature, so fold the parcels into one
  // extent rather than handing it the collection.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of parcels) {
    let b;
    try { b = bboxOfFeature(p); } catch { continue; }
    if (b[0] < minX) minX = b[0];
    if (b[1] < minY) minY = b[1];
    if (b[2] > maxX) maxX = b[2];
    if (b[3] > maxY) maxY = b[3];
  }
  const extent = [minX, minY, maxX, maxY];
  if (!extent.every(Number.isFinite)) return fc;

  const kept = features.filter((f) => {
    let b;
    // A footprint we can't measure is kept — the join will bbox-test it
    // properly. Dropping it here would be the one way this pre-filter
    // could change an answer.
    try { b = bboxOfFeature(f); } catch { return true; }
    return bboxesIntersect(b, extent);
  });
  if (kept.length === features.length) return fc;
  return { type: 'FeatureCollection', features: kept };
}

/**
 * When a water-rights SEARCH FILTER is on, drop the parcels whose only
 * overlap turned out to be a sliver. Returns how many were removed.
 *
 * The filter resolves server-side through esriSpatialRelIntersects, which
 * has no notion of "how much" — it counts a shared edge. On a filtered RM
 * of Rockwood search roughly half the hits were of that kind. The exact
 * clip that runs a moment later is the only place that can tell, so it
 * gets the final say and the filter keeps its promise: every row it
 * returns is a row the column can actually vouch for.
 *
 * Mutates `rows` and `parcelFc.features` in place and in step, so the
 * grid, the map, and the caller's own reference can't drift apart.
 */
// How many rows the water-rights filters removed on the last enrichment
// pass. Read by the sales-CSV path, which writes its own count line after
// enrichOverlays has returned.
let lastWaterFilterDropped = 0;

/** Which water-rights filters are ticked, as a phrase. Shared by the
 *  post-search drop note and the live view filter so both name the
 *  cause the same way. */
function waterFilterNames() {
  return [
    $tileOnly?.checked ? 'licensed tile drainage' : null,
    $irrigationOnly?.checked ? 'licensed irrigation' : null,
    $waterfrontOnly?.checked ? 'waterfront' : null,
    $nearWaterOnly?.checked ? 'near-water' : null,
    getChangesMode() === 'filter' ? 'zoning / dev-plan changes' : null,
  ].filter(Boolean).join(' + ') || 'water';
}

/** Phrase for the count line, naming which filter did the removing so
 *  "3 of 5" never looks like rows went missing on their own. */
function waterFilterDropNote() {
  // "licensed" now lives inside waterFilterNames() per-filter — waterfront and
  // near-water aren't licensed anything, and hardcoding it here made the note
  // read "hidden by the licensed waterfront filter".
  return `${lastWaterFilterDropped} hidden by the ${waterFilterNames()} filter`;
}

// ---------- Live water-rights view filter ----------
//
// Ticking "Licensed tile drainage only" / "Licensed irrigation only"
// filters what is already on screen, immediately, instead of waiting for
// the next Search. The unfiltered set is stashed on the first tick so
// unticking restores it with no round-trip; runSearch and the sales
// upload clear the stash when they replace the result set.
//
// This is purely a VIEW filter — it never touches listParcelKeys or the
// search inputs, so the server-side OBJECTID pre-filter still runs on the
// next Search exactly as before. That pre-filter is what keeps a capped
// muni-wide search honest (122 of 186 munis hold more parcels than
// MAX_RESULTS), and filtering a returned page can't replace it.
//
// Numbering survives: _seq is stamped on the feature, so hiding rows
// leaves the survivors' numbers glued to their parcels — see setMapData.
let waterFilterBaseRows = null;
let waterFilterBaseMsg = '';

function waterFilterActive() {
  return !!($tileOnly?.checked || $irrigationOnly?.checked
    || $waterfrontOnly?.checked || $nearWaterOnly?.checked
    || getChangesMode() === 'filter');
}

/** Forget the stashed unfiltered set. Called wherever a new result set
 *  replaces the old one, so an untick can't resurrect a previous
 *  search's rows. */
function resetWaterFilterBase() {
  waterFilterBaseRows = null;
  waterFilterBaseMsg = '';
}

/** True when the row satisfies every ticked box. Same predicate
 *  dropSliverOnlyMatches applies after a search, so the live filter and
 *  the post-search drop can never disagree about what qualifies. */
function rowPassesWaterFilter(row) {
  const q = row?.parcel?.properties || {};
  if ($tileOnly?.checked && !q._tileDrainage) return false;
  if ($irrigationOnly?.checked && !q._irrigation) return false;
  // Waterfront / near-water are OR'd with each other and AND'd with
  // everything else — ticking both gives "any water influence", which is a
  // question an appraiser actually asks when assembling comps.
  //
  // GATED ON `_waterLoaded`, for the same reason the WALLAS boxes gate on a
  // successful load: filtering on a stamp that never arrived reads as
  // "nothing qualifies" and silently empties the grid. Observed for real —
  // a Niverville search with the shards unpublished hid all 100 rows, which
  // would have been read as "no waterfront in Niverville" when the town in
  // fact has 378 such parcels. A row whose muni shard didn't resolve is
  // UNKNOWN, not excluded, so it passes through and the count line says the
  // filter couldn't be applied (see waterFilterUnavailable).
  const wantFront = !!$waterfrontOnly?.checked;
  const wantNear  = !!$nearWaterOnly?.checked;
  if ((wantFront || wantNear) && q._waterLoaded) {
    const ok = (wantFront && isWaterfront(q._water))
            || (wantNear  && isNearWater(q._water));
    if (!ok) return false;
  }
  // Changes = Filter — ANDs with the water boxes. Same unknown ≠ excluded
  // rule: a row never joined to zoning has no stamp and passes through.
  if (!rowPassesChangesFilter(q, getChangesMode())) return false;
  return true;
}

/** True when a water-influence box is ticked but NO row in the current set
 *  carries a resolved shard — i.e. the filter is inert. Drives the honest
 *  count-line note instead of showing an unexplained full result set. */
function waterInfluenceFilterInert(rows) {
  if (!($waterfrontOnly?.checked || $nearWaterOnly?.checked)) return false;
  return !rows?.some((r) => r?.parcel?.properties?._waterLoaded);
}

/**
 * Load + stamp whatever the ticked boxes need, when the rows in hand
 * don't carry it yet. Mirrors the water half of
 * ensureAgriculturalGridData; both stamps self-gate on wantsTileData /
 * wantsIrrigationData, which a ticked checkbox already satisfies.
 *
 * Returns false if the load failed — the caller must not filter on
 * absent stamps, or an unreachable WALLAS would read as "nothing
 * qualifies" and empty the grid.
 */
async function ensureWaterDataForRows(rows) {
  const stamped = (key) => rows.every((r) => r?.parcel?.properties?.[key] !== undefined);
  const needTile = !!$tileOnly?.checked && !stamped('_tileDrainage');
  const needIrr  = !!$irrigationOnly?.checked && !stamped('_irrigation');
  if (!needTile && !needIrr) return true;
  const prior = $count.textContent || '';
  setCount(`${prior} · Checking water-rights licences…`.replace(/^ · /, ''));
  beginCliOp('Checking water rights…');
  try {
    await Promise.all([
      needTile ? stampTileDrainage(rows) : Promise.resolve(),
      needIrr  ? stampIrrigation(rows)   : Promise.resolve(),
    ]);
    // stampTileDrainage / stampIrrigation swallow their own fetch and
    // join failures and simply return without writing anything, so a
    // rejected promise is NOT the only way this comes back empty.
    // Re-check that the stamps actually landed: filtering on absent data
    // would fail every row and read as a confident "nothing qualifies".
    const landed = (!$tileOnly?.checked || stamped('_tileDrainage'))
      && (!$irrigationOnly?.checked || stamped('_irrigation'));
    if (!landed) {
      setCount(`${prior} · Water-rights data unavailable — filter not applied`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Water-rights filter data load failed', err);
    setCount(`${prior} · Water-rights data unavailable: ${err.message} — filter not applied`);
    return false;
  } finally {
    endCliOp();
  }
}

/**
 * Re-render grid + map from `rows`, naming how many of `base` the filter
 * removed. Same shape as refilterCsvIfActive: the zoning / dev-plan
 * sources keep their full data so the surrounding context stays on the
 * map, and a filter that narrows to zero doesn't re-fit (an empty FC
 * flies to province-wide, which reads as a bug).
 */
function renderWaterFilteredView(rows, base, baseMsg) {
  const hidden = base.length - rows.length;
  // Unticking restores what is IN HAND, which is less than the imported
  // list whenever the last Search pre-filtered server-side — those rows
  // were never fetched. Say so rather than leaving a bare count that
  // looks like the rest went missing.
  const shortOfList = !baseMsg
    && listParcelKeys?.length
    && rows.length < listParcelKeys.length;
  // An inert water-influence filter must announce itself. Otherwise the user
  // ticks "Waterfront only", sees the untouched result set, and reasonably
  // concludes every parcel is waterfront.
  const waterInert = waterInfluenceFilterInert(rows);
  // Same honesty rule for Changes = Filter on a set that was never joined to
  // zoning (above ENRICHMENT_THRESHOLD): every row passes, and the line says
  // the filter is waiting on "Load zoning + dev-plan".
  const changesInert = changesFilterInert(rows.map((r) => r?.parcel?.properties), getChangesMode());
  setCount(hidden > 0
    ? `${rows.length} of ${base.length} shown · ${hidden} hidden by the ${waterFilterNames()} filter`
    : waterInert
      ? `${rows.length} parcel${rows.length === 1 ? '' : 's'} shown · water-influence data hasn't loaded for these municipalities, so that filter was not applied`
      : changesInert
      ? `${rows.length} parcel${rows.length === 1 ? '' : 's'} shown · zoning / dev-plan not loaded for these parcels yet, so the Changes filter was not applied — use "Load zoning + dev-plan"`
      : shortOfList
        ? `${rows.length} of ${listParcelKeys.length} imported parcels in hand — press Search to refetch the full list`
        : (baseMsg || `${rows.length} parcel${rows.length === 1 ? '' : 's'} shown`));
  renderTable(rows);
  const fc = { type: 'FeatureCollection', features: rows.map((r) => r.parcel) };
  setMapData(fc, lastZoningFc, lastDevPlanFc, { fit: rows.length > 0 });
  applyStarredFromFavorites(fc);
}

/** Tick / untick handler for both boxes. */
async function onWaterFilterToggle() {
  const base = waterFilterBaseRows
    || (csvFullRows?.length ? csvFullRows : currentRows);
  // Nothing on screen yet — the box still counts for the next Search,
  // which is where the server-side pre-filter picks it up.
  if (!base?.length) return;

  if (!waterFilterActive()) {
    const restore = waterFilterBaseRows || base;
    const msg = waterFilterBaseMsg;
    resetWaterFilterBase();
    renderWaterFilteredView(restore, restore, msg);
    return;
  }

  if (!waterFilterBaseRows) {
    waterFilterBaseRows = base;
    waterFilterBaseMsg = $count.textContent || '';
  }
  const ok = await ensureWaterDataForRows(waterFilterBaseRows);
  if (!ok) return;   // message already explains why nothing changed
  const kept = waterFilterBaseRows.filter(rowPassesWaterFilter);
  renderWaterFilteredView(kept, waterFilterBaseRows, waterFilterBaseMsg);
  // Deliberately does NOT arm the Water Influence overlay — see the note above
  // autoEnable's removal. The map colouring is the user's choice to make.
}

$tileOnly?.addEventListener('change', onWaterFilterToggle);
$irrigationOnly?.addEventListener('change', onWaterFilterToggle);
$waterfrontOnly?.addEventListener('change', onWaterInfluenceFilterToggle);
$nearWaterOnly?.addEventListener('change', onWaterInfluenceFilterToggle);

/**
 * Waterfront / near-water boxes need a RE-SEARCH, not a view filter, whenever
 * the roll pre-filter is in play.
 *
 * resolveWaterRollPrefilter constrains the Roll_Entry query itself, so after a
 * "Waterfront only" search the rows in hand ARE the waterfront parcels and
 * nothing else. Unticking that and ticking "Near water" then filters those 69
 * rows for near-water and finds none — the grid empties and reads
 * "0 of 69 shown · 69 hidden by the near-water filter", which looks exactly
 * like the filter being broken. A view filter can only ever narrow what was
 * fetched; it cannot recover parcels the pre-filter excluded.
 *
 * So: with a municipality selected and no list import — the conditions
 * resolveWaterRollPrefilter itself requires — re-run the search. Otherwise
 * (imported list, or province-wide where no pre-filter ran) the rows in hand
 * are the full set and the cheap live view filter is still correct.
 *
 * Sales-CSV mode trumps all of that: the pasted/uploaded sales are the
 * whole universe, so the boxes join the other sales filters via
 * refilterCsvIfActive — never a re-search, which would destroy the upload.
 */
let waterInfluenceRerunTimer = null;

async function onWaterInfluenceFilterToggle() {
  // Sales-CSV mode: the loaded sales ARE the universe. No roll pre-filter
  // ever constrained them, so a view filter is fully correct — and a
  // re-search would be worse than useless, since runSearch clears
  // csvFullRows and replaces the upload with a plain parcel search.
  // Routing through the sales filter pass (rather than the stash-based
  // view filter below) lets these boxes compose with the date / class /
  // size filters instead of the two paths overwriting each other's render.
  if (csvFullRows != null) { refilterCsvIfActive(); return; }

  const usedPrefilter = !!$municipality?.value.trim()
    && !(Array.isArray(listParcelKeys) && listParcelKeys.length);
  if (!usedPrefilter) return onWaterFilterToggle();

  // Debounced, because switching filters is TWO change events — untick
  // "Waterfront only", tick "Near water" — and firing a search on each would
  // put two of them in flight at once with no ordering guarantee. Observed:
  // the unfiltered search (1,000 rows) resolved after the near-water one and
  // overwrote it, so the grid showed everything instead of the 82 near-water
  // parcels. Collapsing to one search on the settled checkbox state also means
  // a user toggling quickly doesn't queue up a run per click.
  if (waterInfluenceRerunTimer) clearTimeout(waterInfluenceRerunTimer);
  waterInfluenceRerunTimer = setTimeout(() => {
    waterInfluenceRerunTimer = null;
    resetWaterFilterBase();   // the stashed set belongs to the old filter state
    runSearch();
  }, 250);
}

function dropSliverOnlyMatches(rows, parcelFc) {
  const tileOn = !!$tileOnly?.checked;
  const irrOn = !!$irrigationOnly?.checked;
  if (!tileOn && !irrOn) return 0;
  const keep = (row) => {
    const q = row?.parcel?.properties || {};
    // Both filters ticked means both must still hold, matching how
    // resolveOverlayFilter ANDs them server-side.
    if (tileOn && !q._tileDrainage) return false;
    if (irrOn && !q._irrigation) return false;
    return true;
  };
  const kept = rows.filter(keep);
  const shed = rows.length - kept.length;
  if (shed === 0) return 0;
  rows.length = 0;
  rows.push(...kept);
  if (Array.isArray(parcelFc?.features)) {
    const survivors = new Set(kept.map((r) => r.parcel));
    parcelFc.features = parcelFc.features.filter((f) => survivors.has(f));
  }
  return shed;
}

/** Drop overlaps too small to mean anything — see MIN_WATER_COVERAGE.
 *  Returns [] for a missing OBJECTID or an unjoined parcel, so callers
 *  can treat "no significant match" uniformly. */
function significantMatches(matches, oid) {
  if (oid == null || !Array.isArray(matches)) return [];
  return matches.filter((m) => Number.isFinite(m.ratio) && m.ratio >= MIN_WATER_COVERAGE);
}

/** Flatten one WALLAS irrigation feature into the fields the cell, the
 *  tooltip, and the CSV all read. */
function irrigationMatch(match) {
  const q = match.feature.properties || {};
  return {
    licence: q.LICENCE_NO || null,
    client: q.CLIENT_NAME || null,
    status: q.APPLICATION_STATUS || null,
    date: q.APPLICATION_DATE || null,
    subProgram: q.SUB_PROGRAM || null,
    projectType: q.PROJECT_TYPE || null,
    // WATER_SOURCE_NAME names the river/lake for surface licences;
    // ACQUIFER_NAME (the service's spelling) fills in for groundwater.
    source: q.WATER_SOURCE_NAME || q.ACQUIFER_NAME || null,
    // The legal land description the licence names. This is what the
    // geometry actually IS — see the note on irrigationCell — so it is
    // reported in place of a coverage percentage.
    location: q.FULL_LOCATION || null,
    // Kept for ordering only, never displayed: the polygon is a survey
    // quarter, so its overlap share is not a fact about irrigation.
    ratio: Number.isFinite(match.ratio) ? match.ratio : null,
  };
}

/**
 * Clip licensed irrigation footprints to each parcel and stamp the best
 * match of each kind. Same area-weighted join as the tile, zoning, and
 * dev-plan columns, so the percentage is comparable across all of them.
 *
 * The join keeps every overlap rather than a top-N: points of diversion
 * and points of use share one collection, and a top-N by ratio could
 * drop the parcel's only point of use behind several larger diversion
 * footprints. Overlap counts here are small (these are legal-location
 * footprints), so keeping them all is cheap and removes the failure mode.
 */
async function stampIrrigation(rows) {
  if (!wantsIrrigationData() || !rows?.length) return;
  let irrFc;
  try {
    irrFc = auxData.irrigation || await fetchIrrigationLicences();
  } catch (err) {
    console.warn('irrigation enrichment failed (non-fatal):', err);
    return;
  }
  if (!irrFc?.features?.length) return;
  const parcelFc = { type: 'FeatureCollection', features: rows.map((r) => r.parcel) };
  const scoped = clipWallasToParcels(irrFc, parcelFc);
  let join;
  try {
    join = await joinTopNByAreaAsync(parcelFc, scoped, Infinity);
  } catch (err) {
    console.warn('irrigation join failed (non-fatal):', err);
    return;
  }
  for (const row of rows) {
    const parcel = row.parcel;
    const oid = parcel?.properties?.OBJECTID;
    const matches = significantMatches(join.get(oid), oid);
    if (matches.length === 0) {
      parcel.properties._irrigation = null;
      continue;
    }
    // Points of USE only. A point of diversion is an intake or a well —
    // it says water is taken from here, not that this land is watered —
    // so it has no bearing on whether a parcel is irrigated and is not
    // reported. joinTopNByArea returns matches sorted by ratio desc, so
    // the first one is the best.
    const uses = matches.filter((m) => m.feature.properties?._wallasKind === 'use');
    if (uses.length === 0) {
      parcel.properties._irrigation = null;
      continue;
    }
    parcel.properties._irrigation = {
      ...irrigationMatch(uses[0]),
      count: uses.length,
    };
  }
}

/** Fill the Irrigation column for rows already on screen when the
 *  overlay is switched on, so it doesn't take a fresh search. */
async function restampIrrigation() {
  if (!currentRows || currentRows.length === 0) return;
  await stampIrrigation(currentRows);
  renderTable(currentRows, { resetPage: false });
}

/**
 * CSV cells for the land-cover columns: dominant bucket label, each
 * bucket's share as a one-decimal percent, then which source those came
 * from, the register's cultivated share as the cross-check, and the largest
 * bucket gap between the two in points. All blank when headlineCover() has
 * nothing for the parcel, mirroring the grid. Count must match the header
 * list in the export (nine).
 */
function landCoverCsvCells(p, ac) {
  const hc = headlineCover(p?._landfacts, p?._landCover, ac);
  if (!hc) return ['', '', '', '', '', '', '', '', ''];
  const dom = dominantBucket(hc.lc);
  const pct = (o, k) => {
    const v = Number(o?.[k]);
    return Number.isFinite(v) ? (v * 100).toFixed(1) : '';
  };
  return [
    dom ? dom.label : '',
    pct(hc.lc, 'cult'), pct(hc.lc, 'past'), pct(hc.lc, 'bush'), pct(hc.lc, 'wet'), pct(hc.lc, 'other'),
    LAND_COVER_SOURCES[hc.source].short,
    pct(hc.source === 'aci' ? hc.other : hc.lc, 'cult'),
    hc.disagreement ? (hc.disagreement.diff * 100).toFixed(1) : '',
  ];
}

/** Licence / % / status / applied-date for the tile-drainage columns.
 *  Blank for both "never checked" and "checked, none found" — a CSV has
 *  no room for that distinction, and the empty cell is honest either
 *  way given the source layer's known gaps. */
function tileDrainageCsvCells(p) {
  const hit = p?._tileDrainage;
  // Three states, and the spreadsheet needs to tell them apart: never
  // checked (blank), checked with nothing found ("No record"), and a hit
  // ("Yes"). A bare "No" would assert more than WALLAS can support — see
  // noLicenceCell.
  if (hit === undefined) return ['', '', '', '', ''];
  if (hit === null) return ['No record', '', '', '', ''];
  return [
    'Yes',
    hit.licence ?? '',
    Number.isFinite(hit.ratio) ? (hit.ratio * 100).toFixed(1) : '',
    hit.status ?? '',
    hit.date ?? '',
  ];
}

/** Licence / type / % / supply / source for the irrigation columns.
 *  Reports the point of USE when there is one — the irrigated-land
 *  signal — and falls back to the point of diversion, matching what the
 *  grid cell shows so the CSV and the screen never disagree. */
function irrigationCsvCells(p) {
  const hit = p?._irrigation;
  if (hit === undefined) return ['', '', '', '', ''];
  if (hit === null) return ['No record', '', '', '', ''];
  return [
    'Yes',
    hit.licence ?? '',
    // The survey quarter the licence names — reported instead of a
    // coverage share, which would misrepresent what the polygon is.
    hit.location ?? '',
    hit.subProgram ?? '',
    hit.source ?? '',
  ];
}

function soilSourceLabel(hit) {
  if (!hit) return null;
  if (hit.source === 'riverlot' || isMascRiverLotHit(hit)) {
    const label = hit.label || riverLotHitLabel(hit);
    return label ? `River lot ${label}` : null;
  }
  if (!hit.q) return null;
  return `${hit.q} ${hit.s}-${hit.t}-${hit.r}${hit.d || ''}`;
}

function isMascRiverLotHit(hit) {
  if (!hit) return false;
  const q = String(hit.q || '').toUpperCase();
  return /(?:RL|OT|WL|SL)$/.test(q) || hit.s == null || hit.t == null;
}

function riverLotHitLabel(hit) {
  if (!hit) return null;
  const q = String(hit.q || '').toUpperCase().trim();
  const lot = hit.r == null ? '' : String(hit.r).trim();
  const suffix = hit.d == null ? '' : String(hit.d).trim().toUpperCase();
  if (!q && !lot) return null;
  return `${q || 'RL'}${lot ? `-${lot}` : ''}${suffix}`;
}

/**
 * Stamp each parcel with the official MASC Risk_Area polygon containing
 * the parcel's bbox-centre point. Risk areas are broad crop-insurance
 * polygons, so a representative point is sufficient and avoids running
 * expensive parcel x province-boundary polygon intersections in the
 * search path.
 */
/**
 * Stamp each parcel's `_soilComposition` with soil components weighted
 * by both polygon overlap and the source EXTENT1/2/3 component share.
 * Each entry surfaces the soil name/code, agricultural-capability rating
 * (AGRI_CAP with subclass plus AGCAP_CLS for the paint chip), surface
 * texture, map-unit symbols, and the parcel's percent covered.
 *
 * Powered by joinTopNByArea so a parcel split across two map units, each
 * with mixed source extents, renders as true area-weighted component
 * percentages instead of treating SOIL_1 as the whole map unit.
 */
async function stampSoilCompositionOnParcels(parcelFc, soilFc) {
  if (!parcelFc?.features?.length || !soilFc?.features?.length) return;
  // Off the main thread like the zoning/dev-plan joins. This one is the
  // heaviest of the lot — every soil polygon that touches a parcel is
  // kept (n = Infinity, since the composition needs the full breakdown,
  // not a top-2) against up to ~3000 polygons on a busy municipality.
  // requestIdleCallback only defers when it STARTS; without the worker
  // the work still froze the tab once it began.
  const join = await joinTopNByAreaAsync(parcelFc, soilFc, Infinity);
  for (const parcel of parcelFc.features) {
    const oid = parcel.properties?.OBJECTID;
    const matches = (oid != null) ? join.get(oid) : null;
    applySoilMatches(parcel, matches);
  }
}

/**
 * Stamp one parcel from its `{ feature, ratio }` soil matches.
 *
 * The single place the composition rules are applied, so the live join and
 * the pre-baked shard cannot answer differently — they arrive here with the
 * same pairs and leave with the same properties. Splitting this out is the
 * point of shipping ratios in the shard rather than finished rows.
 */
function applySoilMatches(parcel, matches) {
  if (!matches || matches.length === 0) {
    // Explicit null so the popup builder can distinguish "no
    // soil-survey data" from "soil survey not loaded".
    parcel.properties._soilComposition = null;
    parcel.properties._cliRollup = null;
    return;
  }
  const acres = parcelAcres(parcel);
  const composition = soilSurveyComponentsFromMatches(matches, {
    maxRows: 3,
    parcelAreaAcres: acres,
  });
  parcel.properties._soilComposition = composition.length ? composition : null;
  // Per-CLI-class rollup from the UNCAPPED rows, so a class that only
  // appears in soils folded into "Other" above still counts. Same
  // aggregation, second pass — the matches are already in hand.
  const full = soilSurveyComponentsFromMatches(matches, { maxRows: Infinity, parcelAreaAcres: acres });
  const rollup = cliClassRollup(full);
  parcel.properties._cliRollup = rollup.length ? rollup : null;
}

/**
 * Stamp whatever the pre-baked shards can cover, and return the parcels they
 * could not — the ones that still need a live fetch and join.
 *
 * This is the whole payoff of r/build_soilfacts.R. The clip is ~30 ms per
 * parcel and does not tune away; a shard hit turns it into a dictionary
 * lookup. A thousand-sale farmland run over covered municipalities does no
 * geometry at all.
 *
 * A miss is NOT "no soil". The builder covers rural parcels above its
 * threshold, so a town lot, a municipality not yet built, and a parcel whose
 * roll does not match all look identical here — and all three must fall
 * through to the join rather than be stamped as having nothing. Returning
 * the misses rather than a boolean is what keeps that honest: the caller
 * fetches soil for exactly those.
 */
async function stampSoilFromShards(parcelFc) {
  const features = parcelFc?.features || [];
  if (!features.length) return { hit: 0, missFc: parcelFc };
  const munis = [...new Set(
    features.map((f) => f?.properties?.Muni_Name_With_Typ).filter(Boolean),
  )];
  if (!munis.length) return { hit: 0, missFc: parcelFc };

  const shards = new Map();
  await Promise.all(munis.map(async (m) => {
    shards.set(m, await fetchSoilfactsForMuni(m).catch(() => null));
  }));
  if ([...shards.values()].every((s) => !s)) return { hit: 0, missFc: parcelFc };

  const misses = [];
  let hit = 0;
  for (const parcel of features) {
    const shard = shards.get(parcel?.properties?.Muni_Name_With_Typ);
    const matches = shard ? soilMatchesFromShard(shard, soilRollKey(parcel.properties)) : null;
    if (!matches) { misses.push(parcel); continue; }
    // Identity mode colours by soil code, and the shard's rebuilt features
    // are not the ones applyIdentityPalette stamped, so carry the palette
    // across here the same way the fetched set gets it.
    applyCliColorsTo({ type: 'FeatureCollection', features: matches.map((m) => m.feature) });
    applySoilMatches(parcel, matches);
    hit++;
  }
  return { hit, missFc: { type: 'FeatureCollection', features: misses } };
}

function stampOfficialRiskAreas(rows, riskAreaFc) {
  const features = (riskAreaFc?.features || [])
    .map((feature) => {
      const risk = String(feature.properties?.Risk_Area ?? '').trim();
      if (!risk) return null;
      try {
        return { feature, risk, bbox: bboxOfFeature(feature) };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  if (features.length === 0) return;

  for (const row of rows || []) {
    const parcel = row?.parcel;
    if (!parcel?.geometry) continue;
    try {
      const [minLon, minLat, maxLon, maxLat] = bboxOfFeature(parcel);
      const point = [(minLon + maxLon) / 2, (minLat + maxLat) / 2];
      if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
      const hit = features.find(({ feature, bbox }) => (
        point[0] >= bbox[0] && point[0] <= bbox[2] &&
        point[1] >= bbox[1] && point[1] <= bbox[3] &&
        booleanPointInPolygon(point, feature)
      ));
      if (hit) parcel.properties._soilRiskArea = hit.risk;
    } catch {
      // Leave the cell blank for malformed geometries; risk areas should
      // never make an otherwise-good parcel row fail to render.
    }
  }
}

function legalCell(p) {
  const cell = td(legalDisplay(p));
  const details = [
    p._legalDetail ? `Detail: ${p._legalDetail}` : null,
    p._lot ? `Lot: ${p._lot}` : null,
    p._block ? `Block: ${p._block}` : null,
    p._plan ? `Plan: ${p._plan}` : null,
  ].filter(Boolean);
  if (details.length) cell.title = details.join('\n');
  return cell;
}

/**
 * Title cell. The MAO scrape stores certificates_of_title as
 * '<NUMBER> / <CITY>' for a single title or a semicolon-separated
 * list for multi-title parcels. The number is the meaningful piece
 * for an appraiser; the trailing ' / WINNIPEG' (or whichever Land
 * Titles office) just clutters the column.
 *
 * Render rules:
 *   - 1 title  → bare number, e.g. '3317402'
 *   - 2+       → first number + ' …', e.g. '2464089 …'
 *                full list lives in the cell's hover tooltip
 *   - empty    → blank cell
 */
function titleCell(p) {
  const raw = (p?._certificatesOfTitle || '').trim();
  if (!raw) return td(null);
  const numbers = parseTitleNumbers(raw);
  if (numbers.length === 0) return td(raw);  // unexpected shape — show raw
  const display = numbers.length === 1 ? numbers[0] : `${numbers[0]} …`;
  const cell = td(display);
  if (numbers.length > 1) {
    // Tooltip lists every number on its own line so the user sees the
    // full set without leaving the table. Includes the LTO suffix
    // from the raw value for context.
    cell.title = `${numbers.length} titles:\n${raw.split(/\s*;\s*/).join('\n')}`;
  } else if (raw !== numbers[0]) {
    // Single title with the LTO suffix — surface the suffix on hover.
    cell.title = raw;
  }
  return cell;
}

/**
 * Walkscore cell. Just a link to walkscore.com/score/<address> — same
 * pattern as the Asmt Report column. Walk Score's interactive page does
 * its own lookup of Walk / Transit / Bike from the address, so we don't
 * need to call the API or ship a key. No-op when the parcel has no
 * civic-address text (rural quarter-section descriptions, etc.).
 */
function walkCell(row) {
  const cell = document.createElement('td');
  const p = row.parcel.properties || {};
  const street = (p.Property_Address || '').trim();
  if (!street) {
    cell.textContent = '—';
    cell.classList.add('empty');
    return cell;
  }
  const muni = (p.Muni_Name_With_Typ || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const addressForUrl = encodeURIComponent(
    [street, muni, 'MB'].filter(Boolean).join(', ')
  );
  const a = document.createElement('a');
  a.href = `https://www.walkscore.com/score/${addressForUrl}`;
  a.target = '_blank';
  a.rel = 'noreferrer';
  a.textContent = 'Walkscore';
  a.addEventListener('click', (e) => e.stopPropagation());
  cell.appendChild(a);
  return cell;
}

/**
 * Google Street View deep link for a parcel, or '' without geometry.
 *
 * The Maps URLs pano action takes a VIEWPOINT, not an address — Google
 * opens the nearest panorama to that point, i.e. the road in front of
 * the parcel. That is what makes this work for unaddressed rural
 * parcels (a quarter-section legal description geocodes nowhere), and
 * it needs no API key. Where no panorama exists nearby, Google falls
 * back to a map at the spot instead of erroring.
 */
function streetViewUrl(feature) {
  if (!feature?.geometry) return '';
  try {
    const [minLon, minLat, maxLon, maxLat] = bboxOfFeature(feature);
    const lat = (minLat + maxLat) / 2;
    const lon = (minLon + maxLon) / 2;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '';
    return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)}%2C${lon.toFixed(6)}`;
  } catch {
    return '';
  }
}

/** StreetView cell — a 🌐 link into Street View at the parcel, same
 *  interaction pattern as the Walkscore / Flood link cells. */
function streetViewCell(row) {
  const cell = document.createElement('td');
  const url = streetViewUrl(row.parcel);
  if (!url) {
    cell.textContent = '—';
    cell.classList.add('empty');
    return cell;
  }
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.textContent = '🌐';
  a.title = 'Open Google Street View at this parcel (nearest panorama)';
  a.addEventListener('click', (e) => e.stopPropagation());
  cell.appendChild(a);
  return cell;
}

/**
 * "Flood" grid cell — which flood zone the parcel is in, plus the deep-link
 * to the standalone screening tool.
 *
 * This column used to be a bare link: one click per parcel, one answer at a
 * time. The pre-baked shards (r/build_flood.R) mean the answer can be in the
 * cell for every row at once, which is what makes it sortable, filterable
 * and exportable — the whole reason to put flood data in a set-based tool.
 * The link stays as a trailing glyph, because the standalone tool still does
 * things this column cannot: the appraisal paragraph, the static exhibit,
 * the NRCan study index, and the full source disclosure.
 *
 * Three states, and on a hazard column the difference is not cosmetic:
 *   - shard never loaded (`_floodLoaded` falsy) → no verdict text at all. We
 *     genuinely do not know, and "None" here would be a confident lie about
 *     a hazard.
 *   - shard loaded, no stamp                    → "None" in the empty style.
 *     The parcel is outside every layer this app screens against.
 *   - stamp present                             → dot + strongest zone with
 *     its coverage, the rest on hover.
 *
 * The dot colour is the zone's own (lib/flood.js), so it matches the map
 * overlay and a scan down the column separates statutory encumbrance (reds)
 * from historical inundation (blues) without reading a word.
 */
/**
 * "Land Facts" grid cell — the last observed year's dominant crop-inventory
 * class, a colour dot for its cover group, and cropped/observed years.
 * Hover for every year plus relief, wetland and open water.
 *
 * Three states, as for Flood: shard never loaded -> blank; shard loaded but
 * roll absent -> em dash in the empty style (below the farmland gate, or no
 * MASC rating — not an error); stamped -> the text.
 */
function landfactsCell(row) {
  const cell = document.createElement('td');
  cell.className = 'landfacts-cell';
  const p = row.parcel.properties || {};
  const lf = p._landfacts;
  const text = landfactsCellText(lf);
  if (!text) {
    if (p._landfactsLoaded) { cell.textContent = '\u2014'; cell.classList.add('empty'); }
    return cell;
  }
  const step = cropRampStep(lf);
  if (step) {
    const dot = document.createElement('span');
    dot.className = 'water-dot';
    dot.style.background = step.color;
    dot.title = `${step.label} (share of observed years at least half annual crop)`;
    cell.appendChild(dot);
  }
  cell.appendChild(document.createTextNode(text));
  cell.title = landfactsTooltip(lf);
  return cell;
}

/**
 * "New MF" grid cell — the year an apartment-scale building landed on the
 * roll, how many further events the roll carries, and its current unit count.
 * Hover for every event with the value before and after, plus at-sale unit
 * counts where the roll sold.
 *
 * Three states, as for Land Facts: shard never loaded -> blank; shard loaded
 * but roll absent -> em dash in the empty style (no qualifying multi-family
 * construction, which for most rolls is the truth, not an error); stamped ->
 * the text.
 */
function mfnbCell(row) {
  const cell = document.createElement('td');
  cell.className = 'landfacts-cell';
  const p = row.parcel.properties || {};
  const m = readMfnb(p._mfnb);
  const text = mfnbCellText(m);
  if (!text) {
    if (p._mfnbLoaded) { cell.textContent = '—'; cell.classList.add('empty'); }
    return cell;
  }
  const color = mfnbFillColor(m, 'year');
  if (color) {
    const dot = document.createElement('span');
    dot.className = 'water-dot';
    dot.style.background = color;
    // The dot carries the confidence, because that is the one thing a reader
    // cannot infer from the year and the unit count, and it is what decides
    // whether the row is evidence or a lead.
    const conf = bestConfidence(m);
    dot.title = `${primaryYear(m)} · ${conf ? MFNB_CONFIDENCE[conf] : ''}`;
    cell.appendChild(dot);
  }
  cell.appendChild(document.createTextNode(text));
  cell.title = mfnbTooltip(m);
  return cell;
}

/**
 * "New Condo" grid cell — the DEVELOPMENT this unit belongs to: the year it
 * landed on the roll, its type, and how many units it has. Every unit roll of
 * one development shows the same text, which is correct: the development is
 * the thing, and the grid lists its units.
 *
 * Three states, as for New MF: shard never loaded -> blank; shard loaded but
 * roll absent -> em dash (not part of a new condo development); stamped -> the
 * text.
 */
function condoDevCell(row) {
  const cell = document.createElement('td');
  cell.className = 'landfacts-cell';
  const p = row.parcel.properties || {};
  const c = readCondoDev(p._condoDev);
  const text = condoCellText(c);
  if (!text) {
    if (p._condoDevLoaded) { cell.textContent = '—'; cell.classList.add('empty'); }
    return cell;
  }
  const dot = document.createElement('span');
  dot.className = 'water-dot';
  dot.style.background = condoFillColor(c, 'type');
  dot.title = CONDO_TYPES[condoType(c)].blurb;
  cell.appendChild(dot);
  cell.appendChild(document.createTextNode(text));
  cell.title = condoTooltip(c);
  return cell;
}

function floodCell(row) {
  const cell = document.createElement('td');
  const p = row.parcel.properties || {};

  // Gate on the rendered TEXT, not on the stamp being present. A stamp whose
  // codes this build does not recognise (a shard published ahead of the app)
  // yields no text, and a bare colour dot with nothing beside it would read
  // as a zone whose name failed to load rather than as one we cannot name.
  const f = p._flood;
  const text = floodCellText(f);
  if (text) {
    const dot = document.createElement('span');
    dot.className = 'lc-dot';
    dot.style.backgroundColor = floodColor(f) || '#9aa0a6';
    cell.appendChild(dot);
    cell.appendChild(document.createTextNode(text));
    const tip = floodTooltip(f);
    if (tip) cell.title = tip;
  } else if (p._floodLoaded && !f) {
    const none = document.createElement('span');
    none.className = 'empty';
    none.textContent = 'None';
    cell.appendChild(none);
    cell.title = 'Outside every flood layer screened here: the Designated Flood '
      + 'Areas, the Special Management Area, the 1-in-200 year extent, the 1997 / '
      + '2009 / 2011 observed extents, and the Winnipeg waterway corridors.\n'
      + 'Not a flood determination — other hazards and unmapped reaches exist.';
  }

  const url = new URL('https://flood.jksmaps.com/');
  let haveTarget = false;
  if (row.parcel.geometry) {
    try {
      const [minLon, minLat, maxLon, maxLat] = bboxOfFeature(row.parcel);
      const lat = (minLat + maxLat) / 2;
      const lon = (minLon + maxLon) / 2;
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        url.searchParams.set('lat', lat.toFixed(6));
        url.searchParams.set('lon', lon.toFixed(6));
        haveTarget = true;
      }
    } catch { /* topology errors — fall through to address */ }
  }
  if (!haveTarget && p.Property_Address) {
    const muni = (p.Muni_Name_With_Typ || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    url.searchParams.set('address', [p.Property_Address, muni, 'MB'].filter(Boolean).join(', '));
    haveTarget = true;
  }
  if (haveTarget && p.Property_Address) {
    url.searchParams.set('label', p.Property_Address);
  }
  // No usable location: the verdict, if we have one, still stands — it came
  // from the roll number, not from a coordinate. Only a cell with nothing in
  // it at all falls back to the dash.
  if (!haveTarget) {
    if (!cell.hasChildNodes()) {
      cell.textContent = '—';
      cell.classList.add('empty');
    }
    return cell;
  }
  const a = document.createElement('a');
  a.href = url.toString();
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  // A glyph rather than the word "Flood": the cell's text is now the answer,
  // and a second word beside it read as though the verdict were the label of
  // the link rather than a fact about the parcel.
  a.className = 'flood-link';
  a.textContent = '↗';
  a.title = 'Open this parcel in the Manitoba flood-mapping tool — appraisal '
    + 'paragraph, static exhibit, and the NRCan study index';
  a.addEventListener('click', (e) => e.stopPropagation());
  if (cell.hasChildNodes()) cell.appendChild(document.createTextNode(' '));
  cell.appendChild(a);
  return cell;
}

/** Walk a Feature's coordinates and return [minLon, minLat, maxLon, maxLat].
 *  Inlined here so the flood/walkscore cells don't drag in another turf
 *  import — same logic as @turf/bbox for our Polygon/MultiPolygon shapes. */
function bboxOfFeature(feature) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const visit = (c) => {
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      if (c[0] < minX) minX = c[0];
      if (c[0] > maxX) maxX = c[0];
      if (c[1] < minY) minY = c[1];
      if (c[1] > maxY) maxY = c[1];
    } else {
      for (const sub of c) visit(sub);
    }
  };
  visit(feature.geometry.coordinates);
  return [minX, minY, maxX, maxY];
}

/** Cheap bbox-vs-bbox overlap test. Both bboxes are [minX, minY, maxX, maxY].
 *  Used in the per-muni Sec-Twp Grid path to keep only the river lots
 *  whose envelope touches the selected muni's envelope — avoids
 *  pushing the entire province's river-lot polygon set onto the map
 *  source when the user is focused on one muni. */
function bboxesIntersect(a, b) {
  return !(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]);
}

/**
 * Defensive dedupe for the survey-grid FC. River-lot features
 * (kind='riverlot') stay as-is because each lot has its own unique
 * identifier; DLS section features collapse to one entry per
 * (section, township, range, direction) regardless of how the label
 * was spelled. Catches any upstream duplication — pre-fix cached
 * data with mixed meridian encodings, accidental whitespace in
 * label strings, future schema changes — and also dedups by
 * polygon centroid as a final fallback if a feature lacks the
 * section/township/range/direction triple in properties.
 *
 * First feature wins; the rest drop.
 */
function dedupSectionLabels(fc) {
  const seen = new Set();
  const out = [];
  let dropped = 0;
  for (const f of fc?.features || []) {
    const p = f?.properties || {};
    if (p.kind === 'riverlot') { out.push(f); continue; }
    // Build the dedup key from the section coords if available; fall
    // back to a normalized label; final fallback to a centroid hash
    // so even malformed features dedup if they sit at the same spot.
    let key;
    if (p.section != null && p.township != null && p.range != null) {
      const dir = String(p.direction || '').toUpperCase().replace(/[^EW]/g, '');
      // Quarter is part of the dedup key in quarter-grid mode so the four
      // quarters of a section stay distinct; empty/undefined in section
      // mode where one feature per section is already the goal.
      const quarter = String(p.quarter || '').toUpperCase();
      key = `S${p.section}|T${p.township}|R${p.range}|${dir}|Q${quarter}`;
    } else if (p.label) {
      key = `L:${String(p.label).trim().toUpperCase().replace(/\s+/g, '')}`;
    } else {
      // Centroid key — quantized to ~10m so near-identical polygons
      // collapse.
      const c = centroidKey(f);
      key = c ? `C:${c}` : null;
    }
    if (key && seen.has(key)) { dropped++; continue; }
    if (key) seen.add(key);
    out.push(f);
  }
  console.info(`Sec-Twp Grid: ${fc?.features?.length || 0} features in, `
             + `${out.length} out (${dropped} duplicates dropped).`);
  return { type: 'FeatureCollection', features: out };
}

function centroidKey(f) {
  const coords = f?.geometry?.coordinates?.[0];
  if (!Array.isArray(coords) || coords.length === 0) return null;
  let cx = 0, cy = 0, n = 0;
  for (const c of coords) {
    if (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])) {
      cx += c[0]; cy += c[1]; n++;
    }
  }
  if (n === 0) return null;
  return `${(cx / n).toFixed(4)},${(cy / n).toFixed(4)}`;
}

/**
 * Combined Assessment column cell: renders the formatted Total_Value
 * as a link to the parcel's Manitoba Assessment Online report when
 * Asmt_Rpt_Url is present, otherwise renders the value as plain text.
 * Earlier versions had a separate "Asmt Report" column with a 'MAO'
 * link; merging the two cuts a column and gives users a single
 * affordance — the dollar figure itself is the link.
 */
/**
 * Roll # cell: renders Roll_No_Txt as a link to the parcel's
 * Manitoba Assessment Online report when Asmt_Rpt_Url is present,
 * matching the affordance offered by assessmentCell() below. Both
 * cells point at the same MAO URL — appraisers can click whichever
 * value (the roll # or the dollar figure) is closer to where their
 * eye landed. The cost of carrying two links per row is just the
 * extra <a> element; same network behaviour either way.
 */
function rollNumberCell(p) {
  const cell = document.createElement('td');
  const value = p.Roll_No_Txt;
  if (value == null || value === '') {
    cell.textContent = '—';
    cell.classList.add('empty');
    return cell;
  }
  const display = displayRoll(value);
  const safe = safeExternalUrl(p.Asmt_Rpt_Url);
  if (!safe) {
    cell.textContent = display;
  } else {
    const a = document.createElement('a');
    a.href = safe;
    a.target = '_blank';
    a.rel = 'noreferrer';
    a.textContent = display;
    a.title = asOfLinkTitle(p) || maoLinkTitle(p);
    a.addEventListener('click', (e) => e.stopPropagation());
    cell.appendChild(a);
  }
  // In MAO but not yet in Roll Entry — the map shows an approximate pin
  // (lib/unmappedRolls.js). Flagged here too so the row can't pass for a
  // mapped parcel once it's scrolled away from the popup.
  // Taken from the Historical snapshot: the roll and every figure on the row
  // are that date's record, not today's.
  if (p._asOfOnly) {
    const tag = document.createElement('small');
    tag.textContent = ` (as of ${p._asOfSnapshot || 'snapshot'})`;
    tag.style.color = '#b45309';
    tag.title = (p._asOfRetired
      ? `Roll since retired${p._asOfSuccessors ? `; its land is now roll ${p._asOfSuccessors.split(', ').map(displayRoll).join(', ')}` : ''}.`
      : 'Not in today\u2019s roll under this search.')
      + ` Address, value and area are as recorded on ${p._asOfSnapshot || 'the snapshot date'}.`
      + (safe ? ` ${asOfLinkTitle(p)}` : '');
    cell.appendChild(tag);
  } else if (p._asOfRow) {
    cell.appendChild(asOfRowTag(p, !!safe));
  }
  if (p._unmapped) {
    const tag = document.createElement('small');
    tag.textContent = ' (not mapped)';
    tag.style.color = '#b45309';
    tag.title = `Not on the parcel map yet. ${unmappedPlacementText(p)}`;
    cell.appendChild(tag);
  }
  return cell;
}

/**
 * What the roll's link opens under an as-of date, for its hover. '' when the
 * row is today's. A roll that still exists links to today's assessment (the
 * snapshot's own URL names a report year MAO may have dropped); a roll taken
 * from the snapshot has only that archived address.
 */
function asOfLinkTitle(p) {
  if (p._asOfRow) return 'The link opens TODAY\u2019S assessment on Manitoba Assessment Online, not the as-of record.';
  if (p._asOfOnly) return 'The link is the snapshot\u2019s archived report address; Manitoba Assessment Online may no longer serve it.';
  return '';
}

/** "(as of <date>)" beside a roll whose row shows the snapshot's record. */
function asOfRowTag(p, hasLink) {
  const tag = document.createElement('small');
  tag.className = 'as-of-tag';
  tag.textContent = ` (as of ${p._asOfSnapshot || 'snapshot'})`;
  tag.style.color = '#b45309';
  tag.style.cursor = 'help';
  const t = p._today || {};
  const then = [];
  if ('Property_Address' in t) then.push(`address ${t.Property_Address || 'blank'}`);
  if ('Frontage_or_Area' in t) then.push(`frontage/area ${t.Frontage_or_Area || 'blank'}`);
  if ('Dwelling_Units' in t) then.push(`dwelling units ${t.Dwelling_Units ?? 'blank'}`);
  if ('Total_Value' in t) then.push(`assessed ${t.Total_Value || 'blank'}`);
  tag.title = `Address, frontage or area, dwelling units, assessed value and outline are as recorded on ${p._asOfSnapshot || 'the snapshot date'}.`
    + (p._asOfZoning ? ' Zoning and development plan are from the snapshot\u2019s layers.' : '')
    + ' Legal description and title are today\u2019s.'
    + (then.length ? `\nToday: ${then.join('; ')}.` : '\nToday\u2019s roll reads the same.')
    + (hasLink ? `\n${asOfLinkTitle(p)}` : '');
  return tag;
}

/** Mark a Legal / Title cell as today's on a row that is otherwise as-of. */
function markTodayOnAsOfRow(cell, p) {
  if (!(p._asOfRow || p._asOfOnly) || !cell.textContent || cell.classList.contains('empty')) return cell;
  const tag = document.createElement('small');
  tag.textContent = ' (today)';
  tag.style.color = '#b45309';
  tag.style.cursor = 'help';
  tag.title = `From today\u2019s legal index, not the ${p._asOfSnapshot || 'as-of'} record: the snapshot carries no legal description or title.`;
  cell.appendChild(tag);
  return cell;
}

/** N1 ID cell. Shape and rationale live in lib/n1Cell.js, which is where it
 *  can be tested; this binds it to the real document and map.js's clipboard
 *  helper. */
function n1IdCell(p) {
  return buildN1Cell(document, p._n1Id, { wireCopy: wireCopyAnchor });
}

function assessmentCell(p) {
  const cell = document.createElement('td');
  cell.classList.add('num');
  const value = formatCurrency(p.Total_Value);
  const safe  = safeExternalUrl(p.Asmt_Rpt_Url);
  if (value == null) {
    cell.textContent = '—';
    cell.classList.add('empty');
    return cell;
  }
  if (!safe) {
    cell.textContent = value;
    return cell;
  }
  const a = document.createElement('a');
  a.href = safe;
  a.target = '_blank';
  a.rel = 'noreferrer';
  a.textContent = value;
  a.title = (p._asOfRow || p._asOfOnly)
    ? `Assessed value as of ${p._asOfSnapshot || 'the snapshot'}. ${asOfLinkTitle(p)}`
    : 'Open this parcel on Manitoba Assessment Online';
  a.addEventListener('click', (e) => e.stopPropagation());
  cell.appendChild(a);
  return cell;
}

function reportCell(url) {
  const cell = document.createElement('td');
  const safe = safeExternalUrl(url);
  if (!safe) {
    cell.textContent = '—';
    cell.classList.add('empty');
    return cell;
  }
  const a = document.createElement('a');
  a.href = safe;
  a.target = '_blank';
  a.rel = 'noreferrer';
  a.textContent = 'MAO';
  // Don't trigger the row's fly-to handler when the link is clicked.
  a.addEventListener('click', (e) => e.stopPropagation());
  cell.appendChild(a);
  return cell;
}

function scrollToRow(key) {
  // Phone: the table is hidden and the parcel's card is the row. True when
  // the card was found and revealed; map.js falls back to its popup on false.
  if (isPhone()) return revealResultCard(key);
  const tr = $tbody.querySelector(`tr[data-row-key="${cssEscape(String(key))}"]`);
  if (!tr) return false;
  tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  for (const prev of $tbody.querySelectorAll('tr.row-highlight')) {
    prev.classList.remove('row-highlight');
  }
  tr.classList.remove('row-highlight');
  void tr.offsetWidth;
  tr.classList.add('row-highlight');
  return true;
}

function cssEscape(s) {
  if (window.CSS && CSS.escape) return CSS.escape(s);
  return s.replace(/["\\]/g, '\\$&');
}

// ---------- Formatters ----------

/** Show only the short ZONE code (RG, CG, P, etc.) — typically 2-3 letters.
 *  The full ZONE_NAME is still available on the hover popup over a parcel. */
function formatZoneCode(z) {
  if (!z) return null;
  return z.ZONE || z.ZONE_NAME || null;
}

function formatDes(d) {
  if (!d || (!d.DES_NAME && !d.DES_CATEGORY)) return null;
  return d.DES_NAME || d.DES_CATEGORY;
}

/**
 * Build a short summary of any zoning/dev-plan amendments visible on this
 * row's primary (top-1) overlay matches. Each line is one layer; layers
 * with no amendment are omitted, and rows with no amendments at all
 * return null so the cell renders as a dash.
 *
 * Zoning side prefers AMENDMENT_DESCRIPTION when present (the source data
 * sometimes stores the from→to text directly, e.g. "RG8 to RG5"); otherwise
 * falls back to "ZBL → ZBL_A".
 */
/**
 * Treat a value as a real string only if it isn't one of the source's
 * various stand-ins for null: actual nullish, empty/whitespace string,
 * or the literal text "<Null>" / "Null" / "null" (Esri's stringified-
 * null sneaks through some service configs as text). Returns the
 * trimmed string when real, otherwise null.
 */
function formatChanges(row) {
  const parts = [];
  // Read from the changed-polygons-only join (row.zoningChanges /
  // row.devPlanChanges) populated by enrichOverlays so a parcel that
  // intersects a changed polygon as a sliver still shows the change
  // text even when its top-area zoning is unchanged. Falls back to
  // the top-2 display join when zoningChanges is empty so legacy
  // call sites (and basic searches without the changed-join data)
  // still produce something sensible.
  const zoningEntries = (row.zoningChanges?.length ? row.zoningChanges : row.zoning) || [];
  for (const entry of zoningEntries) {
    const z = entry?.feature?.properties || {};
    const amendDesc = realStr(z.AMENDMENT_DESCRIPTION);
    const zbl   = realStr(z.ZBL);
    const zblA  = realStr(z.ZBL_A);
    const zblChanged = zbl && zblA && zbl !== zblA;
    if (zblChanged) {
      parts.push(`Z: ${amendDesc || `${zbl} → ${zblA}`}`);
      break;
    } else if (amendDesc) {
      parts.push(`Z: ${amendDesc}`);
      break;
    }
  }
  const devEntries = (row.devPlanChanges?.length ? row.devPlanChanges : row.devPlan) || [];
  for (const entry of devEntries) {
    const d = entry?.feature?.properties || {};
    const dp  = realStr(d.DP_BYLAW);
    const dpA = realStr(d.DPA_BYLAW);
    if (dp && dpA && dp !== dpA) {
      parts.push(`DP: ${dp} → ${dpA}`);
      break;
    }
  }
  return parts.length === 0 ? null : parts.join(' · ');
}

function formatPercent(ratio) {
  if (ratio == null || !Number.isFinite(ratio)) return null;
  const pct = ratio * 100;
  if (pct < 0.5) return '<1%';
  return `${Math.round(pct)}%`;
}

/**
 * Compute parcel area in acres from polygon geometry. Roll_Entry's
 * Frontage_or_Area column is sometimes acres, sometimes frontage-feet; the
 * Shape__Area we'd get from the service is in the layer's CRS units (web
 * mercator m²). Computing acreage from the geometry directly with turf is
 * the most consistent approach across rural and urban parcels alike.
 */
function parcelAcres(feature) {
  if (!feature) return null;
  // Lazy-attach the result so we don't recompute on each sort tick.
  if (feature._acres != null) return feature._acres;
  // Two candidate figures:
  //  - the assessor's recorded area (Frontage_or_Area = '5.000 Acres') — the
  //    official value, normally trusted over anything we derive; and
  //  - the geometry area (turf, geodesic on WGS84 — sq m / 4046.8564224 ac;
  //    authalic-radius spherical-excess, accurate to <0.0001% of ellipsoidal).
  // resolveParcelAcres() prefers the assessor figure EXCEPT when it's an
  // implausible nominal placeholder (e.g. '0.01 Acres' on a 357-ac crown/
  // reserve polygon), where it falls back to geometry and flags the parcel.
  const rollAcres = acresFromFrontageField(feature?.properties?.Frontage_or_Area);
  let geomAcres = null;
  if (feature.geometry) {
    try { geomAcres = turfArea(feature) / 4046.8564224; } catch { geomAcres = null; }
  }
  const r = resolveParcelAcres(rollAcres, geomAcres);
  if (r.acres == null) return null;
  feature._acres = r.acres;
  if (feature.properties) {
    feature.properties._acresSource = r.source;
    if (r.rollNominal) {
      feature.properties._acresRollNominal = true;
      feature.properties._rollNominalAcres = r.rollValue;
    }
    // Roll-vs-polygon disagreement. Both figures are kept so the popup and
    // the CSV can show what they actually differ by rather than just
    // asserting that they do.
    if (r.areaMismatch) {
      feature.properties._acresMismatch = true;
      feature.properties._acresVariancePct = r.variancePct;
      feature.properties._acresGeomValue = r.geomValue;
    }
  }
  return r.acres;
}

const formatRollSize = (p) => formatRollSizeField(p?.Frontage_or_Area);

/**
 * Append the area cross-check marker to an Acres cell, if the parcel earned
 * one. No-op on the ~85% that agree, so the column stays clean.
 */
// The roll-vs-polygon area check compares two CURRENT figures. On a row showing
// the at-sale size it would warn about numbers that appear nowhere on screen,
// and on a withheld row there is no size to warn about — so the marker is gated
// on the cell actually showing today's roll figure. See showsCurrentRollSize().
function markAreaCheck(cell, p) {
  if (!cell || !p?._acresMismatch) return;
  if (!showsCurrentRollSize(p)) return;
  const gv = Number(p._acresGeomValue);
  const pct = Number(p._acresVariancePct);
  const flag = document.createElement('span');
  flag.className = 'area-check-flag';
  flag.textContent = '⚠';
  flag.title = `Roll area (${fmtAcres(p._acres)} ac) disagrees with the parcel shape`
    + `${Number.isFinite(gv) ? ` (${gv.toFixed(1)} ac)` : ''}`
    + `${Number.isFinite(pct) ? ` by ${(pct * 100).toFixed(0)}%` : ''}.`
    + ' A few percent is usually survey-vs-mapped boundary difference; a large gap can mean'
    + ' a subdivision or consolidation. Confirm on Manitoba Assessment Online before relying on the figure.';
  cell.appendChild(flag);
}

/**
 * Label an Acres / SF cell whose figure was measured from the polygon rather
 * than stated by the roll or the sales report (saleSize.showMeasuredArea).
 * Italic plus a tooltip, so a measurement never reads as a quoted figure.
 */
function markMeasuredSize(cell, p) {
  if (!cell || !showMeasuredArea(p)) return;
  cell.classList.add('size-measured');
  cell.title = 'Measured from the parcel shape. The roll and sales report state a frontage,'
    + ' not an area; this sale’s boundary is verified unchanged since the sale.';
}

/**
 * The "Area Check" CSV cell — blank when the assessor area and the polygon
 * agree (the overwhelming majority), otherwise a short phrase naming what the
 * shape measures and how far off it is. Written out in full words because the
 * cell can be read months later by someone who never saw this app.
 */
function areaCheckCsv(p) {
  if (!p) return '';
  if (p._acresRollNominal) {
    const rv = Number(p._rollNominalAcres);
    return `roll area nominal${Number.isFinite(rv) ? ` (states ${rv} ac)` : ''} — showing shape area`;
  }
  if (!p._acresMismatch) return '';
  const gv = Number(p._acresGeomValue);
  const pct = Number(p._acresVariancePct);
  const bits = [];
  if (Number.isFinite(gv)) bits.push(`shape measures ${gv.toFixed(1)} ac`);
  if (Number.isFinite(pct)) bits.push(`${(pct * 100).toFixed(0)}% apart`);
  return `roll disagrees with shape${bits.length ? ` (${bits.join(', ')})` : ''} — verify on MAO`;
}

/**
 * The acreage this row's SIZE columns and unit rates are computed from.
 *
 * Not the same thing as parcelAcres(): that is the parcel as it stands today,
 * which is what the polygon-sampled columns (land cover, soil, cultivation)
 * must keep using because they measure today's shape. The size columns instead
 * have to agree with the $/Acre beside them, and on a sales row that rate
 * divides by the size the pipeline resolved for the sale — see lib/saleSize.js.
 *
 * Returns null on a sales row whose at-sale size was withheld, which is the
 * point: the cell goes blank rather than showing a figure the rate did not use.
 * A frontage-stated row with a verified boundary gets `today` (the polygon
 * area) — see saleSizeAcres() — and markMeasuredSize() labels that cell.
 *
 * @param {object} props       the parcel's properties
 * @param {number|null} today  parcelAcres() for this row, already computed
 */
function rowSizeAcres(props, today) {
  return saleSizeState(props) === 'legacy' ? today : saleSizeAcres(props, today);
}

function formatAcres(v) {
  // One-decimal acres per the Phase 1 number-formatting tokens. The
  // 2-decimal precision that used to live here was an internal
  // preference; appraisers reading the column will still get the
  // thousands separator for large parcels (e.g. "12,345.6").
  return fmtAcres(v);
}

/**
 * Total acres across every parcel in the sale — the land the price actually
 * bought, and the denominator behind the $/Acre cell beside it.
 *
 * Same three-outcome shape as the rate cells, and for the same reason: '—'
 * when a member parcel has no area, because a partial total understates the
 * land and would make $/Acre look high while both numbers read as plausible.
 * Returns null when the row isn't part of a sale at all — td() renders that as
 * an em-dash too, but carrying the `.empty` class, which is how "no sale here"
 * stays distinguishable from "withheld" exactly as it is for $/Acre.
 *
 * A single-parcel sale still gets a figure rather than a blank. It equals the
 * Acres cell, which looks redundant, but a blank here would read as "unknown"
 * on precisely the rows where the total is most certain — and it is what makes
 * the column safe to total or eyeball down a mixed column of single- and
 * multi-parcel sales.
 */
function formatGroupAcres(p) {
  if (!p?._saleGroupSize) return null;
  if (p._saleGroupAcresIncomplete) return '—';
  const total = Number(p._saleGroupTotalAcres);
  if (!Number.isFinite(total) || total <= 0) return null;
  return fmtAcres(total);
}

/**
 * Group SF cell — the same group total in square feet, i.e. the denominator
 * $/SF divides by. Deliberately derived from _saleGroupTotalAcres rather than
 * summed separately: two independent totals over the same parcels could drift
 * apart, and then Group SF ÷ 43,560 would not equal Group Acres on screen.
 *
 * Every withholding rule matches formatGroupAcres, including the em-dash on
 * an incomplete group — a partial total understates the land and would make
 * $/SF beside it read high while both numbers still look plausible.
 */
function formatGroupSf(p) {
  if (!p?._saleGroupSize) return null;
  if (p._saleGroupAcresIncomplete) return '—';
  const total = Number(p._saleGroupTotalAcres);
  if (!Number.isFinite(total) || total <= 0) return null;
  return formatSqFtFromAcres(total);
}

/** Group $/Acre table cell. Returns the formatted dollar string, or
 *  '—' when group acres are incomplete (insufficient data flag set
 *  by computeSaleGroupTotals), or null when the parcel isn't part
 *  of a sale group at all. */
function formatGroupPpa(p) {
  if (!p?._saleGroupSize) return null;
  if (p._saleGroupAcresIncomplete) return '—';
  return fmtCurrency(p._saleGroupPpa);
}

/** Group $/SF table cell. Same shape as formatGroupPpa. $/SF is shown
 *  to two decimals because per-foot prices land in single digits
 *  where rounding to whole dollars would lose meaningful resolution. */
function formatGroupPpsf(p) {
  if (!p?._saleGroupSize) return null;
  if (p._saleGroupAcresIncomplete) return '—';
  const ppsf = Number(p._saleGroupPpsf);
  if (!Number.isFinite(ppsf) || ppsf <= 0) return null;
  return '$' + ppsf.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Group $/FF table cell — sale price ÷ total roll-stated frontage feet.
 *
 * Returns null (an empty cell, not an em-dash) when the roll states an
 * area rather than a frontage, which is the majority of parcels. A dash
 * would read as "we tried and failed"; there is simply no frontage on
 * these records, and ~63% of the grid saying so would be noise.
 *
 * The em-dash IS used for the one case worth flagging: a multi-parcel
 * sale where some members state a frontage and others don't, so a rate
 * could have been computed and was deliberately withheld as misleading.
 *
 * Whole dollars (Jason, 2026-08-12), like $/Acre and $/Lot rather than
 * $/SF. Frontage rates run to hundreds or thousands of dollars a foot,
 * so cents are noise on the end of a figure nobody quotes that precisely.
 */
function formatGroupPpff(p) {
  const state = frontageRateState(p);
  if (state === 'withheld') return '—';
  if (state === 'none') return null;
  return fmtCurrency(p._saleGroupPpff);
}

/** Group $/Lot table cell — sale price ÷ number of parcels in the
 *  group. Doesn't depend on acres so it works even when acres are
 *  incomplete (no '—' fallback needed). */
function formatGroupPpl(p) {
  if (!p?._saleGroupSize) return null;
  return fmtCurrency(p._saleGroupPpl);
}

/**
 * Build the selection checkbox cell for a row.
 *
 * Checked = shown. Unchecking re-pushes the map source and republishes the
 * charts immediately, so the effect is visible without a re-render; the row
 * itself stays on the grid, dimmed, because a culled comp you cannot see is
 * a comp you cannot put back.
 *
 * Unlike the star beside it, this column shows on BOTH tabs (Jason,
 * 2026-09-13: "this functionality should work on both property search and
 * sales analysis"). Culling a noisy parcel off the map is just as useful on a
 * plain search, and every consumer it feeds — setMapData, exportCsv — is
 * shared between the two tabs already. The charts are the one sales-only
 * consumer, and they are simply not in play on a property search.
 */
function selectCell(row) {
  const cell = document.createElement('td');
  cell.classList.add('sel-col');
  const key = saleRowKey(row?.parcel?.properties);
  if (!key) return cell;
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.className = 'row-select';
  box.checked = !deselectedSaleKeys.has(key);
  box.title = 'Show this sale on the map, in the CSV export and in the charts. '
    + 'Unticking hides it from all three for this session.';
  box.dataset.selKey = key;
  const sale = rowSaleTag(row);
  if (sale.key) box.dataset.saleKey = sale.key;
  paintSelectBox(box);
  box.addEventListener('click', (e) => e.stopPropagation());
  box.addEventListener('change', () => {
    if (box.checked) deselectedSaleKeys.delete(key);
    else deselectedSaleKeys.add(key);
    box.closest('tr')?.classList.toggle('deselected', !box.checked);
    paintSelectBox(box);
    applySelectionToMapAndCharts();
    syncSelectAllBox();
    // Unticking a SALE asks why (optional): the same reasons the charts
    // page's Excluded records panel keeps.
    if (!box.checked && sale.key && document.body.classList.contains('sales-mode')) openReasonPrompt(box, sale.key);
  });
  cell.appendChild(box);
  return cell;
}

/** The checkbox title: what it does, plus the exclusion reason once unticked. */
function paintSelectBox(box) {
  const reason = !box.checked && box.dataset.saleKey ? exclReasons[box.dataset.saleKey] : '';
  box.title = reason
    ? `Excluded: ${reason}. Tick to include this sale again.`
    : 'Show this sale on the map, in the CSV export and in the charts. '
      + 'Unticking hides it from all three for this session.';
}

/**
 * The exclusion-reason popover beside an unticked checkbox (Jason,
 * 2026-10-06): the suggestions or free text, Enter or Save to keep it,
 * Escape or Skip to leave it blank. Clicking away keeps whatever was typed.
 * Either way the row stays unticked — the reason is optional.
 */
let reasonPrompt = null;
function closeReasonPrompt(save) {
  if (!reasonPrompt) return;
  const { el, input, key, box, onDoc } = reasonPrompt;
  reasonPrompt = null;
  document.removeEventListener('pointerdown', onDoc, true);
  if (save) saveExclReason(key, input.value);
  el.remove();
  paintSelectBox(box);
}
function openReasonPrompt(box, key) {
  closeReasonPrompt(true);
  const el = document.createElement('div');
  el.className = 'excl-reason-pop';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Why exclude this sale?');
  const label = document.createElement('label');
  label.textContent = 'Why exclude this sale? (optional)';
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 200;
  input.placeholder = 'Pick or type a reason';
  input.value = exclReasons[key] || '';
  const listId = 'excl-reason-suggestions';
  if (!document.getElementById(listId)) {
    const dl = document.createElement('datalist');
    dl.id = listId;
    for (const r of EXCLUSION_REASONS) {
      const o = document.createElement('option');
      o.value = r;
      dl.appendChild(o);
    }
    document.body.appendChild(dl);
  }
  input.setAttribute('list', listId);
  label.appendChild(input);
  const actions = document.createElement('div');
  actions.className = 'excl-reason-actions';
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.textContent = 'Skip';
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'primary';
  save.textContent = 'Save';
  actions.append(skip, save);
  el.append(label, actions);
  document.body.appendChild(el);
  const r = box.getBoundingClientRect();
  const left = Math.min(window.innerWidth - el.offsetWidth - 8, r.right + 8);
  const top = Math.min(window.innerHeight - el.offsetHeight - 8, r.top - 6);
  el.style.left = `${Math.max(8, left)}px`;
  el.style.top = `${Math.max(8, top)}px`;
  const onDoc = (ev) => { if (!el.contains(ev.target)) closeReasonPrompt(true); };
  reasonPrompt = { el, input, key, box, onDoc };
  document.addEventListener('pointerdown', onDoc, true);
  skip.addEventListener('click', () => closeReasonPrompt(false));
  save.addEventListener('click', () => closeReasonPrompt(true));
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); closeReasonPrompt(true); }
    else if (ev.key === 'Escape') { ev.preventDefault(); closeReasonPrompt(false); }
  });
  input.focus();
}

/**
 * Warn before an action that will silently carry fewer sales than the grid
 * shows. Returns true to proceed.
 *
 * Jason asked for this explicitly (2026-09-13) when choosing to have unticking
 * reach the export and the charts as well as the map: the further a cull
 * travels, the more places a number can quietly change.
 */
function confirmCulledExport(culled, total, what) {
  const rowWord = culled === 1 ? 'row is' : 'rows are';
  return window.confirm(
    culled + ' of ' + total + ' ' + rowWord + ' unticked and will be EXCLUDED from this '
    + what + '.' + String.fromCharCode(10) + String.fromCharCode(10)
    + 'Tick them back on in the grid first if you want them included.'
    + String.fromCharCode(10) + String.fromCharCode(10)
    + 'Continue without them?',
  );
}

/**
 * The header checkbox: tick all / untick all, across the WHOLE result set
 * rather than the current page — a cull that silently stopped at the page
 * boundary would be worse than no button at all.
 *
 * Indeterminate when the selection is mixed, so the header reports the real
 * state instead of implying "none" whenever one row is off.
 */
function syncSelectAllBox() {
  const box = document.getElementById('select-all-rows');
  if (!box) return;
  const total = currentRows.length;
  const culled = deselectedCount(currentRows);
  box.checked = total > 0 && culled === 0;
  box.indeterminate = culled > 0 && culled < total;
  box.title = culled > 0
    ? culled + ' of ' + total + ' rows unticked — tick to restore all'
    : 'Untick to hide every row from the map, export and charts';
}

function wireSelectAllBox() {
  const box = document.getElementById('select-all-rows');
  if (!box) return;
  // The <th> is a sort target; without this a tick would also re-sort.
  box.addEventListener('click', (e) => e.stopPropagation());
  box.addEventListener('change', () => {
    if (box.checked) {
      deselectedSaleKeys = new Set();
    } else {
      for (const r of currentRows) {
        const key = saleRowKey(r?.parcel?.properties);
        if (key) deselectedSaleKeys.add(key);
      }
    }
    // Every visible checkbox and row class has to follow, and there can be
    // hundreds — a re-render is cheaper to reason about than walking the DOM.
    if (currentRows.length > 0) renderTable(currentRows, { resetPage: false });
    applySelectionToMapAndCharts();
    syncSelectAllBox();
  });
}
wireSelectAllBox();

/** Re-push the map source and the charts from the current rows. Both read
 *  the selection themselves, so this is just "tell them to look again". */
function applySelectionToMapAndCharts() {
  if (currentRows.length > 0) {
    // Re-frame on the parcels that are still ticked (Jason, 2026-10-10):
    // culling the far end of a street should bring the rest back to the
    // centre. Only while something is still ticked — an empty highlight
    // would fly the camera back to the whole province, which throws away
    // the user's place for no gain.
    const anyTicked = currentRows.some((r) => rowIsSelected(r));
    setMapData(
      { type: 'FeatureCollection', features: currentRows.map((r) => r.parcel) },
      lastZoningFc || EMPTY_FC,
      lastDevPlanFc || EMPTY_FC,
      { fit: anyTicked },
    );
  }
  publishSalesCharts();
  renderResultsStatus();
  // Unticked sales are not numbered, so a tick change moves the count.
  refreshNumberStarredBtn();
}

/**
 * A dot clicked in the charts tab: untick (or re-tick) that sale's rows in
 * the grid. The charts tab sends the row keys it was given, and only keys
 * that name a row on the grid right now are acted on — a message from a
 * tab still showing an older result set must not cull rows it never saw.
 */
function applyChartsExclusion(msg) {
  if (!Array.isArray(msg?.keys) || typeof msg.excluded !== 'boolean') return;
  const live = new Set(currentRows.map((r) => saleRowKey(r?.parcel?.properties)).filter(Boolean));
  const keys = msg.keys.filter((k) => typeof k === 'string' && live.has(k));
  if (!keys.length) return;
  for (const k of keys) {
    if (msg.excluded) deselectedSaleKeys.add(k);
    else deselectedSaleKeys.delete(k);
  }
  renderTable(currentRows, { resetPage: false });
  applySelectionToMapAndCharts();
  syncSelectAllBox();
}

// ---------- job file (Jason, 2026-10-07) ------------------------------------
//
// Save / Open job: one JSON file carrying the whole Sales Analysis assignment —
// the loaded sales themselves (their CSV text, so it reopens on any machine
// without the MAO database), the sidebar filters, the subject, the grid's
// sort / unticked rows / stars, the comp tags and exclusion reasons, and the
// Sales Charts page's settings. lib/jobFile.js builds and validates the
// document; this gathers and applies it.

/** The multi-select filters, by their <details> id. */
const JOB_MULTIS = {
  'asmt-class': asmtClassFilter,
  'primaryprop-filter': primaryPropFilter,
  'zoning-filter': zoningFilter,
  'zonecat-filter': zoneCatFilter,
};
/** Applied after the sales load: the subject muni's options come from them. */
const JOB_SUBJECT_IDS = ['subject-muni', 'subject-roll', 'distance-max'];
const CHARTS_OPTS_KEY = 'mbps_charts_opts_v2';
const CHARTS_WORKFILE_KEY = 'mbps_charts_workfile_v1';

function jobControlEls() {
  return [...document.querySelectorAll('.sidebar input[id], .sidebar select[id], .sidebar textarea[id]')]
    .filter((el) => isJobControl({ id: el.id, type: el.type, className: el.className }));
}

function collectJobControls() {
  const out = {};
  for (const el of jobControlEls()) {
    if (el.type === 'checkbox' || el.type === 'radio') out[el.id] = !!el.checked;
    else if (el.multiple) out[el.id] = [...el.selectedOptions].map((o) => o.value);
    else out[el.id] = el.value;
  }
  return out;
}

/**
 * Set saved controls, firing input + change only where the value actually
 * changes — the same events a person typing would fire, so every filter
 * listener runs, and an untouched field stays quiet.
 */
function applyJobControls(controls, { only = null, skip = [] } = {}) {
  for (const [id, v] of Object.entries(controls || {})) {
    if (skip.includes(id) || (only && !only.includes(id))) continue;
    const el = document.getElementById(id);
    if (!el || !el.closest('.sidebar') || !isJobControl({ id, type: el.type, className: el.className })) continue;
    if (el.type === 'checkbox' || el.type === 'radio') {
      if (el.checked === !!v) continue;
      el.checked = !!v;
    } else if (el.multiple && Array.isArray(v)) {
      for (const o of el.options) o.selected = v.includes(o.value);
    } else {
      if (el.value === String(v ?? '')) continue;
      el.value = String(v ?? '');
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new CustomEvent('chip-input:reseed', { bubbles: true }));
  }
}

function collectJobPills() {
  const out = {};
  for (const pill of document.querySelectorAll('.sidebar [data-pill]')) {
    const name = pill.dataset.pill;
    if (!name || JOB_SKIPPED_PILLS.includes(name)) continue;
    const seg = pill.querySelector('[data-mode][aria-pressed="true"]');
    if (seg) out[name] = seg.dataset.mode;
  }
  return out;
}

/** Restored by clicking the segment, as the shared-link restore does. */
function applyJobPills(pills) {
  for (const [name, mode] of Object.entries(pills || {})) {
    if (JOB_SKIPPED_PILLS.includes(name)) continue;
    const pill = document.querySelector(`.sidebar [data-pill="${CSS.escape(name)}"]`);
    const seg = pill?.querySelector(`[data-mode="${CSS.escape(String(mode))}"]`);
    if (seg && !seg.disabled && seg.getAttribute('aria-pressed') !== 'true') seg.click();
  }
}

function readStoredJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}

/**
 * A job's name when no subject is set: its main municipality and how many
 * sales — "RITCHOT (RM) — 3 sales", "TACHE (RM) +2 — 41 sales". The sales
 * source's own name reads "Paste: Sale Date,Consideration,…" for pasted data,
 * which is no use in the recent-jobs list.
 */
function jobNameFromSales(rows) {
  const counts = new Map();
  const sales = new Set();
  for (const r of rows || []) {
    const p = r?.parcel?.properties || {};
    const m = p.Muni_Name_With_Typ || p.Municipality;
    if (m) counts.set(m, (counts.get(m) || 0) + 1);
    if (p._saleGroupId != null) sales.add(p._saleGroupId);
  }
  const munis = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m);
  if (!munis.length) return lastSalesSource?.name || 'Sales job';
  const n = sales.size || (rows || []).length;
  return `${munis[0]}${munis.length > 1 ? ` +${munis.length - 1}` : ''} — ${n} ${n === 1 ? 'sale' : 'sales'}`;
}

function saveJob() {
  if (!csvFullRows || !lastSalesSource) {
    window.alert('Load sales in Sales Analysis first: a job file holds the sales it was made from.');
    return;
  }
  const allRows = csvFullRows;
  const starred = new Set();
  const saleKeys = new Set();
  for (const row of allRows) {
    const fav = parcelLegalKey(row?.parcel?.properties || {});
    if (fav && favoriteKeys.has(fav)) starred.add(fav);
    const { key } = rowSaleTag(row);
    if (key) saleKeys.add(key);
  }
  const reasons = {};
  for (const [k, r] of Object.entries(exclReasons)) if (saleKeys.has(k)) reasons[k] = r;
  const subjectRoll = $subjectRoll?.value?.trim() || '';
  let job;
  try {
    job = buildJob({
      build: APP_COMMIT,
      name: subjectRoll ? `Subject roll ${subjectRoll}` : jobNameFromSales(allRows),
      sales: lastSalesSource,
      sidebar: { controls: collectJobControls(), multis: Object.fromEntries(Object.entries(JOB_MULTIS).map(([id, ms]) => [id, ms.getSelected()])), pills: collectJobPills() },
      subject: subjectRoll ? { muni: $subjectMuni?.value || '', roll: subjectRoll, distanceMax: $distanceMax?.value || '' } : null,
      grid: { sort: currentSort, unticked: [...deselectedSaleKeys], starred: [...starred] },
      tags: compTags,
      reasons,
      charts: { opts: readStoredJson(CHARTS_OPTS_KEY), workfileOff: readStoredJson(CHARTS_WORKFILE_KEY)?.off || [] },
      overlays: readCurrentUrlState().overlays || [],
      columns: {
        preset: lastColumnPreset,
        visible: listAllColumns().filter(({ key }) => isColumnVisible(key)).map(({ key }) => key),
      },
    });
  } catch (err) {
    window.alert(err.message || String(err));
    return;
  }
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const today = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const text = JSON.stringify(job);
  downloadBlob(new Blob([text], { type: 'application/json' }), jobFileName(subjectRoll, today));
  addRecentJob(job, text).then(refreshRecentJobs);
}

/**
 * Open a job: load its sales through the ordinary import, then lay the
 * filters, subject, grid state, tags, reasons and chart settings back over
 * them. Filters set before the import are applied by the import's own final
 * refilter; the multi-selects and the subject need the loaded data first.
 */
async function openJob(job) {
  setActiveTab('sales', { skipFocus: true });
  applyJobControls(job.sidebar.controls, { skip: JOB_SUBJECT_IDS });
  applyJobPills(job.sidebar.pills);
  await handleSalesUpload(job.sales);
  if (!csvFullRows) throw new Error('The job\'s sales did not load — see the message above the grid.');

  for (const [id, values] of Object.entries(job.sidebar.multis)) {
    const ms = JOB_MULTIS[id];
    if (!ms || !Array.isArray(values)) continue;
    ms.setSelected(values);
    document.getElementById(id)?.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (job.subject?.roll) {
    applyJobControls({ 'subject-muni': job.subject.muni, 'subject-roll': job.subject.roll, 'distance-max': job.subject.distanceMax });
    await applySubjectFromInput();
  }

  // Grid state. Unticked rows are keyed by parcel + sale sequence, which the
  // same sales text reproduces exactly.
  deselectedSaleKeys = new Set(job.grid.unticked);
  for (const k of job.grid.starred) if (favoriteKeys.size < FAV_CAP) favoriteKeys.add(k);
  saveFavorites();
  saveCompTags(normalizeTags(job.tags));
  exclReasons = { ...exclReasons, ...normalizeReasons(job.reasons) };
  try { localStorage.setItem(EXCL_REASONS_KEY, JSON.stringify(exclReasons)); } catch { /* private mode */ }
  // The charts page's settings, with its effective date pinned: a reopened
  // job is about its own date, not today's (see the charts page's readOpts).
  if (job.charts.opts) {
    const { frozen, ...rest } = job.charts.opts;
    void frozen;
    try { localStorage.setItem(CHARTS_OPTS_KEY, JSON.stringify({ ...rest, effDatePinned: !!rest.effDate })); } catch { /* private mode */ }
  }
  try {
    // Keep this browser's own embed choice; the job carries only the list.
    localStorage.setItem(CHARTS_WORKFILE_KEY, JSON.stringify({ ...(readStoredJson(CHARTS_WORKFILE_KEY) || {}), off: job.charts.workfileOff }));
  } catch { /* private mode */ }

  if (job.grid.sort && SORT_KEYS[job.grid.sort.col]) {
    currentSort = { col: job.grid.sort.col, dir: job.grid.sort.dir === 'desc' ? 'desc' : 'asc' };
    updateSortIndicators();
  }
  renderTable(currentRows, { resetPage: true });
  for (const row of currentRows) {
    const fav = parcelLegalKey(row?.parcel?.properties || {});
    if (fav && favoriteKeys.has(fav)) setStarredOnMap(row.parcel, true);
  }
  applySelectionToMapAndCharts();
  syncSelectAllBox();
  repaintStars();
  refreshRouteStarredBtn();
  // The grid's columns. Re-applying the preset is what brings an
  // Agricultural job's soil and water-rights columns back FILLED: picking it
  // runs the same load as picking it by hand (onPresetApply ->
  // ensureAgriculturalGridData). Shard soil is stamped on every sales load
  // anyway; the preset adds the water-rights columns and the live join for
  // the parcels the shards miss. Then any column shown or hidden by hand.
  if (job.columns) {
    if (job.columns.preset) applyPreset(job.columns.preset);
    if (Array.isArray(job.columns.visible)) {
      const want = new Set(job.columns.visible);
      for (const { key } of listAllColumns()) {
        if (isColumnVisible(key) !== want.has(key)) setColumnVisible(key, want.has(key));
      }
    }
  }
  // The main map's layer toggles, exactly as saved (a job from before they
  // were saved leaves the current ones alone): press the saved ones through
  // the shared-link restore, and release any other that is on.
  if (Array.isArray(job.overlays)) {
    const want = new Set(job.overlays);
    for (const btn of document.querySelectorAll('button.overlay-btn[id$="-toggle"]')) {
      if (btn.getAttribute('aria-pressed') === 'true' && !want.has(btn.id.replace(/-toggle$/, '')) && !btn.disabled) btn.click();
    }
    restoreUrlOverlays({ overlays: job.overlays });
  }
}

const $jobOpenInput = document.getElementById('job-open-input');
document.getElementById('job-save')?.addEventListener('click', saveJob);
document.getElementById('job-open')?.addEventListener('click', () => $jobOpenInput?.click());
/** Open a job from its text — a picked file or a recent-jobs entry. */
async function openJobText(text, fallbackName) {
  let job;
  try { job = parseJob(text); } catch (err) { window.alert(err.message || String(err)); return; }
  const saved = job.savedAt ? new Date(job.savedAt).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' }) : 'an unknown date';
  const busy = csvFullRows || compTags.comps.length || compTags.set1.length || compTags.set2.length;
  if (busy && !window.confirm(`Open "${job.name || fallbackName}" (saved ${saved})?`
    + String.fromCharCode(10, 10)
    + 'It replaces the loaded sales, the filters, the comp numbers and Land Sets, and the chart settings.')) return;
  addRecentJob(job, text).then(refreshRecentJobs);
  try {
    await openJob(job);
  } catch (err) {
    console.warn('Open job failed', err);
    window.alert(`The job did not open completely: ${err.message || err}`);
  }
}

$jobOpenInput?.addEventListener('change', async () => {
  const file = $jobOpenInput.files?.[0];
  $jobOpenInput.value = '';
  if (!file) return;
  await openJobText(await file.text(), file.name);
});

/**
 * The recent-jobs picker (2026-10-07): the last few jobs saved or opened in
 * this browser (lib/recentJobs.js, IndexedDB). Hidden when there are none or
 * the browser has no IndexedDB.
 */
const $jobRecent = document.getElementById('job-recent');
async function refreshRecentJobs() {
  if (!$jobRecent) return;
  const list = recentJobsAvailable() ? await listRecentJobs() : [];
  $jobRecent.textContent = '';
  const head = document.createElement('option');
  head.value = '';
  head.textContent = list.length ? `Recent jobs (${list.length})…` : 'Recent jobs';
  $jobRecent.appendChild(head);
  for (const r of list) {
    const o = document.createElement('option');
    o.value = r.id;
    const when = r.savedAt ? new Date(r.savedAt).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
    o.textContent = `${r.name}${when ? ` — saved ${when}` : ''}`;
    $jobRecent.appendChild(o);
  }
  if (list.length) {
    const clear = document.createElement('option');
    clear.value = '__clear';
    clear.textContent = 'Clear this list';
    $jobRecent.appendChild(clear);
  }
  $jobRecent.closest('.job-recent-row')?.toggleAttribute('hidden', !list.length);
}
$jobRecent?.addEventListener('change', async () => {
  const id = $jobRecent.value;
  $jobRecent.value = '';
  if (!id) return;
  if (id === '__clear') {
    if (window.confirm('Forget the recent jobs in this browser? The job files themselves are not touched.')) {
      await clearRecentJobs();
      refreshRecentJobs();
    }
    return;
  }
  const rec = await getRecentJob(id);
  if (!rec?.text) { window.alert('That job is no longer stored in this browser — open its file instead.'); refreshRecentJobs(); return; }
  await openJobText(rec.text, rec.name);
});
refreshRecentJobs();

/** Build the favourites star cell for a row. Click toggles the
 *  in-memory + localStorage favourite state and stops the click
 *  from bubbling up to the row-click handler (which would otherwise
 *  fly the map to the parcel). Cells outside sales-mode are hidden
 *  by CSS — the rendered classes still flip when starred so the
 *  user sees the change immediately on re-toggling sales mode. */
function favoriteCell(row) {
  const cell = document.createElement('td');
  cell.classList.add('sales-only', 'fav-col');
  const key = parcelLegalKey(row?.parcel?.properties || {});
  if (!key) return cell;
  const btn = document.createElement('button');
  btn.type = 'button';
  // Lets the click handler find every row showing this same parcel.
  btn.dataset.favKey = key;
  const sale = rowSaleTag(row);
  if (sale.key) btn.dataset.saleKey = sale.key;
  paintStar(btn);
  // Land Sets from the grid (2026-10-07): right-click or Alt-click opens the
  // tag menu instead of toggling the star.
  btn.addEventListener('contextmenu', (e) => {
    if (!sale.key) return;
    e.preventDefault();
    e.stopPropagation();
    openTagMenu(btn, row, sale);
  });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.altKey && sale.key) { openTagMenu(btn, row, sale); return; }
    const wasFav = favoriteKeys.has(key);
    if (wasFav) favoriteKeys.delete(key);
    else if (favoriteKeys.size < FAV_CAP) favoriteKeys.add(key);
    saveFavorites();
    // The star is the comp tag: starring makes this SALE the next numbered
    // comparable, unstarring takes it off (and renumbers the rest).
    if (sale.key) {
      const inComps = compTags.comps.includes(sale.key);
      if (!wasFav && !inComps) saveCompTags(toggleTag(compTags, 'comps', sale.key, sale.rec));
      else if (wasFav && inComps) saveCompTags(removeTag(compTags, 'comps', sale.key));
    }
    // Local DOM swap rather than a full re-render — keeps the rest of the
    // table stable and avoids losing scroll position. Every star repaints:
    // a repeat-sold parcel's other rows share the favourite, and removing
    // one comp renumbers the rest.
    repaintStars();
    setStarredOnMap(row?.parcel, favoriteKeys.has(key));
    refreshRouteStarredBtn();
  });
  cell.appendChild(btn);
  return cell;
}

/**
 * The grid's tag menu (2026-10-07): Comp, Land Set 1 and Land Set 2 for one
 * sale, each a toggle that says what a click will do. The Comp line keeps
 * the star rule — a comp is starred, un-comping unstars — so the star and the
 * number never disagree. Escape or a click elsewhere closes it.
 */
let tagMenu = null;
function closeTagMenu() {
  if (!tagMenu) return;
  document.removeEventListener('pointerdown', tagMenu.onDoc, true);
  document.removeEventListener('keydown', tagMenu.onKey, true);
  tagMenu.el.remove();
  tagMenu = null;
}
function openTagMenu(anchor, row, sale) {
  closeTagMenu();
  const fav = parcelLegalKey(row?.parcel?.properties || {});
  const el = document.createElement('div');
  el.className = 'tag-menu';
  el.setAttribute('role', 'menu');
  const items = [
    ['comps', 'Comparable'],
    ['set1', 'Land Set 1'],
    ['set2', 'Land Set 2'],
  ];
  for (const [list, name] of items) {
    const n = tagNumber(compTags, list, sale.key);
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitemcheckbox');
    b.setAttribute('aria-checked', String(!!n));
    b.className = n ? 'is-on' : '';
    b.textContent = n ? `✓ ${name} #${n} — remove` : `Add as ${name} #${compTags[list].length + 1}`;
    b.addEventListener('click', () => {
      saveCompTags(toggleTag(compTags, list, sale.key, sale.rec));
      if (list === 'comps' && fav) {
        if (n) favoriteKeys.delete(fav);
        else if (favoriteKeys.size < FAV_CAP) favoriteKeys.add(fav);
        saveFavorites();
        setStarredOnMap(row?.parcel, favoriteKeys.has(fav));
      }
      closeTagMenu();
      repaintStars();
      refreshRouteStarredBtn();
    });
    el.appendChild(b);
  }
  document.body.appendChild(el);
  const r = anchor.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, r.left))}px`;
  el.style.top = `${Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 8, r.bottom + 4))}px`;
  const onDoc = (ev) => { if (!el.contains(ev.target)) closeTagMenu(); };
  const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); closeTagMenu(); anchor.focus(); } };
  tagMenu = { el, onDoc, onKey };
  document.addEventListener('pointerdown', onDoc, true);
  document.addEventListener('keydown', onKey, true);
  el.querySelector('button')?.focus();
}

/**
 * Draw a star button from the current favourites and comp tags: ★3 for the
 * third comparable, ★ for a starred parcel that is not (or not in this sale)
 * a comp, ☆ otherwise. The title names any Land Set as well.
 */
function paintStar(btn) {
  const fav = favoriteKeys.has(btn.dataset.favKey);
  const saleKey = btn.dataset.saleKey || null;
  const n = tagNumber(compTags, 'comps', saleKey);
  btn.className = fav ? 'fav-star active' : 'fav-star';
  // Land Set places ride after the star (2026-10-07): "★2 L1-3", "☆ L2-1".
  const sets = [['set1', 'L1'], ['set2', 'L2']]
    .map(([list, short]) => { const k = tagNumber(compTags, list, saleKey); return k ? `${short}-${k}` : null; })
    .filter(Boolean);
  btn.textContent = (fav ? (n ? `★${n}` : '★') : '☆') + (sets.length ? ` ${sets.join(' ')}` : '');
  const tags = tagDescriptions(compTags, saleKey);
  const menuHint = saleKey ? ' Right-click (or Alt-click) for Land Sets.' : '';
  btn.title = (fav
    ? `${tags.length ? `${tags.join(' · ')} — ` : ''}Unstar to remove from the comparables.`
    : `${tags.length ? `${tags.join(' · ')} — ` : ''}Star — make this sale the next numbered comparable (shown on the Sales Charts too).`) + menuHint;
  btn.setAttribute('aria-pressed', String(fav));
  btn.closest('tr')?.classList.toggle('starred', fav);
}
function repaintStars() {
  for (const el of document.querySelectorAll('#results td.fav-col button.fav-star')) paintStar(el);
}

/**
 * Starred sales on the grid that have no comp number yet, in the grid's
 * displayed order, once per sale (a multi-parcel sale's rows share a key).
 * Unticked rows are left out: an excluded sale is not a comparable.
 */
function unnumberedStarredSales() {
  const out = [];
  const seen = new Set();
  for (const row of sortRows(currentRows || [])) {
    const fav = parcelLegalKey(row?.parcel?.properties || {});
    if (!fav || !favoriteKeys.has(fav) || !rowIsSelected(row)) continue;
    const sale = rowSaleTag(row);
    if (!sale.key || seen.has(sale.key) || compTags.comps.includes(sale.key)) continue;
    seen.add(sale.key);
    out.push(sale);
  }
  return out;
}

/** Show the button only in Sales Analysis, and only when it has work to do. */
function refreshNumberStarredBtn() {
  const btn = document.getElementById('number-starred');
  if (!btn) return;
  const n = document.body.classList.contains('sales-mode') ? unnumberedStarredSales().length : 0;
  btn.hidden = n === 0;
  btn.textContent = `Number starred (${n})`;
  btn.title = `Give the ${n} starred sale${n === 1 ? '' : 's'} without a comp number the next numbers, `
    + `in the grid's current order (after ★${compTags.comps.length || 0}). Unticked sales are skipped.`;
}

/**
 * "Number my starred sales" (Jason, 2026-10-07): stars made before the star
 * became the numbered comp carry no number. Append every such sale to the
 * comp list in the grid's current sort order, so sorting first (by date, by
 * $/Acre…) chooses the numbering. Existing numbers are kept.
 */
function numberStarredSales() {
  const todo = unnumberedStarredSales();
  if (!todo.length) return;
  let next = compTags;
  for (const { key, rec } of todo) next = toggleTag(next, 'comps', key, rec);
  saveCompTags(next);
  repaintStars();
  refreshRouteStarredBtn();
}
document.getElementById('number-starred')?.addEventListener('click', numberStarredSales);

/**
 * The charts page changed the comp tags: star the parcels of every sale that
 * became a comp, unstar those of every sale that stopped being one, and
 * repaint. Only rows on the grid now are touched.
 */
function syncStarsFromTags(prev, next) {
  const before = new Set(prev.comps);
  const after = new Set(next.comps);
  let changed = false;
  for (const row of currentRows || []) {
    const { key } = rowSaleTag(row);
    if (!key || before.has(key) === after.has(key)) continue;
    const fav = parcelLegalKey(row?.parcel?.properties || {});
    if (!fav) continue;
    if (after.has(key) && favoriteKeys.size < FAV_CAP) favoriteKeys.add(fav);
    else if (!after.has(key)) favoriteKeys.delete(fav);
    setStarredOnMap(row.parcel, after.has(key));
    changed = true;
  }
  if (changed) saveFavorites();
  repaintStars();
  refreshRouteStarredBtn();
}

window.addEventListener('storage', (e) => {
  if (e.key === COMP_TAGS_KEY) {
    const prev = compTags;
    compTags = readCompTags();
    syncStarsFromTags(prev, compTags);
  } else if (e.key === EXCL_REASONS_KEY) {
    exclReasons = readExclReasons();
    for (const box of document.querySelectorAll('#results input.row-select')) paintSelectBox(box);
  }
});

/**
 * Flip the `starred` map feature-state for a parcel (and every
 * sibling in its sale group, since starring one half of a 2-parcel
 * sale should colour the whole assembly). Reads OBJECTIDs from the
 * sale-group rollIds array stamped by computeSaleGroupTotals; falls
 * back to the parcel's own OBJECTID for single-parcel sales / non-
 * CSV searches. mapReady gates the call so an early invocation (page
 * paint before WebGL init) doesn't drop the state.
 */
function setStarredOnMap(parcel, on) {
  const oids = new Set();
  const groupOids = parcel?.properties?._saleGroupRollIds;
  if (Array.isArray(groupOids)) for (const o of groupOids) if (o != null) oids.add(o);
  const own = parcel?.properties?.OBJECTID;
  if (own != null) oids.add(own);
  if (oids.size === 0) return;
  mapReady.then(() => {
    for (const oid of oids) {
      map.setFeatureState({ source: 'parcels', id: oid }, { starred: !!on });
    }
  });
}

/**
 * Walk every parcel in the current FC and apply the `starred`
 * feature-state to anyone in favoriteKeys. Called after every
 * setMapData so stars persist across re-renders (filter changes,
 * sort changes, fresh uploads of the same CSV). Also walks the
 * rendered rows to apply the .starred class for table shading.
 */
function applyStarredFromFavorites(parcelFc) {
  // Route Starred gating tracks the same events that change starred
  // state on screen — refresh it here even when nothing is starred,
  // so the button correctly disables after an unstar-everything.
  refreshRouteStarredBtn();
  if (favoriteKeys.size === 0) return;
  // Map-side flip
  for (const f of parcelFc?.features || []) {
    const k = parcelLegalKey(f.properties || {});
    if (k && favoriteKeys.has(k)) setStarredOnMap(f, true);
  }
  // Table-side flip (DOM walk for currently-rendered rows)
  for (const tr of document.querySelectorAll('#results tbody tr')) {
    const rowKey = tr.dataset.rowKey;
    const row = rowFeatureMap.get(rowKey);
    const k = row ? parcelLegalKey(row.properties || {}) : null;
    if (k && favoriteKeys.has(k)) tr.classList.add('starred');
  }
}

/**
 * Compute mean ± 2σ thresholds for $/Acre across the rendered rows.
 * Returns `{lo, hi, mean}` (numbers) when ≥3 rows have a finite
 * positive $/Acre value, else null (too few samples to flag).
 *
 * 2σ is the convention for "statistical outlier" — captures ~5% of
 * a normal distribution. For an appraisal comp set that's the right
 * granularity: the typical "this is suspiciously high / low" sale
 * lands well outside 2σ, while typical market variance stays inside.
 */
function computePpaOutlierThresholds(rows) {
  const vals = [];
  for (const r of rows) {
    const v = Number(r?.parcel?.properties?._saleGroupPpa);
    if (Number.isFinite(v) && v > 0) vals.push(v);
  }
  if (vals.length < 3) return null;
  let sum = 0;
  for (const v of vals) sum += v;
  const mean = sum / vals.length;
  let sumSq = 0;
  for (const v of vals) sumSq += (v - mean) * (v - mean);
  const variance = sumSq / vals.length;
  const sigma = Math.sqrt(variance);
  return { mean, lo: mean - 2 * sigma, hi: mean + 2 * sigma };
}

/** Currency value cell — accepts a raw number, returns "$1,234,500"
 *  or null. Used for the per-parcel Land $ / Bldg $ assessment
 *  columns (not the sale-price ones, which already accept strings). */
function formatCurrencyNumber(v) {
  return fmtCurrency(v);
}

/** Building % cell — 0.0853 -> "8.5%". One decimal is enough at
 *  the appraisal granularity the appraiser actually reads here. */
function formatBuildingPct(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return fmtPercent(n, { fraction: true, decimals: 1 });
}

/** Assessment year cell — just the year as a string, or null. */
function formatAsmtYear(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return String(Math.trunc(n));
}

/** Distance-to-subject table cell. Renders as km with one decimal
 *  for in-town distances (< 10 km), no decimals for further afield.
 *  Returns null when no subject is set or the distance isn't
 *  computable. */
function formatDistanceKm(p) {
  const d = Number(p?._distanceKm);
  if (!Number.isFinite(d) || d < 0) return null;
  return d < 10 ? d.toFixed(1) : Math.round(d).toLocaleString('en-CA');
}

/** Sale/Assessed ratio table cell. Shows '—' when the group's
 *  assessed total is incomplete (one or more parcels missing
 *  assessment data); null (= empty cell) when the parcel isn't
 *  part of a sale group. Formatted to two decimals — appraisers
 *  read ratios at that precision. */
function formatSaleToAsmt(p) {
  if (!p?._saleGroupSize) return null;
  if (p._saleGroupAsmtIncomplete) return '—';
  const r = Number(p._saleGroupSaleToAsmt);
  if (!Number.isFinite(r) || r <= 0) return null;
  return r.toFixed(2);
}

// Dwelling units — show 0 explicitly (it's a meaningful "vacant" signal,
// not "unknown"). Null/undefined renders as the dash.
function formatDu(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return String(Math.round(n));
}

// Square feet from acres. Always integer with thousands separators.
/**
 * Side lengths of the row's parcel polygon (lib/parcelDimensions.js), with
 * the roll frontage applied where a side agrees with it, or null.
 * Null on a sales row whose boundary changed after the sale: today's polygon
 * is a different piece of land, the map draws it as a pin, and its sides
 * would describe land the sale did not buy.
 */
function rowDimensions(row) {
  const parcel = row?.parcel;
  if (!parcel || parcel.properties?._geomTrust === 'withheld') return null;
  return featureDimensions(parcel);
}

const DIMS_EMPTY_HINT = 'No polygon to measure — the parcel is not mapped, or its boundary changed after the sale.';

/** Perimeter for the CSV: a bare rounded number a spreadsheet can sort. */
function csvPerimeter(dims) {
  return dims ? Math.round(dims.perimeterFt * 10) / 10 : '';
}

function formatSf(acres) {
  return formatSqFtFromAcres(acres);
}

// ---------- Subject parcel comparison ----------

/**
 * Read the subject roll # input, derive the muni from the dropdown,
 * fetch the parcel via ROLL_ENTRY, highlight it on the map, and
 * re-stamp distances onto the current CSV row set. Surfaces failures
 * via setCount() so the user sees what went wrong (bad roll, wrong
 * muni, etc.) without opening the console.
 */
async function applySubjectFromInput() {
  const raw = $subjectRoll?.value?.trim();
  // Pick the muni for the subject in priority order:
  //   1. The inline subject-muni dropdown when visible (multi-muni
  //      uploads — user explicitly picks which matched muni)
  //   2. The single matched muni when csvMatchedMunis has just one
  //      entry (unambiguous, so we skip showing the picker)
  //   3. The main muni dropdown's value (regular-search path, no CSV
  //      uploaded yet)
  let muni = '';
  if ($subjectMuniRow && !$subjectMuniRow.hidden && $subjectMuni?.value) {
    muni = $subjectMuni.value;
  } else if (csvMatchedMunis && csvMatchedMunis.length === 1) {
    muni = csvMatchedMunis[0];
  } else {
    muni = $municipality?.value || '';
  }
  if (!raw) {
    setCount('Subject: enter a roll number first.');
    return;
  }
  if (!muni) {
    setCount('Subject: pick a municipality before setting a subject roll.');
    return;
  }
  $subjectApply.disabled = true;
  const prevLabel = $subjectApply.textContent;
  $subjectApply.textContent = '…';
  try {
    const fc = await searchParcels({ municipality: muni, roll: raw });
    const feat = fc?.features?.[0];
    if (!feat) {
      setCount(`Subject: roll ${raw} not found in ${muni}.`);
      return;
    }
    // Stamp _isSubject so the shared popup builder can flag the row
    // with the "Subject parcel" header instead of a sales-style line.
    if (feat.properties) feat.properties._isSubject = true;
    // Try to pull the subject's own assessment record so the popup's
    // Land/Bldg/Year block surfaces for it the same way as a comp.
    // Non-fatal — popup gracefully drops the block if the lookup
    // fails or the parcel isn't in the shard.
    try {
      const key = parcelLegalKey(feat.properties || {});
      if (key) {
        const [muniStr, rollStr] = key.split('|');
        const rec = await lookupAssessment({
          muni_no: Number(muniStr),
          roll_no_txt: rollStr,
        });
        if (rec) {
          stampAssessmentProps(feat.properties, rec);
        }
      }
    } catch (e) { /* non-fatal */ }
    subjectFeature = feat;
    subjectCentroid = computeCentroid(feat);
    setSubjectData(map, { type: 'FeatureCollection', features: [feat] });
    renderSalesCategoryLegend();
    updateSubjectRadiusRing();
    document.querySelector('.subject-row')?.classList.add('has-subject');
    // A Max km typed earlier just became a live radius; say so in the
    // Additional-filters badge even outside CSV mode.
    renderSalesFiltersBadge();
    // If we have CSV rows already, restamp distances and re-render
    // so the new column shows up immediately. Outside CSV mode the
    // column isn't visible anyway, so no-op.
    let refiltered = false;
    if (csvFullRows && csvFullRows.length > 0) {
      stampDistancesFromSubject(csvFullRows);
      refilterCsvIfActive();
      refiltered = true;
    }
    // Only claim the status line when the refilter did not. Setting a subject
    // with a Max km already typed ARMS the distance filter — that pass writes
    // "N of M sales shown (filtered)", and overwriting it here erased the one
    // signal that the radius had done anything, which read as the radius not
    // working at all (Jason, 2026-08-19).
    if (!refiltered) setCount(`Subject set to ${raw} (${muni}). Distance column populated.`);
    // NO camera move. This used to flyToFeature(map, feat), whose comment
    // claimed it kept "zoom modest so the surrounding sales stay on-screen" —
    // but flyToFeature fits to the single feature's bbox at maxZoom 18, so
    // setting a subject slammed the view onto one parcel and threw away the
    // extent of the comps the user was reading (Jason, 2026-08-21).
    //
    // Doing nothing is also what makes the radius work visibly: setting a
    // subject with a Max km typed ARMS the distance filter, and that pass
    // refits to the surviving sales on its own. The fly-to was racing it and
    // winning. With no Max km there is nothing to refit, and leaving the
    // camera alone is exactly what was asked for — the subject is drawn on
    // the map either way, so nothing is hidden by not chasing it.
  } catch (err) {
    console.warn('Subject fetch failed', err);
    setCount(`Subject: failed to load (${err.message}).`);
  } finally {
    $subjectApply.disabled = false;
    $subjectApply.textContent = prevLabel || 'Set';
  }
}

/**
 * Wipe the subject highlight + distance column. Called by the Clear
 * button and indirectly by runSearch / clearAll. Safe to call when
 * no subject is set — just no-ops everything.
 */
function clearSubjectParcel() {
  subjectFeature = null;
  subjectCentroid = null;
  if ($subjectRoll) $subjectRoll.value = '';
  document.querySelector('.subject-row')?.classList.remove('has-subject');
  renderSalesFiltersBadge();
  renderSalesCategoryLegend();
  mapReady.then(() => {
    setSubjectData(map, { type: 'FeatureCollection', features: [] });
    setSubjectRadius(map, null, 0);
  });
  if (csvFullRows && csvFullRows.length > 0) {
    for (const r of csvFullRows) {
      if (r?.parcel?.properties) delete r.parcel.properties._distanceKm;
    }
    refilterCsvIfActive();
  }
}

/**
 * Push the current subject + Max-Distance value to the subject-radius
 * map layer. No-ops cleanly when either is absent (so the ring just
 * disappears when the user clears the subject or empties the input).
 * Called whenever the subject or the distance input changes.
 */
function updateSubjectRadiusRing() {
  const km = parseFloat($distanceMax?.value);
  if (!subjectCentroid || !Number.isFinite(km) || km <= 0) {
    mapReady.then(() => setSubjectRadius(map, null, 0));
    return;
  }
  mapReady.then(() => setSubjectRadius(map, subjectCentroid, km));
}

/**
 * Centroid of a parcel polygon — bbox midpoint approximation. We're
 * computing km-scale distances between rural parcels and a subject;
 * the difference between a true centroid-of-mass and the bbox center
 * is below the noise floor at that scale. Avoids pulling in
 * `@turf/center` for one math op.
 */
function computeCentroid(feature) {
  try {
    const [minLon, minLat, maxLon, maxLat] = bboxOfFeature(feature);
    return { lng: (minLon + maxLon) / 2, lat: (minLat + maxLat) / 2 };
  } catch {
    return null;
  }
}

/**
 * Haversine distance between two lng/lat points, in kilometres. Plenty
 * of precision for the parcel-to-parcel use case (the spheroidal
 * inaccuracy is < 0.5% at this latitude).
 */
function haversineKm(a, b) {
  if (!a || !b) return NaN;
  const R = 6371; // mean Earth radius, km
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lng - a.lng) * rad;
  const sa = Math.sin(dLat / 2);
  const sb = Math.sin(dLon / 2);
  const c = sa * sa + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * sb * sb;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(c)));
}

/**
 * Stamp `_distanceKm` onto every parcel in the CSV row set, measured
 * from the current subject's centroid. Falls back to clearing the
 * stamp when no subject is set. Sort + filter pick up the change
 * automatically since they read off `_distanceKm`.
 */
function stampDistancesFromSubject(rows) {
  if (!Array.isArray(rows)) return;
  if (!subjectCentroid) {
    for (const r of rows) if (r?.parcel?.properties) delete r.parcel.properties._distanceKm;
    return;
  }
  for (const r of rows) {
    const f = r?.parcel;
    if (!f) continue;
    const c = computeCentroid(f);
    if (!c) continue;
    f.properties._distanceKm = haversineKm(subjectCentroid, c);
  }
}

/**
 * Render the "Data refreshed:" footer with each shard's
 * `generated_at` timestamp. Lazy on purpose — both helpers
 * await the relevant shard's load before returning a metadata
 * block, so this kicks off the assessment-index fetch (~3.5 MiB
 * gzipped) in the background. Once both promises settle, the
 * footer surfaces whichever sources came back successfully.
 *
 * Format: `Legal: 2026-05-06 · Assessment: 2026-05-10`.
 * Source rows that failed to fetch are silently skipped — the
 * footer is informational, not load-bearing.
 */
async function populateDataRefreshFooter() {
  const $footer = document.getElementById('data-refresh-footer');
  const $list   = document.getElementById('data-refresh-list');
  if (!$footer || !$list) return;
  // Prefer the manifest (a ~2 KB file with every dataset's
  // generated_at). Falls back to the legacy "load the full index
  // and read its metadata" path when the manifest is missing — keeps
  // the footer working in environments where build-manifest.js hasn't
  // run yet (e.g. fresh dev clones before `npm run manifest`).
  const manifest = await getManifest();
  let legalMetaValue = manifest?.datasets?.legal_index || null;
  let asmtMetaValue  = manifest?.datasets?.assessment_index || null;
  if (!legalMetaValue || !asmtMetaValue) {
    const [legalMeta, asmtMeta] = await Promise.allSettled([
      legalMetaValue ? Promise.resolve(legalMetaValue) : getLegalIndexMetadata(),
      asmtMetaValue  ? Promise.resolve(asmtMetaValue)  : getAssessmentIndexMetadata(),
    ]);
    legalMetaValue = legalMetaValue || (legalMeta.status === 'fulfilled' ? legalMeta.value : null);
    asmtMetaValue  = asmtMetaValue  || (asmtMeta.status  === 'fulfilled' ? asmtMeta.value  : null);
  }
  const parts = [];
  const fmt = (raw) => {
    // generated_at comes from R as ISO Zulu (YYYY-MM-DDTHH:MM:SSZ).
    // Show just the date portion — the time is rarely interesting
    // and a UTC timestamp formatted naively confuses the user.
    if (!raw) return '';
    const d = new Date(raw);
    if (!Number.isFinite(d.valueOf())) return '';
    return d.toISOString().slice(0, 10);
  };
  const legalDate = fmt(legalMetaValue?.generated_at);
  const asmtDate  = fmt(asmtMetaValue?.generated_at);
  if (legalDate) parts.push(`<strong>Legal:</strong> ${legalDate}`);
  if (asmtDate)  parts.push(`<strong>Assessment:</strong> ${asmtDate}`);
  // The province's own publish date for the live parcel layer. Deliberately
  // carries its caveat in the tooltip rather than standing as a bare date:
  // the extract trails Manitoba Assessment Online, so a recent publish date
  // does NOT mean an individual roll is current (see
  // fetchRollLayerPublishedDate in arcgis.js for the worked example).
  const rollPublished = await fetchRollLayerPublishedDate();
  if (rollPublished) {
    parts.push(
      `<strong>Provincial roll:</strong> <span class="roll-published" title="`
      + `The province last re-published the parcel layer on ${rollPublished}. `
      + `That is when the extract was posted, not proof that any one roll is current — `
      + `the extract trails Manitoba Assessment Online, so a recent subdivision or `
      + `consolidation can still show its old area and old boundary here. `
      + `Confirm recently-changed parcels on MAO.">${rollPublished}</span>`,
    );
  }
  if (parts.length === 0) return;
  $list.innerHTML = parts.join('<span class="data-refresh-list-sep">·</span>');
  $footer.hidden = false;

  // Staleness banner. Use source_modified (the underlying MAO
  // scrape file's mtime) rather than generated_at (when the R
  // script ran) — the user cares about how old the actual MAO
  // data is, not when we re-built the shard from it. Falls back
  // to generated_at when source_modified isn't present.
  updateStalenessBanner(legalMetaValue, asmtMetaValue);
}

/**
 * Decide whether to show the MAO staleness banner and which tone.
 * Reads the manifest entries for legal_index + assessment_index,
 * picks the oldest source_modified, and delegates the threshold
 * decision to lib/staleness.js (semiannual cadence — see there for
 * why a 1-2 month old scrape is fresh, not a slip).
 */
function updateStalenessBanner(legalMeta, asmtMeta) {
  const banner = document.getElementById('data-staleness-banner');
  if (!banner) return;
  const pickAge = (m) => {
    const raw = m?.source_modified || m?.generated_at;
    if (!raw) return null;
    const d = new Date(raw);
    if (!Number.isFinite(d.valueOf())) return null;
    const ms = Date.now() - d.valueOf();
    return Math.max(0, Math.floor(ms / 86400000));
  };
  const ages = [pickAge(legalMeta), pickAge(asmtMeta)].filter((n) => n != null);
  banner.classList.remove('data-staleness-amber', 'data-staleness-red');
  const state = stalenessBannerState(ages.length ? Math.max(...ages) : null);
  if (!state.show) {
    banner.hidden = true;
    banner.textContent = '';
    return;
  }
  banner.classList.add(state.tone);
  banner.innerHTML = `<strong>${state.lead}</strong>${state.tail}`;
  banner.hidden = false;
}

function parseTotalValue(s) {
  if (s == null || s === '') return null;
  // Roll_Entry stores Total_Value as a string ("$1,234,500" or "1234500"
  // depending on the muni). Strip everything but digits and dot before
  // parsing so both forms work.
  const cleaned = String(s).replace(/[^0-9.]/g, '');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function formatCurrency(s) {
  return fmtCurrency(parseTotalValue(s));
}

// ---------- Sales Charts tab ----------

/*
 * charts.html plots whatever the Sales Analysis grid is currently
 * showing. Rather than handing it a URL payload or a localStorage blob
 * (either would freeze at open time), the grid pushes its filtered set
 * over a BroadcastChannel on every render — so the tab re-plots as the
 * filters move.
 *
 * What crosses the channel is one record PER SALE, not per parcel: the
 * projection collapses multi-parcel groups so an assembly counts once
 * in every trendline. That also keeps the message small — the grid rows
 * carry full parcel geometry, which has no business being cloned into
 * another tab several times a second.
 */
const CHARTS_CHANNEL_NAME = 'mbps-sales-charts';
let chartsChannel;          // undefined = not yet tried, null = unavailable

function getChartsChannel() {
  if (chartsChannel !== undefined) return chartsChannel;
  try {
    chartsChannel = new BroadcastChannel(CHARTS_CHANNEL_NAME);
    // The tab may open long after the last render, so it asks rather
    // than waiting for the next filter change.
    chartsChannel.addEventListener('message', (e) => {
      if (e.data?.type === 'request') publishSalesCharts();
      else if (e.data?.type === 'set-excluded') applyChartsExclusion(e.data);
    });
  } catch {
    chartsChannel = null; // no BroadcastChannel — the button just won't feed
  }
  return chartsChannel;
}

/**
 * The subject's cultivated share, distance to water and total assessment,
 * for its reference lines on the charts page. The subject feature may be a
 * bare lookup without the enrichment stamps, so a grid row for the same
 * roll is read too when there is one. Each is null when unknown.
 */
function subjectChartFacts() {
  const own = subjectFeature?.properties || {};
  const roll = own.Roll_No_Txt;
  const row = roll ? currentRows.find((r) => r?.parcel?.properties?.Roll_No_Txt === roll) : null;
  const p = { ...(row?.parcel?.properties || {}), ...own };
  const pick = (k) => (own[k] != null ? own[k] : row?.parcel?.properties?.[k]);
  const hc = headlineCover(pick('_landfacts'), pick('_landCover'), p._acres);
  const asmt = Number(pick('_asmtTotal'));
  return {
    cultPct: hc?.lc && Number.isFinite(Number(hc.lc.cult)) ? Number(hc.lc.cult) * 100 : null,
    waterFt: pick('_water') ? waterDistance(pick('_water')) : null,
    asmtTotal: Number.isFinite(asmt) && asmt > 0 ? asmt : null,
  };
}

function chartAgOf(row) {
  const p = row?.parcel?.properties || {};
  const hc = headlineCover(p._landfacts, p._landCover, p._acres);
  return {
    masc: p._soilRating || null,
    cli: dominantCliLabel(p),
    soil: dominantSoilTypeLabel(p),
    soilLoaded: Array.isArray(p._soilComposition),
    cover: hc?.lc || null,
    coverLabel: dominantBucket(hc?.lc)?.label || null,
    acres: Number(p._acres),
  };
}

function publishSalesCharts() {
  const channel = getChartsChannel();
  if (!channel) return;
  // Only sales mode has dates and prices to plot. Publishing an empty
  // set on a plain Property Search is deliberate: it clears the tab
  // instead of leaving stale sales on screen next to unrelated results.
  const inSalesMode = $resultsTable?.classList.contains('sales-mode');
  // Every row goes over, culled ones included: the charts tab draws an
  // unticked sale as a greyed-out dot, left out of every fit and median, so
  // it can be clicked back in (Jason, 2026-09-22 — the land template's
  // click-to-exclude). Which sales are IN still comes from the grid's ticks
  // alone, so the charts, the map and the CSV export agree about it.
  const rows = inSalesMode ? currentRows : [];
  const selectedRows = inSalesMode ? currentRows.filter(rowIsSelected).length : 0;
  let records = [];
  try {
    records = saleRecordsFromRows(rows, {
      parseDate: parseSaleDate,
      centroid: parcelCentrePoint,
      rowKey: (row) => saleRowKey(row?.parcel?.properties),
      isSelected: rowIsSelected,
      // The Agricultural tab's per-parcel facts, through the same helpers
      // the grid cells and CSV columns use, so the charts cannot disagree
      // with the table beside them.
      agOf: chartAgOf,
    });
  } catch (err) {
    console.warn('Sales charts projection failed', err);
    return;
  }
  // The ADF Overview page's near market (see lastAdfRows): the same
  // projection, every sale counted in (the grid's ticks are the CMS's, not
  // the near market's).
  let adfRecords = [];
  if (inSalesMode && lastAdfRows?.length) {
    try {
      adfRecords = saleRecordsFromRows(lastAdfRows, {
        parseDate: parseSaleDate,
        centroid: parcelCentrePoint,
        rowKey: (row) => saleRowKey(row?.parcel?.properties),
        isSelected: () => true,
        agOf: chartAgOf,
      });
    } catch (err) {
      console.warn('Sales charts ADF projection failed', err);
      adfRecords = [];
    }
  }
  const subjectAcres = subjectFeature ? parcelAcres(subjectFeature) : null;
  try {
    channel.postMessage({
      type: 'sales',
      records,
      adfRecords,
      meta: {
        parcelCount: selectedRows,
        // How the loaded sales were narrowed to the ones on screen. Only
        // meaningful in sales mode, where csvFullRows is what was filtered.
        waterfall: inSalesMode ? lastSalesWaterfall : null,
        // The filter SETTINGS the chart subtitles state, as the land
        // template's criteria line does ("CMS; 0-35 km from subject; 1-10
        // acres; Jan-2021 to Sep-2026"). Raw input values; the charts page
        // falls back to the span of the charted sales for any left open.
        criteria: inSalesMode ? {
          dateFrom: $saleDateFrom?.value || '',
          dateTo: $saleDateTo?.value || '',
          sizeUom: getSizeUom(),
          sizeLow: $sizeLow?.value || '',
          sizeHigh: $sizeHigh?.value || '',
          distanceMax: subjectCentroid ? ($distanceMax?.value || '') : '',
        } : null,
        subject: subjectCentroid
          ? {
              lat: subjectCentroid.lat,
              lng: subjectCentroid.lng,
              roll: displayRoll(subjectFeature?.properties?.Roll_No_Txt) || '',
              // Named in the work file's summary page (charts Phase 1).
              address: subjectFeature?.properties?.Property_Address || '',
              muni: subjectFeature?.properties?.Muni_Name_With_Typ || subjectFeature?.properties?.Municipality || '',
              acres: Number.isFinite(subjectAcres) && subjectAcres > 0 ? subjectAcres : null,
              // The roll's own frontage, for the $/front-foot charts' subject
              // line; null when the roll states an area instead.
              frontFt: parseRollFrontageFeet(subjectFeature?.properties?.Frontage_or_Area) ?? null,
              // The subject's x on the other scatters (Jason, 2026-09-23: a
              // subject line on every chart where it has a value).
              ...subjectChartFacts(),
            }
          : null,
        ts: Date.now(),
      },
    });
  } catch (err) {
    // A record that won't structured-clone would otherwise throw on
    // every render and take the grid down with it.
    console.warn('Sales charts publish failed', err);
  }
}

document.getElementById('charts-open')?.addEventListener('click', (e) => {
  // Same warning as the CSV export, for the same reason: the charts read the
  // ticked rows only, so a cull moves the medians and the scatter without
  // saying so. Asked here rather than on every republish — publishSalesCharts
  // also runs on ordinary re-renders, and a confirm on those would be a
  // dialog every time the grid moved.
  const culled = deselectedCount(currentRows);
  if (culled > 0 && !confirmCulledExport(culled, currentRows.length, 'chart')) {
    e.preventDefault();
    return;
  }
  // A named target so clicking twice focuses the existing tab instead of
  // piling up windows that all listen on the same channel.
  let tab = null;
  try { tab = window.open('charts.html', 'mbps-sales-charts'); } catch { tab = null; }
  if (tab) { tab.focus?.(); return; }

  // A null return does NOT reliably mean "popup blocked": some embedded
  // browsers honour the navigation and still hand back null, and there
  // is no way to tell the two apart from here. So rather than guess —
  // and rather than show a "popup blocked" message to someone whose tab
  // just opened fine — synthesize a link click, which is honoured in
  // both cases and is never subject to the popup blocker.
  const link = document.createElement('a');
  link.href = 'charts.html';
  link.target = '_blank';
  // The charts tab talks over a BroadcastChannel, not window.opener, so
  // severing the opener reference costs nothing.
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
});

// ---------- CSV export ----------

function setExportEnabled(enabled) { $export.disabled = !enabled; }

// One warning per session is enough to surface a header/row drift in
// exportCsv without spamming the console once per exported parcel.
let exportColumnMismatchWarned = false;

// Key fields / Full details choice beside Export CSV, shown in sales mode
// only. Remembered per browser; storage can throw (private mode), in which
// case the select simply starts at its HTML default each visit.
const EXPORT_SCOPE_KEY = 'mb-export-scope';
const $exportScope = document.getElementById('export-scope');
function exportScope() { return $exportScope?.value === 'key' ? 'key' : 'full'; }
if ($exportScope) {
  try {
    const saved = localStorage.getItem(EXPORT_SCOPE_KEY);
    if (saved === 'key' || saved === 'full') $exportScope.value = saved;
  } catch { /* storage unavailable */ }
  $exportScope.addEventListener('change', () => {
    try { localStorage.setItem(EXPORT_SCOPE_KEY, exportScope()); } catch { /* storage unavailable */ }
  });
}

function exportCsv(explicitRows) {
  // Phase 5: callers can pass an explicit subset (the parcel-summary
  // card's "Export selected" button does this with a one-element
  // array). Falls back to currentRows when nothing is passed.
  const sourceRows = Array.isArray(explicitRows) ? explicitRows : currentRows;
  if (!sourceRows.length) return;
  // Append the sales-CSV-specific columns only when the table is
  // currently in sales-mode — otherwise they'd just be empty trailing
  // cells on every row of a regular search export.
  const inSalesMode = $resultsTable?.classList.contains('sales-mode');
  if (inSalesMode && !salesExportEnrichmentComplete) {
    setCount('Export blocked: soil enrichment did not complete. Retry the sales import.');
    return;
  }
  // Unticked rows leave the spreadsheet. Say so BEFORE writing the file —
  // an export that silently holds fewer sales than the grid shows is the
  // failure shape this whole feature could otherwise introduce, and the
  // recipient of the CSV has no way to notice. The confirm is deliberately
  // on the user-initiated export only; the parcel-summary card's one-row
  // "Export selected" passes explicitRows and is never culled or warned.
  if (!Array.isArray(explicitRows)) {
    const culled = deselectedCount(sourceRows);
    if (culled > 0 && !confirmCulledExport(culled, sourceRows.length, 'CSV export')) return;
  }
  // Starred-only mode — if any row's parcel is in the favourites
  // set, export only those rows AND every sibling parcel in the
  // same sale group. Starring one half of a 2-parcel sale should
  // pull the other half into the export too, since the appraiser
  // is interested in the WHOLE deal, not just one parcel of it.
  // No starred rows -> fall through to the original full-export.
  // Explicit subsets (Phase 5 Export selected) skip the starred-only
  // expansion — the caller has already chosen the exact set.
  let exportRows = Array.isArray(explicitRows)
    ? sourceRows
    : sourceRows.filter(rowIsSelected);
  let starredOnly = false;
  const allowStarredExpansion = !Array.isArray(explicitRows);
  if (allowStarredExpansion && inSalesMode && favoriteKeys.size > 0) {
    const starredKeys = new Set();
    const starredGroupIds = new Set();
    for (const r of currentRows) {
      const k = parcelLegalKey(r?.parcel?.properties || {});
      if (k && favoriteKeys.has(k)) {
        starredKeys.add(k);
        const gid = r.parcel?.properties?._saleGroupId;
        if (gid != null) starredGroupIds.add(gid);
      }
    }
    if (starredKeys.size > 0) {
      // Expand: any row whose sale group has at least one starred
      // member gets included. Falls back to the per-row key check
      // for rows that aren't part of a sale group (single-parcel
      // searches starred from a non-CSV path).
      // Still honours the checkboxes: starring pulls a sale group in, but an
      // explicitly unticked row stays out. Unticking is the more specific
      // instruction — the user looked at that row and said no.
      exportRows = currentRows.filter((r) => {
        if (!rowIsSelected(r)) return false;
        const k = parcelLegalKey(r?.parcel?.properties || {});
        if (k && starredKeys.has(k)) return true;
        const gid = r.parcel?.properties?._saleGroupId;
        if (gid != null && starredGroupIds.has(gid)) return true;
        return false;
      });
      starredOnly = true;
    }
  }
  // Map # is the leftmost column when numbering is on, so the exported
  // spreadsheet's numbers line up with the numbered map the user just
  // generated. Omitted entirely when numbering is off.
  const withSeq = numberingOn;
  const withAsOf = exportRows.some((r) => r.parcel?.properties?._asOfSnapshot);
  const header = [
    ...(withSeq ? ['Map #'] : []),
    'Roll #', 'Muni #', 'Municipality', 'Address',
    // Blank on a row that is today's record. A date means the row's address,
    // size, dwelling units, assessed value, outline (and zoning, when joined)
    // are that snapshot's; legal and title are always today's.
    ...(withAsOf ? ['Record As Of'] : []),
    'Legal Description', 'Legal Detail', 'Lot', 'Block', 'Plan',
    'Condo Plan', 'Condo Unit',
    'Certificates of Title', 'MAO Legal Source URL',
    // Sale columns sit straight after the identity/legal group (moved
    // 2026-11-18): they used to start near column 154, behind ~140 columns
    // of soil and environmental detail. Readers key on names, not position.
    ...(inSalesMode
      ? [
          'Sale Date', 'Sale Price', 'Primary Property', 'Sale Type Group', 'N1 ID',
          // Repeat sales: 'Sale # for Parcel' is 1-based, most recent
          // first, so a spreadsheet can filter to first sales only or
          // pair a parcel's transactions without regrouping by roll.
          'Sale # for Parcel', 'Sales for Parcel',
          'Sale Group ID', 'Parcels in Sale', 'Group Rolls',
          'Group Total Sale Price', 'Group Total Acres', 'Group Total SF', 'Group Acres Complete',
          'Group $/Lot', 'Group $/SF', 'Group $/Acre',
          'Group Total Frontage Ft', 'Group $/FF',
          'Group Assessment Total', 'Group Assessment Complete', 'Sale/Asmt',
          // Far-flung diagnostics: how spread out the sale's parcels
          // actually are, and how many munis they touch. Spread Complete
          // is No when a member had no usable geometry, meaning the km
          // figure understates the true spread.
          'Sale Spread (km)', 'Munis in Sale', 'Spread Complete',
          // What the shape-derived columns (Soil, CLI, Slope, Land Cover,
          // Cult %, MASC, Water) actually describe on this row. Blank when the
          // parcel is the one that sold; otherwise it names the parcel they
          // were sampled from, so a figure lifted into a report carries its
          // referent with it. See lib/saleSize.js shapeDerivedNote().
          'Shape-Derived Basis',
          // Outline at sale, from the parcel change history. The window is
          // two weekly-snapshot dates bracketing the change, NOT a change
          // date (the province publishes none); acres only when one earlier
          // outline is certainly the one that sold.
          'Outline at Sale', 'Outline Change Window (snapshot dates)', 'Outline Acres at Sale',
          'Dist (km)', 'Asmt Land', 'Asmt Buildings', 'Asmt Bldg %', 'Asmt Year', 'Asmt Class', 'Asmt Status',
        ]
      : []),
    'Zoning 1 Code', 'Zoning 1 Name', 'Zoning 1 Category', 'Zoning 1 %', 'Zoning 1 By-law',
    'Zoning 2 Code', 'Zoning 2 Name', 'Zoning 2 Category', 'Zoning 2 %', 'Zoning 2 By-law',
    'Dev-Plan Designation', 'Dev-Plan Category', 'Dev-Plan %', 'DP By-law', 'Planning District',
    'MASC Rating', 'MASC Source', 'Risk Area',
    // Dominant-soil pair, mirroring the grid columns.
    'CLI', 'Soil Type',
    // Slope, split so one export serves both jobs: Min/Max are bare
    // numbers to filter and pivot on, Range matches the grid cell, and
    // Summary is the paste-into-the-report sentence. The per-soil
    // backing detail (Soil 1/2/3 Slope + % of Parcel) follows in
    // soilCsvHeaders.
    'Slope Range', 'Slope Min %', 'Slope Max %', 'Slope Summary',
    ...soilCsvHeaders(),
    'Land Cover', 'Cult %', 'Pasture %', 'Bush %', 'Wetland %', 'Other %',
    // Which source the five shares came from (crop inventory 2021-25 per
    // pixel, or the 2020 register), the register's cultivated share as the
    // standing cross-check, and the largest bucket gap between them.
    'Land Cover Source', 'LCR 2020 Cult %', 'Cover Disagreement pp',
    // Water sits between Land Cover and Tiled, matching the grid's column
    // order. 'Water' is the frontage verdict so a spreadsheet can filter
    // comps on it directly; distance is a bare number for sorting.
    'Water', 'Water Class', 'Water Body', 'Water Type', 'Water Distance (ft)',
    // Flood sits beside Water because they are read together — a riverfront
    // lot's frontage and its DFA status are one question in practice. Four
    // bare columns rather than the grid's composite: a spreadsheet filters
    // on "Statutory", not on "RRV DFA 62% +1".
    'Flood Zone', 'Flood Zone Type', 'Flood Zone Coverage (%)', 'Flood Zones (all)',
    ...landfactsCsvHeaders(),
    ...mfnbCsvHeaders(),
    ...condoCsvHeaders(),
    // Tiled / Irrigated lead their groups so a sales spreadsheet can
    // filter or pivot on one column instead of testing whether a licence
    // string is blank.
    'Tiled', 'Tile Licence', 'Tile %', 'Tile Status', 'Tile Applied',
    // No "Irrigation Type" column: only points of use are reported, so
    // it would be the constant "Use" on every populated row.
    'Irrigated', 'Irrigation Licence', 'Irrigation Location', 'Irrigation Supply', 'Irrigation Source',
    'Changes',
    // "Roll Frontage/Area" is the assessor's figure verbatim and leads the
    // size group because it is the primary source — including for the ~37% of
    // parcels stating a frontage in feet, where Acres is only a polygon
    // estimate. "Area Check" carries the roll-vs-shape cross-check: blank when
    // the two agree, otherwise the shape's own measurement and how far apart
    // they are. Both travel beside Acres so a reviewer sees the provenance and
    // the caveat on the same row as the figure.
    'DU', 'Roll Frontage/Area', 'Acres', 'SF', 'Acres Src', 'Area Check',
    // Approximate side lengths and perimeter from the polygon, beside the
    // other size figures (lib/parcelDimensions.js).
    'Sides (ft)', 'Perimeter (ft)',
    csvAssessHeader(currentRows), 'Asmt $/DU', 'Asmt Report URL',
    'Walkscore URL', 'Flood-Map URL', 'Street View URL',
    // Geometry, last in every mode and export-only — there are no
    // matching grid columns. Lat/Lon are the parcel's bounding-box
    // midpoint, the same point the popup's GPS Coordinates link copies
    // and the subject-distance is measured from. WKT is the full
    // polygon, which QGIS/ArcGIS load directly as a geometry field.
    'Lat', 'Lon', 'Geometry (WKT)',
  ];
  // Provenance preamble — a `#`-prefixed comment block at the top of the file
  // so the export can stand on its own as appraisal evidence (when/which
  // build/what sources/caveats). Single-column rows, blank-row separated from
  // the table, trivial to delete in a spreadsheet. Best-effort: reads the
  // already-warmed manifest synchronously, omits the freshness line if absent.
  const prov = buildProvenance({
    rowCount: exportRows.length,
    kind: 'csv',
    salesMode: inSalesMode,
    starredOnly,
    manifest: getManifestSync(),
    historical: historicalActive
      ? {
        active: true, snap: $historicalYear?.value, layerDates: historicalLayerDates($historicalYear?.value),
        asOfRows: exportRows.filter((r) => r.parcel?.properties?._asOfSnapshot).length,
      }
      : null,
    // Cite WALLAS only when a row was actually checked against it — both
    // stamps stay undefined until their enrichment runs, so this is false
    // on an export that never touched water rights.
    waterRights: exportRows.some((r) => {
      const q = r.parcel?.properties;
      return q?._tileDrainage !== undefined || q?._irrigation !== undefined;
    }),
  });
  // Key-fields export (sales mode only): the same rows, a named subset of
  // the full header. The one-row "Export selected" path always writes the
  // full set — it is a detail view of one parcel, not a comp list.
  const keyOnly = inSalesMode && !Array.isArray(explicitRows) && exportScope() === 'key';
  let keyIdx = null;
  if (keyOnly) {
    const { idx, missing } = keyColumnIndexes(header);
    if (missing.length) console.warn(`Key-fields export: no full-export column named ${missing.join(', ')}`);
    keyIdx = idx;
  }
  const lines = provenanceCsvLines(prov).map(csvCell);
  lines.push((keyIdx ? pickColumns(header, keyIdx) : header).map(csvCell).join(','));
  for (const row of exportRows) {
    const p = row.parcel.properties || {};
    const z1 = row.zoning[0]?.feature.properties || {};
    const z2 = row.zoning[1]?.feature.properties || {};
    const d1 = row.devPlan[0]?.feature.properties || {};
    const ac = parcelAcres(row.parcel);
    // Same split as the grid: acSize follows the sale, ac stays today's
    // figure for the polygon-sampled columns (land cover, soil).
    const acSize = rowSizeAcres(p, ac);
    const cells = [
      ...(withSeq ? [p._seq ?? ''] : []),
      p.Roll_No_Txt, muniNoFromProps(p) ?? '', muniNameFromProps(p) ?? '', p.Property_Address,
      ...(withAsOf ? [p._asOfSnapshot ?? ''] : []),
      p._legalDescription ?? '',
      p._legalDetail ?? '',
      p._lot ?? '',
      p._block ?? '',
      p._plan ?? '',
      p._condoPlan ?? '',
      p._condoUnits ?? '',
      p._certificatesOfTitle ?? '',
      p._legalSourceUrl ?? '',
      ...(inSalesMode
        ? [
            p._saleDate ?? '',
            p._salePrice ?? '',
            p._primaryProperty ?? '',
            p._saleTypeGroup ?? '',
            p._n1Id ?? '',
            p._saleSeq != null ? Number(p._saleSeq) + 1 : '',
            p._saleCount ?? '',
            p._saleGroupId ?? '',
            p._saleGroupSize ?? '',
            Array.isArray(p._saleGroupRolls) ? p._saleGroupRolls.join(' | ') : '',
            Number.isFinite(p._saleGroupTotalPriceNum) ? Math.round(p._saleGroupTotalPriceNum) : '',
            Number.isFinite(p._saleGroupTotalAcres) ? p._saleGroupTotalAcres.toFixed(3) : '',
            // Rounded to whole feet: the acreage it converts from is only
            // three decimals, so decimals here would be false precision.
            Number.isFinite(p._saleGroupTotalAcres) ? Math.round(p._saleGroupTotalAcres * 43560) : '',
            p._saleGroupSize != null ? (p._saleGroupAcresIncomplete ? 'No' : 'Yes') : '',
            p._saleGroupPpl != null ? Math.round(p._saleGroupPpl) : '',
            p._saleGroupAcresIncomplete ? '' : (p._saleGroupPpsf != null ? p._saleGroupPpsf.toFixed(2) : ''),
            p._saleGroupAcresIncomplete ? '' : (p._saleGroupPpa  != null ? Math.round(p._saleGroupPpa)   : ''),
            // Frontage total is written whenever any member states one, so
            // a blank $/FF beside a non-blank total is legible as "mixed
            // sale, rate withheld" rather than as missing data.
            Number.isFinite(p._saleGroupTotalFrontageFt) && p._saleGroupTotalFrontageFt > 0
              ? p._saleGroupTotalFrontageFt.toFixed(2) : '',
            p._saleGroupPpff != null ? Math.round(p._saleGroupPpff) : '',
            Number.isFinite(p._saleGroupAsmtTotal) ? Math.round(p._saleGroupAsmtTotal) : '',
            p._saleGroupSize != null ? (p._saleGroupAsmtIncomplete ? 'No' : 'Yes') : '',
            p._saleGroupAsmtIncomplete ? '' : (Number.isFinite(p._saleGroupSaleToAsmt) ? p._saleGroupSaleToAsmt.toFixed(2) : ''),
            Number.isFinite(p._saleGroupSpanKm) ? p._saleGroupSpanKm.toFixed(1) : '',
            p._saleGroupMuniCount ?? '',
            p._saleGroupSpanKm == null ? '' : (p._saleGroupSpanIncomplete ? 'No' : 'Yes'),
            shapeDerivedNote(p),
            p._histCsv?.[0] ?? '',
            p._histCsv?.[1] ?? '',
            p._histCsv?.[2] ?? '',
            Number.isFinite(p._distanceKm) ? p._distanceKm.toFixed(2) : '',
            Number.isFinite(p._asmtLand) ? Math.round(p._asmtLand) : '',
            Number.isFinite(p._asmtBuildings) ? Math.round(p._asmtBuildings) : '',
            Number.isFinite(p._asmtPctBldg) ? (p._asmtPctBldg * 100).toFixed(2) : '',
            Number.isFinite(p._asmtYear) ? Math.trunc(p._asmtYear) : '',
            p._asmtClass ?? '',
            p._asmtStatus ?? '',
          ]
        : []),
      // Category exports NORMALIZED, matching the Zoning Type column and
      // the filter. A row the grid shows as "Residential" writing out as
      // "Resdential" would be a discrepancy between the screen and the
      // file, and the file is the one that ends up in a report.
      formatZoneCode(z1), z1.ZONE_NAME ?? '', normalizeZoneCategory(z1.ZONE_CATEGORY) ?? '', ratioPct(row.zoning[0]?.ratio), bylawCellText(z1, 'ZBL') ?? '',
      formatZoneCode(z2), z2.ZONE_NAME ?? '', normalizeZoneCategory(z2.ZONE_CATEGORY) ?? '', ratioPct(row.zoning[1]?.ratio), bylawCellText(z2, 'ZBL') ?? '',
      formatDes(d1), d1.DES_CATEGORY ?? '', ratioPct(row.devPlan[0]?.ratio), bylawCellText(d1, 'DP_BYLAW') ?? '', d1.PLANNINGDISTRICT ?? '',
      p._soilRating ?? '', p._soilQuarter ?? '', p._soilRiskArea ?? '',
      dominantCliLabel(p) ?? '', dominantSoilTypeLabel(p) ?? '',
      ...slopeCsvCells(p),
      ...soilCsvCells(p),
      ...landCoverCsvCells(p, ac),
      ...waterCsvCells(p._water, !!p._waterLoaded),
      ...floodCsvCells(p._flood, !!p._floodLoaded),
      ...landfactsCsvCells(p._landfacts, !!p._landfactsLoaded),
      ...mfnbCsvCells(p._mfnb, !!p._mfnbLoaded),
      ...condoCsvCells(p._condoDev, !!p._condoDevLoaded),
      ...tileDrainageCsvCells(p),
      ...irrigationCsvCells(p),
      formatChanges(row),
      p.Dwelling_Units ?? '',
      formatRollSize(p),
      formatAcresCsv(acSize),
      acSize != null && Number.isFinite(acSize) && acSize > 0 ? Math.round(acSize * 43560) : '',
      // Where the exported size came from. On a sales row the acreage is the
      // pipeline's, so naming the current record's source ('assessor' /
      // 'geometry') would misattribute it — sizeSourceLabel() reads the Size
      // Source column and distinguishes a property-sales-report figure from a
      // verified-unchanged current one, which is the difference an appraisal
      // has to be able to state.
      areaSourceLabel(p)
        || (p._acresRollNominal ? 'geometry (roll nominal)' : (p._acresSource ?? '')),
      areaCheckCsv(p),
      formatSides(rowDimensions(row)),
      csvPerimeter(rowDimensions(row)),
      parseTotalValue(p.Total_Value) ?? '',
      assessmentPerDu(parseTotalValue(p.Total_Value), p.Dwelling_Units) ?? '',
      p.Asmt_Rpt_Url ?? '',
      walkscoreUrl(p),
      floodMapUrl(row),
      streetViewUrl(row.parcel),
      // Geometry columns — must stay last, matching the header above.
      parcelLat(row.parcel),
      parcelLon(row.parcel),
      featureToWkt(row.parcel),
    ];
    // The header and the row are two hand-maintained lists that have to
    // stay in lockstep through several mode-conditional spreads. A drift
    // between them silently shifts every later column under the wrong
    // heading — which reads as plausible data, not as a bug. Warn once
    // rather than per row, and still emit the file: a shifted export the
    // user is told about beats no export at all.
    if (cells.length !== header.length && !exportColumnMismatchWarned) {
      exportColumnMismatchWarned = true;
      console.warn(
        `CSV export column mismatch: ${cells.length} cells vs ${header.length} headers. `
        + 'A column was added to one list and not the other — later columns are misaligned.',
      );
    }
    lines.push((keyIdx ? pickColumns(cells, keyIdx) : cells).map(csvCell).join(','));
  }
  const blob = new Blob(['﻿' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  // Filename advertises whether the export is starred-only so the
  // file's purpose reads at-a-glance in the user's downloads folder.
  a.download = csvExportFilename(
    [keyOnly ? 'key' : '', starredOnly ? `starred-${exportRows.length}` : ''].filter(Boolean).join('-'),
  );
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// CSV uses raw ratio (0-1, four decimals) — spreadsheets can format. The
// table version was rounded to whole percent for display.
function ratioPct(v) {
  if (v == null || !Number.isFinite(v)) return '';
  return v.toFixed(4);
}

function formatAcresCsv(v) {
  if (v == null || !Number.isFinite(v)) return '';
  return v.toFixed(3);
}

/**
 * Generic helper to point an overlay-grid button at an external URL.
 * When `url` is a real http(s) string, the button is enabled, its
 * label becomes the active label, and clicking opens the URL in a
 * new tab. When `url` is null, the button is disabled and labelled
 * with the inactive label (typically "N/A" suffixed).
 */
function setExternalLinkButton(btn, url, activeLabel, inactiveTitle) {
  if (!btn) return;
  // Drop any prior click handler so we don't stack listeners across
  // muni-change events.
  if (btn._extHandler) btn.removeEventListener('click', btn._extHandler);
  const safe = safeExternalUrl(url);
  if (safe) {
    btn.disabled = false;
    btn.textContent = activeLabel;
    btn.title = `Open ${safe} in a new tab`;
    btn.classList.add('active');
    btn._extHandler = () => window.open(safe, '_blank', 'noopener,noreferrer');
    btn.addEventListener('click', btn._extHandler);
  } else {
    btn.disabled = true;
    btn.textContent = `${activeLabel.split(' ')[0]} N/A`;
    btn.title = inactiveTitle;
    btn.classList.remove('active');
    btn._extHandler = null;
  }
}

/** Refresh the RM Website button against the current muni dropdown
 *  selection. Pulls from the static MUNI_WEBSITES mapping. */
function updateMuniWebsiteButton() {
  const muni = $municipality.value;
  if (!muni) {
    setExternalLinkButton($muniWebsiteBtn, null, 'Muni Website ↗', 'Select a municipality to enable');
    return;
  }
  const url = lookupMuniWebsite(muni);
  // The "add it to the table" half of this used to be in the tooltip, where
  // the reader is an appraiser who cannot act on it. It belongs to whoever
  // maintains the table, so it goes to the console; the tooltip says only
  // what the user needs to know, which is that there is nothing to open.
  if (!url) warnMissingWebsite('MUNI_WEBSITES', muni);
  setExternalLinkButton($muniWebsiteBtn, url, 'Muni Website ↗',
    `No website on file for ${muni}`);
}

/** One place to log a gap in either website table. Console, not UI: it is
 *  a note to the person maintaining main.js, not to the person appraising
 *  a property. */
function warnMissingWebsite(table, name) {
  console.warn(`[${table}] no entry for "${name}" — add one in main.js if a site exists`);
}

/** Muni → Planning District fallback map. Used when the dev-plan
 *  layer returns no features for a search (typical of cities, which
 *  often manage land-use under their own bylaws and don't appear in
 *  the provincial dev-plan polygon set) so the PD Website button
 *  still resolves to the right planning-district URL. Keys are the
 *  exact Muni_Name_With_Typ values from Roll_Entry; values are
 *  PD_WEBSITES keys. Add an entry whenever a real-world city or RM
 *  has no dev-plan coverage but a known PD URL. */
const MUNI_TO_PD = {
  'PORTAGE LA PRAIRIE (CITY)': 'PORTAGE LA PRAIRIE',
  'PORTAGE LA PRAIRIE (RM)':   'PORTAGE LA PRAIRIE',
};

/** After a search lands, infer the parcel set's Planning District from
 *  the dev-plan layer's PLANNINGDISTRICT field (most-frequent value
 *  wins) and look up its URL in PD_WEBSITES. When the dev-plan layer
 *  is empty for the search (common for cities), fall back to the
 *  selected muni's MUNI_TO_PD entry so the button still resolves. */
function updatePdWebsiteButton(devPlanFc) {
  const counts = new Map();
  for (const f of devPlanFc?.features || []) {
    const pd = f.properties?.PLANNINGDISTRICT;
    if (pd) counts.set(pd, (counts.get(pd) || 0) + 1);
  }
  let best = null, bestCount = 0;
  for (const [pd, c] of counts) if (c > bestCount) { best = pd; bestCount = c; }

  // Fallback: map the selected muni to a known PD when no dev-plan
  // features were returned. Lets cities like Portage la Prairie still
  // route to their planning-district URL.
  if (!best) {
    const muni = $municipality.value;
    if (muni && MUNI_TO_PD[muni]) {
      const url = lookupPdWebsite(MUNI_TO_PD[muni]);
      if (!url) warnMissingWebsite('PD_WEBSITES', MUNI_TO_PD[muni]);
      setExternalLinkButton($pdWebsiteBtn, url, 'PD Website ↗',
        `${MUNI_TO_PD[muni]} — no website on file`);
      return;
    }
    setExternalLinkButton($pdWebsiteBtn, null, 'PD Website ↗',
      'No planning district found in this search\'s dev-plan polygons');
    return;
  }
  const url = lookupPdWebsite(best);
  if (!url) warnMissingWebsite('PD_WEBSITES', best);
  // Names the district even when it can't be opened: knowing the parcels
  // sit in Agassiz PD is most of the answer, and it is the part the user
  // came for.
  setExternalLinkButton($pdWebsiteBtn, url, 'PD Website ↗',
    `${best} — no website on file`);
}

/** Parse the 4-digit year out of Roll_Entry's Asmt_Roll field. Values
 *  look like "2024 Final" / "2025 Preliminary" / "2024 Tax", with the
 *  first 4 digits being the assessment year. Returns null when the
 *  field is missing or malformed. */
function parseAssessmentYear(asmtRoll) {
  if (asmtRoll == null) return null;
  const m = String(asmtRoll).match(/(\d{4})/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/** Find the most-common assessment year across a result set. */
function dominantAssessmentYear(rows) {
  const counts = new Map();
  for (const row of rows || []) {
    const yr = parseAssessmentYear(row.parcel.properties?.Asmt_Roll);
    if (yr != null) counts.set(yr, (counts.get(yr) || 0) + 1);
  }
  let best = null, bestCount = 0;
  for (const [yr, c] of counts) if (c > bestCount) { best = yr; bestCount = c; }
  return best;
}

/** CSV header label for the Assessment column. Mirrors the table-header
 *  logic so the export carries the same year stamp as what the user saw. */
function csvAssessHeader(rows) {
  const yr = dominantAssessmentYear(rows);
  return yr != null ? `Assess-${yr} ($)` : 'Assessment ($)';
}

/**
 * Update the Total Value column header to "Assess-{year}" using the
 * most-common assessment year (parsed from Asmt_Roll, e.g. "2024
 * Final" → 2024) across the current result set. Falls back to a
 * generic "Assessment" label when no rows have a parseable year.
 */
function updateAssessmentYearHeader(rows) {
  const $hdr = document.getElementById('value-header');
  if (!$hdr) return;
  const yr = dominantAssessmentYear(rows);
  $hdr.textContent = yr != null ? `Assess-${yr}` : 'Assessment';
}

/** Compose the walkscore.com search URL for a parcel, or '' when no
 *  street address is present. Mirrors the table-cell logic so CSV exports
 *  match what the user sees. */
function walkscoreUrl(p) {
  const street = (p.Property_Address || '').trim();
  if (!street) return '';
  const muni = (p.Muni_Name_With_Typ || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  return `https://www.walkscore.com/score/${encodeURIComponent([street, muni, 'MB'].filter(Boolean).join(', '))}`;
}

/** Compose the mb-flood-mapping deep-link for a parcel — same lat/lon-
 *  preferring, address-fallback logic as floodCell(). Returns '' when
 *  neither geometry nor address is available. */
function floodMapUrl(row) {
  const p = row.parcel.properties || {};
  const url = new URL('https://flood.jksmaps.com/');
  let have = false;
  if (row.parcel.geometry) {
    try {
      const [minLon, minLat, maxLon, maxLat] = bboxOfFeature(row.parcel);
      const lat = (minLat + maxLat) / 2;
      const lon = (minLon + maxLon) / 2;
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        url.searchParams.set('lat', lat.toFixed(6));
        url.searchParams.set('lon', lon.toFixed(6));
        have = true;
      }
    } catch { /* fall through */ }
  }
  if (!have && p.Property_Address) {
    const muni = (p.Muni_Name_With_Typ || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    url.searchParams.set('address', [p.Property_Address, muni, 'MB'].filter(Boolean).join(', '));
    have = true;
  }
  if (have && p.Property_Address) url.searchParams.set('label', p.Property_Address);
  return have ? url.toString() : '';
}

// Neutralize spreadsheet formula injection: a cell whose text begins with
// =, +, -, @ (or a leading tab/CR) is interpreted as a formula by Excel /
// Google Sheets, so a poisoned upstream value like `=HYPERLINK(...)` would
// execute on open. Prefix a single quote to force literal-text rendering —
// but leave genuine numbers (e.g. "-5") untouched so numeric columns still
// import as numbers. Shared by csvCell and downloadUnmatchedCsv's `cell`.
function csvGuardFormula(s) {
  if (s && /^[=+\-@\t\r]/.test(s) && !Number.isFinite(Number(s))) {
    return `'${s}`;
  }
  return s;
}

function csvCell(value) {
  if (value == null) return '';
  const s = csvGuardFormula(String(value));
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Filename for every CSV export: MAOADF[-qualifier]-YYYY-MM-DD-HHMM.csv, in
 * LOCAL time (Jason, 2026-09-22). The minutes keep two exports from one day
 * apart in the downloads folder; local rather than UTC so the stamp matches
 * the clock on the wall — an evening export in UTC lands on tomorrow's date.
 */
function csvExportFilename(qualifier = '') {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${today()}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `MAOADF${qualifier ? `-${qualifier}` : ''}-${stamp}.csv`;
}

// Hover hints shown on empty (em-dash) cells whose data isn't loaded by a
// plain search, so "—" reads as "not loaded yet" rather than "no data". CLI
// and Soil Type need the soil-survey join, from either entry point; Land Cover
// / Cult % load from a muni-scoped search of > LAND_COVER_MIN_ACRES-acre parcels (no overlay needed).
// Not "not loaded yet" like the ones below — this one is "nobody checked".
// The Parcel Change signal ships in the MAO sales shards; a hand-pasted comp
// block is the seven-column grid and carries no such column, so there is
// nothing to load and no amount of waiting will fill it.
// Blank Outline-at-sale cell: no sale date, or the change history could not
// be loaded for this municipality. Either way, no claim.
const OUTLINE_EMPTY_HINT =
  'No claim: the sale has no readable date, or the parcel change history could not be loaded.';
const BOUNDARY_EMPTY_HINT =
  'This sale set carries no parcel-change evidence, so no claim is made either way. '
  + 'The MAO Sales Database provides it; a pasted MAO comp block does not.';
const CLI_EMPTY_HINT =
  'Pick the Agricultural column preset, or turn on the Soil Productivity/Soil Name overlay, to load soil capability for this municipality.';
const SOIL_EMPTY_HINT =
  'Pick the Agricultural column preset, or turn on the Soil Productivity/Soil Name overlay, to load the soil association for this municipality.';
const SLOPE_EMPTY_HINT =
  'Pick the Agricultural column preset, or turn on the Soil Productivity/Soil Name overlay, to load the soil survey’s slope class for this municipality.';
const LANDCOVER_EMPTY_HINT =
  `Loads automatically on a municipality-scoped search (select the municipality, then search) for parcels over ${LAND_COVER_MIN_ACRES} acres — the crop inventory read per pixel over 2021–2025 for farmland of 20 acres or more, the 2020 Land Cover Register otherwise.`;
const TILE_EMPTY_HINT =
  'Pick the Agricultural column preset, or turn on the Tile Drainage overlay, to check these parcels against Manitoba’s licensed tile-drainage areas.';
const IRRIGATION_EMPTY_HINT =
  'Pick the Agricultural column preset, or turn on the Irrigation Licences overlay, to check these parcels against Manitoba’s licensed irrigation points of use and diversion.';
// Shown on a "No record" cell. The point is to stop the cell being read
// as a confident "this land is not tiled / not irrigated" — see
// noLicenceCell.
const NO_TILE_HINT =
  'No licensed tile-drainage area from Manitoba Water Rights Licensing (WALLAS) overlaps this parcel. '
  + 'Licensed works only, and the source polygons run to Aug 2024 — this is not proof the land is undrained.';
/**
 * Minimum share of a parcel a licensed footprint must cover to count as
 * a match at all.
 *
 * ArcGIS's esriSpatialRelIntersects treats edge contact as an
 * intersection, and neighbouring survey polygons share edges by
 * construction, so a licensed area routinely clips the rim of parcels it
 * has nothing to do with. Those produced "<1%" cells, which say nothing
 * true about whether land is drained or watered — roughly half the hits
 * on a filtered RM of Rockwood search were of that kind. Below this
 * threshold the match is discarded outright rather than reported.
 */
const MIN_WATER_COVERAGE = 0.01;   // 1% of parcel area

const NO_IRRIGATION_HINT =
  'No licensed irrigation point of use or diversion from Manitoba Water Rights Licensing (WALLAS) overlaps this parcel. '
  + 'Licensed works only — this is not proof the land is unirrigated.';

function td(value, className, emptyTitle) {
  const el = document.createElement('td');
  if (value == null || value === '') {
    el.textContent = '—';
    el.classList.add('empty');
    if (emptyTitle) {
      el.title = emptyTitle;
      el.classList.add('empty-hint');
    }
  } else if (value instanceof Element) {
    el.appendChild(value);
  } else {
    el.textContent = value;
  }
  if (className) el.classList.add(className);
  return el;
}

/**
 * Phase 5: small inline pill that wraps a categorical cell value
 * (zoning code, amendment status, vacant proxy). Returns null for
 * empty / falsy input so callers can keep using `td(null)` to
 * render the em-dash placeholder.
 */
function badge(text, badgeClass) {
  if (text == null) return null;
  const s = String(text);
  if (s === '' || s === '—') return null;
  const span = document.createElement('span');
  span.className = `badge ${badgeClass}`;
  span.textContent = s;
  return span;
}
