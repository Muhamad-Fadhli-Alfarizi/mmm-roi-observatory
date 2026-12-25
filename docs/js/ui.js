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
      <div class="kpi-cell${c.accent ? ' kpi-cell--accent' : ''}">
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

export function renderMapHoverCard(el, item, metricLabel, swItem = null, lisaItem = null) {
  if (!el) return;
  if (!item) {
    el.classList.remove('is-visible');
    return;
  }
  const nTotal = item.n_listing + item.n_sewa + item.n_njop;
  const title = item.nama_kel ? `Kel. ${item.nama_kel}` : item.nama;
  const sub = item.nama_kec ? `${item.nama_kec} · ${item.nama_kota}` : item.tipe;
  const spatialRows = swItem
    ? `<div class="hover-card-row"><span>Tetangga (${swItem.tipe_bobot === 'queen' ? 'Queen' : 'k-NN'})</span><strong>${swItem.n_tetangga} kel.</strong></div>
       <div class="hover-card-row"><span>Jarak SCBD</span><strong>${swItem.jarak_scbd_km.toFixed(2).replace('.', ',')} km</strong></div>`
    : '';
  const lisaRow = lisaItem
    ? `<div class="hover-card-row"><span>Klaster LISA</span><strong>${lisaItem.klaster} (p=${lisaItem.pValue.toFixed(3)})</strong></div>`
    : '';
  el.innerHTML = `
    <div class="hover-card-head">
      <div>
        <span class="hover-card-title">${title}</span>
        <div style="font-size:0.68rem;color:var(--text-muted);">${sub}</div>
      </div>
      ${reliabilityPill(item.peringkat_keandalan)}
    </div>
    <div class="hover-card-row"><span>Kode</span><strong>${item.kode_kel || item.kode_kota || '—'}</strong></div>
    <div class="hover-card-row"><span>Metrik</span><strong>${metricLabel}</strong></div>
    ${spatialRows}
    ${lisaRow}
    <div class="hover-card-row"><span>Sampel Sah</span><strong>${nTotal} observasi</strong></div>
  `;
  el.classList.add('is-visible');
}

function lisaPill(klaster) {
  const map = {
    HH: ['pill-lisa-hh', 'HH · Hotspot'],
    LL: ['pill-lisa-ll', 'LL · Coldspot'],
    HL: ['pill-lisa-hl', 'HL · Outlier Tinggi'],
    LH: ['pill-lisa-lh', 'LH · Outlier Rendah'],
    NS: ['pill-lisa-ns', 'Tidak Signifikan'],
  };
  const [cls, lbl] = map[klaster] || ['pill-neutral', 'Belum ada LISA'];
  return `<span class="pill ${cls}">${lbl}</span>`;
}

export function renderKelurahanInspector(
  container,
  item,
  swItem,
  lisaItem,
  allKelMap,
  onSendToCalc,
  onSelectNeighbor,
  onZoomKel
) {
  if (!container || !item) return;
  const hasData = item.status_data !== 'belum_tersedia';
  const nbrs = swItem?.tetangga || [];

  const neighborChipsHtml = nbrs.length
    ? nbrs
        .map(([nbrKode, distKm, tipo]) => {
          const nbr = allKelMap?.get(nbrKode);
          const nm = nbr ? nbr.nama_kel : nbrKode;
          return `<button type="button" class="neighbor-chip" data-jump-kel="${nbrKode}" title="Lompat ke Kel. ${nm} (${tipo === 'q' ? 'Queen' : 'k-NN'})">
            <span>${nm}</span>
            <span class="mono">${distKm.toFixed(1)} km</span>
          </button>`;
        })
        .join('')
    : '<span class="na-text">Tidak ada tetangga tercatat.</span>';

  const spatialBlockHtml = swItem
    ? `<div class="neighbor-block">
        <div class="neighbor-title">
          <span>Profil Spasial (${swItem.tipe_bobot === 'queen' ? 'Queen' : 'k-NN Pulau'})</span>
          ${lisaItem ? lisaPill(lisaItem.klaster) : `<span class="mono">${swItem.luas_km2.toFixed(2)} km²</span>`}
        </div>
        <div class="stat-ledger">
          <div class="stat-cell">
            <div class="stat-label">Jarak ke SCBD</div>
            <div class="stat-val">${swItem.jarak_scbd_km.toFixed(2).replace('.', ',')} km</div>
            <div class="stat-sub">Monas: ${swItem.jarak_monas_km.toFixed(2).replace('.', ',')} km</div>
          </div>
          <div class="stat-cell">
            <div class="stat-label">${lisaItem ? 'Vs Tetangga' : 'Tetangga Langsung'}</div>
            <div class="stat-val">${
              lisaItem && lisaItem.selisihTetanggaPct !== null
                ? fmtPct(lisaItem.selisihTetanggaPct, 1, true)
                : `${swItem.n_tetangga} kel.`
            }</div>
            <div class="stat-sub">${
              lisaItem
                ? `Lag: ${fmtRpCompact(lisaItem.lagHargaM2)}/m²`
                : `Luas ${swItem.luas_km2.toFixed(2)} km²`
            }</div>
          </div>
        </div>
        <div style="font-size:0.7rem;color:var(--text-muted);margin-top:2px;">Klik tetangga untuk zoom langsung:</div>
        <div class="neighbor-chips">${neighborChipsHtml}</div>
      </div>`
    : '';

  container.innerHTML = `
    <div class="card-header" style="margin-bottom:0;">
      <div class="card-title-group">
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
          <span class="pill pill-neutral mono">${item.kode_kel}</span>
          <span style="font-size:0.72rem;color:var(--text-muted);">${item.nama_kota}</span>
        </div>
        <h2 class="card-title" style="font-size:1.35rem;margin-top:4px;">Kel. ${item.nama_kel}</h2>
        <p class="card-subtitle">Kecamatan ${item.nama_kec}</p>
      </div>
      ${reliabilityPill(item.peringkat_keandalan)}
    </div>

    <div class="stat-ledger">
      <div class="stat-cell">
        <div class="stat-label">Median Harga / m²</div>
        <div class="stat-val">${item.median_harga_m2_idr ? fmtRpCompact(item.median_harga_m2_idr) : 'Belum ada'}</div>
        <div class="stat-sub">n listing = ${item.n_listing}</div>
      </div>
      <div class="stat-cell">
        <div class="stat-label">Median Sewa / thn</div>
        <div class="stat-val">${item.median_sewa_tahunan_idr ? fmtRpCompact(item.median_sewa_tahunan_idr) : 'Belum ada'}</div>
        <div class="stat-sub">n sewa = ${item.n_sewa}</div>
      </div>
      <div class="stat-cell">
        <div class="stat-label">Gross Rental Yield</div>
        <div class="stat-val">${item.gross_yield_pct !== null ? fmtPct(item.gross_yield_pct, 2) : 'Belum ada'}</div>
        <div class="stat-sub">Estimasi sewa/harga</div>
      </div>
      <div class="stat-cell">
        <div class="stat-label">NJOP Bumi (Resmi)</div>
        <div class="stat-val">${item.njop_bumi_max_m2_idr ? fmtRpCompact(item.njop_bumi_max_m2_idr) : 'Belum ada'}</div>
        <div class="stat-sub">${item.tahun_njop ? `Tahun ${item.tahun_njop}` : 'Data terbuka kosong'}</div>
      </div>
    </div>

    ${spatialBlockHtml}

    <p class="card-subtitle" style="font-size:0.8rem;line-height:1.45;">
      ${hasData
        ? `Dihitung dari sampel sah (${item.status_data === 'tersedia_csv_lokal_browser' ? 'CSV lokal di browser' : 'data/user/'}, pembaruan: ${item.tanggal_update_terbaru}).`
        : `Data harga transaksi, sewa, dan NJOP untuk <strong>Kel. ${item.nama_kel}</strong> belum tersedia secara terbuka. Anda tetap dapat mensimulasikan properti di kelurahan ini pada Kalkulator ROI.`}
    </p>

    <div style="margin-top:auto;display:flex;flex-wrap:wrap;gap:8px;">
      <button type="button" class="btn btn-sm" id="btn-zoom-kel">
        ${iconSvg('crosshair', 13)}
        <span>Zoom Detail</span>
      </button>
      <button type="button" class="btn btn-primary btn-sm" id="btn-send-kel-calc">
        ${iconSvg('calculator', 13)}
        <span>Hitung ROI</span>
      </button>
    </div>`;

  container.querySelector('#btn-zoom-kel')?.addEventListener('click', () => onZoomKel?.(item));
  container.querySelector('#btn-send-kel-calc')?.addEventListener('click', () => onSendToCalc?.(item));
  container.querySelectorAll('[data-jump-kel]').forEach((btn) => {
    btn.addEventListener('click', () => onSelectNeighbor?.(btn.dataset.jumpKel));
  });
}

export function renderSpatialKpis(container, spatialAnalysis, spatialWeights) {
  if (!container) return;
  const topo = spatialWeights?.ringkasan_topologi;
  const isActive = spatialAnalysis?.status === 'aktif';
  const gm = spatialAnalysis?.globalMoran;
  const rel = spatialAnalysis?.relationships;
  const lc = spatialAnalysis?.lisaCounts || { HH: 0, LL: 0, HL: 0, LH: 0, NS: 0 };

  const cards = isActive
    ? [
        {
          label: "Global Moran's I",
          value: gm.I.toFixed(3).replace('.', ','),
          context: `p = ${gm.pValue.toFixed(4)} · z = ${gm.zScore.toFixed(2)}`,
          sub: gm.kategori,
          accent: true,
        },
        {
          label: 'Klaster LISA Signifikan (α=5%)',
          value: `${lc.HH + lc.LL + lc.HL + lc.LH}`,
          context: `HH ${lc.HH} · LL ${lc.LL} · HL ${lc.HL} · LH ${lc.LH}`,
          sub: `${spatialAnalysis.nKelurahanTeramati} kelurahan teramati`,
        },
        {
          label: 'Korelasi Jarak SCBD–Harga',
          value: rel?.olsDistance ? rel.olsDistance.r.toFixed(3).replace('.', ',') : '—',
          context: rel?.olsDistance ? `Slope: ${rel.olsDistance.slope.toFixed(2)} Rp jt/km · R² ${(rel.olsDistance.r2 * 100).toFixed(1)}%` : '—',
          sub: 'Regresi OLS sederhana',
        },
        {
          label: 'Efek Tetangga (ΔR²) & Kota',
          value: rel?.deltaR2Spasial !== null ? `+${(rel.deltaR2Spasial * 100).toFixed(1)} pp` : '—',
          context: rel?.eta2Kota !== null ? `Eta² 6 Kota: ${(rel.eta2Kota * 100).toFixed(1)}%` : '—',
          sub: spatialAnalysis.usedSparseFallbackCount > 0
            ? `${spatialAnalysis.usedSparseFallbackCount} kel. pakai k-NN fallback`
            : 'Murni bobot Queen/k-NN',
        },
      ]
    : [
        {
          label: "Global Moran's I",
          value: 'Menunggu CSV',
          context: `Terisi ${spatialAnalysis?.nKelurahanTeramati ?? 0} / min. 8 kelurahan`,
          sub: 'Unggah CSV harga lokal untuk uji 999 permutasi',
          accent: false,
        },
        {
          label: 'Topologi Bobot Queen',
          value: `${topo?.kelurahan_queen ?? 261} / 267`,
          context: `Fallback k-NN: ${topo?.kelurahan_knn_fallback ?? 6} kel. (Kep. Seribu)`,
          sub: `Rata-rata ${String(topo?.rata_rata_tetangga ?? 5.82).replace('.', ',')} tetangga/kel.`,
          accent: true,
        },
        {
          label: 'Median Jarak ke SCBD',
          value: `${String(topo?.median_jarak_scbd_km ?? 0).replace('.', ',')} km`,
          context: 'Titik acuan: Sudirman–SCBD & Monas',
          sub: 'Dihitung dengan jarak Haversine nyata',
        },
        {
          label: 'Rentang Derajat Tetangga',
          value: `${topo?.min_tetangga ?? 2} – ${topo?.maks_tetangga ?? 11}`,
          context: 'Min–maks kelurahan bersebelahan',
          sub: '100% dari batas MIT cahyadsn',
        },
      ];

  container.innerHTML = cards
    .map(
      (c) => `
      <div class="kpi-cell${c.accent ? ' kpi-cell--accent' : ''}">
        <div class="kpi-label">${c.label}</div>
        <div class="kpi-value" style="font-size:1.3rem;">${c.value}</div>
        <div class="kpi-context">${c.context}</div>
        <div class="kpi-source">${c.sub}</div>
      </div>`
    )
    .join('');
}

export function updateMapLegend(container, metricKey, hasLisaData = false) {
  if (!container) return;
  if (metricKey === 'lisa') {
    container.innerHTML = [
      ['--lisa-hh', 'HH Hotspot'],
      ['--lisa-ll', 'LL Coldspot'],
      ['--lisa-hl', 'HL Outlier'],
      ['--lisa-lh', 'LH Outlier'],
      ['--lisa-ns', hasLisaData ? 'Tidak Signifikan' : 'Belum ada CSV (min 8)'],
    ]
      .map(([v, l]) => `<span class="legend-swatch"><i style="background: var(${v})"></i>${l}</span>`)
      .join('');
    return;
  }
  if (metricKey === 'jarak_cbd') {
    container.innerHTML = `
      <span class="legend-swatch"><i style="background: #F88A01"></i>Dekat SCBD</span>
      <span class="legend-swatch"><i style="background: #7D77DE"></i>Sedang</span>
      <span class="legend-swatch"><i style="background: #013375"></i>Jauh</span>`;
    return;
  }
  if (metricKey === 'tetangga') {
    container.innerHTML = `
      <span class="legend-swatch"><i style="background: #013375"></i>2–4</span>
      <span class="legend-swatch"><i style="background: #7D77DE"></i>5–7</span>
      <span class="legend-swatch"><i style="background: #D3F4FF"></i>8–11 tetangga</span>`;
    return;
  }
  container.innerHTML = `
    <span class="legend-swatch"><i style="background: #D3F4FF"></i>Batas DKI</span>
    <span class="legend-swatch"><i style="background: #F88A01"></i>Fokus &amp; Busur W</span>
    <span class="legend-swatch"><i style="background: #020D1D"></i>Luar DKI diredupkan</span>`;
}

export function renderKelurahanTable({
  thead,
  tbody,
  paginationEl,
  mode,
  regionMetrics,
  selectedKodeKel,
  kotaFilter,
  kecFilter,
  searchQuery,
  page,
  pageSize = 15,
  onSelectKel,
  onSelectKota,
  onPageChange,
}) {
  if (mode === 'kota') {
    thead.innerHTML = `
      <tr>
        <th>Kota / Kabupaten</th>
        <th>Kelurahan Terisi</th>
        <th class="is-num">Median Harga / m²</th>
        <th class="is-num">Median Sewa / thn</th>
        <th class="is-num">Gross Yield</th>
        <th class="is-num">Sampel (n)</th>
        <th>Keandalan</th>
      </tr>`;
    tbody.innerHTML = regionMetrics.kota
      .map((w) => {
        const nTot = w.n_listing + w.n_sewa + w.n_njop;
        return `
          <tr data-row-kota="${w.id}" style="cursor:pointer;">
            <td><strong>${w.nama}</strong><div style="font-size:0.72rem;color:var(--text-muted);">${w.tipe}</div></td>
            <td class="mono" style="font-size:0.78rem;">${w.kelurahan_terisi} / ${w.jumlah_kelurahan} kel.</td>
            <td class="is-num">${w.median_harga_m2_idr ? fmtRpCompact(w.median_harga_m2_idr) : '<span class="na-text">Belum tersedia</span>'}</td>
            <td class="is-num">${w.median_sewa_tahunan_idr ? fmtRpCompact(w.median_sewa_tahunan_idr) : '<span class="na-text">Belum tersedia</span>'}</td>
            <td class="is-num">${w.gross_yield_pct !== null ? fmtPct(w.gross_yield_pct, 2) : '<span class="na-text">—</span>'}</td>
            <td class="is-num">${nTot}</td>
            <td>${reliabilityPill(w.peringkat_keandalan)}</td>
          </tr>`;
      })
      .join('');
    tbody.querySelectorAll('[data-row-kota]').forEach((tr) => {
      tr.addEventListener('click', () => onSelectKota?.(tr.dataset.rowKota));
    });
    paginationEl.innerHTML = `<span>Menampilkan 6 kota/kabupaten administrasi (total 267 kelurahan).</span>`;
    return;
  }

  // Mode Per Kelurahan (267, filter + paginasi)
  const q = (searchQuery || '').trim().toLowerCase();
  const filtered = regionMetrics.kelurahan.filter((k) => {
    if (kotaFilter !== 'all' && k.wilayah_id !== kotaFilter) return false;
    if (kecFilter !== 'all' && k.kode_kec !== kecFilter) return false;
    if (q) {
      return (
        k.nama_kel.toLowerCase().includes(q) ||
        k.nama_kec.toLowerCase().includes(q) ||
        k.kode_kel.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const curPage = Math.min(Math.max(1, page), totalPages);
  const start = (curPage - 1) * pageSize;
  const slice = filtered.slice(start, start + pageSize);

  thead.innerHTML = `
    <tr>
      <th>Kode</th>
      <th>Kelurahan</th>
      <th>Kecamatan</th>
      <th>Kota</th>
      <th class="is-num">Harga / m²</th>
      <th class="is-num">Gross Yield</th>
      <th class="is-num">n</th>
      <th>Keandalan</th>
    </tr>`;

  if (!slice.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:24px;">Tidak ada kelurahan yang cocok dengan filter pencarian.</td></tr>`;
    paginationEl.innerHTML = `<span>0 hasil</span>`;
    return;
  }

  tbody.innerHTML = slice
    .map((k) => {
      const nTot = k.n_listing + k.n_sewa + k.n_njop;
      return `
        <tr data-row-kel="${k.kode_kel}" class="${k.kode_kel === selectedKodeKel ? 'is-selected' : ''}" style="cursor:pointer;">
          <td class="mono" style="font-size:0.74rem;color:var(--text-muted);">${k.kode_kel}</td>
          <td><strong>${k.nama_kel}</strong></td>
          <td style="font-size:0.82rem;color:var(--text-secondary);">${k.nama_kec}</td>
          <td style="font-size:0.8rem;color:var(--text-muted);">${k.nama_kota}</td>
          <td class="is-num">${k.median_harga_m2_idr ? fmtRpCompact(k.median_harga_m2_idr) : '<span class="na-text">Belum tersedia</span>'}</td>
          <td class="is-num">${k.gross_yield_pct !== null ? fmtPct(k.gross_yield_pct, 2) : '<span class="na-text">—</span>'}</td>
          <td class="is-num">${nTot}</td>
          <td>${reliabilityPill(k.peringkat_keandalan)}</td>
        </tr>`;
    })
    .join('');

  tbody.querySelectorAll('[data-row-kel]').forEach((tr) => {
    tr.addEventListener('click', () => onSelectKel?.(tr.dataset.rowKel));
  });

  paginationEl.innerHTML = `
    <span>Menampilkan <strong>${start + 1}–${Math.min(start + pageSize, filtered.length)}</strong> dari <strong>${filtered.length}</strong> kelurahan</span>
    <div style="display:flex;gap:6px;align-items:center;">
      <button type="button" class="btn btn-sm" data-pg="prev" ${curPage <= 1 ? 'disabled' : ''}>Sebelumnya</button>
      <span class="mono" style="font-size:0.76rem;padding:0 4px;">${curPage} / ${totalPages}</span>
      <button type="button" class="btn btn-sm" data-pg="next" ${curPage >= totalPages ? 'disabled' : ''}>Berikutnya</button>
    </div>`;

  paginationEl.querySelector('[data-pg="prev"]')?.addEventListener('click', () => onPageChange?.(curPage - 1));
  paginationEl.querySelector('[data-pg="next"]')?.addEventListener('click', () => onPageChange?.(curPage + 1));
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
      <div class="kpi-cell${c.accent ? ' kpi-cell--accent' : ''}">
        <div class="kpi-top">
          <span class="kpi-label">${c.label}</span>
          <button type="button" class="info-tip" aria-label="Jelaskan ${c.label}">
            ${iconSvg('info', 13)}
            <span class="info-tip-popover" role="tooltip">${c.tip}</span>
          </button>
        </div>
        <div class="kpi-value" style="font-size:1.38rem;">${c.value}</div>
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

export function renderTrustTables(market, benchmarks, regionMetrics, kelGeojson, kotaGeojson, taxCfg, spatialWeights = null) {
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
      nama: 'cahyadsn/wilayah_boundaries (MIT License)',
      periode: kelGeojson.metadata.periode,
      cakupan: '267 kelurahan, 44 kecamatan, 6 kota DKI',
      akses: kelGeojson.metadata.tanggal_pengambilan,
      status: '<span class="pill pill-high">MIT Terbuka</span>',
      limit: kelGeojson.metadata.keterbatasan,
    },
    ...(spatialWeights
      ? [{
          nama: 'Matriks Bobot Spasial DKI (Queen + k-NN)',
          periode: spatialWeights.metadata.periode,
          cakupan: `${spatialWeights.ringkasan_topologi.kelurahan_queen} Queen + ${spatialWeights.ringkasan_topologi.kelurahan_knn_fallback} k-NN`,
          akses: spatialWeights.metadata.tanggal_pengambilan,
          status: '<span class="pill pill-high">Turunan MIT</span>',
          limit: spatialWeights.metadata.keterbatasan,
        }]
      : []),
    {
      nama: 'geoBoundaries IDN ADM2 (CC BY 3.0 IGO)',
      periode: kotaGeojson.metadata.periode,
      cakupan: 'Overlay batas 6 kota/kabupaten DKI',
      akses: kotaGeojson.metadata.tanggal_pengambilan,
      status: '<span class="pill pill-high">CC BY 3.0</span>',
      limit: kotaGeojson.metadata.keterbatasan,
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
      nama: 'Harga Transaksi, Sewa & NJOP per Kelurahan',
      periode: regionMetrics.metadata.periode,
      cakupan: '267 kelurahan DKI Jakarta',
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
      note: 'Resmi & terverifikasi, namun mencakup Jabodebek-Banten (bukan per kelurahan / sekunder).',
    },
    ...regionMetrics.kota.map((w) => ({
      label: w.nama,
      jenis: `Rollup ${w.kelurahan_terisi}/${w.jumlah_kelurahan} kelurahan terisi`,
      n: `${w.n_listing + w.n_sewa + w.n_njop} baris`,
      tgl: w.tanggal_update_terbaru || '—',
      tier: w.peringkat_keandalan,
      note: w.status_data === 'belum_tersedia'
        ? 'Belum ada sampel CSV pengguna; isi kode_kel di data/templates/.'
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
    `kode_kel,${inputs.kodeKel || ''}`,
    `kelurahan,"${inputs.namaKel || ''}"`,
    `kecamatan,"${inputs.namaKec || ''}"`,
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
