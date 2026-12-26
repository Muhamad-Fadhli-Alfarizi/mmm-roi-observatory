# Panduan Pengisian Template CSV (Skala 267 Kelurahan DKI Jakarta)

Harga transaksi riil dan harga sewa per kelurahan di DKI Jakarta tidak tersedia sebagai *open data* gratis, dan data NJOP rinci Bapenda DKI Jakarta hanya dapat dicek per NOP. Proyek ini **tidak melakukan scraping portal properti** dan **tidak mengisi data tiruan**.

Jika Anda mengumpulkan sampel observasi sendiri secara sah (survei lapangan, catatan broker resmi, atau pengumuman NJOP resmi), tersedia **2 cara**:

### Cara Cepat (Direkomendasikan): Template Excel (`template_sampel_jakarta.xlsx`)
1. Salin [`template_sampel_jakarta.xlsx`](./template_sampel_jakarta.xlsx) ke `data/user/template_sampel_jakarta.xlsx`.
2. Buka di **Excel** atau **Google Sheets** — workbook ramping **4 sheet** (`Panduan`, `Progres_267_Kelurahan`, `Listing_Jual`, `Sewa_Tahunan`). **Seluruh 267 kelurahan DKI Jakarta** sudah terisi rapi urut kota → kecamatan → kelurahan dengan **`4` sampel jual + `4` sampel sewa per kelurahan** (`1.068` baris masing-masing), dropdown validasi, rumus otomatis `Rp/m²`, `sewa/bln`, `status`, dan ringkasan progres di sheet `Panduan`.
3. Konversi otomatis ke CSV lalu agregasi:
   ```bash
   python data-pipeline/import_excel_to_csv.py
   Rscript data-pipeline/04_aggregate_user_samples.R
   ```
   Kolom opsional CSV (`sertifikat`, `kondisi`, `furnish`, `catatan`) otomatis diisi kosong saat dikonversi agar tetap kompatibel dengan skema pipeline & tab Data.

### Daftar Prioritas 40 Kelurahan (`priority_40_kelurahan.csv`)
Untuk memulai agar peta choropleth, Moran's I, dan LISA langsung bermakna secara statistik tanpa harus mengisi seluruh 267 kelurahan sekaligus, prioritaskan **40 kelurahan aktif** (8 kelurahan per kota daratan) pada [`priority_40_kelurahan.csv`](./priority_40_kelurahan.csv) — lengkap dengan `kode_kel`, jarak ke SCBD, stasiun MRT/LRT/KRL terdekat (OSM `ODbL 1.0`), serta target minimum (`3` listing jual & `2` listing sewa per kelurahan).

> **Catatan data NJOP/ZNT terbuka:** Hingga `2026-12-26`, Bapenda DKI Jakarta (`petapajak.jakarta.go.id` / `satudata.jakarta.go.id`) dan Bhumi ATR/BPN belum menyediakan unduhan CSV/GeoJSON publik tanpa autentikasi untuk agregasi NJOP/ZNT per kelurahan. Karena itu, acuan NJOP dapat dicatat manual per kelurahan lewat `njop_wilayah.csv`.

1. **Salin** file template dari `data/templates/` ke `data/user/`:
   - `listing_samples.csv` (harga penawaran jual)
   - `rental_samples.csv` (harga penawaran sewa tahunan)
   - `njop_wilayah.csv` (rentang NJOP bumi resmi per m²)
2. **Identifikasi Kelurahan (sangat disarankan):**
   - Isi kolom `kode_kel` dengan kode Kemendagri 13 karakter (mis. `31.71.06.1001` untuk *Menteng*, `31.74.07.1001` untuk *Kebayoran Baru / Selong*), **atau** isi nama `kelurahan` + `wilayah`.
   - Kode `wilayah` yang valid (6 kota/kabupaten administrasi):
     `jkt_pusat`, `jkt_selatan`, `jkt_barat`, `jkt_timur`, `jkt_utara`, `kep_seribu`.
3. **Aturan validasi otomatis:**
   - `harga_jual_idr > 10000000`, `sewa_tahunan_idr > 1000000`, `luas_bangunan_m2 >= 10`.
   - `sumber_url` wajib diisi (tautan sumber asli atau referensi dokumen resmi).
   - `tanggal_catat` format ISO `YYYY-MM-DD` (tidak boleh tanggal masa depan).
4. **Jalankan agregasi:**
   ```bash
   Rscript data-pipeline/04_aggregate_user_samples.R
   ```
   Skrip akan mencocokkan setiap observasi ke **267 kelurahan**, sekaligus menghitung *rollup* otomatis ke **6 kota/kabupaten administrasi**, lengkap dengan median, IQR, gross yield, dan peringkat keandalan (`Tinggi / Sedang / Rendah`).
