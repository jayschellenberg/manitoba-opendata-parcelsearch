# landfacts_shapes.R
#
# Which parcels need their relief, wetland and water figures read again.
# Sourced by build_landfacts.R; tested by test_landfacts_shapes.R.
#
# WHY THIS EXISTS
# ---------------
# build_landfacts.R --crop-only (the monthly refresh) rebuilds the crop fields
# and carries relief, wetland and water from the existing shard, because those
# three read remote rasters and are the slow part. Until 2026-12-17 it carried
# them by roll number alone. A roll whose parcel had been reshaped, split or
# consolidated kept the figures of its old shape, and a new roll stayed blank,
# until somebody ran a full build by hand. About 300 farm-size parcels change
# coordinates in a month (136 of 175,020 between the 2026-11-29 and 2026-12-13
# roll snapshots), so the published set drifted by that much every month.
#
# WHAT IT DOES
# ------------
# Beside every shard the builder keeps a shape record:
#
#   <landfacts>/_shapes/<MUNI_KEY>.json
#     { "_meta": { "version": 1, "decimals": 7 },
#       "rolls": { "69300.000": "3f9a0c21b7de", ... } }
#
# The value is a short id of the parcel's coordinates as they were when its
# relief, wetland and water figures were read. On the next --crop-only run a
# parcel is carried only if its id is unchanged. Anything else is read again:
#
#   new         the roll is not in the existing shard
#   reshaped    the id on record differs from the parcel's id now
#   unrecorded  the roll is in the shard but has no id on record
#
# A roll gets an id on record only when all of its figures came back as
# numbers. A read that failed leaves the figures blank and the roll
# unrecorded, so the next run tries it again without anyone having to notice.
# (No parcel in the 147 built municipalities had a blank figure on 2026-12-17,
# so "blank" can be read as "not yet read".)
#
# THE ID
# ------
# md5 of the parcel's WKB, in WGS84 as the Parquet gives it, with every
# coordinate rounded to SHAPE_DECIMALS (7) decimals of a degree, about 1 cm.
# Any change in the coordinate list changes it: a moved vertex, an added
# vertex, a different ring order. That is deliberately wider than "the shape
# changed". The province's coordinates are byte-stable between snapshots
# (438,184 of 438,406 parcels identical over those two weeks), so a parcel
# that was not edited keeps its id exactly, and reading a parcel again that
# did not need it costs seconds while missing one that did is the fault this
# file exists to remove. A test on bounding box and area was measured and
# rejected: 30 of the 136 changed parcels kept both to the centimetre.
#
# The rounding is there so that noise in the last digits (a PROJ or sf upgrade
# moving the 12th decimal) does not read as every parcel in the province
# having changed. If the id rule itself ever changes, bump SHAPE_VERSION: a
# record with another version is ignored, which means every parcel is read
# again once. That is slow (a full build) but never wrong.
#
# The record sits in the shard folder on purpose, not in build-cache: a shard
# and its record are written together, read together, and copied together
# when a trial build is installed by hand. A record that outlived its shard
# would vouch for figures it knows nothing about.
#
# HOW A PARTIAL READ IS DONE
# --------------------------
# The layer functions crop each remote raster to the extent of the parcels
# they are given. A dozen changed parcels scattered across a municipality
# would crop the whole municipality, which is the slow full-build read. So the
# parcels to read are grouped on a SLOW_CELL_M (5 km) grid and each group is
# read on its own small window. When most of a municipality needs reading
# (SLOW_WHOLE_SHARE), or the groups are many (SLOW_MAX_GROUPS), one read of
# the whole set is cheaper and that is what happens.

SHAPE_DIR        <- "_shapes"
SHAPE_VERSION    <- 1L
SHAPE_DECIMALS   <- 7L      # decimals of a degree kept in the id; about 1 cm
SHAPE_ID_CHARS   <- 12L     # hex characters of the md5 kept (48 bits)
SLOW_CELL_M      <- 5000    # grid for grouping the parcels to read
SLOW_WHOLE_SHARE <- 0.4     # at or above this share of a municipality, read it whole
SLOW_MAX_GROUPS  <- 40L     # above this many groups, read it whole

# One id per geometry of an sfc in lon/lat. NA for an empty geometry.
shape_ids <- function(g) {
  if (!length(g)) return(character(0))
  if (!"bytes" %in% names(formals(tools::md5sum)))
    stop("landfacts_shapes.R needs R 4.5 or newer (tools::md5sum(bytes = ))")
  wkb <- sf::st_as_binary(g, precision = 10^SHAPE_DECIMALS, endian = "little")
  ids <- vapply(wkb, function(b) substr(unname(tools::md5sum(bytes = b)), 1L, SHAPE_ID_CHARS),
                character(1))
  ids[sf::st_is_empty(g)] <- NA_character_
  unname(ids)
}

# What to write beside the shard: only rolls with an id, in the order given.
shape_record <- function(rolls, ids) {
  keep <- !is.na(ids)
  list(`_meta` = list(version = SHAPE_VERSION, decimals = SHAPE_DECIMALS),
       rolls   = as.list(stats::setNames(ids[keep], rolls[keep])))
}

# Named character vector roll -> id, or NULL when there is no usable record
# (no file, a file that will not parse, another version of the id rule).
# NULL means every parcel of the municipality is read again.
read_shape_record <- function(path) {
  if (!file.exists(path)) return(NULL)
  x <- tryCatch(jsonlite::fromJSON(path, simplifyVector = FALSE), error = function(e) NULL)
  if (is.null(x) || !identical(as.integer(x$`_meta`$version), SHAPE_VERSION) ||
      !identical(as.integer(x$`_meta`$decimals), SHAPE_DECIMALS)) {
    message("  shape record ignored (unreadable or another version): ", path)
    return(NULL)
  }
  r <- x$rolls
  if (!length(r)) return(stats::setNames(character(0), character(0)))
  ok <- vapply(r, function(v) is.character(v) && length(v) == 1L && !is.na(v) && nzchar(v), logical(1))
  unlist(r[ok])
}

# Per parcel: "carry", "new", "reshaped" or "unrecorded" (see the header).
#   rolls, ids   the parcels now and their ids
#   old_rolls    the rolls in the existing shard
#   old_ids      read_shape_record() for that shard (may be NULL)
slow_plan <- function(rolls, ids, old_rolls, old_ids) {
  prev <- if (length(old_ids)) unname(old_ids[rolls]) else rep(NA_character_, length(rolls))
  st <- rep("carry", length(rolls))
  st[!is.na(prev) & (is.na(ids) | prev != ids)] <- "reshaped"
  st[is.na(prev)] <- "unrecorded"
  st[!rolls %in% old_rolls] <- "new"
  st
}

# Centre of each geometry's bounding box in metres (Canada Albers), as a
# two-column matrix. Bounding boxes rather than centroids: no GEOS call, so a
# shape that is invalid after projecting cannot fail here.
shape_centres <- function(g) {
  g <- sf::st_transform(g, "ESRI:102001")
  bb <- vapply(g, function(z) as.numeric(sf::st_bbox(z)), numeric(4))
  cbind(x = (bb[1, ] + bb[3, ]) / 2, y = (bb[2, ] + bb[4, ]) / 2)
}

# Group number for each parcel to read. `xy` is shape_centres() of those
# parcels; `n_all` is the number of parcels in the municipality.
slow_groups <- function(xy, n_all, cell = SLOW_CELL_M, whole_share = SLOW_WHOLE_SHARE,
                        max_groups = SLOW_MAX_GROUPS) {
  n <- nrow(xy)
  if (!n) return(integer(0))
  if (n >= whole_share * n_all) return(rep(1L, n))
  k <- paste(floor(xy[, 1] / cell), floor(xy[, 2] / cell))
  g <- match(k, unique(k))
  if (max(g) > max_groups) return(rep(1L, n))
  g
}

# TRUE where a parcel has every relief, wetland and water figure as a number.
#   rel  list of list(rel, z = c(min, max), slp)
#   wet  list of list(wet, wc)
#   wat  list of list(gsw, gsi)
slow_complete <- function(rel, wet, wat) {
  num <- function(v, n = 1L) is.numeric(v) && length(v) == n && all(is.finite(v))
  vapply(seq_along(rel), function(i)
    num(rel[[i]]$rel) && num(rel[[i]]$slp) && num(rel[[i]]$z, 2L) &&
      num(wet[[i]]$wet) && num(wat[[i]]$gsw) && num(wat[[i]]$gsi), logical(1))
}

# The plan again, once the carried figures are in hand: a parcel planned as
# "carry" whose carried figures turn out incomplete is read again instead.
# The builder never records an id for an incomplete parcel, so this only
# bites when a shard and its record have come apart (a shard edited or
# copied in without its _shapes file). Without it the record would vouch for
# a blank for ever, because the plan looks at ids and never at the figures.
#   state     slow_plan()'s answer
#   complete  slow_complete() for the same parcels, after the carry
slow_recheck <- function(state, complete) {
  state[state == "carry" & !complete] <- "unrecorded"
  state
}
