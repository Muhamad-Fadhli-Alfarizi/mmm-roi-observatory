#!/usr/bin/env Rscript
# 03_fetch_benchmarks.R
# Mengambil data pembanding historis 5 tahun nyata (IHSG ^JKSE, Emas GC=F + Kurs IDR=X)
# dari Yahoo Finance API dan menggabungkannya dengan snapshot resmi LPS & Bank Indonesia.
# Tidak pernah mengarang angka jika endpoint gagal diakses.

suppressPackageStartupMessages({
  library(jsonlite)
  library(curl)
})

args <- commandArgs(trailingOnly = FALSE)
script_path <- sub("--file=", "", grep("--file=", args, value = TRUE))
root_dir <- if (length(script_path) > 0) dirname(dirname(normalizePath(script_path[1]))) else getwd()

out_path <- file.path(root_dir, "docs", "data", "benchmarks.json")
dir.create(dirname(out_path), recursive = TRUE, showWarnings = FALSE)
today_str <- format(Sys.Date(), "%Y-%m-%d")

fetch_yahoo_monthly <- function(symbol) {
  enc <- curl::curl_escape(symbol)
  url <- sprintf("https://query1.finance.yahoo.com/v8/finance/chart/%s?range=5y&interval=1mo", enc)
  h <- curl::new_handle()
  curl::handle_setheaders(h, "User-Agent" = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)")
  resp <- curl::curl_fetch_memory(url, handle = h)
  if (resp$status_code != 200) {
    stop(sprintf("Yahoo Finance HTTP %d untuk %s", resp$status_code, symbol))
  }
  js <- jsonlite::fromJSON(rawToChar(resp$content), simplifyVector = TRUE)
  res <- js$chart$result
  ts <- as.numeric(res$timestamp[[1]])
  closes <- as.numeric(res$indicators$quote[[1]]$close[[1]])
  dates <- format(as.POSIXct(ts, origin = "1970-01-01", tz = "UTC"), "%Y-%m")
  df <- data.frame(ym = dates, close = closes, stringsAsFactors = FALSE)
  df <- df[!is.na(df$close) & df$close > 0, ]
  # Ambil observasi terakhir per bulan jika ada duplikat (bar bulan berjalan)
  df <- df[!duplicated(df$ym, fromLast = TRUE), ]
  df
}

calc_series_stats <- function(values, ym_vec) {
  n <- length(values)
  if (n < 12) return(list(cagr_pct = NULL, vol_tahunan_pct = NULL, periode = NULL))
  # Hitung durasi tahun eksak dari selisih bulan pertama -> terakhir
  d1 <- as.Date(paste0(ym_vec[1], "-01"))
  d2 <- as.Date(paste0(ym_vec[n], "-01"))
  years <- as.numeric(difftime(d2, d1, units = "days")) / 365.25
  cagr <- ((values[n] / values[1])^(1 / years) - 1) * 100
  rets <- diff(log(values))
  vol <- sd(rets) * sqrt(12) * 100
  list(
    cagr_pct = round(cagr, 2),
    vol_tahunan_pct = round(vol, 2),
    harga_awal = round(values[1], 2),
    harga_akhir = round(values[n], 2),
    periode = sprintf("%s – %s (%d bulan)", ym_vec[1], ym_vec[n], n),
    jumlah_bulan = n
  )
}

# 1. IHSG (^JKSE)
ihsg_block <- tryCatch({
  df <- fetch_yahoo_monthly("^JKSE")
  st <- calc_series_stats(df$close, df$ym)
  list(
    nama = "IHSG (Saham Indonesia)",
    simbol = "^JKSE",
    status = "tersedia_otomatis",
    jenis = "historis_5_tahun",
    cagr_tahunan_pct = st$cagr_pct,
    volatilitas_tahunan_pct = st$vol_tahunan_pct,
    nilai_awal = st$harga_awal,
    nilai_akhir = st$harga_akhir,
    seri_bulanan = lapply(seq_len(nrow(df)), function(i) list(ym = df$ym[i], nilai = round(df$close[i], 2))),
    metadata = list(
      sumber = "Yahoo Finance — Indeks Harga Saham Gabungan (^JKSE)",
      url = "https://finance.yahoo.com/quote/%5EJKSE/",
      lisensi = "Data pasar publik (informasi, bukan nasihat investasi)",
      tanggal_pengambilan = today_str,
      periode = st$periode,
      cakupan_wilayah = "Nasional (BEI)",
      keterbatasan = "CAGR harga indeks tidak memasukkan dividen (bukan total return index). Kinerja masa lalu tidak menjamin hasil masa depan."
    )
  )
}, error = function(e) {
  message("PERINGATAN IHSG gagal diunduh: ", conditionMessage(e))
  list(
    nama = "IHSG (Saham Indonesia)",
    status = "belum_tersedia",
    jenis = "asumsi_dapat_diedit",
    cagr_tahunan_pct = NULL,
    volatilitas_tahunan_pct = NULL,
    seri_bulanan = list(),
    metadata = list(
      sumber = "Yahoo Finance (^JKSE)",
      url = "https://finance.yahoo.com/quote/%5EJKSE/",
      tanggal_pengambilan = today_str,
      periode = NULL,
      cakupan_wilayah = "Nasional (BEI)",
      keterbatasan = paste("Gagal mengunduh saat pipeline dijalankan:", conditionMessage(e))
    )
  )
})

# 2. Emas Spot Global dikonversi ke IDR/gram (GC=F * IDR=X / 31.1034768)
emas_block <- tryCatch({
  df_gold <- fetch_yahoo_monthly("GC=F")
  df_fx <- fetch_yahoo_monthly("IDR=X")
  merged <- merge(df_gold, df_fx, by = "ym", suffixes = c("_usd_oz", "_idr_usd"))
  merged <- merged[order(merged$ym), ]
  merged$idr_per_gram <- (merged$close_usd_oz * merged$close_idr_usd) / 31.1034768
  st <- calc_series_stats(merged$idr_per_gram, merged$ym)
  list(
    nama = "Emas Spot (Proksi IDR/gram)",
    simbol = "GC=F × IDR=X / 31,1035",
    status = "tersedia_otomatis",
    jenis = "historis_5_tahun",
    cagr_tahunan_pct = st$cagr_pct,
    volatilitas_tahunan_pct = st$vol_tahunan_pct,
    nilai_awal = st$harga_awal,
    nilai_akhir = st$harga_akhir,
    seri_bulanan = lapply(seq_len(nrow(merged)), function(i) {
      list(ym = merged$ym[i], nilai = round(merged$idr_per_gram[i], 0))
    }),
    metadata = list(
      sumber = "Yahoo Finance — COMEX Gold Futures (GC=F) × Kurs USD/IDR (IDR=X)",
      url = "https://finance.yahoo.com/quote/GC%3DF/",
      lisensi = "Data pasar publik (informasi)",
      tanggal_pengambilan = today_str,
      periode = st$periode,
      cakupan_wilayah = "Global dikonversi ke Rupiah",
      keterbatasan = "Proksi harga emas spot global dalam IDR/gram; BELUM memperhitungkan spread beli–jual emas fisik ritel (mis. Antam) maupun biaya cetak/simpan."
    )
  )
}, error = function(e) {
  message("PERINGATAN Emas gagal diunduh: ", conditionMessage(e))
  list(
    nama = "Emas Spot (Proksi IDR/gram)",
    status = "belum_tersedia",
    jenis = "asumsi_dapat_diedit",
    cagr_tahunan_pct = NULL,
    volatilitas_tahunan_pct = NULL,
    seri_bulanan = list(),
    metadata = list(
      sumber = "Yahoo Finance (GC=F & IDR=X)",
      url = "https://finance.yahoo.com/quote/GC%3DF/",
      tanggal_pengambilan = today_str,
      periode = NULL,
      cakupan_wilayah = "Global (IDR)",
      keterbatasan = paste("Gagal mengunduh saat pipeline dijalankan:", conditionMessage(e))
    )
  )
})

# 3. Benchmark suku bunga resmi & acuan makro (disertai status jelas & dapat diedit di kalkulator)
out_obj <- list(
  metadata = list(
    sumber = "Gabungan Yahoo Finance (^JKSE, GC=F, IDR=X), LPS, dan publikasi resmi Bank Indonesia",
    url = "https://www.lps.go.id/",
    lisensi = "Data publik resmi & pasar terbuka",
    tanggal_pengambilan = today_str,
    periode = "Suku bunga: Snapshot Des 2026 / TW II 2026; Seri pasar: 5 tahun bulanan terakhir",
    cakupan_wilayah = "Nasional Indonesia",
    keterbatasan = "Feed API otomatis untuk SBN 10Y dan Inflasi BPS tidak tersedia stabil tanpa autentikasi; nilai acuan dicantumkan transparan dan dapat diubah pengguna di Kalkulator ROI."
  ),
  acuan_suku_bunga = list(
    deposito_lps = list(
      nama = "Tingkat Bunga Penjaminan Deposito Bank Umum (IDR)",
      nilai_pct = 4.25,
      pajak_bunga_pct = 20.0,
      dasar_pajak = "PPh Final 20% atas bunga deposito (PP No. 131 Tahun 2000)",
      nilai_bersih_pct = round(4.25 * (1 - 0.20), 2),
      status = "snapshot_resmi",
      metadata = list(
        sumber = "Lembaga Penjamin Simpanan (LPS)",
        url = "https://www.lps.go.id/",
        tanggal_pengambilan = today_str,
        periode = "Berlaku 1 Desember 2026 – 31 Januari 2027",
        cakupan_wilayah = "Nasional (Bank Umum Rupiah)",
        keterbatasan = "TBP LPS adalah batas atas bunga penjaminan; bunga aktual bank tertentu bisa lebih rendah atau lebih tinggi (tidak dijamin jika di atas TBP)."
      )
    ),
    bi_rate = list(
      nama = "BI-Rate (Suku Bunga Acuan)",
      nilai_pct = 6.25,
      status = "snapshot_resmi",
      metadata = list(
        sumber = "Bank Indonesia — Keputusan RDG Desember 2026",
        url = "https://www.bi.go.id/id/statistik/indikator/bi-rate.aspx",
        tanggal_pengambilan = today_str,
        periode = "Desember 2026",
        cakupan_wilayah = "Nasional",
        keterbatasan = "Suku bunga kebijakan acuan, bukan suku bunga kredit ritel."
      )
    ),
    suku_bunga_kpr_bi = list(
      nama = "Rata-rata Suku Bunga KPR Perbankan (BI SHPR)",
      nilai_pct = 7.44,
      status = "terverifikasi_pdf_bi",
      metadata = list(
        sumber = "Bank Indonesia — Laporan SHPR TW II 2026, Grafik 9 (Laporan Bank Umum Terintegrasi)",
        url = "https://www.bi.go.id/id/publikasi/laporan/Pages/Survei-Harga-Properti-Residensial-di-Pasar-Primer-Triwulan-II-2026.aspx",
        tanggal_pengambilan = today_str,
        periode = "Triwulan II 2026",
        cakupan_wilayah = "Nasional (Bank Umum)",
        keterbatasan = "Rata-rata suku bunga KPR industri; bunga fixed promo awal bank bisa lebih rendah dan bunga floating setelah promo umumnya lebih tinggi."
      )
    ),
    sbn_10y = list(
      nama = "Yield SBN 10 Tahun (Acuan Pasar — Dapat Diedit)",
      nilai_pct = 6.75,
      pajak_kupon_pct = 10.0,
      dasar_pajak = "PPh Final 10% atas bunga/kupon obligasi (PP No. 91 Tahun 2021)",
      nilai_bersih_pct = round(6.75 * (1 - 0.10), 2),
      status = "asumsi_acuan_dapat_diedit",
      metadata = list(
        sumber = "Acuan publikasi pasar obligasi pemerintah 2026 (kisaran ~6,7%–6,8%, tanpa feed API otomatis)",
        url = "https://www.djppr.kemenkeu.go.id/",
        tanggal_pengambilan = today_str,
        periode = "Acuan 2026 (bukan kutipan real-time harian)",
        cakupan_wilayah = "Nasional (SBN IDR 10 Tahun)",
        keterbatasan = "Tidak memiliki endpoint API terbuka stabil; pengguna dapat mengubah angka yield SBN langsung di Kalkulator ROI."
      )
    ),
    inflasi_acuan = list(
      nama = "Inflasi Acuan Tahunan (Titik Tengah Sasaran BI 2026)",
      nilai_pct = 2.50,
      rentang_sasaran_pct = c(1.5, 3.5),
      status = "asumsi_acuan_dapat_diedit",
      metadata = list(
        sumber = "Bank Indonesia — Sasaran Inflasi Nasional 2026 (2,5% ± 1%)",
        url = "https://www.bi.go.id/id/fungsi-utama/moneter/inflasi/default.aspx",
        tanggal_pengambilan = today_str,
        periode = "Sasaran 2026 (bukan indeks IHK bulanan aktual)",
        cakupan_wilayah = "Nasional",
        keterbatasan = "Endpoint API otomatis World Bank/FRED timeout dari jaringan lokal saat pembuatan pipeline. Menggunakan titik tengah sasaran resmi BI 2,5% dan dapat diubah pengguna."
      )
    )
  ),
  seri_pasar = list(
    ihsg = ihsg_block,
    emas_idr = emas_block
  )
)

jsonlite::write_json(out_obj, out_path, auto_unbox = TRUE, null = "null", na = "null", pretty = TRUE)
message(sprintf(
  "BERHASIL: %s | IHSG=%s (CAGR %s%%) | Emas=%s (CAGR %s%%)",
  out_path,
  ihsg_block$status, as.character(ihsg_block$cagr_tahunan_pct %||% "NA"),
  emas_block$status, as.character(emas_block$cagr_tahunan_pct %||% "NA")
))
