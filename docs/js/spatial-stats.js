/**
 * Modul Statistik Spasial & Parser CSV Lokal — Jakarta Asset ROI
 *
 * Murni ES module tanpa dependensi DOM agar dapat diuji langsung di Node.js.
 * Metrik harga dihitung HANYA dari data nyata pengguna (data/user/listing_samples.csv
 * atau impor CSV lokal di browser). Moran's I, LISA, dan regresi jarak/lag memakai
 * sampel itu, atau NJOP bumi 2026 resmi selama sampel belum cukup.
 * Tidak pernah mengarang angka harga/sewa.
 */

export const MIN_SPATIAL_KELURAHAN = 8;
const EARTH_RADIUS_KM = 6371.0088;

const VALID_KOTA_IDS = new Set([
  'jkt_pusat',
  'jkt_selatan',
  'jkt_barat',
  'jkt_timur',
  'jkt_utara',
  'kep_seribu',
]);

export const LISTING_CSV_HEADERS = [
  'kode_kel',
  'kelurahan',
  'wilayah',
  'kecamatan',
  'jenis_properti',
  'harga_jual_idr',
  'luas_tanah_m2',
  'luas_bangunan_m2',
  'sertifikat',
  'kondisi',
  'sumber_nama',
  'sumber_url',
  'tanggal_catat',
  'catatan',
];

/** PRNG deterministik Mulberry32 untuk uji permutasi yang dapat direproduksi. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = Math.PI / 180;
  const rlat1 = lat1 * toRad;
  const rlat2 = lat2 * toRad;
  const dlat = (lat2 - lat1) * toRad;
  const dlng = (lng2 - lng1) * toRad;
  const a =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(rlat1) * Math.cos(rlat2) * Math.sin(dlng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Bangun matriks bobot baris-ternormalisasi (row-standardized W) untuk subset
 * kelurahan yang memiliki data harga jual/m².
 * - Prioritaskan tetangga Queen/k-NN dari spatialWeights yang juga teramati.
 * - Jika suatu kelurahan terisolasi di subset sampel renggang (sparse), gunakan
 *   fallback k-NN (k = min(fallbackK, n-1)) berdasarkan jarak Haversine.
 */
export function buildActiveWeights(observedItems, spatialWeights, fallbackK = 4) {
  const n = observedItems.length;
  const idxByKode = new Map();
  observedItems.forEach((item, i) => idxByKode.set(item.kode_kel, i));

  const W = Array.from({ length: n }, () => []);
  let usedSparseFallbackCount = 0;

  for (let i = 0; i < n; i += 1) {
    const kode = observedItems[i].kode_kel;
    const swItem = spatialWeights?.kelurahan?.[kode];
    const direct = [];

    if (swItem && Array.isArray(swItem.tetangga)) {
      for (const edge of swItem.tetangga) {
        const nbrKode = edge[0];
        if (idxByKode.has(nbrKode)) {
          direct.push(idxByKode.get(nbrKode));
        }
      }
    }

    let chosen = direct;
    let isFallback = false;
    if (chosen.length === 0 && n > 1) {
      isFallback = true;
      usedSparseFallbackCount += 1;
      const latI = swItem?.lat ?? 0;
      const lngI = swItem?.lng ?? 0;
      const dists = [];
      for (let j = 0; j < n; j += 1) {
        if (j === i) continue;
        const swJ = spatialWeights?.kelurahan?.[observedItems[j].kode_kel];
        const d = haversineKm(latI, lngI, swJ?.lat ?? 0, swJ?.lng ?? 0);
        dists.push({ j, d });
      }
      dists.sort((a, b) => a.d - b.d || a.j - b.j);
      const k = Math.min(fallbackK, n - 1);
      chosen = dists.slice(0, k).map((x) => x.j);
    }

    if (chosen.length > 0) {
      const w = 1 / chosen.length;
      W[i] = chosen.map((j) => ({ j, w, fallback: isFallback }));
    }
  }

  return { W, usedSparseFallbackCount };
}

function moranStatistic(z, W) {
  const n = z.length;
  let denom = 0;
  let num = 0;
  let s0 = 0;

  for (let i = 0; i < n; i += 1) {
    denom += z[i] * z[i];
    let lag = 0;
    const row = W[i];
    for (let k = 0; k < row.length; k += 1) {
      lag += row[k].w * z[row[k].j];
      s0 += row[k].w;
    }
    num += z[i] * lag;
  }

  if (denom === 0 || s0 === 0) return 0;
  return (n / s0) * (num / denom);
}

/**
 * Hitung Global Moran's I beserta uji permutasi acak dua arah (pseudo p-value).
 */
export function computeGlobalMoran(values, W, { permutations = 999, seed = 202605 } = {}) {
  const n = values.length;
  if (n < 3) {
    return {
      I: 0,
      expectedI: n > 1 ? -1 / (n - 1) : 0,
      permMean: 0,
      permSd: 0,
      zScore: 0,
      pValue: 1,
      permutations: 0,
      kategori: 'Sampel Tidak Cukup',
      interpretasi: 'Dibutuhkan minimal 3 observasi untuk menghitung Moran\'s I.',
    };
  }

  const mean = values.reduce((a, b) => a + b, 0) / n;
  const z = values.map((v) => v - mean);
  const sumSq = z.reduce((a, b) => a + b * b, 0);
  const expectedI = -1 / (n - 1);

  if (sumSq === 0) {
    return {
      I: 0,
      expectedI,
      permMean: expectedI,
      permSd: 0,
      zScore: 0,
      pValue: 1,
      permutations: 0,
      kategori: 'Acak Spasial (Tidak Signifikan)',
      interpretasi: 'Nilai seragam (varians nol), tidak terdapat pola autokorelasi spasial.',
    };
  }

  const observedI = moranStatistic(z, W);
  const rng = mulberry32(seed);
  const zPerm = z.slice();
  const permValues = new Float64Array(permutations);
  let extremeCount = 0;

  for (let p = 0; p < permutations; p += 1) {
    shuffleInPlace(zPerm, rng);
    const ip = moranStatistic(zPerm, W);
    permValues[p] = ip;
    if (Math.abs(ip) >= Math.abs(observedI) - 1e-12) {
      extremeCount += 1;
    }
  }

  let permMean = 0;
  for (let p = 0; p < permutations; p += 1) permMean += permValues[p];
  permMean /= permutations;

  let permVar = 0;
  for (let p = 0; p < permutations; p += 1) {
    const d = permValues[p] - permMean;
    permVar += d * d;
  }
  const permSd = Math.sqrt(permVar / permutations);
  const zScore = permSd > 0 ? (observedI - permMean) / permSd : 0;
  const pValue = (extremeCount + 1) / (permutations + 1);

  let kategori = 'Acak Spasial (Tidak Signifikan)';
  let interpretasi =
    'Tidak ditemukan bukti signifikan pola pengelompokan harga antar kelurahan pada α = 5%.';

  if (pValue < 0.05 && observedI > expectedI) {
    kategori = 'Mengelompok Positif (Signifikan)';
    interpretasi =
      'Harga kelurahan cenderung mirip dengan tetangganya (cluster mahal berdekatan dengan mahal, murah dengan murah).';
  } else if (pValue < 0.05 && observedI < expectedI) {
    kategori = 'Menyebar Negatif (Signifikan)';
    interpretasi =
      'Pola harga cenderung selang-seling (kelurahan mahal bersebelahan dengan murah).';
  }

  return {
    I: Number(observedI.toFixed(4)),
    expectedI: Number(expectedI.toFixed(4)),
    permMean: Number(permMean.toFixed(4)),
    permSd: Number(permSd.toFixed(4)),
    zScore: Number(zScore.toFixed(3)),
    pValue: Number(pValue.toFixed(4)),
    permutations,
    kategori,
    interpretasi,
  };
}

/**
 * Hitung Local Moran's I (LISA) dengan uji permutasi kondisional untuk tiap kelurahan.
 */
export function computeLocalMoranLisa(
  items,
  W,
  { permutations = 499, seed = 202607, alpha = 0.05, transform = null, fdr = false, ekorLipat = false } = {}
) {
  const n = items.length;
  const values = items.map((x) => Number(x.median_harga_m2_idr));
  // transform (mis. Math.log) hanya mengubah skala uji; lag dalam rupiah tetap memakai nilai asli.
  const tested = transform ? values.map(transform) : values;
  const mean = tested.reduce((a, b) => a + b, 0) / n;
  const variance = tested.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const sd = Math.sqrt(variance);
  const zStd = sd > 0 ? tested.map((v) => (v - mean) / sd) : tested.map(() => 0);

  const rng = mulberry32(seed);
  const pool = [];
  const rows = [];

  for (let i = 0; i < n; i += 1) {
    const nbrRow = W[i];
    const deg = nbrRow.length;
    let wz = 0;
    let lagHargaM2 = 0;
    for (let k = 0; k < deg; k += 1) {
      wz += nbrRow[k].w * zStd[nbrRow[k].j];
      lagHargaM2 += nbrRow[k].w * values[nbrRow[k].j];
    }

    const zi = zStd[i];
    const localI = zi * wz;

    // Kuadran mentah (tanpa filter p-value)
    let kuadranMentah = 'HH';
    if (zi >= 0 && wz >= 0) kuadranMentah = 'HH';
    else if (zi < 0 && wz < 0) kuadranMentah = 'LL';
    else if (zi >= 0 && wz < 0) kuadranMentah = 'HL';
    else kuadranMentah = 'LH';

    // Uji permutasi kondisional: tahan z_i tetap, acak deg(i) tetangga dari j != i tanpa pengembalian
    let pValue = 1;
    if (sd > 0 && deg > 0 && n - 1 >= deg) {
      pool.length = 0;
      for (let j = 0; j < n; j += 1) {
        if (j !== i) pool.push(zStd[j]);
      }
      const m = pool.length;
      let extreme = 0;
      let lagLebih = 0;
      for (let p = 0; p < permutations; p += 1) {
        // Partial Fisher-Yates untuk memilih deg sampel unik secara cepat
        let sumSample = 0;
        for (let s = 0; s < deg; s += 1) {
          const r = s + Math.floor(rng() * (m - s));
          const tmp = pool[s];
          pool[s] = pool[r];
          pool[r] = tmp;
          sumSample += pool[s];
        }
        const simLag = sumSample / deg;
        if (simLag >= wz - 1e-12) lagLebih += 1;
        if (Math.abs(zi * simLag) >= Math.abs(localI) - 1e-12) {
          extreme += 1;
        }
      }
      // Ekor terlipat: dua kali ekor terkecil. Lebih tepat bila sebaran lag tidak simetris,
      // karena |I| ikut menghitung ekor seberang dan menutupi klaster rendah-rendah.
      pValue = ekorLipat
        ? Math.min(1, (2 * (Math.min(lagLebih, permutations - lagLebih) + 1)) / (permutations + 1))
        : (extreme + 1) / (permutations + 1);
    }

    const klaster = pValue < alpha ? kuadranMentah : 'NS';
    const selisihTetanggaPct =
      lagHargaM2 > 0 ? ((values[i] - lagHargaM2) / lagHargaM2) * 100 : null;

    rows.push({
      kode_kel: items[i].kode_kel,
      nama_kel: items[i].nama_kel,
      nama_kec: items[i].nama_kec,
      wilayah_id: items[i].wilayah_id,
      nama_kota: items[i].nama_kota,
      hargaM2: values[i],
      hargaM2Jt: values[i] / 1e6,
      lagHargaM2,
      lagHargaM2Jt: lagHargaM2 / 1e6,
      z: Number(zi.toFixed(4)),
      wz: Number(wz.toFixed(4)),
      localI: Number(localI.toFixed(4)),
      pValue: Number(pValue.toFixed(4)),
      kuadranMentah,
      klaster,
      selisihTetanggaPct:
        selisihTetanggaPct !== null ? Number(selisihTetanggaPct.toFixed(2)) : null,
      nTetanggaAktif: deg,
    });
  }

  if (fdr) {
    // Koreksi Benjamini-Hochberg: n uji sekaligus, jadi p < alpha saja terlalu longgar.
    const urut = rows.slice().sort((a, b) => b.pValue - a.pValue);
    let q = 1;
    urut.forEach((row, idx) => {
      q = Math.min(q, (row.pValue * n) / (n - idx));
      row.qValue = Number(q.toFixed(4));
      row.klaster = q < alpha ? row.kuadranMentah : 'NS';
    });
  }

  return rows;
}

/** Selesaikan sistem linear 3×3 (Ax = b) menggunakan eliminasi Gauss dengan partial pivoting. */
function solveLinear3x3(A, b) {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < 3; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < 3; r += 1) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const div = M[col][col];
    for (let c = col; c < 4; c += 1) M[col][c] /= div;
    for (let r = 0; r < 3; r += 1) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c < 4; c += 1) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

/**
 * Hitung hubungan antara lokasi kelurahan dan harga jual/m²:
 *  - OLS 1-prediktor: harga/m² (Rp jt) ~ jarak SCBD (km)
 *  - OLS 1-prediktor (opsional): log(harga/m²) ~ jarak stasiun MRT/LRT/KRL terdekat (km)
 *  - OLS 2-prediktor: harga/m² (Rp jt) ~ jarak SCBD (km) + lag harga tetangga (Rp jt)
 *  - Eta² antar 6 kota administrasi
 */
export function computeKelurahanPriceRelationships(items, spatialWeights, lisaRows, transitAccessibility = null) {
  const lisaMap = new Map(lisaRows.map((r) => [r.kode_kel, r]));
  const points = items
    .map((item) => {
      const sw = spatialWeights?.kelurahan?.[item.kode_kel];
      const lr = lisaMap.get(item.kode_kel);
      if (!sw || typeof sw.jarak_scbd_km !== 'number') return null;
      return {
        kode_kel: item.kode_kel,
        nama_kel: item.nama_kel,
        nama_kec: item.nama_kec,
        wilayah_id: item.wilayah_id,
        nama_kota: item.nama_kota,
        jarakScbdKm: sw.jarak_scbd_km,
        hargaM2Jt: Number(item.median_harga_m2_idr) / 1e6,
        lagHargaM2Jt: lr ? lr.lagHargaM2Jt : null,
      };
    })
    .filter(Boolean);

  const n = points.length;
  if (n < 3) {
    return {
      n: 0,
      points: [],
      olsDistance: null,
      r2SpatialLag: null,
      deltaR2Spasial: null,
      eta2Kota: null,
    };
  }

  const meanX = points.reduce((a, p) => a + p.jarakScbdKm, 0) / n;
  const meanY = points.reduce((a, p) => a + p.hargaM2Jt, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.jarakScbdKm - meanX;
    const dy = p.hargaM2Jt - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = meanY - slope * meanX;
  const r = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
  const r2Distance = r * r;

  // OLS 2-prediktor: y ~ 1 + x1 (jarak SCBD) + x2 (spatial lag harga tetangga)
  let r2SpatialLag = null;
  let deltaR2Spasial = null;
  const lagPts = points.filter((p) => p.lagHargaM2Jt !== null && Number.isFinite(p.lagHargaM2Jt));
  if (lagPts.length >= 4 && syy > 0) {
    let sx1 = 0, sx2 = 0, sy = 0;
    let sx1x1 = 0, sx2x2 = 0, sx1x2 = 0;
    let sx1y = 0, sx2y = 0;
    for (const p of lagPts) {
      const x1 = p.jarakScbdKm;
      const x2 = p.lagHargaM2Jt;
      const y = p.hargaM2Jt;
      sx1 += x1;
      sx2 += x2;
      sy += y;
      sx1x1 += x1 * x1;
      sx2x2 += x2 * x2;
      sx1x2 += x1 * x2;
      sx1y += x1 * y;
      sx2y += x2 * y;
    }
    const beta = solveLinear3x3(
      [
        [lagPts.length, sx1, sx2],
        [sx1, sx1x1, sx1x2],
        [sx2, sx1x2, sx2x2],
      ],
      [sy, sx1y, sx2y]
    );
    if (beta) {
      const my = sy / lagPts.length;
      let ssTot = 0;
      let ssRes = 0;
      for (const p of lagPts) {
        const yHat = beta[0] + beta[1] * p.jarakScbdKm + beta[2] * p.lagHargaM2Jt;
        ssRes += (p.hargaM2Jt - yHat) ** 2;
        ssTot += (p.hargaM2Jt - my) ** 2;
      }
      if (ssTot > 0) {
        r2SpatialLag = Math.max(0, Math.min(1, 1 - ssRes / ssTot));
        deltaR2Spasial = Math.max(0, r2SpatialLag - r2Distance);
      }
    }
  }

  // Eta² antar kota administrasi
  const groups = new Map();
  for (const p of points) {
    if (!groups.has(p.wilayah_id)) groups.set(p.wilayah_id, []);
    groups.get(p.wilayah_id).push(p.hargaM2Jt);
  }
  let ssBetween = 0;
  for (const arr of groups.values()) {
    const gm = arr.reduce((a, b) => a + b, 0) / arr.length;
    ssBetween += arr.length * (gm - meanY) ** 2;
  }
  const eta2Kota = groups.size >= 2 && syy > 0 ? Math.max(0, Math.min(1, ssBetween / syy)) : 0;

  // OLS opsional: log(harga/m²) ~ jarak stasiun MRT/LRT/KRL terdekat (km)
  let olsTransit = null;
  if (transitAccessibility?.kelurahan) {
    const tPts = items
      .map((item) => {
        const tr = transitAccessibility.kelurahan[item.kode_kel];
        const d = tr?.d;
        const h = Number(item.median_harga_m2_idr);
        if (d === null || d === undefined || !Number.isFinite(d) || h <= 0) return null;
        return { x: Number(d), y: Math.log(h / 1e6) };
      })
      .filter(Boolean);
    if (tPts.length >= 5) {
      const mx = tPts.reduce((a, p) => a + p.x, 0) / tPts.length;
      const my = tPts.reduce((a, p) => a + p.y, 0) / tPts.length;
      let tsxx = 0, tsyy = 0, tsxy = 0;
      for (const p of tPts) {
        const dx = p.x - mx;
        const dy = p.y - my;
        tsxx += dx * dx;
        tsyy += dy * dy;
        tsxy += dx * dy;
      }
      if (tsxx > 0 && tsyy > 0) {
        const trR = tsxy / Math.sqrt(tsxx * tsyy);
        olsTransit = {
          n: tPts.length,
          r: Number(trR.toFixed(4)),
          r2: Number((trR * trR).toFixed(4)),
          slope: Number((tsxy / tsxx).toFixed(4)),
        };
      }
    }
  }

  return {
    n,
    points,
    olsDistance: {
      intercept: Number(intercept.toFixed(4)),
      slope: Number(slope.toFixed(4)),
      r: Number(r.toFixed(4)),
      r2: Number(r2Distance.toFixed(4)),
      minX: Math.min(...points.map((p) => p.jarakScbdKm)),
      maxX: Math.max(...points.map((p) => p.jarakScbdKm)),
    },
    olsTransit,
    r2SpatialLag: r2SpatialLag !== null ? Number(r2SpatialLag.toFixed(4)) : null,
    deltaR2Spasial: deltaR2Spasial !== null ? Number(deltaR2Spasial.toFixed(4)) : null,
    eta2Kota: Number(eta2Kota.toFixed(4)),
    jumlahKotaTerwakili: groups.size,
  };
}

/**
 * Analisis spasial NJOP bumi 2026 untuk kelurahan daratan. Dipakai saat sampel harga
 * belum cukup. Diuji pada skala log (sebaran NJOP miring) dengan koreksi FDR 5%.
 * Kepulauan Seribu tidak ikut karena terpisah laut.
 */
export function analyzeSpatialNjop(regionMetrics, spatialWeights, options = {}) {
  const items = (regionMetrics?.kelurahan || [])
    .filter((k) => k.wilayah_id !== 'kep_seribu' && k.resmi?.nj?.[2] > 0)
    .map((k) => ({ ...k, median_harga_m2_idr: k.resmi.nj[2] }));
  return runSpatialAnalysis(items, spatialWeights, { ...options, basis: 'njop', transform: Math.log, fdr: true, ekorLipat: true, lisaPermutations: 1999 });
}

/**
 * Orkestrator tunggal analisis spasial harga jual antar kelurahan.
 */
export function analyzeSpatialPricing(regionMetrics, spatialWeights, options = {}) {
  const observedItems = (regionMetrics?.kelurahan || []).filter(
    (k) => k.median_harga_m2_idr !== null && Number(k.median_harga_m2_idr) > 0
  );
  return runSpatialAnalysis(observedItems, spatialWeights, options);
}

function runSpatialAnalysis(observedItems, spatialWeights, options = {}) {
  const { basis = 'harga', transform = null, fdr = false, ekorLipat = false, lisaPermutations = 499 } = options;
  const nObs = observedItems.length;

  if (nObs < MIN_SPATIAL_KELURAHAN) {
    return {
      status: 'sampel_tidak_cukup',
      basis,
      minRequired: MIN_SPATIAL_KELURAHAN,
      nKelurahanTeramati: nObs,
      usedSparseFallbackCount: 0,
      globalMoran: null,
      lisaByKode: {},
      lisaCounts: { HH: 0, LL: 0, HL: 0, LH: 0, NS: 0 },
      lisaRows: [],
      relationships: null,
    };
  }

  const { W, usedSparseFallbackCount } = buildActiveWeights(observedItems, spatialWeights, 4);
  const values = observedItems.map((x) => Number(x.median_harga_m2_idr));
  const globalMoran = computeGlobalMoran(transform ? values.map(transform) : values, W, { permutations: 999, seed: 202605 });
  const lisaRows = computeLocalMoranLisa(observedItems, W, {
    permutations: lisaPermutations,
    seed: 202607,
    alpha: 0.05,
    transform,
    fdr,
    ekorLipat,
  });

  const lisaByKode = {};
  const lisaCounts = { HH: 0, LL: 0, HL: 0, LH: 0, NS: 0 };
  for (const row of lisaRows) {
    row.basis = basis;
    lisaByKode[row.kode_kel] = row;
    lisaCounts[row.klaster] = (lisaCounts[row.klaster] || 0) + 1;
  }

  const relationships = computeKelurahanPriceRelationships(
    observedItems,
    spatialWeights,
    lisaRows,
    options?.transitAccessibility || null
  );

  return {
    status: 'aktif',
    basis,
    minRequired: MIN_SPATIAL_KELURAHAN,
    nKelurahanTeramati: nObs,
    usedSparseFallbackCount,
    globalMoran,
    lisaByKode,
    lisaCounts,
    lisaRows,
    relationships,
  };
}

/** Parser baris CSV tahan tanda kutip & koma di dalam kutip. */
function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function isValidIsoDateNotFuture(str) {
  if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(str.trim())) return false;
  const s = str.trim();
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return false;
  }
  const tomorrow = Date.now() + 24 * 60 * 60 * 1000;
  return dt.getTime() <= tomorrow;
}

function median(arr) {
  if (!arr.length) return null;
  const sorted = arr.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function quantile(arr, q) {
  if (arr.length < 2) return null;
  const sorted = arr.slice().sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function computeReliability(nTotal, latestDateStr) {
  if (!nTotal || nTotal <= 0 || !latestDateStr) return 'Rendah';
  const ageDays = (Date.now() - Date.parse(`${latestDateStr}T00:00:00Z`)) / 86400000;
  if (nTotal >= 20 && ageDays <= 90) return 'Tinggi';
  if (nTotal >= 5 && ageDays <= 180) return 'Sedang';
  return 'Rendah';
}

/**
 * Validasi & agregasi CSV sampel harga lokal di browser (immutable terhadap regionMetrics repo).
 * Skema identik dengan data/templates/listing_samples.csv & 04_aggregate_user_samples.R.
 */
export function parseUserListingCsv(csvText, baseRegionMetrics) {
  const cleanText = String(csvText || '').replace(/^\uFEFF/, '');
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('File CSV kosong atau tidak memiliki baris data di bawah header.');
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const requiredCols = ['wilayah', 'harga_jual_idr', 'luas_bangunan_m2', 'sumber_url', 'tanggal_catat'];
  const missingCols = requiredCols.filter((c) => !headers.includes(c));
  if (missingCols.length > 0) {
    throw new Error(`Kolom wajib tidak ditemukan: ${missingCols.join(', ')}`);
  }
  if (!headers.includes('kode_kel') && !headers.includes('kelurahan')) {
    throw new Error('CSV wajib memuat kolom kode_kel atau kelurahan.');
  }

  const colIdx = (name) => headers.indexOf(name);
  const idxKodeKel = colIdx('kode_kel');
  const idxNamaKel = colIdx('kelurahan');
  const idxWilayah = colIdx('wilayah');
  const idxHarga = colIdx('harga_jual_idr');
  const idxLuas = colIdx('luas_bangunan_m2');
  const idxUrl = colIdx('sumber_url');
  const idxTgl = colIdx('tanggal_catat');

  const validKodeSet = new Set(baseRegionMetrics.kelurahan.map((k) => k.kode_kel));
  const lookupByName = new Map(
    baseRegionMetrics.kelurahan.map((k) => [
      `${k.wilayah_id.toLowerCase()}|${k.nama_kel.trim().toLowerCase()}`,
      k.kode_kel,
    ])
  );

  const groupedByKel = new Map();
  const groupedByKota = new Map();
  let barisValid = 0;
  let barisDitolak = 0;
  const alasanTolakContoh = [];

  const reject = (lineNum, reason) => {
    barisDitolak += 1;
    if (alasanTolakContoh.length < 5) {
      alasanTolakContoh.push(`Baris ${lineNum}: ${reason}`);
    }
  };

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]);
    const wilayah = (cols[idxWilayah] || '').trim().toLowerCase();
    const harga = Number((cols[idxHarga] || '').trim());
    const luas = Number((cols[idxLuas] || '').trim());
    const url = (cols[idxUrl] || '').trim();
    const tgl = (cols[idxTgl] || '').trim();

    if (!VALID_KOTA_IDS.has(wilayah)) {
      reject(i + 1, `wilayah "${wilayah}" tidak valid`);
      continue;
    }
    if (!Number.isFinite(harga) || harga <= 1e7) {
      reject(i + 1, 'harga_jual_idr harus > 10.000.000');
      continue;
    }
    if (!Number.isFinite(luas) || luas < 10) {
      reject(i + 1, 'luas_bangunan_m2 harus >= 10');
      continue;
    }
    if (!url) {
      reject(i + 1, 'sumber_url wajib diisi');
      continue;
    }
    if (!isValidIsoDateNotFuture(tgl)) {
      reject(i + 1, `tanggal_catat "${tgl}" tidak valid`);
      continue;
    }

    let resolvedKel = null;
    if (idxKodeKel >= 0) {
      const candidate = (cols[idxKodeKel] || '').trim();
      if (validKodeSet.has(candidate)) resolvedKel = candidate;
    }
    if (!resolvedKel && idxNamaKel >= 0) {
      const nm = (cols[idxNamaKel] || '').trim().toLowerCase();
      if (nm) resolvedKel = lookupByName.get(`${wilayah}|${nm}`) || null;
    }
    if (!resolvedKel) {
      reject(i + 1, 'kode_kel / pasangan (wilayah, kelurahan) tidak cocok dengan 267 kelurahan DKI');
      continue;
    }

    const perM2 = harga / luas;
    barisValid += 1;

    if (!groupedByKel.has(resolvedKel)) groupedByKel.set(resolvedKel, { prices: [], dates: [] });
    groupedByKel.get(resolvedKel).prices.push(perM2);
    groupedByKel.get(resolvedKel).dates.push(tgl);

    if (!groupedByKota.has(wilayah)) groupedByKota.set(wilayah, { prices: [], dates: [] });
    groupedByKota.get(wilayah).prices.push(perM2);
    groupedByKota.get(wilayah).dates.push(tgl);
  }

  const nextKelurahan = baseRegionMetrics.kelurahan.map((k) => {
    const g = groupedByKel.get(k.kode_kel);
    if (!g) return { ...k };
    const med = Math.round(median(g.prices));
    const q1 = g.prices.length >= 2 ? Math.round(quantile(g.prices, 0.25)) : null;
    const q3 = g.prices.length >= 2 ? Math.round(quantile(g.prices, 0.75)) : null;
    const latest = g.dates.slice().sort().pop() || null;
    const grossYield =
      k.median_sewa_m2_thn_idr && med > 0
        ? Number(((k.median_sewa_m2_thn_idr / med) * 100).toFixed(2))
        : null;
    const nListing = g.prices.length;
    return {
      ...k,
      status_data: 'tersedia_csv_lokal_browser',
      n_listing: nListing,
      median_harga_m2_idr: med,
      iqr_harga_m2_q1_idr: q1,
      iqr_harga_m2_q3_idr: q3,
      gross_yield_pct: grossYield,
      tanggal_update_terbaru: latest,
      peringkat_keandalan: computeReliability(nListing + k.n_sewa, latest),
    };
  });

  const nextKota = baseRegionMetrics.kota.map((w) => {
    const g = groupedByKota.get(w.id);
    const kelTerisi = nextKelurahan.filter(
      (k) => k.wilayah_id === w.id && k.status_data !== 'belum_tersedia'
    ).length;
    if (!g) return { ...w, kelurahan_terisi: kelTerisi };
    const med = Math.round(median(g.prices));
    const q1 = g.prices.length >= 2 ? Math.round(quantile(g.prices, 0.25)) : null;
    const q3 = g.prices.length >= 2 ? Math.round(quantile(g.prices, 0.75)) : null;
    const latest = g.dates.slice().sort().pop() || null;
    const nListing = g.prices.length;
    return {
      ...w,
      status_data: 'tersedia_csv_lokal_browser',
      kelurahan_terisi: kelTerisi,
      n_listing: nListing,
      median_harga_m2_idr: med,
      iqr_harga_m2_q1_idr: q1,
      iqr_harga_m2_q3_idr: q3,
      tanggal_update_terbaru: latest,
      peringkat_keandalan: computeReliability(nListing + w.n_sewa, latest),
    };
  });

  const regionMetrics = {
    ...baseRegionMetrics,
    metadata: {
      ...baseRegionMetrics.metadata,
      sumber: 'CSV lokal yang dimuat di browser (tidak dikirim ke server)',
      periode: 'Sesuai tanggal_catat pada CSV lokal',
    },
    ringkasan_validasi: {
      ...baseRegionMetrics.ringkasan_validasi,
      total_sampel_valid: barisValid,
      jumlah_kelurahan_terisi: groupedByKel.size,
    },
    kota: nextKota,
    wilayah: nextKota,
    kelurahan: nextKelurahan,
  };

  return {
    regionMetrics,
    laporan: {
      barisValid,
      barisDitolak,
      kelurahanTerisi: groupedByKel.size,
      alasanTolakContoh,
    },
  };
}

export function buildBlankListingCsvTemplate() {
  return `${LISTING_CSV_HEADERS.join(',')}\n`;
}
