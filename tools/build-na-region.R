# build-na-region.R -- region polygon for the North America streets basemap cut
# (rebuild-basemap.ps1 -Region NorthAmerica reads tools/na-region.geojson).
#
# Canada + United States (Alaska and Hawaii included), buffered 25 km so the
# streets carry on a little past both borders and the coasts. The outline is
# the `maps` package world database: coarse, but a 25 km buffer swamps its
# error, and it needs no download. Re-run only if the region should change:
#
#   Rscript tools/build-na-region.R
#
# The buffer is cut in a Lambert equal-area projection centred on North
# America, where the antimeridian is just another line and 25 km is 25 km
# (to a few percent, out to Hawaii and the Aleutians). The result comes back
# to lon/lat with +lon_wrap=180 (longitudes 0..360, so the Aleutians sit next
# to Alaska instead of on the far edge of the map) and is then split at 180
# and shifted into [-180, 180] for GeoJSON. Buffering on the sphere (s2) was
# tried first and produced a polygon wrapped the wrong way round the globe.
# Simplified to ~2 km: pmtiles extract only uses the shape to choose tiles.

suppressPackageStartupMessages({ library(sf); library(maps) })
sf_use_s2(FALSE)

args <- commandArgs(trailingOnly = FALSE)
here <- dirname(normalizePath(sub("^--file=", "", args[grep("^--file=", args)])))
out  <- file.path(here, "na-region.geojson")

buffer_m   <- 25000
simplify_m <- 2000
laea <- "+proj=laea +lat_0=50 +lon_0=-100 +datum=WGS84 +units=m +no_defs"

w  <- maps::map("world", regions = c("Canada", "USA"), fill = TRUE, plot = FALSE)
na <- st_make_valid(suppressWarnings(st_set_crs(st_as_sf(w), 4326)))

p <- st_transform(na, laea)
p <- st_union(st_buffer(p, buffer_m))
p <- st_make_valid(st_simplify(p, dTolerance = simplify_m))

reg <- st_transform(p, "+proj=longlat +datum=WGS84 +lon_wrap=180 +no_defs")
reg <- st_wrap_dateline(st_sf(geometry = reg), options = c("WRAPDATELINE=YES"))
reg <- st_set_crs(st_geometry(reg), 4326)
reg <- suppressMessages(st_union(st_make_valid(reg)))
reg <- st_cast(st_sf(name = "canada-us-25km", geometry = reg), "MULTIPOLYGON")

if (file.exists(out)) file.remove(out)
st_write(reg, out, driver = "GeoJSON", quiet = TRUE,
         layer_options = c("COORDINATE_PRECISION=4", "RFC7946=YES"))

bb <- st_bbox(reg)
cat(sprintf("wrote %s (%.0f KB)\n", out, file.size(out) / 1024))
cat(sprintf("bbox  %.2f, %.2f, %.2f, %.2f\n", bb$xmin, bb$ymin, bb$xmax, bb$ymax))
# A part wider than 180 deg would mean a polygon wrapped the wrong way round
# the globe (the antimeridian trap) and would pull Europe and Asia into the cut.
parts <- st_geometry(suppressWarnings(st_cast(reg, "POLYGON")))
widths <- vapply(parts, function(p) { b <- st_bbox(p); b[["xmax"]] - b[["xmin"]] }, 0)
cat(sprintf("parts %d, widest %.1f deg\n", length(parts), max(widths)))
if (max(widths) > 180) stop("a region part spans more than 180 deg of longitude")
