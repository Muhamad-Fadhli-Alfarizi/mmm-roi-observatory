#!/usr/bin/env Rscript
# 04_aggregate_user_samples.R
# Memvalidasi dan mengagregasi sampel CSV sah milik pengguna di data/user/
# pada skala 267 KELURAHAN (dan rollup otomatis ke 44 kecamatan & 6 kota/kabupaten DKI).
# PRINSIP UTAMA: Jika belum ada sampel untuk suatu kelurahan/kota, nilai WAJIB null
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
kel_geo_path <- file.path(root_dir, "docs", "data", "kelurahan_jakarta.geojson")
out_path <- file.path(root_dir, "docs", "data", "region_metrics.json")
dir.create(user_dir, recursive = TRUE, showWarnings = FALSE)
today_date <- Sys.Date()

if (!file.exists(kel_geo_path)) {
  stop("docs/data/kelurahan_jakarta.geojson belum ada. Jalankan build_kelurahan_geojson.py terlebih dahulu.")
}

kel_gj <- jsonlite::fromJSON(kel_geo_path, simplifyVector = FALSE)
kel_master <- bind_rows(lapply(kel_gj$features, function(f) {
  p <- f$properties
  data.frame(
    kode_kel = p$kode_kel,
    nama_kel = p$nama_kel,
    kode_kec = p$kode_kec,
    nama_kec = p$nama_kec,
    kode_kota = p$kode_kota,
    wilayah_id = p$wilayah_id,
    nama_kota = p$nama_kota,
    tipe_kota = p$tipe_kota,
    stringsAsFactors = FALSE
  )
}))

kota_master <- kel_master |>
  group_by(wilayah_id, kode_kota, nama_kota, tipe_kota) |>
  summarise(jumlah_kelurahan = n(), .groups = "drop") |>
  arrange(kode_kota)

kec_master <- kel_master |>
  group_by(kode_kec, nama_kec, kode_kota, wilayah_id, nama_kota) |>
  summarise(jumlah_kelurahan = n(), .groups = "drop") |>
  arrange(kode_kec)

valid_kota_ids <- kota_master$wilayah_id
valid_kel_codes <- kel_master$kode_kel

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

# Resolusi kode_kel dari kode_kel langsung ATAU pasangan nama kelurahan + wilayah_id
resolve_kode_kel <- function(df) {
  has_kode <- "kode_kel" %in% names(df)
  has_nama <- "kelurahan" %in% names(df)
  out_kode <- rep(NA_character_, nrow(df))
  if (has_kode) {
    k_clean <- trimws(df$kode_kel)
    ok <- !is.na(k_clean) & (k_clean %in% valid_kel_codes)
    out_kode[ok] <- k_clean[ok]
  }
  if (has_nama) {
    need <- is.na(out_kode) & !is.na(df$kelurahan) & nzchar(trimws(df$kelurahan))
    if (any(need)) {
      lookup_key <- paste0(tolower(trimws(kel_master$wilayah_id)), "|", tolower(trimws(kel_master$nama_kel)))
      row_key <- paste0(tolower(trimws(df$wilayah[need])), "|", tolower(trimws(df$kelurahan[need])))
      idx <- match(row_key, lookup_key)
      out_kode[need] <- kel_master$kode_kel[idx]
    }
  }
  out_kode
}

read_and_validate <- function(path, val_col, min_val, req_extra = character(0)) {
  req_cols <- c("wilayah", val_col, "sumber_url", "tanggal_catat", req_extra)
  fname <- basename(path)
  if (!file.exists(path)) {
    return(list(df = NULL, ditolak = 0L, pesan = paste0(fname, " belum diisi pengguna.")))
  }
  df <- read_csv(path, show_col_types = FALSE, col_types = cols(.default = "c"))
  if (nrow(df) == 0) {
    return(list(df = NULL, ditolak = 0L, pesan = paste0(fname, " kosong.")))
  }
  miss <- setdiff(req_cols, names(df))
  if (length(miss) > 0) stop("Kolom wajib hilang di ", fname, ": ", paste(miss, collapse = ", "))

  df$val_num <- suppressWarnings(as.numeric(df[[val_col]]))
  df$resolved_kel <- resolve_kode_kel(df)
  valid <- (df$wilayah %in% valid_kota_ids) &
    !is.na(df$val_num) & df$val_num > min_val &
    !is.na(df$sumber_url) & nzchar(trimws(df$sumber_url)) &
    validate_iso_date(df$tanggal_catat)

  if ("luas_bangunan_m2" %in% req_extra) {
    df$luas_num <- suppressWarnings(as.numeric(df$luas_bangunan_m2))
    valid <- valid & !is.na(df$luas_num) & df$luas_num >= 10
  }
  if ("njop_bumi_max_idr_m2" %in% req_extra) {
    df$max_num <- suppressWarnings(as.numeric(df$njop_bumi_max_idr_m2))
    valid <- valid & !is.na(df$max_num) & df$max_num >= df$val_num
  }

  good <- df[which(valid), , drop = FALSE]
  if ("luas_bangunan_m2" %in% req_extra) {
    good$per_m2 <- good$val_num / good$luas_num
  }
  n_bad <- as.integer(sum(!valid, na.rm = TRUE))
  list(df = good, ditolak = n_bad, pesan = sprintf("%d baris valid, %d ditolak", nrow(good), n_bad))
}

res_list <- read_and_validate(file.path(user_dir, "listing_samples.csv"), "harga_jual_idr", 1e7, c("luas_bangunan_m2"))
res_rent <- read_and_validate(file.path(user_dir, "rental_samples.csv"), "sewa_tahunan_idr", 1e6, c("luas_bangunan_m2"))
res_njop <- read_and_validate(file.path(user_dir, "njop_wilayah.csv"), "njop_bumi_min_idr_m2", 0, c("njop_bumi_max_idr_m2", "tahun_njop"))

summarise_group <- function(sub_l, sub_r, sub_n) {
  n_l <- if (!is.null(sub_l)) nrow(sub_l) else 0L
  n_r <- if (!is.null(sub_r)) nrow(sub_r) else 0L
  n_n <- if (!is.null(sub_n)) nrow(sub_n) else 0L

  med_harga_m2 <- if (n_l > 0) round(median(sub_l$per_m2), 0) else NULL
  q1_harga_m2  <- if (n_l >= 2) round(as.numeric(quantile(sub_l$per_m2, 0.25)), 0) else NULL
  q3_harga_m2  <- if (n_l >= 2) round(as.numeric(quantile(sub_l$per_m2, 0.75)), 0) else NULL

  med_sewa_m2  <- if (n_r > 0) round(median(sub_r$per_m2), 0) else NULL
  med_sewa_thn <- if (n_r > 0) round(median(sub_r$val_num), 0) else NULL

  gross_yield_pct <- if (!is.null(med_harga_m2) && !is.null(med_sewa_m2) && med_harga_m2 > 0) {
    round((med_sewa_m2 / med_harga_m2) * 100, 2)
  } else NULL

  njop_min <- if (n_n > 0) round(min(sub_n$val_num), 0) else NULL
  njop_max <- if (n_n > 0) round(max(sub_n$max_num), 0) else NULL
  njop_thn <- if (n_n > 0) paste(sort(unique(sub_n$tahun_njop)), collapse = ", ") else NULL

  all_dates <- c(
    if (n_l > 0) sub_l$tanggal_catat else character(0),
    if (n_r > 0) sub_r$tanggal_catat else character(0),
    if (n_n > 0) sub_n$tanggal_catat else character(0)
  )
  latest_date <- if (length(all_dates) > 0) max(all_dates) else NULL
  has_any <- (n_l + n_r + n_n) > 0

  list(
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
    peringkat_keandalan = compute_reliability(n_l + n_r, latest_date)
  )
}

# 1. Agregasi per 267 kelurahan
kelurahan_out <- lapply(seq_len(nrow(kel_master)), function(i) {
  row <- kel_master[i, ]
  kk <- row$kode_kel
  sl <- if (!is.null(res_list$df) && nrow(res_list$df) > 0) res_list$df[!is.na(res_list$df$resolved_kel) & res_list$df$resolved_kel == kk, , drop = FALSE] else NULL
  sr <- if (!is.null(res_rent$df) && nrow(res_rent$df) > 0) res_rent$df[!is.na(res_rent$df$resolved_kel) & res_rent$df$resolved_kel == kk, , drop = FALSE] else NULL
  sn <- if (!is.null(res_njop$df) && nrow(res_njop$df) > 0) res_njop$df[!is.na(res_njop$df$resolved_kel) & res_njop$df$resolved_kel == kk, , drop = FALSE] else NULL
  st <- summarise_group(sl, sr, sn)
  c(list(
    kode_kel = kk,
    nama_kel = row$nama_kel,
    kode_kec = row$kode_kec,
    nama_kec = row$nama_kec,
    kode_kota = row$kode_kota,
    wilayah_id = row$wilayah_id,
    nama_kota = row$nama_kota,
    tipe_kota = row$tipe_kota
  ), st)
})

# 2. Rollup per 6 kota/kabupaten administrasi
kel_has_data <- vapply(kelurahan_out, function(x) x$status_data != "belum_tersedia", logical(1))
kel_wilayah <- vapply(kelurahan_out, function(x) x$wilayah_id, character(1))

kota_out <- lapply(seq_len(nrow(kota_master)), function(i) {
  row <- kota_master[i, ]
  rid <- row$wilayah_id
  sl <- if (!is.null(res_list$df) && nrow(res_list$df) > 0) res_list$df[res_list$df$wilayah == rid, , drop = FALSE] else NULL
  sr <- if (!is.null(res_rent$df) && nrow(res_rent$df) > 0) res_rent$df[res_rent$df$wilayah == rid, , drop = FALSE] else NULL
  sn <- if (!is.null(res_njop$df) && nrow(res_njop$df) > 0) res_njop$df[res_njop$df$wilayah == rid, , drop = FALSE] else NULL
  st <- summarise_group(sl, sr, sn)
  c(list(
    id = rid,
    kode_kota = row$kode_kota,
    nama = row$nama_kota,
    tipe = row$tipe_kota,
    jumlah_kelurahan = row$jumlah_kelurahan,
    kelurahan_terisi = as.integer(sum(kel_has_data & kel_wilayah == rid))
  ), st)
})

kecamatan_out <- lapply(seq_len(nrow(kec_master)), function(i) {
  as.list(kec_master[i, , drop = FALSE])
})

total_samples <- sum(vapply(kota_out, function(w) w$n_listing + w$n_sewa + w$n_njop, integer(1)))

out_obj <- list(
  metadata = list(
    sumber = "Agregasi sampel sah pengguna (data/user/*.csv) — bukan scraping portal",
    url = "https://github.com/Muhamad-Fadhli-Alfarizi/jakarta-property-roi/tree/main/data/templates",
    lisensi = "Data milik pengguna / rujukan publik tercantum di kolom sumber_url",
    tanggal_pengambilan = format(today_date, "%Y-%m-%d"),
    periode = if (total_samples > 0) "Sesuai tanggal_catat pada CSV pengguna" else "Belum ada sampel pengguna",
    cakupan_wilayah = "267 kelurahan, 44 kecamatan, 6 wilayah administrasi Provinsi DKI Jakarta",
    keterbatasan = "Harga transaksi riil dan sewa per kelurahan di DKI Jakarta tidak tersedia sebagai open data gratis; NJOP rinci Bapenda hanya per NOP. Harga listing adalah harga penawaran, bukan harga transaksi final."
  ),
  ringkasan_validasi = list(
    total_sampel_valid = total_samples,
    jumlah_kelurahan_total = nrow(kel_master),
    jumlah_kelurahan_terisi = as.integer(sum(kel_has_data)),
    jumlah_kecamatan_total = nrow(kec_master),
    jumlah_kota_total = nrow(kota_master),
    listing = list(pesan = res_list$pesan, ditolak = res_list$ditolak),
    sewa = list(pesan = res_rent$pesan, ditolak = res_rent$ditolak),
    njop = list(pesan = res_njop$pesan, ditolak = res_njop$ditolak)
  ),
  kota = kota_out,
  wilayah = kota_out,
  kecamatan = kecamatan_out,
  kelurahan = kelurahan_out
)

jsonlite::write_json(out_obj, out_path, auto_unbox = TRUE, null = "null", na = "null", pretty = FALSE)
kb <- round(file.size(out_path) / 1024, 1)
message(sprintf(
  "BERHASIL: %s (%.1f KB | %d kelurahan, %d kecamatan, %d kota | sampel valid=%d)",
  out_path, kb, nrow(kel_master), nrow(kec_master), nrow(kota_master), total_samples
))
