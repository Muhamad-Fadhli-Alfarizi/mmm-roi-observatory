/**
 * Daftar lapisan peta: nama, kelompok, penjelasan, dan cara membaca nilainya.
 * Dipakai menu lapisan, panel wilayah, grafik di bawah peta, dan tooltip.
 */

import { getMetricValue, LISA_COLORS } from './jakarta-map.js';

export const LAPISAN = {
  harga: { grup: 'Nilai', nama: 'Harga sampel', ket: 'Median harga per m² dari sampel yang kamu muat.', sampel: true },
  yield: { grup: 'Nilai', nama: 'Yield sewa', ket: 'Sewa setahun dibagi harga, dari sampel yang kamu muat.', sampel: true },
  growth: { grup: 'Nilai', nama: 'Pertumbuhan harga', ket: 'Perubahan harga setahun dari sampel yang kamu muat.', sampel: true },
  roi: { grup: 'Nilai', nama: 'ROI', ket: 'Estimasi imbal hasil setahun dari sampel yang kamu muat.', sampel: true },
  njop: { grup: 'Nilai', nama: 'Nilai tanah (NJOP)', ket: 'Nilai tanah per m² untuk pajak tahun 2026. Bukan harga pasar.' },
  banjir: { grup: 'Risiko', nama: 'Banjir tercatat', ket: 'Jumlah kejadian Jan–Sep 2025 dan Jan–Mar 2026. Tanpa catatan bukan berarti bebas banjir.' },
  tinggi: { grup: 'Risiko', nama: 'Ketinggian', ket: 'Meter di atas permukaan laut dari data satelit. Atap gedung ikut terukur, jadi ini perkiraan.' },
  transit: { grup: 'Akses', nama: 'Transit', ket: 'Skor kedekatan ke stasiun rel (70%) dan halte Transjakarta (30%).' },
  amenities: { grup: 'Akses', nama: 'Fasilitas', ket: 'Skor kedekatan ke rumah sakit, mal, kampus, dan sekolah.' },
  harian: { grup: 'Akses', nama: 'Belanja & makan', ket: 'Jumlah toko, pasar, dan tempat makan di OpenStreetMap dalam 1 km dari titik tengah kelurahan.' },
  padat: { grup: 'Lingkungan', nama: 'Kepadatan penduduk', ket: 'Jiwa per km² tahun 2019, data terbaru yang tersedia per kelurahan.' },
  hijau: { grup: 'Lingkungan', nama: 'Ruang hijau', ket: 'Bagian luas kelurahan yang berupa taman, hutan kota, atau pemakaman di OpenStreetMap.' },
  klaster: { grup: 'Pola', nama: 'Klaster wilayah', ket: 'K-Means dari nilai tanah, keragamannya, kepadatan, banjir, dan jarak stasiun. Batas antarklaster tidak tegas.' },
  lisa: { grup: 'Pola', nama: 'Pola spasial (LISA)', ket: 'Kelurahan yang nilainya mirip atau berbeda dari tetangganya.' },
};

export const GRUP_LAPISAN = ['Nilai', 'Risiko', 'Akses', 'Lingkungan', 'Pola'];
export const LAPISAN_KATEGORI = new Set(['klaster', 'lisa']);

export const LISA_WARNA = LISA_COLORS;
export const LISA_NAMA = {
  HH: 'Tinggi, sekitarnya tinggi',
  LL: 'Rendah, sekitarnya rendah',
  HL: 'Tinggi, sekitarnya rendah',
  LH: 'Rendah, sekitarnya tinggi',
  NS: 'Tidak ada pola jelas',
};

export const KOTA = [
  ['jkt_pusat', 'Pusat'],
  ['jkt_utara', 'Utara'],
  ['jkt_barat', 'Barat'],
  ['jkt_selatan', 'Selatan'],
  ['jkt_timur', 'Timur'],
];

/** Pembaca nilai satu lapisan untuk satu kelurahan. */
export function pembacaNilai(metric, { lisaByKode = {}, trMap = {}, amMap = {} } = {}) {
  return (k) => getMetricValue(k, lisaByKode[k.kode_kel], metric, trMap[k.kode_kel], amMap[k.kode_kel]);
}

export function median(arr) {
  if (!arr.length) return null;
  const a = arr.slice().sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Persen kelurahan daratan lain yang nilainya lebih rendah. */
export function persentil(nilai, semua) {
  if (nilai === null || nilai === undefined || semua.length < 2) return null;
  return Math.round((semua.filter((v) => v < nilai).length / (semua.length - 1)) * 100);
}

function peringkat(arr) {
  const idx = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(arr.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j += 1;
    for (let q = i; q <= j; q += 1) r[idx[q][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}

/** Korelasi peringkat Spearman; nilai kembar memakai peringkat rata-rata. */
export function spearman(x, y) {
  const n = x.length;
  if (n < 3) return null;
  const a = peringkat(x);
  const b = peringkat(y);
  const m = (n + 1) / 2;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i += 1) {
    sab += (a[i] - m) * (b[i] - m);
    saa += (a[i] - m) ** 2;
    sbb += (b[i] - m) ** 2;
  }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : null;
}
