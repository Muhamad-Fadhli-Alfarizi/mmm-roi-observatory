#!/usr/bin/env Rscript
# 01_fetch_geojson.R
# Mengambil batas wilayah resmi terbuka ADM2 Indonesia dari geoBoundaries (CC BY 3.0 IGO),
# menyaring tepat 6 wilayah administrasi Provinsi DKI Jakarta, menyederhanakan koordinat
# agar ringan untuk GitHub Pages, dan menulis docs/data/regions_jakarta.geojson.

suppressPackageStartupMessages({
  library(jsonlite)
  library(curl)
  library(stringr)
})

args <- commandArgs(trailingOnly = FALSE)
script_path <- sub("--file=", "", grep("--file=", args, value = TRUE))
root_dir <- if (length(script_path) > 0) dirname(dirname(normalizePath(script_path[1]))) else getwd()

raw_geojson_path <- file.path(root_dir, "data-pipeline", "raw", "geojson", "geoBoundaries-IDN-ADM2.geojson")
out_geojson_path <- file.path(root_dir, "docs", "data", "regions_jakarta.geojson")
dir.create(dirname(raw_geojson_path), recursive = TRUE, showWarnings = FALSE)
dir.create(dirname(out_geojson_path), recursive = TRUE, showWarnings = FALSE)

meta_url <- "https://www.geoboundaries.org/api/current/gbOpen/IDN/ADM2/"

# Download cached raw geoBoundaries ADM2 if missing
if (!file.exists(raw_geojson_path) || file.size(raw_geojson_path) < 100000) {
  message("Mengunduh metadata geoBoundaries IDN ADM2...")
  meta_raw <- rawToChar(curl::curl_fetch_memory(meta_url)$content)
  meta <- jsonlite::fromJSON(meta_raw, simplifyVector = TRUE)
  dl_url <- meta$gjDownloadURL
  if (is.null(dl_url) || !nzchar(dl_url)) {
    stop("URL unduhan geoBoundaries ADM2 tidak ditemukan di respons API.")
  }
  message("Mengunduh GeoJSON ADM2 dari: ", dl_url)
  curl::curl_download(dl_url, destfile = raw_geojson_path)
  writeLines(jsonlite::toJSON(meta, auto_unbox = TRUE, pretty = TRUE),
             file.path(dirname(raw_geojson_path), "geoBoundaries-IDN-ADM2-meta.json"))
}

meta_cache_path <- file.path(dirname(raw_geojson_path), "geoBoundaries-IDN-ADM2-meta.json")
gb_meta <- if (file.exists(meta_cache_path)) jsonlite::fromJSON(meta_cache_path) else list(
  boundaryLicense = "Creative Commons Attribution 3.0 Intergovernmental Organisations (CC BY 3.0 IGO)",
  boundaryYearRepresented = 2020,
  gjDownloadURL = "https://www.geoboundaries.org/api/current/gbOpen/IDN/ADM2/"
)

# Read GeoJSON without simplifying nested coordinate arrays prematurely
gj <- jsonlite::fromJSON(raw_geojson_path, simplifyVector = FALSE)

# Mapping canonical 6 wilayah administrasi DKI Jakarta
target_map <- list(
  jkt_pusat   = list(nama = "Jakarta Pusat",    tipe = "Kota Administrasi",   patterns = c("jakarta pusat", "kota adm. jakarta pusat", "central jakarta")),
  jkt_selatan = list(nama = "Jakarta Selatan",  tipe = "Kota Administrasi",   patterns = c("jakarta selatan", "kota adm. jakarta selatan", "south jakarta")),
  jkt_barat   = list(nama = "Jakarta Barat",    tipe = "Kota Administrasi",   patterns = c("jakarta barat", "kota adm. jakarta barat", "west jakarta")),
  jkt_timur   = list(nama = "Jakarta Timur",    tipe = "Kota Administrasi",   patterns = c("jakarta timur", "kota adm. jakarta timur", "east jakarta")),
  jkt_utara   = list(nama = "Jakarta Utara",    tipe = "Kota Administrasi",   patterns = c("jakarta utara", "kota adm. jakarta utara", "north jakarta")),
  kep_seribu  = list(nama = "Kepulauan Seribu", tipe = "Kabupaten Administrasi", patterns = c("kepulauan seribu", "kep. seribu", "thousand islands"))
)

match_region_id <- function(name_raw) {
  nm <- tolower(str_squish(name_raw %||% ""))
  for (rid in names(target_map)) {
    pats <- target_map[[rid]]$patterns
    if (any(vapply(pats, function(p) grepl(p, nm, fixed = TRUE), logical(1)))) {
      return(rid)
    }
  }
  return(NA_character_)
}

`%||%` <- function(a, b) if (is.null(a)) b else a

# Recursive thinning + rounding helper for lightweight static GeoJSON
simplify_ring <- function(ring, step = 1, digits = 4) {
  n <- length(ring)
  if (n <= 4) {
    return(lapply(ring, function(pt) list(round(as.numeric(pt[[1]]), digits), round(as.numeric(pt[[2]]), digits))))
  }
  idx <- unique(c(seq(1, n, by = step), n))
  pts <- lapply(idx, function(i) list(round(as.numeric(ring[[i]][[1]]), digits), round(as.numeric(ring[[i]][[2]]), digits)))
  # Deduplicate consecutive identical points
  dedup <- list(pts[[1]])
  for (k in 2:length(pts)) {
    prev <- dedup[[length(dedup)]]
    curr <- pts[[k]]
    if (prev[[1]] != curr[[1]] || prev[[2]] != curr[[2]]) {
      dedup[[length(dedup) + 1]] <- curr
    }
  }
  # Ensure closed ring
  first_pt <- dedup[[1]]
  last_pt <- dedup[[length(dedup)]]
  if (first_pt[[1]] != last_pt[[1]] || first_pt[[2]] != last_pt[[2]]) {
    dedup[[length(dedup) + 1]] <- first_pt
  }
  if (length(dedup) < 4) return(NULL)
  dedup
}

ring_area_approx <- function(ring) {
  if (length(ring) < 4) return(0)
  xs <- vapply(ring, function(p) as.numeric(p[[1]]), numeric(1))
  ys <- vapply(ring, function(p) as.numeric(p[[2]]), numeric(1))
  abs(sum(xs[-length(xs)] * ys[-1] - xs[-1] * ys[-length(ys)])) / 2
}

simplify_geometry <- function(geom, is_kep_seribu = FALSE) {
  gtype <- geom$type
  # Thinning adaptif agar ukuran file ringan (~<120 KB) namun batas kota tetap akurat
  if (gtype == "Polygon") {
    rings_out <- list()
    for (r_idx in seq_along(geom$coordinates)) {
      ring <- geom$coordinates[[r_idx]]
      step <- max(1L, as.integer(floor(length(ring) / 110)))
      sr <- simplify_ring(ring, step = step, digits = 4)
      if (!is.null(sr)) rings_out[[length(rings_out) + 1]] <- sr
    }
    return(list(type = "Polygon", coordinates = rings_out))
  } else if (gtype == "MultiPolygon") {
    # Hitung luas setiap poligon dan ambil poligon utama (untuk Kep. Seribu, simpan pulau terbesar)
    polys <- geom$coordinates
    areas <- vapply(polys, function(poly) ring_area_approx(poly[[1]]), numeric(1))
    min_area <- if (is_kep_seribu) 1.5e-5 else 1e-4
    keep_idx <- which(areas >= min_area)
    if (length(keep_idx) == 0) keep_idx <- which.max(areas)
    # Batasi pulau sangat kecil di Kep. Seribu agar tetap rapi (top 18 pulau terbesar)
    if (is_kep_seribu && length(keep_idx) > 18) {
      ord <- order(areas[keep_idx], decreasing = TRUE)[1:18]
      keep_idx <- keep_idx[ord]
    }
    polys_out <- list()
    for (pi in keep_idx) {
      poly <- polys[[pi]]
      outer <- poly[[1]]
      step <- if (is_kep_seribu) max(1L, as.integer(floor(length(outer) / 28))) else max(1L, as.integer(floor(length(outer) / 110)))
      sr_outer <- simplify_ring(outer, step = step, digits = 4)
      if (is.null(sr_outer)) next
      rings_out <- list(sr_outer)
      if (length(poly) > 1 && !is_kep_seribu) {
        for (h_idx in 2:length(poly)) {
          hole <- poly[[h_idx]]
          if (ring_area_approx(hole) >= 1e-5) {
            sh <- simplify_ring(hole, step = max(1L, as.integer(floor(length(hole) / 40))), digits = 4)
            if (!is.null(sh)) rings_out[[length(rings_out) + 1]] <- sh
          }
        }
      }
      polys_out[[length(polys_out) + 1]] <- rings_out
    }
    if (length(polys_out) == 1) {
      return(list(type = "Polygon", coordinates = polys_out[[1]]))
    }
    return(list(type = "MultiPolygon", coordinates = polys_out))
  }
  stop("Tipe geometri tidak didukung: ", gtype)
}

compute_bbox <- function(geom) {
  xs <- numeric(0); ys <- numeric(0)
  collect <- function(coords) {
    if (is.numeric(coords[[1]])) {
      xs <<- c(xs, as.numeric(coords[[1]]))
      ys <<- c(ys, as.numeric(coords[[2]]))
    } else {
      for (el in coords) collect(el)
    }
  }
  collect(geom$coordinates)
  c(round(min(xs), 4), round(min(ys), 4), round(max(xs), 4), round(max(ys), 4))
}

selected <- list()
for (feat in gj$features) {
  props <- feat$properties
  shape_name <- props$shapeName %||% ""
  rid <- match_region_id(shape_name)
  if (!is.na(rid)) {
    is_kep <- (rid == "kep_seribu")
    sgeom <- simplify_geometry(feat$geometry, is_kep_seribu = is_kep)
    bb <- compute_bbox(sgeom)
    selected[[rid]] <- list(
      type = "Feature",
      properties = list(
        id = rid,
        nama = target_map[[rid]]$nama,
        tipe = target_map[[rid]]$tipe,
        shapeName_asli = shape_name,
        shapeID = props$shapeID %||% "",
        bbox = bb
      ),
      geometry = sgeom
    )
  }
}

expected_ids <- names(target_map)
missing_ids <- setdiff(expected_ids, names(selected))
if (length(missing_ids) > 0) {
  stop("Wilayah DKI Jakarta tidak ditemukan lengkap di geoBoundaries ADM2: ", paste(missing_ids, collapse = ", "))
}

# Canonical order
features_ordered <- unname(selected[expected_ids])

out_obj <- list(
  type = "FeatureCollection",
  metadata = list(
    sumber = "geoBoundaries (William & Mary geoLab) — Indonesia ADM2",
    url = "https://www.geoboundaries.org/api/current/gbOpen/IDN/ADM2/",
    url_unduhan = gb_meta$gjDownloadURL %||% "",
    lisensi = gb_meta$boundaryLicense %||% "CC BY 3.0 IGO",
    atribusi = "geoBoundaries (www.geoboundaries.org) — CC BY 3.0 IGO",
    tanggal_pengambilan = format(Sys.Date(), "%Y-%m-%d"),
    periode = paste0("Batas wilayah representasi ", gb_meta$boundaryYearRepresented %||% 2020),
    cakupan_wilayah = "6 wilayah administrasi Provinsi DKI Jakarta (Jakarta Pusat, Jakarta Selatan, Jakarta Barat, Jakarta Timur, Jakarta Utara, Kepulauan Seribu)",
    keterbatasan = "Tingkat Kota/Kabupaten Administrasi (ADM2), bukan per kecamatan (ADM3 tidak tersedia di geoBoundaries). Koordinat disederhanakan ke 4 desimal untuk performa web statis."
  ),
  features = features_ordered
)

jsonlite::write_json(out_obj, out_geojson_path, auto_unbox = TRUE, digits = 4, pretty = FALSE)
kb <- round(file.size(out_geojson_path) / 1024, 1)
message(sprintf("BERHASIL: %s (%d wilayah DKI Jakarta, %.1f KB)", out_geojson_path, length(features_ordered), kb))
