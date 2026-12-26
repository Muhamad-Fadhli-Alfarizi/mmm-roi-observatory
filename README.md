# Jakarta Asset ROI

**Observatorium & Kalkulator ROI Properti Residensial DKI Jakarta (Data Terbuka)**

> Portofolio Slot `#03` — Muhamad Fadhli Alfarizi (Statistika, Universitas Padjadjaran).  
> Repo URL: `https://github.com/Muhamad-Fadhli-Alfarizi/jakarta-property-roi`  
> Live GitHub Pages: `https://muhamad-fadhli-alfarizi.github.io/jakarta-property-roi/`

---

## Ringkasan Proyek

**Jakarta Asset ROI** (dikoreksi dari *"Jakarta Assets ROI"* karena dalam bahasa Inggris, *noun adjunct* sebelum *ROI* lazim berbentuk tunggal: **Asset**) adalah observatorium web statis berbahasa Indonesia untuk membantu investor individu mengevaluasi properti residensial pada skala **267 kelurahan, 44 kecamatan, dan 6 kota/kabupaten administrasi Provinsi DKI Jakarta** secara jujur, transparan, dan bebas data tiruan.

Antarmuka menggunakan tema **"CITY LIGHT"**: gelap, tenang, cepat, peta jadi pusat dengan menu ramping di kiri, profil wilayah di kanan, dan tiga grafik di bawahnya. Di HP, menu pindah ke bawah dan profil jadi panel yang bisa ditarik (`ringkas` / `setengah` / `penuh`), dengan **nol dependensi CDN eksternal** (tanpa Leaflet, tanpa Chart.js, tanpa tile satelit/raster, tanpa Google Fonts CDN).

- **Peta (`docs/js/jakarta-map.js`)**: 267 poligon kelurahan digambar langsung di kanvas, tanpa tile. Satu tombol membuka **14 lapisan** dalam lima kelompok: Nilai (NJOP 2026, serta harga, yield, pertumbuhan, dan ROI setelah sampel dimuat), Risiko (banjir, ketinggian), Akses (transit, fasilitas, belanja dan makan), Lingkungan (kepadatan, ruang hijau), dan Pola (klaster, LISA). Jalur rel dan jalan utama dari OpenStreetMap bisa ditampilkan. Ada pencarian cepat (`/`), radius stasiun `1 / 1,5 / 2 km`, Kep. Seribu, dan tautan langsung `#tab=...&metric=...&kel=...`. Daftar lapisan ada di `docs/js/layers.js`.
- **Panel wilayah (`docs/js/wilayah.js`)**: ringkasan Jakarta atau satu kota berisi peringkat menurut lapisan aktif, saringan lokasi, dan angka pasar BI/LPS. Saat kelurahan dipilih: **foto asli wilayahnya**, NJOP, tiga cincin skor, empat fakta singkat, lalu rincian yang bisa dibuka (nilai tanah, banjir per bulan, akses, pola wilayah, kelurahan sekitar).
- **Tiga grafik di bawah peta (`docs/js/strip.js`)**: sebaran nilai, perbandingan lima kota, dan hubungan dengan nilai tanah (korelasi Spearman). Mengikuti lapisan aktif, bisa diklik untuk menyorot atau mendekatkan peta.
- **Halaman Kalkulator**: isian di kiri, hasil di kanan. KPR *fixed* lalu *floating*, pajak dari `docs/config/tax.json`, histogram Monte Carlo 2.000 iterasi, perbandingan dengan deposito, SBN, emas, dan IHSG, target supaya setara deposito, harga dibanding NJOP, beli atau sewa, rincian biaya, simpan skenario A, salin ringkasan, dan unduh CSV.
- **Halaman Data**: tiga bagian. `Analisis` (Moran's I, LISA, klaster K-Means, penduduk, 18 kota BI SHPR), `Sampel harga` (impor CSV lokal tanpa mengunggah ke server, keandalan sampel), dan `Sumber` (semua sumber, tanggal ambil, dan batasannya).
- **Tombol `Catatan`**: dasar hukum pajak, metodologi, dan disclaimer (**bukan nasihat keuangan**).

### Mode Data Kosong & Uji UI Lokal (`?dev=1`)
- Secara default (produksi), `docs/data/region_metrics.json` memiliki `total_sampel_valid = 0`, sehingga metrik harga, yield, pertumbuhan, dan ROI disembunyikan dan peta memakai data resmi serta data terbuka.
- Untuk menguji choropleth, skala negatif, sparkline, dan klaster spasial secara lokal, buka URL dengan flag **`?dev=1`** (mis. `http://127.0.0.1:4173/?dev=1`). Data uji berasal dari `docs/dev/fixture.js`, tidak dimuat di mode produksi, dan menampilkan lencana **`DATA UJI`**.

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
| **[Wikimedia Commons](https://commons.wikimedia.org/)**, foto asli | **233 kelurahan** punya foto sendiri, **34** memakai foto kelurahan terdekat di kecamatan yang sama dan asalnya ditulis (`WebP 640×360`, `7,1 MB`, dimuat satu per satu) | Foto `2008 – 2026` | `2026-12-26` | CC0, CC BY, CC BY-SA, atau domain publik; nama fotografer, lisensi, dan tautan ada di tiap foto. Dipotong dan diperkecil. Lokasi mengikuti koordinat pengunggah, dan keadaan sekarang bisa sudah berubah. |
| **OpenStreetMap: ruang hijau, toko, tempat makan** (`ODbL 1.0`) | **261 kelurahan daratan** (`lingkungan_jakarta.json`, `14,0 KB`): 2.853 bidang hijau, 2.295 toko dan pasar, 4.107 tempat makan | Data OSM `2026-12-26` | `2026-12-26` | Kelengkapan OSM berbeda antarwilayah, jadi angka kecil bisa berarti belum dipetakan. Ruang hijau memuat taman, hutan kota, tanah rekreasi, dan pemakaman. |
| **[Copernicus DEM GLO-90](https://open-meteo.com/en/docs/elevation-api)** lewat Open-Meteo (`CC BY 4.0`) | **267 kelurahan**, median dari 3.786 titik contoh | Resolusi 90 m | `2026-12-26` | Mengukur permukaan, jadi atap gedung dan pohon ikut terhitung. |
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

# 4c. (Opsional) Ambil ulang ketinggian, ruang hijau, toko, & tempat makan (pustaka standar, sekitar 10 menit)
python data-pipeline/fetch_lingkungan.py

# 4d. (Opsional) Ambil ulang foto kelurahan sesuai data/templates/kelurahan_media_sources.csv (butuh Pillow)
python data-pipeline/fetch_kelurahan_media.py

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
