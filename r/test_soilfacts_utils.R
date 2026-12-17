# Regression checks for the parcel x soil overlap in soilfacts_utils.R.
# Synthetic squares only: no network, no parcel data.
# Run from the repository root with: Rscript r/test_soilfacts_utils.R

suppressPackageStartupMessages(library(sf))

.cfg <- grep("^--file=", commandArgs(FALSE), value = TRUE)
.r_dir <- if (length(.cfg)) dirname(sub("^--file=", "", .cfg[1])) else "r"
source(file.path(.r_dir, "soilfacts_utils.R"))

CRS <- "ESRI:102001"
sq <- function(x0, y0, x1, y1) {
  sf::st_polygon(list(rbind(c(x0, y0), c(x1, y0), c(x1, y1), c(x0, y1), c(x0, y0))))
}

# Three parcels of 100 x 100 m in a row. Soil 1 covers x 0..150, soil 2 covers
# x 150..300, so parcel 1 is all soil 1, parcel 2 is half and half, parcel 3
# is all soil 2. Parcel 1 ends at x = 100 and parcel 3 starts at x = 200, so
# neither reaches the other soil.
pa <- sf::st_sfc(sq(0, 0, 100, 100), sq(100, 0, 200, 100), sq(200, 0, 300, 100), crs = CRS)
so <- sf::st_sfc(sq(0, 0, 150, 100), sq(150, 0, 300, 100), crs = CRS)
hits <- sf::st_intersects(so, pa)

as_key <- function(d) paste(d$pi, d$si, round(d$area, 3))
expected <- c("1 1 10000", "2 1 5000", "2 2 5000", "3 2 10000")

# --- 1. clean run ----------------------------------------------------------
r <- soil_overlap_pairs(pa, so, hits)
stopifnot(
  setequal(as_key(r$pairs), expected),
  nrow(r$failed) == 0L,
  r$stats[["polygons"]] == 2L,
  r$stats[["polygons_retried"]] == 0L,
  # sf really does return the idx attribute this code relies on
  !is.null(attr(sf::st_intersection(pa[1:2], so[1]), "idx"))
)

# --- 2. batch call fails, every parcel recovers on its own -----------------
# This is the old failure: one error dropped the polygon for all its parcels.
batch_fails <- function(x, y) {
  if (length(x) > 1L) stop("TopologyException: side location conflict")
  sf::st_intersection(x, y)
}
r <- soil_overlap_pairs(pa, so, hits, intersect = batch_fails)
stopifnot(
  setequal(as_key(r$pairs), expected),
  nrow(r$failed) == 0L,
  r$stats[["polygons_retried"]] == 2L,
  r$stats[["recovered"]] == 4L,
  r$stats[["recovered_repaired"]] == 0L
)

# --- 3. one pair fails until both shapes are snapped -----------------------
# Parcel 2's west edge sits 0.4 micrometres off the grid. The stand-in fails
# on that pair for as long as the edge is off-grid, which is how a real
# near-coincident vertex behaves: only the snapped shape goes through.
pa3 <- sf::st_sfc(sq(0, 0, 100, 100), sq(100.0000004, 0, 200, 100), sq(200, 0, 300, 100), crs = CRS)
hits3 <- sf::st_intersects(so, pa3)
is_p2 <- function(x) length(x) == 1L && isTRUE(all.equal(as.numeric(sf::st_bbox(x)), c(100, 0, 200, 100)))
is_s2 <- function(y) isTRUE(all.equal(as.numeric(sf::st_bbox(y)), c(150, 0, 300, 100)))
off_grid <- function(x) sf::st_bbox(x)[["xmin"]] != 100
needs_snap <- function(x, y) {
  if (length(x) > 1L && is_s2(y)) stop("TopologyException: Ring edge missing")
  if (is_p2(x) && is_s2(y) && off_grid(x)) stop("TopologyException: Ring edge missing")
  sf::st_intersection(x, y)
}
r <- soil_overlap_pairs(pa3, so, hits3, intersect = needs_snap)
stopifnot(
  setequal(as_key(r$pairs), expected),
  nrow(r$failed) == 0L,
  r$stats[["polygons_retried"]] == 1L,
  r$stats[["recovered"]] == 1L,           # parcel 3 x soil 2
  r$stats[["recovered_repaired"]] == 1L   # parcel 2 x soil 2
)

# --- 4. one pair never computes: reported, the rest intact -----------------
never <- function(x, y) {
  if (length(x) > 1L && is_s2(y)) stop("TopologyException: unable to assign free hole to a shell")
  if (is_p2(x) && is_s2(y)) stop("TopologyException: unable to assign free hole to a shell")
  sf::st_intersection(x, y)
}
r <- soil_overlap_pairs(pa, so, hits, intersect = never)
stopifnot(
  setequal(as_key(r$pairs), c("1 1 10000", "2 1 5000", "3 2 10000")),
  nrow(r$failed) == 1L,
  r$failed$pi == 2L, r$failed$si == 2L,
  grepl("free hole", r$failed$error),
  r$stats[["failed"]] == 1L,
  r$stats[["recovered"]] == 1L
)

# --- 5. a result shorter than its input must not shift onto other parcels --
# Parcel 1 only touches soil B along an edge and st_intersects still reports
# it. Whatever comes back for it (a line, or nothing) has no area, and parcel
# 2's area must stay on parcel 2.
pa5 <- sf::st_sfc(sq(0, 0, 100, 100), sq(100, 0, 200, 100), crs = CRS)
so5 <- sf::st_sfc(sq(100, 0, 300, 100), crs = CRS)
hits5 <- sf::st_intersects(so5, pa5)
stopifnot(identical(as.integer(hits5[[1]]), 1:2))
r <- soil_overlap_pairs(pa5, so5, hits5)
stopifnot(identical(as_key(r$pairs), "2 1 10000"))

# The same case with the empty result dropped outright, which is what sf does
# when an intersection comes back empty.
drops_first <- function(x, y) {
  out <- sf::st_intersection(x, y)
  idx <- attr(out, "idx")
  keep <- as.numeric(sf::st_area(out)) > 0
  out <- out[keep]
  attr(out, "idx") <- idx[keep, , drop = FALSE]
  out
}
r <- soil_overlap_pairs(pa5, so5, hits5, intersect = drops_first)
stopifnot(identical(as_key(r$pairs), "2 1 10000"))

# A result with no idx and the wrong length cannot be matched: that is an
# error for the batch, and the per-parcel retry then gets it right.
no_idx <- function(x, y) {
  out <- drops_first(x, y)
  attr(out, "idx") <- NULL
  out
}
r <- soil_overlap_pairs(pa5, so5, hits5, intersect = no_idx)
stopifnot(identical(as_key(r$pairs), "2 1 10000"), r$stats[["polygons_retried"]] == 1L)

# --- 6. a repair that changes the shape is refused -------------------------
# A sliver 0.0004 m wide collapses to nothing on either grid. The stand-in
# fails once and would succeed on any later call, so the only thing that can
# stop a number coming back is the area check on the repaired shape. The pair
# must be reported as failed, and the intersection must not have been called
# again on a shape that is no longer this parcel.
thin <- sf::st_sfc(sq(0, 0, 0.0004, 100), crs = CRS)
wide <- sf::st_sfc(sq(-10, 0, 10, 100), crs = CRS)
calls <- 0L
fails_once <- function(x, y) {
  calls <<- calls + 1L
  if (calls == 1L) stop("TopologyException: side location conflict")
  sf::st_intersection(x, y)
}
one <- soil_one_overlap(thin, wide, intersect = fails_once)
stopifnot(!is.null(one$error), grepl("side location", one$error), calls == 1L)

# The same stand-in on an ordinary parcel is repaired and gives the right area.
calls <- 0L
one <- soil_one_overlap(pa[2], so[2], intersect = fails_once)
stopifnot(is.null(one$error), isTRUE(one$repaired), abs(one$area - 5000) < 1e-6, calls == 2L)

# --- 7. a real invalid shape goes through without an error escaping --------
bowtie <- sf::st_sfc(sf::st_polygon(list(rbind(c(0, 0), c(100, 100), c(100, 0), c(0, 100), c(0, 0)))), crs = CRS)
r <- soil_overlap_pairs(bowtie, so[1], sf::st_intersects(so[1], sf::st_make_valid(bowtie)))
stopifnot(nrow(r$pairs) + nrow(r$failed) >= 1L)

cat("soilfacts_utils: all checks passed\n")
