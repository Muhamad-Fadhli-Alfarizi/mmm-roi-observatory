# Jakarta Asset ROI

**Observatorium & Kalkulator ROI Properti Residensial DKI Jakarta (Data Terbuka)**

> Portofolio Slot `#03` — Muhamad Fadhli Alfarizi (Statistika, Universitas Padjadjaran).  
> Repo URL: `https://github.com/Muhamad-Fadhli-Alfarizi/jakarta-property-roi`  
> Live GitHub Pages: `https://muhamad-fadhli-alfarizi.github.io/jakarta-property-roi/`

---

## Ringkasan Proyek

**Jakarta Asset ROI** (dikoreksi dari *"Jakarta Assets ROI"* karena dalam bahasa Inggris, *noun adjunct* sebelum *ROI* lazim berbentuk tunggal: **Asset**) adalah observatorium web statis berbahasa Indonesia untuk membantu investor individu mengevaluasi properti residensial pada skala **267 kelurahan, 44 kecamatan, dan 6 kota/kabupaten administrasi Provinsi DKI Jakarta** secara jujur, transparan, dan bebas data tiruan.

Antarmuka menggunakan tema **"CITY LIGHT"**: gelap, tenang, cepat, satu layar penuh di desktop (`100dvh`, tanpa scroll halaman) dan bottom sheet yang dapat ditarik di mobile (`ringkas` / `setengah` / `penuh`), dengan **nol dependensi CDN eksternal** (tanpa Leaflet, tanpa Chart.js, tanpa tile satelit/raster, tanpa Google Fonts CDN).

- **Peta Vektor Canvas2D (`docs/js/jakarta-map.js`)** — Merender 267 poligon kelurahan langsung di atas kanvas gelap `#070B14` dengan garis konteks lokal **MRT/LRT & tol/arteri utama**, **109 stasiun MRT/LRT/KRL**, metrik **3.855 halte TransJakarta**, dan **fasilitas publik (RS, Mal, Kampus, Sekolah)** dari OpenStreetMap (`ODbL 1.0`, terpotong rapi di batas daratan DKI). Lapisan bawaannya **`NJOP tanah`** 2026, ditambah **`Banjir`** (kejadian tercatat), **`Kepadatan`** (2019), dan **`Klaster`** (K-Means, 4 klaster) untuk 267 kelurahan. Mendukung choropleth nyata **`Transit`** (`0–100`, 70% rel + 30% TransJakarta) dan **`Fasilitas`** (`0–100`, RS/Mal/Pendidikan) tanpa sampel pengguna. `Harga/m²`, `Yield`, `Pertumbuhan`, dan `ROI` muncul setelah sampel dimuat. Ada **pencarian stasiun + lingkaran radius `1 / 1,5 / 2 km`** (gaya HDB/99.co Singapura), **Screener multi-kriteria** yang menyorot kelurahan cocok di peta, skala 7 langkah amber (*padam → menyala*), skala cyan untuk nilai negatif, klaster `LISA`, batas separator 5 kota interaktif, `flyTo` halus, `Kep. Seribu`, scale bar dinamis, pencarian cepat (`/`), dan tautan hash `#tab=...&metric=...&kel=...`.
- **Tab `Wilayah`** — Tanpa pilihan menampilkan `Ringkasan Jakarta`: **Screener lokasi** (termasuk batas NJOP dan banjir), peringkat kelurahan yang mengikuti lapisan peta aktif, daftar klaster/LISA yang bisa diklik untuk menyorot peta, 4 angka makro BI/LPS bertag cakupan, grafik `IHPR 2022–2026`, atau mode radius stasiun. Saat kelurahan dipilih menampilkan ilustrasi arsitektural malam 16:9 WebP gaya seragam *City Light* per kecamatan (berlabel jelas *"Ilustrasi AI · Nano Banana — Konseptual (bukan foto)"*, saat ini **15/44 kecamatan = 94/267 kelurahan**; sisanya fallback siluet skyline SVG), **NJOP median, rentang tengah, dan sebarannya, banjir per bulan, dan kepadatan kelurahan**, metrik perbandingan ke rata-rata Jakarta, sparkline, konteks spasial (jarak SCBD, **stasiun rel & halte TransJakarta terdekat**, **RS & Mal terdekat + skor fasilitas**, **kepadatan penduduk tingkat kota Kepmendagri 2025**, klaster LISA), tabel **`Perbandingan Sekitar (Comps)`** interaktif, dan tombol `"Hitung ROI di sini"`.
- **Tab `Kalkulator`** — Harga awal kosong dengan placeholder & tombol `"Isi contoh"`, **combobox kelurahan 267 wilayah**, input terformat (`Rp`/`%`/`m²`), validasi inline, toggle `Disewakan? Ya / Tidak`, **KPR *Fixed → Floating* & arus kas bulanan**, konfigurasi pajak dari `docs/config/tax.json`, **peringatan asumsi ekstrem**, ringkasan sticky `ROI riil/thn · IRR/thn · Yield net/thn`, histogram **Monte Carlo 2.000 iterasi (P10/P50/P90 + garis 0% impas & Deposito)**, **`Target setara Deposito`** (*reverse solver*: nego harga maks / sewa min / tumbuh min), **`Evaluasi Standar (NYC & SG)`** (*Cap Rate*, *Price-to-Rent Ratio*, *Cash-on-Cash*, *DSR 30%* gaji minimum aman, & skor lokasi nyata OSM), **`Harga dibanding NJOP`** kelurahan terpilih, **`Beli vs Sewa`** (grafik kekayaan bersih tahunan + **Tipping Point & Batas Sewa Impas** gaya *NYT Rent vs. Buy*), **`Simpan sbg A`** (perbandingan A vs B), `Salin ringkasan`, dan `Unduh hasil CSV`.
- **Tab `Data`** — Impor CSV lokal (tanpa mengunggah ke server), Global Moran's I dan klaster LISA (dari NJOP 2026 selama sampel harga belum cukup), ringkasan klaster K-Means, regresi jarak SCBD + korelasi jarak stasiun (`r`), `ΔR²` tetangga, Moran scatterplot SVG, peringkat keandalan berikon, tabel sumber data lengkap, dan konteks **18 kota BI SHPR**.
- **Popover `Sumber & catatan` (`i`)** — Seluruh sumber data, tanggal akses, keterbatasan, dasar hukum pajak, catatan metodologi, dan disclaimer (**bukan nasihat keuangan**) terkumpul rapi dalam satu popover yang dapat ditutup dengan `Escape`.

### Mode Data Kosong & Uji UI Lokal (`?dev=1`)
- Secara default (produksi), `docs/data/region_metrics.json` memiliki `total_sampel_valid = 0`, sehingga metrik harga, yield, pertumbuhan, dan ROI disembunyikan dan peta memakai data resmi (NJOP, banjir, kepadatan).
- Untuk menguji choropleth, skala negatif, sparkline, dan klaster spasial secara lokal, buka URL dengan flag **`?dev=1`** (mis. `http://127.0.0.1:4173/?dev=1`). Data uji berasal dari `docs/dev/fixture.js`, tidak dimuat di mode produksi, dan menampilkan lencana/watermark **`DATA UJI`**.

---

## Sumber Data Nyata & Keterbatasan

| Sumber Data | Cakupan | Periode | Tanggal Akses | Keterbatasan |
| :--- | :--- | :--- | :--- | :--- |
| **Bank Indonesia — SHPR TW II 2026 (PDF resmi 6 hal.)** | Nasional (18 kota) & agregat `Jabodebek-Banten` | `2021-Q1 – 2026-Q2` (Nas) / `2022-Q1 – 2026-Q2` (Jab) | `2026-12-25` | Hanya harga **pasar primer** (developer); Jakarta digabung dalam Jabodebek-Banten (bukan per kota/kecamatan). |
| **cahyadsn/wilayah_boundaries** (`MIT License`) | **267 kelurahan, 44 kecamatan, 6 kota DKI** | Kepmendagri No. 300.2.2-2430 Tahun 2025 | `2026-12-25` | Batas digital administratif untuk visualisasi makro, bukan kadastral BPN. |
| **OpenStreetMap — Overpass API** (`ODbL 1.0`) | Jalur MRT/LRT & tol (`43,0 KB`), **109 stasiun MRT/LRT/KRL & 3.855 halte TransJakarta** (`48,5 KB`, `transit_accessibility.json`), serta **409 RS, 220 Mal, 185 Kampus & 4.149 Sekolah** (`38,7 KB`, `amenities_jakarta.json`) | Disimplifikasi lokal | `2026-12-26` | Jarak lurus (Haversine) dari sentroid kelurahan ke titik fasilitas OSM; bukan waktu jalan kaki. |
| **cahyadsn/wilayah** (`MIT License`) | **6 kota/kabupaten administrasi DKI** (`demographics_jakarta.json`, `3,2 KB`): 11,04 jt jiwa, 661,5 km² | Kepmendagri No. 300.2.2-2138/2025 & BIG 2024 | `2026-12-26` | Data tersedia pada tingkat **kota/kabupaten administrasi**, bukan per kelurahan. |
| **Matriks Bobot Spasial DKI (`spatial_weights_jakarta.json`)** | 261 Queen contiguity + 6 k-NN (`Kep. Seribu`) | Turunan batas `2025–2026` | `2026-12-25` | Berbasis geometri poligon 4 desimal; tidak berisi data harga karangan. |
| **geoBoundaries IDN ADM2** (`CC BY 3.0 IGO`) | Overlay batas 6 kota/kabupaten DKI | Representasi `2020` | `2026-12-25` | Lapisan orientasi batas kota di atas peta kelurahan. |
| **Ilustrasi AI — Nano Banana (`City Light`)** | **15/44 kecamatan (94/267 kelurahan)** (`WebP 960×540, 984,5 KB`, lazy-load; 29 kecamatan tersisa menunggu reset kuota) | Seri 2026 | `2026-12-26` | Ilustrasi arsitektural malam **konseptual buatan AI (bukan foto asli)**; kecamatan tersisa menampilkan fallback siluet skyline SVG. |
| **LPS — Tingkat Bunga Penjaminan** | Deposito Bank Umum IDR (`4,25%`) | `1 Des 2026 – 31 Jan 2027` | `2026-12-25` | Batas atas penjaminan; bunga aktual bank bervariasi. |
| **Yahoo Finance — IHSG (`^JKSE`)** | Nasional (BEI), 61 bln | `2021-12 – 2026-12` | `2026-12-25` | Tidak mencakup dividen (*price index*); kinerja historis bukan jaminan. |
| **Yahoo Finance — Emas Spot (`GC=F × IDR=X`)** | Global dalam IDR/gram, 47 bln cocok | `2022-01 – 2026-12` | `2026-12-25` | Belum mencakup spread beli–jual emas fisik ritel. |
| **NJOP bumi 2026** (Lampiran [Keputusan Gubernur DKI Jakarta No. 27 Tahun 2026](https://dpp.jakarta.go.id/peraturan-perpajakan)) | **267 kelurahan**, `244.686` baris jalan/blok (`official_context_jakarta.json`, `37,5 KB`) | `2026` | `2026-12-26` | Nilai pajak, bukan harga pasar. Median per kelurahan memberi bobot sama untuk tiap baris jalan/blok. |
| **[Satu Data Jakarta](https://satudata.jakarta.go.id) — Kejadian banjir** | **267 kelurahan**, 625 kejadian di 120 kelurahan | `Jan–Sep 2025`, `Jan–Mar 2026` | `2026-12-26` | Menghitung kejadian tercatat, bukan tinggi air; Okt–Des 2025 tidak tersedia. |
| **[Satu Data Jakarta](https://satudata.jakarta.go.id) — Kepadatan penduduk** | **267 kelurahan** | `2019` | `2026-12-26` | Luas Grogol Selatan, Jelambar Baru, dan Tangki di sumber salah skala, jadi kepadatannya dihitung ulang dengan luas poligon. |
| **Harga Transaksi & Sewa per Kelurahan** | 267 kelurahan DKI Jakarta | — | `2026-12-25` | **Belum tersedia gratis secara terbuka.** Diisi opsional oleh pengguna via `data/templates/`. |

### Klaster Wilayah & Pola Spasial NJOP
- **Klaster:** K-Means pada 5 ukuran terstandar (log NJOP median, log rasio kuartil NJOP, log kepadatan, log banjir, jarak stasiun) untuk 261 kelurahan daratan. Empat klaster dipilih karena paling jelas di antara yang stabil: silhouette `0,287`, kestabilan bootstrap `0,834`. Kesesuaian dengan Ward hanya `0,28`, jadi klaster adalah ringkasan, bukan batas tegas, dan tidak dipakai untuk menilai ROI.
- **Moran's I log NJOP:** `0,647` (Queen, 999 permutasi, `p = 0,001`). LISA dengan 1.999 permutasi dan koreksi FDR 5%: 27 kelurahan tinggi-tinggi, 30 rendah-rendah, 204 tidak signifikan. NJOP ditetapkan per zona, jadi sebagian pola bisa berasal dari cara penetapannya.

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

# 4. (Opsional) Bangun ulang matriks bobot spasial, aksesibilitas transit, fasilitas publik, & demografi 6 kota
python data-pipeline/build_spatial_weights.py
python data-pipeline/fetch_transit_stations.py
python data-pipeline/fetch_amenities.py
python data-pipeline/fetch_demographics.py

# 4b. (Opsional) Gabungkan ulang NJOP, banjir, kepadatan, & klaster (butuh numpy dan scikit-learn)
python data-pipeline/build_official_context.py

# 5. (Opsional) Ekstrak ringkasan PDF SHPR BI terbaru di data-pipeline/raw/bi_shpr/
python data-pipeline/extract_shpr_pdf.py

# 6. Jalankan lokal
python -m http.server 4173 --directory docs
```

### Mengisi Data Sampel Wilayah Sendiri (Sah, Tanpa Scraping)
Cara tercepat: salin `data/templates/template_sampel_jakarta.xlsx` ke `data/user/`, isi lembar `Listing_Jual` & `Sewa_Tahunan` (**4 sheet ringkas**, seluruh **267 kelurahan × 4 sampel = 1.068 baris/sheet**, lengkap dengan dropdown & rumus validasi otomatis), lalu jalankan:
```bash
python data-pipeline/import_excel_to_csv.py
Rscript data-pipeline/04_aggregate_user_samples.R
```
Atau salin langsung `data/templates/listing_samples.csv`, `rental_samples.csv`, dan/atau `njop_wilayah.csv` ke `data/user/`, ikuti aturan kolom pada `data/templates/README_TEMPLATE.md`, lalu jalankan `Rscript data-pipeline/04_aggregate_user_samples.R`.

---

## Disclaimer
Dashboard ini dibuat untuk tujuan **edukasi dan analisis data**. Seluruh hasil kalkulator adalah estimasi berdasarkan asumsi dan **bukan nasihat keuangan, investasi, pajak, atau hukum**.
