#!/usr/bin/env Rscript
# run_all.R — Orkestrasi penuh data-pipeline Jakarta Asset ROI

args <- commandArgs(trailingOnly = FALSE)
script_path <- sub("--file=", "", grep("--file=", args, value = TRUE))
pipe_dir <- if (length(script_path) > 0) dirname(normalizePath(script_path[1])) else file.path(getwd(), "data-pipeline")

rscript <- file.path(R.home("bin"), "Rscript")
steps <- c(
  "01_fetch_geojson.R",
  "02_parse_bi_shpr.R",
  "03_fetch_benchmarks.R",
  "04_aggregate_user_samples.R"
)

for (s in steps) {
  message("=== Menjalankan: ", s, " ===")
  status <- system2(rscript, args = c(shQuote(file.path(pipe_dir, s))))
  if (status != 0) {
    stop(sprintf("Langkah pipeline gagal (%s, exit code %d)", s, status))
  }
}

message("=== SELESAI: Semua data JSON siap di docs/data/ ===")
