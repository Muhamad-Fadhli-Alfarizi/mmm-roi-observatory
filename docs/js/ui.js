/**
 * Formatter angka id-ID & renderer DOM untuk UI "CITY LIGHT".
 * Format wajib: "Rp 12,4 jt/m²", "7,8%", pemisah ribuan titik, desimal koma.
 */

import { iconSvg } from './icons.js';
import { LAMP_RAMP, NEG_RAMP, KLASTER_COLORS, getMetricValue, totalBanjir } from './jakarta-map.js';
import { renderSparklineSvg, renderIhprChartSvg, renderMoranScatterSvg, renderBarListSvg } from './charts.js';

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
  if (metricKey === 'klaster') return `Klaster ${Number(val) + 1}`;
  if (metricKey === 'yield') return fmtPct(val, 2);
  if (metricKey === 'growth' || metricKey === 'roi') return fmtPct(val, 2, true);
  if (metricKey === 'lisa') {
    const names = { HH: 'HH Hotspot', HL: 'HL Outlier', LL: 'LL Coldspot', LH: 'LH Outlier', NS: 'Tidak signifikan' };
    return names[val] || '—';
  }
  return String(val);
}

function formatScaleBound(val, metricKey) {
  if (['transit', 'amenities', 'banjir', 'padat'].includes(metricKey)) return `${fmtInt(val)}`;
  if (metricKey === 'harga' || metricKey === 'njop') {
    const n = Number(val);
    return n >= 1e6 ? `Rp ${fmtNum(n / 1e6, 1)} jt` : `Rp ${fmtInt(n)}`;
  }
  if (metricKey === 'yield') return fmtPct(val, 1);
  return fmtPct(val, 1, true);
}

const KLASTER_SINGKAT = ['Nilai tinggi', 'Padat', 'Banjir', 'Jauh stasiun'];

export function renderMapLegend(container, metricKey, scale, contextMode = 'off') {
  if (!container) return;
  const mode = contextMode === true ? 'full' : contextMode === false ? 'off' : (contextMode || 'off');
  const transitHtml = mode === 'full'
    ? `<span class="legend-sep" aria-hidden="true"></span><span class="legend-dot" title="Jalur &amp; stasiun MRT/LRT/KRL + tol (OpenStreetMap ODbL)"><i class="legend-transit-line"></i><span>MRT/LRT/KRL</span></span>`
    : mode === 'artery'
      ? `<span class="legend-sep" aria-hidden="true"></span><span class="legend-dot" title="Jaringan jalan arteri/tol utama (OpenStreetMap ODbL)"><i class="legend-artery-line"></i><span>Arteri</span></span>`
      : '';

  if (metricKey === 'lisa') {
    container.innerHTML = `<div class="legend-lisa-list">
      <span class="legend-dot"><i style="background:#FFB547"></i>HH</span>
      <span class="legend-dot"><i style="background:#D98A33"></i>HL</span>
      <span class="legend-dot"><i style="background:#5CC8D7"></i>LL</span>
      <span class="legend-dot"><i style="background:#A3AEC6"></i>LH</span>
      <span class="legend-dot"><i style="background:#1A2238"></i>NS</span>
      ${transitHtml}
    </div>`;
    return;
  }

  if (metricKey === 'klaster') {
    container.innerHTML = `<div class="legend-lisa-list">
      ${KLASTER_COLORS.map((c, i) => `<span class="legend-dot"><i style="background:${c}"></i>${KLASTER_SINGKAT[i]}</span>`).join('')}
      ${transitHtml}
    </div>`;
    return;
  }

  const rampHtml = LAMP_RAMP.map((c) => `<i style="background:${c}"></i>`).join('');
  if (metricKey === 'transit' || metricKey === 'amenities') {
    const lblLeft = metricKey === 'amenities' ? 'Kurang' : 'Jauh';
    const lblRight = metricKey === 'amenities' ? 'Lengkap' : 'Dekat';
    container.innerHTML = `<span>${lblLeft}</span>
      <span class="legend-ramp">${rampHtml}</span>
      <span>${lblRight}</span>
      <span class="legend-range">${formatScaleBound(scale?.minPos ?? 0, metricKey)} – ${formatScaleBound(scale?.maxPos ?? 100, metricKey)}/100</span>
      ${transitHtml}`;
    return;
  }
  if (!scale?.hasData) {
    container.innerHTML = `<span class="legend-muted-wrap">
        <span>Padam</span>
        <span class="legend-ramp is-muted">${rampHtml}</span>
        <span>Menyala</span>
      </span>
      <span class="legend-empty-tag">Belum ada data</span>
      ${transitHtml}`;
    return;
  }

  const unitSuffix = { harga: '/m²', njop: '/m²', banjir: ' kejadian', padat: ' jiwa/km²' }[metricKey] || '';
  const rangeText = `${formatScaleBound(scale.minPos, metricKey)} – ${formatScaleBound(scale.maxPos, metricKey)}${unitSuffix}`;
  const negHtml = scale.hasNeg
    ? `<span class="legend-neg-wrap" title="Rentang nilai negatif">
        <span class="legend-neg-lbl">${fmtPct(scale.minNeg, 1, true)}</span>
        <span class="legend-ramp">${NEG_RAMP.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
      </span>`
    : '';
  container.innerHTML = `${negHtml}
    <span>Padam</span>
    <span class="legend-ramp">${rampHtml}</span>
    <span>Menyala</span>
    <span class="legend-range">${rangeText}</span>
    ${transitHtml}`;
}

function skylineFallbackHtml(namaKec) {
  return `<div class="photo-fallback" aria-label="Belum ada foto terverifikasi untuk ${namaKec}">
    <svg width="160" height="44" viewBox="0 0 160 44" fill="none" stroke="#24304D" stroke-width="1.2" aria-hidden="true">
      <path d="M4 42H156M16 42V28h12v14M34 42V20h10v22M50 42V14h14v28M70 42V6l4-3 4 3v36M84 42V18h12v24M102 42V24h16v18M124 42V16h10v26M138 42V30h12v12"/>
    </svg>
    <span class="photo-fallback-label">${namaKec}</span>
  </div>`;
}

const PERINGKAT = {
  njop: { judul: 'NJOP tanah 2026', ket: 'Median nilai pajak tanah per m². Bukan harga pasar.' },
  banjir: { judul: 'Banjir tercatat', ket: 'Jumlah kejadian Jan–Sep 2025 dan Jan–Mar 2026. Tanpa catatan bukan berarti bebas banjir.' },
  padat: { judul: 'Kepadatan penduduk', ket: 'Jiwa per km² tahun 2019, data terbaru yang tersedia per kelurahan.' },
  transit: { judul: 'Skor transit', ket: '70% akses rel dan 30% TransJakarta.' },
  amenities: { judul: 'Skor fasilitas', ket: 'Jarak ke rumah sakit, mal, dan pendidikan.' },
};
const LISA_WARNA = { HH: '#FFB547', HL: '#D98A33', LL: '#5CC8D7', LH: '#A3AEC6', NS: '#1A2238' };
const LISA_NAMA = { HH: 'Tinggi, sekitarnya tinggi', LL: 'Rendah, sekitarnya rendah', HL: 'Tinggi, sekitarnya rendah', LH: 'Rendah, sekitarnya tinggi', NS: 'Tidak signifikan' };

/** Isi panel mengikuti lapisan peta yang aktif: peringkat, daftar klaster, atau kategori LISA. */
function lapisanAktifHtml({ metric, regionMetrics, official, spatialAnalysis, trMap, amMap, sorotan }) {
  if (metric === 'klaster' || metric === 'lisa') {
    const isKl = metric === 'klaster';
    const baris = isKl
      ? official.klaster.label.map((nm, i) => [String(i), nm, official.klaster.jumlah[i], KLASTER_COLORS[i]])
      : Object.entries(LISA_NAMA).map(([k, nm]) => [k, nm, spatialAnalysis?.lisaCounts?.[k] || 0, LISA_WARNA[k]]);
    const ket = isKl
      ? 'K-Means dari nilai tanah, keragamannya, kepadatan, banjir, dan jarak stasiun. Batas antarklaster tidak tegas.'
      : `Pola ${spatialAnalysis?.basis === 'njop' ? 'NJOP' : 'harga'} terhadap kelurahan yang berbatasan.`;
    return `<div class="panel-sec">
      <div class="sec-head"><span class="sec-label">${isKl ? 'Klaster wilayah' : 'Pola spasial (LISA)'}</span></div>
      <p class="empty-hint">${ket} Klik satu baris untuk menyorotnya di peta.</p>
      <div class="rank-list">${baris.map(([key, nm, n, warna]) => `<button type="button" class="rank-row" data-sorot="${key}" aria-pressed="${sorotan === key}"${n ? '' : ' disabled'}>
        <span class="legend-dot"><i style="background:${warna}"></i></span>
        <span class="rank-name">${nm}</span>
        <span class="rank-val">${fmtInt(n)}</span>
      </button>`).join('')}</div>
    </div>`;
  }
  const def = PERINGKAT[metric];
  if (!def) return '';
  const nilai = (k) => getMetricValue(k, null, metric, trMap[k.kode_kel], amMap[k.kode_kel]);
  const urut = regionMetrics.kelurahan.filter((k) => nilai(k) !== null).sort((a, b) => nilai(b) - nilai(a));
  const row = (k, i, cls = '') => `<button type="button" class="rank-row" data-pick-kel="${k.kode_kel}">
      <span class="rank-idx">${i}</span>
      <span class="rank-name">${k.nama_kel}<span class="rank-sub">${k.nama_kota.replace('Jakarta ', 'Jak')}</span></span>
      <span class="rank-val ${cls}">${formatMetricValue(nilai(k), metric).replace('/m²', '').replace(' jiwa/km²', '').replace('Skor ', '')}</span>
    </button>`;
  const nol = metric === 'banjir' ? urut.filter((k) => nilai(k) === 0).length : 0;
  const bawah = nol ? '' : `<div class="sec-head" style="margin-top:14px;"><span class="sec-label">Terendah</span></div>
      <div class="rank-list">${urut.slice(-5).map((k, i) => row(k, urut.length - 4 + i, 'is-neg')).reverse().join('')}</div>`;
  return `<div class="panel-sec">
      <div class="sec-head"><span class="sec-label">${def.judul} · tertinggi</span></div>
      <p class="empty-hint">${def.ket}</p>
      <div class="rank-list">${urut.slice(0, 5).map((k, i) => row(k, i + 1)).join('')}</div>
      ${bawah}
      ${nol ? `<p class="empty-hint" style="margin-top:10px;">${fmtInt(nol)} kelurahan tidak punya catatan kejadian.</p>` : ''}
    </div>`;
}

/** Posisi pada skala log Rp 0,5 jt sampai Rp 220 jt per m². */
const posNjop = (v) => Math.min(100, Math.max(0, (Math.log(v / 5e5) / Math.log(440)) * 100));

/** NJOP, banjir bulanan, dan kepadatan satu kelurahan. */
function dataResmiHtml(item, jktAvg, bulan) {
  const r = item.resmi;
  if (!r) return '';
  const [min, q1, med, q3, maks] = r.nj;
  const jt = (v) => fmtNum(v / 1e6, 1);
  const nBanjir = totalBanjir(r);
  const d = med - jktAvg.njop;
  const top = Math.max(4, ...r.bj);
  const NAMA_BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const kolom = bulan.map((b, i) => {
    const nm = NAMA_BLN[Number(b.slice(5)) - 1];
    return `<div class="fl-col${b === '2026-01' ? ' is-gap' : ''}" title="${nm} ${b.slice(0, 4)}: ${r.bj[i]} kejadian"><span class="fl-n">${r.bj[i] || ''}</span><i style="height:${r.bj[i] ? Math.max(4, (r.bj[i] / top) * 44) : 2}px"${r.bj[i] ? '' : ' class="is-nol"'}></i><span class="fl-m">${nm}</span></div>`;
  }).join('');
  return `
    <div class="metric-grid-2">
      <div class="metric-cell" title="Nilai Jual Objek Pajak bumi 2026, median seluruh jalan dan blok. Nilai untuk pajak, bukan harga pasar.">
        <span class="metric-label">NJOP tanah/m²</span>
        <span class="metric-val is-lamp">${fmtRpM2(med).replace('/m²', '')}</span>
        <span class="metric-delta ${d > 0 ? 'is-pos' : d < 0 ? 'is-neg' : ''}">${d >= 0 ? '+' : '−'}Rp ${jt(Math.abs(d))} jt vs median Jkt</span>
      </div>
      <div class="metric-cell" title="Separuh jalan dan blok di kelurahan ini punya NJOP di antara dua angka ini.">
        <span class="metric-label">Rentang tengah</span>
        <span class="metric-val">${q1 === q3 ? jt(q1) : `${jt(q1)}–${jt(q3)}`} jt</span>
        <span class="metric-delta">${fmtInt(r.nz)} zona nilai tanah</span>
      </div>
      <div class="metric-cell" title="Kejadian banjir tercatat Jan–Sep 2025 dan Jan–Mar 2026 (Satu Data Jakarta).">
        <span class="metric-label">Banjir tercatat</span>
        <span class="metric-val ${nBanjir ? 'is-cyan' : ''}">${nBanjir ? fmtInt(nBanjir) : 'Nihil'}</span>
        <span class="metric-delta">${nBanjir ? `maks. ${r.rw} RW dalam sebulan` : 'dalam 12 bulan data'}</span>
      </div>
      <div class="metric-cell" title="Satu Data Jakarta, 2019.${r.pk ? ' Luas di sumber salah skala, jadi dihitung ulang dengan luas peta.' : ''}">
        <span class="metric-label">Jiwa/km² (2019)</span>
        <span class="metric-val">${fmtInt(r.pd)}</span>
        <span class="metric-delta">${r.pk ? 'dihitung ulang dari luas peta' : 'tingkat kelurahan'}</span>
      </div>
    </div>
    <div class="panel-sec">
      <div class="sec-head"><span class="sec-label">Sebaran NJOP/m²</span><span class="sec-note">skala log</span></div>
      <div class="njop-strip" role="img" aria-label="NJOP per m² di ${item.nama_kel}: terendah ${fmtRpM2(min)}, median ${fmtRpM2(med)}, tertinggi ${fmtRpM2(maks)}">
        <i class="ns-line" style="left:${posNjop(min)}%;width:${posNjop(maks) - posNjop(min)}%"></i>
        <i class="ns-box" style="left:${posNjop(q1)}%;width:${Math.max(1, posNjop(q3) - posNjop(q1))}%"></i>
        <i class="ns-med" style="left:${posNjop(med)}%"></i>
        ${[1, 5, 20, 100].map((v) => `<span style="left:${posNjop(v * 1e6)}%">${v} jt</span>`).join('')}
      </div>
    </div>
    ${nBanjir ? `<div class="panel-sec">
      <div class="sec-head"><span class="sec-label">Banjir per bulan</span><span class="sec-note">Okt–Des 2025 tidak ada data</span></div>
      <div class="fl-chart" role="img" aria-label="Kejadian banjir per bulan: ${bulan.map((b, i) => `${b} ${r.bj[i]}`).join(', ')}">${kolom}</div>
    </div>` : ''}`;
}

/** Ringkasan pasar makro saat belum ada kelurahan yang dipilih (termasuk mode Stasiun Radius & Screener). */
export function renderJakartaSummaryView(container, market, benchmarks, regionMetrics, onSelectKel, onOpenSources, onToggleDemo, extra = {}) {
  const {
    amenities = null,
    transitAccess = null,
    screenerState = null,
    screenerMatches = null,
    isScreenerActive = false,
    stationState = null,
    onScreenerChange = null,
    onScreenerReset = null,
    onStationRadiusChange = null,
    onStationClear = null,
    activeMetric = 'njop',
    official = null,
    spatialAnalysis = null,
    sorotan = null,
    onSorot = null,
    onOpenData = null,
  } = extra;

  const ex = market.ringkasan_eksekutif;
  const hist = market.statistik_historis.jabodebek_banten_2022_2026;
  const dep = benchmarks.acuan_suku_bunga.deposito_lps;
  const skema = market.skema_pembelian_konsumen_pct || { kpr: 70.05, tunai_bertahap: 20.6, tunai: 9.35 };

  const filled = regionMetrics.kelurahan.filter((k) => k.median_harga_m2_idr !== null && Number(k.median_harga_m2_idr) > 0);
  const top5 = filled.slice().sort((a, b) => b.median_harga_m2_idr - a.median_harga_m2_idr).slice(0, 5);
  const bot5 = filled.slice().sort((a, b) => a.median_harga_m2_idr - b.median_harga_m2_idr).slice(0, 5);
  const trMap = transitAccess?.kelurahan || {};
  const amMap = amenities?.kelurahan || {};

  // Mode Stasiun + Ring Radius (gaya HDB / 99.co Singapore)
  if (stationState?.station) {
    const st = stationState.station;
    const rad = stationState.radiusKm;
    const list = stationState.matches || [];
    const radBtns = [1, 1.5, 2].map((r) =>
      `<button type="button" class="seg-btn ${Number(rad) === r ? 'is-active' : ''}" data-st-rad="${r}">${String(r).replace('.', ',')} km</button>`
    ).join('');
    const rowsHtml = list.length
      ? list.map((m, i) => `<button type="button" class="rank-row" data-pick-kel="${m.item.kode_kel}">
          <span class="rank-idx">${i + 1}</span>
          <span class="rank-name">${m.item.nama_kel}<span class="rank-sub">${m.item.nama_kec} · ${fmtNum(m.distKm, 2)} km</span></span>
          <span class="rank-val">${m.item.median_harga_m2_idr ? fmtRpM2(m.item.median_harga_m2_idr).replace('/m²', '') : `Tr ${trMap[m.item.kode_kel]?.s ?? '—'}`}</span>
        </button>`).join('')
      : `<p class="empty-hint">Tidak ada sentroid kelurahan dalam radius ${String(rad).replace('.', ',')} km. Coba perbesar radius.</p>`;

    container.innerHTML = `
      <div class="station-banner">
        <div class="station-banner-head">
          <div>
            <div class="sec-label" style="color:var(--lamp);margin-bottom:2px;">Radius Stasiun · ${st.m}</div>
            <div class="station-title">${st.n}</div>
            <div class="station-sub">${list.length} kelurahan dalam radius ${String(rad).replace('.', ',')} km</div>
          </div>
          <button type="button" class="icon-btn" id="btn-clear-station" aria-label="Tutup radius stasiun">${iconSvg('x', 15)}</button>
        </div>
        <div class="seg" role="group" aria-label="Radius stasiun">${radBtns}</div>
      </div>
      <div class="panel-sec">
        <div class="sec-head"><span class="sec-label">Kelurahan Terdekat</span><span class="mono" style="font-size:10.5px;color:var(--text-3);">Haversine</span></div>
        <div class="rank-list">${rowsHtml}</div>
      </div>`;

    container.querySelector('#btn-clear-station')?.addEventListener('click', () => onStationClear?.());
    container.querySelectorAll('[data-st-rad]').forEach((b) => {
      b.addEventListener('click', () => onStationRadiusChange?.(Number(b.dataset.stRad)));
    });
    container.querySelectorAll('[data-pick-kel]').forEach((btn) => {
      btn.addEventListener('click', () => onSelectKel?.(btn.dataset.pickKel));
    });
    return;
  }

  const sc = screenerState;
  const opt = (val, label, cur) => `<option value="${val}"${cur === val ? ' selected' : ''}>${label}</option>`;
  const screenerHtml = `
    <details class="cost-details" id="screener-details"${isScreenerActive ? ' open' : ''}>
      <summary>Screener lokasi${isScreenerActive && screenerMatches ? ` (${screenerMatches.length} kel.)` : ''}</summary>
      <div class="panel-sec" style="padding:10px 16px;border-bottom:0;">
        <div class="screener-grid">
          <div class="field">
            <label for="scr-rail">Akses rel</label>
            <select id="scr-rail" class="clean-select" data-scr="rail">
              ${opt('', 'Semua', sc.rail)}
              ${opt('mrt_1', '≤ 1 km MRT', sc.rail)}
              ${opt('krl_1', '≤ 1 km KRL', sc.rail)}
              ${opt('lrt_1', '≤ 1 km LRT', sc.rail)}
              ${opt('tr_70', 'Skor Transit ≥ 70', sc.rail)}
            </select>
          </div>
          <div class="field">
            <label for="scr-scbd">Jarak SCBD</label>
            <select id="scr-scbd" class="clean-select" data-scr="scbd">
              ${opt('', 'Semua', sc.scbd)}
              ${opt('3', '≤ 3 km', sc.scbd)}
              ${opt('5', '≤ 5 km', sc.scbd)}
              ${opt('10', '≤ 10 km', sc.scbd)}
            </select>
          </div>
          <div class="field">
            <label for="scr-amenity">Fasilitas</label>
            <select id="scr-amenity" class="clean-select" data-scr="amenity">
              ${opt('', 'Semua', sc.amenity)}
              ${opt('rs_15', 'RS ≤ 1,5 km', sc.amenity)}
              ${opt('ml_15', 'Mal ≤ 1,5 km', sc.amenity)}
              ${opt('am_75', 'Skor Fasil. ≥ 75', sc.amenity)}
            </select>
          </div>
          <div class="field">
            <label for="scr-kota">Kota</label>
            <select id="scr-kota" class="clean-select" data-scr="kota">
              ${opt('', 'Semua kota', sc.kota)}
              ${opt('jkt_pusat', 'Jakarta Pusat', sc.kota)}
              ${opt('jkt_selatan', 'Jakarta Selatan', sc.kota)}
              ${opt('jkt_barat', 'Jakarta Barat', sc.kota)}
              ${opt('jkt_timur', 'Jakarta Timur', sc.kota)}
              ${opt('jkt_utara', 'Jakarta Utara', sc.kota)}
            </select>
          </div>
          <div class="field">
            <label for="scr-njop">Maks. NJOP/m²</label>
            <select id="scr-njop" class="clean-select" data-scr="maxNjopJt">
              ${opt('', 'Semua', sc.maxNjopJt)}
              ${opt('5', '≤ Rp 5 jt', sc.maxNjopJt)}
              ${opt('10', '≤ Rp 10 jt', sc.maxNjopJt)}
              ${opt('20', '≤ Rp 20 jt', sc.maxNjopJt)}
            </select>
          </div>
          <div class="field">
            <label for="scr-banjir">Banjir tercatat</label>
            <select id="scr-banjir" class="clean-select" data-scr="banjir">
              ${opt('', 'Semua', sc.banjir)}
              ${opt('0', 'Tanpa catatan', sc.banjir)}
              ${opt('2', '≤ 2 kejadian', sc.banjir)}
              ${opt('5', '≤ 5 kejadian', sc.banjir)}
            </select>
          </div>
          ${filled.length ? `<div class="field field-full">
            <label for="scr-harga">Maks. harga/m²</label>
            <select id="scr-harga" class="clean-select" data-scr="maxHargaJt">
              ${opt('', 'Semua harga', sc.maxHargaJt)}
              ${opt('15', '≤ Rp 15 jt/m²', sc.maxHargaJt)}
              ${opt('25', '≤ Rp 25 jt/m²', sc.maxHargaJt)}
              ${opt('40', '≤ Rp 40 jt/m²', sc.maxHargaJt)}
            </select>
          </div>` : ''}
        </div>
        <div class="screener-foot">
          <span>Cocok: <strong class="screener-count">${isScreenerActive && screenerMatches ? `${screenerMatches.length} / 261` : '261 kel.'}</strong></span>
          <button type="button" class="link-inline" id="btn-scr-reset"${isScreenerActive ? '' : ' hidden'}>Reset filter</button>
        </div>
      </div>
    </details>`;

  const subText = filled.length
    ? `NJOP 267 kelurahan · sampel harga ${filled.length}/267`
    : 'NJOP, banjir, dan kepadatan 267 kelurahan';

  let rankBlock = '';
  if (isScreenerActive && screenerMatches) {
    const shown = screenerMatches.slice(0, 15);
    rankBlock = `<div class="panel-sec">
      <div class="sec-head">
        <span class="sec-label">Hasil Screener (${screenerMatches.length}/261 kel.)</span>
        <button type="button" class="link-inline" id="btn-scr-reset-2">Reset</button>
      </div>
      ${shown.length
        ? `<div class="rank-list">${shown.map((k, i) => {
            const trS = trMap[k.kode_kel]?.s;
            const amS = amMap[k.kode_kel]?.s;
            const rVal = k.median_harga_m2_idr
              ? fmtRpM2(k.median_harga_m2_idr).replace('/m²', '')
              : k.resmi ? fmtRpM2(k.resmi.nj[2]).replace('/m²', '') : `Tr ${trS ?? '—'} · F ${amS ?? '—'}`;
            return `<button type="button" class="rank-row" data-pick-kel="${k.kode_kel}">
              <span class="rank-idx">${i + 1}</span>
              <span class="rank-name">${k.nama_kel}<span class="rank-sub">${k.nama_kec} · ${k.nama_kota.replace('Jakarta ', 'Jak')}</span></span>
              <span class="rank-val">${rVal}</span>
            </button>`;
          }).join('')}</div>`
        : `<p class="empty-hint">Tidak ada kelurahan yang memenuhi semua filter.</p>`}
    </div>`;
  } else if (filled.length && !PERINGKAT[activeMetric] && !['klaster', 'lisa'].includes(activeMetric)) {
    rankBlock = `<div class="panel-sec">
        <div class="sec-head"><span class="sec-label">Tertinggi · Harga/m²</span></div>
        <div class="rank-list">
          ${top5.map((k, i) => `<button type="button" class="rank-row" data-pick-kel="${k.kode_kel}">
            <span class="rank-idx">${i + 1}</span>
            <span class="rank-name">${k.nama_kel}<span class="rank-sub">${k.nama_kota.replace('Jakarta ', 'Jak')}</span></span>
            <span class="rank-val">${fmtRpM2(k.median_harga_m2_idr).replace('/m²', '')}</span>
          </button>`).join('')}
        </div>
      </div>
      <div class="panel-sec">
        <div class="sec-head"><span class="sec-label">Terendah · Harga/m²</span></div>
        <div class="rank-list">
          ${bot5.map((k, i) => `<button type="button" class="rank-row" data-pick-kel="${k.kode_kel}">
            <span class="rank-idx">${i + 1}</span>
            <span class="rank-name">${k.nama_kel}<span class="rank-sub">${k.nama_kota.replace('Jakarta ', 'Jak')}</span></span>
            <span class="rank-val is-neg">${fmtRpM2(k.median_harga_m2_idr).replace('/m²', '')}</span>
          </button>`).join('')}
        </div>
      </div>`;
  } else {
    rankBlock = lapisanAktifHtml({ metric: activeMetric, regionMetrics, official, spatialAnalysis, trMap, amMap, sorotan });
  }
  const ajakanSampel = filled.length ? '' : `<div class="panel-sec">
      <div class="sec-head"><span class="sec-label">Sampel harga &amp; sewa</span></div>
      <p class="empty-hint">Harga/m², Yield, Pertumbuhan, dan ROI per kelurahan muncul di peta setelah sampel dimuat.</p>
      <div class="demo-optin-row">
        <button type="button" class="btn btn-ghost btn-sm" id="btn-open-data">Impor CSV</button>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-try-demo" title="Aktifkan data simulasi lokal berlabel DATA UJI">Coba simulasi (DATA UJI)</button>
      </div>
    </div>`;

  container.innerHTML = `
    <div class="panel-sec">
      <div class="kel-title" style="font-size:24px;">Ringkasan Jakarta</div>
      <div class="kel-sub">${subText}</div>
    </div>
    ${screenerHtml}
    ${rankBlock}
    <div class="panel-sec" style="padding-bottom:8px;border-bottom:0;">
      <div class="sec-head" style="margin-bottom:0;"><span class="sec-label">Makro properti · BI &amp; LPS</span><span class="sec-note">TW II 2026</span></div>
    </div>
    <div class="metric-grid-2">
      <div class="metric-cell" title="Indeks Harga Properti Residensial pasar primer (developer), basis 2018 = 100. Cakupan agregat Jabodebek-Banten (bukan transaksi sekunder DKI).">
        <span class="metric-label">IHPR primer</span>
        <span class="metric-scope">Jabodebek-Banten</span>
        <span class="metric-val is-lamp">${fmtNum(ex.ihpr_jabodebek_tw2_2026, 2)}</span>
        <span class="metric-delta is-pos">${fmtPct(ex.ihpr_jabodebek_yoy_pct, 2, true)} YoY</span>
        <span class="metric-delta">CAGR 2022–26 ${fmtPct(hist.cagr_total_pct, 2, true)}/thn</span>
      </div>
      <div class="metric-cell" title="Rata-rata suku bunga KPR perbankan nasional TW II 2026. Pangsa KPR ${fmtPct(skema.kpr, 1)} dari total skema pembelian rumah primer; sisanya tunai bertahap ${fmtPct(skema.tunai_bertahap, 1)} dan tunai ${fmtPct(skema.tunai, 1)}.">
        <span class="metric-label">Bunga KPR BI</span>
        <span class="metric-scope">Nasional</span>
        <span class="metric-val">${fmtPct(ex.suku_bunga_kpr_bi_pct, 2)}</span>
        <span class="metric-delta">Pangsa KPR ${fmtPct(ex.pangsa_kpr_pct, 1)}</span>
      </div>
      <div class="metric-cell" title="Pertumbuhan volume unit penjualan rumah primer pengembang survei BI di 18 kota sampel (YoY TW II 2026: ${fmtPct(ex.penjualan_primer_yoy_pct, 2, true)}; QoQ: ${fmtPct(ex.penjualan_primer_qtq_pct, 2, true)}).">
        <span class="metric-label">Penjualan primer</span>
        <span class="metric-scope">Nasional · 18 kota</span>
        <span class="metric-val ${ex.penjualan_primer_yoy_pct < 0 ? 'is-cyan' : ''}">${fmtPct(ex.penjualan_primer_yoy_pct, 2, true)} YoY</span>
        <span class="metric-delta">QoQ ${fmtPct(ex.penjualan_primer_qtq_pct, 2, true)}</span>
      </div>
      <div class="metric-cell" title="Tingkat bunga penjaminan LPS bank umum IDR (1 Des 2026 – 31 Jan 2027), dipotong PPh Final bunga deposito 20%.">
        <span class="metric-label">Deposito LPS</span>
        <span class="metric-scope">Nasional</span>
        <span class="metric-val">${fmtPct(dep.nilai_pct, 2)}</span>
        <span class="metric-delta">${fmtPct(dep.nilai_bersih_pct, 2)} setelah pajak</span>
      </div>
    </div>
    <div class="panel-sec">
      <div class="sec-head"><span class="sec-label">IHPR 2022–2026</span><span class="mono" style="font-size:10.5px;color:var(--text-3);">Hover titik</span></div>
      <div class="svg-chart" id="summary-ihpr-spark"></div>
    </div>
    ${ajakanSampel}`;

  const jab = market.seri_jabodebek_banten;
  const nasMap = new Map(market.seri_nasional.map((r) => [r.periode, r.total]));
  renderIhprChartSvg(container.querySelector('#summary-ihpr-spark'), jab, nasMap);

  container.querySelectorAll('[data-scr]').forEach((sel) => {
    sel.addEventListener('change', () => onScreenerChange?.(sel.dataset.scr, sel.value));
  });
  container.querySelector('#btn-scr-reset')?.addEventListener('click', () => onScreenerReset?.());
  container.querySelector('#btn-scr-reset-2')?.addEventListener('click', () => onScreenerReset?.());
  container.querySelectorAll('[data-pick-kel]').forEach((btn) => {
    btn.addEventListener('click', () => onSelectKel?.(btn.dataset.pickKel));
  });
  container.querySelectorAll('[data-sorot]').forEach((btn) => {
    btn.addEventListener('click', () => onSorot?.(btn.dataset.sorot));
  });
  container.querySelector('#btn-open-data')?.addEventListener('click', () => onOpenData?.());
  container.querySelector('#btn-try-demo')?.addEventListener('click', () => onToggleDemo?.());
}

/** Detail kelurahan terpilih + ilustrasi arsitektural WebP 16:9 / SVG fallback + akses transit & fasilitas + Nearby Comps. */
export function renderKelurahanDetailView(container, item, swItem, lisaItem, mediaItem, transitItem, amenityItem, demoKota, jktAvg, allKelMap, { onClose, onSelectNeighbor, onCalcHere, onOpenSources, spatialWeights = null, transitAccess = null, amenitiesData = null, official = null }) {
  const creditLabel = mediaItem ? `${mediaItem.pembuat} · ${mediaItem.lisensi}` : '';
  const photoHtml = mediaItem
    ? `<div class="hero-photo" style="background:${mediaItem.warna_dominan || 'var(--bg-2)'};">
        <img src="${mediaItem.path}" alt="${mediaItem.keterangan}" loading="lazy" decoding="async" />
        ${mediaItem.sumber_url
          ? `<a class="photo-credit" href="${mediaItem.sumber_url}" target="_blank" rel="noopener noreferrer">${creditLabel}</a>`
          : `<span class="photo-credit" title="${mediaItem.keterangan}">${creditLabel}</span>`}
      </div>`
    : `<div class="hero-photo">${skylineFallbackHtml(item.nama_kec)}</div>`;

  const deltaHtml = (val, avg, isPct = false) => {
    if (val === null || val === undefined || avg === null || avg === undefined) return '<span class="metric-delta">—</span>';
    const d = val - avg;
    const cls = d > 0 ? 'is-pos' : d < 0 ? 'is-neg' : '';
    const txt = isPct ? `${fmtPct(d, 1, true)} vs Jkt` : `${d >= 0 ? '+' : '−'}Rp ${fmtNum(Math.abs(d) / 1e6, 1)} jt vs Jkt`;
    return `<span class="metric-delta ${cls}">${txt}</span>`;
  };

  const hasAny = item.median_harga_m2_idr !== null || item.gross_yield_pct !== null;
  const trMap = transitAccess?.kelurahan || {};
  const amMap = amenitiesData?.kelurahan || {};
  const nbrList = (swItem?.tetangga || []).slice(0, 5);
  const compsHtml = nbrList.length
    ? `<table class="compact-table comps-table">
        <thead>
          ${hasAny
            ? `<tr><th>Kelurahan</th><th class="num">Harga/m²</th><th class="num">NJOP</th><th class="num">Transit</th></tr>`
            : `<tr><th>Kelurahan</th><th class="num">NJOP/m²</th><th class="num">Banjir</th><th class="num">Stasiun</th><th class="num">Fasil.</th></tr>`}
        </thead>
        <tbody>
          ${nbrList.map(([code]) => {
            const nb = allKelMap.get(code);
            const nm = nb?.nama_kel || code;
            const trN = trMap[code];
            const amN = amMap[code];
            const njN = nb?.resmi ? fmtRpM2(nb.resmi.nj[2]).replace('/m²', '') : '—';
            if (hasAny) {
              return `<tr class="comps-row" data-nbr-kel="${code}">
                <td>${nm}</td>
                <td class="num">${nb?.median_harga_m2_idr ? fmtRpM2(nb.median_harga_m2_idr).replace('/m²', '') : '—'}</td>
                <td class="num">${njN}</td>
                <td class="num">${trN?.s ?? '—'}</td>
              </tr>`;
            }
            return `<tr class="comps-row" data-nbr-kel="${code}">
              <td>${nm}</td>
              <td class="num">${njN}</td>
              <td class="num">${nb?.resmi ? totalBanjir(nb.resmi) : '—'}</td>
              <td class="num">${trN?.d !== null && trN?.d !== undefined ? `${fmtNum(trN.d, 1)} km` : '—'}</td>
              <td class="num">${amN?.s ?? '—'}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>`
    : '';

  container.innerHTML = `
    ${photoHtml}
    <div class="panel-sec">
      <div class="kel-header">
        <div>
          <h1 class="kel-title">${item.nama_kel}</h1>
          <div class="kel-sub">${item.nama_kec} · ${item.nama_kota}</div>
        </div>
        <button type="button" class="icon-btn" id="btn-close-kel" aria-label="Tutup detail kelurahan">${iconSvg('x', 16)}</button>
      </div>
    </div>

    ${hasAny ? `
      <div class="metric-grid-2">
        <div class="metric-cell">
          <span class="metric-label">Harga/m²</span>
          <span class="metric-val is-lamp">${item.median_harga_m2_idr ? fmtRpM2(item.median_harga_m2_idr).replace('/m²', '') : '—'}</span>
          ${deltaHtml(item.median_harga_m2_idr, jktAvg.harga, false)}
        </div>
        <div class="metric-cell">
          <span class="metric-label">Yield</span>
          <span class="metric-val">${item.gross_yield_pct !== null ? fmtPct(item.gross_yield_pct, 1) : '—'}</span>
          ${deltaHtml(item.gross_yield_pct, jktAvg.yield, true)}
        </div>
        <div class="metric-cell">
          <span class="metric-label">Pertumbuhan</span>
          <span class="metric-val ${item.pertumbuhan_yoy_pct < 0 ? 'is-cyan' : ''}">${item.pertumbuhan_yoy_pct !== null && item.pertumbuhan_yoy_pct !== undefined ? fmtPct(item.pertumbuhan_yoy_pct, 1, true) : '—'}</span>
          ${deltaHtml(item.pertumbuhan_yoy_pct, jktAvg.growth, true)}
        </div>
        <div class="metric-cell">
          <span class="metric-label">ROI</span>
          <span class="metric-val ${item.estimasi_roi_pct < 0 ? 'is-cyan' : ''}">${item.estimasi_roi_pct !== null && item.estimasi_roi_pct !== undefined ? fmtPct(item.estimasi_roi_pct, 1, true) : '—'}</span>
          ${deltaHtml(item.estimasi_roi_pct, jktAvg.roi, true)}
        </div>
      </div>
      ${item.trend_harga_m2_jt ? `<div class="panel-sec"><div class="sec-head"><span class="sec-label">Tren Harga/m²</span></div><div class="svg-chart" id="kel-spark"></div></div>` : ''}
    ` : ''}
    ${dataResmiHtml(item, jktAvg, official?.metadata.bulan_banjir || [])}

    ${swItem ? `
      <div class="panel-sec">
        <div class="sec-head">
          <span class="sec-label">Konteks Spasial</span>
          <span class="mono" style="font-size:11px;color:var(--text-3);">${fmtNum(swItem.jarak_scbd_km, 1)} km ke SCBD</span>
        </div>
        ${lisaItem ? `<div style="font-size:12px;color:var(--text-2);margin-bottom:6px;">Klaster LISA (${lisaItem.basis === 'njop' ? 'NJOP' : 'harga'}): <strong style="color:${lisaItem.klaster === 'LL' ? 'var(--cyan)' : 'var(--lamp)'};">${lisaItem.klaster}</strong> · rata-rata tetangga ${fmtRpM2(lisaItem.lagHargaM2)}</div>` : ''}
        ${item.resmi && item.resmi.k !== null ? `<div style="font-size:12px;color:var(--text-2);margin-bottom:6px;" class="legend-dot"><i style="background:${KLASTER_COLORS[item.resmi.k]}"></i><span>Klaster wilayah: <strong style="color:var(--text-1);">${official.klaster.label[item.resmi.k]}</strong></span></div>` : ''}
        ${transitItem?.st ? `<div style="font-size:12px;color:var(--text-2);margin-bottom:4px;">Stasiun terdekat: <strong style="color:var(--text-1);">${transitItem.st}</strong> (${transitItem.m}) · <span class="mono">${fmtNum(transitItem.d, 2)} km</span> <span style="color:var(--text-3);">· ${transitItem.n2km} st. ≤2 km · skor ${transitItem.s}/100</span></div>` : (item.wilayah_id === 'kep_seribu' ? `<div style="font-size:12px;color:var(--text-3);margin-bottom:4px;">Akses laut (non-rel).</div>` : '')}
        ${transitItem?.tj ? `<div style="font-size:12px;color:var(--text-2);margin-bottom:4px;">Halte TJ terdekat: <strong style="color:var(--text-1);">${transitItem.tj}</strong> · <span class="mono">${fmtNum(transitItem.d_tj, 2)} km</span> <span style="color:var(--text-3);">· ${transitItem.ntj1} halte ≤1 km</span></div>` : ''}
        ${amenityItem?.s !== null && amenityItem?.s !== undefined ? `<div style="font-size:12px;color:var(--text-2);margin-bottom:4px;">Fasilitas: RS <strong style="color:var(--text-1);">${String(amenityItem.rs || '').replace(/^RS\.?\s+/i, '')}</strong> (${fmtNum(amenityItem.d_rs, 1)} km) · Mal <strong style="color:var(--text-1);">${amenityItem.ml}</strong> (${fmtNum(amenityItem.d_ml, 1)} km) <span style="color:var(--text-3);">· skor ${amenityItem.s}/100</span></div>` : ''}
        ${demoKota ? `<div style="font-size:12px;color:var(--text-2);margin-bottom:8px;">Kepadatan ${item.nama_kota}: <span class="mono">${fmtInt(demoKota.kepadatan_km2)} jiwa/km²</span> <span style="color:var(--text-3);">· ${demoKota.penduduk >= 1e6 ? `${fmtNum(demoKota.penduduk / 1e6, 2)} jt jiwa` : `${fmtInt(demoKota.penduduk)} jiwa`} (tingkat kota, 2025)</span></div>` : ''}
      </div>
      ${compsHtml ? `<div class="panel-sec">
        <div class="sec-head"><span class="sec-label">Perbandingan Sekitar (Comps)</span><span class="mono" style="font-size:10.5px;color:var(--text-3);">Klik baris</span></div>
        ${compsHtml}
      </div>` : ''}
    ` : ''}

    <div class="panel-sec">
      <button type="button" class="btn btn-lamp btn-full" id="btn-calc-here">Hitung ROI di sini</button>
    </div>`;

  const img = container.querySelector('.hero-photo img');
  if (img) {
    if (img.complete) img.classList.add('is-loaded');
    else img.addEventListener('load', () => img.classList.add('is-loaded'), { once: true });
    img.addEventListener('error', () => {
      img.parentElement.innerHTML = skylineFallbackHtml(item.nama_kec);
    }, { once: true });
  }

  if (item.trend_harga_m2_jt) {
    renderSparklineSvg(container.querySelector('#kel-spark'), item.trend_harga_m2_jt, {
      labels: ['T−7', 'Kini'],
      color: '#FFB547',
      height: 48,
      suffix: ' jt',
    });
  }

  container.querySelector('#btn-close-kel')?.addEventListener('click', () => onClose?.());
  container.querySelector('#btn-calc-here')?.addEventListener('click', () => onCalcHere?.(item));
  container.querySelectorAll('[data-nbr-kel]').forEach((btn) => {
    btn.addEventListener('click', () => onSelectNeighbor?.(btn.dataset.nbrKel));
  });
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
    ? `<span>Gaji min. aman (DSR 30%): <strong>${fmtRpShort(evalRes.penghasilanMinDsr30Idr)}/bln</strong></span>`
    : `<span>Skema: <strong>Tunai (bebas cicilan)</strong></span>`;
  container.innerHTML = `
    <div class="eval-std-head">
      <span>Evaluasi Standar (NYC &amp; SG)</span>
      ${evalRes.skorLokasi !== null ? `<span class="mono" style="font-size:10.5px;color:var(--text-3);">Lokasi ${evalRes.skorLokasi}/100</span>` : ''}
    </div>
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
  container.innerHTML = `<div class="dt-head">Harga dibanding NJOP ${kel.nama_kel}</div>
    <div class="dt-rows">
      <div><span>Harga per m² isian</span><strong>${fmtRpM2(perM2)}</strong></div>
      <div><span>NJOP tanah median</span><strong>${fmtRpM2(nj)}</strong></div>
      <div><span>Perbandingan</span><strong>${fmtNum(perM2 / nj, 1)} kali NJOP</strong></div>
    </div>
    <p class="empty-hint">${inputs.jenisProperti === 'rumah' ? 'Isi luas tanah supaya sebanding. Harga rumah juga memuat nilai bangunan. ' : ''}NJOP adalah nilai pajak, jadi harga pasar bisa lebih tinggi.</p>`;
}

function tierBadgeHtml(tier) {
  const cls = tier === 'Tinggi' ? 'is-high' : tier === 'Sedang' ? 'is-mid' : '';
  const ic = tier === 'Tinggi' ? 'checkCircle' : tier === 'Sedang' ? 'alertCircle' : 'minusCircle';
  return `<span class="tier-tag ${cls}">${iconSvg(ic, 11)}<span>${tier}</span></span>`;
}

export function renderDataTabContent(market, benchmarks, regionMetrics, spatialAnalysis, spatialWeights, contextLines, mediaMeta, transitAccess, demographics, amenitiesData = null, official = null) {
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
      spatialSec.innerHTML = `
        <div class="sec-head"><span class="sec-label">Autokorelasi Spasial · ${isNjop ? 'NJOP 2026' : 'Harga sampel'}</span><span class="mono" style="font-size:11px;color:var(--text-3);">p = ${fmtNum(gm.pValue, 3)}</span></div>
        <p class="empty-hint">${isNjop
          ? `Dihitung dari ${spatialAnalysis.nKelurahanTeramati} kelurahan daratan. NJOP ditetapkan per zona, jadi sebagian kemiripan bisa berasal dari cara penetapannya. Uji ulang dengan harga sampel lewat Impor CSV.`
          : `Dihitung dari ${spatialAnalysis.nKelurahanTeramati} kelurahan yang punya sampel.`}</p>
        <div class="metric-grid-2" style="margin:0 -16px 12px;">
          <div class="metric-cell">
            <span class="metric-label">Moran's I</span>
            <span class="metric-val is-lamp">${fmtNum(gm.I, 3)}</span>
            <span class="metric-delta">z = ${fmtNum(gm.zScore, 2)}</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">Klaster LISA</span>
            <span class="metric-val">${lc.HH + lc.HL + lc.LL + lc.LH}</span>
            <span class="metric-delta">HH ${lc.HH} · LL ${lc.LL} · HL ${lc.HL} · LH ${lc.LH}</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">r Jarak SCBD</span>
            <span class="metric-val ${rel?.olsDistance?.r < 0 ? 'is-cyan' : ''}">${rel?.olsDistance ? fmtNum(rel.olsDistance.r, 3) : '—'}</span>
            <span class="metric-delta">R² ${rel?.olsDistance ? fmtPct(rel.olsDistance.r2 * 100, 1) : '—'}${rel?.olsTransit ? ` · Stasiun r=${fmtNum(rel.olsTransit.r, 2)}` : ''}</span>
          </div>
          <div class="metric-cell">
            <span class="metric-label">ΔR² Tetangga</span>
            <span class="metric-val">${rel?.deltaR2Spasial !== null ? `+${fmtNum(rel.deltaR2Spasial * 100, 1)} pp` : '—'}</span>
            <span class="metric-delta">Eta² ${rel?.eta2Kota !== null ? fmtPct(rel.eta2Kota * 100, 1) : '—'}</span>
          </div>
        </div>
        <div class="svg-chart" id="moran-svg-host"></div>`;
      renderMoranScatterSvg(spatialSec.querySelector('#moran-svg-host'), spatialAnalysis);
    } else {
      const topo = spatialWeights?.ringkasan_topologi;
      spatialSec.innerHTML = `
        <div class="sec-head"><span class="sec-label">Autokorelasi Spasial</span><span class="mono" style="font-size:11px;color:var(--text-3);">min. 8 kel.</span></div>
        <div class="empty-block">
          <span>Topologi siap: ${topo?.kelurahan_queen ?? 261} Queen + ${topo?.kelurahan_knn_fallback ?? 6} k-NN.</span>
          <span style="color:var(--text-3);">Muat CSV harga lokal untuk menghitung Moran's I &amp; LISA.</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-data-try-demo">Coba simulasi (DATA UJI)</button>
        </div>`;
    }
  }

  const klBody = document.getElementById('klaster-tbody');
  if (klBody && official) {
    const med = (arr) => arr.sort((a, b) => a - b)[Math.floor(arr.length / 2)];
    const trKel = transitAccess?.kelurahan || {};
    klBody.innerHTML = official.klaster.label.map((nm, i) => {
      const anggota = regionMetrics.kelurahan.filter((k) => k.resmi?.k === i);
      return `<tr><td><span class="legend-dot"><i style="background:${KLASTER_COLORS[i]}"></i><span>${nm}</span></span></td><td class="num">${anggota.length}</td><td class="num">${fmtNum(med(anggota.map((k) => k.resmi.nj[2])) / 1e6, 1)}</td><td class="num">${med(anggota.map((k) => totalBanjir(k.resmi)))}</td><td class="num">${fmtNum(med(anggota.map((k) => trKel[k.kode_kel].d)), 1)}</td></tr>`;
    }).join('');
    const u = official.klaster.uji_k.find((x) => x.k === official.klaster.k);
    document.getElementById('klaster-note').textContent = `Median tiap klaster: NJOP Rp jt/m², jumlah banjir, dan jarak stasiun km. Silhouette ${fmtNum(u.silhouette, 3)}, kestabilan bootstrap ${fmtNum(u.stabilitas, 3)}, kesesuaian dengan Ward ${fmtNum(u.ari_ward, 2)}. Silhouette serendah ini berarti klaster hanya ringkasan, bukan batas tegas, dan tidak dipakai untuk menilai ROI.`;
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
      ['BI SHPR', `${market.metadata.periode} · Nas & Jabodebek-Banten`, `${tgl} · Harga primer developer, bukan sekunder`],
      ['wilayah_boundaries (MIT)', '2025 · 267 kel. DKI Jakarta', '2026-12-25 · Batas administratif, bukan kadastral BPN'],
      ['geoBoundaries ADM2 (CC BY 3.0)', '2020 · Kep. Seribu & 5 kota', '2026-12-25 · Orientasi batas kota'],
      ['OpenStreetMap (ODbL 1.0)', osmDesc, `${trMeta.tanggal_pengambilan || ctxMeta.tanggal_pengambilan || tgl} · Jarak Haversine sentroid; TJ 70/30 rel`],
      ['OpenStreetMap — Fasilitas Publik (ODbL 1.0)', amDesc, `${amMeta.tanggal_pengambilan || tgl} · Jarak Haversine sentroid ke fasilitas OSM`],
      ['Kepmendagri 2025 (cahyadsn/wilayah, MIT)', demoDesc, `${demoMeta.tanggal_pengambilan || tgl} · Tingkat kota/kab. administrasi, bukan per kelurahan`],
      ['NJOP bumi 2026 (Kepgub DKI 27/2026)', '244.686 baris jalan/blok · 267 kel.', '2026-12-26 · Nilai pajak, bukan harga pasar. Median per kelurahan, bobot sama tiap baris'],
      ['Satu Data Jakarta: banjir', 'Jan–Sep 2025, Jan–Mar 2026 · per kelurahan', '2026-12-26 · Jumlah kejadian, bukan tinggi air. Okt–Des 2025 tidak ada'],
      ['Satu Data Jakarta: kepadatan', '2019 · per kelurahan', `2026-12-26 · Dihitung ulang untuk ${official?.metadata.kepadatan_dikoreksi.join(', ')} karena luas di sumber salah skala`],
      ['LPS Penjaminan', `Des 2026–Jan 2027 · Nasional (${fmtPct(bm.acuan_suku_bunga.deposito_lps.nilai_pct, 2)})`, `${bm.acuan_suku_bunga.deposito_lps.metadata.tanggal_pengambilan} · Batas atas penjaminan`],
      ['Yahoo Finance', '5 thn · IHSG & Emas IDR/g', `${bm.metadata.tanggal_pengambilan} · Tanpa dividen / spread ritel`],
      ['Ilustrasi Wilayah (AI · Nano Banana)', `${mediaMeta?.cakupan || '15/44 kecamatan (94/267 kel.)'}`, `${mediaMeta?.tanggal_pengambilan || tgl} · Ilustrasi konseptual malam (bukan foto asli); sisanya fallback SVG`],
    ];
    srcTbody.innerHTML = rows.map(([nm, per, note]) => `<tr>
      <td><strong style="color:var(--text-1);font-weight:500;">${nm}</strong><div style="font-size:10.5px;color:var(--text-3);">${per}</div></td>
      <td style="font-size:10.5px;color:var(--text-2);">${note}</td>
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
    <button type="button" class="btn btn-ghost btn-full" id="btn-popover-to-data">Lihat tabel sumber lengkap di tab Data</button>`;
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
