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

test_that("kelurahan_jakarta.geojson memuat tepat 267 kelurahan, 44 kecamatan, 6 kota & urutan [lng, lat]", {
  p <- file.path(data_dir, "kelurahan_jakarta.geojson")
  expect_true(file.exists(p))
  gj <- jsonlite::fromJSON(p, simplifyVector = FALSE)
  expect_equal(gj$type, "FeatureCollection")
  expect_equal(length(gj$features), 267)

  kodes_kec <- unique(vapply(gj$features, function(f) f$properties$kode_kec, character(1)))
  kodes_kota <- unique(vapply(gj$features, function(f) f$properties$kode_kota, character(1)))
  expect_equal(length(kodes_kec), 44)
  expect_equal(length(kodes_kota), 6)
  expect_true(grepl("MIT", gj$metadata$lisensi, ignore.case = TRUE))
  expect_true(file.size(p) < 850 * 1024)

  # Pastikan koordinat pertama adalah [lng, lat] (bujur > 100, lintang < 0)
  for (idx in c(1, 50, 150, 267)) {
    geom <- gj$features[[idx]]$geometry
    pt <- if (geom$type == "Polygon") geom$coordinates[[1]][[1]] else geom$coordinates[[1]][[1]][[1]]
    expect_gt(as.numeric(pt[[1]]), 106.0)
    expect_lt(as.numeric(pt[[2]]), -5.0)
  }
})

test_that("regions_jakarta.geojson memuat tepat 6 batas kota overlay DKI Jakarta", {
  p <- file.path(data_dir, "regions_jakarta.geojson")
  expect_true(file.exists(p))
  gj <- jsonlite::fromJSON(p, simplifyVector = FALSE)
  expect_equal(length(gj$features), 6)
  expect_true(grepl("CC BY", gj$metadata$lisensi, ignore.case = TRUE))
})

test_that("market_summary.json memuat data resmi BI SHPR TW II 2026 & validasi silang akurat", {
  p <- file.path(data_dir, "market_summary.json")
  ms <- jsonlite::fromJSON(p, simplifyVector = TRUE)
  expect_equal(ms$periode_terbaru, "2026-Q2")
  expect_equal(nrow(ms$seri_nasional), 22)
  expect_equal(nrow(ms$seri_jabodebek_banten), 18)
  expect_equal(nrow(ms$peringkat_18_kota), 18)
  expect_lt(ms$metadata$validasi_silang_tabel2_tabel3_max_diff_pp, 0.12)
})

test_that("region_metrics.json jujur untuk 267 kelurahan, 44 kecamatan, 6 kota", {
  p <- file.path(data_dir, "region_metrics.json")
  rm <- jsonlite::fromJSON(p, simplifyVector = FALSE)
  expect_equal(length(rm$kota), 6)
  expect_equal(length(rm$kecamatan), 44)
  expect_equal(length(rm$kelurahan), 267)
  for (k in rm$kelurahan) {
    if (k$n_listing == 0) {
      expect_null(k$median_harga_m2_idr)
      expect_null(k$gross_yield_pct)
      expect_equal(k$peringkat_keandalan, "Rendah")
    }
  }
})

test_that("docs/config/tax.json lengkap dengan dasar hukum", {
  tx <- jsonlite::fromJSON(cfg_path, simplifyVector = TRUE)
  expect_equal(tx$bphtb$tarif, 0.05)
  expect_equal(tx$pbb_p2$tarif, 0.005)
  expect_equal(tx$pph_penjual$tarif, 0.025)
  expect_true(nzchar(tx$tanggal_pembaruan))
})

test_that("spatial_weights_jakarta.json memuat 267 kelurahan, graf Queen simetris, & jarak valid", {
  p <- file.path(data_dir, "spatial_weights_jakarta.json")
  expect_true(file.exists(p))
  expect_true(file.size(p) < 150 * 1024)

  sw <- jsonlite::fromJSON(p, simplifyVector = FALSE)
  expect_equal(sw$ringkasan_topologi$jumlah_kelurahan, 267)
  expect_equal(length(sw$kelurahan), 267)
  expect_gte(sw$ringkasan_topologi$kelurahan_queen, 258)
  expect_equal(length(sw$ringkasan_topologi$per_kota), 6)

  max_dist <- 0
  min_dist <- Inf
  min_deg <- Inf
  all_back_ok <- TRUE
  for (k in names(sw$kelurahan)) {
    item <- sw$kelurahan[[k]]
    min_deg <- min(min_deg, item$n_tetangga)
    min_dist <- min(min_dist, item$jarak_scbd_km)
    max_dist <- max(max_dist, item$jarak_scbd_km)
    for (edge in item$tetangga) {
      nbr_code <- edge[[1]]
      edge_type <- edge[[3]]
      if (!(nbr_code %in% names(sw$kelurahan))) { all_back_ok <- FALSE; break }
      if (edge_type == "q") {
        back_codes <- vapply(sw$kelurahan[[nbr_code]]$tetangga, function(e) e[[1]], character(1))
        if (!(k %in% back_codes)) { all_back_ok <- FALSE; break }
      }
    }
  }
  expect_gte(min_deg, 1)
  expect_gte(min_dist, 0)
  expect_lte(max_dist, 90)
  expect_true(all_back_ok)
})

test_that("transit_accessibility.json memuat 267 kelurahan, stasiun MRT/LRT/KRL & halte TransJakarta berlisensi ODbL", {
  p <- file.path(data_dir, "transit_accessibility.json")
  expect_true(file.exists(p))
  expect_true(file.size(p) < 70 * 1024)

  tr <- jsonlite::fromJSON(p, simplifyVector = FALSE)
  expect_true(grepl("ODbL", tr$metadata$lisensi, ignore.case = TRUE))
  expect_gte(length(tr$stations), 50)
  expect_gte(tr$metadata$jumlah_halte_transjakarta, 300)
  expect_equal(length(tr$kelurahan), 267)

  # Gambir harus dekat stasiun (< 1 km) & halte TransJakarta (< 1 km); Pulau Panggang null (akses laut)
  gambir <- tr$kelurahan[["31.71.01.1001"]]
  expect_lt(as.numeric(gambir$d), 1.0)
  expect_false(is.null(gambir$tj))
  expect_lt(as.numeric(gambir$d_tj), 1.0)
  expect_gte(as.integer(gambir$ntj1), 1)
  expect_null(tr$kelurahan[["31.01.01.1001"]]$d)
  expect_null(tr$kelurahan[["31.01.01.1001"]]$d_tj)
})

test_that("demographics_jakarta.json memuat 6 kota resmi DKI (Kepmendagri 2025, MIT)", {
  p <- file.path(data_dir, "demographics_jakarta.json")
  expect_true(file.exists(p))
  expect_true(file.size(p) < 10 * 1024)

  dm <- jsonlite::fromJSON(p, simplifyVector = FALSE)
  expect_true(grepl("MIT", dm$metadata$lisensi, ignore.case = TRUE))
  expect_equal(length(dm$kota), 6)
  expect_equal(length(dm$by_wilayah), 6)
  expect_gt(as.numeric(dm$dki_total$penduduk), 10000000)
  expect_gt(as.numeric(dm$dki_total$luas_km2), 600)
})

test_that("amenities_jakarta.json memuat 267 kelurahan & fasilitas RS/Mal/Kampus/Sekolah (ODbL)", {
  p <- file.path(data_dir, "amenities_jakarta.json")
  expect_true(file.exists(p))
  expect_true(file.size(p) < 45 * 1024)

  am <- jsonlite::fromJSON(p, simplifyVector = FALSE)
  expect_true(grepl("ODbL", am$metadata$lisensi, ignore.case = TRUE))
  expect_equal(length(am$kelurahan), 267)
  expect_gte(am$metadata$rincian_fasilitas$hospital, 100)
  expect_gte(am$metadata$rincian_fasilitas$mall, 50)
  expect_gte(am$metadata$rincian_fasilitas$university, 50)
  expect_gte(am$metadata$rincian_fasilitas$school, 1000)

  gambir <- am$kelurahan[["31.71.01.1001"]]
  expect_false(is.null(gambir$rs))
  expect_false(is.null(gambir$ml))
  expect_gte(as.integer(gambir$s), 50)
  expect_null(am$kelurahan[["31.01.01.1001"]]$s)
})

test_that("official_context_jakarta.json memuat NJOP, banjir, & kepadatan resmi 267 kelurahan", {
  p <- file.path(data_dir, "official_context_jakarta.json")
  expect_true(file.exists(p))
  expect_true(file.size(p) < 60 * 1024)

  of <- jsonlite::fromJSON(p, simplifyVector = FALSE)
  rm <- jsonlite::fromJSON(file.path(data_dir, "region_metrics.json"), simplifyVector = FALSE)
  expect_setequal(names(of$kelurahan), vapply(rm$kelurahan, function(k) k$kode_kel, character(1)))
  for (k in of$kelurahan) {
    nj <- unlist(k$nj)
    expect_equal(length(nj), 5)
    expect_false(is.unsorted(nj))
    expect_equal(length(k$bj), length(of$metadata$bulan_banjir))
    expect_gt(k$pd, 0)
  }
  expect_equal(sum(unlist(of$klaster$jumlah)), 261)
})

test_that("lingkungan_jakarta.json & kelurahan-media.json lengkap untuk 267 kelurahan", {
  rm <- jsonlite::fromJSON(file.path(data_dir, "region_metrics.json"), simplifyVector = FALSE)
  kode <- vapply(rm$kelurahan, function(k) k$kode_kel, character(1))

  li <- jsonlite::fromJSON(file.path(data_dir, "lingkungan_jakarta.json"), simplifyVector = FALSE)
  expect_true(grepl("ODbL", li$metadata$lisensi) && grepl("CC BY 4.0", li$metadata$lisensi))
  expect_setequal(names(li$kelurahan), kode)
  for (k in names(li$kelurahan)) {
    v <- li$kelurahan[[k]]
    expect_true(v$el >= 0 && v$el < 100)
    if (startsWith(k, "31.01")) expect_null(v$hj) else expect_true(v$hj >= 0 && v$hj <= 100)
  }

  md <- jsonlite::fromJSON(file.path(data_dir, "kelurahan-media.json"), simplifyVector = FALSE)
  expect_setequal(names(md$items), kode)
  for (m in md$items) {
    expect_true(file.exists(file.path(root_dir, "docs", m$path)))
    expect_true(grepl("^(CC0|CC BY|Public domain)", m$lisensi) && !grepl("NC|ND", m$lisensi))
    expect_true(startsWith(m$sumber_url, "https://commons.wikimedia.org/wiki/File:") && nzchar(m$pembuat))
  }
})
