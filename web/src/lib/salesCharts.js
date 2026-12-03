/*
 * Sale-level records + the regression math behind the Sales Charts tab.
 *
 * The grid holds one row PER PARCEL (see salesCsvParse.js), but every
 * appraisal rate the charts plot is a property of the SALE: a 3-parcel
 * assembly has one price, one date, and one blended $/acre. Plotting it
 * as three dots would give that single transaction triple weight in
 * every trendline. So the first thing this module does is collapse rows
 * back to one record per `_saleGroupId`, matching the convention in
 * Jason's ImportMAOSales QMD, which works at the sale level throughout.
 *
 * The rest is the arithmetic those charts need:
 *   - fitLinear   — OLS, the market-conditions line (slope in $/day)
 *   - fitPoly     — the cubic ggplot draws as `y ~ poly(x,3)`
 *   - timeAdjust  — the QMD's AdjPrice: rate + perDay * (effDate - saleDate)
 *
 * Pure: no DOM, no network, no app imports. Everything app-shaped
 * (date parsing, centroids) is injected, the same way saleGroups.js
 * does it, so the math can be unit tested against hand-worked numbers.
 */

const SQFT_PER_ACRE = 43560;
const MS_PER_DAY = 86400000;

/**
 * Portage & Main. Matches the RefLat/RefLon baked into the QMD's params
 * block, so a distance measured here and a distance measured there agree
 * on what "from Winnipeg" means.
 */
export const WINNIPEG_CENTRE = { lat: 49.8953944421782, lng: -97.13848940523296 };

/** Great-circle km. Same formula and radius as main.js's haversineKm —
 *  duplicated rather than imported to keep this module dependency-free. */
export function haversineKm(a, b) {
  if (!a || !b) return NaN;
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const s = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Finite positive number, or null. The charts treat 0 and negative
 *  rates as missing — a $0 consideration is a non-market transfer, not
 *  a data point worth fitting a line through. */
function pos(n) {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * Collapse per-parcel grid rows into one record per sale.
 *
 * Injected deps:
 *   parseDate(raw) → Date|null   (main.js: parseSaleDate)
 *   centroid(feature) → {lng,lat}|null (lib/geometryText: parcelCentrePoint)
 *
 * The group-level rates (_saleGroupPpl/Ppa/Ppsf) are already stamped on
 * every member by computeSaleGroups, so they're read from whichever
 * member is seen first. Rows with no `_saleGroupId` are skipped: without
 * one there's no way to tell a 2-parcel sale from two 1-parcel sales,
 * and guessing would corrupt the very weighting this function exists to
 * get right.
 *
 * `lotAcres` is the per-parcel size (group acres ÷ parcel count) — the
 * QMD's LotAcres. That is the right x for a size chart: a buyer of a
 * 3-lot assembly was buying three ~5-acre lots, not one 15-acre parcel,
 * and the $/lot on the y-axis is per-lot too.
 */
/**
 * The fields a sale's comp-tag key is built from (lib/compTags.js
 * saleTagKey): its rolls and its parsed sale date, plus the address and
 * municipality a tag remembers. The ONE derivation for both the charts page
 * (via saleRecordsFromRows, which must agree — see compTags.test.js) and the
 * main grid's star, so a sale tagged in either place is the same sale in the
 * other.
 */
export function saleTagInput(p, parseDate) {
  const d = parseDate ? parseDate(p?._saleDate) : null;
  return {
    rolls: Array.isArray(p?._saleGroupRolls) && p._saleGroupRolls.length
      ? p._saleGroupRolls.slice()
      : [p?.Roll_No_Txt].filter(Boolean),
    dateMs: d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : null,
    dateText: p?._saleDate ?? '',
    address: p?.Property_Address || '',
    muni: p?.Muni_Name_With_Typ || p?.Municipality || '',
  };
}

export function saleRecordsFromRows(rows, { parseDate, centroid, rowKey, isSelected, agOf } = {}) {
  const byGroup = new Map();

  for (const row of rows || []) {
    const p = row?.parcel?.properties;
    if (!p) continue;
    const gid = p._saleGroupId;
    if (gid == null) continue;

    if (!byGroup.has(gid)) {
      const d = parseDate ? parseDate(p._saleDate) : null;
      const acres = Number(p._saleGroupTotalAcres);
      const count = Number(p._saleGroupSize) || 1;
      const acresComplete = !p._saleGroupAcresIncomplete;
      const lotAcres = acresComplete && Number.isFinite(acres) && acres > 0
        ? acres / count
        : null;
      byGroup.set(gid, {
        saleId: gid,
        dateMs: d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : null,
        dateText: p._saleDate ?? '',
        price: pos(p._saleGroupTotalPriceNum),
        parcelCount: count,
        acres: acresComplete ? pos(acres) : null,
        acresComplete,
        lotAcres,
        lotSf: lotAcres != null ? lotAcres * SQFT_PER_ACRE : null,
        // Rates are suppressed upstream when group acres are incomplete,
        // so a null here already means "not safely computable".
        ppl: pos(p._saleGroupPpl),
        ppa: pos(p._saleGroupPpa),
        ppsf: pos(p._saleGroupPpsf),
        // $/front foot, withheld upstream (computeSaleGroups) whenever any
        // member states an area rather than a frontage — dividing the whole
        // price by half the frontage would read as a plausible, doubled rate.
        ppff: pos(p._saleGroupPpff),
        // Per-lot frontage, the frontage twin of lotAcres, and only when the
        // group's frontage is complete for the same reason.
        lotFrontFt: !p._saleGroupFrontageIncomplete && pos(p._saleGroupTotalFrontageFt) != null
          ? pos(p._saleGroupTotalFrontageFt) / count
          : null,
        saleToAsmt: pos(p._saleGroupSaleToAsmt),
        zone: p._zoneCode || '',
        muni: p.Muni_Name_With_Typ || p.Municipality || '',
        address: p.Property_Address || '',
        rolls: Array.isArray(p._saleGroupRolls) && p._saleGroupRolls.length
          ? p._saleGroupRolls.slice()
          : [p.Roll_No_Txt].filter(Boolean),
        // Subject distance as already stamped by main.js. Null when no
        // subject roll is set; the chart page recomputes from lat/lng
        // when the reference point is Winnipeg instead.
        distanceKm: Number.isFinite(Number(p._distanceKm)) ? Number(p._distanceKm) : null,
        lat: null,
        lng: null,
        // The grid's per-row selection keys for every member, so a click on
        // this sale's dot in the charts tab can untick (or re-tick) exactly
        // the rows it stands for.
        keys: [],
        // The members as "MUNI (TYPE)|roll" — the municipality and the raw
        // Roll_No_Txt, as the site's parcel tiles carry them. The charts maps
        // draw the sale's outlines from those tiles by these (2026-10-07), so
        // no geometry crosses the BroadcastChannel. Not OBJECTID: it is
        // reassigned between the monthly parcel exports (roll 100 in Ritchot
        // was 7969 in the 2026-09-13 snapshot the tiles were cut from and is
        // 3203 in the live service), so an id match silently finds nothing.
        parcelKeys: [],
        // Excluded = EVERY member row is unticked in the grid. A sale with
        // one member still ticked stays in: that is how the charts behaved
        // before exclusions were drawn at all (a group reached them if any
        // member did), and the group's price and rates describe the whole
        // sale either way.
        excluded: false,
        // MAO's own sale type, for the review flag's basis below.
        saleType: p._saleTypeGroup || '',
        // Bare land or improved, by the main window's own group rule
        // (2026-11-01): 'land' when every parcel has assessment data and
        // passes the vacancy test, 'improved' when any parcel is known to
        // carry a building, null when the data cannot say -- never guessed
        // into either side.
        vacancy: p._saleGroupAllVacant === true ? 'land' : p._saleGroupAnyImproved === true ? 'improved' : null,
        // MAO's primary-structure descriptor: with saleType it decides the
        // sale's Residential / ICI / Farm family (lib/primaryProperty.js),
        // which colours its pin on the comp map.
        primaryProperty: p._primaryProperty || '',
        // The legal description, for the comp table's Location column when a
        // sale has no street address: the sales CSV's own cell first (MAO's
        // "A--76073" form), else the legal index's.
        legal: p._csvLegal || p._legalDescription || '',
        // The ratio the sale/assessment review flag grades, and what it was
        // measured against — filled in after every member row is seen.
        flagRatio: null,
        flagBasis: '',
        _pts: [],
        _anySelected: false,
        _landSum: 0,
        _landN: 0,
        // Member water / flood stamps for the Water tab (lib/salesWater.js
        // reads them). Loaded = EVERY member's muni shard resolved, which is
        // what lets an unstamped sale read as "no water" rather than
        // unknown — the same three-state rule as the grid's Water column.
        waters: [],
        waterLoaded: true,
        floods: [],
        floodLoaded: true,
        // Farmland facts for the Agricultural tab, rolled up from the
        // members below (saleAgFacts). null when no `agOf` dep is given.
        ag: null,
        _ag: [],
      });
    }

    const rec = byGroup.get(gid);
    const key = rowKey ? rowKey(row) : '';
    if (key) rec.keys.push(key);
    const pk = p.Muni_Name_With_Typ && p.Roll_No_Txt ? `${p.Muni_Name_With_Typ}|${p.Roll_No_Txt}` : null;
    if (pk && !rec.parcelKeys.includes(pk)) rec.parcelKeys.push(pk);
    if (!isSelected || isSelected(row)) rec._anySelected = true;
    const land = pos(p._asmtLand);
    if (land != null) { rec._landSum += land; rec._landN += 1; }
    if (p._water && typeof p._water === 'object') rec.waters.push(p._water);
    if (!p._waterLoaded) rec.waterLoaded = false;
    if (p._flood && typeof p._flood === 'object') rec.floods.push(p._flood);
    if (!p._floodLoaded) rec.floodLoaded = false;
    if (agOf) rec._ag.push(agOf(row));

    // Sale position = mean of its members' centroids, so a multi-parcel
    // assembly plots at the middle of the deal rather than at whichever
    // parcel the CSV happened to list first.
    const c = centroid ? centroid(row.parcel) : null;
    if (c && Number.isFinite(c.lat) && Number.isFinite(c.lng)) rec._pts.push(c);
  }

  const out = [];
  for (const rec of byGroup.values()) {
    if (rec._pts.length) {
      rec.lat = rec._pts.reduce((s, c) => s + c.lat, 0) / rec._pts.length;
      rec.lng = rec._pts.reduce((s, c) => s + c.lng, 0) / rec._pts.length;
    }
    rec.excluded = !rec._anySelected;
    // Review-flag basis (Jason, 2026-09-22). The assessment on file is
    // TODAY's, so a lot that sold bare and has had a house built since
    // compares its price with land + house and grades "Very low" — on a
    // built-out subdivision that was most of the sales, flagging "built on
    // since" rather than a doubtful sale. For a sale MAO typed as bare land
    // the price is graded against the LAND assessment alone; everything
    // else keeps the total. Land is used only when every member parcel has
    // one, or a partial sum would grade the sale as dear.
    const landComplete = rec._landN > 0 && rec._landN === rec.parcelCount;
    if (/BARE LAND/i.test(rec.saleType) && landComplete && rec.price != null) {
      rec.flagRatio = rec.price / rec._landSum;
      rec.flagBasis = 'land';
    } else if (rec.saleToAsmt != null) {
      rec.flagRatio = rec.saleToAsmt;
      rec.flagBasis = 'total';
    }
    if (agOf) rec.ag = saleAgFacts(rec._ag);
    delete rec._ag;
    delete rec._pts;
    delete rec._anySelected;
    delete rec._landSum;
    delete rec._landN;
    out.push(rec);
  }
  // Chronological, so anything that walks the array (the table view,
  // the tooltip's tie-breaking) sees a stable, meaningful order.
  out.sort((a, b) => (a.dateMs ?? 0) - (b.dateMs ?? 0));
  return out;
}

/** The five land-cover shares, in the template's Cover Mix order. */
export const COVER_KEYS = ['cult', 'past', 'bush', 'wet', 'other'];

/**
 * A sale's farmland facts from its member parcels, as the land template
 * collapses parcels to a sale (LandStatic.qmd ~1701-1723): categories —
 * MASC rating, CLI class, soil type, dominant land cover — take the value
 * covering the most ACRES; the five cover shares are acre-weighted means.
 * A member with no acres weighs 1, so a sale is never dropped for it.
 *
 * members: [{masc, cli, soil, soilLoaded, cover:{cult,…}|null, coverLabel, acres}]
 * cli is the CLI capability label ("3W"); the class is its leading digit,
 * as the template's CLIClass.
 */
export function saleAgFacts(members) {
  const list = (members || []).filter(Boolean);
  const weight = (m) => (Number(m.acres) > 0 ? Number(m.acres) : 1);
  const mode = (key) => {
    const by = new Map();
    for (const m of list) {
      const v = m[key];
      if (v == null || v === '') continue;
      by.set(v, (by.get(v) || 0) + weight(m));
    }
    let best = null;
    let bestW = -1;
    for (const [v, w] of by) if (w > bestW) { best = v; bestW = w; }
    return best;
  };
  const withCover = list.filter((m) => m.cover && COVER_KEYS.some((k) => Number.isFinite(Number(m.cover[k]))));
  let cover = null;
  if (withCover.length) {
    const tw = withCover.reduce((s, m) => s + weight(m), 0);
    cover = {};
    for (const k of COVER_KEYS) {
      cover[k] = withCover.reduce((s, m) => s + (Number(m.cover[k]) || 0) * weight(m), 0) / tw;
    }
  }
  const cli = mode('cli');
  const cliDigit = cli != null ? /^\s*([1-7])/.exec(String(cli)) : null;
  return {
    masc: mode('masc'),
    cli,
    cliClass: cliDigit ? cliDigit[1] : null,
    soil: mode('soil'),
    // Soil and CLI come from a separate join that only runs with the
    // Agricultural preset (or the CLI overlay): "not loaded" is not "none".
    soilLoaded: list.length > 0 && list.every((m) => m.soilLoaded),
    cover,
    coverLabel: mode('coverLabel'),
  };
}

/**
 * Median of the finite values in `values`, or null when there are none.
 *
 * Nulls are rejected BEFORE coercion, not after: `Number(null)` is 0, so
 * a plain `.map(Number).filter(isFinite)` would silently count every
 * missing rate as a zero-dollar sale and drag the median down. The
 * chart's captions are built on this figure.
 */
export function median(values) {
  const nums = (values || [])
    .filter((v) => v != null && v !== '')
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = nums.length >> 1;
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

/**
 * Ordinary least squares through {x, y} points.
 *
 * Returns `{slope, intercept, n, r2, predict}` in whatever units x was
 * handed in — callers pass DAYS (not milliseconds) so `slope` reads
 * directly as dollars per day, which is the market-conditions figure
 * the QMD extracts with `coef(lm(...))[2]`.
 *
 * Null below 3 points, or when every x is identical (a vertical line
 * has no slope, and the naive formula would divide by zero).
 */
export function fitLinear(points) {
  const pts = (points || []).filter(
    (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y),
  );
  const n = pts.length;
  if (n < 3) return null;

  let sx = 0, sy = 0;
  for (const p of pts) { sx += p.x; sy += p.y; }
  const mx = sx / n, my = sy / n;

  let sxy = 0, sxx = 0, syy = 0;
  for (const p of pts) {
    const dx = p.x - mx, dy = p.y - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }

  // Degenerate x-spread. Testing `sxx === 0` is NOT enough: summing n
  // identical values does not give exactly n*x (the intermediate sums
  // round), so the mean lands an ulp off and sxx comes out around 1e-32
  // rather than 0. The slope would then be noise divided by noise and
  // return a completely fabricated trend at full confidence.
  //
  // Reachable on real data: filter a set down to one subdivision where
  // every lot is the same size, and the by-size chart's x values are all
  // equal. It bit the log-space fit first, where ln(x) makes the values
  // irrational and the exact-zero case stops occurring at all.
  //
  // Compare against the scale of x instead. Genuine spreads clear this
  // by many orders of magnitude; float noise never does.
  const xScale = Math.max(Math.abs(mx), 1);
  if (!(sxx > n * ((xScale * 1e-9) ** 2))) return null;

  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  // r² is 0 when y is constant — the line fits perfectly but explains
  // nothing, and 0/0 would otherwise surface as NaN in the stat strip.
  const r2 = syy === 0 ? 0 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, n, r2, predict: (x) => slope * x + intercept };
}

/**
 * Least-squares polynomial of the given degree, the JS equivalent of
 * ggplot's `geom_smooth(method="lm", formula = y ~ poly(x, degree))`.
 *
 * x is mapped to [-1, 1] before the normal equations are formed. This
 * matters: sale dates as epoch milliseconds are ~1.7e12, so x³ would be
 * ~5e36 and the 4×4 normal matrix would lose every significant digit to
 * rounding. On [-1, 1] the same matrix is well conditioned in float64.
 * `predict` re-applies the mapping, so callers work in original units
 * and never see the normalization.
 *
 * Null when there aren't at least `degree + 5` points. A cubic through
 * 5 points is an interpolation dressed up as a trend — it will swing
 * wildly at the ends and invite reading a market turn that isn't there.
 */
export function fitPoly(points, degree = 3) {
  const pts = (points || []).filter(
    (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y),
  );
  const n = pts.length;
  if (!Number.isInteger(degree) || degree < 1) return null;
  if (n < degree + 5) return null;

  let lo = Infinity, hi = -Infinity;
  for (const p of pts) { if (p.x < lo) lo = p.x; if (p.x > hi) hi = p.x; }
  if (!(hi > lo)) return null;
  const norm = (x) => ((x - lo) / (hi - lo)) * 2 - 1;

  // Normal equations: (VᵀV)c = Vᵀy, built directly as power sums so the
  // full Vandermonde is never materialized.
  const m = degree + 1;
  const A = Array.from({ length: m }, () => new Array(m + 1).fill(0));
  for (const p of pts) {
    const t = norm(p.x);
    const powers = new Array(2 * degree + 1);
    powers[0] = 1;
    for (let k = 1; k <= 2 * degree; k++) powers[k] = powers[k - 1] * t;
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) A[i][j] += powers[i + j];
      A[i][m] += powers[i] * p.y;
    }
  }

  // Gaussian elimination with partial pivoting.
  for (let col = 0; col < m; col++) {
    let piv = col;
    for (let r = col + 1; r < m; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (Math.abs(A[piv][col]) < 1e-12) return null; // singular — collinear x, or duplicate points
    if (piv !== col) { const t = A[piv]; A[piv] = A[col]; A[col] = t; }
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const f = A[r][col] / A[col][col];
      if (f === 0) continue;
      for (let c = col; c <= m; c++) A[r][c] -= f * A[col][c];
    }
  }
  const coeffs = A.map((row, i) => row[m] / A[i][i]);
  if (coeffs.some((c) => !Number.isFinite(c))) return null;

  return {
    coeffs,
    degree,
    n,
    predict(x) {
      const t = norm(x);
      let y = 0;
      for (let i = coeffs.length - 1; i >= 0; i--) y = y * t + coeffs[i];
      return y;
    },
  };
}

/**
 * Power curve y = a·x^b, fitted by OLS on log-log.
 *
 * This is the right curve for price against size and a cubic is not.
 * Price per acre falls as parcels get bigger, steeply at the small end
 * and flattening out — a relationship with no inflections, which is
 * exactly what a power curve describes and exactly what a cubic will
 * invent. A third-order polynomial through scattered comps bends to
 * chase noise and then swings hard at whichever end runs out of data,
 * reading as a market turn that isn't there.
 *
 * The exponent `b` is the useful output, not just the drawn line: it IS
 * the size adjustment. b = -0.45 says every doubling of lot size takes
 * about 27% off the rate (2^-0.45).
 *
 * Requires x > 0 and y > 0 — log of anything else is undefined, and a
 * zero-dollar or zero-acre comp has nothing to say about the curve
 * anyway. Null below 5 usable points: the fit is a straight line in log
 * space so 3 would be arithmetically fine, but a power curve drawn
 * through 3 comps carries far more visual authority than it has earned.
 */
export function fitPower(points) {
  const pts = (points || []).filter(
    (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y) && p.x > 0 && p.y > 0,
  );
  if (pts.length < 5) return null;

  const logFit = fitLinear(pts.map((p) => ({ x: Math.log(p.x), y: Math.log(p.y) })));
  if (!logFit) return null;

  const b = logFit.slope;
  const a = Math.exp(logFit.intercept);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

  return {
    a,
    b,
    n: pts.length,
    // r² of the LOG-space fit, so it is not directly comparable with the
    // linear fit's r² on the same chart. Reported for shape, not ranking.
    r2: logFit.r2,
    predict: (x) => (Number.isFinite(x) && x > 0 ? a * Math.pow(x, b) : NaN),
  };
}

/** Epoch milliseconds → days. The x unit every date-axis fit uses, so a
 *  slope reads as dollars per day without a conversion at the call site. */
export function msToDays(ms) { return ms / MS_PER_DAY; }

/**
 * Two-sided 97.5% Student t quantile for `df` degrees of freedom, for 95%
 * ranges. Exact enough for a caption: the table to 30, then 1.96 + 2.4/df.
 */
export function t975(df) {
  const T = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
    2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086,
    2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
  if (!(df >= 1)) return NaN;
  return df <= 30 ? T[Math.floor(df) - 1] : 1.96 + 2.4 / df;
}

/**
 * The market trend as a PERCENT per year (2026-11-01): the slope of
 * log(metric) on the sale date, with its 95% range.
 *
 * Why not dollars per day (marketConditions): a dollar slope fitted across a
 * set running from $5,000 to $5,000,000 an acre carries the cheap sales to
 * zero or below when they are brought to the effective date -- on a real
 * Springfield set, 247 of 1,063 -- and they then fall out of every adjusted
 * chart. A proportional rate moves a $5,000 sale and a $5,000,000 one by the
 * same share and cannot reach zero.
 *
 * `significant` is false when the 95% range spans zero: the sales do not
 * show a measurable trend either way, and a caption must say so rather than
 * print the point estimate as though it were measured.
 *
 * Null when fewer than 3 sales carry both a date and the metric, or every
 * sale is on one date.
 */
export function logTrend(records, metric) {
  const xs = [];
  const ys = [];
  for (const r of records || []) {
    const y = pos(r?.[metric]);
    if (y == null || !Number.isFinite(r?.dateMs)) continue;
    xs.push(msToDays(r.dateMs));
    ys.push(Math.log(y));
  }
  const n = xs.length;
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
  // The degenerate-spread guard fitLinear explains: one date is not a trend.
  if (!(sxx > 1e-9 * n * Math.max(1, mx * mx))) return null;
  const slope = sxy / sxx;
  const icpt = my - slope * mx;
  let rss = 0;
  for (let i = 0; i < n; i++) rss += (ys[i] - icpt - slope * xs[i]) ** 2;
  const se = n > 2 ? Math.sqrt(rss / (n - 2) / sxx) : NaN;
  const t = t975(n - 2);
  const yr = (b) => Math.exp(b * 365) - 1;
  const lo = Number.isFinite(se) ? yr(slope - t * se) : null;
  const hi = Number.isFinite(se) ? yr(slope + t * se) : null;
  return {
    perDay: slope,               // log units per day
    pctPerYear: yr(slope),       // a share: 0.041 = +4.1%
    lo, hi,                      // the 95% range, as shares
    significant: lo != null && hi != null && (lo > 0 || hi < 0),
    n,
    predict: (ms) => Math.exp(icpt + slope * msToDays(ms)),
  };
}

/** A sale's metric carried to the effective date at a log trend's rate. */
export function timeAdjustLog(record, metric, logPerDay, effectiveMs) {
  const raw = pos(record?.[metric]);
  if (raw == null) return null;
  if (!Number.isFinite(record?.dateMs) || !Number.isFinite(effectiveMs) || !Number.isFinite(logPerDay)) return raw;
  return raw * Math.exp(logPerDay * ((effectiveMs - record.dateMs) / MS_PER_DAY));
}

/** "+4.1% per year (95%: +1.2% to +7.0%)", or "Not measurable" (no rate and
 *  no range: a figure like +1937.7% a year reads as a finding even beside
 *  "spans zero") when the range spans zero. */
export function logTrendWords(lt) {
  if (!lt) return 'too few dated sales to measure a trend';
  const f = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}%`;
  const range = lt.lo != null ? ` (95%: ${f(lt.lo)} to ${f(lt.hi)})` : '';
  return lt.significant
    ? `${f(lt.pctPerYear)} per year${range}`
    : 'Not measurable';
}

/**
 * The market-conditions regression: how fast `metric` is moving, in
 * dollars per day, across the supplied sales.
 *
 * Mirrors the QMD's `lm(PriceAcre ~ DateSold)` and the annualized
 * figures its captions carry. `pctPerYear` is the annual dollar change
 * over the MEDIAN rate rather than the mean — one estate sale at $2/sf
 * shouldn't decide the percentage the whole chart is captioned with.
 *
 * Null when fewer than 3 sales carry both a date and the metric.
 */
export function marketConditions(records, metric) {
  const pts = [];
  const vals = [];
  for (const r of records || []) {
    const y = pos(r?.[metric]);
    if (y == null || !Number.isFinite(r?.dateMs)) continue;
    pts.push({ x: msToDays(r.dateMs), y });
    vals.push(y);
  }
  const fit = fitLinear(pts);
  if (!fit) return null;
  const med = median(vals);
  const perYear = fit.slope * 365;
  return {
    perDay: fit.slope,
    perYear,
    median: med,
    pctPerYear: med != null && med !== 0 ? perYear / med : null,
    r2: fit.r2,
    n: fit.n,
    fit,
  };
}

/**
 * Normalize a user-entered annual adjustment rate. Matches the R
 * engine's rule, so "5" and "0.05" both mean five percent a year and a
 * value typed either way behaves the same in both tools.
 *
 * Returns null for blank, zero, or unparseable input — all of which
 * mean "no override, use the regression".
 */
export function normalizeOverrideRate(input) {
  const n = Number(input);
  if (!Number.isFinite(n) || n === 0) return null;
  return Math.abs(n) > 1 ? n / 100 : n;
}

/**
 * A sale's rate carried forward to the effective date — the QMD's
 * `AdjPrice = MktCondAdj * ChgInDays + Price`.
 *
 * Two bases, mirroring land_time_adjust()'s single `adj()` entry point:
 *   - default: the fitted regression, a flat DOLLAR amount per day;
 *   - `overrideRate`: a judgement PERCENT per year, applied
 *     proportionally (`price * (1 + rate * days/365)`), for when the
 *     appraiser is overriding what the sample happens to measure.
 * They differ in kind, not just size — the dollar basis moves cheap and
 * expensive comps by the same amount, the percent basis moves them
 * proportionally — which is exactly why the chart has to say which one
 * it used.
 *
 * Returns the unadjusted rate when there's no usable trend or date, so
 * a chart never silently drops a comp just because the regression
 * didn't converge. Clamped at zero: a steep downward trend applied
 * across a long gap can drive an old low sale negative, and a negative
 * $/acre is not a value an appraiser should ever be shown.
 */
export function timeAdjust(record, metric, perDay, effectiveMs, { overrideRate = null } = {}) {
  const raw = pos(record?.[metric]);
  if (raw == null) return null;
  if (!Number.isFinite(record?.dateMs) || !Number.isFinite(effectiveMs)) return raw;
  const days = (effectiveMs - record.dateMs) / MS_PER_DAY;

  if (Number.isFinite(overrideRate) && overrideRate !== 0) {
    return Math.max(0, raw * (1 + overrideRate * (days / 365)));
  }
  if (!Number.isFinite(perDay)) return raw;
  return Math.max(0, raw + perDay * days);
}

/**
 * Which zone codes get their own colour on the zoning-coloured chart,
 * and which fold into "Other".
 *
 * Capped at 3 by the palette, not by taste: a scatter puts every pair of
 * series adjacent to every other, and only the first three categorical
 * slots clear the colourblind-separation floor under that all-pairs
 * test (see references/palette.md). A 4th hue would put yellow beside
 * orange and fail it. Ties break alphabetically so the same filtered set
 * always produces the same colours.
 */
export function topZones(records, max = 3) {
  const counts = new Map();
  for (const r of records || []) {
    const z = String(r?.zone || '').trim();
    if (!z) continue;
    counts.set(z, (counts.get(z) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([key, count]) => ({ key, count }));
}

/**
 * Sample quantile, R's default (type 7): linear interpolation between order
 * statistics at h = (n-1)p. The land template trims with
 * `stats::quantile(x, probs)`, so matching its type is what makes a trimmed
 * set here and one there contain the same sales.
 */
export function quantile7(values, p) {
  const xs = (values || [])
    .filter((v) => v != null && v !== '')
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (!xs.length || !Number.isFinite(p)) return null;
  const q = Math.min(1, Math.max(0, p));
  const h = (xs.length - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return xs[lo] + (h - lo) * (xs[hi] - xs[lo]);
}

/** Fewer sales than this and the percentile trim does nothing — the land
 *  template's `nrow(CMS1) > 5` gate. Trimming 5% off each end of five sales
 *  is not a trim, it is deleting evidence. */
export const TRIM_MIN_SALES = 6;

/**
 * The template's CMS2: the sales whose NOMINAL `metric` sits inside the
 * [loPct, hiPct] percentile band of the whole set.
 *
 * Trimmed on the rate as sold, not the time-adjusted one, as
 * land_time_adjust() does — the adjustment is refitted on the trimmed set,
 * so trimming on adjusted values would make the trim depend on itself.
 *
 * Returns {applied, keep:Set<saleId>, qLo, qHi, n, removed}. `applied` is
 * false (and `keep` holds every sale carrying the metric) below
 * TRIM_MIN_SALES or for a band that is not a band.
 */
export function percentileTrim(records, metric, loPct, hiPct) {
  const withMetric = (records || []).filter((r) => pos(r?.[metric]) != null);
  const all = new Set(withMetric.map((r) => r.saleId));
  const lo = Number(loPct);
  const hi = Number(hiPct);
  const bandOk = Number.isFinite(lo) && Number.isFinite(hi) && lo >= 0 && hi <= 100 && lo < hi;
  if (withMetric.length < TRIM_MIN_SALES || !bandOk) {
    return { applied: false, keep: all, qLo: null, qHi: null, n: withMetric.length, removed: 0 };
  }
  const vals = withMetric.map((r) => pos(r[metric]));
  const qLo = quantile7(vals, lo / 100);
  const qHi = quantile7(vals, hi / 100);
  const keep = new Set(withMetric
    .filter((r) => { const v = pos(r[metric]); return v >= qLo && v <= qHi; })
    .map((r) => r.saleId));
  return { applied: true, keep, qLo, qHi, n: withMetric.length, removed: withMetric.length - keep.size };
}

/**
 * The land template's PossibleOutlier grade from a sale-to-assessment ratio
 * (Land_engine.R, "a graded REVIEW flag, never a filter"). Fixed tiers
 * rather than an IQR fence: the ratio is right-skewed around ~0.99, so a
 * Tukey low fence goes negative and flags nothing — the very tail that
 * matters. Worst label wins.
 *
 * '' = unremarkable; 'No assessment' when there is no ratio to grade.
 */
export const SALE_ASMT_TIERS = { nominal: 0.10, veryLow: 0.25, low: 0.50, high: 2.50 };

export function saleAsmtFlag(ratio) {
  const r = Number(ratio);
  if (ratio == null || ratio === '' || !Number.isFinite(r) || r <= 0) return 'No assessment';
  if (r < SALE_ASMT_TIERS.nominal) return 'Nominal';
  if (r < SALE_ASMT_TIERS.veryLow) return 'Very low';
  if (r < SALE_ASMT_TIERS.low) return 'Low';
  if (r > SALE_ASMT_TIERS.high) return 'High';
  return '';
}
