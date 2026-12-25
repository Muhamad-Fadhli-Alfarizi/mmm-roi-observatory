#!/usr/bin/env Rscript
# 02_parse_bi_shpr.R
# Mengolah data resmi Bank Indonesia — Survei Harga Properti Residensial (SHPR)
# Triwulan II 2026 dari data-pipeline/raw/bi_shpr/ menjadi docs/data/market_summary.json.
# Melakukan validasi silang antara rasio Tabel 2 (indeks) dan Tabel 3 (% yoy).

suppressPackageStartupMessages({
  library(jsonlite)
  library(readr)
  library(dplyr)
})

args <- commandArgs(trailingOnly = FALSE)
script_path <- sub("--file=", "", grep("--file=", args, value = TRUE))
root_dir <- if (length(script_path) > 0) dirname(dirname(normalizePath(script_path[1]))) else getwd()

raw_dir <- file.path(root_dir, "data-pipeline", "raw", "bi_shpr")
out_path <- file.path(root_dir, "docs", "data", "market_summary.json")
dir.create(dirname(out_path), recursive = TRUE, showWarnings = FALSE)

nasional_csv <- file.path(raw_dir, "bi_shpr_tw2_2026_tabel1_nasional.csv")
jab_csv <- file.path(raw_dir, "bi_shpr_tw2_2026_jabodebek_banten.csv")
kota_csv <- file.path(raw_dir, "bi_shpr_tw2_2026_18kota.csv")
hl_json <- file.path(raw_dir, "bi_shpr_tw2_2026_highlights.json")

nas <- read_csv(nasional_csv, show_col_types = FALSE)
jab <- read_csv(jab_csv, show_col_types = FALSE)
kota <- read_csv(kota_csv, show_col_types = FALSE)
hl <- jsonlite::fromJSON(hl_json, simplifyVector = FALSE)

# Validasi jumlah baris & kelengkapan
stopifnot(nrow(nas) == 22, nrow(jab) == 18, nrow(kota) == 18)

# Validasi silang Tabel 2 vs Tabel 3 untuk Jabodebek-Banten (selisih pembulatan <= 0.12 pp)
jab_yoy_check <- (jab$total_idx[5:18] / jab$total_idx[1:14] - 1) * 100
max_diff_yoy <- max(abs(jab_yoy_check - jab$total_yoy_pct[5:18]))
if (max_diff_yoy > 0.12) {
  stop(sprintf("Ketidaksesuaian validasi silang Tabel 2 vs Tabel 3 Jabodebek-Banten: max_diff=%.3f pp", max_diff_yoy))
}

# Hitung YoY & QtQ nasional dari Tabel 1
nas$total_qtq_pct <- c(NA_real_, round((nas$total[-1] / nas$total[-nrow(nas)] - 1) * 100, 2))
nas$total_yoy_pct <- c(rep(NA_real_, 4), round((nas$total[5:nrow(nas)] / nas$total[1:(nrow(nas) - 4)] - 1) * 100, 2))

# Statistik historis CAGR & volatilitas (jujur dari data SHPR resmi)
calc_cagr_pct <- function(start_val, end_val, n_quarters) {
  years <- n_quarters / 4.0
  ((end_val / start_val)^(1 / years) - 1) * 100
}

jab_cagr_total <- calc_cagr_pct(jab$total_idx[1], jab$total_idx[nrow(jab)], nrow(jab) - 1)
jab_cagr_kecil <- calc_cagr_pct(jab$kecil_idx[1], jab$kecil_idx[nrow(jab)], nrow(jab) - 1)
jab_cagr_menengah <- calc_cagr_pct(jab$menengah_idx[1], jab$menengah_idx[nrow(jab)], nrow(jab) - 1)
jab_cagr_besar <- calc_cagr_pct(jab$besar_idx[1], jab$besar_idx[nrow(jab)], nrow(jab) - 1)
nas_cagr_total <- calc_cagr_pct(nas$total[1], nas$total[nrow(nas)], nrow(nas) - 1)

jab_yoy_vals <- jab$total_yoy_pct[!is.na(jab$total_yoy_pct)]
nas_yoy_vals <- nas$total_yoy_pct[!is.na(nas$total_yoy_pct)]

# Urutkan 18 kota berdasarkan pertumbuhan YoY TW II 2026 menurun
kota_sorted <- kota |> arrange(desc(yoy_pct), desc(total_idx_2026q2))
jab_rank_yoy <- which(kota_sorted$kota == "Jabodebek-Banten")

# Pastikan NA pada seri diubah ke JSON null secara eksplisit
df_to_records <- function(df) {
  lapply(seq_len(nrow(df)), function(i) {
    as.list(df[i, , drop = FALSE])
  })
}

# Gabung indeks nasional & Jabodebek-Banten pada jendela bersama 2022-Q1..2026-Q2
summary_obj <- list(
  metadata = list(
    sumber = "Bank Indonesia — Laporan Survei Harga Properti Residensial (SHPR) Triwulan II 2026",
    url = hl$url,
    lisensi = "Publikasi Resmi Bank Indonesia (penggunaan informasi dengan atribusi)",
    tanggal_pengambilan = hl$tanggal_akses,
    periode = "2021-Q1 – 2026-Q2 (Nasional); 2022-Q1 – 2026-Q2 (Jabodebek-Banten)",
    cakupan_wilayah = "Nasional (18 kota sampel) & agregat Jabodebek-Banten (DKI Jakarta tidak dipisahkan per kota administrasi atau kecamatan)",
    keterbatasan = "Indeks SHPR hanya mencakup harga jual properti residensial di PASAR PRIMER (rumah baru dari pengembang/developer), bukan harga transaksi pasar sekunder atau sewa. Data tahun dasar 2018=100; survei dilakukan face-to-face terhadap pengembang.",
    validasi_silang_tabel2_tabel3_max_diff_pp = round(max_diff_yoy, 3)
  ),
  status_lampiran = "lengkap_pdf_tw2_2026",
  periode_terbaru = "2026-Q2",
  label_periode_terbaru = "Triwulan II 2026",
  tahun_dasar = "2018=100",
  ringkasan_eksekutif = list(
    ihpr_jabodebek_tw2_2026 = jab$total_idx[nrow(jab)],
    ihpr_jabodebek_yoy_pct = jab$total_yoy_pct[nrow(jab)],
    ihpr_jabodebek_qtq_pct = jab$total_qtq_pct[nrow(jab)],
    ihpr_jabodebek_yoy_tw1_pct = jab$total_yoy_pct[nrow(jab) - 1],
    ihpr_jabodebek_qtq_tw1_pct = jab$total_qtq_pct[nrow(jab) - 1],
    peringkat_jabodebek_18kota = jab_rank_yoy,
    ihpr_nasional_tw2_2026 = hl$ihpr_nasional$indeks_tw2_2026,
    ihpr_nasional_yoy_pct = hl$ihpr_nasional$yoy_tw2_2026_pct,
    ihpr_nasional_qtq_pct = hl$ihpr_nasional$qtq_tw2_2026_pct,
    penjualan_primer_yoy_pct = hl$penjualan_primer$yoy_tw2_2026_pct,
    penjualan_primer_qtq_pct = hl$penjualan_primer$qtq_tw2_2026_pct,
    suku_bunga_kpr_bi_pct = hl$kpr_perbankan$suku_bunga_kpr_tw2_2026_pct,
    suku_bunga_kpr_tw1_pct = hl$kpr_perbankan$suku_bunga_kpr_tw1_2026_pct,
    pangsa_kpr_pct = hl$skema_pembelian_konsumen_pct$kpr,
    pertumbuhan_kpr_yoy_pct = hl$kpr_perbankan$pertumbuhan_kpr_yoy_pct
  ),
  statistik_historis = list(
    jabodebek_banten_2022_2026 = list(
      cagr_total_pct = round(jab_cagr_total, 2),
      cagr_kecil_pct = round(jab_cagr_kecil, 2),
      cagr_menengah_pct = round(jab_cagr_menengah, 2),
      cagr_besar_pct = round(jab_cagr_besar, 2),
      yoy_rata_rata_pct = round(mean(jab_yoy_vals), 2),
      yoy_sd_pct = round(sd(jab_yoy_vals), 2),
      yoy_min_pct = round(min(jab_yoy_vals), 2),
      yoy_max_pct = round(max(jab_yoy_vals), 2),
      jumlah_triwulan_indeks = nrow(jab),
      jumlah_triwulan_yoy = length(jab_yoy_vals)
    ),
    nasional_2021_2026 = list(
      cagr_total_pct = round(nas_cagr_total, 2),
      yoy_rata_rata_pct = round(mean(nas_yoy_vals), 2),
      yoy_sd_pct = round(sd(nas_yoy_vals), 2),
      yoy_min_pct = round(min(nas_yoy_vals), 2),
      yoy_max_pct = round(max(nas_yoy_vals), 2),
      jumlah_triwulan_indeks = nrow(nas)
    )
  ),
  seri_nasional = df_to_records(nas),
  seri_jabodebek_banten = df_to_records(jab),
  peringkat_18_kota = df_to_records(kota_sorted),
  penjualan_primer = hl$penjualan_primer,
  pembiayaan_pengembang_pct = hl$pembiayaan_pengembang_pct,
  skema_pembelian_konsumen_pct = hl$skema_pembelian_konsumen_pct,
  kpr_perbankan = hl$kpr_perbankan,
  faktor_penghambat_penjualan_pct = hl$faktor_penghambat_penjualan_pct,
  catatan_metodologi = hl$catatan_metodologi
)

jsonlite::write_json(summary_obj, out_path, auto_unbox = TRUE, null = "null", na = "null", pretty = TRUE)
message(sprintf(
  "BERHASIL: %s | Jabodebek-Banten TW II 2026=%.2f (%.2f%% yoy, CAGR %.2f%%/thn, peringkat #%d/18, max_diff=%.3f pp)",
  out_path,
  summary_obj$ringkasan_eksekutif$ihpr_jabodebek_tw2_2026,
  summary_obj$ringkasan_eksekutif$ihpr_jabodebek_yoy_pct,
  jab_cagr_total,
  jab_rank_yoy,
  max_diff_yoy
))
