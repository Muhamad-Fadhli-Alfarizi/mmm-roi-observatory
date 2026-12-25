/**
 * Render komponen DOM Jakarta Asset ROI — KPI, inspector wilayah, tabel sumber,
 * peringkat keandalan, rincian pajak, dan export CSV.
 */

import { iconSvg } from './icons.js';

export function fmtRpCompact(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'Belum tersedia';
  const sign = val < 0 ? '−' : '';
  const av = Math.abs(Number(val));
  if (av >= 1e9) return `${sign}Rp${(av / 1e9).toFixed(2)} M`;
  if (av >= 1e6) return `${sign}Rp${(av / 1e6).toFixed(1)} jt`;
  if (av >= 1e3) return `${sign}Rp${(av / 1e3).toFixed(0)} rb`;
  return `${sign}Rp${Math.round(av).toLocaleString('id-ID')}`;
}

export function fmtRpFull(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'Belum tersedia';
  const sign = val < 0 ? '−' : '';
  return `${sign}Rp${Math.round(Math.abs(Number(val))).toLocaleString('id-ID')}`;
}

export function fmtPct(val, digits = 2, withSign = false) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const n = Number(val);
  const s = withSign && n > 0 ? '+' : n < 0 ? '−' : '';
  return `${s}${Math.abs(n).toFixed(digits).replace('.', ',')}%`;
}

function reliabilityPill(tier) {
  const cls = tier === 'Tinggi' ? 'pill-high' : tier === 'Sedang' ? 'pill-mid' : 'pill-low';
  return `<span class="pill ${cls}">${tier}</span>`;
}

export function renderSummaryKpis(container, market, benchmarks) {
  const ex = market.ringkasan_eksekutif;
  const hist = market.statistik_historis.jabodebek_banten_2022_2026;
  const dep = benchmarks.acuan_suku_bunga.deposito_lps;
  const tgl = market.metadata.tanggal_pengambilan;

  const cards = [
    {
      label: 'IHPR Jabodebek-Banten',
      value: `${ex.ihpr_jabodebek_tw2_2026.toFixed(2).replace('.', ',')}`,
      context: `<strong>${fmtPct(ex.ihpr_jabodebek_yoy_pct, 2, true)} yoy</strong> · CAGR 2022–26: ${fmtPct(hist.cagr_total_pct, 2, true)}/thn`,
      source: `BI SHPR TW II 2026 (primer) · akses ${tgl}`,
      tip: 'Indeks Harga Properti Residensial pasar primer (2018=100). Wilayah Jakarta digabung dalam agregat Jabodebek-Banten oleh Bank Indonesia.',
      accent: true,
    },
    {
      label: 'Suku Bunga KPR (BI)',
      value: fmtPct(ex.suku_bunga_kpr_bi_pct, 2),
      context: `Pangsa pembelian KPR: ${fmtPct(ex.pangsa_kpr_pct, 2)}`,
      source: `Laporan Bank Umum · SHPR Grafik 9 · ${tgl}`,
      tip: 'Rata-rata suku bunga KPR industri perbankan nasional pada Triwulan II 2026.',
    },
    {
      label: 'Penjualan Primer (YoY)',
      value: fmtPct(ex.penjualan_primer_yoy_pct, 2, true),
      context: `QtQ: ${fmtPct(ex.penjualan_primer_qtq_pct, 2, true)} · Peringkat Jabodebek #${ex.peringkat_jabodebek_18kota}/18`,
      source: `BI SHPR TW II 2026 (18 kota) · akses ${tgl}`,
      tip: 'Pertumbuhan volume penjualan unit rumah baru di pasar primer dari pengembang.',
    },
    {
      label: 'Deposito Penjaminan LPS',
      value: fmtPct(dep.nilai_pct, 2),
      context: `Bersih pasca PPh 20%: ${fmtPct(dep.nilai_bersih_pct, 2)}/thn`,
      source: `LPS (1 Des 2026–31 Jan 2027) · akses ${dep.metadata.tanggal_pengambilan}`,
      tip: 'Tingkat Bunga Penjaminan (TBP) maksimum deposito Rupiah di bank umum sebagai tolok ukur risiko rendah.',
    },
  ];

  container.innerHTML = cards
    .map(
      (c) => `
      <div class="kpi-card${c.accent ? ' kpi-card--accent' : ''}">
        <div class="kpi-top">
          <span class="kpi-label">${c.label}</span>
          <button type="button" class="info-tip" aria-label="Jelaskan ${c.label}">
            ${iconSvg('info', 14)}
            <span class="info-tip-popover" role="tooltip">${c.tip}</span>
          </button>
        </div>
        <div class="kpi-value">${c.value}</div>
        <div class="kpi-context">${c.context}</div>
        <div class="kpi-source">${c.source}</div>
      </div>`
    )
    .join('');
}

export function renderMapHoverCard(el, regionData, metricLabel) {
  if (!el) return;
  if (!regionData) {
    el.classList.remove('is-visible');
    return;
  }
  const nTotal = regionData.n_listing + regionData.n_sewa + regionData.n_njop;
  el.innerHTML = `
    <div class="hover-card-head">
      <span class="hover-card-title">${regionData.nama}</span>
      ${reliabilityPill(regionData.peringkat_keandalan)}
    </div>
    <div class="hover-card-row"><span>Nilai Metrik</span><strong>${metricLabel}</strong></div>
    <div class="hover-card-row"><span>Sampel Sah</span><strong>${nTotal} observasi</strong></div>
  `;
  el.classList.add('is-visible');
}

export function renderRegionInspector(container, region, onSendToCalc) {
  if (!container || !region) return;
  const hasData = region.status_data !== 'belum_tersedia';
  container.innerHTML = `
    <div class="card-header" style="margin-bottom:0;">
      <div class="card-title-group">
        <span class="pill pill-neutral" style="width:fit-content;">${region.tipe}</span>
        <h2 class="card-title" style="font-size:1.35rem;margin-top:4px;">${region.nama}</h2>
      </div>
      ${reliabilityPill(region.peringkat_keandalan)}
    </div>

    <div class="inspector-stat-grid">
      <div class="mini-stat">
        <div class="mini-stat-label">Median Harga / m²</div>
        <div class="mini-stat-val">${region.median_harga_m2_idr ? fmtRpCompact(region.median_harga_m2_idr) : 'Belum ada'}</div>
        <div class="mini-stat-sub">n listing = ${region.n_listing}</div>
      </div>
      <div class="mini-stat">
        <div class="mini-stat-label">Median Sewa / thn</div>
        <div class="mini-stat-val">${region.median_sewa_tahunan_idr ? fmtRpCompact(region.median_sewa_tahunan_idr) : 'Belum ada'}</div>
        <div class="mini-stat-sub">n sewa = ${region.n_sewa}</div>
      </div>
      <div class="mini-stat">
        <div class="mini-stat-label">Gross Rental Yield</div>
        <div class="mini-stat-val">${region.gross_yield_pct !== null ? fmtPct(region.gross_yield_pct, 2) : 'Belum ada'}</div>
        <div class="mini-stat-sub">Estimasi sewa/harga</div>
      </div>
      <div class="mini-stat">
        <div class="mini-stat-label">NJOP Bumi (Resmi)</div>
        <div class="mini-stat-val">${region.njop_bumi_max_m2_idr ? fmtRpCompact(region.njop_bumi_max_m2_idr) : 'Belum ada'}</div>
        <div class="mini-stat-sub">${region.tahun_njop ? `Tahun ${region.tahun_njop}` : 'Data terbuka kosong'}</div>
      </div>
    </div>

    <p class="card-subtitle" style="font-size:0.82rem;line-height:1.5;">
      ${hasData
        ? `${region.catatan_sumber} Pembaruan terbaru: ${region.tanggal_update_terbaru}.`
        : `Data harga transaksi, sewa, dan NJOP untuk <strong>${region.nama}</strong> belum tersedia secara terbuka. Anda tetap dapat mensimulasikan properti di wilayah ini menggunakan input Anda sendiri pada Kalkulator ROI.`}
    </p>

    <div style="margin-top:auto;display:flex;flex-wrap:wrap;gap:8px;">
      <button type="button" class="btn btn-primary" id="btn-send-region-calc">
        ${iconSvg('calculator', 14)}
        <span>Simulasikan di Kalkulator ROI</span>
      </button>
    </div>`;

  container.querySelector('#btn-send-region-calc')?.addEventListener('click', () => onSendToCalc?.(region.id));
}

export function renderRegionsTable(tbody, regions, selectedId, onSelect) {
  tbody.innerHTML = regions
    .map((w) => {
      const nTot = w.n_listing + w.n_sewa + w.n_njop;
      const njopStr =
        w.njop_bumi_min_m2_idr && w.njop_bumi_max_m2_idr
          ? `${fmtRpCompact(w.njop_bumi_min_m2_idr)}–${fmtRpCompact(w.njop_bumi_max_m2_idr)}`
          : '<span class="na-text">Data belum tersedia</span>';
      return `
        <tr data-row-region="${w.id}" class="${w.id === selectedId ? 'is-selected' : ''}" style="cursor:pointer;">
          <td><strong>${w.nama}</strong></td>
          <td><span style="color:var(--text-secondary);font-size:0.8rem;">${w.tipe}</span></td>
          <td class="is-num">${w.median_harga_m2_idr ? fmtRpCompact(w.median_harga_m2_idr) : '<span class="na-text">Belum tersedia</span>'}</td>
          <td class="is-num">${w.median_sewa_tahunan_idr ? fmtRpCompact(w.median_sewa_tahunan_idr) : '<span class="na-text">Belum tersedia</span>'}</td>
          <td class="is-num">${w.gross_yield_pct !== null ? fmtPct(w.gross_yield_pct, 2) : '<span class="na-text">—</span>'}</td>
          <td class="is-num">${njopStr}</td>
          <td class="is-num">${nTot}</td>
          <td>${reliabilityPill(w.peringkat_keandalan)}</td>
        </tr>`;
    })
    .join('');

  tbody.querySelectorAll('[data-row-region]').forEach((tr) => {
    tr.addEventListener('click', () => onSelect?.(tr.dataset.rowRegion));
  });
}

export function renderCalcKpis(container, roiRes, mcRes) {
  const cards = [
    {
      label: 'ROI Riil Tahunan (P50)',
      value: fmtPct(mcRes.roiRiilTahunan.p50, 2, true),
      context: `Rentang P10–P90: <strong>${fmtPct(mcRes.roiRiilTahunan.p10, 1)} s.d. ${fmtPct(mcRes.roiRiilTahunan.p90, 1)}</strong>`,
      tip: 'Imbal hasil tahunan setelah dikurangi efek inflasi (persamaan Fisher). P10/P50/P90 berasal dari 2.000 simulasi Monte Carlo.',
      accent: true,
    },
    {
      label: 'IRR Tahunan (Nominal)',
      value: roiRes.irrTahunanPct !== null ? fmtPct(roiRes.irrTahunanPct, 2, true) : '—',
      context: `Peluang ROI riil > 0%: ${mcRes.roiRiilTahunan.probPositifPct.toFixed(0)}%`,
      tip: 'Internal Rate of Return: tingkat pengembalian majemuk tahunan yang menyamakan nilai sekarang seluruh arus kas masuk dan keluar.',
    },
    {
      label: 'ROI Total (Nominal)',
      value: fmtPct(roiRes.roiTotalPct, 1, true),
      context: `Riil total: ${fmtPct(roiRes.roiRiilTotalPct, 1, true)}`,
      tip: 'Total laba bersih dibanding total modal tunai yang keluar (termasuk DP, pajak beli, dan defisit arus kas bila ada).',
    },
    {
      label: 'Rental Yield (Kotor / Bersih)',
      value: fmtPct(roiRes.grossYieldPct, 2),
      context: `Bersih (pasca vacancy, IPL, PBB): ${fmtPct(roiRes.netYieldPct, 2)}`,
      tip: 'Rasio pendapatan sewa tahunan terhadap harga beli. Gross = sebelum biaya; Net = setelah kekosongan, IPL, dan PBB.',
    },
    {
      label: 'Cash-on-Cash (Tahun 1)',
      value: roiRes.cashOnCashPct !== null ? fmtPct(roiRes.cashOnCashPct, 2, true) : 'Tunai (N/A)',
      context: roiRes.cashOnCashPct !== null ? `Arus kas thn 1: ${fmtRpCompact(roiRes.arusKasTahun1)}` : 'Aktif saat memakai skema KPR',
      tip: 'Arus kas bersih tahun pertama (setelah cicilan KPR, IPL, PBB) dibagi total modal awal tunai (DP + pajak/biaya awal).',
    },
    {
      label: 'Titik Impas',
      value: roiRes.titikImpasTahun !== null ? `Tahun ke-${roiRes.titikImpasTahun}` : '> Periode',
      context: `Modal awal tunai: ${fmtRpCompact(roiRes.modalAwal)}`,
      tip: 'Tahun pertama ketika kekayaan bersih (arus kas kumulatif + hasil jual bersih setelah pajak/komisi/sisa KPR) menutup modal awal.',
    },
  ];

  container.innerHTML = cards
    .map(
      (c) => `
      <div class="kpi-card${c.accent ? ' kpi-card--accent' : ''}">
        <div class="kpi-top">
          <span class="kpi-label">${c.label}</span>
          <button type="button" class="info-tip" aria-label="Jelaskan ${c.label}">
            ${iconSvg('info', 13)}
            <span class="info-tip-popover" role="tooltip">${c.tip}</span>
          </button>
        </div>
        <div class="kpi-value" style="font-size:1.45rem;">${c.value}</div>
        <div class="kpi-context">${c.context}</div>
      </div>`
    )
    .join('');
}

export function renderCostBreakdown(container, roiRes, inputs) {
  const rows = [
    ['Uang Muka / Pembayaran Awal', fmtRpFull(roiRes.dpRupiah)],
    ['BPHTB DKI Jakarta', fmtRpFull(roiRes.rincianBiayaAwal.bphtb)],
    ['Honorarium PPAT (AJB, batas maks)', fmtRpFull(roiRes.rincianBiayaAwal.ppatAjb)],
    ['Estimasi Balik Nama & Cek BPN', fmtRpFull(roiRes.rincianBiayaAwal.balikNamaBpn)],
    ['Estimasi Provisi & Admin KPR', fmtRpFull(roiRes.rincianBiayaAwal.provisiKpr)],
    ['Total Modal Awal Tunai', fmtRpFull(roiRes.modalAwal)],
    ['Cicilan KPR / Bulan', inputs.pakaiKpr ? fmtRpFull(roiRes.cicilanBulananKpr) : 'Rp0 (Tunai)'],
    ['Estimasi PBB-P2 Tahun 1', fmtRpFull(roiRes.pbbTahun1)],
    ['Proyeksi Harga Jual Kotor', fmtRpFull(roiRes.rincianKeluar.nilaiPropertiAkhir)],
    ['PPh Final Penjual (2,5%)', fmtRpFull(roiRes.rincianKeluar.pphPenjualAkhir)],
    ['Komisi Agen Jual', fmtRpFull(roiRes.rincianKeluar.komisiJualAkhir)],
    ['Sisa Pokok KPR saat Jual', fmtRpFull(roiRes.rincianKeluar.sisaKprAkhir)],
    ['Hasil Jual Bersih', fmtRpFull(roiRes.rincianKeluar.hasilJualBersihAkhir)],
    ['Total Modal Keluar (+ defisit)', fmtRpFull(roiRes.totalModalKeluar)],
  ];
  container.innerHTML = rows.map(([k, v]) => `<div class="cost-row"><span>${k}</span><strong>${v}</strong></div>`).join('');
}

export function renderTrustTables(market, benchmarks, regionMetrics, geojson, taxCfg) {
  const bm = benchmarks;
  const sources = [
    {
      nama: 'Bank Indonesia — SHPR TW II 2026',
      periode: market.metadata.periode,
      cakupan: 'Nasional (18 kota) & Jabodebek-Banten',
      akses: market.metadata.tanggal_pengambilan,
      status: '<span class="pill pill-high">Resmi (PDF)</span>',
      limit: market.metadata.keterbatasan,
    },
    {
      nama: 'geoBoundaries IDN ADM2 (CC BY 3.0 IGO)',
      periode: geojson.metadata.periode,
      cakupan: '6 wilayah administrasi DKI Jakarta',
      akses: geojson.metadata.tanggal_pengambilan,
      status: '<span class="pill pill-high">Terbuka</span>',
      limit: geojson.metadata.keterbatasan,
    },
    {
      nama: 'LPS — Tingkat Bunga Penjaminan Deposito',
      periode: bm.acuan_suku_bunga.deposito_lps.metadata.periode,
      cakupan: 'Nasional (Bank Umum Rupiah)',
      akses: bm.acuan_suku_bunga.deposito_lps.metadata.tanggal_pengambilan,
      status: '<span class="pill pill-high">Resmi</span>',
      limit: bm.acuan_suku_bunga.deposito_lps.metadata.keterbatasan,
    },
    {
      nama: 'Yahoo Finance — IHSG (^JKSE)',
      periode: bm.seri_pasar.ihsg.metadata.periode || '—',
      cakupan: 'Nasional (BEI)',
      akses: bm.seri_pasar.ihsg.metadata.tanggal_pengambilan,
      status: bm.seri_pasar.ihsg.status === 'tersedia_otomatis'
        ? '<span class="pill pill-mid">Otomatis</span>'
        : '<span class="pill pill-low">Gagal</span>',
      limit: bm.seri_pasar.ihsg.metadata.keterbatasan,
    },
    {
      nama: 'Yahoo Finance — Emas Spot × USD/IDR',
      periode: bm.seri_pasar.emas_idr.metadata.periode || '—',
      cakupan: 'Global dikonversi Rupiah/gram',
      akses: bm.seri_pasar.emas_idr.metadata.tanggal_pengambilan,
      status: bm.seri_pasar.emas_idr.status === 'tersedia_otomatis'
        ? '<span class="pill pill-mid">Proksi</span>'
        : '<span class="pill pill-low">Gagal</span>',
      limit: bm.seri_pasar.emas_idr.metadata.keterbatasan,
    },
    {
      nama: 'Yield SBN 10Y & Sasaran Inflasi BI',
      periode: 'Acuan 2026',
      cakupan: 'Nasional',
      akses: bm.metadata.tanggal_pengambilan,
      status: '<span class="pill pill-low">Asumsi diedit</span>',
      limit: 'Tidak tersedia feed API terbuka stabil; dapat diubah langsung di Kalkulator ROI.',
    },
    {
      nama: 'Harga Transaksi, Sewa & NJOP per Kecamatan',
      periode: regionMetrics.metadata.periode,
      cakupan: '6 wilayah DKI Jakarta',
      akses: regionMetrics.metadata.tanggal_pengambilan,
      status: regionMetrics.ringkasan_validasi.total_sampel_valid > 0
        ? '<span class="pill pill-mid">CSV Pengguna</span>'
        : '<span class="pill pill-danger">Belum tersedia</span>',
      limit: regionMetrics.metadata.keterbatasan,
    },
  ];

  document.getElementById('sources-table-body').innerHTML = sources
    .map(
      (s) => `
      <tr>
        <td><strong>${s.nama}</strong></td>
        <td class="mono" style="font-size:0.74rem;">${s.periode}</td>
        <td style="font-size:0.82rem;">${s.cakupan}</td>
        <td class="mono" style="font-size:0.76rem;">${s.akses}</td>
        <td>${s.status}</td>
        <td style="font-size:0.78rem;color:var(--text-secondary);min-width:220px;">${s.limit}</td>
      </tr>`
    )
    .join('');

  const relRows = [
    {
      label: 'IHPR Jabodebek-Banten (BI SHPR)',
      jenis: 'Indeks Pasar Primer (Agregat)',
      n: `${market.seri_jabodebek_banten.length} triwulan`,
      tgl: market.metadata.tanggal_pengambilan,
      tier: 'Sedang',
      note: 'Resmi & terverifikasi, namun mencakup Jabodebek-Banten (bukan DKI terpisah / sekunder).',
    },
    ...regionMetrics.wilayah.map((w) => ({
      label: w.nama,
      jenis: 'Listing / Sewa / NJOP Wilayah',
      n: `${w.n_listing + w.n_sewa + w.n_njop} baris`,
      tgl: w.tanggal_update_terbaru || '—',
      tier: w.peringkat_keandalan,
      note: w.status_data === 'belum_tersedia'
        ? 'Belum ada sampel CSV pengguna; isi template di data/templates/.'
        : 'Berasal dari sampel sah pengguna (harga penawaran, bukan transaksi final).',
    })),
  ];

  document.getElementById('reliability-table-body').innerHTML = relRows
    .map(
      (r) => `
      <tr>
        <td><strong>${r.label}</strong></td>
        <td style="font-size:0.8rem;color:var(--text-secondary);">${r.jenis}</td>
        <td class="is-num">${r.n}</td>
        <td class="mono" style="font-size:0.76rem;">${r.tgl}</td>
        <td>${reliabilityPill(r.tier)}</td>
        <td style="font-size:0.78rem;color:var(--text-secondary);">${r.note}</td>
      </tr>`
    )
    .join('');

  // Tax accordion table
  document.getElementById('tax-accordion-note').textContent =
    `Tanggal pembaruan konfigurasi: ${taxCfg.tanggal_pembaruan}. ${taxCfg.catatan_umum}`;
  const taxRows = [
    [taxCfg.bphtb.nama, '5% × (Harga − NPOPTKP Rp250 jt / Rp0 / Rp1 M)', taxCfg.bphtb.dasar_hukum, taxCfg.bphtb.tanggal_berlaku, taxCfg.bphtb.status_verifikasi],
    [taxCfg.pbb_p2.nama, '0,5% × 40% hunian × (NJOP − Rp60 jt)', taxCfg.pbb_p2.dasar_hukum, taxCfg.pbb_p2.tanggal_berlaku, taxCfg.pbb_p2.status_verifikasi],
    [taxCfg.pph_penjual.nama, '2,5% nilai bruto jual', taxCfg.pph_penjual.dasar_hukum, taxCfg.pph_penjual.tanggal_berlaku, taxCfg.pph_penjual.status_verifikasi],
    [taxCfg.ppat_ajb.nama, 'Progresif maks 1% / 0,75% / 0,5% / 0,25%', taxCfg.ppat_ajb.dasar_hukum, taxCfg.ppat_ajb.tanggal_berlaku, taxCfg.ppat_ajb.status_verifikasi],
    [taxCfg.balik_nama_bpn_estimasi.nama, '0,2% (estimasi)', taxCfg.balik_nama_bpn_estimasi.dasar_hukum, '—', taxCfg.balik_nama_bpn_estimasi.status_verifikasi],
    [taxCfg.provisi_admin_kpr.nama, '1,5% dari plafon KPR (estimasi)', taxCfg.provisi_admin_kpr.dasar_hukum, '—', taxCfg.provisi_admin_kpr.status_verifikasi],
    [taxCfg.komisi_agen_jual.nama, '2,5% harga jual (dapat diubah)', taxCfg.komisi_agen_jual.dasar_hukum, '—', taxCfg.komisi_agen_jual.status_verifikasi],
  ];
  document.getElementById('tax-table-body').innerHTML = taxRows
    .map(
      ([nama, tarif, hukum, berlaku, st]) => `
      <tr>
        <td><strong>${nama}</strong></td>
        <td class="mono" style="font-size:0.78rem;">${tarif}</td>
        <td style="font-size:0.78rem;color:var(--text-secondary);">${hukum}</td>
        <td class="mono" style="font-size:0.75rem;">${berlaku || '—'}</td>
        <td><span class="pill ${st === 'terverifikasi_regulasi' ? 'pill-high' : 'pill-low'}">${st === 'terverifikasi_regulasi' ? 'Regulasi' : 'Asumsi pasar'}</span></td>
      </tr>`
    )
    .join('');
}

export function exportCalcCsv(inputs, roiRes, mcRes, assets) {
  const lines = [
    'metrik,nilai',
    `wilayah,${inputs.wilayah}`,
    `jenis_properti,${inputs.jenisProperti}`,
    `harga_beli_idr,${inputs.hargaBeli}`,
    `skema,${inputs.pakaiKpr ? 'KPR' : 'Tunai'}`,
    `periode_tahun,${inputs.periodeTahun}`,
    `pertumbuhan_harga_pct,${inputs.pertumbuhanHargaPct}`,
    `inflasi_pct,${inputs.inflasiPct}`,
    `modal_awal_tunai_idr,${Math.round(roiRes.modalAwal)}`,
    `total_modal_keluar_idr,${Math.round(roiRes.totalModalKeluar)}`,
    `roi_total_nominal_pct,${roiRes.roiTotalPct.toFixed(2)}`,
    `irr_tahunan_pct,${roiRes.irrTahunanPct !== null ? roiRes.irrTahunanPct.toFixed(2) : ''}`,
    `roi_riil_p10_pct,${mcRes.roiRiilTahunan.p10.toFixed(2)}`,
    `roi_riil_p50_pct,${mcRes.roiRiilTahunan.p50.toFixed(2)}`,
    `roi_riil_p90_pct,${mcRes.roiRiilTahunan.p90.toFixed(2)}`,
    `gross_yield_pct,${roiRes.grossYieldPct.toFixed(2)}`,
    `net_yield_pct,${roiRes.netYieldPct.toFixed(2)}`,
    `cash_on_cash_pct,${roiRes.cashOnCashPct !== null ? roiRes.cashOnCashPct.toFixed(2) : ''}`,
    `titik_impas_tahun,${roiRes.titikImpasTahun ?? 'melebihi_periode'}`,
    ...assets.map((a) => `pembanding_${a.id}_riil_pct,${a.tahunanRiilPct.toFixed(2)}`),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'jakarta-asset-roi-estimasi.csv';
  a.click();
  URL.revokeObjectURL(url);
}
