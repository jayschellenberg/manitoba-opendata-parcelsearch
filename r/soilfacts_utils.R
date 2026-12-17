# soilfacts_utils.R
#
# The parcel x soil-polygon overlap for build_soilfacts.R, in a file of its
# own so r/test_soilfacts_utils.R can drive the failure paths.
#
# WHY THIS IS NOT JUST st_intersection() IN A tryCatch
# ----------------------------------------------------
# It was, until 2026-12-17: one call per soil polygon over every parcel it
# touches, and on an error the polygon was skipped for ALL of them, with
# nothing printed. One bad parcel shape therefore removed that soil from every
# neighbour sharing the polygon. On the exports whose geometry_wkt was rounded
# to 7 significant digits this dropped 66 polygons in four municipalities
# tested (1,834 parcel-polygon overlaps), and the published shards showed
# 3,144 parcels with under half their area covered by any soil. A parcel whose
# main polygon was dropped still got a shard entry holding only its slivers,
# and the app shows a shard entry as-is.
#
# So an error now costs as little as it can, and never silently:
#   1. the polygon is retried one parcel at a time, so one bad shape no longer
#      takes its neighbours with it;
#   2. a pair that still throws is retried with both shapes snapped to a small
#      grid and made valid, which clears the near-coincident vertices GEOS
#      trips on; a repair that changes either shape's area by more than
#      REPAIR_AREA_TOL is refused rather than trusted;
#   3. a pair that still cannot be computed is returned in `failed`, and the
#      caller leaves that parcel OUT of the shard. No entry means the app
#      falls back to its live join, which is slower and correct. A partial
#      entry is the one outcome that must not be published.

# A repair may move vertices by up to half a grid cell. On a parcel of 20
# acres that is a few square metres; anything near 1% means the repair
# collapsed or dropped part of the shape and its numbers are not this
# parcel's.
REPAIR_AREA_TOL <- 0.01
# Grid sizes in CRS units (metres in the Albers the build uses), tried in order.
REPAIR_GRIDS <- c(0.001, 0.01)

# One geometry snapped to `grid` and made valid. sf applies the precision when
# the geometry is handed to GEOS, which is what st_make_valid() does next.
soil_snap_valid <- function(g, grid) {
  sf::st_make_valid(sf::st_set_precision(g, 1 / grid))
}

# Overlap area for each of the `n` geometries passed as x to an intersection.
#
# st_intersection(x, y) on geometry sets returns only the NON-EMPTY results,
# with an "idx" attribute saying which x each came from. Reading the result by
# position is right only while nothing came back empty; when something does,
# every later area lands on the wrong parcel. Always map through idx.
soil_areas_by_x <- function(inter, n) {
  a <- numeric(n)
  if (!length(inter)) return(a)
  ar <- as.numeric(sf::st_area(inter))
  idx <- attr(inter, "idx")
  if (is.null(idx)) {
    if (length(inter) != n) stop("intersection result cannot be matched to its parcels")
    return(ar)
  }
  xi <- as.integer(idx[, 1])
  if (any(is.na(xi)) || any(xi < 1L) || any(xi > n)) {
    stop("intersection result names a parcel that was not passed in")
  }
  s <- rowsum(ar, xi)
  a[as.integer(rownames(s))] <- s[, 1]
  a
}

# Overlap of ONE parcel with ONE soil polygon, with the repair ladder.
# Returns list(area, repaired) or list(error = <the first error message>).
soil_one_overlap <- function(pg, sg, intersect = sf::st_intersection) {
  first <- tryCatch(
    list(area = soil_areas_by_x(intersect(pg, sg), 1L)[1], repaired = FALSE),
    error = function(e) conditionMessage(e))
  if (is.list(first)) return(first)

  p_area <- as.numeric(sf::st_area(pg))
  s_area <- as.numeric(sf::st_area(sg))
  for (grid in REPAIR_GRIDS) {
    fixed <- tryCatch({
      p2 <- soil_snap_valid(pg, grid)
      s2 <- soil_snap_valid(sg, grid)
      ok <- length(p2) == 1L && length(s2) == 1L &&
        is.finite(p_area) && p_area > 0 && is.finite(s_area) && s_area > 0 &&
        abs(as.numeric(sf::st_area(p2)) - p_area) <= REPAIR_AREA_TOL * p_area &&
        abs(as.numeric(sf::st_area(s2)) - s_area) <= REPAIR_AREA_TOL * s_area
      if (!ok) stop("repair changed the shape")
      list(area = soil_areas_by_x(intersect(p2, s2), 1L)[1], repaired = TRUE)
    }, error = function(e) NULL)
    if (!is.null(fixed)) return(fixed)
  }
  list(error = first)
}

# Every parcel x soil overlap with a positive area.
#
#   pa_geom, so_geom  geometry sets in one projected, equal-area CRS
#   hits              st_intersects(so_geom, pa_geom): per soil polygon, the
#                     parcels it touches
#   intersect         the intersection function; a parameter only so the tests
#                     can make it fail on purpose
#
# Returns
#   pairs   data.frame(pi, si, area)   parcel index, soil index, overlap area
#   failed  data.frame(pi, si, error)  pairs that could not be computed
#   stats   named integer vector:
#             polygons            soil polygons with at least one parcel
#             polygons_retried    of those, retried parcel by parcel
#             recovered           overlaps computed on the plain retry
#             recovered_repaired  overlaps computed only after snapping
#             failed              overlaps that could not be computed
soil_overlap_pairs <- function(pa_geom, so_geom, hits, intersect = sf::st_intersection) {
  out_pi <- list(); out_si <- list(); out_a <- list(); n_out <- 0L
  failed <- list()
  stats <- c(polygons = 0L, polygons_retried = 0L, recovered = 0L,
             recovered_repaired = 0L, failed = 0L)

  for (si in seq_along(hits)) {
    pis <- hits[[si]]
    if (!length(pis)) next
    stats["polygons"] <- stats["polygons"] + 1L

    a <- tryCatch(soil_areas_by_x(intersect(pa_geom[pis], so_geom[si]), length(pis)),
                  error = function(e) NULL)
    if (is.null(a)) {
      stats["polygons_retried"] <- stats["polygons_retried"] + 1L
      a <- rep(NA_real_, length(pis))
      for (k in seq_along(pis)) {
        one <- soil_one_overlap(pa_geom[pis[k]], so_geom[si], intersect)
        if (!is.null(one$error)) {
          stats["failed"] <- stats["failed"] + 1L
          failed[[length(failed) + 1L]] <- data.frame(
            pi = pis[k], si = si,
            error = substr(gsub("[\r\n]+", " ", one$error), 1, 200),
            stringsAsFactors = FALSE)
          next
        }
        a[k] <- one$area
        which_stat <- if (isTRUE(one$repaired)) "recovered_repaired" else "recovered"
        stats[which_stat] <- stats[which_stat] + 1L
      }
    }

    keep <- is.finite(a) & a > 0
    if (any(keep)) {
      n_out <- n_out + 1L
      out_pi[[n_out]] <- pis[keep]
      out_si[[n_out]] <- rep(si, sum(keep))
      out_a[[n_out]]  <- a[keep]
    }
  }

  list(
    pairs = data.frame(pi = as.integer(unlist(out_pi)), si = as.integer(unlist(out_si)),
                       area = as.numeric(unlist(out_a))),
    failed = if (length(failed)) do.call(rbind, failed) else
      data.frame(pi = integer(0), si = integer(0), error = character(0), stringsAsFactors = FALSE),
    stats = stats)
}
