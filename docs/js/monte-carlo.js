/**
 * Simulasi Monte Carlo Deterministik (Browser & Node.js — Pure ES Module).
 * Menghasilkan distribusi P10 / P50 / P90 untuk ROI Riil Tahunan, ROI Riil Total,
 * IRR Tahunan, dan Nilai Akhir Bersih tanpa satu angka palsu yang kaku.
 */

import { calculatePropertyRoi } from './roi-engine.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalSample(rng) {
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function percentile(sortedArr, p) {
  if (!sortedArr.length) return 0;
  const idx = (p / 100) * (sortedArr.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedArr[lo];
  const frac = idx - lo;
  return sortedArr[lo] * (1 - frac) + sortedArr[hi] * frac;
}

function buildHistogram(values, nBins = 22) {
  if (!values.length) return [];
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const span = Math.max(maxV - minV, 0.5);
  const binW = span / nBins;
  const counts = new Array(nBins).fill(0);
  for (const v of values) {
    const idx = Math.min(nBins - 1, Math.max(0, Math.floor((v - minV) / binW)));
    counts[idx] += 1;
  }
  return counts.map((count, i) => ({
    start: minV + i * binW,
    end: minV + (i + 1) * binW,
    mid: minV + (i + 0.5) * binW,
    count,
    pct: (count / values.length) * 100,
  }));
}

/**
 * Jalankan N simulasi Monte Carlo (default 2.000, deterministik seed = 2026).
 */
export function runMonteCarloSimulation(inputs, taxCfg, options = {}) {
  const iterations = Math.max(200, Math.min(Number(options.iterations) || 2000, 5000));
  const seed = Number(options.seed) || 2026;
  // Volatilitas properti individual umumnya lebih lebar daripada indeks agregat 18 kota:
  // floor 2,5% untuk pertumbuhan harga, 1,0% untuk inflasi, 8 poin % untuk vacancy.
  const sdGrowth = Math.max(Number(options.sdGrowthPct) || 2.5, 0.5);
  const sdInflation = Math.max(Number(options.sdInflationPct) || 1.0, 0.2);
  const sdVacancy = Math.max(Number(options.sdVacancyPct) || 8.0, 0);

  const rng = mulberry32(seed);
  const realAnnual = [];
  const realTotal = [];
  const irrArr = [];
  const netExitArr = [];

  for (let i = 0; i < iterations; i += 1) {
    const gSim = Math.min(Math.max(Number(inputs.pertumbuhanHargaPct) + normalSample(rng) * sdGrowth, -12), 25);
    const infSim = Math.min(Math.max(Number(inputs.inflasiPct) + normalSample(rng) * sdInflation, 0), 15);
    const vacSim =
      Number(inputs.sewaBulanan) > 0
        ? Math.min(Math.max(Number(inputs.vacancyPct) + normalSample(rng) * sdVacancy, 0), 90)
        : 0;

    const simRes = calculatePropertyRoi(
      {
        ...inputs,
        pertumbuhanHargaPct: gSim,
        inflasiPct: infSim,
        pertumbuhanSewaPct: infSim,
        vacancyPct: vacSim,
      },
      taxCfg
    );

    if (simRes.roiRiilTahunanPct !== null && Number.isFinite(simRes.roiRiilTahunanPct)) {
      realAnnual.push(simRes.roiRiilTahunanPct);
    }
    if (Number.isFinite(simRes.roiRiilTotalPct)) realTotal.push(simRes.roiRiilTotalPct);
    if (simRes.irrTahunanPct !== null && Number.isFinite(simRes.irrTahunanPct)) irrArr.push(simRes.irrTahunanPct);
    netExitArr.push(simRes.rincianKeluar.hasilJualBersihAkhir);
  }

  realAnnual.sort((a, b) => a - b);
  realTotal.sort((a, b) => a - b);
  irrArr.sort((a, b) => a - b);
  netExitArr.sort((a, b) => a - b);

  return {
    iterations,
    seed,
    asumsi_sd: { pertumbuhan_pct: sdGrowth, inflasi_pct: sdInflation, vacancy_pct: sdVacancy },
    roiRiilTahunan: {
      p10: percentile(realAnnual, 10),
      p50: percentile(realAnnual, 50),
      p90: percentile(realAnnual, 90),
      probPositifPct: realAnnual.length
        ? (realAnnual.filter((v) => v > 0).length / realAnnual.length) * 100
        : 0,
    },
    roiRiilTotal: {
      p10: percentile(realTotal, 10),
      p50: percentile(realTotal, 50),
      p90: percentile(realTotal, 90),
    },
    irrTahunan: {
      p10: percentile(irrArr, 10),
      p50: percentile(irrArr, 50),
      p90: percentile(irrArr, 90),
    },
    hasilJualBersih: {
      p10: percentile(netExitArr, 10),
      p50: percentile(netExitArr, 50),
      p90: percentile(netExitArr, 90),
    },
    histogram: buildHistogram(realAnnual, 22),
  };
}

/**
 * Kalimat ringkasan berbahasa Indonesia sesuai format spesifikasi pengguna.
 */
export function buildSummarySentence(holdingYears, mcResult, depositoAsset) {
  const p50 = mcResult.roiRiilTahunan.p50;
  const p10 = mcResult.roiRiilTahunan.p10;
  const p90 = mcResult.roiRiilTahunan.p90;
  const depRiil = depositoAsset?.tahunanRiilPct ?? 0;
  const fmt = (v) => `${v >= 0 ? '' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}%`;

  return `Dalam ${holdingYears} tahun, estimasi ROI riil ${fmt(p50)}/thn (rentang P10–P90: ${fmt(p10)} s.d. ${fmt(p90)}), dibanding deposito bersih ${fmt(depRiil)}/thn riil.`;
}
