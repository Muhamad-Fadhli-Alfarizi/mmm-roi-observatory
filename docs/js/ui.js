/**
 * Formatter angka id-ID & renderer DOM untuk UI "CITY LIGHT".
 * Format wajib: "Rp 12,4 jt/m²", "7,8%", pemisah ribuan titik, desimal koma.
 */

import { iconSvg } from './icons.js';
import { LAMP_RAMP, NEG_RAMP, KLASTER_COLORS, LISA_COLORS, rampForMetric, totalBanjir } from './jakarta-map.js';
import { median } from './layers.js';
import { renderMoranScatterSvg, renderBarListSvg } from './charts.js';

export function fmtNum(val, digits = 1) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return Number(val).toLocaleString('id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtInt(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return Math.round(Number(val)).toLocaleString('id-ID');
}

export function fmtPct(val, digits = 1, withSign = false) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const n = Number(val);
  const sign = withSign && n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${fmtNum(Math.abs(n), digits)}%`;
}

export function fmtRpM2(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const n = Number(val);
  if (n >= 1e6) return `Rp ${fmtNum(n / 1e6, 1)} jt/m²`;
  return `Rp ${fmtInt(n)}/m²`;
}

export function fmtRpFull(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const sign = val < 0 ? '−' : '';
  return `${sign}Rp ${fmtInt(Math.abs(Number(val)))}`;
}

export function fmtRpShort(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const sign = val < 0 ? '−' : '';
  const av = Math.abs(Number(val));
  if (av >= 1e9) return `${sign}Rp ${fmtNum(av / 1e9, 2)} M`;
  if (av >= 1e6) return `${sign}Rp ${fmtNum(av / 1e6, 1)} jt`;
  return `${sign}Rp ${fmtInt(av)}`;
}

export function formatMetricValue(val, metricKey) {
  if (val === null || val === undefined) return 'Data belum tersedia';
  if (metricKey === 'transit' || metricKey === 'amenities') return `Skor ${fmtInt(val)}/100`;
  if (metricKey === 'harga' || metricKey === 'njop') return fmtRpM2(val);
  if (metricKey === 'banjir') return Number(val) === 0 ? 'tanpa catatan' : `${fmtInt(val)} kejadian`;
  if (metricKey === 'padat') return `${fmtInt(val)} jiwa/km²`;
  if (metricKey === 'tinggi') return `${fmtInt(val)} mdpl`;
  if (metricKey === 'hijau') return fmtPct(val, 1);
  if (metricKey === 'harian') return `${fmtInt(val)} tempat`;
  if (metricKey === 'klaster') return `Klaster ${Number(val) + 1}`;
  if (metricKey === 'yield') return fmtPct(val, 2);
  if (metricKey === 'growth' || metricKey === 'roi') return fmtPct(val, 2, true);
  if (metricKey === 'lisa') {
    const names = { HH: 'HH Hotspot', HL: 'HL Outlier', LL: 'LL Coldspot', LH: 'LH Outlier', NS: 'Tidak signifikan' };
    return names[val] || '—';
  }
  return String(val);
}

/** Angka pendek untuk ujung skala, sumbu grafik, dan nilai per kota. */
export function formatBatas(val, metricKey) {
  if (metricKey === 'harga' || metricKey === 'njop') return `${fmtNum(Number(val) / 1e6, 1)} jt`;
  if (metricKey === 'yield' || metricKey === 'hijau') return fmtPct(val, 1);
  if (metricKey === 'growth' || metricKey === 'roi') return fmtPct(val, 1, true);
  if (metricKey === 'tinggi') return `${fmtInt(val)} m`;
  return fmtInt(val);
}

const KLASTER_SINGKAT = ['Nilai tinggi', 'Padat', 'Banjir', 'Jauh stasiun'];

export function renderMapLegend(container, metricKey, scale, contextMode = 'off') {
  if (!container) return;
  const garis = contextMode === 'full'
    ? '<span class="legend-dot"><i class="legend-transit-line"></i>Jalur rel</span>'
    : contextMode === 'artery'
      ? '<span class="legend-dot"><i class="legend-artery-line"></i>Jalan utama</span>'
      : '';
  const kategori = metricKey === 'lisa'
    ? [['Kelompok tinggi', LISA_COLORS.HH], ['Kelompok rendah', LISA_COLORS.LL], ['Beda dari sekitar', LISA_COLORS.HL, LISA_COLORS.LH], ['Tidak ada pola', LISA_COLORS.NS]]
    : metricKey === 'klaster' ? KLASTER_SINGKAT.map((nm, i) => [nm, KLASTER_COLORS[i]]) : null;
  if (kategori) {
    container.innerHTML = kategori.map(([nm, ...w]) => `<span class="legend-dot">${w.map((c) => `<i style="background:${c}"></i>`).join('')}${nm}</span>`).join('') + garis;
    return;
  }
  if (!scale?.hasData) {
    container.innerHTML = `<span>Belum ada data untuk lapisan ini</span>${garis}`;
    return;
  }
  const ramp = (warna) => `<span class="legend-ramp">${warna.map((c) => `<i style="background:${c}"></i>`).join('')}</span>`;
  container.innerHTML = `${scale.hasNeg ? `<span>${formatBatas(scale.minNeg, metricKey)}</span>${ramp([...NEG_RAMP].reverse())}` : ''}
    <span>${formatBatas(scale.minPos, metricKey)}</span>${ramp(rampForMetric(metricKey))}<span>${formatBatas(scale.maxPos, metricKey)}</span>${garis}`;
}

export function renderCalcCosts(container, roiRes, inputs) {
  const rows = [
    ['Uang muka / DP', fmtRpFull(roiRes.dpRupiah)],
    ['BPHTB DKI', fmtRpFull(roiRes.rincianBiayaAwal.bphtb)],
    ['PPAT (AJB maks)', fmtRpFull(roiRes.rincianBiayaAwal.ppatAjb)],
    ['Balik nama BPN', fmtRpFull(roiRes.rincianBiayaAwal.balikNamaBpn)],
    ['Provisi KPR', fmtRpFull(roiRes.rincianBiayaAwal.provisiKpr)],
    ['Modal awal tunai', fmtRpFull(roiRes.modalAwal)],
    ['Cicilan KPR/bln', inputs.pakaiKpr ? fmtRpFull(roiRes.cicilanBulananKpr) : 'Rp 0'],
    ['PBB-P2 thn 1', fmtRpFull(roiRes.pbbTahun1)],
    ['Nilai jual kotor', fmtRpFull(roiRes.rincianKeluar.nilaiPropertiAkhir)],
    ['PPh penjual (2,5%)', fmtRpFull(roiRes.rincianKeluar.pphPenjualAkhir)],
    ['Komisi jual', fmtRpFull(roiRes.rincianKeluar.komisiJualAkhir)],
    ['Sisa KPR akhir', fmtRpFull(roiRes.rincianKeluar.sisaKprAkhir)],
    ['Hasil jual bersih', fmtRpFull(roiRes.rincianKeluar.hasilJualBersihAkhir)],
    ['Titik impas', roiRes.titikImpasTahun !== null ? `Tahun ke-${roiRes.titikImpasTahun}` : '> Periode'],
  ];
  container.innerHTML = rows.map(([k, v]) => `<div class="cost-row"><span>${k}</span><strong>${v}</strong></div>`).join('');
}

export function renderCalcEvalStd(container, evalRes, inputs) {
  if (!container || !evalRes) {
    if (container) container.hidden = true;
    return;
  }
  container.hidden = false;
  const rowsHtml = evalRes.indikator.map((ind) => `
    <div class="eval-std-row">
      <span class="eval-std-lbl">${ind.label}</span>
      <span class="eval-std-val">${ind.nilai}</span>
      <span class="eval-std-status tone-${ind.tone}">${ind.status}</span>
    </div>`).join('');
  const dsrHtml = inputs?.pakaiKpr && evalRes.penghasilanMinDsr30Idr > 0
    ? `<span>Gaji bulanan agar cicilan maksimal 30%: <strong>${fmtRpShort(evalRes.penghasilanMinDsr30Idr)}</strong></span>`
    : `<span>Skema: <strong>Tunai, tanpa cicilan</strong></span>`;
  container.innerHTML = `
    <div class="eval-std-grid">${rowsHtml}</div>
    <div class="eval-std-foot">
      <span>Cap Rate: <strong>${fmtPct(evalRes.capRatePct, 2)}</strong></span>
      ${dsrHtml}
    </div>`;
}

/** Harga per m² yang diisi dibanding NJOP tanah kelurahan itu. */
export function renderCalcNjop(container, inputs, kel) {
  if (!container) return;
  const nj = kel?.resmi?.nj[2];
  container.hidden = !nj || inputs.jenisProperti === 'apartemen';
  if (container.hidden) return;
  const perM2 = inputs.hargaBeli / inputs.luasM2;
  container.innerHTML = `<div class="dt-rows">
      <div><span>Harga per m² dari isianmu</span><strong>${fmtRpM2(perM2)}</strong></div>
      <div><span>NJOP tengah di ${kel.nama_kel}</span><strong>${fmtRpM2(nj)}</strong></div>
      <div><span>Perbandingan</span><strong>${fmtNum(perM2 / nj, 1)} kali NJOP</strong></div>
    </div>
    <p class="empty-hint">${inputs.jenisProperti === 'rumah' ? 'Isi luas tanah supaya sebanding. Harga rumah juga memuat nilai bangunan. ' : ''}NJOP adalah nilai pajak, jadi harga pasar bisa lebih tinggi.</p>`;
}

function tierBadgeHtml(tier) {
  const cls = tier === 'Tinggi' ? 'is-high' : tier === 'Sedang' ? 'is-mid' : '';
  const ic = tier === 'Tinggi' ? 'checkCircle' : tier === 'Sedang' ? 'alertCircle' : 'minusCircle';
  return `<span class="tier-tag ${cls}">${iconSvg(ic, 11)}<span>${tier}</span></span>`;
}

export function renderDataTabContent(market, benchmarks, regionMetrics, spatialAnalysis, contextLines, mediaMeta, transitAccess, demographics, amenitiesData = null, official = null, lingkungan = null) {
  const spatialSec = document.getElementById('data-spatial-sec');
  const tag = document.getElementById('data-status-tag');
  const nObs = regionMetrics.kelurahan.filter((k) => Number(k.median_harga_m2_idr) > 0).length;
  if (tag) {
    tag.textContent = `${nObs} / 267 kel.`;
    tag.className = `tier-tag${nObs >= 8 ? ' is-high' : ''}`;
  }

  if (spatialSec) {
    if (spatialAnalysis?.status === 'aktif') {
      const gm = spatialAnalysis.globalMoran;
      const lc = spatialAnalysis.lisaCounts;
      const rel = spatialAnalysis.relationships;
      const isNjop = spatialAnalysis.basis === 'njop';
      const sel = (label, nilai, ket, lampu = false) => `<div class="metric-cell"><span class="metric-label">${label}</span><span class="metric-val${lampu ? ' is-lamp' : ''}">${nilai}</span><span class="metric-delta">${ket}</span></div>`;
      spatialSec.innerHTML = `
        <h2>Pola spasial ${isNjop ? 'nilai tanah' : 'harga sampel'}</h2>
        <p class="ket">${isNjop
          ? `Dari ${spatialAnalysis.nKelurahanTeramati} kelurahan daratan. NJOP ditetapkan per zona, jadi sebagian kemiripan bisa berasal dari cara penetapannya. Uji ulang dengan harga sampel.`
          : `Dari ${spatialAnalysis.nKelurahanTeramati} kelurahan yang punya sampel.`}</p>
        <div class="metric-grid-2">
          ${sel("Moran's I", fmtNum(gm.I, 3), `p ${fmtNum(gm.pValue, 3)}, z ${fmtNum(gm.zScore, 1)}`, true)}
          ${sel('Kelurahan berpola', fmtInt(lc.HH + lc.HL + lc.LL + lc.LH), `${lc.HH} tinggi, ${lc.LL} rendah, ${lc.HL + lc.LH} berbeda`)}
          ${sel('Korelasi jarak SCBD', rel?.olsDistance ? fmtNum(rel.olsDistance.r, 2).replace('-', '−') : '—', rel?.olsDistance ? `R² ${fmtPct(rel.olsDistance.r2 * 100, 1)}` : '')}
          ${sel('Tambahan R² dari tetangga', rel?.deltaR2Spasial !== null ? `+${fmtNum(rel.deltaR2Spasial * 100, 1)} pp` : '—', rel?.eta2Kota !== null ? `Beda antarkota ${fmtPct(rel.eta2Kota * 100, 1)}` : '')}
        </div>
        <div class="svg-chart" id="moran-svg-host"></div>`;
      renderMoranScatterSvg(spatialSec.querySelector('#moran-svg-host'), spatialAnalysis);
    } else {
      spatialSec.innerHTML = `
        <h2>Pola spasial</h2>
        <p class="ket">Butuh sedikitnya 8 kelurahan dengan harga. Muat CSV harga lokal untuk menghitung Moran's I dan LISA.</p>
        <button type="button" class="btn btn-ghost" id="btn-data-try-demo">Coba data simulasi</button>`;
    }
  }

  const klBody = document.getElementById('klaster-tbody');
  if (klBody && official) {
    const med = median;
    const trKel = transitAccess?.kelurahan || {};
    klBody.innerHTML = official.klaster.label.map((nm, i) => {
      const anggota = regionMetrics.kelurahan.filter((k) => k.resmi?.k === i);
      return `<tr><td><span class="legend-dot"><i style="background:${KLASTER_COLORS[i]}"></i><span>${nm}</span></span></td><td class="num">${anggota.length}</td><td class="num">${fmtNum(med(anggota.map((k) => k.resmi.nj[2])) / 1e6, 1)}</td><td class="num">${med(anggota.map((k) => totalBanjir(k.resmi)))}</td><td class="num">${fmtNum(med(anggota.map((k) => trKel[k.kode_kel].d)), 1)}</td></tr>`;
    }).join('');
    const u = official.klaster.uji_k.find((x) => x.k === official.klaster.k);
    document.getElementById('klaster-note').textContent = `Nilai tengah tiap klaster: NJOP dalam juta rupiah per m², jumlah banjir, dan jarak stasiun dalam km. Silhouette ${fmtNum(u.silhouette, 3)}, kestabilan bootstrap ${fmtNum(u.stabilitas, 3)}, kesesuaian dengan Ward ${fmtNum(u.ari_ward, 2)}. Silhouette serendah ini berarti klaster hanya ringkasan, bukan batas tegas, dan tidak dipakai untuk menilai ROI.`;
  }

  const tbody = document.getElementById('reliability-tbody');
  if (tbody) {
    tbody.innerHTML = [
      `<tr><td>BI SHPR Jabodebek</td><td class="num">—</td><td class="num">${market.seri_jabodebek_banten.length} tw</td><td style="text-align:right;">${tierBadgeHtml('Sedang')}</td></tr>`,
      ...regionMetrics.kota.map((w) => {
        return `<tr><td>${w.nama}</td><td class="num">${w.kelurahan_terisi}/${w.jumlah_kelurahan}</td><td class="num">${w.n_listing + w.n_sewa + w.n_njop}</td><td style="text-align:right;">${tierBadgeHtml(w.peringkat_keandalan)}</td></tr>`;
      }),
    ].join('');
  }

  const demoTbody = document.getElementById('demographics-tbody');
  if (demoTbody && demographics?.kota?.length) {
    const dt = demographics.dki_total;
    demoTbody.innerHTML = [
      ...demographics.kota.map((k) => `<tr><td>${k.nama}</td><td class="num">${fmtInt(k.penduduk)}</td><td class="num">${fmtNum(k.luas_km2, 1)}</td><td class="num">${fmtInt(k.kepadatan_km2)}</td></tr>`),
      `<tr style="border-top:1px solid var(--line);font-weight:600;color:var(--text-1);"><td>Total DKI Jakarta</td><td class="num">${fmtInt(dt.penduduk)}</td><td class="num">${fmtNum(dt.luas_km2, 1)}</td><td class="num">${fmtInt(dt.kepadatan_km2)}</td></tr>`,
    ].join('');
  }

  // Tabel sumber data lengkap (satu tempat utama, tidak diduplikasi di popover)
  const srcTbody = document.getElementById('data-sources-tbody');
  if (srcTbody) {
    const tgl = market.metadata.tanggal_pengambilan;
    const ctxMeta = contextLines?.metadata || {};
    const trMeta = transitAccess?.metadata || {};
    const amMeta = amenitiesData?.metadata || {};
    const amCount = amMeta.rincian_fasilitas || {};
    const amDesc = amCount.hospital
      ? `${fmtInt(amCount.hospital)} RS · ${fmtInt(amCount.mall)} mal · ${fmtInt(amCount.university)} kampus · ${fmtInt(amCount.school)} sekolah`
      : 'RS, Mal, Kampus & Sekolah DKI';
    const demoMeta = demographics?.metadata || {};
    const demoTot = demographics?.dki_total || null;
    const bm = benchmarks;
    const osmDesc = trMeta.jumlah_halte_transjakarta
      ? `Jalur, ${fmtInt(trMeta.jumlah_stasiun || 109)} stasiun rel & ${fmtInt(trMeta.jumlah_halte_transjakarta)} halte TJ`
      : `Jalur & ${fmtInt(trMeta.jumlah_stasiun || 109)} stasiun MRT/LRT/KRL`;
    const demoDesc = demoTot
      ? `${demoMeta.periode || '2025'} · ${fmtNum(demoTot.penduduk / 1e6, 2)} jt jiwa · ${fmtNum(demoTot.luas_km2, 1)} km²`
      : '2025 · 6 kota/kab. administrasi DKI';
    const rows = [
      ['BI SHPR', `${market.metadata.periode} · Nas & Jabodebek-Banten`, `${tgl} · Harga rumah baru dari pengembang, bukan rumah bekas`],
      ['wilayah_boundaries (MIT)', '2025 · 267 kel. DKI Jakarta', '2026-12-25 · Batas administratif, bukan kadastral BPN'],
      ['geoBoundaries ADM2 (CC BY 3.0)', '2020 · Kep. Seribu & 5 kota', '2026-12-25 · Orientasi batas kota'],
      ['OpenStreetMap (ODbL 1.0)', osmDesc, `${trMeta.tanggal_pengambilan || ctxMeta.tanggal_pengambilan || tgl} · Jarak Haversine sentroid; TJ 70/30 rel`],
      ['OpenStreetMap: fasilitas publik (ODbL 1.0)', amDesc, `${amMeta.tanggal_pengambilan || tgl} · Jarak Haversine sentroid ke fasilitas OSM`],
      ['Kepmendagri 2025 (cahyadsn/wilayah, MIT)', demoDesc, `${demoMeta.tanggal_pengambilan || tgl} · Tingkat kota/kab. administrasi, bukan per kelurahan`],
      ['NJOP bumi 2026 (Kepgub DKI 27/2026)', '244.686 baris jalan/blok · 267 kel.', '2026-12-26 · Nilai pajak, bukan harga pasar. Median per kelurahan, bobot sama tiap baris'],
      ['Satu Data Jakarta: banjir', 'Jan–Sep 2025, Jan–Mar 2026 · per kelurahan', '2026-12-26 · Jumlah kejadian, bukan tinggi air. Okt–Des 2025 tidak ada'],
      ['Satu Data Jakarta: kepadatan', '2019 · per kelurahan', `2026-12-26 · Dihitung ulang untuk ${official?.metadata.kepadatan_dikoreksi.join(', ')} karena luas di sumber salah skala`],
      ['LPS Penjaminan', `Des 2026–Jan 2027 · Nasional (${fmtPct(bm.acuan_suku_bunga.deposito_lps.nilai_pct, 2)})`, `${bm.acuan_suku_bunga.deposito_lps.metadata.tanggal_pengambilan} · Batas atas penjaminan`],
      ['Yahoo Finance', '5 thn · IHSG & Emas IDR/g', `${bm.metadata.tanggal_pengambilan} · Tanpa dividen / spread ritel`],
      ['Copernicus DEM GLO-90 lewat Open-Meteo (CC BY 4.0)', `Ketinggian · ${fmtInt(lingkungan?.metadata.jumlah.titik_ketinggian)} titik contoh`, `${lingkungan?.metadata.tanggal_pengambilan} · Mengukur permukaan, jadi atap gedung dan pohon ikut terhitung`],
      ['OpenStreetMap: ruang hijau, toko, tempat makan (ODbL 1.0)', `${fmtInt(lingkungan?.metadata.jumlah.bidang_hijau)} bidang hijau · ${fmtInt(lingkungan?.metadata.jumlah.toko_pasar)} toko dan pasar · ${fmtInt(lingkungan?.metadata.jumlah.tempat_makan)} tempat makan`, `${lingkungan?.metadata.tanggal_pengambilan} · Angka kecil bisa berarti belum dipetakan`],
      ['Foto wilayah: Wikimedia Commons', mediaMeta?.cakupan, `${mediaMeta?.tanggal_pengambilan} · Nama fotografer dan lisensi ada di tiap foto. Lokasi mengikuti koordinat dari pengunggah`],
      ['Foto cover malam: Wikimedia Commons', '3 skyline malam Jakarta (SCBD, Kuningan, Dukuh Atas)', '2026-12-27 · CC BY-SA 2.0 (Muhammad Rasyid Prabowo) & CC0 Unsplash (Bagus Ghufron)'],
    ];
    srcTbody.innerHTML = rows.map(([nm, per, note]) => `<tr>
      <td><strong>${nm}</strong><div>${per}</div></td>
      <td>${note}</td>
    </tr>`).join('');
  }

  renderBarListSvg(
    document.getElementById('data-kota18-chart'),
    market.peringkat_18_kota.map((k) => ({
      label: k.kota,
      value: k.yoy_pct,
      highlight: k.kota === 'Jabodebek-Banten',
    }))
  );
}

export function renderSourcesPopover(body, taxCfg, onJumpDataTab) {
  body.innerHTML = `
    <div class="popover-disclaimer">
      Hasil kalkulator adalah estimasi berdasarkan asumsi dan <strong>bukan nasihat keuangan</strong>. Indeks BI SHPR mengukur harga pasar <strong>primer</strong> (agregat Jabodebek-Banten), bukan transaksi sekunder per kelurahan.
    </div>
    <div>
      <div class="popover-sec-title">Pajak &amp; Biaya (tax.json · ${taxCfg.tanggal_pembaruan})</div>
      <p>BPHTB DKI 5% (Perda 1/2024), PBB-P2 0,5% × 40% hunian (Pergub 17/2024), PPh penjual 2,5% (PP 34/2016), PPAT progresif (Permen ATR/BPN 33/2021). Verifikasi dengan aturan terbaru sebelum transaksi.</p>
    </div>
    <div>
      <div class="popover-sec-title">Metodologi</div>
      <p>IRR dihitung dari arus kas diskonto tahunan; ROI riil memakai persamaan Fisher; rentang P10/P50/P90 dari Monte Carlo 2.000 iterasi (seed 2026); autokorelasi spasial memakai Global Moran's I (999 permutasi) dan Local Moran's I / LISA (min. 8 kelurahan).</p>
      <p>Selama sampel harga belum cukup, pola spasial memakai log NJOP 2026 dari 261 kelurahan daratan, tetangga Queen, 1.999 permutasi, dan koreksi FDR 5%. Klaster wilayah memakai K-Means pada lima ukuran terstandar.</p>
    </div>
    <button type="button" class="btn btn-ghost btn-full" id="btn-popover-to-data">Lihat semua sumber di halaman Data</button>`;
  body.querySelector('#btn-popover-to-data')?.addEventListener('click', () => onJumpDataTab?.());
}

export function buildCalcSummaryText(inputs, roiRes, mcRes, assets, kelName) {
  const p = mcRes.roiRiilTahunan;
  const pt = mcRes.roiRiilTotal;
  const dep = assets[0];
  const rentNote = inputs.sewaBulanan > 0
    ? `Sewa ${fmtRpFull(inputs.sewaBulanan)}/bln (vacancy ${fmtPct(inputs.vacancyPct, 0)})`
    : 'Tidak disewakan (hanya kenaikan harga − biaya)';
  return [
    `Jakarta Property ROI Observatory — Ringkasan Estimasi`,
    `Lokasi: ${kelName || inputs.kodeKel}`,
    `Harga beli: ${fmtRpFull(inputs.hargaBeli)} | ${inputs.pakaiKpr ? `KPR DP ${fmtNum(inputs.dpPct, 0)}%, ${fmtNum(inputs.bungaKprPct, 2)}%, ${inputs.tenorKprTahun} thn` : 'Tunai'} | Periode: ${inputs.periodeTahun} thn`,
    `Asumsi: ${rentNote} | Tumbuh harga ${fmtPct(inputs.pertumbuhanHargaPct, 2, true)}/thn | Inflasi ${fmtPct(inputs.inflasiPct, 1)}/thn`,
    `Hasil (tahunan riil): P50 ${fmtPct(p.p50, 1, true)}/thn (P10 ${fmtPct(p.p10, 1, true)} s.d. P90 ${fmtPct(p.p90, 1, true)}/thn) | IRR ${roiRes.irrTahunanPct !== null ? fmtPct(roiRes.irrTahunanPct, 1, true) : '—'}/thn | Yield net ${fmtPct(roiRes.netYieldPct, 1)}/thn`,
    `Perbandingan ${inputs.periodeTahun} thn (riil): Properti P50 ${fmtPct(pt.p50, 1, true)} vs Deposito ${fmtPct(dep.totalRiilPct, 1, true)} (setelah pajak)`,
    `Catatan: Estimasi berbasis asumsi, bukan nasihat keuangan.`,
  ].join('\n');
}

export function exportCalcCsv(inputs, roiRes, mcRes, assets) {
  const lines = [
    'metrik,nilai',
    `kode_kel,${inputs.kodeKel || ''}`,
    `wilayah,${inputs.wilayah}`,
    `harga_beli_idr,${inputs.hargaBeli}`,
    `skema,${inputs.pakaiKpr ? 'KPR' : 'Tunai'}`,
    `roi_riil_p10_pct,${mcRes.roiRiilTahunan.p10.toFixed(2)}`,
    `roi_riil_p50_pct,${mcRes.roiRiilTahunan.p50.toFixed(2)}`,
    `roi_riil_p90_pct,${mcRes.roiRiilTahunan.p90.toFixed(2)}`,
    `irr_tahunan_pct,${roiRes.irrTahunanPct !== null ? roiRes.irrTahunanPct.toFixed(2) : ''}`,
    `gross_yield_pct,${roiRes.grossYieldPct.toFixed(2)}`,
    `net_yield_pct,${roiRes.netYieldPct.toFixed(2)}`,
    ...assets.map((a) => `pembanding_${a.id}_riil_pct,${a.tahunanRiilPct.toFixed(2)}`),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'jakarta-roi-estimasi.csv';
  a.click();
  URL.revokeObjectURL(url);
}
