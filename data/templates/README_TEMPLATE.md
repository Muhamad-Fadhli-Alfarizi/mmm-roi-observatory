# Panduan Pengisian Template CSV (Sampel Sah Pengguna)

Harga transaksi riil dan harga sewa per kecamatan di DKI Jakarta tidak tersedia sebagai *open data* gratis, dan data NJOP rinci Bapenda DKI Jakarta hanya dapat dicek per NOP. Proyek ini **tidak melakukan scraping portal properti** dan **tidak mengisi data tiruan**.

Jika Anda mengumpulkan sampel observasi sendiri secara sah (mis. survei lapangan, catatan broker resmi, atau pengumuman NJOP resmi), ikuti langkah berikut:

1. **Salin** file template dari `data/templates/` ke `data/user/`:
   - `listing_samples.csv` (harga penawaran jual)
   - `rental_samples.csv` (harga penawaran sewa tahunan)
   - `njop_wilayah.csv` (rentang NJOP bumi resmi per m²)
2. **Gunakan kode kolom `wilayah` yang valid** (tepat salah satu dari 6 nilai ini):
   - `jkt_pusat` (Jakarta Pusat)
   - `jkt_selatan` (Jakarta Selatan)
   - `jkt_barat` (Jakarta Barat)
   - `jkt_timur` (Jakarta Timur)
   - `jkt_utara` (Jakarta Utara)
   - `kep_seribu` (Kepulauan Seribu)
3. **Kolom wajib & aturan validasi:**
   - `harga_jual_idr` > `10000000`, `sewa_tahunan_idr` > `1000000`, `luas_bangunan_m2` >= `10`.
   - `sumber_url` tidak boleh kosong (cantumkan tautan sumber asli atau referensi dokumen resmi).
   - `tanggal_catat` format ISO `YYYY-MM-DD` (tidak boleh tanggal masa depan).
   - Nilai `jenis_properti`: `rumah`, `apartemen`, atau `tanah`.
4. **Jalankan agregasi:**
   ```bash
   Rscript data-pipeline/04_aggregate_user_samples.R
   ```
   Dashboard di `docs/` otomatis membaca hasil agregasi (`median`, `IQR`, jumlah sampel `n`, `gross yield`, dan peringkat keandalan) dari `docs/data/region_metrics.json`.

**Peringatan Keandalan:**
- `Tinggi`: `n >= 20` sampel dan pembaruan terbaru `<= 90` hari.
- `Sedang`: `n >= 5` sampel dan pembaruan terbaru `<= 180` hari.
- `Rendah`: `n < 5` sampel atau data lebih lama dari `180` hari (termasuk `n = 0`).
- Ingat: **harga listing adalah harga penawaran, bukan harga transaksi final.**
