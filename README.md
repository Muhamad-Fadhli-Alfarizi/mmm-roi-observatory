# Jakarta Asset ROI

**Observatorium & Kalkulator ROI Properti Residensial DKI Jakarta (Data Terbuka)**

> Portofolio Slot `#03` — Muhamad Fadhli Alfarizi (Statistika, Universitas Padjadjaran).  
> Repo URL tetap memakai slug lama sesuai instruksi: `https://github.com/Muhamad-Fadhli-Alfarizi/mmm-roi-observatory`  
> Live GitHub Pages: `https://muhamad-fadhli-alfarizi.github.io/mmm-roi-observatory/`

---

## Ringkasan Proyek

**Jakarta Asset ROI** (dikoreksi dari *"Jakarta Assets ROI"* karena dalam bahasa Inggris, *noun adjunct* sebelum *ROI* lazim berbentuk tunggal: **Asset**) adalah observatorium web statis berbahasa Indonesia untuk membantu investor individu mengevaluasi properti residensial pada skala **267 kelurahan, 44 kecamatan, dan 6 kota/kabupaten administrasi Provinsi DKI Jakarta** secara jujur, transparan, dan bebas data tiruan.

Antarmuka menggunakan tema **"CITY LIGHT"**: gelap, tenang, cepat, satu layar penuh di desktop (`100dvh`, tanpa scroll halaman) dan bottom sheet yang dapat ditarik di mobile (`ringkas` / `setengah` / `penuh`), dengan **nol dependensi CDN eksternal** (tanpa Leaflet, tanpa Chart.js, tanpa tile satelit/raster, tanpa Google Fonts CDN).

- **Peta Vektor Canvas2D (`docs/js/jakarta-map.js`)** — Merender 267 poligon kelurahan langsung di atas kanvas gelap `#070B14` dengan garis konteks lokal **MRT/LRT & tol/arteri utama** dari OpenStreetMap (`ODbL 1.0`, terpotong rapi di batas daratan DKI). Mendukung choropleth 7 langkah amber (*padam → menyala*), skala cyan untuk nilai negatif, klaster `LISA`, `flyTo` halus dengan `prefers-reduced-motion`, tombol `Kep. Seribu` & `Seluruh Jakarta`, pencarian cepat (`/`), dan tautan hash `#kel=<kode>`.
- **Tab `Wilayah`** — Tanpa pilihan menampilkan `Ringkasan Jakarta` (4 angka makro BI/LPS, sparkline IHPR 2022–2026, serta peringkat kelurahan atau state jujur `"Data belum tersedia"`). Saat kelurahan dipilih menampilkan foto ikonik 16:9 WebP terverifikasi dengan atribusi (atau fallback siluet skyline SVG), metrik perbandingan ke rata-rata Jakarta, sparkline, konteks spasial (jarak SCBD, klaster LISA, tetangga), dan tombol `"Hitung ROI di sini"`.
- **Tab `Kalkulator`** — Input 2 kolom ringkas, konfigurasi pajak dari `docs/config/tax.json`, **peringatan asumsi ekstrem**, ringkasan sticky ROI Riil / IRR / Yield Net, grafik **SVG inline** distribusi **Monte Carlo 2.000 iterasi (P10/P50/P90)**, perbandingan aset (Deposito, SBN, Emas, IHSG), serta ekspor CSV menyertakan `kode_kel`.
- **Tab `Data`** — Impor CSV lokal (tanpa mengunggah ke server), Global Moran's I, klaster LISA, regresi jarak SCBD & `ΔR²` tetangga, Moran scatterplot SVG, peringkat keandalan (`Tinggi/Sedang/Rendah`), dan konteks **18 kota BI SHPR**.
- **Popover `Sumber & catatan` (`i`)** — Seluruh sumber data, tanggal akses, keterbatasan, dasar hukum pajak, catatan metodologi, dan disclaimer (**bukan nasihat keuangan**) terkumpul rapi dalam satu popover yang dapat ditutup dengan `Escape`.

### Mode Data Kosong & Uji UI Lokal (`?dev=1`)
- Secara default (produksi), `docs/data/region_metrics.json` memiliki `total_sampel_valid = 0` sehingga seluruh kelurahan tampil jujur sebagai `"Data belum tersedia"`.
- Untuk menguji choropleth, skala negatif, sparkline, dan klaster spasial secara lokal, buka URL dengan flag **`?dev=1`** (mis. `http://127.0.0.1:4173/?dev=1`). Data uji berasal dari `docs/dev/fixture.js`, tidak dimuat di mode produksi, dan menampilkan lencana/watermark **`DATA UJI`**.

---

## Sumber Data Nyata & Keterbatasan

| Sumber Data | Cakupan | Periode | Tanggal Akses | Keterbatasan |
| :--- | :--- | :--- | :--- | :--- |
| **Bank Indonesia — SHPR TW II 2026 (PDF resmi 6 hal.)** | Nasional (18 kota) & agregat `Jabodebek-Banten` | `2021-Q1 – 2026-Q2` (Nas) / `2022-Q1 – 2026-Q2` (Jab) | `2026-12-25` | Hanya harga **pasar primer** (developer); Jakarta digabung dalam Jabodebek-Banten (bukan per kota/kecamatan). |
| **cahyadsn/wilayah_boundaries** (`MIT License`) | **267 kelurahan, 44 kecamatan, 6 kota DKI** | Kepmendagri No. 300.2.2-2430 Tahun 2025 | `2026-12-25` | Batas digital administratif untuk visualisasi makro, bukan kadastral BPN. |
| **OpenStreetMap — Overpass API** (`ODbL 1.0`) | Jalur MRT/LRT & tol/arteri daratan DKI (`43,0 KB`) | Disimplifikasi lokal | `2026-12-26` | Hanya konteks visual ringan (Douglas-Peucker), terpotong di batas daratan DKI. |
| **Matriks Bobot Spasial DKI (`spatial_weights_jakarta.json`)** | 261 Queen contiguity + 6 k-NN (`Kep. Seribu`) | Turunan batas `2025–2026` | `2026-12-25` | Berbasis geometri poligon 4 desimal; tidak berisi data harga karangan. |
| **geoBoundaries IDN ADM2** (`CC BY 3.0 IGO`) | Overlay batas 6 kota/kabupaten DKI | Representasi `2020` | `2026-12-25` | Lapisan orientasi batas kota di atas peta kelurahan. |
| **Wikimedia Commons** (`CC0` / `CC BY` / `CC BY-SA`) | **10 kelurahan landmark** (`WebP 960×540, <120 KB`, lazy-load) | Fase 1 | `2026-12-26` | Kelurahan tanpa foto terverifikasi memakai fallback siluet skyline SVG. Tambah foto via `data/templates/kelurahan_media_sources.csv` & `data-pipeline/fetch_kelurahan_media.py`. |
| **LPS — Tingkat Bunga Penjaminan** | Deposito Bank Umum IDR (`4,25%`) | `1 Des 2026 – 31 Jan 2027` | `2026-12-25` | Batas atas penjaminan; bunga aktual bank bervariasi. |
| **Yahoo Finance — IHSG (`^JKSE`)** | Nasional (BEI), 61 bln | `2021-12 – 2026-12` | `2026-12-25` | Tidak mencakup dividen (*price index*); kinerja historis bukan jaminan. |
| **Yahoo Finance — Emas Spot (`GC=F × IDR=X`)** | Global dalam IDR/gram, 47 bln cocok | `2022-01 – 2026-12` | `2026-12-25` | Belum mencakup spread beli–jual emas fisik ritel. |
| **Harga Transaksi, Sewa & NJOP per Kecamatan** | 6 wilayah DKI Jakarta | — | `2026-12-25` | **Belum tersedia gratis secara terbuka.** Diisi opsional oleh pengguna via `data/templates/`. |

### Konfigurasi Pajak (`docs/config/tax.json`)
- **BPHTB DKI Jakarta:** `5%`, NPOPTKP `Rp250 jt` (pertama) / `Rp0` (ke-2 dst.) / `Rp1 M` (waris) — *Perda DKI No. 1 Tahun 2024*.
- **PBB-P2 DKI Jakarta:** `0,5%`, NJOPTKP `Rp60 jt`, NJKP hunian `40%` — *Perda DKI No. 1 Tahun 2024 & Pergub No. 17 Tahun 2024*.
- **PPh Final Penjual:** `2,5%` — *PP No. 34 Tahun 2016*.
- **Honorarium PPAT (AJB):** Progresif maks `1% / 0,75% / 0,5% / 0,25%` — *Permen ATR/BPN No. 33 Tahun 2021*.
- *Selalu verifikasi tarif & aturan terbaru sebelum melakukan transaksi.*

---

## Cara Menjalankan Pipeline & Pengujian

```bash
# 1. Jalankan seluruh pipeline data R (membutuhkan paket jsonlite, dplyr, readr, curl, stringr)
Rscript data-pipeline/run_all.R

# 2. Uji validitas schema & aturan kejujuran data (testthat)
Rscript -e "testthat::test_file('data-pipeline/tests/test_pipeline.R')"

# 3. Uji mesin kalkulator ROI, KPR, pajak DKI, Monte Carlo & statistik spasial
node --test tests/test_roi_engine.mjs
node --test tests/test_spatial_stats.mjs

# 4. (Opsional) Bangun ulang matriks bobot spasial Queen/k-NN dari GeoJSON kelurahan
python data-pipeline/build_spatial_weights.py

# 5. (Opsional) Ekstrak ringkasan PDF SHPR BI terbaru di data-pipeline/raw/bi_shpr/
python data-pipeline/extract_shpr_pdf.py

# 6. Jalankan lokal
python -m http.server 4173 --directory docs
```

### Mengisi Data Sampel Wilayah Sendiri (Sah, Tanpa Scraping)
Salin `data/templates/listing_samples.csv`, `rental_samples.csv`, dan/atau `njop_wilayah.csv` ke `data/user/`, ikuti aturan kolom pada `data/templates/README_TEMPLATE.md`, lalu jalankan:
```bash
Rscript data-pipeline/04_aggregate_user_samples.R
```

---

## Disclaimer
Dashboard ini dibuat untuk tujuan **edukasi dan analisis data**. Seluruh hasil kalkulator adalah estimasi berdasarkan asumsi dan **bukan nasihat keuangan, investasi, pajak, atau hukum**.
