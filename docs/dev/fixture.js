/**
 * FIXTURE DATA UJI — HANYA aktif jika URL memuat ?dev=1.
 * Tidak pernah diimpor atau tampil di mode produksi.
 * Menghasilkan nilai deterministik positif & negatif agar seluruh skala
 * City Light (7 langkah amber + cyan negatif + sparkline + Moran/LISA) dapat diuji.
 */

export function buildDevFixture(baseRegionMetrics, spatialWeights) {
  let seed = 42026;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const landmarkIds = new Set([
    '31.71.01.1001', // Gambir
    '31.71.06.1003', // Kebon Sirih
    '31.71.07.1001', // Gelora
    '31.72.05.1003', // Ancol
    '31.72.01.1001', // Kamal Muara
    '31.75.10.1006', // Ceger
    '31.01.01.1001', // Pulau Panggang
    '31.71.06.1001', // Menteng
    '31.74.02.1002', // Karet Semanggi
    '31.72.01.1003', // Pluit
  ]);

  const kelurahan = baseRegionMetrics.kelurahan.map((k) => {
    // Sisakan ~18% kelurahan kosong (di luar landmark terverifikasi) untuk menguji state data kosong berdampingan
    const r = rand();
    if (r < 0.18 && !landmarkIds.has(k.kode_kel)) return { ...k };
    const sw = spatialWeights?.kelurahan?.[k.kode_kel];
    const dist = sw ? sw.jarak_scbd_km : 10;
    const basePrice = Math.max(9.5, 48 - dist * 1.45 + (rand() - 0.5) * 14);
    const priceIdr = Math.round(basePrice * 1e6);
    const grossYield = Number((3.4 + (dist * 0.11) + (rand() - 0.5) * 2.4).toFixed(2));
    const sewaM2 = Math.round((grossYield / 100) * priceIdr);
    // Sebagian kelurahan diberi pertumbuhan & ROI negatif untuk menguji skala cyan
    const yoy = Number((-3.8 + (rand() * 11.5) - dist * 0.08).toFixed(2));
    const roi = Number((grossYield * 0.72 + yoy - 2.5 + (rand() - 0.5) * 3.0).toFixed(2));
    const nList = 4 + Math.floor(rand() * 22);
    const nSewa = 2 + Math.floor(rand() * 12);

    const trend = [];
    let cur = basePrice * 0.86;
    for (let t = 0; t < 7; t += 1) {
      cur *= 1 + (yoy / 100) * 0.28 + (rand() - 0.5) * 0.015;
      trend.push(Number(cur.toFixed(2)));
    }
    trend.push(Number((priceIdr / 1e6).toFixed(2)));

    return {
      ...k,
      status_data: 'data_uji_dev',
      n_listing: nList,
      n_sewa: nSewa,
      n_njop: 0,
      median_harga_m2_idr: priceIdr,
      median_sewa_m2_thn_idr: sewaM2,
      median_sewa_tahunan_idr: sewaM2 * 90,
      gross_yield_pct: Math.max(1.2, grossYield),
      pertumbuhan_yoy_pct: yoy,
      estimasi_roi_pct: roi,
      trend_harga_m2_jt: trend,
      tanggal_update_terbaru: '2026-12-20',
      peringkat_keandalan: nList + nSewa >= 20 ? 'Tinggi' : nList + nSewa >= 8 ? 'Sedang' : 'Rendah',
    };
  });

  const filled = kelurahan.filter((k) => k.median_harga_m2_idr);
  const kota = baseRegionMetrics.kota.map((w) => {
    const sub = filled.filter((k) => k.wilayah_id === w.id);
    if (!sub.length) return { ...w };
    const med = Math.round(sub.reduce((a, b) => a + b.median_harga_m2_idr, 0) / sub.length);
    const avgY = Number((sub.reduce((a, b) => a + b.gross_yield_pct, 0) / sub.length).toFixed(2));
    return {
      ...w,
      status_data: 'data_uji_dev',
      kelurahan_terisi: sub.length,
      n_listing: sub.reduce((a, b) => a + b.n_listing, 0),
      n_sewa: sub.reduce((a, b) => a + b.n_sewa, 0),
      median_harga_m2_idr: med,
      gross_yield_pct: avgY,
      tanggal_update_terbaru: '2026-12-20',
      peringkat_keandalan: 'Sedang',
    };
  });

  return {
    ...baseRegionMetrics,
    metadata: {
      ...baseRegionMetrics.metadata,
      sumber: 'FIXTURE DATA UJI (?dev=1) — BUKAN DATA ASLI',
      periode: 'Simulasi UI lokal',
    },
    ringkasan_validasi: {
      ...baseRegionMetrics.ringkasan_validasi,
      total_sampel_valid: filled.reduce((a, b) => a + b.n_listing + b.n_sewa, 0),
      jumlah_kelurahan_terisi: filled.length,
    },
    kota,
    wilayah: kota,
    kelurahan,
  };
}
