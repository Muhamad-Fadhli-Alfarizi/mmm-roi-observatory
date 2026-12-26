#!/usr/bin/env Rscript
# run_all.R — Orkestrasi penuh data-pipeline Jakarta Asset ROI (Skala 267 Kelurahan)

args <- commandArgs(trailingOnly = FALSE)
script_path <- sub("--file=", "", grep("--file=", args, value = TRUE))
pipe_dir <- if (length(script_path) > 0) dirname(normalizePath(script_path[1])) else file.path(getwd(), "data-pipeline")

rscript <- file.path(R.home("bin"), "Rscript")

message("=== Membangun GeoJSON 267 kelurahan (MIT cahyadsn/wilayah_boundaries) ===")
py_status <- system2("python", args = c(shQuote(file.path(pipe_dir, "build_kelurahan_geojson.py"))))
if (py_status != 0) stop("build_kelurahan_geojson.py gagal")

message("=== Membangun matriks bobot spasial Queen/k-NN 267 kelurahan ===")
sw_status <- system2("python", args = c(shQuote(file.path(pipe_dir, "build_spatial_weights.py"))))
if (sw_status != 0) stop("build_spatial_weights.py gagal")

message("=== Menggabungkan NJOP 2026, banjir, kepadatan, & klaster kelurahan ===")
of_status <- system2("python", args = c(shQuote(file.path(pipe_dir, "build_official_context.py"))))
if (of_status != 0) stop("build_official_context.py gagal")

steps <- c(
  "01_fetch_geojson.R",
  "02_parse_bi_shpr.R",
  "03_fetch_benchmarks.R",
  "04_aggregate_user_samples.R"
)

for (s in steps) {
  message("=== Menjalankan: ", s, " ===")
  status <- system2(rscript, args = c(shQuote(file.path(pipe_dir, s))))
  if (status != 0) stop(sprintf("Langkah pipeline gagal (%s, exit code %d)", s, status))
}

message("=== SELESAI: Semua data JSON & GeoJSON (6 kota, 44 kecamatan, 267 kelurahan) siap ===")
