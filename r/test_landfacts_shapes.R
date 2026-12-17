# test_landfacts_shapes.R
#
# Checks for landfacts_shapes.R. Run from the repo root:
#   Rscript r/test_landfacts_shapes.R
# Synthetic shapes only: no Parquet, no rasters, no network.

suppressPackageStartupMessages({ library(sf); library(jsonlite) })
.f <- grep("^--file=", commandArgs(FALSE), value = TRUE)
.d <- if (length(.f)) dirname(sub("^--file=", "", .f[1])) else "r"
source(file.path(.d, "landfacts_shapes.R"))

n_checks <- 0L
check <- function(ok, what) {
  n_checks <<- n_checks + 1L
  if (!isTRUE(ok)) stop("FAILED: ", what, call. = FALSE)
}

sq <- function(x0, y0, w = 0.01, h = 0.01)
  sf::st_polygon(list(rbind(c(x0, y0), c(x0 + w, y0), c(x0 + w, y0 + h), c(x0, y0 + h), c(x0, y0))))
ll <- function(...) sf::st_sfc(..., crs = 4326)

# --- 1. the id: what must change it and what must not -----------------------
a <- ll(sq(-97.5, 49.5))
check(grepl("^[0-9a-f]{12}$", shape_ids(a)), "an id is 12 hex characters")
check(identical(shape_ids(a), shape_ids(ll(sq(-97.5, 49.5)))), "the same coordinates give the same id")
check(identical(shape_ids(a), shape_ids(ll(sq(-97.5 + 1e-12, 49.5 - 1e-12)))),
      "noise in the 12th decimal does not change the id")
check(shape_ids(a) != shape_ids(ll(sq(-97.5 + 2e-7, 49.5))), "a move of 2e-7 degrees (about 1.5 cm) changes the id")
check(shape_ids(a) != shape_ids(ll(sq(-97.5, 49.5, w = 0.0101))), "a wider parcel changes the id")

# The case a bounding-box-and-area test misses: a notch that slides along an
# edge keeps the box, the area and the vertex count.
notch <- function(at) sf::st_polygon(list(rbind(
  c(0, 0), c(at, 0), c(at, 0.001), c(at + 0.001, 0.001), c(at + 0.001, 0), c(0.01, 0),
  c(0.01, 0.01), c(0, 0.01), c(0, 0)) + rep(c(-97.5, 49.5), each = 9)))
n1 <- ll(notch(0.002)); n2 <- ll(notch(0.004))
check(isTRUE(all.equal(as.numeric(sf::st_bbox(n1)), as.numeric(sf::st_bbox(n2)))), "the two notched parcels share a box")
check(abs(as.numeric(sf::st_area(n1)) - as.numeric(sf::st_area(n2))) / as.numeric(sf::st_area(n1)) < 1e-4,
      "the two notched parcels have the same area to 0.01%")
check(shape_ids(n1) != shape_ids(n2), "a notch that slides along an edge changes the id")

# Ring structure counts: a hole is not a second part.
outer <- rbind(c(0, 0), c(4, 0), c(4, 4), c(0, 4), c(0, 0)) * 0.01 + rep(c(-97.5, 49.5), each = 5)
inner <- rbind(c(1, 1), c(1, 2), c(2, 2), c(2, 1), c(1, 1)) * 0.01 + rep(c(-97.5, 49.5), each = 5)
holed <- ll(sf::st_polygon(list(outer, inner)))
parts <- ll(sf::st_multipolygon(list(list(outer), list(inner))))
check(shape_ids(holed) != shape_ids(parts), "a hole and a second part give different ids")

# Several at once, in order, and an empty geometry is NA, not an id.
many <- ll(sq(-97.5, 49.5), sf::st_polygon(), sq(-98, 50))
ids <- shape_ids(many)
check(length(ids) == 3L && is.na(ids[2]) && identical(ids[1], shape_ids(a)) && !is.na(ids[3]),
      "ids come back in order and an empty geometry is NA")
check(identical(shape_ids(ll()), character(0)), "no geometries, no ids")

# --- 2. the record: written, read back, and refused when it should be --------
tmp <- tempfile("shapes"); dir.create(tmp)
rolls <- c("100.000", "200.000", "300.000")
rec <- shape_record(rolls, c("aaaaaaaaaaaa", NA, "cccccccccccc"))
check(identical(names(rec$rolls), c("100.000", "300.000")), "a roll with no id is left out of the record")
p <- file.path(tmp, "A.json"); jsonlite::write_json(rec, p, auto_unbox = TRUE)
back <- read_shape_record(p)
check(identical(back, c("100.000" = "aaaaaaaaaaaa", "300.000" = "cccccccccccc")), "the record reads back as written")
check(is.null(read_shape_record(file.path(tmp, "missing.json"))), "no file reads as no record")
writeLines("{ not json", file.path(tmp, "bad.json"))
check(is.null(suppressMessages(read_shape_record(file.path(tmp, "bad.json")))), "a file that will not parse reads as no record")
other <- rec; other$`_meta`$version <- SHAPE_VERSION + 1L
jsonlite::write_json(other, file.path(tmp, "v2.json"), auto_unbox = TRUE)
check(is.null(suppressMessages(read_shape_record(file.path(tmp, "v2.json")))), "another version of the id rule reads as no record")
jsonlite::write_json(shape_record(character(0), character(0)), file.path(tmp, "empty.json"), auto_unbox = TRUE)
check(length(read_shape_record(file.path(tmp, "empty.json"))) == 0L && !is.null(read_shape_record(file.path(tmp, "empty.json"))),
      "an empty record is a record with nothing in it, not a missing one")
# The same parcels give the same bytes, so an unchanged municipality is no diff.
p2 <- file.path(tmp, "A2.json"); jsonlite::write_json(shape_record(rolls, c("aaaaaaaaaaaa", NA, "cccccccccccc")), p2, auto_unbox = TRUE)
check(identical(readBin(p, "raw", 1e5), readBin(p2, "raw", 1e5)), "the record has no timestamp: same parcels, same bytes")

# --- 3. the plan -------------------------------------------------------------
now_rolls <- c("100.000", "200.000", "300.000", "400.000", "500.000")
now_ids   <- c("aaaaaaaaaaaa", "bbbbbbbbbbbb", "cccccccccccc", "dddddddddddd", NA)
old_rolls <- c("100.000", "200.000", "300.000", "500.000", "900.000")
old_ids   <- c("100.000" = "aaaaaaaaaaaa", "200.000" = "xxxxxxxxxxxx", "500.000" = "eeeeeeeeeeee")
st <- slow_plan(now_rolls, now_ids, old_rolls, old_ids)
check(identical(st, c("carry", "reshaped", "unrecorded", "new", "reshaped")),
      "same id carries; another id is reshaped; no id on record is unrecorded; not in the shard is new; no id now is reshaped")
check(all(slow_plan(now_rolls, now_ids, old_rolls, NULL) == c("unrecorded", "unrecorded", "unrecorded", "new", "unrecorded")),
      "no record at all: nothing is carried")
check(all(slow_plan(now_rolls, now_ids, character(0), NULL) == "new"), "no shard at all: every parcel is new")
# A record that survived its shard must not vouch for a roll the shard lacks.
check(slow_plan("400.000", "dddddddddddd", old_rolls, c("400.000" = "dddddddddddd")) == "new",
      "a roll on record but missing from the shard is new, not carried")
check(identical(slow_plan(character(0), character(0), old_rolls, old_ids), character(0)), "no parcels, no plan")

# --- 4. the groups -----------------------------------------------------------
xy <- cbind(x = c(100, 200, 4900, 5100, 26000), y = c(100, 300, 4900, 100, 26000))
g <- slow_groups(xy, n_all = 1000)
check(identical(g, c(1L, 1L, 1L, 2L, 3L)), "parcels in one 5 km cell share a group; others get their own")
check(identical(slow_groups(xy, n_all = 12), rep(1L, 5)), "at 40% of the municipality or more, one group")
check(identical(slow_groups(xy, n_all = 1000, max_groups = 2L), rep(1L, 5)), "more groups than the cap, one group")
check(identical(slow_groups(xy[0, , drop = FALSE], n_all = 10), integer(0)), "nothing to read, no groups")
far <- cbind(x = seq(0, by = 6000, length.out = 41), y = 0)
check(length(unique(slow_groups(far, n_all = 5000))) == 1L, "41 scattered parcels pass the cap of 40 and are read whole")
check(length(unique(slow_groups(far[1:40, ], n_all = 5000))) == 40L, "40 scattered parcels are 40 groups")

ctr <- shape_centres(ll(sq(-97.5, 49.5), sq(-97.5, 49.6)))
check(is.matrix(ctr) && all(dim(ctr) == c(2L, 2L)) && abs((ctr[2, 2] - ctr[1, 2]) - 11120) < 60,
      "centres are in metres: 0.1 degree of latitude is about 11.1 km")
# A bow-tie is invalid, and its centre still comes back.
bow <- ll(sf::st_polygon(list(rbind(c(-97.5, 49.5), c(-97.49, 49.51), c(-97.49, 49.5), c(-97.5, 49.51), c(-97.5, 49.5)))))
check(all(is.finite(shape_centres(bow))), "an invalid shape still has a centre")

# --- 5. complete or not ------------------------------------------------------
rel <- list(list(rel = 5.9, z = c(345, 351), slp = 0.63), list(rel = NA, z = c(NA, NA), slp = NA),
            list(rel = 2, z = c(300, 302), slp = 0.1), list(rel = 2, z = c(300, 302), slp = 0.1),
            list(rel = 2L, z = c(300L, 302L), slp = 0L), list(rel = 2, z = 300, slp = 0.1),
            list(rel = NaN, z = c(300, 302), slp = 0.1))
wet <- list(list(wet = 0.19, wc = "1"), list(wet = NA, wc = ""), list(wet = 0, wc = ""), list(wet = NA, wc = ""),
            list(wet = 0L, wc = ""), list(wet = 0, wc = ""), list(wet = 0, wc = ""))
wat <- list(list(gsw = 0, gsi = 0), list(gsw = NA, gsi = NA), list(gsw = NA, gsi = 0), list(gsw = 0, gsi = 0),
            list(gsw = 0L, gsi = 0L), list(gsw = 0, gsi = 0), list(gsw = 0, gsi = 0))
check(identical(slow_complete(rel, wet, wat), c(TRUE, FALSE, FALSE, FALSE, TRUE, FALSE, FALSE)),
      "complete means every figure is a finite number: one blank, a short z or a NaN is not complete")
check(identical(slow_complete(list(), list(), list()), logical(0)), "no parcels, nothing to judge")

# A carried parcel with a blank figure is read again, whatever the record says;
# every other state is left as planned.
check(identical(slow_recheck(c("carry", "carry", "new", "reshaped", "unrecorded", "full"),
                             c(TRUE, FALSE, FALSE, FALSE, FALSE, FALSE)),
                c("carry", "unrecorded", "new", "reshaped", "unrecorded", "full")),
      "a carried parcel with a blank figure is read again; the other states stand")
check(identical(slow_recheck(character(0), logical(0)), character(0)), "no parcels, nothing to recheck")

cat(sprintf("landfacts_shapes: all %d checks passed\n", n_checks))
