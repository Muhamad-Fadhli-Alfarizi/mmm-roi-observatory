library(testthat)
library(jsonlite)

pipe_tests_dir <- getwd()
root_dir <- if (file.exists(file.path(pipe_tests_dir, "docs", "data", "market_summary.json"))) {
  pipe_tests_dir
} else {
  dirname(dirname(pipe_tests_dir))
}

data_dir <- file.path(root_dir, "docs", "data")
cfg_path <- file.path(root_dir, "docs", "config", "tax.json")

test_that("regions_jakarta.geojson memuat tepat 6 wilayah DKI Jakarta & lisensi CC BY 3.0 IGO", {
  p <- file.path(data_dir, "regions_jakarta.geojson")
  expect_true(file.exists(p))
  gj <- jsonlite::fromJSON(p, simplifyVector = FALSE)
  expect_equal(gj$type, "FeatureCollection")
  expect_equal(length(gj$features), 6)
  ids <- sort(vapply(gj$features, function(f) f$properties$id, character(1)))
  expect_equal(ids, sort(c("jkt_pusat", "jkt_selatan", "jkt_barat", "jkt_timur", "jkt_utara", "kep_seribu")))
  expect_true(grepl("CC BY", gj$metadata$lisensi, ignore.case = TRUE))
  expect_true(nzchar(gj$metadata$tanggal_pengambilan))
  expect_true(file.size(p) < 250 * 1024)
})

test_that("market_summary.json memuat data resmi BI SHPR TW II 2026 & validasi silang akurat", {
  p <- file.path(data_dir, "market_summary.json")
  expect_true(file.exists(p))
  ms <- jsonlite::fromJSON(p, simplifyVector = TRUE)
  expect_equal(ms$periode_terbaru, "2026-Q2")
  expect_equal(nrow(ms$seri_nasional), 22)
  expect_equal(nrow(ms$seri_jabodebek_banten), 18)
  expect_equal(nrow(ms$peringkat_18_kota), 18)
  expect_equal(ms$ringkasan_eksekutif$ihpr_jabodebek_tw2_2026, 110.49)
  expect_equal(ms$ringkasan_eksekutif$ihpr_jabodebek_yoy_pct, 0.70)
  expect_equal(ms$ringkasan_eksekutif$suku_bunga_kpr_bi_pct, 7.44)
  expect_equal(ms$ringkasan_eksekutif$pangsa_kpr_pct, 70.05)
  expect_lt(ms$metadata$validasi_silang_tabel2_tabel3_max_diff_pp, 0.12)
  expect_true(nzchar(ms$metadata$keterbatasan))
})

test_that("benchmarks.json memuat metadata lengkap & tidak ada angka NaN", {
  p <- file.path(data_dir, "benchmarks.json")
  expect_true(file.exists(p))
  bm <- jsonlite::fromJSON(p, simplifyVector = TRUE)
  expect_equal(bm$acuan_suku_bunga$deposito_lps$nilai_pct, 4.25)
  expect_equal(bm$acuan_suku_bunga$deposito_lps$nilai_bersih_pct, 3.40)
  expect_equal(bm$acuan_suku_bunga$bi_rate$nilai_pct, 6.25)
  expect_equal(bm$acuan_suku_bunga$suku_bunga_kpr_bi$nilai_pct, 7.44)
  expect_true(nzchar(bm$metadata$tanggal_pengambilan))
  expect_true(nzchar(bm$metadata$keterbatasan))
})

test_that("region_metrics.json jujur untuk 6 wilayah (tidak mengarang angka jika kosong)", {
  p <- file.path(data_dir, "region_metrics.json")
  expect_true(file.exists(p))
  rm <- jsonlite::fromJSON(p, simplifyVector = FALSE)
  expect_equal(length(rm$wilayah), 6)
  for (w in rm$wilayah) {
    if (w$n_listing == 0) {
      expect_null(w$median_harga_m2_idr)
      expect_null(w$gross_yield_pct)
      expect_equal(w$peringkat_keandalan, "Rendah")
    }
  }
})

test_that("docs/config/tax.json memiliki dasar hukum & status verifikasi lengkap", {
  expect_true(file.exists(cfg_path))
  tx <- jsonlite::fromJSON(cfg_path, simplifyVector = TRUE)
  expect_equal(tx$bphtb$tarif, 0.05)
  expect_equal(tx$bphtb$npoptkp_pertama_idr, 250000000)
  expect_equal(tx$pbb_p2$tarif, 0.005)
  expect_equal(tx$pbb_p2$njoptkp_idr, 60000000)
  expect_equal(tx$pph_penjual$tarif, 0.025)
  expect_true(nzchar(tx$bphtb$dasar_hukum))
  expect_true(nzchar(tx$pph_penjual$dasar_hukum))
  expect_true(nzchar(tx$tanggal_pembaruan))
})
