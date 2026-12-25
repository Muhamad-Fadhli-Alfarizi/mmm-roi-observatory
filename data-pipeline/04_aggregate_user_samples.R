#!/usr/bin/env Rscript
# 04_aggregate_user_samples.R
# Memvalidasi dan mengagregasi sampel CSV sah milik pengguna di data/user/:
#   - listing_samples.csv (harga jual properti)
#   - rental_samples.csv  (harga sewa tahunan)
#   - njop_wilayah.csv    (ringkasan NJOP bumi resmi Bapenda)
# PRINSIP UTAMA: Bila tidak ada sampel untuk suatu wilayah, nilai WAJIB null
# dengan status "belum_tersedia" — DILARANG mengisi angka tiruan.

suppressPackageStartupMessages({
  library(jsonlite)
  library(readr)
  library(dplyr)
})

args <- commandArgs(trailingOnly = FALSE)
script_path <- sub("--file=", "", grep("--file=", args, value = TRUE))
root_dir <- if (length(script_path) > 0) dirname(dirname(normalizePath(script_path[1]))) else getwd()

user_dir <- file.path(root_dir, "data", "user")
out_path <- file.path(root_dir, "docs", "data", "region_metrics.json")
dir.create(user_dir, recursive = TRUE, showWarnings = FALSE)
dir.create(dirname(out_path), recursive = TRUE, showWarnings = FALSE)
today_date <- Sys.Date()

regions <- data.frame(
  id = c("jkt_pusat", "jkt_selatan", "jkt_barat", "jkt_timur", "jkt_utara", "kep_seribu"),
  nama = c("Jakarta Pusat", "Jakarta Selatan", "Jakarta Barat", "Jakarta Timur", "Jakarta Utara", "Kepulauan Seribu"),
  tipe = c("Kota Administrasi", "Kota Administrasi", "Kota Administrasi", "Kota Administrasi", "Kota Administrasi", "Kabupaten Administrasi"),
  stringsAsFactors = FALSE
)

valid_ids <- regions$id

validate_iso_date <- function(x) {
  d <- suppressWarnings(as.Date(as.character(x), format = "%Y-%m-%d"))
  !is.na(d) & d <= (Sys.Date() + 1)
}

compute_reliability <- function(n_total, latest_date_str) {
  if (is.na(n_total) || n_total <= 0 || is.null(latest_date_str) || !nzchar(latest_date_str)) {
    return("Rendah")
  }
  age_days <- as.numeric(difftime(today_date, as.Date(latest_date_str), units = "days"))
  if (n_total >= 20 && age_days <= 90) return("Tinggi")
  if (n_total >= 5 && age_days <= 180) return("Sedang")
  return("Rendah")
}

read_and_validate_listings <- function(path) {
  req_cols <- c("id_sampel", "wilayah", "jenis_properti", "harga_jual_idr", "luas_bangunan_m2", "sumber_nama", "sumber_url", "tanggal_catat")
  if (!file.exists(path)) return(list(df = NULL, ditolak = 0L, pesan = "File listing_samples.csv belum diisi pengguna."))
  df <- read_csv(path, show_col_types = FALSE, col_types = cols(.default = "c"))
  if (nrow(df) == 0) return(list(df = NULL, ditolak = 0L, pesan = "File listing_samples.csv kosong."))
  miss <- setdiff(req_cols, names(df))
  if (length(miss) > 0) stop("Kolom wajib hilang di listing_samples.csv: ", paste(miss, collapse = ", "))

  df$harga_jual_idr <- suppressWarnings(as.numeric(df$harga_jual_idr))
  df$luas_bangunan_m2 <- suppressWarnings(as.numeric(df$luas_bangunan_m2))
  df$luas_tanah_m2 <- if ("luas_tanah_m2" %in% names(df)) suppressWarnings(as.numeric(df$luas_tanah_m2)) else NA_real_
  valid <- (df$wilayah %in% valid_ids) &
    !is.na(df$harga_jual_idr) & df$harga_jual_idr > 1e7 &
    !is.na(df$luas_bangunan_m2) & df$luas_bangunan_m2 >= 10 &
    !is.na(df$sumber_url) & nzchar(trimws(df$sumber_url)) &
    validate_iso_date(df$tanggal_catat)
  n_bad <- sum(!valid, na.rm = TRUE)
  good <- df[which(valid), , drop = FALSE]
  good$harga_per_m2 <- good$harga_jual_idr / good$luas_bangunan_m2
  list(df = good, ditolak = as.integer(n_bad), pesan = sprintf("%d baris valid, %d ditolak", nrow(good), n_bad))
}

read_and_validate_rentals <- function(path) {
  req_cols <- c("id_sampel", "wilayah", "jenis_properti", "sewa_tahunan_idr", "luas_bangunan_m2", "sumber_nama", "sumber_url", "tanggal_catat")
  if (!file.exists(path)) return(list(df = NULL, ditolak = 0L, pesan = "File rental_samples.csv belum diisi pengguna."))
  df <- read_csv(path, show_col_types = FALSE, col_types = cols(.default = "c"))
  if (nrow(df) == 0) return(list(df = NULL, ditolak = 0L, pesan = "File rental_samples.csv kosong."))
  miss <- setdiff(req_cols, names(df))
  if (length(miss) > 0) stop("Kolom wajib hilang di rental_samples.csv: ", paste(miss, collapse = ", "))

  df$sewa_tahunan_idr <- suppressWarnings(as.numeric(df$sewa_tahunan_idr))
  df$luas_bangunan_m2 <- suppressWarnings(as.numeric(df$luas_bangunan_m2))
  valid <- (df$wilayah %in% valid_ids) &
    !is.na(df$sewa_tahunan_idr) & df$sewa_tahunan_idr > 1e6 &
    !is.na(df$luas_bangunan_m2) & df$luas_bangunan_m2 >= 10 &
    !is.na(df$sumber_url) & nzchar(trimws(df$sumber_url)) &
    validate_iso_date(df$tanggal_catat)
  n_bad <- sum(!valid, na.rm = TRUE)
  good <- df[which(valid), , drop = FALSE]
  good$sewa_per_m2_thn <- good$sewa_tahunan_idr / good$luas_bangunan_m2
  list(df = good, ditolak = as.integer(n_bad), pesan = sprintf("%d baris valid, %d ditolak", nrow(good), n_bad))
}

read_and_validate_njop <- function(path) {
  req_cols <- c("wilayah", "njop_bumi_min_idr_m2", "njop_bumi_max_idr_m2", "tahun_njop", "sumber_resmi", "sumber_url", "tanggal_catat")
  if (!file.exists(path)) return(list(df = NULL, ditolak = 0L, pesan = "File njop_wilayah.csv belum diisi pengguna."))
  df <- read_csv(path, show_col_types = FALSE, col_types = cols(.default = "c"))
  if (nrow(df) == 0) return(list(df = NULL, ditolak = 0L, pesan = "File njop_wilayah.csv kosong."))
  miss <- setdiff(req_cols, names(df))
  if (length(miss) > 0) stop("Kolom wajib hilang di njop_wilayah.csv: ", paste(miss, collapse = ", "))

  df$njop_bumi_min_idr_m2 <- suppressWarnings(as.numeric(df$njop_bumi_min_idr_m2))
  df$njop_bumi_max_idr_m2 <- suppressWarnings(as.numeric(df$njop_bumi_max_idr_m2))
  valid <- (df$wilayah %in% valid_ids) &
    !is.na(df$njop_bumi_min_idr_m2) & df$njop_bumi_min_idr_m2 > 0 &
    !is.na(df$njop_bumi_max_idr_m2) & df$njop_bumi_max_idr_m2 >= df$njop_bumi_min_idr_m2 &
    !is.na(df$sumber_url) & nzchar(trimws(df$sumber_url)) &
    validate_iso_date(df$tanggal_catat)
  n_bad <- sum(!valid, na.rm = TRUE)
  good <- df[which(valid), , drop = FALSE]
  list(df = good, ditolak = as.integer(n_bad), pesan = sprintf("%d baris valid, %d ditolak", nrow(good), n_bad))
}

res_list <- read_and_validate_listings(file.path(user_dir, "listing_samples.csv"))
res_rent <- read_and_validate_rentals(file.path(user_dir, "rental_samples.csv"))
res_njop <- read_and_validate_njop(file.path(user_dir, "njop_wilayah.csv"))

wilayah_out <- lapply(seq_len(nrow(regions)), function(i) {
  rid <- regions$id[i]
  sub_l <- if (!is.null(res_list$df) && nrow(res_list$df) > 0) res_list$df[res_list$df$wilayah == rid, , drop = FALSE] else NULL
  sub_r <- if (!is.null(res_rent$df) && nrow(res_rent$df) > 0) res_rent$df[res_rent$df$wilayah == rid, , drop = FALSE] else NULL
  sub_n <- if (!is.null(res_njop$df) && nrow(res_njop$df) > 0) res_njop$df[res_njop$df$wilayah == rid, , drop = FALSE] else NULL

  n_l <- if (!is.null(sub_l)) nrow(sub_l) else 0L
  n_r <- if (!is.null(sub_r)) nrow(sub_r) else 0L
  n_n <- if (!is.null(sub_n)) nrow(sub_n) else 0L

  med_harga_m2 <- if (n_l > 0) round(median(sub_l$harga_per_m2), 0) else NULL
  q1_harga_m2  <- if (n_l >= 2) round(as.numeric(quantile(sub_l$harga_per_m2, 0.25)), 0) else NULL
  q3_harga_m2  <- if (n_l >= 2) round(as.numeric(quantile(sub_l$harga_per_m2, 0.75)), 0) else NULL

  med_sewa_m2  <- if (n_r > 0) round(median(sub_r$sewa_per_m2_thn), 0) else NULL
  med_sewa_thn <- if (n_r > 0) round(median(sub_r$sewa_tahunan_idr), 0) else NULL

  gross_yield_pct <- if (!is.null(med_harga_m2) && !is.null(med_sewa_m2) && med_harga_m2 > 0) {
    round((med_sewa_m2 / med_harga_m2) * 100, 2)
  } else NULL

  njop_min <- if (n_n > 0) round(min(sub_n$njop_bumi_min_idr_m2), 0) else NULL
  njop_max <- if (n_n > 0) round(max(sub_n$njop_bumi_max_idr_m2), 0) else NULL
  njop_thn <- if (n_n > 0) paste(sort(unique(sub_n$tahun_njop)), collapse = ", ") else NULL

  all_dates <- c(
    if (n_l > 0) sub_l$tanggal_catat else character(0),
    if (n_r > 0) sub_r$tanggal_catat else character(0),
    if (n_n > 0) sub_n$tanggal_catat else character(0)
  )
  latest_date <- if (length(all_dates) > 0) max(all_dates) else NULL

  has_any <- (n_l + n_r + n_n) > 0
  rel_tier <- compute_reliability(n_l + n_r, latest_date)

  list(
    id = rid,
    nama = regions$nama[i],
    tipe = regions$tipe[i],
    status_data = if (has_any) "tersedia_sampel_pengguna" else "belum_tersedia",
    n_listing = n_l,
    n_sewa = n_r,
    n_njop = n_n,
    median_harga_m2_idr = med_harga_m2,
    iqr_harga_m2_q1_idr = q1_harga_m2,
    iqr_harga_m2_q3_idr = q3_harga_m2,
    median_sewa_m2_thn_idr = med_sewa_m2,
    median_sewa_tahunan_idr = med_sewa_thn,
    gross_yield_pct = gross_yield_pct,
    njop_bumi_min_m2_idr = njop_min,
    njop_bumi_max_m2_idr = njop_max,
    tahun_njop = njop_thn,
    tanggal_update_terbaru = latest_date,
    peringkat_keandalan = rel_tier,
    catatan_sumber = if (has_any) {
      "Dihitung dari sampel CSV sah yang diisi pengguna di data/user/ (harga listing bukan harga transaksi final)."
    } else {
      "Data terbuka per wilayah administrasi belum tersedia. Isi template CSV di data/templates/ lalu salin ke data/user/ dan jalankan ulang pipeline."
    }
  )
})

total_samples <- sum(vapply(wilayah_out, function(w) w$n_listing + w$n_sewa + w$n_njop, integer(1)))

out_obj <- list(
  metadata = list(
    sumber = "Agregasi sampel lapangan pengguna (data/user/*.csv) — bukan scraping portal",
    url = "https://github.com/Muhamad-Fadhli-Alfarizi/mmm-roi-observatory/tree/main/data/templates",
    lisensi = "Data milik pengguna / rujukan publik tercantum di kolom sumber_url",
    tanggal_pengambilan = format(today_date, "%Y-%m-%d"),
    periode = if (total_samples > 0) "Sesuai tanggal_catat pada CSV pengguna" else "Belum ada sampel pengguna",
    cakupan_wilayah = "6 wilayah administrasi Provinsi DKI Jakarta",
    keterbatasan = "Harga transaksi riil dan sewa per kecamatan di DKI Jakarta tidak tersedia sebagai open data gratis; NJOP rinci Bapenda hanya per NOP. Harga listing adalah harga penawaran, bukan harga transaksi final."
  ),
  ringkasan_validasi = list(
    total_sampel_valid = total_samples,
    listing = list(pesan = res_list$pesan, ditolak = res_list$ditolak),
    sewa = list(pesan = res_rent$pesan, ditolak = res_rent$ditolak),
    njop = list(pesan = res_njop$pesan, ditolak = res_njop$ditolak)
  ),
  wilayah = wilayah_out
)

jsonlite::write_json(out_obj, out_path, auto_unbox = TRUE, null = "null", na = "null", pretty = TRUE)
message(sprintf("BERHASIL: %s (total sampel valid=%d; 6 wilayah DKI Jakarta)", out_path, total_samples))
