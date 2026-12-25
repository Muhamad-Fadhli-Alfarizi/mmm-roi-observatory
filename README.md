# Jakarta Asset ROI

**Observatorium & Kalkulator ROI Properti Residensial DKI Jakarta (Data Terbuka)**

> Portofolio Slot `#03` — Muhamad Fadhli Alfarizi (Statistika, Universitas Padjadjaran).  
> Repo URL tetap memakai slug lama sesuai instruksi: `https://github.com/Muhamad-Fadhli-Alfarizi/mmm-roi-observatory`  
> Live GitHub Pages: `https://muhamad-fadhli-alfarizi.github.io/mmm-roi-observatory/`

---

## Ringkasan Proyek

**Jakarta Asset ROI** (dikoreksi dari *"Jakarta Assets ROI"* karena dalam bahasa Inggris, *noun adjunct* sebelum *ROI* lazim berbentuk tunggal: **Asset**) adalah observatorium web statis berbahasa Indonesia untuk membantu investor individu mengevaluasi properti residensial di **6 wilayah administrasi Provinsi DKI Jakarta** secara jujur, transparan, dan bebas data tiruan.

- **`01 Ringkasan`** — Kondisi pasar primer resmi Bank Indonesia (SHPR TW II 2026), 4 KPI bersumber + tanggal akses, peta choropleth 6 wilayah DKI Jakarta, grafik tren IHPR (`Jabodebek-Banten` vs Nasional per tipe rumah), serta skema pembelian & hambatan penjualan.
- **`02 Kinerja Wilayah`** — Peta choropleth interaktif 6 wilayah (5 kota administrasi daratan + Kepulauan Seribu dalam inset utara), inspector detail, tabel perbandingan wilayah jujur (*"Data belum tersedia"* bila CSV pengguna kosong), dan konteks spasial 18 kota SHPR BI.
- **`03 Kalkulator ROI`** — Input lengkap (harga, jenis, wilayah, luas, status BPHTB, rasio NJOP, skema Tunai/KPR, sewa opsional, vacancy, IPL, periode, pertumbuhan harga, inflasi, komisi jual, volatilitas), konfigurasi pajak dari `docs/config/tax.json`, **peringatan asumsi ekstrem**, output ROI Total, IRR, ROI Riil, Gross/Net Yield, Cash-on-Cash, titik impas, **simulasi Monte Carlo 2.000 iterasi (P10/P50/P90)**, dan perbandingan vs Deposito, SBN, Emas, & IHSG (semua tingkat pembanding dapat diedit).
- **`04 Kepercayaan Data & Model`** — Tabel sumber lengkap, peringkat keandalan (`Tinggi/Sedang/Rendah`) per wilayah/metrik, disclaimer tegas (**bukan nasihat keuangan**), serta accordion teknis berisi `config/tax.json`, rumus keuangan, dan panduan pengisian template CSV.

---

## Sumber Data Nyata & Keterbatasan

| Sumber Data | Cakupan | Periode | Tanggal Akses | Keterbatasan |
| :--- | :--- | :--- | :--- | :--- |
| **Bank Indonesia — SHPR TW II 2026 (PDF resmi 6 hal.)** | Nasional (18 kota) & agregat `Jabodebek-Banten` | `2021-Q1 – 2026-Q2` (Nas) / `2022-Q1 – 2026-Q2` (Jab) | `2026-12-25` | Hanya harga **pasar primer** (developer); Jakarta digabung dalam Jabodebek-Banten (bukan per kota/kecamatan). |
| **geoBoundaries IDN ADM2** (`CC BY 3.0 IGO`) | 6 wilayah administrasi DKI Jakarta | Representasi `2020` | `2026-12-25` | Tingkat Kota/Kabupaten Administrasi (ADM2), bukan kecamatan. |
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

# 3. Uji mesin kalkulator ROI, KPR, pajak DKI, & simulasi Monte Carlo
node --test tests/test_roi_engine.mjs

# 4. (Opsional) Ekstrak ringkasan PDF SHPR BI terbaru di data-pipeline/raw/bi_shpr/
python data-pipeline/extract_shpr_pdf.py

# 5. Jalankan lokal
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
