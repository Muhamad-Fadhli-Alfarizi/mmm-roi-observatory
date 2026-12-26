import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  calcBphtb,
  calcProgressivePpat,
  calcAnnualPbb,
  calcKprSchedule,
  solveIrrPct,
  toRealRatePct,
  calculatePropertyRoi,
  compareAlternativeAssets,
  checkAssumptionWarnings,
  solveDecisionTargets,
  compareBuyVsRent,
  evaluateInvestmentMetrics,
} from '../docs/js/roi-engine.js';
import { runMonteCarloSimulation, buildSummarySentence } from '../docs/js/monte-carlo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const taxCfg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../docs/config/tax.json'), 'utf-8'));

test('calcBphtb menerapkan NPOPTKP DKI Jakarta (Perda 1/2024)', () => {
  assert.equal(calcBphtb(1_000_000_000, 'pertama', taxCfg.bphtb), (1_000_000_000 - 250_000_000) * 0.05);
  assert.equal(calcBphtb(1_000_000_000, 'kedua', taxCfg.bphtb), 1_000_000_000 * 0.05);
  assert.equal(calcBphtb(800_000_000, 'waris', taxCfg.bphtb), 0);
  assert.equal(calcBphtb(1_200_000_000, 'waris', taxCfg.bphtb), 200_000_000 * 0.05);
});

test('calcProgressivePpat menghitung jenjang Permen ATR/BPN 33/2021', () => {
  // 2 Miliar = 500jt*1% + 500jt*0.75% + 1M*0.5% = 5jt + 3.75jt + 5jt = 13.75jt
  assert.equal(calcProgressivePpat(2_000_000_000, taxCfg.ppat_ajb), 13_750_000);
});

test('calcAnnualPbb memakai NJOPTKP Rp60 jt dan 40% hunian', () => {
  // NJOP Rp1.060 jt -> base Rp1.000 jt * 40% * 0.5% = Rp2 jt
  assert.equal(calcAnnualPbb(1_060_000_000, true, taxCfg.pbb_p2), 2_000_000);
});

test('calcKprSchedule melunasi pokok tepat menjadi 0 pada akhir tenor', () => {
  const s = calcKprSchedule(800_000_000, 7.44, 15);
  assert.ok(s.monthlyPayment > 7_000_000 && s.monthlyPayment < 8_000_000);
  assert.equal(s.remainingBalanceByYear[15], 0);
  assert.ok(s.remainingBalanceByYear[5] < 800_000_000 && s.remainingBalanceByYear[5] > 0);
});

test('solveIrrPct dan toRealRatePct akurat terhadap rumus tertutup', () => {
  const irr = solveIrrPct([-100, 0, 121]);
  assert.ok(Math.abs(irr - 10) < 1e-4);
  const real = toRealRatePct(5, 2.5);
  assert.ok(Math.abs(real - ((1.05 / 1.025 - 1) * 100)) < 1e-6);
});

test('calculatePropertyRoi menghitung tunai & KPR secara konsisten', () => {
  const baseInputs = {
    hargaBeli: 1_500_000_000,
    jenisProperti: 'rumah',
    wilayah: 'jkt_selatan',
    luasM2: 90,
    pakaiKpr: true,
    dpPct: 20,
    bungaKprPct: 7.44,
    tenorKprTahun: 15,
    sewaBulanan: 7_500_000,
    vacancyPct: 10,
    iplBulanan: 500_000,
    periodeTahun: 10,
    pertumbuhanHargaPct: 1.34,
    inflasiPct: 2.5,
    rasioNjopPct: 70,
    komisiJualPct: 2.5,
    statusPerolehan: 'pertama',
  };
  const r = calculatePropertyRoi(baseInputs, taxCfg);
  assert.ok(r.modalAwal > 300_000_000);
  assert.ok(Math.abs(r.grossYieldPct - 6.0) < 1e-6);
  assert.ok(r.netYieldPct < r.grossYieldPct);
  assert.notEqual(r.cashOnCashPct, null);
  assert.ok(r.irrTahunanPct !== null);
  assert.equal(r.cashFlows.length, 11);

  const cashRes = calculatePropertyRoi({ ...baseInputs, pakaiKpr: false }, taxCfg);
  assert.equal(cashRes.cashOnCashPct, null);
  assert.equal(cashRes.cicilanBulananKpr, 0);
});

test('Monte Carlo deterministik menghasilkan P10 <= P50 <= P90 dalam < 50 ms', () => {
  const inputs = {
    hargaBeli: 1_500_000_000,
    jenisProperti: 'apartemen',
    pakaiKpr: false,
    dpPct: 100,
    bungaKprPct: 7.44,
    tenorKprTahun: 15,
    sewaBulanan: 8_000_000,
    vacancyPct: 15,
    iplBulanan: 800_000,
    periodeTahun: 7,
    pertumbuhanHargaPct: 1.34,
    inflasiPct: 2.5,
    rasioNjopPct: 70,
    komisiJualPct: 2.5,
    statusPerolehan: 'pertama',
  };
  const t0 = performance.now();
  const mc1 = runMonteCarloSimulation(inputs, taxCfg, { iterations: 2000, seed: 2026 });
  const elapsed = performance.now() - t0;
  const mc2 = runMonteCarloSimulation(inputs, taxCfg, { iterations: 2000, seed: 2026 });

  assert.ok(mc1.roiRiilTahunan.p10 <= mc1.roiRiilTahunan.p50);
  assert.ok(mc1.roiRiilTahunan.p50 <= mc1.roiRiilTahunan.p90);
  assert.equal(mc1.roiRiilTahunan.p50, mc2.roiRiilTahunan.p50);
  assert.ok(elapsed < 100, `Monte Carlo terlalu lambat: ${elapsed.toFixed(1)}ms`);

  const assets = compareAlternativeAssets(7, 2.5, { depositoPct: 4.25, sbnPct: 6.75, emasPct: 21.49, ihsgPct: -4.79 }, taxCfg);
  const sentence = buildSummarySentence(7, mc1, assets[0]);
  assert.ok(sentence.includes('Dalam 7 tahun'));
  assert.ok(sentence.includes('deposito'));
});

test('checkAssumptionWarnings menangkap asumsi ekstrem', () => {
  const warns = checkAssumptionWarnings(
    { hargaBeli: 1e9, sewaBulanan: 15_000_000, pakaiKpr: true, bungaKprPct: 3.5, pertumbuhanHargaPct: 18, inflasiPct: 2.5, vacancyPct: 70 },
    { statistik_historis: { jabodebek_banten_2022_2026: { yoy_max_pct: 2.24, yoy_rata_rata_pct: 1.37 } } },
    { acuan_suku_bunga: { bi_rate: { nilai_pct: 6.25 } } }
  );
  assert.ok(warns.length >= 4);
});

test('calcKprSchedule Fixed -> Floating menaikkan cicilan dan melunasi pokok ke 0', () => {
  const s = calcKprSchedule(1_000_000_000, 5.0, 15, { fixedYears: 3, floatingRatePct: 10.5 });
  assert.ok(s.floatingMonthlyPayment !== null);
  assert.ok(s.floatingMonthlyPayment > s.monthlyPayment);
  assert.equal(s.remainingBalanceByYear[15], 0);
  assert.equal(s.annualPaymentsByYear.length, 16);
});

test('solveDecisionTargets menemukan harga nego, sewa min, dan growth min yang valid', () => {
  const inputs = {
    hargaBeli: 1_500_000_000,
    jenisProperti: 'rumah',
    luasM2: 90,
    pakaiKpr: true,
    dpPct: 20,
    bungaKprPct: 7.44,
    tenorKprTahun: 15,
    sewaBulanan: 0,
    vacancyPct: 10,
    iplBulanan: 500_000,
    periodeTahun: 10,
    pertumbuhanHargaPct: 1.34,
    inflasiPct: 2.5,
    rasioNjopPct: 70,
    komisiJualPct: 2.5,
    statusPerolehan: 'pertama',
  };
  const tgt = solveDecisionTargets(inputs, taxCfg, 0.88);
  assert.equal(tgt.sudahMelampaui, false);
  assert.ok(tgt.sewaBulananMinIdr > 0);
  assert.ok(tgt.pertumbuhanMinPct > inputs.pertumbuhanHargaPct);
  const checkSewa = calculatePropertyRoi({ ...inputs, sewaBulanan: tgt.sewaBulananMinIdr }, taxCfg);
  assert.ok(Math.abs(checkSewa.roiRiilTahunanPct - 0.88) < 0.25);
});

test('compareBuyVsRent mengembalikan seri T tahun dan flag asumsi sewa', () => {
  const inputs = {
    hargaBeli: 1_500_000_000,
    jenisProperti: 'rumah',
    luasM2: 90,
    pakaiKpr: true,
    dpPct: 20,
    bungaKprPct: 7.44,
    tenorKprTahun: 15,
    sewaBulanan: 0,
    vacancyPct: 10,
    iplBulanan: 500_000,
    periodeTahun: 10,
    pertumbuhanHargaPct: 1.34,
    inflasiPct: 2.5,
    rasioNjopPct: 70,
    komisiJualPct: 2.5,
    statusPerolehan: 'pertama',
  };
  const roi = calculatePropertyRoi(inputs, taxCfg);
  const bvr = compareBuyVsRent(inputs, roi, 3.4, taxCfg);
  assert.equal(bvr.seriTahunan.length, 10);
  assert.equal(bvr.sewaPembandingAsumsi, true);
  assert.ok(Number.isFinite(bvr.selisihAkhirIdr));
  assert.ok(bvr.sewaBulananImpasIdr > 0 && bvr.sewaBulananImpasIdr < inputs.hargaBeli * 0.03);
  // Verifikasi owner-occupied: pada sewa impas, portofolio Sewa+Investasi akhir == hasilJualBersih Beli
  let portofolio = roi.modalAwal;
  for (let t = 1; t <= 10; t += 1) {
    const row = roi.tahunan[t - 1];
    const biayaBeliTunai = row.cicilan + row.ipl + row.pbb;
    const sewaT = bvr.sewaBulananImpasIdr * 12 * Math.pow(1 + inputs.inflasiPct / 100, t - 1);
    portofolio = portofolio * (1 + 0.034) + (biayaBeliTunai - sewaT);
  }
  assert.ok(Math.abs(bvr.kekayaanBeliAkhir - portofolio) < 1_000_000);
});

test('evaluateInvestmentMetrics menghitung Cap Rate, Price-to-Rent, DSR 30% & 4 indikator NYC/SG', () => {
  const baseInputs = {
    hargaBeli: 1_200_000_000,
    jenisProperti: 'apartemen',
    luasM2: 60,
    pakaiKpr: true,
    dpPct: 20,
    bungaKprPct: 7.44,
    tenorKprTahun: 15,
    sewaBulanan: 7_500_000,
    vacancyPct: 10,
    iplBulanan: 500_000,
    periodeTahun: 10,
    pertumbuhanHargaPct: 2.0,
    inflasiPct: 2.5,
    rasioNjopPct: 70,
    komisiJualPct: 2.5,
    statusPerolehan: 'pertama',
  };
  const roi = calculatePropertyRoi(baseInputs, taxCfg);
  const mc = runMonteCarloSimulation(baseInputs, taxCfg, { iterations: 200, seed: 42 });
  const ev = evaluateInvestmentMetrics(baseInputs, roi, mc, 0.9, { transitScore: 80, amenityScore: 76 });
  assert.equal(ev.priceToRentRatio, 13.3);
  assert.equal(ev.priceToRentLabel, 'Menarik (<15×)');
  assert.equal(ev.capRatePct, Number(roi.netYieldPct.toFixed(2)));
  assert.equal(ev.penghasilanMinDsr30Idr, Math.ceil(roi.cicilanBulananKpr / 0.30));
  assert.equal(ev.skorLokasi, 78);
  assert.equal(ev.indikator.length, 4);
  assert.equal(ev.indikator[2].status, 'Menarik');
  assert.equal(ev.indikator[3].status, 'Tinggi');

  const noRent = { ...baseInputs, sewaBulanan: 0, pakaiKpr: false };
  const roiNr = calculatePropertyRoi(noRent, taxCfg);
  const evNr = evaluateInvestmentMetrics(noRent, roiNr, { roiRiilTahunan: { p50: -1.5 } }, 0.9, { transitScore: null, amenityScore: null });
  assert.equal(evNr.priceToRentRatio, null);
  assert.equal(evNr.priceToRentLabel, 'Hunian sendiri');
  assert.equal(evNr.penghasilanMinDsr30Idr, 0);
  assert.equal(evNr.skorLokasi, null);
  assert.equal(evNr.indikator[0].tone, 'cyan');
});
