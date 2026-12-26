import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MIN_SPATIAL_KELURAHAN,
  computeGlobalMoran,
  computeLocalMoranLisa,
  computeKelurahanPriceRelationships,
  analyzeSpatialPricing,
  analyzeSpatialNjop,
  parseUserListingCsv,
  buildBlankListingCsvTemplate,
} from '../docs/js/spatial-stats.js';
import { LAPISAN, GRUP_LAPISAN, median, persentil, spearman, pembacaNilai } from '../docs/js/layers.js';

function makeGrid4x4Weights() {
  const n = 16;
  const W = Array.from({ length: n }, () => []);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const i = r * 4 + c;
      const nbrs = [];
      if (r > 0) nbrs.push((r - 1) * 4 + c);
      if (r < 3) nbrs.push((r + 1) * 4 + c);
      if (c > 0) nbrs.push(r * 4 + (c - 1));
      if (c < 3) nbrs.push(r * 4 + (c + 1));
      const w = 1 / nbrs.length;
      W[i] = nbrs.map((j) => ({ j, w, fallback: false }));
    }
  }
  return W;
}

test('computeGlobalMoran mendeteksi klaster positif, pola catur negatif, & deterministik', () => {
  const W = makeGrid4x4Weights();

  // Kiri rendah (10), kanan tinggi (40) -> klaster positif kuat
  const clustered = [];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      clustered.push(c < 2 ? 10 : 40);
    }
  }
  const m1 = computeGlobalMoran(clustered, W, { permutations: 499, seed: 12345 });
  const m2 = computeGlobalMoran(clustered, W, { permutations: 499, seed: 12345 });
  assert.ok(m1.I > 0.55, `Expected I > 0.55, got ${m1.I}`);
  assert.ok(m1.pValue < 0.01, `Expected p < 0.01, got ${m1.pValue}`);
  assert.equal(m1.kategori, 'Mengelompok Positif (Signifikan)');
  assert.deepEqual(m1, m2);

  // Papan catur -> autokorelasi negatif kuat
  const checker = [];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      checker.push((r + c) % 2 === 0 ? 10 : 40);
    }
  }
  const mNeg = computeGlobalMoran(checker, W, { permutations: 499, seed: 12345 });
  assert.ok(mNeg.I < -0.55, `Expected I < -0.55, got ${mNeg.I}`);
  assert.ok(mNeg.pValue < 0.01, `Expected p < 0.01, got ${mNeg.pValue}`);
  assert.equal(mNeg.kategori, 'Menyebar Negatif (Signifikan)');
});

test('computeLocalMoranLisa mengklasifikasikan HH, LL, HL, LH & spatial lag', () => {
  const W = makeGrid4x4Weights();
  // Grid dasar rendah (10jt) di kiri, tinggi (50jt) di kanan, plus 1 outlier HL (idx 0) & LH (idx 15)
  const prices = [
    60e6, 10e6, 50e6, 50e6,
    10e6, 10e6, 50e6, 50e6,
    10e6, 10e6, 50e6, 50e6,
    10e6, 10e6, 50e6, 5e6,
  ];
  const items = prices.map((p, idx) => ({
    kode_kel: `31.71.01.${1000 + idx}`,
    nama_kel: `Kel ${idx}`,
    nama_kec: 'Kec Uji',
    wilayah_id: idx % 4 < 2 ? 'jkt_barat' : 'jkt_selatan',
    nama_kota: idx % 4 < 2 ? 'Jakarta Barat' : 'Jakarta Selatan',
    median_harga_m2_idr: p,
  }));

  const rows = computeLocalMoranLisa(items, W, { permutations: 399, seed: 99, alpha: 0.05 });
  assert.equal(rows.length, 16);
  // idx 0 (60jt dikelilingi 10jt & 10jt) -> kuadran mentah HL & selisihTetanggaPct > 0
  assert.equal(rows[0].kuadranMentah, 'HL');
  assert.equal(rows[0].lagHargaM2, 10e6);
  assert.equal(rows[0].selisihTetanggaPct, 500);
  // idx 15 (5jt dikelilingi 50jt & 50jt) -> kuadran mentah LH & selisihTetanggaPct < 0
  assert.equal(rows[15].kuadranMentah, 'LH');
  assert.equal(rows[15].lagHargaM2, 50e6);
  assert.equal(rows[15].selisihTetanggaPct, -90);
  // idx 7 (50jt dikelilingi 50jt semua) -> HH
  assert.equal(rows[7].kuadranMentah, 'HH');
  // idx 8 (10jt dikelilingi 10jt semua) -> LL
  assert.equal(rows[8].kuadranMentah, 'LL');
});

test('computeKelurahanPriceRelationships menghitung korelasi jarak SCBD & eta2 kota', () => {
  const sw = { kelurahan: {} };
  const items = [];
  const lisaRows = [];
  for (let i = 0; i < 10; i += 1) {
    const code = `31.74.01.${1001 + i}`;
    const dist = i + 1;
    const price = (40 - dist * 3) * 1e6;
    const wilayahId = i < 5 ? 'jkt_selatan' : 'jkt_timur';
    sw.kelurahan[code] = { lat: -6.22, lng: 106.81, jarak_scbd_km: dist };
    items.push({
      kode_kel: code,
      nama_kel: `Kel ${i}`,
      nama_kec: 'Kec',
      wilayah_id: wilayahId,
      nama_kota: wilayahId === 'jkt_selatan' ? 'Jakarta Selatan' : 'Jakarta Timur',
      median_harga_m2_idr: price,
    });
    lisaRows.push({
      kode_kel: code,
      lagHargaM2Jt: 40 - Math.min(dist + 0.5, 10) * 3,
    });
  }

  const rel = computeKelurahanPriceRelationships(items, sw, lisaRows);
  assert.ok(rel.olsDistance.r < -0.99, `Expected r < -0.99, got ${rel.olsDistance.r}`);
  assert.ok(rel.eta2Kota > 0.7, `Expected eta2 > 0.7, got ${rel.eta2Kota}`);
  assert.equal(rel.jumlahKotaTerwakili, 2);
});

test('analyzeSpatialPricing mengembalikan status sampel_tidak_cukup bila < 8 kelurahan', () => {
  const regionMetrics = {
    kelurahan: Array.from({ length: 5 }, (_, i) => ({
      kode_kel: `31.71.01.100${i}`,
      nama_kel: `K${i}`,
      nama_kec: 'C',
      wilayah_id: 'jkt_pusat',
      nama_kota: 'Jakarta Pusat',
      median_harga_m2_idr: 25e6,
    })),
  };
  const res = analyzeSpatialPricing(regionMetrics, { kelurahan: {} });
  assert.equal(res.status, 'sampel_tidak_cukup');
  assert.equal(res.minRequired, MIN_SPATIAL_KELURAHAN);
  assert.equal(res.nKelurahanTeramati, 5);
  assert.equal(res.globalMoran, null);
});

test('parseUserListingCsv memvalidasi baris secara ketat dan mengagregasi kelurahan & kota', () => {
  const baseRegionMetrics = {
    metadata: { sumber: 'repo', periode: 'kosong' },
    ringkasan_validasi: { total_sampel_valid: 0, jumlah_kelurahan_terisi: 0 },
    kota: [
      { id: 'jkt_pusat', nama: 'Jakarta Pusat', kelurahan_terisi: 0, n_listing: 0, n_sewa: 0, n_njop: 0 },
      { id: 'jkt_selatan', nama: 'Jakarta Selatan', kelurahan_terisi: 0, n_listing: 0, n_sewa: 0, n_njop: 0 },
    ],
    kelurahan: [
      { kode_kel: '31.71.06.1001', nama_kel: 'Menteng', wilayah_id: 'jkt_pusat', nama_kota: 'Jakarta Pusat', status_data: 'belum_tersedia', n_listing: 0, n_sewa: 0, n_njop: 0, median_sewa_m2_thn_idr: null },
      { kode_kel: '31.74.06.1001', nama_kel: 'Senayan', wilayah_id: 'jkt_selatan', nama_kota: 'Jakarta Selatan', status_data: 'belum_tersedia', n_listing: 0, n_sewa: 0, n_njop: 0, median_sewa_m2_thn_idr: null },
    ],
  };

  const csv = [
    buildBlankListingCsvTemplate().trim(),
    '31.71.06.1001,Menteng,jkt_pusat,Menteng,rumah,5000000000,100,100,SHM,baik,Contoh,"https://example.com/1",2026-11-10,"ok"',
    ',Senayan,jkt_selatan,Kebayoran Baru,apartemen,4000000000,0,80,SHM,baik,Contoh,"https://example.com/2",2026-11-11,"via nama"',
    '31.71.06.1001,Menteng,jkt_pusat,Menteng,rumah,5000000,100,100,SHM,baik,Tolak,"https://example.com/3",2026-11-10,"harga terlalu kecil"',
    '31.71.06.1001,Menteng,jkt_pusat,Menteng,rumah,3000000000,50,5,SHM,baik,Tolak,"https://example.com/4",2026-11-10,"luas < 10"',
    '31.71.06.1001,Menteng,jkt_pusat,Menteng,rumah,3000000000,50,50,SHM,baik,Tolak,"",2026-11-10,"url kosong"',
    '31.71.06.1001,Menteng,jkt_pusat,Menteng,rumah,3000000000,50,50,SHM,baik,Tolak,"https://example.com/5",2099-01-01,"tanggal masa depan"',
  ].join('\n');

  const { regionMetrics, laporan } = parseUserListingCsv(csv, baseRegionMetrics);
  assert.equal(laporan.barisValid, 2);
  assert.equal(laporan.barisDitolak, 4);
  assert.equal(laporan.kelurahanTerisi, 2);

  const menteng = regionMetrics.kelurahan.find((k) => k.kode_kel === '31.71.06.1001');
  const senayan = regionMetrics.kelurahan.find((k) => k.kode_kel === '31.74.06.1001');
  assert.equal(menteng.median_harga_m2_idr, 50000000);
  assert.equal(senayan.median_harga_m2_idr, 50000000);
  assert.equal(baseRegionMetrics.kelurahan[0].median_harga_m2_idr, undefined);
});

const bacaData = (nama) => JSON.parse(fs.readFileSync(new URL(`../docs/data/${nama}`, import.meta.url), 'utf8'));

test('official_context_jakarta.json memuat 267 kelurahan dengan NJOP berurutan & klaster konsisten', () => {
  const off = bacaData('official_context_jakarta.json');
  const kode = Object.keys(off.kelurahan);
  assert.deepEqual(kode.sort(), bacaData('region_metrics.json').kelurahan.map((k) => k.kode_kel).sort());
  const jumlah = off.klaster.label.map(() => 0);
  for (const [k, r] of Object.entries(off.kelurahan)) {
    assert.equal(r.nj.length, 5);
    assert.ok(r.nj.every((v, i) => v > 0 && (i === 0 || v >= r.nj[i - 1])), k);
    assert.equal(r.bj.length, off.metadata.bulan_banjir.length);
    assert.ok(r.pd > 0, k);
    assert.equal(r.k === null, k.startsWith('31.01'), k);
    if (r.k !== null) jumlah[r.k] += 1;
  }
  assert.deepEqual(jumlah, off.klaster.jumlah);
  assert.equal(Object.values(off.kelurahan).flatMap((r) => r.bj).reduce((a, b) => a + b, 0), 625);
});

test('analyzeSpatialNjop memakai 261 kelurahan daratan, koreksi FDR, & lag dalam rupiah', () => {
  const off = bacaData('official_context_jakarta.json').kelurahan;
  const rm = bacaData('region_metrics.json');
  const metrics = { ...rm, kelurahan: rm.kelurahan.map((k) => ({ ...k, resmi: off[k.kode_kel] })) };
  const res = analyzeSpatialNjop(metrics, bacaData('spatial_weights_jakarta.json'));
  assert.equal(res.status, 'aktif');
  assert.equal(res.basis, 'njop');
  assert.equal(res.nKelurahanTeramati, 261);
  assert.ok(res.globalMoran.I > 0.6 && res.globalMoran.I < 0.7);
  assert.equal(res.globalMoran.pValue, 0.001);
  assert.equal(Object.values(res.lisaCounts).reduce((a, b) => a + b, 0), 261);
  for (const r of res.lisaRows) {
    assert.ok(r.qValue >= r.pValue - 1e-4);
    assert.equal(r.klaster === 'NS', !(r.qValue < 0.05), r.nama_kel);
  }
  assert.ok(res.lisaRows.every((r) => r.lagHargaM2 > 1e6));
});

test('median, persentil, dan spearman sesuai hitungan tangan', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
  assert.equal(persentil(30, [10, 20, 30, 40, 50]), 50);
  assert.equal(persentil(10, [10, 20, 30, 40, 50]), 0);
  assert.equal(spearman([1, 2, 3, 4], [10, 100, 1000, 10000]), 1);
  assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  // Nilai kembar memakai peringkat rata-rata: peringkat x = 1,5 1,5 3 4
  assert.ok(Math.abs(spearman([1, 1, 2, 3], [1, 2, 3, 4]) - 0.9486832980505138) < 1e-12);
  assert.equal(spearman([1, 1, 1], [1, 2, 3]), null);
});

test('tiap lapisan peta punya nama, penjelasan, kelompok, dan nilai dari data repo', () => {
  const baca = (f) => JSON.parse(fs.readFileSync(new URL(`../docs/data/${f}.json`, import.meta.url), 'utf8'));
  const resmi = baca('official_context_jakarta').kelurahan;
  const ling = baca('lingkungan_jakarta').kelurahan;
  const trMap = baca('transit_accessibility').kelurahan;
  const amMap = baca('amenities_jakarta').kelurahan;
  const kode = '31.71.06.1001';
  const menteng = { kode_kel: kode, resmi: resmi[kode], ling: ling[kode] };
  for (const [m, l] of Object.entries(LAPISAN)) {
    assert.ok(l.nama && l.ket && GRUP_LAPISAN.includes(l.grup), m);
    if (l.sampel || m === 'lisa') continue;
    assert.ok(Number.isFinite(pembacaNilai(m, { trMap, amMap })(menteng)), m);
  }
});
