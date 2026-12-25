/**
 * Mesin Perhitungan Finansial Properti Residensial DKI Jakarta (Pure ES Module).
 * Tanpa dependensi DOM — identik di browser & Node.js unit test (`node --test`).
 *
 * Seluruh tarif pajak & biaya regulasi dibaca dari `docs/config/tax.json` (tidak ditanam sebagai angka mutlak).
 */

export function calcProgressivePpat(harga, ppatConfig) {
  const h = Math.max(Number(harga) || 0, 0);
  if (h <= 0 || !ppatConfig?.jenjang?.length) return 0;
  let biaya = 0;
  let prev = 0;
  for (const tier of ppatConfig.jenjang) {
    const cap = tier.batas_atas_idr === null || tier.batas_atas_idr === undefined ? Infinity : Number(tier.batas_atas_idr);
    const slice = Math.max(0, Math.min(h, cap) - prev);
    if (slice > 0) biaya += slice * Number(tier.tarif_maks);
    prev = cap;
    if (h <= cap) break;
  }
  return biaya;
}

export function calcBphtb(harga, statusPerolehan, bphtbConfig) {
  const h = Math.max(Number(harga) || 0, 0);
  let npoptkp = Number(bphtbConfig.npoptkp_pertama_idr) || 0;
  if (statusPerolehan === 'kedua') npoptkp = Number(bphtbConfig.npoptkp_kedua_idr) || 0;
  if (statusPerolehan === 'waris') npoptkp = Number(bphtbConfig.npoptkp_waris_idr) || 0;
  const taxable = Math.max(0, h - npoptkp);
  return taxable * Number(bphtbConfig.tarif);
}

export function calcAnnualPbb(njopEstimasi, isHunian, pbbConfig) {
  const njop = Math.max(Number(njopEstimasi) || 0, 0);
  const njoptkp = Number(pbbConfig.njoptkp_idr) || 0;
  const base = Math.max(0, njop - njoptkp);
  const persentase = isHunian ? Number(pbbConfig.persentase_njkp_hunian) : Number(pbbConfig.persentase_njkp_non_hunian);
  return base * persentase * Number(pbbConfig.tarif);
}

/**
 * Hitung jadwal anuitas KPR (cicilan bulanan & sisa pokok akhir tahun ke-T).
 */
export function calcKprSchedule(principal, annualRatePct, tenorYears) {
  const p = Math.max(Number(principal) || 0, 0);
  const years = Math.max(Math.round(Number(tenorYears) || 0), 0);
  if (p <= 0 || years <= 0) {
    return { monthlyPayment: 0, annualPayment: 0, remainingBalanceByYear: [0] };
  }
  const n = years * 12;
  const r = Math.max(Number(annualRatePct) || 0, 0) / 100 / 12;
  const monthlyPayment =
    r === 0 ? p / n : (p * (r * Math.pow(1 + r, n))) / (Math.pow(1 + r, n) - 1);

  const remainingBalanceByYear = [p];
  let bal = p;
  for (let y = 1; y <= years; y += 1) {
    for (let m = 1; m <= 12; m += 1) {
      const interest = bal * r;
      const principalPaid = monthlyPayment - interest;
      bal = Math.max(0, bal - principalPaid);
    }
    remainingBalanceByYear.push(bal < 1 ? 0 : bal);
  }
  return {
    monthlyPayment,
    annualPayment: monthlyPayment * 12,
    remainingBalanceByYear,
  };
}

/**
 * Solver IRR numerik (bisection aman pada arus kas tahunan CF_0 .. CF_T).
 * Mengembalikan nilai dalam persen (%) atau null jika tidak konvergen.
 */
export function solveIrrPct(cashFlows) {
  if (!Array.isArray(cashFlows) || cashFlows.length < 2) return null;
  const hasPos = cashFlows.some((v) => v > 0);
  const hasNeg = cashFlows.some((v) => v < 0);
  if (!hasPos || !hasNeg) return null;

  const npv = (rate) => {
    let s = 0;
    for (let t = 0; t < cashFlows.length; t += 1) {
      s += cashFlows[t] / Math.pow(1 + rate, t);
    }
    return s;
  };

  let lo = -0.95;
  let hi = 5.0;
  let fLo = npv(lo);
  let fHi = npv(hi);

  if (fLo * fHi > 0) {
    // Expand upper bound if exceptionally high return
    hi = 20.0;
    fHi = npv(hi);
    if (fLo * fHi > 0) return null;
  }

  for (let iter = 0; iter < 120; iter += 1) {
    const mid = 0.5 * (lo + hi);
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-6 || (hi - lo) < 1e-8) {
      return mid * 100;
    }
    if (fLo * fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return 0.5 * (lo + hi) * 100;
}

/**
 * Persamaan Fisher untuk ROI / imbal hasil riil pasca inflasi:
 * real = (1 + nominal) / (1 + inflasi) - 1
 */
export function toRealRatePct(nominalPct, inflationPct) {
  const n = (Number(nominalPct) || 0) / 100;
  const inf = (Number(inflationPct) || 0) / 100;
  if (1 + inf <= 0) return null;
  return ((1 + n) / (1 + inf) - 1) * 100;
}

/**
 * Hitung seluruh metrik ROI properti residensial Jakarta.
 */
export function calculatePropertyRoi(inputs, taxCfg) {
  const hargaBeli = Math.max(Number(inputs.hargaBeli) || 0, 0);
  const holdingYears = Math.max(Math.round(Number(inputs.periodeTahun) || 1), 1);
  const pakaiKpr = Boolean(inputs.pakaiKpr);
  const dpPct = pakaiKpr ? Math.min(Math.max(Number(inputs.dpPct) || 20, 5), 95) : 100;
  const bungaKprPct = Math.max(Number(inputs.bungaKprPct) || 0, 0);
  const tenorKprTahun = Math.max(Math.round(Number(inputs.tenorKprTahun) || 15), 1);

  const sewaBulanan = Math.max(Number(inputs.sewaBulanan) || 0, 0);
  const vacancyPct = Math.min(Math.max(Number(inputs.vacancyPct) || 0, 0), 100);
  const iplBulanan = Math.max(Number(inputs.iplBulanan) || 0, 0);
  const pertumbuhanHargaPct = Number(inputs.pertumbuhanHargaPct) || 0;
  const pertumbuhanSewaPct = Number(inputs.pertumbuhanSewaPct ?? inputs.inflasiPct) || 0;
  const inflasiPct = Number(inputs.inflasiPct) || 0;
  const rasioNjopPct = Math.min(Math.max(Number(inputs.rasioNjopPct) || 70, 10), 150);
  const komisiJualPct = Math.min(Math.max(Number(inputs.komisiJualPct) || 0, 0), 10);
  const statusPerolehan = inputs.statusPerolehan || 'pertama';
  const isHunian = inputs.jenisProperti !== 'tanah';

  // Biaya perolehan awal
  const dpRupiah = hargaBeli * (dpPct / 100);
  const plafonKpr = pakaiKpr ? Math.max(0, hargaBeli - dpRupiah) : 0;
  const bphtb = calcBphtb(hargaBeli, statusPerolehan, taxCfg.bphtb);
  const ppatAjb = calcProgressivePpat(hargaBeli, taxCfg.ppat_ajb);
  const balikNamaBpn = hargaBeli * Number(taxCfg.balik_nama_bpn_estimasi?.tarif || 0);
  const provisiKpr = pakaiKpr ? plafonKpr * Number(taxCfg.provisi_admin_kpr?.tarif || 0) : 0;

  const biayaAkuisisi = bphtb + ppatAjb + balikNamaBpn + provisiKpr;
  const modalAwal = dpRupiah + biayaAkuisisi;

  // Jadwal KPR
  const kpr = pakaiKpr
    ? calcKprSchedule(plafonKpr, bungaKprPct, tenorKprTahun)
    : { monthlyPayment: 0, annualPayment: 0, remainingBalanceByYear: [0] };

  const njopAwal = hargaBeli * (rasioNjopPct / 100);
  const pbbTahun1 = calcAnnualPbb(njopAwal, isHunian, taxCfg.pbb_p2);

  // Gross & Net Rental Yield (Tahun 1, terhadap harga beli)
  const sewaKotorTahun1 = sewaBulanan * 12;
  const sewaEfektifTahun1 = sewaKotorTahun1 * (1 - vacancyPct / 100);
  const biayaOpsTahun1 = iplBulanan * 12 + pbbTahun1;
  const noiTahun1 = sewaEfektifTahun1 - biayaOpsTahun1;

  const grossYieldPct = hargaBeli > 0 ? (sewaKotorTahun1 / hargaBeli) * 100 : 0;
  const netYieldPct = hargaBeli > 0 ? (noiTahun1 / hargaBeli) * 100 : 0;

  // Simulasi arus kas tahunan CF_0 .. CF_T
  const cashFlows = [-modalAwal];
  let totalDefisitOperasional = 0;
  let totalArusKasOperasional = 0;
  let titikImpasTahun = null;
  const tahunan = [];

  for (let t = 1; t <= holdingYears; t += 1) {
    const sewaEfektif = sewaKotorTahun1 * Math.pow(1 + pertumbuhanSewaPct / 100, t - 1) * (1 - vacancyPct / 100);
    const ipl = iplBulanan * 12 * Math.pow(1 + inflasiPct / 100, t - 1);
    const njopT = njopAwal * Math.pow(1 + pertumbuhanHargaPct / 100, t - 1);
    const pbbT = calcAnnualPbb(njopT, isHunian, taxCfg.pbb_p2);
    const cicilanT = pakaiKpr && t <= tenorKprTahun ? kpr.annualPayment : 0;

    const netCashT = sewaEfektif - ipl - pbbT - cicilanT;
    totalArusKasOperasional += netCashT;
    if (netCashT < 0) totalDefisitOperasional += Math.abs(netCashT);

    // Estimasi nilai jual bersih jika dijual pada akhir tahun t
    const nilaiPropertiT = hargaBeli * Math.pow(1 + pertumbuhanHargaPct / 100, t);
    const pphJualT = nilaiPropertiT * Number(taxCfg.pph_penjual?.tarif || 0);
    const komisiJualT = nilaiPropertiT * (komisiJualPct / 100);
    const sisaKprT = pakaiKpr
      ? (t <= tenorKprTahun ? kpr.remainingBalanceByYear[t] : 0)
      : 0;
    const hasilJualBersihT = nilaiPropertiT - pphJualT - komisiJualT - sisaKprT;
    const totalModalSampaiT = modalAwal + totalDefisitOperasional;
    const posisiBersihT = totalArusKasOperasional + hasilJualBersihT;

    if (titikImpasTahun === null && posisiBersihT >= totalModalSampaiT - (totalDefisitOperasional)) {
      // Cek kapan kekayaan bersih (arus kas + nilai jual bersih) >= modal awal (+ defisit sudah di dalam arus kas)
      if (posisiBersihT >= modalAwal) titikImpasTahun = t;
    }

    tahunan.push({
      tahun: t,
      sewaEfektif,
      ipl,
      pbb: pbbT,
      cicilan: cicilanT,
      arusKasBersih: netCashT,
      nilaiProperti: nilaiPropertiT,
      sisaKpr: sisaKprT,
      hasilJualBersih: hasilJualBersihT,
    });

    if (t < holdingYears) {
      cashFlows.push(netCashT);
    } else {
      cashFlows.push(netCashT + hasilJualBersihT);
    }
  }

  const akhir = tahunan[tahunan.length - 1];
  const pphPenjualAkhir = akhir.nilaiProperti * Number(taxCfg.pph_penjual?.tarif || 0);
  const komisiJualAkhir = akhir.nilaiProperti * (komisiJualPct / 100);

  const totalModalKeluar = modalAwal + totalDefisitOperasional;
  const totalMasukKumulatif = cashFlows.slice(1).reduce((s, v) => s + v, 0);
  const labaBersihNominal = totalMasukKumulatif - modalAwal;
  const roiTotalPct = totalModalKeluar > 0 ? (labaBersihNominal / totalModalKeluar) * 100 : 0;
  const irrTahunanPct = solveIrrPct(cashFlows);
  const roiRiilTahunanPct = irrTahunanPct !== null ? toRealRatePct(irrTahunanPct, inflasiPct) : null;
  const factorInflasi = Math.pow(1 + inflasiPct / 100, holdingYears);
  const roiRiilTotalPct = ((1 + roiTotalPct / 100) / factorInflasi - 1) * 100;

  // Cash-on-Cash Tahun 1 (arus kas bersih tahun 1 / modal awal tunai)
  const cashOnCashPct = modalAwal > 0 ? (tahunan[0].arusKasBersih / modalAwal) * 100 : 0;

  return {
    modalAwal,
    dpRupiah,
    plafonKpr,
    biayaAkuisisi,
    rincianBiayaAwal: {
      bphtb,
      ppatAjb,
      balikNamaBpn,
      provisiKpr,
    },
    rincianKeluar: {
      nilaiPropertiAkhir: akhir.nilaiProperti,
      pphPenjualAkhir,
      komisiJualAkhir,
      sisaKprAkhir: akhir.sisaKpr,
      hasilJualBersihAkhir: akhir.hasilJualBersih,
    },
    cicilanBulananKpr: kpr.monthlyPayment,
    pbbTahun1,
    noiTahun1,
    arusKasTahun1: tahunan[0].arusKasBersih,
    totalModalKeluar,
    labaBersihNominal,
    roiTotalPct,
    irrTahunanPct,
    roiRiilTahunanPct,
    roiRiilTotalPct,
    grossYieldPct,
    netYieldPct,
    cashOnCashPct: pakaiKpr ? cashOnCashPct : null,
    titikImpasTahun,
    cashFlows,
    tahunan,
  };
}

/**
 * Bandingkan hasil properti dengan aset pembanding (Deposito, SBN, Emas, IHSG).
 * Seluruh tingkat imbal hasil berasal dari benchmarks.json atau input pengguna.
 */
export function compareAlternativeAssets(holdingYears, inflationPct, rates, taxCfg) {
  const t = Math.max(Number(holdingYears) || 1, 1);
  const depPajak = Number(taxCfg.pajak_aset_pembanding?.deposito_pph_final?.tarif ?? 0.20);
  const sbnPajak = Number(taxCfg.pajak_aset_pembanding?.sbn_kupon_pph_final?.tarif ?? 0.10);

  const depositoNetPct = Number(rates.depositoPct) * (1 - depPajak);
  const sbnNetPct = Number(rates.sbnPct) * (1 - sbnPajak);
  const emasNetPct = Number(rates.emasPct);
  const ihsgNetPct = Number(rates.ihsgPct);

  const buildEntry = (id, label, annualNetPct, note) => ({
    id,
    label,
    tahunanNominalPct: annualNetPct,
    tahunanRiilPct: toRealRatePct(annualNetPct, inflationPct),
    totalNominalPct: (Math.pow(1 + annualNetPct / 100, t) - 1) * 100,
    totalRiilPct: (Math.pow(1 + annualNetPct / 100, t) / Math.pow(1 + inflationPct / 100, t) - 1) * 100,
    catatan: note,
  });

  return [
    buildEntry('deposito', 'Deposito', depositoNetPct, `Dipotong PPh Final ${(depPajak * 100).toFixed(0)}%`),
    buildEntry('sbn', 'SBN 10Y', sbnNetPct, `Dipotong PPh kupon ${(sbnPajak * 100).toFixed(0)}%`),
    buildEntry('emas', 'Emas (IDR)', emasNetPct, 'Asumsi tanpa spread ritel'),
    buildEntry('ihsg', 'Saham / IHSG', ihsgNetPct, 'Asumsi indeks tanpa dividen'),
  ];
}

/**
 * Deteksi otomatis asumsi ekstrem di luar rentang historis.
 */
export function checkAssumptionWarnings(inputs, marketSummary, benchmarks) {
  const warnings = [];
  const jabHist = marketSummary?.statistik_historis?.jabodebek_banten_2022_2026;
  const maxHist = jabHist?.yoy_max_pct ?? 2.24;
  const biRate = benchmarks?.acuan_suku_bunga?.bi_rate?.nilai_pct ?? 6.25;

  const g = Number(inputs.pertumbuhanHargaPct) || 0;
  if (g > 10) {
    warnings.push(`Asumsi pertumbuhan harga ${g.toFixed(1).replace('.', ',')}%/thn jauh di atas tren historis IHPR primer Jabodebek-Banten (maks ${maxHist.toFixed(2).replace('.', ',')}% yoy, 2023–2026). Gunakan skenario konservatif untuk menghindari overestimasi.`);
  } else if (g > 6) {
    warnings.push(`Asumsi pertumbuhan harga ${g.toFixed(1).replace('.', ',')}%/thn lebih tinggi dari rata-rata IHPR primer Jabodebek-Banten (${(jabHist?.yoy_rata_rata_pct ?? 1.37).toFixed(2).replace('.', ',')}% yoy). Pastikan objek memiliki katalis lokasi yang jelas.`);
  } else if (g < -5) {
    warnings.push(`Asumsi pertumbuhan harga ${g.toFixed(1).replace('.', ',')}%/thn sangat pesimistis di luar rentang historis Jabodebek-Banten.`);
  }

  const harga = Math.max(Number(inputs.hargaBeli) || 0, 1);
  const grossYield = ((Math.max(Number(inputs.sewaBulanan) || 0, 0) * 12) / harga) * 100;
  if (grossYield > 12) {
    warnings.push(`Gross rental yield tersirat mencapai ${grossYield.toFixed(1)}%/thn — sangat tinggi untuk properti residensial Jakarta. Periksa kembali angka sewa bulanan dan harga beli.`);
  }

  if (inputs.pakaiKpr) {
    const kprRate = Number(inputs.bungaKprPct) || 0;
    if (kprRate < biRate) {
      warnings.push(`Bunga KPR ${kprRate.toFixed(2)}% berada di bawah BI-Rate (${biRate.toFixed(2)}%). Bunga promo awal biasanya naik ke suku bunga floating setelah masa promo berakhir.`);
    } else if (kprRate > 16) {
      warnings.push(`Bunga KPR ${kprRate.toFixed(2)}% jauh di atas rata-rata industri BI SHPR (7,44%).`);
    }
  }

  const inf = Number(inputs.inflasiPct) || 0;
  if (inf < 0 || inf > 10) {
    warnings.push(`Asumsi inflasi ${inf.toFixed(1)}%/thn berada jauh di luar sasaran resmi BI 2026 (2,5% ± 1%).`);
  }

  const vac = Number(inputs.vacancyPct) || 0;
  if (vac > 50) {
    warnings.push(`Tingkat kekosongan (vacancy) ${vac.toFixed(0)}% sangat tinggi — lebih dari separuh tahun tanpa penyewa.`);
  }

  return warnings;
}
